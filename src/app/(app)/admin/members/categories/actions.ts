"use server";

/**
 * 会員種別の一括確定（2026-12-01）。
 *
 * ⚠️⚠️ **ここで必ず検査する。** 元の事故は `onegaizar-sync.ts` が
 *    選択肢に存在しない `"その他"` を204社に書き込んだことだった。
 *    画面から来た値をそのまま信じると、同じことがもう一度起きる。
 */
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { CATEGORY_L1, l2Options } from "@/lib/member-taxonomy";

export type SaveState = { ok?: boolean; error?: string; message?: string };

export type CategoryEntry = { id: string; l1: string; l2: string };

export async function saveMemberCategories(entries: CategoryEntry[]): Promise<SaveState> {
  const su = await requireAdmin();

  if (!Array.isArray(entries) || entries.length === 0) {
    return { error: "保存するものがありません。" };
  }
  // ⚠️ 一度に扱う数に上限を置く（画面が時間切れになるのを防ぐ）
  if (entries.length > 500) {
    return { error: "一度に保存できるのは500件までです。分けて保存してください。" };
  }

  // ── 検査。1件でも不正なら**何も書かない** ──
  for (const e of entries) {
    if (!e?.id) return { error: "会員の指定がありません。" };
    if (!CATEGORY_L1.includes(e.l1)) {
      return { error: `「${e.l1}」は会員種別の選択肢にありません。` };
    }
    if (e.l2 && !l2Options(e.l1).includes(e.l2)) {
      return { error: `「${e.l1}」に「${e.l2}」という細分類はありません。` };
    }
  }

  // ⚠️ 自分のテナントの会員だけ。他テナントのIDを混ぜられても書き換えない
  const ids = entries.map((e) => e.id);
  const owned = await prisma.member.findMany({
    where: { id: { in: ids }, tenantId: su.app.tenantId },
    select: { id: true },
  });
  const ownedIds = new Set(owned.map((m) => m.id));
  const targets = entries.filter((e) => ownedIds.has(e.id));
  if (targets.length === 0) return { error: "対象の会員が見つかりませんでした。" };

  await prisma.$transaction(
    targets.map((e) =>
      prisma.member.update({
        where: { id: e.id },
        data: { categoryL1: e.l1, categoryL2: e.l2 || null },
      })
    )
  );

  await writeAudit(su, "member.category_bulk_set", {
    targetType: "member",
    targetId: targets.map((t) => t.id).slice(0, 20).join(","),
    detail: `会員種別をまとめて設定：${targets.length}件`,
  });

  revalidatePath("/admin/members/categories");
  revalidatePath("/admin/members");
  return { ok: true, message: `${targets.length}社の会員種別を保存しました。` };
}
