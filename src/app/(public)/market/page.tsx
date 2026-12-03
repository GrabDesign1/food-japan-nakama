// 仲間マルシェ：商品の一覧。2026-11-29（売り場・産地・検索に対応）。
//
// ⚠️ トップ（/）は「見つけてもらう」面、ここは「絞り込む」面。役割を分けている。
// ⚠️ 絞り込みはすべてURLに載せる。共有・戻るボタン・ブックマークが効くようにするため。
//    （検索条件を画面の状態だけに持つと、LINEで送れない＝食材のECでは致命的）
import Link from "next/link";
import type { Metadata } from "next";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PREFECTURES } from "@/lib/member-taxonomy";
import type { Prisma } from "@/generated/prisma/client";
import { MARCHE_CATEGORIES, marcheCategoryLabel } from "@/lib/marche-taxonomy";
import { marcheBuyableWhere, marcheNegotiableWhere } from "@/lib/marche-query";
import { formatAmount } from "@/lib/offering-taxonomy";
import { MarcheHeader } from "../_marche/MarcheHeader";
import { MarcheItemCard, type MarcheItem } from "../_marche/MarcheItemCard";
import { JsonLd, itemListJsonLd, breadcrumbJsonLd } from "../_components/JsonLd";

export const metadata: Metadata = {
  title: "商品をさがす｜仲間マルシェ",
  description: "全国の生産者・食品メーカーが直接売る産直マルシェ。売り場・産地・キーワードで探せます。",
};

export const revalidate = 300;

type SP = { cat?: string; pref?: string; q?: string; sort?: string };

export default async function MarketPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const su = await getSessionUser();

  const cat = MARCHE_CATEGORIES.some((c) => c.key === sp.cat) ? (sp.cat as string) : null;
  const pref = sp.pref && PREFECTURES.includes(sp.pref) ? sp.pref : null;
  const q = (sp.q ?? "").trim().slice(0, 60);
  const sort = sp.sort === "price_asc" || sp.sort === "price_desc" ? sp.sort : "new";

  // ⚠️⚠️ 公開の条件は src/lib/marche-query.ts に集約。ここに直接書かないこと。
  // ⚠️ 売り場（cat）での絞り込みは、いま買えるものにしか効かない。
  //    台帳の「売りたい」には ecMarcheCategory が入っていないため、
  //    売り場を選んだときは商談ぶんを出さない（嘘の0件を出すより正直）。
  const where: Prisma.OfferingWhereInput = {
    ...marcheBuyableWhere,
    member: { status: "APPROVED", shop: { isOpen: true }, ...(pref ? { prefecture: pref } : {}) },
    ...(cat ? { ecMarcheCategory: cat } : {}),
    // ⚠️ 大文字小文字を無視。日本語では効かないが、ローマ字の商品名で効く。
    ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" } }, { description: { contains: q, mode: "insensitive" } }] } : {}),
  };

  // ⚠️⚠️ **産地は「商品がある県」だけ出す。**
  //    47都道府県を全部並べたら、375px では絞り込みだけで2画面ぶんを占め、
  //    肝心の商品が画面の外へ追い出された（実測）。0件の県を出す意味はない。
  //    ⚠️ 産地の集計は「売り場・検索語」だけで絞る（産地自身では絞らない）。
  //       いま選んでいる県で絞ると、他県に移れなくなる。
  const prefFacetWhere: Prisma.OfferingWhereInput = {
    ...marcheBuyableWhere,
    ...(cat ? { ecMarcheCategory: cat } : {}),
    ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" } }, { description: { contains: q, mode: "insensitive" } }] } : {}),
  };

  const [items, total, facetRows, negotiables] = await Promise.all([
    prisma.offering.findMany({
      where,
      select: {
        id: true, title: true, imageUrls: true, ecPrice: true, ecStock: true,
        member: { select: { prefecture: true, shop: { select: { slug: true, name: true } } } },
      },
      orderBy:
        sort === "price_asc" ? { ecPrice: "asc" }
        : sort === "price_desc" ? { ecPrice: "desc" }
        : { updatedAt: "desc" },
      take: 120,
    }),
    prisma.offering.count({ where }),
    prisma.offering.groupBy({ by: ["memberId"], where: prefFacetWhere, _count: true }),
    // ⚠️⚠️ 台帳の「売りたい」も出す。出さないと、出品設定の済んだぶんしか並ばず空に見える。
    //    ⚠️ 売り場を選んでいるときは出さない（商談ぶんに売り場が入っていないため）。
    cat
      ? Promise.resolve([])
      : prisma.offering.findMany({
          where: {
            ...marcheNegotiableWhere,
            ...(pref ? { member: { status: "APPROVED", prefecture: pref } } : {}),
            ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" } }, { description: { contains: q, mode: "insensitive" } }] } : {}),
          },
          select: {
            id: true, title: true, imageUrls: true,
            amountValue: true, amountUnit: true, amountPeriod: true, amountText: true,
            member: { select: { name: true, prefecture: true } },
          },
          orderBy: { updatedAt: "desc" },
          take: 60,
        }),
  ]);

  // groupBy は memberId までしか取れないので、都道府県はここで寄せる。
  const facetMembers = facetRows.length
    ? await prisma.member.findMany({
        where: { id: { in: facetRows.map((r) => r.memberId) } },
        select: { id: true, prefecture: true },
      })
    : [];
  const countByMember = new Map(facetRows.map((r) => [r.memberId, r._count]));
  const prefCount = new Map<string, number>();
  for (const m of facetMembers) {
    if (!m.prefecture) continue;
    prefCount.set(m.prefecture, (prefCount.get(m.prefecture) ?? 0) + (countByMember.get(m.id) ?? 0));
  }
  // ⚠️ いま選んでいる県は、件数0でも必ず残す。消すと「選んだ条件」が画面から消えて戻れない。
  if (pref && !prefCount.has(pref)) prefCount.set(pref, 0);
  const prefFacets = [...prefCount.entries()].sort((a, b) => b[1] - a[1]);

  const cards: MarcheItem[] = items.map((o) => ({
    id: o.id,
    title: o.title,
    image: o.imageUrls[0] ?? null,
    price: o.ecPrice,
    stock: o.ecStock,
    shopName: o.member.shop?.name ?? "",
    shopSlug: o.member.shop?.slug ?? "",
    prefecture: o.member.prefecture,
  }));

  const negotiableCards: MarcheItem[] = negotiables.map((o) => ({
    id: o.id,
    title: o.title,
    image: o.imageUrls[0] ?? null,
    price: null,
    stock: null,
    shopName: o.member.name,
    shopSlug: "",
    prefecture: o.member.prefecture,
    negotiable: true,
    amount: formatAmount(o),
  }));

  /** いまの条件に1つだけ差し替えたURLを作る。⚠️ 他の条件を落とさない。 */
  const url = (patch: Partial<SP>) => {
    const next = new URLSearchParams();
    const merged: SP = { cat: cat ?? undefined, pref: pref ?? undefined, q: q || undefined, sort: sort === "new" ? undefined : sort, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) next.set(k, String(v));
    const s = next.toString();
    return s ? `/market?${s}` : "/market";
  };

  const conditions = [
    cat ? marcheCategoryLabel(cat) : null,
    pref,
    q ? `「${q}」` : null,
  ].filter(Boolean);

  return (
    <div className="app-tone min-h-screen bg-[var(--md-sys-color-surface)]">
      {/* 2026-12-03：いま並んでいる商品をAI検索に渡す。絞り込み結果もそのまま載せる */}
      {items.length > 0 ? (
        <JsonLd data={itemListJsonLd("/market", "仲間マルシェの商品", items)} />
      ) : null}
      {/* ⚠️ 画面に出しているパンくず（下の nav）と同じ内容にすること */}
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "仲間マルシェ", path: "/" },
          { name: "商品をさがす", path: "/market" },
        ])}
      />
      <MarcheHeader loggedIn={Boolean(su)} />

      <div className="mx-auto max-w-[1180px] px-4 py-8">
        <nav className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
          <Link href="/" className="hover:underline">仲間マルシェ</Link>
          <span className="mx-1.5">›</span>
          <span>商品をさがす</span>
        </nav>

        <h1 className="mt-2 text-[22px] font-bold leading-[1.4] text-[var(--md-sys-color-on-surface)]">
          {conditions.length > 0 ? conditions.join("・") : "ぜんぶの商品"}
        </h1>
        <p className="mt-1 text-[13px] text-[var(--md-sys-color-on-surface-variant)]">
          {total}点{total > cards.length ? `（${cards.length}点を表示）` : ""}
        </p>

        {/* ── 絞り込み ───────────────────────────── */}
        <div className="mt-5 space-y-3">
          <Filter label="売り場">
            <Chip href={url({ cat: undefined })} label="すべて" current={!cat} />
            {MARCHE_CATEGORIES.map((c) => (
              <Chip key={c.key} href={url({ cat: c.key })} label={`${c.icon} ${c.label}`} current={cat === c.key} />
            ))}
          </Filter>

          {prefFacets.length > 0 ? (
            <Filter label="産地">
              <Chip href={url({ pref: undefined })} label="すべて" current={!pref} />
              {prefFacets.map(([p, n]) => (
                <Chip key={p} href={url({ pref: p })} label={`${p}（${n}）`} current={pref === p} />
              ))}
            </Filter>
          ) : null}

          <Filter label="並び">
            <Chip href={url({ sort: undefined })} label="新着順" current={sort === "new"} />
            <Chip href={url({ sort: "price_asc" })} label="安い順" current={sort === "price_asc"} />
            <Chip href={url({ sort: "price_desc" })} label="高い順" current={sort === "price_desc"} />
          </Filter>
        </div>

        {/* ── 商品 ───────────────────────────────── */}
        <div className="mt-8">
          {cards.length === 0 && negotiableCards.length === 0 ? (
            <div className="rounded-[12px] border border-dashed border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-lowest)] p-10 text-center">
              <p className="text-[14px] text-[var(--md-sys-color-on-surface)]">
                {conditions.length > 0 ? "この条件に合う商品はありませんでした。" : "いま並んでいる商品はありません。"}
              </p>
              <p className="mx-auto mt-2 max-w-[460px] text-[13px] leading-6 text-[var(--md-sys-color-on-surface-variant)]">
                {conditions.length > 0
                  ? "売り場や産地をゆるめると見つかるかもしれません。"
                  : "出店の準備が進んでいます。生産者の方は無料で出店できます。"}
              </p>
              <Link
                href={conditions.length > 0 ? "/market" : "/business"}
                className="mt-4 inline-flex items-center rounded-full border border-[var(--md-sys-color-outline)] px-5 py-2.5 text-[13px] text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container)]"
              >
                {conditions.length > 0 ? "条件をはずして全部見る" : "出店について見る"}
              </Link>
            </div>
          ) : (
            <>
              {cards.length > 0 ? (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                  {cards.map((i) => (
                    <li key={i.id}>
                      <MarcheItemCard item={i} />
                    </li>
                  ))}
                </ul>
              ) : null}

              {negotiableCards.length > 0 ? (
                <section className={cards.length > 0 ? "mt-10" : ""}>
                  <h2 className="text-[16px] font-bold text-[var(--md-sys-color-on-surface)]">
                    事業者どうしの取引
                  </h2>
                  <p className="mt-1 text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                    事業者さま向けです。カートでは購入できません。お問い合わせから話を始めてください。
                  </p>
                  <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                    {negotiableCards.map((i) => (
                      <li key={i.id}>
                        <MarcheItemCard item={i} />
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Filter({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start gap-2">
      <span className="mt-1.5 w-[48px] shrink-0 text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
        {label}
      </span>
      <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

function Chip({ href, label, current }: { href: string; label: string; current: boolean }) {
  return (
    <Link
      href={href}
      aria-current={current ? "true" : undefined}
      className={`inline-flex items-center rounded-full border px-3 py-1.5 text-[12px] ${
        current
          ? "border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]"
          : "border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-lowest)] text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container)]"
      }`}
    >
      {label}
    </Link>
  );
}
