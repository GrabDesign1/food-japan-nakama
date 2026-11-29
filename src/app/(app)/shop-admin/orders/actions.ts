"use server";

// 発送の登録。2026-11-29。
// ⚠️ 自分の店の注文しか触れない。

import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { getOrCreateMemberForUser } from "@/lib/member";
import { prisma } from "@/lib/db";
import { notifyShopOrderShipped } from "@/lib/email";
import { syncShopRisk } from "@/lib/shop";

export type ShipOrderState = { ok?: string; error?: string };

export async function markShipped(_prev: ShipOrderState, fd: FormData): Promise<ShipOrderState> {
  const su = await getSessionUser();
  if (!su) return { error: "ログインしてからお試しください。" };
  const me = await getOrCreateMemberForUser(su);

  const orderId = String(fd.get("orderId") ?? "");
  const carrier = String(fd.get("trackingCarrier") ?? "").trim() || null;
  const tracking = String(fd.get("trackingNumber") ?? "").trim() || null;

  const order = await prisma.shopOrder.findFirst({
    where: { id: orderId, shop: { memberId: me.id } },
    include: { shop: true },
  });
  if (!order) return { error: "この注文は操作できません。" };
  if (order.status !== "paid" && order.status !== "preparing") {
    return { error: "この注文はいま発送登録できません。" };
  }

  await prisma.shopOrder.update({
    where: { id: order.id },
    data: { status: "shipped", shippedAt: new Date(), trackingCarrier: carrier, trackingNumber: tracking },
  });

  // 発送が1件増えたので、信用を見直す（条件を満たせば据え置きと上限が外れる）
  await syncShopRisk(order.shopId).catch((e) =>
    console.error("[shop-risk] 再判定に失敗:", e)
  );

  const buyers = await prisma.user.findMany({
    where: { memberId: order.buyerMemberId },
    select: { email: true },
  });
  await notifyShopOrderShipped({
    buyerEmails: buyers.map((u) => u.email).filter(Boolean),
    code: order.code,
    shopName: order.shop.name,
    carrier, trackingNumber: tracking,
  }).catch((e) => console.error("[shop-order] 発送メールの送信に失敗:", e));

  revalidatePath("/shop-admin/orders");
  return { ok: `${order.code} を発送済みにしました。` };
}
