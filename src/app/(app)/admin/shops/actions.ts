"use server";

// 出店審査（事務局）。2026-11-29。
// ⚠️ 審査で見るのは3つ：①特商法の表記が埋まっているか ②お酒を扱うなら免許番号
//    ③食品表示が入っているか。ここを通すと、お店が公開可能になる。

import { revalidatePath } from "next/cache";
import { getSessionUser, isAdminRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { canOpenShop } from "@/lib/shop";
import { syncShopRisk } from "@/lib/shop";

export type ReviewState = { ok?: string; error?: string };

export async function reviewShop(_prev: ReviewState, fd: FormData): Promise<ReviewState> {
  const su = await getSessionUser();
  if (!su || !isAdminRole(su.app.role)) return { error: "権限がありません。" };

  const shopId = String(fd.get("shopId") ?? "");
  const decision = String(fd.get("decision") ?? "");
  const note = String(fd.get("note") ?? "").trim();
  if (!shopId || !["approved", "rejected"].includes(decision)) return { error: "入力が不正です。" };
  if (decision === "rejected" && !note) return { error: "差し戻すときは理由を書いてください。出店者に表示されます。" };

  const shop = await prisma.shop.findUnique({ where: { id: shopId } });
  if (!shop) return { error: "お店が見つかりませんでした。" };

  const updated = await prisma.shop.update({
    where: { id: shopId },
    data: {
      reviewStatus: decision,
      reviewNote: note || null,
      reviewedAt: new Date(),
      reviewedBy: su.email,
      // 差し戻したら即座に閉じる（公開中でも止める）
      ...(decision === "rejected" ? { isOpen: false } : {}),
    },
  });

  // 承認し、かつStripeと特商法がそろっていれば、その場で公開する
  if (decision === "approved") {
    const gate = canOpenShop(updated);
    if (gate.ok && !updated.isOpen) {
      await prisma.shop.update({ where: { id: shopId }, data: { isOpen: true } });
      revalidatePath("/admin/shops");
      return { ok: `「${updated.name}」を承認し、公開しました。` };
    }
    revalidatePath("/admin/shops");
    return { ok: `「${updated.name}」を承認しました。公開まであと：${gate.ok ? "なし" : gate.missing.join("・")}` };
  }

  revalidatePath("/admin/shops");
  return { ok: `「${updated.name}」を差し戻しました。` };
}

/** 料率プランの割り当て（大口・卸の個別対応）。 */
export async function assignFeePlan(_prev: ReviewState, fd: FormData): Promise<ReviewState> {
  const su = await getSessionUser();
  if (!su || !isAdminRole(su.app.role)) return { error: "権限がありません。" };

  const shopId = String(fd.get("shopId") ?? "");
  const feePlanId = String(fd.get("feePlanId") ?? "");
  if (!shopId) return { error: "入力が不正です。" };

  await prisma.shop.update({
    where: { id: shopId },
    data: { feePlanId: feePlanId || null },
  });
  revalidatePath("/admin/shops");
  return { ok: "料率を変更しました。※すでに確定した注文の料率は変わりません。" };
}

/** 公開の一時停止・再開。 */
export async function toggleShopOpen(_prev: ReviewState, fd: FormData): Promise<ReviewState> {
  const su = await getSessionUser();
  if (!su || !isAdminRole(su.app.role)) return { error: "権限がありません。" };
  const shopId = String(fd.get("shopId") ?? "");
  const shop = await prisma.shop.findUnique({ where: { id: shopId } });
  if (!shop) return { error: "お店が見つかりませんでした。" };

  if (!shop.isOpen) {
    const gate = canOpenShop(shop);
    if (!gate.ok) return { error: `まだ公開できません：${gate.missing.join("・")}` };
  }
  await prisma.shop.update({ where: { id: shopId }, data: { isOpen: !shop.isOpen } });
  revalidatePath("/admin/shops");
  return { ok: shop.isOpen ? "公開を止めました。" : "公開しました。" };
}

/**
 * 事務局が手で「信用あり」にする／戻す。
 * ⚠️ 信用ありにすると、入金の据え置き（14日）と1件あたりの上限（10万円）が外れる。
 *    長い付き合いのある生産者に機械的な条件を当てないための逃がし口。
 * ⚠️ 外した瞬間から、その店の事故はNAKAMAが全額かぶる。押す前に相手を確かめること。
 */
export async function setShopTrusted(_prev: ReviewState, fd: FormData): Promise<ReviewState> {
  const su = await getSessionUser();
  if (!su || !isAdminRole(su.app.role)) return { error: "権限がありません。" };

  const shopId = String(fd.get("shopId") ?? "");
  const trust = String(fd.get("trust") ?? "") === "1";

  const shop = await prisma.shop.findUnique({ where: { id: shopId } });
  if (!shop) return { error: "お店が見つかりませんでした。" };

  await prisma.shop.update({
    where: { id: shopId },
    data: {
      trustedAt: trust ? new Date() : null,
      trustedBy: trust ? su.email : null,
    },
  });

  // DBとStripeの入金予定に反映する
  const risk = await syncShopRisk(shopId);

  revalidatePath("/admin/shops");
  return {
    ok: trust
      ? `「${shop.name}」の制限を外しました（入金は${risk.payoutDelayDays}日据え置き・1件あたりの上限なし）。`
      : `「${shop.name}」を通常の制限に戻しました（入金${risk.payoutDelayDays}日据え置き・1件あたり${(risk.maxOrderAmount ?? 0).toLocaleString()}円まで）。`,
  };
}
