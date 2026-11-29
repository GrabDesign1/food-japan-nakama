"use server";

// 配送方法と送料表。2026-11-29（STORES実査を受けて作り直し）。
//
// ⚠️⚠️ **送料を注文ごとに自由入力させないための仕組み。**
//    手数料の対象は商品代金のみなので、送料が自由だと
//    「商品1円＋送料9,999円」で手数料を回避できる。表から自動計算して構造で塞ぐ。
// ⚠️ 配送方法は出店者が自由に作れる（宅配便・クール便・路線便…）。
//    固定3種にすると「大口は路線便」のような実務が表現できない。

import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { getOrCreateMemberForUser } from "@/lib/member";
import { prisma } from "@/lib/db";
import { PREFECTURES } from "@/lib/member-taxonomy";
import { SHIPPING_KINDS } from "@/lib/ec-core";

export type ShipState = { ok?: string; error?: string };

const s = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");
const num = (v: FormDataEntryValue | null) => {
  const t = s(v).replace(/[^\d]/g, "");
  return t === "" ? null : Number(t);
};

/** 自分の店を取る。無ければ null。 */
async function myShop() {
  const su = await getSessionUser();
  if (!su) return null;
  const m = await getOrCreateMemberForUser(su);
  return prisma.shop.findUnique({ where: { memberId: m.id } });
}

/** 配送方法を追加・改名する。 */
export async function saveShippingMethod(_prev: ShipState, fd: FormData): Promise<ShipState> {
  const shop = await myShop();
  if (!shop) return { error: "先にお店をつくってください。" };

  const id = s(fd.get("id"));
  const name = s(fd.get("name"));
  if (!name) return { error: "配送方法の名前を入れてください（例：クール便）。" };
  const kind = s(fd.get("kind"));
  if (!SHIPPING_KINDS.some((k) => k.key === kind)) return { error: "温度帯の指定が不正です。" };
  const leadTimeDays = num(fd.get("leadTimeDays"));

  if (id) {
    // ⚠️ 自分の店の配送方法しか触れない
    const own = await prisma.shopShippingMethod.findFirst({ where: { id, shopId: shop.id } });
    if (!own) return { error: "この配送方法は編集できません。" };
    await prisma.shopShippingMethod.update({ where: { id }, data: { name, kind, leadTimeDays } });
  } else {
    const count = await prisma.shopShippingMethod.count({ where: { shopId: shop.id } });
    await prisma.shopShippingMethod.create({
      data: { shopId: shop.id, name, kind, leadTimeDays, sortOrder: count },
    });
  }
  revalidatePath("/shop-admin/shipping");
  return { ok: id ? "配送方法を変えました。" : `「${name}」を追加しました。` };
}

/** 配送方法を消す。⚠️ 使っている商品があれば消させない。 */
export async function deleteShippingMethod(_prev: ShipState, fd: FormData): Promise<ShipState> {
  const shop = await myShop();
  if (!shop) return { error: "お店がありません。" };
  const id = s(fd.get("id"));
  const own = await prisma.shopShippingMethod.findFirst({ where: { id, shopId: shop.id } });
  if (!own) return { error: "この配送方法は削除できません。" };

  const used = await prisma.offering.count({ where: { ecShippingMethodId: id } });
  if (used > 0) {
    return { error: `「${own.name}」は${used}件の商品で使われています。先に商品の配送方法を変えてください。` };
  }
  await prisma.shopShippingMethod.delete({ where: { id } });
  revalidatePath("/shop-admin/shipping");
  return { ok: `「${own.name}」を削除しました。` };
}

/** 送料（配送方法 × 都道府県）を保存する。 */
export async function saveShippingRate(_prev: ShipState, fd: FormData): Promise<ShipState> {
  const shop = await myShop();
  if (!shop) return { error: "先にお店をつくってください。" };

  const shippingMethodId = s(fd.get("shippingMethodId"));
  const method = await prisma.shopShippingMethod.findFirst({
    where: { id: shippingMethodId, shopId: shop.id },
  });
  if (!method) return { error: "配送方法を選んでください。" };

  const prefRaw = s(fd.get("prefecture"));
  const prefecture = prefRaw === "" ? null : prefRaw;
  if (prefecture !== null && !PREFECTURES.includes(prefecture)) return { error: "都道府県の指定が不正です。" };

  const fee = num(fd.get("fee"));
  if (fee === null || fee < 0) return { error: "送料を0以上で入れてください。" };
  const freeThreshold = num(fd.get("freeThreshold"));

  // ⚠️ Postgres の一意制約は NULL 同士を重複と見なさない（NULLS DISTINCT が既定）ので、
  //    全国一律（prefecture=null）の行はアプリ側で重複を防ぐ。
  const existing = await prisma.shopShippingRate.findFirst({
    where: { shopId: shop.id, shippingMethodId, prefecture },
  });
  if (existing) {
    await prisma.shopShippingRate.update({ where: { id: existing.id }, data: { fee, freeThreshold } });
  } else {
    await prisma.shopShippingRate.create({
      data: {
        shopId: shop.id,
        shippingMethodId,
        // 旧列は必須なので温度帯を入れておく（表示には使わない）
        shippingType: method.kind,
        prefecture,
        fee,
        freeThreshold,
      },
    });
  }
  revalidatePath("/shop-admin/shipping");
  return { ok: `${method.name}／${prefecture ?? "全国一律"} の送料を保存しました。` };
}

export async function deleteShippingRate(_prev: ShipState, fd: FormData): Promise<ShipState> {
  const shop = await myShop();
  if (!shop) return { error: "お店がありません。" };
  const id = s(fd.get("id"));
  const row = await prisma.shopShippingRate.findFirst({ where: { id, shopId: shop.id } });
  if (!row) return { error: "この設定は削除できません。" };
  await prisma.shopShippingRate.delete({ where: { id } });
  revalidatePath("/shop-admin/shipping");
  return { ok: "削除しました。" };
}

/** 複数の配送方法が混ざったときの計算方法。 */
export async function saveShippingCalcMode(_prev: ShipState, fd: FormData): Promise<ShipState> {
  const shop = await myShop();
  if (!shop) return { error: "お店がありません。" };
  const mode = s(fd.get("shippingCalcMode"));
  if (mode !== "highest" && mode !== "sum") return { error: "計算方法の指定が不正です。" };
  await prisma.shop.update({ where: { id: shop.id }, data: { shippingCalcMode: mode } });
  revalidatePath("/shop-admin/shipping");
  return {
    ok: mode === "highest"
      ? "一番高い送料でまとめて発送する設定にしました。"
      : "配送方法ごとに送料を合算する設定にしました。",
  };
}
