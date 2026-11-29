/**
 * 【Resend の webhook 署名検証】2026-11-30。
 *
 * Resend は Svix 形式の署名を送ってくる。`svix` パッケージは入れず、自前で検証する
 * （依存を増やさない・中で何をしているか見えるようにする）。
 *
 * 仕組み：
 *   署名対象 = `${svix-id}.${svix-timestamp}.${生のボディ}`
 *   鍵       = `whsec_` を外して base64 デコードしたもの
 *   署名     = HMAC-SHA256 を base64 にしたもの
 *   ヘッダ   = `svix-signature: v1,xxxx v1,yyyy`（スペース区切りで複数入りうる＝鍵の入れ替え中）
 *
 * ⚠️⚠️ **フェイルクローズ。** 署名が無い・鍵が無い・検証に失敗したものは、すべて拒否する。
 *    ここを通すと、誰でも「このアドレスはバウンスした」と送って**任意の人を配信停止にできる**。
 * ⚠️⚠️ **時刻のずれを見る。** 古い本物のリクエストをそのまま投げ直す（リプレイ）のを防ぐ。
 *
 * ⚠️ このファイルはDBにも環境変数にも触らない（鍵と現在時刻は引数）。テストのため。
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const WEBHOOK_TOLERANCE_SEC = 5 * 60;

export type VerifyInput = {
  id: string | null;
  timestamp: string | null;
  signature: string | null;
  body: string;
  secret: string;
  nowSec: number;
};

export type VerifyResult = { ok: true } | { ok: false; reason: string };

export function verifyResendSignature(v: VerifyInput): VerifyResult {
  if (!v.secret) return { ok: false, reason: "secret not configured" };
  if (!v.id || !v.timestamp || !v.signature) return { ok: false, reason: "missing signature headers" };

  const ts = Number(v.timestamp);
  if (!Number.isFinite(ts)) return { ok: false, reason: "bad timestamp" };
  if (Math.abs(v.nowSec - ts) > WEBHOOK_TOLERANCE_SEC) return { ok: false, reason: "timestamp out of tolerance" };

  let key: Buffer;
  try {
    key = Buffer.from(v.secret.replace(/^whsec_/, ""), "base64");
  } catch {
    return { ok: false, reason: "bad secret" };
  }
  if (key.length === 0) return { ok: false, reason: "bad secret" };

  const expected = createHmac("sha256", key)
    .update(`${v.id}.${v.timestamp}.${v.body}`)
    .digest("base64");

  // ⚠️ ヘッダには複数の署名が入りうる（鍵の入れ替え中）。1つでも合えば通す。
  const given = v.signature.split(" ").map((p) => p.split(",").pop() ?? "");
  const exp = Buffer.from(expected, "utf8");
  for (const g of given) {
    const got = Buffer.from(g, "utf8");
    if (got.length === exp.length && timingSafeEqual(got, exp)) return { ok: true };
  }
  return { ok: false, reason: "signature mismatch" };
}

/** テスト・検証用に、正しい署名を作る。 */
export function makeResendSignature(id: string, timestamp: string, body: string, secret: string): string {
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  return `v1,${createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest("base64")}`;
}

// ── バウンスの種類を決める ─────────────────────────────

export type BounceKind = "hard" | "soft" | "complaint" | "other";

/**
 * Resend のイベントから、どう扱うかを決める。
 *
 * ⚠️⚠️ **hard（宛先が存在しない）と complaint（迷惑メール報告）は即停止。**
 *    送り続けるとドメイン評価が落ち、ログイン認証メールまで届かなくなる。
 * ⚠️ soft（一時的・容量超過・サーバー不調）は即停止しない。3回で停止する
 *    （1回の不調で、生きている宛先を切ってしまわないため）。
 */
export function classifyBounce(type: string, bounceType?: string | null): BounceKind {
  if (type === "email.complained") return "complaint";
  if (type !== "email.bounced") return "other";
  const b = (bounceType ?? "").toLowerCase();
  if (b.includes("hard") || b === "permanent") return "hard";
  if (b.includes("soft") || b === "transient") return "soft";
  // ⚠️ 種類が分からないバウンスは soft 扱い。即停止すると、生きている宛先を切る恐れがある。
  return "soft";
}

export const SOFT_BOUNCE_LIMIT = 3;

/** soft バウンスが何回目かで、止めるかを決める。 */
export function shouldSuppressSoft(countIncludingThis: number): boolean {
  return countIncludingThis >= SOFT_BOUNCE_LIMIT;
}
