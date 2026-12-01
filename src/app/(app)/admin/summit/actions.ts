"use server";

// サミット公式サイトからの取り込み（2026-12-01 ユーザー指示「連携」）。
//
// ⚠️⚠️ **押した結果を必ず画面に返す。** 何件入ったか分からないと、事務局は
//    「動いたのか」を判断できない（既存の Onegaizar 取り込みと同じ作法）。
// ⚠️ 1回で読むのは 40ページまで。残りがあれば「もう一度押す」で続きから入る。
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { writeAudit } from "@/lib/audit";
import { syncSessions, syncSpeakers } from "@/lib/summit-program";
import { findSummitEvent } from "@/lib/summit-share-shared";

export type ProgramState = { ok?: boolean; error?: string; message?: string };

function slugOf(fd: FormData): string {
  return String(fd.get("eventSlug") ?? "");
}

export async function importSessions(_prev: ProgramState, fd: FormData): Promise<ProgramState> {
  const su = await requireAdmin();
  const slug = slugOf(fd);
  const ev = findSummitEvent(slug);
  if (!ev) return { error: "開催が選ばれていません。" };

  const r = await syncSessions(su.app.tenantId, slug);
  if (!r.ok) return { error: r.error ?? "取り込めませんでした。" };

  await writeAudit(su, "summit.sessions.sync", {
    targetType: "summit",
    targetId: slug,
    detail: `公式サイトからセッションを取り込み：新規${r.created}／更新${r.updated}／下げた${r.removed}`,
  }).catch((e) => console.error("[summit] 監査ログに失敗:", e));

  revalidatePath("/admin/summit");
  revalidatePath(`/summit/${slug}`);
  return {
    ok: true,
    message:
      `${ev.shortName}：${r.read}ページ読み、新しく${r.created}件・更新${r.updated}件。` +
      (r.removed ? `公式サイトから消えていた${r.removed}件を下げました。` : "") +
      (r.remaining ? `⚠️ あと${r.remaining}ページ残っています。もう一度押してください。` : ""),
  };
}

export async function importSpeakers(_prev: ProgramState, fd: FormData): Promise<ProgramState> {
  const su = await requireAdmin();
  const slug = slugOf(fd);
  const ev = findSummitEvent(slug);
  if (!ev) return { error: "開催が選ばれていません。" };

  const r = await syncSpeakers(su.app.tenantId, slug);
  if (!r.ok) return { error: r.error ?? "取り込めませんでした。" };

  await writeAudit(su, "summit.speakers.sync", {
    targetType: "summit",
    targetId: slug,
    detail: `公式サイトから登壇者を取り込み：新規${r.created}／更新${r.updated}／会員と結んだ${r.linkedMembers}`,
  }).catch((e) => console.error("[summit] 監査ログに失敗:", e));

  revalidatePath("/admin/summit");
  revalidatePath(`/summit/${slug}`);
  return {
    ok: true,
    message:
      `${ev.shortName}：${r.read}人ぶん読み、新しく${r.created}人・更新${r.updated}人。` +
      `社名が一致した会員 ${r.linkedMembers}社に、公式の登壇ページを結びました。` +
      (r.remaining ? `⚠️ あと${r.remaining}人ぶん残っています。もう一度押してください。` : ""),
  };
}
