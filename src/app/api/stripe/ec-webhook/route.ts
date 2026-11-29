// EC（マーケットプレイス）専用の Stripe Webhook。2026-11-29。
//
// ⚠️ 会費・クレジットの Webhook（/api/stripe/webhook）とは**別のアカウント・別の署名鍵**。
//    混ぜないこと。理由＝src/lib/stripe-ec.ts の冒頭。
// - フェイルクローズ：シークレット未設定・署名なし・検証失敗はすべて拒否する
// - 冪等化：event.id を stripe_events に記録し、同じイベントは一度だけ処理する
// - 処理失敗時は 500 を返して Stripe の再送に乗せる
import type { NextRequest } from "next/server";
import Stripe from "stripe";
import { stripeEc, ecWebhookSecret } from "@/lib/stripe-ec";
import { prisma } from "@/lib/db";
import { fulfillShopOrder, cancelPendingShopOrder, markShopOrderRefunded } from "@/lib/shop-order";

function idOf(v: string | { id: string } | null | undefined): string | null {
  if (!v) return null;
  return typeof v === "string" ? v : v.id;
}

export async function POST(req: NextRequest) {
  const sig = req.headers.get("stripe-signature");

  if (!stripeEc || !ecWebhookSecret) {
    console.error("[ec webhook] Stripeの鍵／署名シークレットが未設定のため拒否しました");
    return new Response("webhook not configured", { status: 500 });
  }
  if (!sig) {
    console.error("[ec webhook] stripe-signature ヘッダのないリクエストを拒否しました");
    return new Response("missing signature", { status: 400 });
  }

  const body = await req.text();
  let event: Stripe.Event;
  try {
    event = stripeEc.webhooks.constructEvent(body, sig, ecWebhookSecret);
  } catch (e) {
    console.error("[ec webhook] 署名検証に失敗:", e instanceof Error ? e.message : e);
    return new Response("invalid signature", { status: 400 });
  }

  // 冪等化。会費側と同じ stripe_events を使う（event.id はアカウントを跨いでも衝突しない）。
  try {
    await prisma.stripeEvent.create({ data: { id: event.id, type: event.type } });
  } catch (e) {
    const isDuplicate =
      typeof e === "object" && e !== null && "code" in e && (e as { code?: string }).code === "P2002";
    if (!isDuplicate) {
      console.error("[ec webhook] イベント記録に失敗（再送させます）:", e);
      return new Response("record error", { status: 500 });
    }
    const known = await prisma.stripeEvent.findUnique({ where: { id: event.id } });
    if (known?.processedAt) return new Response("duplicate");
  }

  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const session = event.data.object as Stripe.Checkout.Session;
        // 非同期決済（コンビニ等）は入金前に履行しない
        if (session.payment_status !== "paid") break;
        const code = session.metadata?.nakama_order_code;
        if (!code) break;
        await fulfillShopOrder(code, {
          paymentIntentId: idOf(session.payment_intent as string | { id: string } | null),
          amountTotal: session.amount_total ?? null,
          currency: session.currency ?? null,
          sessionId: session.id,
        });
        break;
      }

      case "checkout.session.async_payment_failed":
      case "checkout.session.expired": {
        const session = event.data.object as Stripe.Checkout.Session;
        const code = session.metadata?.nakama_order_code;
        if (!code) break;
        // ⚠️ 在庫は決済完了まで減らしていないので、戻す処理は要らない。
        await cancelPendingShopOrder(
          code,
          event.type === "checkout.session.expired" ? "期限切れ" : "決済失敗"
        );
        break;
      }

      case "charge.refunded":
      case "charge.dispute.created": {
        // ⚠️ destination charge では、返金も不審請求もNAKAMAの残高から引かれる。
        const pi =
          event.type === "charge.refunded"
            ? idOf((event.data.object as Stripe.Charge).payment_intent as string | { id: string } | null)
            : idOf((event.data.object as Stripe.Dispute).payment_intent as string | { id: string } | null);
        if (!pi) break;
        const amount =
          event.type === "charge.refunded"
            ? (event.data.object as Stripe.Charge).amount_refunded
            : (event.data.object as Stripe.Dispute).amount;
        await markShopOrderRefunded(pi, event.type === "charge.refunded" ? "refund" : "dispute", amount ?? null);
        break;
      }

      default:
        break;
    }
  } catch (e) {
    console.error(`[ec webhook] ${event.type} の処理に失敗（再送させます）:`, e);
    return new Response("handler error", { status: 500 });
  }

  await prisma.stripeEvent
    .update({ where: { id: event.id }, data: { processedAt: new Date() } })
    .catch((e) => console.error("[ec webhook] processedAtの記録に失敗:", e));

  return new Response("ok");
}
