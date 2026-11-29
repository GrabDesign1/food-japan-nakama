// 商品（＝台帳の出品）。2026-11-29。
// ⚠️ 商品マスターを別に持たない。台帳1行が商品。入れ直しをさせない。
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getOrCreateMemberForUser } from "@/lib/member";
import { prisma } from "@/lib/db";
import { getMyShop } from "@/lib/shop";
import { shippingKindLabel } from "@/lib/ec-core";
import { btn, eyebrowCls, h1Cls } from "@/lib/ui";

export const metadata = { title: "商品" };

const yen = (n: number) => `${n.toLocaleString()}円`;

export default async function ShopItemsPage() {
  const su = await getSessionUser();
  if (!su) redirect("/login");
  const me = await getOrCreateMemberForUser(su);
  const shop = await getMyShop(me.id);
  if (!shop) redirect("/shop-admin");

  // ⚠️ 「売りたい（GIVE）」の出品だけ。探している（WANT）は商品にならない。
  const items = await prisma.offering.findMany({
    where: { memberId: me.id, direction: "GIVE" },
    include: { shippingMethod: { select: { kind: true, name: true } } },
    orderBy: [{ ecEnabled: "desc" }, { updatedAt: "desc" }],
  });

  const onSale = items.filter((i) => i.ecEnabled).length;

  return (
    <div className="mx-auto max-w-[900px] px-5 py-8">
      <p className={eyebrowCls}>NAKAMA ストア</p>
      <h1 className={`${h1Cls} mt-1`}>商品</h1>
      <p className="mt-2 text-[13px] leading-6 text-[var(--muted)]">
        台帳に載せている「売りたい」が、そのまま商品になります。入れ直しは要りません。
        いま <strong className="text-[var(--ink)]">{onSale}件</strong> をネットで売っています。
      </p>

      {items.length === 0 ? (
        <div className="mt-8 rounded-[12px] border border-[var(--line)] bg-white p-8 text-center">
          <p className="text-[14px] text-[var(--ink-2)]">まだ「売りたい」の出品がありません。</p>
          <Link href="/ledger/new" className={`${btn("primary", "sm")} mt-4 inline-flex`}>
            台帳に出品する
          </Link>
        </div>
      ) : (
        <ul className="mt-6 space-y-3">
          {items.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-3 rounded-[12px] border border-[var(--line)] bg-white p-4">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-bold text-[var(--ink)]">{o.title}</p>
                <p className="mt-0.5 text-[12px] text-[var(--muted)]">
                  {o.category}
                  {o.ecEnabled ? (
                    <>
                      ／{o.ecPrice ? yen(o.ecPrice) : "価格未設定"}
                      ／在庫{o.ecStock === null ? "管理なし" : `${o.ecStock}`}
                      ／{shippingKindLabel(o.shippingMethod?.kind)}
                    </>
                  ) : null}
                </p>
              </div>
              <span
                className={`shrink-0 rounded-full px-3 py-1 text-[12px] ${
                  o.ecEnabled ? "bg-[var(--green-soft)] text-[var(--green-d)]" : "bg-[var(--line-soft)] text-[var(--muted)]"
                }`}
              >
                {o.ecEnabled ? "販売中" : "台帳のみ"}
              </span>
              <Link href={`/shop-admin/items/${o.id}`} className={btn("ghost", "sm")}>
                {o.ecEnabled ? "編集" : "ネットで売る"}
              </Link>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-8 text-[13px]">
        <Link href="/shop-admin" className="underline hover:text-[var(--ink-2)]">お店の管理に戻る</Link>
      </p>
    </div>
  );
}
