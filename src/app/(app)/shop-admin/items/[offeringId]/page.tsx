// 商品のEC設定。2026-11-29。
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getOrCreateMemberForUser } from "@/lib/member";
import { prisma } from "@/lib/db";
import { shippingKindLabel } from "@/lib/ec-core";
import { isFoodCategory } from "@/lib/offering-taxonomy";
import { eyebrowCls, h1Cls } from "@/lib/ui";
import { EcItemForm } from "../_EcItemForm";

export const metadata = { title: "商品のネット販売設定" };

export default async function EcItemPage({ params }: { params: Promise<{ offeringId: string }> }) {
  const su = await getSessionUser();
  if (!su) redirect("/login");
  const me = await getOrCreateMemberForUser(su);
  const { offeringId } = await params;

  // ⚠️ 自分の出品しか開けない
  const o = await prisma.offering.findFirst({ where: { id: offeringId, memberId: me.id } });
  if (!o) notFound();

  const methods = await prisma.shopShippingMethod.findMany({
    where: { shop: { memberId: me.id }, isActive: true },
    orderBy: { sortOrder: "asc" },
  });

  const str = (v: number | null) => (v === null || v === undefined ? "" : String(v));

  return (
    <div className="mx-auto max-w-[760px] px-5 py-8">
      <p className={eyebrowCls}>NAKAMA ストア ／ 商品</p>
      <h1 className={`${h1Cls} mt-1`}>{o.title}</h1>
      <p className="mt-2 text-[13px] text-[var(--muted)]">
        {o.category}
        <Link href={`/ledger/${o.id}`} className="ml-3 underline hover:text-[var(--ink-2)]">
          台帳の内容を編集する
        </Link>
      </p>

      <div className="mt-8">
        <EcItemForm
          methods={methods.map((m) => ({ id: m.id, name: m.name, kindLabel: shippingKindLabel(m.kind) }))}
          initial={{
            offeringId: o.id,
            title: o.title,
            isFood: isFoodCategory(o.category),
            ecEnabled: o.ecEnabled,
            ecPrice: str(o.ecPrice),
            ecWholesalePrice: str(o.ecWholesalePrice),
            ecMarcheCategory: o.ecMarcheCategory ?? "",
            ecStock: str(o.ecStock),
            ecMinQuantity: str(o.ecMinQuantity),
            ecSku: o.ecSku ?? "",
            ecWeightGram: str(o.ecWeightGram),
            ecShippingMethodId: o.ecShippingMethodId ?? "",
            ecLeadTimeDays: str(o.ecLeadTimeDays),
            foodName: o.foodName ?? "",
            foodIngredients: o.foodIngredients ?? "",
            foodAllergens: o.foodAllergens,
            foodNetContent: o.foodNetContent ?? "",
            foodBestBefore: o.foodBestBefore ?? "",
            foodStorage: o.foodStorage ?? "",
            foodMaker: o.foodMaker ?? "",
            foodNutrition: o.foodNutrition ?? "",
          }}
        />
      </div>

      <p className="mt-8 text-[13px]">
        <Link href="/shop-admin/items" className="underline hover:text-[var(--ink-2)]">商品の一覧に戻る</Link>
      </p>
    </div>
  );
}
