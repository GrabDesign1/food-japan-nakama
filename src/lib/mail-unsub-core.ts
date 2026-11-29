/**
 * 【配信停止リンクの合い言葉】2026-11-29。
 *
 * ⚠️⚠️ **ログイン不要で止められるようにする。** 「ログインして設定画面から」では止められず、
 *    迷惑メール報告を押される。報告が増えると**ドメイン全体の評価が落ち、
 *    ログイン認証メールまで届かなくなる**。止めたい人がすぐ止められることが、到達率を守る。
 * ⚠️⚠️ **URLにメールアドレスを平文で載せない。** 載せると、推測したアドレスで他人を
 *    勝手に配信停止にできるし、リンクが流出した時点でアドレスが漏れる。
 *    `base64url(メール).署名` の形にして、署名が合わないものは受け付けない。
 *
 * ⚠️ このファイルはDBにも環境変数にも触らない（鍵は引数で受け取る）。
 *    理由：vitest が `@/` を解決できず、DBを掴むとテストが書けなくなるため。
 */
import { createHmac, timingSafeEqual } from "node:crypto";

function b64url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function unb64url(s: string): Buffer {
  const t = s.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(t + "=".repeat((4 - (t.length % 4)) % 4), "base64");
}

/** メールアドレスを正規化する（大文字small差・前後の空白で別人にしない）。 */
export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** 配信停止トークンを作る。 */
export function signUnsubToken(email: string, key: string): string {
  const e = normalizeEmail(email);
  const payload = b64url(Buffer.from(e, "utf8"));
  const sig = b64url(createHmac("sha256", key).update(payload).digest()).slice(0, 32);
  return `${payload}.${sig}`;
}

/**
 * トークンを検証してメールアドレスを取り出す。壊れていれば null。
 * ⚠️ 署名の比較は `timingSafeEqual`。1文字ずつ比べると、かかった時間から署名を当てられる。
 */
export function verifyUnsubToken(token: string, key: string): string | null {
  if (typeof token !== "string") return null;
  const i = token.lastIndexOf(".");
  if (i <= 0) return null;
  const payload = token.slice(0, i);
  const sig = token.slice(i + 1);
  if (!/^[A-Za-z0-9_-]+$/.test(payload) || !/^[A-Za-z0-9_-]+$/.test(sig)) return null;

  const expect = b64url(createHmac("sha256", key).update(payload).digest()).slice(0, 32);
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expect, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  const email = unb64url(payload).toString("utf8");
  // ⚠️ 署名が合っていても、中身がメールアドレスの形でなければ受け付けない
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

/**
 * 本文に付ける配信停止の案内（テキスト）。
 * ⚠️ **特定電子メール法の表示義務**：送信者の氏名・住所・配信停止の方法と宛先。
 *    住所と連絡先はテンプレート側（sendAdminMessageEmail）で出している。ここは停止方法。
 */
export function unsubFooterText(url: string): string {
  return [
    "配信の停止をご希望の方は、次のリンクを押してください（ログインは要りません）。",
    url,
  ].join("\n");
}
