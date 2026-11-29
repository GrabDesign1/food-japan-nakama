// 送料の設定。2026-11-29。
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getOrCreateMemberForUser } from "@/lib/member";
import { getMyShop } from "@/lib/shop";
import { prisma } from "@/lib/db";
import { PREFECTURES } from "@/lib/member-taxonomy";
import { eyebrowCls, h1Cls } from "@/lib/ui";
import { ShippingEditor } from "./_ShippingEditor";

export const metadata = { title: "送料の設定" };

export default async function ShippingPage() {
  const su = await getSessionUser();
  if (!su) redirect("/login");
  const me = await getOrCreateMemberForUser(su);
  const shop = await getMyShop(me.id);
  if (!shop) redirect("/shop-admin");

  const methods = await prisma.shopShippingMethod.findMany({
    where: { shopId: shop.id },
    orderBy: { sortOrder: "asc" },
    include: {
      rates: { orderBy: { prefecture: "asc" } },
      _count: { select: { offerings: true } },
    },
  });

  return (
    <div className="mx-auto max-w-[900px] px-5 py-8">
      <p className={eyebrowCls}>NAKAMA ストア</p>
      <h1 className={`${h1Cls} mt-1`}>送料の設定</h1>
      <p className="mt-2 text-[13px] leading-6 text-[var(--muted)]">
        ご注文ごとに送料を打ち込むことはできません。ここで決めた金額が自動で計算されます。
        <strong className="text-[var(--ink)]">送料に手数料はかかりません。</strong>
        お客様からいただいた送料は、そのままお店の受け取り額に乗ります。
      </p>

      <div className="mt-8">
        <ShippingEditor
          prefectures={PREFECTURES}
          calcMode={shop.shippingCalcMode}
          methods={methods.map((m) => ({
            id: m.id, name: m.name, kind: m.kind, leadTimeDays: m.leadTimeDays,
            itemCount: m._count.offerings,
            rates: m.rates.map((r) => ({
              id: r.id, prefecture: r.prefecture, fee: r.fee, freeThreshold: r.freeThreshold,
            })),
          }))}
        />
      </div>

      <p className="mt-8 text-[13px]">
        <Link href="/shop-admin" className="underline hover:text-[var(--ink-2)]">お店の管理に戻る</Link>
      </p>
    </div>
  );
}
