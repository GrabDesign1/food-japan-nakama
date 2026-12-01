/**
 * 【案内メールを「誰に・何通まで」送るかの判断】2026-12-02。
 *
 * ⚠️⚠️ このファイルは prisma にも環境変数にも触らない（vitest から直に呼ぶため）。
 *    DBを触る処理は `outreach.ts` 側。
 */
import { normalizeEmail } from "@/lib/mail-unsub-core";
import { UNSUB_PLACEHOLDER } from "@/lib/outreach-compose";

/**
 * 1日に送る上限の目安（ウォームアップ）。
 *
 * ⚠️⚠️ **新しい送信ドメインは、少しずつ増やす。** `news.food-japan-summit.jp` は
 *    2026-12-01 に作ったばかりで、受信側に実績が1通も無い。
 *    初日から数千通出すと、Gmail に「見たことのないドメインが大量送信している」と
 *    判定され、以後は**何を送っても迷惑メール箱に入る**。一度落ちた評価は戻りにくい。
 * ⚠️ 日数は「送り始めてから何日目か」。止めた日は数に入れない。
 */
export const WARMUP_PER_DAY = [50, 100, 200, 400, 800, 1200, 1600] as const;

/** 送り始めて `dayIndex` 日目（0始まり）に送ってよい通数 */
export function warmupLimit(dayIndex: number): number {
  if (dayIndex < 0) return 0;
  const i = Math.min(dayIndex, WARMUP_PER_DAY.length - 1);
  return WARMUP_PER_DAY[i];
}

/** 見るからに宛先にならないものを弾く。⚠️ ここで弾いた分は送らずに skipped にする */
export function isSendableEmail(raw: string): boolean {
  const e = normalizeEmail(raw);
  if (!e) return false;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return false;
  // 日本語ドメイン・全角が混ざった行が名簿にある
  if (/[^\x20-\x7e]/.test(e)) return false;
  if (e.length > 254) return false;
  return true;
}

/**
 * 本文の `{UNSUB}` を実際のURLに差し替える。
 *
 * ⚠️⚠️ **目印が無い本文は送らない（null を返す）。** 配信停止リンクの無い広告メールは
 *    特定電子メール法に反するうえ、止めたい人が止められず迷惑メール報告に直行する。
 *    「とりあえず末尾に足す」はしない。本文の作りが壊れていることに気づけなくなる。
 */
export function fillUnsub(body: string, url: string): string | null {
  if (!body.includes(UNSUB_PLACEHOLDER)) return null;
  if (!/^https?:\/\//.test(url)) return null;
  return body.split(UNSUB_PLACEHOLDER).join(url);
}

export type Candidate = {
  id: string;
  email: string;
  /** "A" を先に送る */
  batch: string;
};

/**
 * 今から送る宛先を選ぶ。
 *
 * ⚠️⚠️ **停止リストに載っている人は、status が pending でも送らない。**
 *    名簿を作ってから送り終わるまでに日をまたぐので、その間に「止めて」を押した人がいる。
 * ⚠️ 同じアドレスが2回入っていたら1回だけにする（名簿の取り込み漏れ対策）。
 */
export function pickSendable(
  candidates: Candidate[],
  blocked: Set<string>,
  limit: number
): { send: Candidate[]; skip: { id: string; reason: string }[] } {
  const send: Candidate[] = [];
  const skip: { id: string; reason: string }[] = [];
  const seen = new Set<string>();

  // A → B の順。同じ組の中は渡された順のまま
  const ordered = [...candidates].sort((a, b) => (a.batch === b.batch ? 0 : a.batch < b.batch ? -1 : 1));

  for (const c of ordered) {
    const e = normalizeEmail(c.email);
    if (!isSendableEmail(e)) {
      skip.push({ id: c.id, reason: "invalid" });
      continue;
    }
    if (blocked.has(e)) {
      skip.push({ id: c.id, reason: "suppressed" });
      continue;
    }
    if (seen.has(e)) {
      skip.push({ id: c.id, reason: "duplicate" });
      continue;
    }
    seen.add(e);
    if (send.length < limit) send.push(c);
  }
  return { send, skip };
}

/** 画面に出す進み具合 */
export type Progress = {
  total: number;
  sent: number;
  pending: number;
  failed: number;
  skipped: number;
};

export function percentDone(p: Progress): number {
  if (p.total <= 0) return 0;
  return Math.round(((p.sent + p.skipped) / p.total) * 100);
}

/**
 * この調子だと、残りが送り終わるのは何日後か。
 * ⚠️ 0 通/日のときは「分からない」を返す（0除算で Infinity を画面に出さない）。
 */
export function daysLeft(pending: number, perDay: number): number | null {
  if (pending <= 0) return 0;
  if (perDay <= 0) return null;
  return Math.ceil(pending / perDay);
}
