/**
 * 【案内メールの配信】DB・送信に触る側。判断の計算は `outreach-core.ts`（テストあり）。
 *
 * ⚠️⚠️ **ここに入っているのは NAKAMA の会員ではない。** 過去に商談会・サミットのご案内を
 *    送った名簿。`Member` を作らないこと（会員数・課金・検索がすべて狂う）。
 * ⚠️⚠️ **送るかどうかの最終判断は送信の直前に行う。** 名簿を作ってから送り終わるまで
 *    何日もかかるので、その間に「止めて」を押した人が必ず出る。
 */
import { prisma } from "@/lib/db";
import { normalizeEmail } from "@/lib/mail-unsub-core";
import { unsubUrlFor } from "@/lib/mail-unsub";
import { sendOutreachEmail } from "@/lib/email";
import {
  fillUnsub,
  isSendableEmail,
  pickSendable,
  isRetryable,
  SEND_INTERVAL_MS,
  type Progress,
} from "@/lib/outreach-core";

export type ImportRow = {
  email: string;
  company?: string | null;
  pref?: string | null;
  city?: string | null;
  industry?: string | null;
  /**
   * 送る順番の組。昇順で選ばれる（`pickSendable`）。
   * "A"=11/17の商談会にお誘いした方 / "B"=それ以外の宮崎のご案内先 /
   * "C1"=宮崎にご来場された方 / "C2"=お申し込みのみで未来場の方。
   * ⚠️ C は文面が別（`outreach-compose-attendee.ts`）。A・B用の composer に渡さないこと。
   */
  batch: "A" | "B" | "C1" | "C2";
  subject: string;
  body: string;
};

/**
 * 名簿を取り込む（何度流しても同じ結果になる）。
 * ⚠️⚠️ **すでに送った行（status が pending でない）は書き換えない。** 送信済みを
 *    pending に戻すと二重送信になるし、記録が実際に送った文面と食い違う。
 * ⚠️ 5,666件ある。1件ずつ問い合わせると20分以上かかるので、
 *    既存の照会は1回・新規はまとめて入れる。
 */
export async function importRecipients(
  outreachId: string,
  rows: ImportRow[]
): Promise<{ created: number; updated: number; invalid: number }> {
  let invalid = 0;
  const clean: (ImportRow & { email: string })[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    const email = normalizeEmail(r.email);
    if (!isSendableEmail(email)) {
      invalid++;
      continue;
    }
    if (seen.has(email)) continue; // 同じ名簿の中の重複
    seen.add(email);
    clean.push({ ...r, email });
  }

  const existing = await prisma.outreachRecipient.findMany({
    where: { outreachId },
    select: { id: true, email: true, status: true, subject: true, body: true },
  });
  const byEmail = new Map(existing.map((e) => [e.email, e]));

  const toCreate = clean.filter((r) => !byEmail.has(r.email));
  let created = 0;
  // ⚠️ まとめて入れる。1000件ずつに割る（1クエリのパラメータ数の上限に当たるため）
  for (let i = 0; i < toCreate.length; i += 1000) {
    const chunk = toCreate.slice(i, i + 1000).map((r) => ({
      outreachId,
      email: r.email,
      company: r.company || null,
      pref: r.pref || null,
      city: r.city || null,
      industry: r.industry || null,
      batch: r.batch,
      subject: r.subject,
      body: r.body,
    }));
    const res = await prisma.outreachRecipient.createMany({ data: chunk, skipDuplicates: true });
    created += res.count;
  }

  // ⚠️⚠️ **文面を直すたびに数千件の更新が走る。**
  //    1件ずつ await すると5分、`$transaction` の配列は200件で既定5秒を超えて落ちる
  //    （2026-12-02 に両方踏んだ）。**1文の UPDATE で300件ずつ**書き換える。
  //    ⚠️ 値はプレースホルダで渡す。文字列に埋め込まない。
  const changed = clean
    .map((r) => ({ r, e: byEmail.get(r.email) }))
    .filter(
      (x): x is { r: (typeof clean)[number]; e: (typeof existing)[number] } =>
        !!x.e && x.e.status === "pending" && (x.e.subject !== x.r.subject || x.e.body !== x.r.body)
    );

  const COLS = 8;
  for (let i = 0; i < changed.length; i += 300) {
    const chunk = changed.slice(i, i + 300);
    const values = chunk
      .map((_, k) => {
        const b = k * COLS;
        return `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7},$${b + 8})`;
      })
      .join(",");
    const args = chunk.flatMap(({ r, e }) => [
      e.id,
      r.subject,
      r.body,
      r.company || null,
      r.pref || null,
      r.city || null,
      r.industry || null,
      r.batch,
    ]);
    // ⚠️ @updatedAt は Prisma 側の機能なので、生SQLでは自分で now() を入れる
    await prisma.$executeRawUnsafe(
      `UPDATE outreach_recipients AS t
          SET subject = v.subject, body = v.body, company = v.company, pref = v.pref,
              city = v.city, industry = v.industry, batch = v.batch, updated_at = now()
         FROM (VALUES ${values}) AS v(id, subject, body, company, pref, city, industry, batch)
        WHERE t.id = v.id`,
      ...args
    );
  }

  return { created, updated: changed.length, invalid };
}

/** 進み具合を数える。⚠️ カウンタ列を持たず、毎回この表を数える（ずれない） */
export async function progressOf(outreachId: string): Promise<Progress> {
  const rows = await prisma.outreachRecipient.groupBy({
    by: ["status"],
    where: { outreachId },
    _count: { _all: true },
  });
  const n = (s: string) => rows.find((r) => r.status === s)?._count._all ?? 0;
  const sent = n("sent");
  const pending = n("pending");
  const failed = n("failed");
  const skipped = n("skipped");
  return { total: sent + pending + failed + skipped, sent, pending, failed, skipped };
}

/**
 * 今日の分を送る。戻り値＝実際に送れた件数。
 *
 * ⚠️⚠️ **1通送るごとに status を更新する。** 途中で落ちても、再開したときに
 *    同じ人へもう一度送らないため。まとめて最後に更新してはいけない。
 * ⚠️ status が "sending" のキャンペーンだけ送る。draft / paused は何もしない。
 */
export async function sendOutreachBatch(
  outreachId: string,
  limit: number
): Promise<{ sent: number; failed: number; skipped: number }> {
  const campaign = await prisma.outreach.findUnique({
    where: { id: outreachId },
    select: { id: true, status: true, dailyLimit: true },
  });
  if (!campaign || campaign.status !== "sending") return { sent: 0, failed: 0, skipped: 0 };

  const cap = Math.max(0, Math.min(limit, campaign.dailyLimit));
  if (cap === 0) return { sent: 0, failed: 0, skipped: 0 };

  // ⚠️ 上限より多めに拾う。停止リストで落ちる分があるので、ちょうどだと今日の枠が埋まらない
  const candidates = await prisma.outreachRecipient.findMany({
    where: { outreachId, status: "pending" },
    select: { id: true, email: true, batch: true, subject: true, body: true },
    orderBy: [{ batch: "asc" }, { createdAt: "asc" }],
    take: cap * 3 + 100,
  });
  if (candidates.length === 0) {
    await prisma.outreach.update({ where: { id: outreachId }, data: { status: "done" } });
    return { sent: 0, failed: 0, skipped: 0 };
  }

  // ⚠️⚠️ 送信の直前に、もう一度だけ停止リストを引く
  const blockedRows = await prisma.mailSuppression.findMany({
    where: { email: { in: [...new Set(candidates.map((c) => normalizeEmail(c.email)))] } },
    select: { email: true },
  });
  const blocked = new Set(blockedRows.map((r) => r.email));

  const { send, skip } = pickSendable(candidates, blocked, cap);

  for (const s of skip) {
    await prisma.outreachRecipient.update({
      where: { id: s.id },
      data: { status: "skipped", reason: s.reason },
    });
  }

  let sent = 0;
  let failed = 0;
  let retryLater = 0;
  for (const [n, c] of send.entries()) {
    const row = candidates.find((x) => x.id === c.id);
    if (!row) continue;

    // ⚠️ 2通目からは間隔をあける（Resend は毎秒2通まで）
    if (n > 0 && SEND_INTERVAL_MS > 0) await new Promise((r) => setTimeout(r, SEND_INTERVAL_MS));

    const url = unsubUrlFor(row.email);
    const body = fillUnsub(row.body, url);
    if (!body) {
      // ⚠️ 配信停止リンクを入れられない本文は送らない（法律上も到達率の上でも危険）
      await prisma.outreachRecipient.update({
        where: { id: row.id },
        data: { status: "failed", reason: "配信停止リンクの差し込みに失敗（本文に {UNSUB} が無い）" },
      });
      failed++;
      continue;
    }

    try {
      await sendOutreachEmail({ to: row.email, subject: row.subject, body, unsubUrl: url });
      await prisma.outreachRecipient.update({
        where: { id: row.id },
        data: { status: "sent", sentAt: new Date(), reason: null },
      });
      sent++;
    } catch (e) {
      // ⚠️⚠️ やり直せる失敗（回数制限・一時的な通信エラー）は pending のまま残す。
      //    failed にすると二度と送らないので、その相手に永久に届かなくなる。
      const again = isRetryable(e);
      await prisma.outreachRecipient.update({
        where: { id: row.id },
        data: {
          status: again ? "pending" : "failed",
          reason: `${again ? "あとでやり直す" : "失敗"}：${String(e)}`.slice(0, 500),
        },
      });
      if (again) retryLater++;
      else failed++;
      console.error(`[outreach] 送信${again ? "を後回し" : "失敗"}:`, row.email, e);
      // ⚠️ 回数制限に当たったら、その日はそれ以上投げない（続けても全部弾かれる）
      if (again) break;
    }
  }
  if (retryLater > 0) {
    console.log(`[outreach] ${retryLater}件はあとでやり直します（翌日の日次バッチが送ります）`);
  }

  const left = await prisma.outreachRecipient.count({ where: { outreachId, status: "pending" } });
  if (left === 0) {
    await prisma.outreach.update({ where: { id: outreachId }, data: { status: "done" } });
  }

  return { sent, failed, skipped: skip.length };
}

/**
 * 送信中のキャンペーンを1日1回進める（日次バッチから呼ぶ）。
 * ⚠️ 同時に走らせない。1つずつ順に送る（受信側から見て一度に大量に出さないため）。
 */
export async function runDailyOutreach(): Promise<{ sent: number; failed: number }> {
  const list = await prisma.outreach.findMany({
    where: { status: "sending" },
    select: { id: true, dailyLimit: true },
    orderBy: { createdAt: "asc" },
  });
  let sent = 0;
  let failed = 0;
  for (const c of list) {
    const r = await sendOutreachBatch(c.id, c.dailyLimit);
    sent += r.sent;
    failed += r.failed;
  }
  return { sent, failed };
}
