/**
 * 【配信停止】DB・環境変数に触る側。計算は `mail-unsub-core.ts`（テスト8件）。
 */
import { createHmac } from "node:crypto";
import { prisma } from "@/lib/db";
import { signUnsubToken, verifyUnsubToken, normalizeEmail } from "@/lib/mail-unsub-core";

/**
 * 署名の鍵。
 * ⚠️⚠️ `MAIL_UNSUB_SECRET` を設定すること。未設定のときは `DATABASE_URL` から
 *    HMACで導出する（サーバーにしか無い値・再起動しても同じ・URLは復元できない）。
 *    ⚠️ **導出鍵のままでも動くが、DATABASE_URL を変えると過去のリンクが全部切れる。**
 *       切れたリンクを押した人は配信停止できない＝迷惑メール報告に直結する。
 */
function unsubKey(): string {
  const explicit = process.env.MAIL_UNSUB_SECRET;
  if (explicit && explicit.length >= 16) return explicit;
  const seed = process.env.DATABASE_URL ?? "nakama-dev-fallback";
  return createHmac("sha256", seed).update("mail-unsub-v1").digest("hex");
}

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

export function unsubUrlFor(email: string): string {
  return `${APP_URL}/unsubscribe/${signUnsubToken(email, unsubKey())}`;
}

export function emailFromUnsubToken(token: string): string | null {
  return verifyUnsubToken(token, unsubKey());
}

/** 配信停止に入れる（何度押しても同じ結果）。 */
export async function suppress(email: string, reason: string, note?: string): Promise<void> {
  const e = normalizeEmail(email);
  if (!e) return;
  await prisma.mailSuppression.upsert({
    where: { email: e },
    create: { email: e, reason, note },
    // ⚠️ すでに止まっている人の理由を上書きしない（本人の停止を、あとのバウンスで塗り替えない）
    update: {},
  });
}

export async function isSuppressed(email: string): Promise<boolean> {
  const e = normalizeEmail(email);
  return (await prisma.mailSuppression.count({ where: { email: e } })) > 0;
}

/**
 * 宛先の配列から、止まっているものを除く。
 * ⚠️ 1件ずつ問い合わせない（216件で216クエリになる）。まとめて1回で引く。
 */
export async function removeSuppressed<T extends { email: string }>(
  targets: T[]
): Promise<{ ok: T[]; removed: number }> {
  if (targets.length === 0) return { ok: [], removed: 0 };
  const emails = [...new Set(targets.map((t) => normalizeEmail(t.email)))];
  const rows = await prisma.mailSuppression.findMany({
    where: { email: { in: emails } },
    select: { email: true },
  });
  const blocked = new Set(rows.map((r) => r.email));
  const ok = targets.filter((t) => !blocked.has(normalizeEmail(t.email)));
  return { ok, removed: targets.length - ok.length };
}
