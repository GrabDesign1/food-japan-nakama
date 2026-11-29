// 購入履歴（買い手）。2026-11-29。
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getOrCreateMemberForUser } from "@/lib/member";
import { prisma } from "@/lib/db";
import { btn, eyebrowCls, h1Cls } from "@/lib/ui";

export const metadata = { title: "購入履歴" };

const yen = (n: number) => `${n.toLocaleString()}円`;
const fmt = (d: Date) =>
  new Intl.DateTimeFormat("ja-JP", { dateStyle: "medium", timeZone: "Asia/Tokyo" }).format(d);
const STATUS: Record<string, string> = {
  paid: "お支払い済み", preparing: "準備中", shipped: "発送済み",
  completed: "完了", cancelled: "キャンセル", refunded: "返金済み",
};

export default async function OrdersPage() {
  const su = await getSessionUser();
  if (!su) redirect("/login");
  const me = await getOrCreateMemberForUser(su);

  const orders = await prisma.shopOrder.findMany({
    where: { buyerMemberId: me.id, status: { not: "pending" } },
    include: { items: true, shop: { select: { name: true, slug: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return (
    <div className="mx-auto max-w-[900px] px-5 py-8">
      <p className={eyebrowCls}>NAKAMA ストア</p>
      <h1 className={`${h1Cls} mt-1`}>購入履歴</h1>

      {orders.length === 0 ? (
        <div className="mt-8 rounded-[12px] border border-[var(--line)] bg-white p-10 text-center">
          <p className="text-[14px] text-[var(--ink-2)]">まだご購入はありません。</p>
          <Link href="/market" className={`${btn("primary", "sm")} mt-4 inline-flex`}>商品を見る</Link>
        </div>
      ) : (
        <ul className="mt-6 space-y-3">
          {orders.map((o) => (
            <li key={o.id}>
              <Link
                href={`/orders/${o.code}`}
                className="block rounded-[12px] border border-[var(--line)] bg-white p-5 transition hover:border-[var(--ink-2)]"
              >
                <div className="flex flex-wrap items-baseline gap-3">
                  <span className="text-[14px] font-bold text-[var(--ink)]">{o.shop.name}</span>
                  <span className="rounded-full bg-[var(--line-soft)] px-2.5 py-0.5 text-[12px] text-[var(--muted)]">
                    {STATUS[o.status] ?? o.status}
                  </span>
                  <span className="text-[12px] text-[var(--muted)]">{fmt(o.createdAt)}／{o.code}</span>
                </div>
                <p className="mt-2 line-clamp-1 text-[13px] text-[var(--ink-2)]">
                  {o.items.map((i) => `${i.titleSnapshot}×${i.quantity}`).join("、")}
                </p>
                <p className="mt-1 text-[14px] font-bold text-[var(--ink)]">{yen(o.chargeAmount)}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
