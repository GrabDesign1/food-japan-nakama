// クーポン・まとめて割。2026-11-29（STORES実査 §13.3-13.4）。
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getOrCreateMemberForUser } from "@/lib/member";
import { getMyShop } from "@/lib/shop";
import { listShopDiscounts } from "@/lib/discount";
import { prisma } from "@/lib/db";
import { eyebrowCls, h1Cls } from "@/lib/ui";
import { DiscountList, type Row } from "./_DiscountList";

export const metadata = { title: "クーポン・まとめて割" };

const ymd = (d: Date | null) =>
  d ? new Intl.DateTimeFormat("ja-JP", { dateStyle: "short", timeZone: "Asia/Tokyo" }).format(d) : null;

export default async function DiscountsPage() {
  const su = await getSessionUser();
  if (!su) redirect("/login");
  const me = await getOrCreateMemberForUser(su);
  const shop = await getMyShop(me.id);
  if (!shop) redirect("/shop-admin");

  const [rows, offerings] = await Promise.all([
    listShopDiscounts(shop.id),
    prisma.offering.findMany({
      where: { memberId: me.id, ecEnabled: true },
      select: { id: true, title: true },
      orderBy: { title: "asc" },
    }),
  ]);

  const byId = new Map(offerings.map((o) => [o.id, o.title]));
  const list: Row[] = rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    name: r.name,
    code: r.code,
    isActive: r.isActive,
    valueType: r.valueType,
    value: r.value,
    minQuantity: r.minQuantity,
    minSubtotal: r.minSubtotal,
    maxRedemptions: r.maxRedemptions,
    oncePerMember: r.oncePerMember,
    startsAt: ymd(r.startsAt),
    endsAt: ymd(r.endsAt),
    itemScope:
      r.offeringIds.length === 0
        ? "すべての商品"
        : r.offeringIds.map((id) => byId.get(id) ?? "（削除された商品）").join("・"),
    usedCount: r.usedCount,
    usedAmount: r.usedAmount,
  }));

  return (
    <div className="mx-auto max-w-[900px] px-5 py-8">
      <p className={eyebrowCls}>NAKAMA ストア</p>
      <h1 className={`${h1Cls} mt-1`}>クーポン・まとめて割</h1>
      <p className="mt-2 text-[13px] leading-6 text-[var(--muted)]">
        値引きした分だけ、<strong className="text-[var(--ink)]">NAKAMAの手数料も減ります</strong>。
        手数料は値引き後の金額にかかるので、値引きをお店だけがかぶることはありません。
      </p>

      <div className="mt-8">
        <DiscountList rows={list} items={offerings.map((o) => ({ id: o.id, title: o.title }))} />
      </div>

      <p className="mt-8 text-[13px]">
        <Link href="/shop-admin" className="underline hover:text-[var(--ink-2)]">
          お店の管理に戻る
        </Link>
      </p>
    </div>
  );
}
