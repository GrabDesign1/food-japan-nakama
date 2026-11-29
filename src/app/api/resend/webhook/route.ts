// Resend の webhook（バウンス・迷惑メール報告）。2026-11-30。
//
// ⚠️⚠️ **フェイルクローズ。** 鍵未設定・署名なし・検証失敗はすべて拒否する。
//    ここを通すと、誰でも「このアドレスはバウンスした」と投げて
//    **任意の人を勝手に配信停止にできる**。
// ⚠️⚠️ **冪等化する。** Resend は 2xx を返すまで同じイベントを再送する。
//    `svix-id` を記録して二度目は何もしない。これが無いと、
//    **1回のソフトバウンスが3回に数えられて、生きている宛先を切ってしまう**。
// ⚠️ 署名検証そのものは `mail-webhook-core.ts`（DBに触らない・テスト15件）。
//
// Resend 側の設定：Webhooks → Add Endpoint →
//   URL = https://nakama.food-japan-summit.jp/api/resend/webhook
//   イベント = email.bounced / email.complained
//   出てきた署名シークレット（whsec_…）を RESEND_WEBHOOK_SECRET に入れる。
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import {
  verifyResendSignature,
  classifyBounce,
  shouldSuppressSoft,
} from "@/lib/mail-webhook-core";
import { suppress } from "@/lib/mail-unsub";
import { normalizeEmail } from "@/lib/mail-unsub-core";

type ResendPayload = {
  type?: string;
  data?: {
    to?: string[] | string;
    email_id?: string;
    bounce?: { type?: string; subType?: string; message?: string } | null;
    [k: string]: unknown;
  };
};

/** 宛先を取り出す。Resend は配列のことも文字列のこともある。 */
function firstRecipient(d: ResendPayload["data"]): string | null {
  const to = d?.to;
  if (Array.isArray(to)) return to[0] ?? null;
  if (typeof to === "string") return to;
  return null;
}

export async function POST(req: NextRequest) {
  const secret = process.env.RESEND_WEBHOOK_SECRET ?? "";
  const body = await req.text();

  const v = verifyResendSignature({
    id: req.headers.get("svix-id"),
    timestamp: req.headers.get("svix-timestamp"),
    signature: req.headers.get("svix-signature"),
    body,
    secret,
    nowSec: Math.floor(Date.now() / 1000),
  });
  if (!v.ok) {
    console.error("[resend webhook] 拒否:", v.reason);
    // ⚠️ 鍵未設定は設定ミス（500）、それ以外は不正なリクエスト（400）として分ける。
    return new Response(v.reason, { status: v.reason === "secret not configured" ? 500 : 400 });
  }

  let payload: ResendPayload;
  try {
    payload = JSON.parse(body) as ResendPayload;
  } catch {
    return new Response("bad json", { status: 400 });
  }

  const providerId = req.headers.get("svix-id") as string;
  const type = payload.type ?? "";
  const raw = firstRecipient(payload.data);
  if (!raw) {
    // ⚠️ 宛先が読めないイベントは記録だけして 200。再送させても結果は変わらない。
    console.warn("[resend webhook] 宛先が読めませんでした:", type);
    return new Response("ok (no recipient)", { status: 200 });
  }
  const email = normalizeEmail(raw);
  const kind = classifyBounce(type, payload.data?.bounce?.type ?? payload.data?.bounce?.subType);
  const detail =
    payload.data?.bounce?.message ??
    [payload.data?.bounce?.type, payload.data?.bounce?.subType].filter(Boolean).join("/") ??
    null;

  // ── 冪等化。すでに記録があれば何もしない ──
  try {
    await prisma.mailEvent.create({
      data: { providerId, type, email, kind, detail: detail || null },
    });
  } catch (e) {
    // ⚠️ 一意制約に当たった＝再送。処理済みなので 200 を返して再送を止める。
    if (e instanceof Error && e.message.includes("Unique constraint")) {
      return new Response("duplicate", { status: 200 });
    }
    throw e;
  }

  // ── 停止の判断 ──
  if (kind === "hard") {
    // ⚠️⚠️ 宛先が存在しない。送り続けるとドメイン評価が落ち、
    //    **ログイン認証メールまで届かなくなる**。即止める。
    await suppress(email, "hard_bounce", detail || undefined);
    console.log(`[resend webhook] 宛先不明のため配信停止: ${email}`);
  } else if (kind === "complaint") {
    // ⚠️⚠️ 迷惑メール報告。いちばん重い。即止める。
    await suppress(email, "complaint", detail || undefined);
    console.log(`[resend webhook] 迷惑メール報告のため配信停止: ${email}`);
  } else if (kind === "soft") {
    // ⚠️ 一時的な失敗。1回では止めない（生きている宛先を切ってしまう）。
    //    回数はカウンタ列ではなく、記録を数えて出す。
    const count = await prisma.mailEvent.count({ where: { email, kind: "soft" } });
    if (shouldSuppressSoft(count)) {
      await suppress(email, "hard_bounce", `soft bounce ${count}回`);
      console.log(`[resend webhook] ソフトバウンス${count}回のため配信停止: ${email}`);
    }
  }

  return new Response("ok", { status: 200 });
}
