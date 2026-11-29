"use server";

// 送料表。2026-11-29。
//
// ⚠️⚠️ **送料を注文ごとに自由入力させないための表。**
//    手数料の対象は商品代金のみなので、出店者が送料を自由に決められると
//    「商品1円＋送料9,999円」で手数料を回避できてしまう。
//    料率で縛るのではなく、この表から自動計算することで構造的に塞ぐ。

import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { getOrCreateMemberForUser } from "@/lib/member";
import { prisma } from "@/lib/db";
import { PREFECTURES } from "@/lib/member-taxonomy";

export type ShipState = { ok?: string; error?: string };

export async function saveShippingRate(_prev: ShipState, fd: FormData): Promise<ShipState> {
  const su = await getSessionUser();
  if (!su) return { error: "ログインしてからお試しください。" };
  const me = await getOrCreateMemberForUser(su);
  const shop = await prisma.shop.findUnique({ where: { memberId: me.id } });
  if (!shop) return { error: "先にお店をつくってください。" };

  const shippingType = String(fd.get("shippingType") ?? "normal");
  const prefRaw = String(fd.get("prefecture") ?? "").trim();
  const prefecture = prefRaw === "" ? null : prefRaw;
  if (prefecture !== null && !PREFECTURES.includes(prefecture)) return { error: "都道府県の指定が不正です。" };

  const fee = Number(String(fd.get("fee") ?? "").replace(/[^\d]/g, ""));
  if (!Number.isFinite(fee) || fee < 0) return { error: "送料を0以上で入れてください。" };

  const thrRaw = String(fd.get("freeThreshold") ?? "").replace(/[^\d]/g, "");
  const freeThreshold = thrRaw === "" ? null : Number(thrRaw);

  // ⚠️ upsert が使えない。Postgres の一意制約は NULL 同士を重複と見なさない
  //    （NULLS DISTINCT が既定）ので、全国一律（prefecture=null）の行は
  //    制約では1本に保てない。アプリ側で findFirst して重複を防ぐ。
  const existing = await prisma.shopShippingRate.findFirst({
    where: { shopId: shop.id, shippingType, prefecture },
  });
  if (existing) {
    await prisma.shopShippingRate.update({ where: { id: existing.id }, data: { fee, freeThreshold } });
  } else {
    await prisma.shopShippingRate.create({
      data: { shopId: shop.id, shippingType, prefecture, fee, freeThreshold },
    });
  }

  revalidatePath("/shop-admin/shipping");
  return { ok: prefecture ? `${prefecture}の送料を保存しました。` : "全国一律の送料を保存しました。" };
}

export async function deleteShippingRate(_prev: ShipState, fd: FormData): Promise<ShipState> {
  const su = await getSessionUser();
  if (!su) return { error: "ログインしてからお試しください。" };
  const me = await getOrCreateMemberForUser(su);
  const shop = await prisma.shop.findUnique({ where: { memberId: me.id } });
  if (!shop) return { error: "お店がありません。" };

  const id = String(fd.get("id") ?? "");
  // ⚠️ 自分の店の行しか消せないこと
  const row = await prisma.shopShippingRate.findFirst({ where: { id, shopId: shop.id } });
  if (!row) return { error: "この設定は削除できません。" };

  await prisma.shopShippingRate.delete({ where: { id } });
  revalidatePath("/shop-admin/shipping");
  return { ok: "削除しました。" };
}
