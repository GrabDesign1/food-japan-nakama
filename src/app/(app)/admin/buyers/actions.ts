"use server";

// 卸バイヤーの承認（事務局）。2026-11-29。
//
// ⚠️⚠️ **卸価格は出店者の生命線。** 小売業者を装った消費者に卸値が見えると、
//    その生産者の既存の販路（道の駅・直売所・自社EC）の価格が成り立たなくなる。
//    「NAKAMAに出したら安売りがバレた」は、出店者が二度と戻ってこない事故。
//    だから自動では承認しない。事務局が実在と業態を見てから手で付ける。

import { revalidatePath } from "next/cache";
import { getSessionUser, isAdminRole } from "@/lib/auth";
import { prisma } from "@/lib/db";

export type BuyerState = { ok?: string; error?: string };

const s = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");

export async function setWholesaleApproval(
  _prev: BuyerState,
  fd: FormData
): Promise<BuyerState> {
  const su = await getSessionUser();
  if (!su || !isAdminRole(su.app.role)) return { error: "権限がありません。" };

  const memberId = s(fd.get("memberId"));
  const approve = s(fd.get("approve")) === "on";

  const member = await prisma.member.findUnique({
    where: { id: memberId },
    select: { id: true, name: true },
  });
  if (!member) return { error: "会員が見つかりませんでした。" };

  await prisma.member.update({
    where: { id: memberId },
    data: approve
      ? { wholesaleApprovedAt: new Date(), wholesaleApprovedBy: su.app.id }
      : // ⚠️ 取り消しは両方 null に戻す。片方だけ残すと「誰が承認したか」の記録が嘘になる。
        { wholesaleApprovedAt: null, wholesaleApprovedBy: null },
  });

  revalidatePath("/admin/buyers");
  return {
    ok: approve
      ? `${member.name} を卸バイヤーとして承認しました。卸価格が見えるようになります。`
      : `${member.name} の卸バイヤー承認を取り消しました。`,
  };
}
