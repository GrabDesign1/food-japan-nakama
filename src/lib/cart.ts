// カートと注文の組み立て。2026-11-29。
//
// ⚠️ カートは**出店者ごと**。複数店をまとめて1決済にしない。
//    送料・発送・返品・入金先が店ごとに違うので、まとめるとUIも経理も破綻する。
// ⚠️ 送料は `ShopShippingRate` から自動計算する。出店者に打ち込ませない。
//    手数料の対象が商品代金だけなので、送料が自由だと手数料を回避できてしまう。

import { prisma } from "@/lib/db";
import { applyDiscounts, type DiscountResult } from "@/lib/discount-core";
import { countMemberUse, loadRulesForQuote } from "@/lib/discount";
import {
  calcOrderAmounts,
  calcShippingByMethod,
  checkPurchasable,
  type OrderAmounts,
  type ShippingCalcMode,
} from "@/lib/ec-core";
import { resolveFeeRates } from "@/lib/ec";
import { unitPriceFor, minQuantityFor, type PurchaseMode } from "@/lib/ec-core";

export type CartLine = {
  offeringId: string;
  title: string;
  image: string | null;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  shippingType: string;
  /// 配送方法。2026-11-29 以降はこれで送料を引く。未設定の商品は買えない。
  shippingMethodId: string | null;
  /// ⚠️ 適格請求書は税率ごとの内訳が要る。食品8%・酒類10%。
  taxRate: number;
  /// 発送までの日数。お届け希望日の最短を決めるのに使う。
  leadTimeDays: number | null;
  stock: number | null;
  minQuantity: number | null;
  /** 買えない理由（在庫切れ・販売停止など）。null なら買える。 */
  problem: string | null;
};

export type CartView = {
  /** retail（マルシェ＝小売）/ wholesale（卸）。カートは分かれている。 */
  mode: PurchaseMode;
  shop: { id: string; slug: string; name: string; isOpen: boolean; chargesEnabled: boolean };
  lines: CartLine[];
  subtotal: number;
  /** すべての行に問題がないか */
  buyable: boolean;
};

/**
 * 自分のカートを、店ごと・モードごとにまとめて返す。
 * ⚠️ 小売と卸は別のカート。1つに混ざると料率が決まらない。
 */
export async function listMyCarts(memberId: string): Promise<CartView[]> {
  const carts = await prisma.cart.findMany({
    where: { memberId },
    include: {
      shop: true,
      items: { include: { offering: true }, orderBy: { createdAt: "asc" } },
    },
    orderBy: { updatedAt: "desc" },
  });

  return carts
    .filter((c) => c.items.length > 0)
    .map((c) => {
      const mode: PurchaseMode = c.mode === "wholesale" ? "wholesale" : "retail";
      const lines: CartLine[] = c.items.map((it) => {
        const o = it.offering;
        // ⚠️ モードごとに価格も最小ロットも違う。卸価格が無い商品は卸カートに入らない。
        const unit = unitPriceFor(o, mode);
        const minQty = minQuantityFor(o, mode);
        const check = checkPurchasable(
          {
            ecEnabled: o.ecEnabled,
            ecPrice: unit,
            ecStock: o.ecStock,
            ecMinQuantity: minQty,
            shopIsOpen: c.shop.isOpen,
            shopChargesEnabled: c.shop.stripeChargesEnabled,
          },
          it.quantity
        );
        const price = unit ?? 0;
        return {
          offeringId: o.id,
          title: o.title,
          image: o.imageUrls[0] ?? null,
          unitPrice: price,
          quantity: it.quantity,
          lineTotal: price * it.quantity,
          shippingType: o.ecShippingType ?? "normal",
          shippingMethodId: o.ecShippingMethodId,
          taxRate: o.ecTaxRate,
          leadTimeDays: o.ecLeadTimeDays,
          stock: o.ecStock,
          minQuantity: minQty,
          problem: check.ok ? null : check.reason,
        };
      });
      return {
        mode,
        shop: {
          id: c.shop.id, slug: c.shop.slug, name: c.shop.name,
          isOpen: c.shop.isOpen, chargesEnabled: c.shop.stripeChargesEnabled,
        },
        lines,
        subtotal: lines.reduce((s, l) => s + l.lineTotal, 0),
        buyable: lines.length > 0 && lines.every((l) => l.problem === null),
      };
    });
}

export type Quote = OrderAmounts & {
  planCode: string;
  /** 値引きの内訳。まとめ割・クーポン。 */
  discount: DiscountResult;
};

/**
 * 1つの店のカートを、配送先の都道府県つきで見積もる。
 * ⚠️ 送料の設定が無い地域へは注文させない（0円にしない）。
 */
export async function quoteCart(
  memberId: string,
  shopId: string,
  prefecture: string,
  /** 買い手が入れたクーポンコード。間違っていても見積もり自体は返す（理由を添えて）。 */
  couponCode: string | null = null,
  /** 小売（マルシェ）か卸か。料率と単価がこれで変わる。 */
  mode: PurchaseMode = "retail"
): Promise<{ ok: true; quote: Quote; lines: CartLine[] } | { ok: false; error: string }> {
  const views = await listMyCarts(memberId);
  const view = views.find((v) => v.shop.id === shopId && v.mode === mode);
  if (!view) return { ok: false, error: "カートが空です。" };
  if (!view.buyable) {
    const first = view.lines.find((l) => l.problem)?.problem;
    return { ok: false, error: first ?? "いまこのカートは購入できません。" };
  }

  // ⚠️ 配送方法ごとに小計を出す。送料無料ラインは**その配送方法ぶん**で判定するため
  //    （カート全体で見ると、別便の商品を足して無料にできてしまう）。
  const bySubtotal = new Map<string, number>();
  for (const l of view.lines) {
    if (!l.shippingMethodId) {
      return { ok: false, error: `「${l.title}」は配送方法が設定されていません。お店にお問い合わせください。` };
    }
    bySubtotal.set(l.shippingMethodId, (bySubtotal.get(l.shippingMethodId) ?? 0) + l.lineTotal);
  }

  const [shop, rates] = await Promise.all([
    prisma.shop.findUnique({ where: { id: shopId }, select: { shippingCalcMode: true } }),
    prisma.shopShippingRate.findMany({ where: { shopId, shippingMethodId: { not: null } } }),
  ]);

  const ship = calcShippingByMethod(
    [...bySubtotal.entries()].map(([shippingMethodId, subtotal]) => ({ shippingMethodId, subtotal })),
    rates.map((r) => ({
      shippingMethodId: r.shippingMethodId as string,
      prefecture: r.prefecture,
      fee: r.fee,
      freeThreshold: r.freeThreshold,
    })),
    prefecture,
    (shop?.shippingCalcMode as ShippingCalcMode) ?? "highest"
  );
  if (!ship.ok) return { ok: false, error: ship.reason };
  const fee = ship.fee;

  // ── 値引き（2026-11-29）─────────────────────────────
  // ⚠️⚠️ **手数料は値引き後の小計にかける。** 値引き前にかけると、出店者が値引きしたのに
  //    NAKAMAの取り分が減らず、値引きぶんを出店者が丸ごとかぶる。約束と違う。
  // ⚠️ 送料無料クーポンは送料そのものを0にする。小計からは引かない。
  const rules = await loadRulesForQuote(shopId, couponCode);
  const coupon = couponCode
    ? rules.find((r) => r.kind === "coupon" && (r.code ?? "") === couponCode)
    : undefined;
  const memberUsedCount = coupon ? await countMemberUse(coupon.id, memberId) : 0;

  const discount = applyDiscounts(
    view.subtotal,
    view.lines.map((l) => ({
      offeringId: l.offeringId,
      quantity: l.quantity,
      lineTotal: l.lineTotal,
    })),
    rules,
    { couponCode, memberUsedCount }
  );

  const feeRates = await resolveFeeRates(shopId, mode);
  const amounts = calcOrderAmounts(discount.subtotal, discount.freeShipping ? 0 : fee, feeRates);
  return {
    ok: true,
    quote: { ...amounts, planCode: feeRates.planCode, discount },
    lines: view.lines,
  };
}
