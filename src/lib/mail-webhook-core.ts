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

export type VerifyResult =
  /** keyForm＝どの鍵の解釈で通ったか（ログ用。分かったら候補を1つに絞る） */
  | { ok: true; keyForm?: string }
  | { ok: false; reason: string };

export function verifyResendSignature(v: VerifyInput): VerifyResult {
  if (!v.secret) return { ok: false, reason: "secret not configured" };
  if (!v.id || !v.timestamp || !v.signature) return { ok: false, reason: "missing signature headers" };

  const ts = Number(v.timestamp);
  if (!Number.isFinite(ts)) return { ok: false, reason: "bad timestamp" };
  if (Math.abs(v.nowSec - ts) > WEBHOOK_TOLERANCE_SEC) return { ok: false, reason: "timestamp out of tolerance" };

  // ⚠️⚠️ **鍵の解釈を1つに決め打ちしない。** 2026-11-30、本物のバウンスで
  //    `signature mismatch` が出た。Svix の標準は「`whsec_` を外して base64 デコード」だが、
  //    貼り付け時に前後の空白が混じる・`whsec_` が付かない形で配られる、といった食い違いがある。
  //    ⚠️ 候補を順に試すのは**安全**（どの解釈でも、正しい秘密を知らなければ署名は作れない）。
  //    ⚠️ どれで通ったかをログに出す。分かったらここを1つに絞ること。
  const raw = v.secret.trim();
  const stripped = raw.replace(/^whsec_/i, "");
  const candidates: { label: string; key: Buffer }[] = [];
  try {
    const b = Buffer.from(stripped, "base64");
    if (b.length > 0) candidates.push({ label: "base64(whsec除去)", key: b });
  } catch {
    /* 無視して次の候補へ */
  }
  candidates.push({ label: "そのまま(whsec除去)", key: Buffer.from(stripped, "utf8") });
  candidates.push({ label: "そのまま(whsec込み)", key: Buffer.from(raw, "utf8") });
  if (candidates.length === 0) return { ok: false, reason: "bad secret" };

  const signed = `${v.id}.${v.timestamp}.${v.body}`;
  // ⚠️ ヘッダには複数の署名が入りうる（鍵の入れ替え中）。1つでも合えば通す。
  const given = v.signature.split(" ").map((p) => p.split(",").pop() ?? "");

  for (const c of candidates) {
    const expected = createHmac("sha256", c.key).update(signed).digest("base64");
    const exp = Buffer.from(expected, "utf8");
    for (const g of given) {
      const got = Buffer.from(g, "utf8");
      if (got.length === exp.length && timingSafeEqual(got, exp)) {
        return { ok: true, keyForm: c.label };
      }
    }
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

// ── 自分が送ったメールかを見分ける ───────────────────────────

/**
 * 【From からドメインを取り出す】2026-12-05。
 * `"名前" <a@b.jp>` も `a@b.jp` も扱う。
 * ⚠️ 取り出せなければ null。**分からないものを自分のものとして扱わない。**
 */
export function senderDomain(from: string | null | undefined): string | null {
  if (!from) return null;
  const m = from.match(/@([A-Za-z0-9.-]+)/);
  if (!m) return null;
  return m[1].toLowerCase().replace(/\.+$/, "");
}

/**
 * 【自分の送信ドメインの一覧】2026-12-05。
 *
 * ⚠️⚠️ **この Resend アカウントは NAKAMA 専用ではない。** 2026-11-30 実測で、直近15日
 *    10,832通のうち onegaizar.com が 10,359通。webhook はアカウント単位で飛ぶので、
 *    絞らないと**別プロジェクトの宛先が NAKAMA のデータベースに入る**。
 * ⚠️⚠️ **送信ドメインは1つではない。** 会員向け（`EMAIL_FROM` ＝ grab-design.com）と
 *    案内メール（`OUTREACH_EMAIL_FROM` ＝ news.food-japan-summit.jp）は別物。
 *    片方だけ見ていると、**案内メールのバウンスが配信停止に反映されない**。
 *    2026-12-05 実測：`MAIL_OWN_DOMAINS` が未設定で、案内メール分が素通りしていた。
 *    → 環境変数を足し忘れても効くように、**送信元の定義から自動で集める**。
 * ⚠️ `MAIL_OWN_DOMAINS`（カンマ区切り）があれば、そちらだけを使う（手で増やす逃げ道）。
 */
export function ownDomainsFrom(env: {
  ownDomains?: string | null;
  emailFrom?: string | null;
  outreachFrom?: string | null;
}): string[] {
  const explicit = (env.ownDomains ?? "")
    .split(",")
    .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
    .filter(Boolean);
  if (explicit.length > 0) return Array.from(new Set(explicit));

  const derived = [env.emailFrom, env.outreachFrom]
    .map((f) => senderDomain(f))
    .filter((d): d is string => Boolean(d));
  return Array.from(new Set(derived));
}

/**
 * 【自分が送ったメールか】2026-12-05。
 *
 * ⚠️⚠️ **ドメインは完全一致で見る。** 以前は `from.endsWith(ドメイン)` も見ていたが、
 *    それだと `evil-grab-design.com` が `grab-design.com` に一致してしまい、
 *    他人の送信を自分のものとして扱える（＝任意の宛先を勝手に配信停止にできる）。
 * ⚠️ 判断できないときは false。取りこぼすほうが、他プロジェクトの宛先を
 *    抱え込むより安全。
 */
export function isOwnSender(from: string | null | undefined, domains: string[]): boolean {
  if (domains.length === 0) return false;
  const d = senderDomain(from);
  return d !== null && domains.includes(d);
}
