"use server";

// クーポン・まとめて割。2026-11-29（STORES実査 §13.3-13.4 を受けて作成）。
//
// ⚠️⚠️ **手数料は値引き後の小計にかかる。** 出店者が値引きした分だけNAKAMAの取り分も減る。
//    それが「動いた時にだけ手数料を頂戴する」の筋。
// ⚠️ volume（まとめて割）はコード不要で自動。B2B卸のロット割はこれ。
// ⚠️ 計算は src/lib/discount-core.ts（DBに触らない純粋関数・テスト22件）。

import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { getOrCreateMemberForUser } from "@/lib/member";
import { prisma } from "@/lib/db";
import { normalizeCouponCode, generateCouponCode } from "@/lib/discount-core";

export type DiscountState = { ok?: string; error?: string };

const s = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");
const num = (v: FormDataEntryValue | null) => {
  const t = s(v).replace(/[^\d]/g, "");
  return t === "" ? null : Number(t);
};
const date = (v: FormDataEntryValue | null) => {
  const t = s(v);
  if (!t) return null;
  const d = new Date(`${t}T00:00:00+09:00`);
  return Number.isNaN(d.getTime()) ? null : d;
};

async function myShop() {
  const su = await getSessionUser();
  if (!su) return null;
  const me = await getOrCreateMemberForUser(su);
  return prisma.shop.findUnique({ where: { memberId: me.id }, select: { id: true } });
}

export async function saveDiscount(_prev: DiscountState, fd: FormData): Promise<DiscountState> {
  const shop = await myShop();
  if (!shop) return { error: "先にお店の情報を保存してください。" };

  const id = s(fd.get("id")) || null;
  const kind = s(fd.get("kind")) === "volume" ? "volume" : "coupon";
  const name = s(fd.get("name"));
  if (!name) return { error: "名前を入れてください。" };

  const valueType = (() => {
    const v = s(fd.get("valueType"));
    return v === "amount" || v === "free_shipping" ? v : "percent";
  })();
  const value = valueType === "free_shipping" ? 0 : (num(fd.get("value")) ?? 0);

  if (valueType === "percent" && (value < 1 || value > 100)) {
    return { error: "割引率は1〜100％で入れてください。" };
  }
  if (valueType === "amount" && value < 1) {
    return { error: "値引き額を入れてください。" };
  }

  // ── まとめて割 ──
  let minQuantity: number | null = null;
  if (kind === "volume") {
    minQuantity = num(fd.get("minQuantity"));
    if (!minQuantity || minQuantity < 2) {
      return { error: "まとめて割は2点以上から設定してください。" };
    }
  }

  // ── クーポン ──
  let code: string | null = null;
  let minSubtotal: number | null = null;
  let maxRedemptions: number | null = null;
  let oncePerMember = false;
  if (kind === "coupon") {
    code = normalizeCouponCode(s(fd.get("code")));
    if (code.length < 4) return { error: "クーポンコードは4文字以上にしてください。" };
    minSubtotal = num(fd.get("minSubtotal"));
    maxRedemptions = num(fd.get("maxRedemptions"));
    oncePerMember = s(fd.get("oncePerMember")) === "on";
  }

  const startsAt = date(fd.get("startsAt"));
  const endsAt = date(fd.get("endsAt"));
  if (startsAt && endsAt && endsAt < startsAt) {
    return { error: "終了日が開始日より前になっています。" };
  }
  // ⚠️ 終了日はその日の終わりまで有効にする。00:00 のままだと当日の朝に切れる。
  const endsAtEod = endsAt ? new Date(endsAt.getTime() + 24 * 60 * 60 * 1000 - 1000) : null;

  const isActive = s(fd.get("isActive")) !== "off";
  const offeringIds = fd.getAll("offeringIds").map((v) => s(v)).filter(Boolean);

  const data = {
    kind, name, code, isActive, valueType, value,
    minQuantity, minSubtotal, maxRedemptions, oncePerMember,
    startsAt, endsAt: endsAtEod, offeringIds,
  };

  try {
    if (id) {
      // ⚠️ 他店のルールを書き換えられないよう shopId も条件に入れる
      const r = await prisma.shopDiscount.updateMany({ where: { id, shopId: shop.id }, data });
      if (r.count === 0) return { error: "対象が見つかりませんでした。" };
    } else {
      await prisma.shopDiscount.create({ data: { ...data, shopId: shop.id } });
    }
  } catch (e) {
    // ⚠️ (shopId, code) が一意。同じコードを2枚作ると、どちらが効くか分からなくなる。
    if (e instanceof Error && e.message.includes("Unique constraint")) {
      return { error: "そのクーポンコードはすでに使われています。" };
    }
    throw e;
  }

  revalidatePath("/shop-admin/discounts");
  return { ok: id ? "保存しました。" : "作成しました。" };
}

export async function toggleDiscount(_prev: DiscountState, fd: FormData): Promise<DiscountState> {
  const shop = await myShop();
  if (!shop) return { error: "お店が見つかりません。" };
  const id = s(fd.get("id"));
  const next = s(fd.get("next")) === "on";
  await prisma.shopDiscount.updateMany({ where: { id, shopId: shop.id }, data: { isActive: next } });
  revalidatePath("/shop-admin/discounts");
  return { ok: next ? "有効にしました。" : "停止しました。" };
}

export async function deleteDiscount(_prev: DiscountState, fd: FormData): Promise<DiscountState> {
  const shop = await myShop();
  if (!shop) return { error: "お店が見つかりません。" };
  const id = s(fd.get("id"));

  // ⚠️ 使われたことのあるルールは**消さない**。消すと過去の注文の値引きの根拠が消え、
  //    「なぜこの金額だったのか」を説明できなくなる。停止して残す。
  const used = await prisma.shopDiscountRedemption.count({ where: { discountId: id } });
  if (used > 0) {
    await prisma.shopDiscount.updateMany({ where: { id, shopId: shop.id }, data: { isActive: false } });
    revalidatePath("/shop-admin/discounts");
    return { ok: "すでに使われているため、削除せず停止しました。" };
  }

  await prisma.shopDiscount.deleteMany({ where: { id, shopId: shop.id } });
  revalidatePath("/shop-admin/discounts");
  return { ok: "削除しました。" };
}

/** コードの自動生成（STORESの「自動入力」と同じ役割）。 */
export async function suggestCouponCode(): Promise<string> {
  return generateCouponCode();
}
