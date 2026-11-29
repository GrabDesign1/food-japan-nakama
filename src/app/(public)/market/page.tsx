// 総合EC（横断）。2026-11-29。
//
// ⚠️ ここは「買い手が回遊する場所」。STORESのようなカート機能だけなら他社のほうが安い。
//    NAKAMAの強みは**台帳・商談会・サミットで買い手がすでにいること**なので、
//    産地と作り手を前に出す。
import Link from "next/link";
import Image from "next/image";
import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { OFFERING_CATEGORIES } from "@/lib/offering-taxonomy";
import { shippingKindLabel } from "@/lib/ec-core";
import { eyebrowCls, h1Cls, h2Cls } from "@/lib/ui";

export const metadata: Metadata = {
  title: "産地から直接買う",
  description: "FOOD JAPAN NAKAMA に登録する生産者・食品メーカーから、直接購入できます。",
};

const yen = (n: number) => `${n.toLocaleString()}円`;

export default async function MarketPage({
  searchParams,
}: {
  searchParams: Promise<{ cat?: string; pref?: string }>;
}) {
  const sp = await searchParams;
  const cat = sp.cat && OFFERING_CATEGORIES.some((c) => c.key === sp.cat) ? sp.cat : null;

  const items = await prisma.offering.findMany({
    where: {
      ecEnabled: true,
      isPublic: true,
      ...(cat ? { category: cat } : {}),
      member: { shop: { isOpen: true } },
    },
    include: {
      member: { select: { prefecture: true, shop: { select: { slug: true, name: true } } } },
      shippingMethod: { select: { kind: true, name: true } },
    },
    orderBy: { updatedAt: "desc" },
    take: 60,
  });

  const cats = await prisma.offering.groupBy({
    by: ["category"],
    where: { ecEnabled: true, isPublic: true, member: { shop: { isOpen: true } } },
    _count: true,
  });

  return (
    <div className="mx-auto max-w-[1100px] px-5 py-10">
      <p className={eyebrowCls}>NAKAMA ストア</p>
      <h1 className={`${h1Cls} mt-1`}>産地から、直接買う。</h1>
      <p className="mt-3 max-w-[620px] text-[14px] leading-7 text-[var(--ink-2)]">
        FOOD JAPAN SUMMIT に集まる生産者・食品メーカーが、自分の手で売っています。
        間に問屋は入りません。
      </p>

      {cats.length > 0 ? (
        <nav className="mt-6 flex flex-wrap gap-2">
          <Chip href="/market" label="すべて" current={!cat} />
          {cats.map((c) => (
            <Chip key={c.category} href={`/market?cat=${encodeURIComponent(c.category)}`} label={`${c.category}（${c._count}）`} current={cat === c.category} />
          ))}
        </nav>
      ) : null}

      <h2 className={`${h2Cls} mt-10`}>商品</h2>
      {items.length === 0 ? (
        <p className="mt-3 text-[13px] leading-6 text-[var(--muted)]">
          いま販売中の商品はありません。出店の準備が進んでいます。
        </p>
      ) : (
        <ul className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((o) => {
            const soldOut = o.ecStock !== null && o.ecStock <= 0;
            return (
              <li key={o.id}>
                <Link
                  href={`/ledger/${o.id}`}
                  className="block overflow-hidden rounded-[12px] border border-[var(--line)] bg-white transition hover:border-[var(--ink-2)]"
                >
                  <div className="relative aspect-[4/3] w-full bg-[var(--line-soft)]">
                    {o.imageUrls[0] ? (
                      <Image src={o.imageUrls[0]} alt="" fill className="object-cover" sizes="(max-width: 640px) 100vw, 33vw" />
                    ) : null}
                    {soldOut ? (
                      <span className="absolute left-3 top-3 rounded-full bg-[var(--ink)] px-3 py-1 text-[11px] text-white">売り切れ</span>
                    ) : null}
                  </div>
                  <div className="p-4">
                    <p className="text-[12px] text-[var(--muted)]">
                      {o.member.shop?.name}
                      {o.member.prefecture ? `／${o.member.prefecture}` : ""}
                    </p>
                    <p className="mt-1 line-clamp-2 text-[14px] font-bold leading-6 text-[var(--ink)]">{o.title}</p>
                    <p className="mt-2 text-[16px] font-bold text-[var(--ink)]">
                      {o.ecPrice ? yen(o.ecPrice) : "価格はお問い合わせ"}
                    </p>
                    <p className="mt-1 text-[12px] text-[var(--muted)]">
                      {shippingKindLabel(o.shippingMethod?.kind)}
                      {o.ecMinQuantity && o.ecMinQuantity > 1 ? `／${o.ecMinQuantity}個から` : ""}
                    </p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <section className="mt-16 rounded-[14px] border border-[var(--line)] bg-white p-8 text-center">
        <h2 className={h2Cls}>売る側になる</h2>
        <p className="mx-auto mt-3 max-w-[520px] text-[14px] leading-7 text-[var(--ink-2)]">
          ネットショップを無料で持てます。月額も初期費用もありません。
          <strong className="text-[var(--ink)]">売れたときだけ</strong>手数料をいただきます。
        </p>
        <Link
          href="/shop-admin/setup"
          className="mt-5 inline-flex items-center justify-center rounded-full bg-[var(--ink)] px-6 py-3 text-[14px] font-bold text-white hover:opacity-90"
        >
          お店をつくる（無料）
        </Link>
      </section>
    </div>
  );
}

function Chip({ href, label, current }: { href: string; label: string; current: boolean }) {
  return (
    <Link
      href={href}
      className={`rounded-full px-4 py-1.5 text-[13px] ${
        current ? "bg-[var(--ink)] text-white" : "border border-[var(--line)] bg-white text-[var(--ink-2)] hover:border-[var(--ink-2)]"
      }`}
    >
      {label}
    </Link>
  );
}
