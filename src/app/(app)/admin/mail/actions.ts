"use server";

// セグメント配信（事務局）。2026-11-29。
//
// ⚠️⚠️ **いきなり本送信させない。** 「テスト送信 → 件数を見る → 送る」の順にする。
//    216名に送り間違えると取り消せない。
// ⚠️⚠️ **広告は同意者にしか送れない**（特定電子メール法）。種別の判断は書き手に任せず、
//    画面で「勧誘が入っていたら広告」と明示する。
// ⚠️ 送信そのものは既存の `EmailJob`（中断しても再開する・二重送信しない）に載せる。

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { getSessionUser, isAdminRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { resolveSegment } from "@/lib/mail-segment";
import { fillTemplate, leftoverTags, type SegmentKey } from "@/lib/mail-segment-core";
import { removeSuppressed } from "@/lib/mail-unsub";
import { runEmailJob, type JobTarget } from "@/lib/email-job";
import { sendAdminMessageEmail } from "@/lib/email";
import { writeAudit } from "@/lib/audit";

export type MailState = { ok?: boolean; error?: string; message?: string };

const s = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");

async function guard() {
  const su = await getSessionUser();
  if (!su || !isAdminRole(su.app.role)) return null;
  return su;
}

/** 送る前のテスト送信（自分あて1通）。 */
export async function sendTestMail(_prev: MailState, fd: FormData): Promise<MailState> {
  const su = await guard();
  if (!su) return { error: "権限がありません。" };

  const subject = s(fd.get("subject")).slice(0, 120);
  const body = s(fd.get("body"));
  const kind = s(fd.get("kind")) === "ad" ? "ad" : "notice";
  const to = s(fd.get("testTo")) || su.app.email;
  if (!subject || !body) return { error: "件名と本文を入れてください。" };
  if (!to) return { error: "テストの宛先が分かりません。" };

  // ⚠️ テストでも差し込みを通す。素の {{会社名}} のまま送ってしまう事故を、ここで見つける。
  const filled = fillTemplate(body, { memberName: "テスト株式会社", personName: "テスト" });

  try {
    await sendAdminMessageEmail({
      to, subject: `[テスト] ${subject}`, body: filled,
      kind, senderName: su.app.name || "担当者",
    });
  } catch (e) {
    return { error: `テスト送信に失敗しました：${e instanceof Error ? e.message : String(e)}` };
  }
  return { ok: true, message: `${to} にテスト送信しました。届いた内容と、配信停止リンクを確かめてください。` };
}

/** 本送信。 */
export async function sendSegmentMail(_prev: MailState, fd: FormData): Promise<MailState> {
  const su = await guard();
  if (!su) return { error: "権限がありません。" };

  const segment = s(fd.get("segment")) as SegmentKey;
  const kind = s(fd.get("kind")) === "ad" ? "ad" : "notice";
  const subject = s(fd.get("subject")).slice(0, 120);
  const body = s(fd.get("body"));
  // ⚠️⚠️ **本当に送るときだけ合い言葉を打たせる。** 押し間違いで216名に飛ぶのを防ぐ。
  const confirm = s(fd.get("confirm"));

  if (!subject) return { error: "件名を入れてください。" };
  if (!body) return { error: "本文を入れてください。" };

  const leftover = leftoverTags(body);
  if (leftover.length > 0) {
    return { error: `本文に使えない差し込みタグがあります：${leftover.join("・")}。使えるのは {{会社名}} と {{担当者名}} だけです。` };
  }

  const targets = await resolveSegment(su.app.tenantId, segment, kind);
  const { ok: finalTargets, removed: suppressed } = await removeSuppressed(targets);

  if (finalTargets.length === 0) {
    return { error: suppressed > 0 ? `宛先がすべて配信停止でした（${suppressed}件）。` : "宛先が0件です。" };
  }
  if (confirm !== String(finalTargets.length)) {
    return { error: `確認のため、送信先の件数（${finalTargets.length}）を半角数字で入れてください。` };
  }

  // ⚠️ 差し込みは**宛先ごとに本文が変わる**。EmailJob は本文1つしか持てないので、
  //    宛先の配列に差し込み済みの本文を持たせず、ここでは共通本文のまま送る。
  //    → 会社名の差し込みが要る配信は、いまは「テスト送信で見た文面がそのまま全員に届く」。
  //    ⚠️⚠️ **差し込みを本送信でも効かせるには EmailJob 側の改修が要る（未実装）。**
  //       いまは本文に {{会社名}} を書かないこと。書いたら下で弾く。
  if (/\{\{/.test(body)) {
    return { error: "いまの一斉配信は差し込みに対応していません。{{会社名}} などを使わず、共通の文面にしてください。" };
  }

  const jobTargets: JobTarget[] = finalTargets.map((t) => ({
    memberId: t.memberId, memberName: t.memberName, email: t.email,
  }));

  const job = await prisma.emailJob.create({
    data: {
      tenantId: su.app.tenantId,
      createdByUserId: su.app.id,
      createdByName: su.app.name || "担当者",
      kind, subject, body,
      targets: jobTargets as unknown as Prisma.InputJsonValue,
      suppressedCount: suppressed,
    },
    select: { id: true },
  });

  await writeAudit(su, "member.bulk_email_send", {
    targetType: "member",
    detail: `セグメント=${segment} / ${kind === "ad" ? "広告あり" : "利用案内"} / 宛先${jobTargets.length}件 / 配信停止${suppressed}件 / 件名=${subject.slice(0, 60)}`,
  });

  after(() => runEmailJob(job.id).catch((e) => console.error("[mail] 送信に失敗:", e)));

  revalidatePath("/admin/mail");
  return {
    ok: true,
    message: `${jobTargets.length}件へ送信を開始しました。${suppressed > 0 ? `（配信停止の${suppressed}件は除いています）` : ""}進み具合はこの画面で見られます。`,
  };
}

/** 事務局が手で配信停止に入れる／外す。 */
export async function toggleSuppression(_prev: MailState, fd: FormData): Promise<MailState> {
  const su = await guard();
  if (!su) return { error: "権限がありません。" };
  const email = s(fd.get("email")).toLowerCase();
  const remove = s(fd.get("remove")) === "1";
  if (!email) return { error: "メールアドレスを入れてください。" };

  if (remove) {
    // ⚠️ 本人が止めたものを事務局が勝手に戻さない。戻せるのは「手で入れた」ものだけ。
    const row = await prisma.mailSuppression.findUnique({ where: { email } });
    if (!row) return { error: "その宛先は配信停止になっていません。" };
    if (row.reason !== "manual") {
      return { error: "本人の停止・バウンスによる停止は解除できません（本人の意思のため）。" };
    }
    await prisma.mailSuppression.delete({ where: { email } });
  } else {
    await prisma.mailSuppression.upsert({
      where: { email },
      create: { email, reason: "manual", note: `${su.app.name ?? ""} が追加` },
      update: {},
    });
  }
  revalidatePath("/admin/mail");
  return { ok: true, message: remove ? "配信停止を解除しました。" : "配信停止に追加しました。" };
}
