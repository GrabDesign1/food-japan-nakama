"use server";

// 案内メール配信の操作（事務局）。2026-12-02。
//
// ⚠️⚠️ **「送信をはじめる」で全件が一気に飛ぶわけではない。** 1日の上限まで送って止まり、
//    翌日の日次バッチが続きを送る。立ち上げたばかりの送信ドメインを守るため。
// ⚠️⚠️ **テスト送信を必ず先に通す。** 5,666件は取り消せない。
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { getSessionUser, isAdminRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { unsubUrlFor } from "@/lib/mail-unsub";
import { sendOutreachEmail } from "@/lib/email";
import { fillUnsub, WARMUP_PER_DAY } from "@/lib/outreach-core";
import { sendOutreachBatch } from "@/lib/outreach";

export type OutreachState = { ok?: boolean; error?: string; message?: string };

const s = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");

async function guard() {
  const su = await getSessionUser();
  if (!su || !isAdminRole(su.app.role)) return null;
  return su;
}

/** 1日の上限として選べる値。⚠️ 勝手な大きい数を入れさせない */
export const ALLOWED_LIMITS = [...WARMUP_PER_DAY] as number[];

/** テスト送信（自分あて1通）。名簿の1件目の文面をそのまま送る。 */
export async function sendOutreachTest(_prev: OutreachState, fd: FormData): Promise<OutreachState> {
  const su = await guard();
  if (!su) return { error: "権限がありません。" };

  const id = s(fd.get("id"));
  const to = s(fd.get("testTo")) || su.app.email;
  if (!to) return { error: "テストの宛先が分かりません。" };

  const row = await prisma.outreachRecipient.findFirst({
    where: { outreachId: id, status: "pending" },
    orderBy: [{ batch: "asc" }, { createdAt: "asc" }],
    select: { subject: true, body: true },
  });
  if (!row) return { error: "まだ送る宛先がありません。" };

  const url = unsubUrlFor(to);
  const body = fillUnsub(row.body, url);
  // ⚠️ ここで止まるのは本文の作りが壊れている合図。本番で気づくより、テストで気づく。
  if (!body) return { error: "本文に配信停止リンクの目印（{UNSUB}）がありません。取り込みをやり直してください。" };

  try {
    await sendOutreachEmail({ to, subject: row.subject, body, unsubUrl: url });
  } catch (e) {
    return { error: `送信できませんでした：${String(e).slice(0, 200)}` };
  }
  await writeAudit(su, "outreach.test", { targetType: "outreach", targetId: id, detail: to });
  return { ok: true, message: `${to} に1通送りました。受信箱で確かめてください。` };
}

/** 送信をはじめる／止める。 */
export async function setOutreachStatus(_prev: OutreachState, fd: FormData): Promise<OutreachState> {
  const su = await guard();
  if (!su) return { error: "権限がありません。" };

  const id = s(fd.get("id"));
  const next = s(fd.get("next"));
  if (!["sending", "paused", "draft"].includes(next)) return { error: "指定が正しくありません。" };

  const c = await prisma.outreach.findUnique({ where: { id }, select: { id: true, name: true, dailyLimit: true } });
  if (!c) return { error: "見つかりません。" };

  await prisma.outreach.update({ where: { id }, data: { status: next } });
  await writeAudit(su, `outreach.${next}`, { targetType: "outreach", targetId: id, detail: c.name });
  revalidatePath("/admin/mail/outreach");

  if (next === "sending") {
    // ⚠️ 応答を待たせない。1日分を送り終えたら止まる（残りは翌日の日次バッチ）。
    after(async () => {
      await sendOutreachBatch(id, c.dailyLimit).catch((e) => console.error("[outreach] 初回の送信で失敗:", e));
    });
    return { ok: true, message: `送信をはじめました。今日は最大 ${c.dailyLimit} 通まで送ります。` };
  }
  return { ok: true, message: next === "paused" ? "止めました。" : "下書きに戻しました。" };
}

/** 1日の上限を変える。 */
export async function setOutreachLimit(_prev: OutreachState, fd: FormData): Promise<OutreachState> {
  const su = await guard();
  if (!su) return { error: "権限がありません。" };

  const id = s(fd.get("id"));
  const limit = Number(s(fd.get("dailyLimit")));
  if (!ALLOWED_LIMITS.includes(limit)) return { error: "選べる値ではありません。" };

  await prisma.outreach.update({ where: { id }, data: { dailyLimit: limit } });
  await writeAudit(su, "outreach.limit", { targetType: "outreach", targetId: id, detail: String(limit) });
  revalidatePath("/admin/mail/outreach");
  return { ok: true, message: `1日 ${limit} 通までにしました。` };
}
