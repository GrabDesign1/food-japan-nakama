"use server";

// 台帳の出品を「ネットで売る」状態にする。2026-11-29。
//
// ⚠️ 商品マスターを別に作らない。**台帳（Offering）1行が商品**。二重管理させない。
// ⚠️ `ecPrice` は `priceAmount` と別物。あちらは「1kg◯円・応相談」の交渉前提の
//    提示価格で、決済には使えない。
// ⚠️ 食品カテゴリは、食品表示法の項目が埋まるまで販売を開始させない。

import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { getOrCreateMemberForUser } from "@/lib/member";
import { prisma } from "@/lib/db";
import { isFoodCategory } from "@/lib/offering-taxonomy";
import { MARCHE_CATEGORY_KEYS, guessMarcheCategory } from "@/lib/marche-taxonomy";
import { missingFoodLabels, ALLERGENS_28 } from "@/lib/ec-core";

export type ItemState = { ok?: string; error?: string };

const s = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");
const n = (v: FormDataEntryValue | null) => {
  const t = s(v);
  if (!t) return null;
  const x = Number(t.replace(/[^\d-]/g, ""));
  return Number.isFinite(x) ? Math.trunc(x) : null;
};

export async function saveEcItem(_prev: ItemState, fd: FormData): Promise<ItemState> {
  const su = await getSessionUser();
  if (!su) return { error: "ログインしてからお試しください。" };
  const me = await getOrCreateMemberForUser(su);

  const offeringId = s(fd.get("offeringId"));
  // ⚠️ 自分の出品しか触れないこと
  const offering = await prisma.offering.findFirst({ where: { id: offeringId, memberId: me.id } });
  if (!offering) return { error: "この商品は編集できません。" };

  const enable = s(fd.get("ecEnabled")) === "on";
  const price = n(fd.get("ecPrice"));
  // ⚠️ 卸価格は承認バイヤーにしか見せない。空欄＝卸に出さない。
  const wholesalePrice = n(fd.get("ecWholesalePrice"));

  // ⚠️ マルシェの売り場。選ばれていなければ商品名から推測して埋める。
  //    推測が外れても出店者が選び直せる（勝手に固定しない）。
  const rawMarche = s(fd.get("ecMarcheCategory"));
  const marcheCategory = MARCHE_CATEGORY_KEYS.includes(rawMarche)
    ? rawMarche
    : guessMarcheCategory(offering.title, offering.category);
  const stock = n(fd.get("ecStock"));
  const minQty = n(fd.get("ecMinQuantity"));

  const allergens = ALLERGENS_28.filter((a) => fd.getAll("foodAllergens").includes(a));

  // ⚠️ 自分の店の配送方法しか選べない
  const rawMethodId = s(fd.get("ecShippingMethodId"));
  const shippingMethodId = rawMethodId
    ? (await prisma.shopShippingMethod.findFirst({
        where: { id: rawMethodId, shop: { memberId: me.id } },
        select: { id: true },
      }))?.id ?? null
    : null;
  if (rawMethodId && !shippingMethodId) return { error: "その配送方法は選べません。" };

  const food = {
    foodName: s(fd.get("foodName")) || null,
    foodIngredients: s(fd.get("foodIngredients")) || null,
    foodNetContent: s(fd.get("foodNetContent")) || null,
    foodBestBefore: s(fd.get("foodBestBefore")) || null,
    foodStorage: s(fd.get("foodStorage")) || null,
    foodMaker: s(fd.get("foodMaker")) || null,
  };

  // 販売を開始するときだけ、厳しく見る（下書き保存は通す）
  if (enable) {
    const shop = await prisma.shop.findUnique({ where: { memberId: me.id } });
    if (!shop) return { error: "先にお店をつくってください。" };
    if (price === null || price <= 0) return { error: "販売価格を入れてください。" };
    // ⚠️ 配送方法が無いと送料が引けない＝カートで詰む。販売開始の前に必須。
    if (!shippingMethodId) {
      return { error: "配送方法を選んでください。まだ無ければ「送料」の画面で作れます。" };
    }
    if (minQty !== null && minQty < 1) return { error: "最小注文数は1以上にしてください。" };

    if (isFoodCategory(offering.category)) {
      const missing = missingFoodLabels(food);
      if (missing.length > 0) {
        return {
          error: `食品表示法で必要な項目が足りません：${missing.join("・")}。食品をネットで売るには表示が要ります。`,
        };
      }
    }
    // ⚠️ 酒類は通信販売酒類小売業免許が要る。免許が無い店には売らせない。
    const looksLiquor = /酒|ビール|ワイン|焼酎|日本酒|リキュール|ウイスキー/.test(
      `${offering.title} ${offering.description ?? ""}`
    );
    if (looksLiquor && !shop.liquorLicenseNo?.trim()) {
      return {
        error: "お酒のようです。ネットで酒類を売るには通信販売酒類小売業免許が要ります。お店の情報に免許番号を登録してください。",
      };
    }
  }

  await prisma.offering.update({
    where: { id: offering.id },
    data: {
      ecEnabled: enable,
      ecPrice: price,
      ecWholesalePrice: wholesalePrice,
      ecMarcheCategory: marcheCategory,
      ecStock: stock,
      ecMinQuantity: minQty,
      ecSku: s(fd.get("ecSku")) || null,
      ecWeightGram: n(fd.get("ecWeightGram")),
      ecShippingMethodId: shippingMethodId,
      ecLeadTimeDays: n(fd.get("ecLeadTimeDays")),
      foodAllergens: allergens,
      ...food,
      foodNutrition: s(fd.get("foodNutrition")) || null,
    },
  });

  revalidatePath("/shop-admin/items");
  revalidatePath(`/ledger/${offering.id}`);
  return { ok: enable ? "ネット販売を開始しました。" : "保存しました（ネット販売は止まっています）。" };
}
