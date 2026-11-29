"use server";

// カートの操作と、Stripe Checkout の開始。2026-11-29。
//
// ⚠️⚠️ **金額はすべてサーバーで計算する。** クライアントから渡された金額を信じない
//    （既存の課金で踏んだ「決済額の未検証でPremium昇格」と同じ穴を作らない）。
// ⚠️ destination charge で、Stripeが出店者へ直接送金する。NAKAMAは資金を保持しない。

import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { getOrCreateMemberForUser } from "@/lib/member";
import { prisma } from "@/lib/db";
import { stripeEc as stripe } from "@/lib/stripe-ec";
import { quoteCart } from "@/lib/cart";
import { normalizeCouponCode } from "@/lib/discount-core";
import { canBuyIn, unitPriceFor, minQuantityFor, type PurchaseMode } from "@/lib/ec-core";
import { checkPurchasable, generateOrderCode, isSelectableDeliveryDate } from "@/lib/ec-core";
import { checkOrderAmountLimit } from "@/lib/shop-risk";
import { PREFECTURES } from "@/lib/member-taxonomy";

export type CartState = { ok?: string; error?: string; redirectTo?: string };

const s = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");

async function me() {
  const su = await getSessionUser();
  if (!su) return null;
  return getOrCreateMemberForUser(su);
}

/** カートに入れる。 */
export async function addToCart(_prev: CartState, fd: FormData): Promise<CartState> {
  const m = await me();
  if (!m) return { error: "ログインしてからお試しください。" };

  const offeringId = s(fd.get("offeringId"));
  const quantity = Math.trunc(Number(s(fd.get("quantity")) || "1"));
  const mode: PurchaseMode = s(fd.get("mode")) === "wholesale" ? "wholesale" : "retail";

  const o = await prisma.offering.findUnique({
    where: { id: offeringId },
    include: { member: { include: { shop: true } } },
  });
  if (!o) return { error: "商品が見つかりませんでした。" };

  const shop = o.member.shop;
  if (!shop) return { error: "このお店は販売していません。" };
  // ⚠️ 自分の商品は買えない（手数料だけ発生する無意味な取引になる）
  if (o.memberId === m.id) return { error: "ご自身の商品は購入できません。" };

  // ⚠️⚠️ **卸で買えるかはサーバーで判定する。** 画面が「卸」と言ってきても鵜呑みにしない。
  //    承認されていない人に卸価格で買わせると、出店者の既存の販路の価格が崩れる。
  const approved = m.wholesaleApprovedAt != null;
  if (!canBuyIn(o, mode, approved)) {
    return {
      error:
        mode === "wholesale"
          ? approved
            ? "この商品は卸での販売をしていません。"
            : "卸価格でのご購入には、事務局の承認が必要です。"
          : "この商品はいま購入できません。",
    };
  }

  const check = checkPurchasable(
    {
      ecEnabled: o.ecEnabled,
      ecPrice: unitPriceFor(o, mode),
      ecStock: o.ecStock,
      ecMinQuantity: minQuantityFor(o, mode),
      shopIsOpen: shop.isOpen, shopChargesEnabled: shop.stripeChargesEnabled,
    },
    quantity
  );
  if (!check.ok) return { error: check.reason };

  const cart = await prisma.cart.upsert({
    where: { memberId_shopId_mode: { memberId: m.id, shopId: shop.id, mode } },
    create: { memberId: m.id, shopId: shop.id, mode },
    update: {},
  });
  await prisma.cartItem.upsert({
    where: { cartId_offeringId: { cartId: cart.id, offeringId: o.id } },
    create: { cartId: cart.id, offeringId: o.id, quantity },
    update: { quantity },
  });

  revalidatePath("/cart");
  return { ok: "カートに入れました。" };
}

export async function updateCartItem(_prev: CartState, fd: FormData): Promise<CartState> {
  const m = await me();
  if (!m) return { error: "ログインしてからお試しください。" };
  const offeringId = s(fd.get("offeringId"));
  const quantity = Math.trunc(Number(s(fd.get("quantity")) || "0"));

  // ⚠️ 自分のカートの行しか触れない
  const item = await prisma.cartItem.findFirst({
    where: { offeringId, cart: { memberId: m.id } },
  });
  if (!item) return { error: "カートに見つかりませんでした。" };

  if (quantity <= 0) {
    await prisma.cartItem.delete({ where: { id: item.id } });
    revalidatePath("/cart");
    return { ok: "削除しました。" };
  }
  await prisma.cartItem.update({ where: { id: item.id }, data: { quantity } });
  revalidatePath("/cart");
  return { ok: "数量を変えました。" };
}

/**
 * 決済へ。Stripe Checkout のURLを返す。
 *
 * ⚠️ 在庫はここでは減らさない。**決済が完了したWebhookで減らす**。
 *    ここで減らすと、決済をやめた人のぶんだけ在庫が消える。
 */
export async function startCheckout(_prev: CartState, fd: FormData): Promise<CartState> {
  const m = await me();
  if (!m) return { error: "ログインしてからお試しください。" };
  if (!stripe) return { error: "いま決済を受け付けられません。事務局にご連絡ください。" };

  const shopId = s(fd.get("shopId"));
  const mode: PurchaseMode = s(fd.get("mode")) === "wholesale" ? "wholesale" : "retail";
  // ⚠️ 卸で会計に進めるのは承認済みの会員だけ。画面の申告を信じない。
  if (mode === "wholesale" && m.wholesaleApprovedAt == null) {
    return { error: "卸価格でのご購入には、事務局の承認が必要です。" };
  }
  const shipPrefecture = s(fd.get("shipPrefecture"));
  if (!PREFECTURES.includes(shipPrefecture)) return { error: "お届け先の都道府県を選んでください。" };

  // ── お届け希望日（2026-11-29）──
  // ⚠️ 守れない日を受け付けない。発送までの日数＋輸送1日より前は弾く。
  let desiredDeliveryDate: Date | null = null;
  const dateRaw = s(fd.get("desiredDeliveryDate"));
  if (dateRaw) {
    const d = new Date(`${dateRaw}T00:00:00+09:00`);
    if (Number.isNaN(d.getTime())) return { error: "お届け希望日の形式が正しくありません。" };
    desiredDeliveryDate = d;
  }
  const desiredDeliverySlot = s(fd.get("desiredDeliverySlot")) || null;
  const receiptName = s(fd.get("receiptName")) || null;

  const ship = {
    shipName: s(fd.get("shipName")),
    shipPostalCode: s(fd.get("shipPostalCode")),
    shipPrefecture,
    shipAddress: s(fd.get("shipAddress")),
    shipPhone: s(fd.get("shipPhone")),
    shipNote: s(fd.get("shipNote")) || null,
  };
  for (const [k, label] of [
    ["shipName", "お届け先のお名前"], ["shipPostalCode", "郵便番号"],
    ["shipAddress", "住所"], ["shipPhone", "電話番号"],
  ] as const) {
    if (!ship[k]) return { error: `${label}を入れてください。` };
  }

  // ⚠️ 金額はここで確定する。クライアントの値は一切使わない。
  //    クーポンコードだけは買い手の入力（コード文字列）。効くかどうかはサーバで判定する。
  const couponCode = normalizeCouponCode(s(fd.get("couponCode")) || "") || null;
  const q = await quoteCart(m.id, shopId, shipPrefecture, couponCode, mode);
  if (!q.ok) return { error: q.error };

  // ⚠️ コードを入れたのに効かなかったときは、**会計へ進ませない**。
  //    黙って定価で決済すると「クーポンが使われていない」と必ず苦情になる。
  if (couponCode && q.quote.discount.couponError) {
    return { error: q.quote.discount.couponError };
  }

  if (desiredDeliveryDate) {
    // カートの中でいちばん遅い発送日数に合わせる
    const lead = q.lines.reduce((mx, l) => Math.max(mx, l.leadTimeDays ?? 1), 1);
    if (!isSelectableDeliveryDate(desiredDeliveryDate, new Date(), lead)) {
      return { error: "そのお届け希望日はお受けできません。選べる日からお選びください。" };
    }
  }

  const shop = await prisma.shop.findUnique({ where: { id: shopId } });
  if (!shop?.stripeAccountId || !shop.stripeChargesEnabled) {
    return { error: "このお店はいま決済を受け付けられません。" };
  }

  // ⚠️ 1件あたりの上限。実績のない店で大口の不正注文が通ると、
  //    チャージバック時にNAKAMAが全額をかぶる（取り分は20%なのに）。
  //    実績がたまると自動で外れる（src/lib/shop-risk.ts）。
  const limit = checkOrderAmountLimit(q.quote.chargeAmount, shop.maxOrderAmount);
  if (!limit.ok) return { error: limit.reason };

  const code = generateOrderCode(new Date());
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

  const order = await prisma.shopOrder.create({
    data: {
      code, shopId, buyerMemberId: m.id, status: "pending", mode,
      subtotal: q.quote.subtotal,
      shippingFee: q.quote.shippingFee,
      discountAmount: q.quote.discount.amountOff,
      discountNote:
        q.quote.discount.applied.length > 0
          ? q.quote.discount.applied.map((a) => a.name).join("・")
          : null,
      buyerFeeRate: q.quote.buyerFeeRate, buyerFeeAmount: q.quote.buyerFeeAmount,
      sellerFeeRate: q.quote.sellerFeeRate, sellerFeeAmount: q.quote.sellerFeeAmount,
      feeAmount: q.quote.feeAmount,
      payoutAmount: q.quote.payoutAmount,
      chargeAmount: q.quote.chargeAmount,
      ...ship,
      desiredDeliveryDate,
      desiredDeliverySlot,
      receiptName,
      items: {
        create: q.lines.map((l) => ({
          offeringId: l.offeringId,
          titleSnapshot: l.title,
          priceSnapshot: l.unitPrice,
          // ⚠️ 税率も注文時点のスナップショット。領収書はこれで出す。
          taxRateSnapshot: l.taxRate,
          imageSnapshot: l.image,
          quantity: l.quantity,
          lineTotal: l.lineTotal,
        })),
      },
    },
  });

  // ⚠️ 値引きを使った記録は**注文を作った時点**で入れる。支払い完了を待つと、
  //    同じクーポンで何件でも会計に進めてしまう（100枚限定が破られる）。
  //    支払い前にキャンセルされたら消す（cancelPendingShopOrder）。
  if (q.quote.discount.applied.length > 0) {
    await prisma.shopDiscountRedemption.createMany({
      data: q.quote.discount.applied.map((a) => ({
        discountId: a.id,
        memberId: m.id,
        orderId: order.id,
        amountOff: a.amountOff,
      })),
      skipDuplicates: true,
    });
  }

  try {
    // ⚠️ コンビニ・銀行振込は**延着通知型**。入金までは status=pending のまま在庫を押さえる。
    //    履行は webhook の checkout.session.async_payment_succeeded で行う。
    const methods: ("card" | "konbini" | "customer_balance")[] = ["card"];
    if (shop.acceptKonbini) methods.push("konbini");
    if (shop.acceptBankTransfer) methods.push("customer_balance");

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      currency: "jpy",
      payment_method_types: methods,
      ...(shop.acceptBankTransfer
        ? {
            payment_method_options: {
              customer_balance: {
                funding_type: "bank_transfer" as const,
                bank_transfer: { type: "jp_bank_transfer" as const },
              },
            },
            customer_creation: "always" as const,
          }
        : {}),
      // ⚠️ 明細は「商品」「送料」「購入手数料」を分けて見せる。
      //    購入手数料を黙って足すと、特商法の「商品代金以外の必要料金」に反する。
      line_items: [
        ...q.lines.map((l) => ({
          quantity: l.quantity,
          price_data: {
            currency: "jpy",
            unit_amount: l.unitPrice,
            product_data: { name: l.title },
          },
        })),
        ...(q.quote.shippingFee > 0
          ? [{ quantity: 1, price_data: { currency: "jpy", unit_amount: q.quote.shippingFee, product_data: { name: "送料" } } }]
          : []),
        ...(q.quote.buyerFeeAmount > 0
          ? [{ quantity: 1, price_data: { currency: "jpy", unit_amount: q.quote.buyerFeeAmount, product_data: { name: "購入手数料" } } }]
          : []),
      ],
      payment_intent_data: {
        // ⚠️ ここが肝。Stripeが出店者へ直接送金し、NAKAMAは手数料だけ受け取る。
        //    NAKAMAの口座を資金が通過しないので、資金移動業の論点を避けられる。
        application_fee_amount: q.quote.feeAmount,
        transfer_data: { destination: shop.stripeAccountId },

        // ⚠️⚠️ **on_behalf_of を外さないこと。**
        //   これを付けると「決済の主体（settlement merchant）」が出店者になり、
        //   **買い手のカード明細に出店者の店名が出る**。外すとプラットフォーム側の
        //   明細表記が使われる。このStripeアカウントは FireRocket / mind2d と同居していて
        //   statement_descriptor が `FIREROCKET / ファイアーロケット` なので、
        //   外すと「飛騨牛を買ったのに明細がFIREROCKET」になりチャージバックを招く。
        //   決済ページのブランディングも出店者のものになる。
        //   前提：出店者のConnectアカウントに card_payments capability があること
        //   （createConnectAccount で requested 済み）。
        on_behalf_of: shop.stripeAccountId,

        metadata: { nakama_order_code: code },
      },
      // ⚠️⚠️ **値引きはStripe側にも必ず反映する。**
      //    line_items は定価のままなので、ここを忘れると Stripe は定価で請求し、
      //    webhook の金額照合（fulfillShopOrder）で弾かれて注文が履行されない。
      //    Stripe は負の line_item を受け付けないので、その場かぎりのクーポンを作って当てる。
      //    合計＝(商品 − 値引き) ＋ 送料 ＋ 購入手数料 ＝ chargeAmount でぴったり一致する。
      ...(q.quote.discount.amountOff > 0
        ? {
            discounts: [
              {
                coupon: (
                  await stripe.coupons.create({
                    amount_off: q.quote.discount.amountOff,
                    currency: "jpy",
                    duration: "once",
                    name: q.quote.discount.applied.map((a) => a.name).join("・").slice(0, 40),
                    // ⚠️ 使い捨て。1回使われたら無効になるので、他の注文に流用できない。
                    max_redemptions: 1,
                    metadata: { nakama_order_code: code },
                  })
                ).id,
              },
            ],
          }
        : {}),
      client_reference_id: code,
      metadata: { nakama_order_code: code, nakama_shop_id: shopId },
      success_url: `${base}/orders/${code}?paid=1`,
      cancel_url: `${base}/cart?canceled=${code}`,
    });

    await prisma.shopOrder.update({
      where: { id: order.id },
      data: { stripeCheckoutId: session.id },
    });
    if (!session.url) return { error: "決済画面を開けませんでした。もう一度お試しください。" };
    return { redirectTo: session.url };
  } catch (e) {
    // 決済を始められなかった注文は残さない
    await prisma.shopOrder.delete({ where: { id: order.id } }).catch(() => {});
    return { error: e instanceof Error ? e.message : "決済を開始できませんでした。" };
  }
}
