// カートと注文の組み立て。2026-11-29。
//
// ⚠️ カートは**出店者ごと**。複数店をまとめて1決済にしない。
//    送料・発送・返品・入金先が店ごとに違うので、まとめるとUIも経理も破綻する。
// ⚠️ 送料は `ShopShippingRate` から自動計算する。出店者に打ち込ませない。
//    手数料の対象が商品代金だけなので、送料が自由だと手数料を回避できてしまう。

import { prisma } from "@/lib/db";
import {
  calcOrderAmounts,
  resolveShippingFee,
  checkPurchasable,
  type OrderAmounts,
} from "@/lib/ec-core";
import { resolveFeeRates } from "@/lib/ec";

export type CartLine = {
  offeringId: string;
  title: string;
  image: string | null;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  shippingType: string;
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
  shop: { id: string; slug: string; name: string; isOpen: boolean; chargesEnabled: boolean };
  lines: CartLine[];
  subtotal: number;
  /** すべての行に問題がないか */
  buyable: boolean;
};

/** 自分のカートを、店ごとにまとめて返す。 */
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
      const lines: CartLine[] = c.items.map((it) => {
        const o = it.offering;
        const check = checkPurchasable(
          {
            ecEnabled: o.ecEnabled,
            ecPrice: o.ecPrice,
            ecStock: o.ecStock,
            ecMinQuantity: o.ecMinQuantity,
            shopIsOpen: c.shop.isOpen,
            shopChargesEnabled: c.shop.stripeChargesEnabled,
          },
          it.quantity
        );
        const unit = o.ecPrice ?? 0;
        return {
          offeringId: o.id,
          title: o.title,
          image: o.imageUrls[0] ?? null,
          unitPrice: unit,
          quantity: it.quantity,
          lineTotal: unit * it.quantity,
          shippingType: o.ecShippingType ?? "normal",
          taxRate: o.ecTaxRate,
          leadTimeDays: o.ecLeadTimeDays,
          stock: o.ecStock,
          minQuantity: o.ecMinQuantity,
          problem: check.ok ? null : check.reason,
        };
      });
      return {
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

export type Quote = OrderAmounts & { planCode: string; shippingType: string };

/**
 * 1つの店のカートを、配送先の都道府県つきで見積もる。
 * ⚠️ 送料の設定が無い地域へは注文させない（0円にしない）。
 */
export async function quoteCart(
  memberId: string,
  shopId: string,
  prefecture: string
): Promise<{ ok: true; quote: Quote; lines: CartLine[] } | { ok: false; error: string }> {
  const views = await listMyCarts(memberId);
  const view = views.find((v) => v.shop.id === shopId);
  if (!view) return { ok: false, error: "カートが空です。" };
  if (!view.buyable) {
    const first = view.lines.find((l) => l.problem)?.problem;
    return { ok: false, error: first ?? "いまこのカートは購入できません。" };
  }

  // ⚠️ 冷凍と常温が混ざったら、高いほうの区分でまとめる（別便の分割はPhase2）
  const types = new Set(view.lines.map((l) => l.shippingType));
  const shippingType = types.has("frozen") ? "frozen" : types.has("cool") ? "cool" : "normal";

  const rates = await prisma.shopShippingRate.findMany({ where: { shopId } });
  const fee = resolveShippingFee(
    rates.map((r) => ({
      shippingType: r.shippingType, prefecture: r.prefecture,
      fee: r.fee, freeThreshold: r.freeThreshold,
    })),
    shippingType,
    prefecture,
    view.subtotal
  );
  if (fee === null) {
    return { ok: false, error: `申し訳ありません。${prefecture}へのお届けは、このお店では設定されていません。` };
  }

  const feeRates = await resolveFeeRates(shopId);
  const amounts = calcOrderAmounts(view.subtotal, fee, feeRates);
  return {
    ok: true,
    quote: { ...amounts, planCode: feeRates.planCode, shippingType },
    lines: view.lines,
  };
}
