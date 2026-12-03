// お店のページ（公開）。2026-11-29。
//
// ⚠️ 販売業者は**出店者**。NAKAMAではない。ページの下に必ず特商法へのリンクを出す。
// ⚠️ 公開中（isOpen）の店だけ。審査前・停止中の店は 404 にする。
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { describeVolumeRule } from "@/lib/discount";
import { getOpenShopBySlug } from "@/lib/shop";
import { shippingKindLabel } from "@/lib/ec-core";
import { eyebrowCls, h1Cls, h2Cls } from "@/lib/ui";
import { JsonLd, shopJsonLd, itemListJsonLd, breadcrumbJsonLd } from "../../_components/JsonLd";

const yen = (n: number) => `${n.toLocaleString()}円`;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const shop = await getOpenShopBySlug(slug);
  if (!shop) return { title: "お店が見つかりません" };
  return {
    title: shop.name,
    description: shop.description ?? `${shop.name}のオンラインショップ`,
  };
}

export default async function ShopPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const shop = await getOpenShopBySlug(slug);
  if (!shop) notFound();

  const [items, volumeRules] = await Promise.all([
    prisma.offering.findMany({
      // ⚠️ お店の棚にも「売りたい（GIVE）」だけ並べる。
      where: { memberId: shop.memberId, direction: "GIVE", ecEnabled: true, isPublic: true },
      include: { shippingMethod: { select: { kind: true, name: true } } },
      orderBy: { updatedAt: "desc" },
    }),
    // ⚠️ まとめて割は**買う前に見えていないと意味がない**。カートで初めて出るのでは
    //    まとめ買いを促せない。いま効いている期間のものだけ出す。
    prisma.shopDiscount.findMany({
      where: {
        shopId: shop.id,
        kind: "volume",
        isActive: true,
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: new Date() } }] },
          { OR: [{ endsAt: null }, { endsAt: { gte: new Date() } }] },
        ],
      },
      orderBy: { minQuantity: "asc" },
    }),
  ]);

  return (
    <>
      {/* 2026-12-03：お店と棚をAI検索に渡す */}
      <JsonLd data={shopJsonLd(shop, items.length)} />
      {items.length > 0 ? (
        <JsonLd data={itemListJsonLd(`/shop/${shop.slug}`, `${shop.name}の商品`, items)} />
      ) : null}
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "仲間マルシェ", path: "/" },
          { name: shop.name, path: `/shop/${shop.slug}` },
        ])}
      />
      <div className="mx-auto max-w-[1000px] px-5 py-8">
      {shop.headerUrl ? (
        <div className="relative mb-6 aspect-[3/1] w-full overflow-hidden rounded-[14px] bg-[var(--line-soft)]">
          <Image src={shop.headerUrl} alt="" fill className="object-cover" sizes="(max-width: 1000px) 100vw, 1000px" />
        </div>
      ) : null}

      <p className={eyebrowCls}>NAKAMA ストア</p>
      <h1 className={`${h1Cls} mt-1`}>{shop.name}</h1>
      {shop.member.prefecture ? (
        <p className="mt-1 text-[13px] text-[var(--muted)]">{shop.member.prefecture}</p>
      ) : null}
      {shop.description ? (
        <p className="mt-4 max-w-[680px] whitespace-pre-wrap text-[14px] leading-7 text-[var(--ink-2)]">
          {shop.description}
        </p>
      ) : null}

      {volumeRules.length > 0 ? (
        <div className="mt-6 max-w-[680px] rounded-[12px] border border-[var(--line)] bg-[var(--bg-soft)] p-4">
          <p className="text-[13px] font-bold text-[var(--ink)]">まとめ買いがお得です</p>
          <ul className="mt-2 space-y-1 text-[13px] text-[var(--ink-2)]">
            {volumeRules.map((r) => (
              <li key={r.id}>・{describeVolumeRule(r)}</li>
            ))}
          </ul>
          <p className="mt-2 text-[12px] text-[var(--muted)]">
            クーポンコードは要りません。お会計で自動で引かれます。
          </p>
        </div>
      ) : null}

      <h2 className={`${h2Cls} mt-10`}>商品</h2>
      {items.length === 0 ? (
        <p className="mt-3 text-[13px] text-[var(--muted)]">
          いま販売している商品はありません。順次ならびます。
        </p>
      ) : (
        <ul className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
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
                      <span className="absolute left-3 top-3 rounded-full bg-[var(--ink)] px-3 py-1 text-[11px] text-white">
                        売り切れ
                      </span>
                    ) : null}
                  </div>
                  <div className="p-4">
                    <p className="line-clamp-2 text-[14px] font-bold leading-6 text-[var(--ink)]">{o.title}</p>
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

      {/* ⚠️ 法令上、ここへの導線は必須。消さないこと。 */}
      <footer className="mt-14 border-t border-[var(--line)] pt-5 text-[12px] leading-6 text-[var(--muted)]">
        <p>
          このお店の商品は <strong className="text-[var(--ink)]">{shop.legalName ?? shop.name}</strong> が販売しています。
          NAKAMAは取引の場を提供しています。
        </p>
        <p className="mt-1">
          <Link href={`/shop/${shop.slug}/tokushoho`} className="underline hover:text-[var(--ink-2)]">
            特定商取引法に基づく表記
          </Link>
        </p>
      </footer>
      </div>
    </>
  );
}
