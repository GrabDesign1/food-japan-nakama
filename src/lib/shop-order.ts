// EC注文の履行。2026-11-29。
//
// ⚠️⚠️ **支払額をサーバー側で突合してから履行する。**
//    既存の課金で踏んだ「決済額の未検証でPremium昇格」と同じ穴を作らない。
// ⚠️ 在庫はここ（決済完了）で減らす。カートや決済開始では減らさない。
//    開始時に減らすと、決済をやめた人のぶんだけ在庫が消える。

import { prisma } from "@/lib/db";
import { notifyShopOrderPaid } from "@/lib/email";

/** 注文に紐づく人たちのメールアドレス。 */
async function emailsOf(memberId: string): Promise<string[]> {
  const us = await prisma.user.findMany({ where: { memberId }, select: { email: true } });
  return us.map((u) => u.email).filter(Boolean);
}

export async function fulfillShopOrder(
  code: string,
  stripeInfo: { paymentIntentId: string | null; amountTotal: number | null; currency: string | null; sessionId: string }
): Promise<void> {
  const order = await prisma.shopOrder.findUnique({
    where: { code },
    include: { items: true, shop: true },
  });
  if (!order) {
    console.error(`[shop-order] 注文が見つかりません: ${code}`);
    return;
  }
  // 冪等：すでに支払い済みなら何もしない（Webhookは重複して届く）
  if (order.status !== "pending") return;

  // ⚠️ 金額と通貨の突合。1円でも違えば履行しない。
  if (stripeInfo.currency && stripeInfo.currency.toLowerCase() !== "jpy") {
    console.error(`[shop-order] 通貨が違う: ${code} ${stripeInfo.currency}`);
    return;
  }
  if (stripeInfo.amountTotal !== null && stripeInfo.amountTotal !== order.chargeAmount) {
    console.error(
      `[shop-order] 支払額が注文と一致しない: ${code} stripe=${stripeInfo.amountTotal} order=${order.chargeAmount}`
    );
    return;
  }

  await prisma.$transaction(async (tx) => {
    await tx.shopOrder.update({
      where: { id: order.id },
      data: {
        status: "paid",
        paidAt: new Date(),
        stripePaymentIntentId: stripeInfo.paymentIntentId,
      },
    });

    // 在庫を減らす（在庫管理していない商品＝null は触らない）
    for (const it of order.items) {
      if (!it.offeringId) continue;
      await tx.offering.updateMany({
        where: { id: it.offeringId, ecStock: { not: null } },
        data: { ecStock: { decrement: it.quantity } },
      });
    }

    // 買ったぶんをカートから消す
    const cart = await tx.cart.findFirst({
      where: { memberId: order.buyerMemberId, shopId: order.shopId },
    });
    if (cart) {
      const ids = order.items.map((i) => i.offeringId).filter((v): v is string => !!v);
      await tx.cartItem.deleteMany({ where: { cartId: cart.id, offeringId: { in: ids } } });
    }
  });

  // ⚠️ 在庫がマイナスになったら0に戻す（同時購入の競合）。売り切れとして扱う。
  await prisma.offering.updateMany({ where: { ecStock: { lt: 0 } }, data: { ecStock: 0 } });

  const [buyerEmails, sellerEmails] = await Promise.all([
    emailsOf(order.buyerMemberId),
    emailsOf(order.shop.memberId),
  ]);

  await notifyShopOrderPaid({
    buyerEmails, sellerEmails,
    code: order.code,
    shopName: order.shop.name,
    items: order.items.map((i) => ({ title: i.titleSnapshot, quantity: i.quantity, lineTotal: i.lineTotal })),
    subtotal: order.subtotal,
    shippingFee: order.shippingFee,
    buyerFeeAmount: order.buyerFeeAmount,
    chargeAmount: order.chargeAmount,
    payoutAmount: order.payoutAmount,
    shipName: order.shipName,
    shipPrefecture: order.shipPrefecture,
  }).catch((e) => console.error("[shop-order] 注文メールの送信に失敗:", e));
}

/** 決済が失敗・期限切れになった注文を閉じる。在庫は減らしていないので戻す処理は不要。 */
export async function cancelPendingShopOrder(code: string, reason: string): Promise<void> {
  const o = await prisma.shopOrder.findUnique({ where: { code }, select: { id: true, status: true } });
  if (!o || o.status !== "pending") return;

  await prisma.shopOrder.updateMany({
    where: { code, status: "pending" },
    data: { status: "cancelled", cancelledAt: new Date(), cancelReason: reason },
  });

  // ⚠️ 支払う前にやめた注文は、クーポンを**使ったことにしない**。
  //    残すと「カートに入れて離脱しただけ」で1人1回のクーポンを使い切ってしまうし、
  //    100枚限定が実際には配れない枚数になる。
  await prisma.shopDiscountRedemption.deleteMany({ where: { orderId: o.id } });
}

/**
 * 返金・チャージバックを受けて注文を閉じる。
 * ⚠️ destination charge では、返金も不審請求も**NAKAMAの残高から引かれる**。
 *    出店者の残高からは transfer reversal で別途回収する（いまは手動。/admin/shop-orders）。
 * ⚠️ ここで status を refunded にしておくと、shop-risk の信用判定が自動で厳しくなる
 *    （返金が1件でもある店は、条件を満たしても制限が外れない）。
 */
export async function markShopOrderRefunded(
  paymentIntentId: string,
  kind: "refund" | "dispute",
  refundedAmount: number | null
): Promise<void> {
  const order = await prisma.shopOrder.findUnique({ where: { stripePaymentIntentId: paymentIntentId } });
  if (!order) return;
  if (order.status === "refunded") return;

  await prisma.shopOrder.update({
    where: { id: order.id },
    data: {
      status: "refunded",
      refundedAmount,
      cancelledAt: new Date(),
      cancelReason: kind === "refund" ? "返金" : "不審請求（チャージバック）",
    },
  });
  console.warn(
    `[shop-order] ${order.code} が${kind === "refund" ? "返金" : "チャージバック"}になりました。` +
      `NAKAMAの残高から引かれます。出店者からの回収（transfer reversal）を検討してください。`
  );
}
