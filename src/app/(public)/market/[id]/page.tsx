// 仲間マルシェ：商品ページ（公開）。2026-11-29。
//
// ⚠️⚠️ **ここを会員限定にしてはいけない。** 商品が1つも見られないマルシェは成立せず、
//    検索にも載らない。見るのは誰でも、買うのは会員。
// ⚠️ 食品表示法の項目（名称・原材料・アレルゲン・内容量・期限・保存方法・製造者）は
//    **買う前に見えていなければならない**。カートに入れたあとでは遅い。
// ⚠️ 卸価格はここに出さない。承認バイヤーは会員側（/ledger/[id]）で見る。
//    公開ページに出すと、HTMLを読むだけで卸値が漏れる。
import Link from "next/link";
import Image from "next/image";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { marcheCategoryLabel } from "@/lib/marche-taxonomy";
import { shippingKindLabel } from "@/lib/ec-core";
import { MarcheHeader } from "../../_marche/MarcheHeader";
import { AddToCart } from "@/components/AddToCart";
import { JsonLd, productJsonLd, breadcrumbJsonLd } from "../../_components/JsonLd";

const yen = (n: number) => `${n.toLocaleString()}円`;

async function load(id: string) {
  return prisma.offering.findFirst({
    // ⚠️ 「探している（WANT）」の掲載は商品ページを持たない。URLを直打ちされても404にする。
    where: {
      id,
      direction: "GIVE",
      ecEnabled: true,
      isPublic: true,
      ecPrice: { not: null },
      member: { shop: { isOpen: true } },
    },
    include: {
      member: {
        select: {
          id: true, name: true, prefecture: true, categoryL2: true,
          shop: { select: { slug: true, name: true, description: true } },
        },
      },
      shippingMethod: { select: { kind: true, name: true, leadTimeDays: true } },
    },
  });
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const o = await load(id);
  if (!o) return { title: "商品が見つかりません｜仲間マルシェ" };
  return {
    title: `${o.title}｜${o.member.shop?.name ?? "仲間マルシェ"}`,
    description:
      o.description?.slice(0, 110) ??
      `${o.member.prefecture ?? ""}の${o.member.name}が直接お届けします。`,
    openGraph: { images: o.imageUrls[0] ? [o.imageUrls[0]] : undefined },
  };
}

export default async function MarcheItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [o, su] = await Promise.all([load(id), getSessionUser()]);
  if (!o) notFound();

  const shop = o.member.shop!;
  const soldOut = o.ecStock !== null && o.ecStock <= 0;

  // 食品表示法の項目。⚠️ 空のものは行ごと出さない（空欄の表は不誠実に見える）。
  const foodRows: [string, string | null][] = [
    ["名称", o.foodName],
    ["原材料名・添加物", o.foodIngredients],
    ["アレルゲン", o.foodAllergens.length > 0 ? o.foodAllergens.join("・") : null],
    ["内容量", o.foodNetContent],
    ["期限表示", o.foodBestBefore],
    ["保存方法", o.foodStorage],
    ["製造者・加工者", o.foodMaker],
    ["栄養成分表示", o.foodNutrition],
  ];
  const shownFood = foodRows.filter(([, v]) => v && v.trim());

  return (
    <div className="app-tone min-h-screen bg-[var(--md-sys-color-surface)]">
      {/* ⚠️ 価格・在庫・売主をGoogleとAI検索に渡す（2026-12-03）。本文と食い違わせないこと */}
      <JsonLd data={productJsonLd(o)} />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "仲間マルシェ", path: "/" },
          { name: "商品をさがす", path: "/market" },
          ...(shop ? [{ name: shop.name, path: `/shop/${shop.slug}` }] : []),
          { name: o.title, path: `/market/${o.id}` },
        ])}
      />
      <MarcheHeader loggedIn={Boolean(su)} />

      <div className="mx-auto max-w-[1180px] px-4 py-6">
        <nav className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
          <Link href="/" className="hover:underline">仲間マルシェ</Link>
          <span className="mx-1.5">›</span>
          <Link href={`/market?cat=${o.ecMarcheCategory ?? ""}`} className="hover:underline">
            {marcheCategoryLabel(o.ecMarcheCategory)}
          </Link>
          <span className="mx-1.5">›</span>
          <span className="text-[var(--md-sys-color-on-surface)]">{o.title}</span>
        </nav>

        <div className="mt-5 grid grid-cols-1 gap-8 lg:grid-cols-[1fr_360px]">
          <div className="min-w-0">
            {/* 写真 */}
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[14px] bg-[var(--md-sys-color-surface-container)]">
              {o.imageUrls[0] ? (
                <Image src={o.imageUrls[0]} alt="" fill className="object-cover" sizes="(max-width:1024px) 100vw, 760px" priority />
              ) : (
                <span className="flex h-full items-center justify-center text-[40px]" aria-hidden>🧺</span>
              )}
            </div>
            {o.imageUrls.length > 1 ? (
              <ul className="mt-2 grid grid-cols-5 gap-2">
                {o.imageUrls.slice(1, 6).map((u) => (
                  <li key={u} className="relative aspect-square overflow-hidden rounded-[8px] bg-[var(--md-sys-color-surface-container)]">
                    <Image src={u} alt="" fill className="object-cover" sizes="140px" />
                  </li>
                ))}
              </ul>
            ) : null}

            <h1 className="mt-6 text-[22px] font-bold leading-[1.45] text-[var(--md-sys-color-on-surface)]">
              {o.title}
            </h1>

            {o.description ? (
              <p className="mt-4 whitespace-pre-wrap text-[14px] leading-7 text-[var(--md-sys-color-on-surface-variant)]">
                {o.description}
              </p>
            ) : null}

            {/* 食品表示 */}
            {shownFood.length > 0 ? (
              <section className="mt-8">
                <h2 className="text-[16px] font-bold text-[var(--md-sys-color-on-surface)]">品質表示</h2>
                <p className="mt-1 text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                  食品表示法にもとづき、出店者が記載しています。
                </p>
                <table className="mt-3 w-full border-collapse text-[13px]">
                  <tbody>
                    {shownFood.map(([k, v]) => (
                      <tr key={k} className="border-b border-[var(--md-sys-color-outline-variant)]">
                        <th scope="row" className="w-[140px] bg-[var(--md-sys-color-surface-container-low)] px-3 py-2 text-left align-top font-normal text-[var(--md-sys-color-on-surface-variant)]">
                          {k}
                        </th>
                        <td className="whitespace-pre-wrap px-3 py-2 text-[var(--md-sys-color-on-surface)]">{v}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            ) : null}

            {/* 出店者 */}
            <section className="mt-8 rounded-[12px] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-lowest)] p-5">
              <h2 className="text-[16px] font-bold text-[var(--md-sys-color-on-surface)]">作っている人</h2>
              <p className="mt-2 text-[14px] text-[var(--md-sys-color-on-surface)]">{shop.name}</p>
              <p className="mt-0.5 text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                {[o.member.prefecture, o.member.categoryL2].filter(Boolean).join("・")}
              </p>
              {shop.description ? (
                <p className="mt-2 line-clamp-4 text-[13px] leading-6 text-[var(--md-sys-color-on-surface-variant)]">
                  {shop.description}
                </p>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-3 text-[13px]">
                <Link href={`/shop/${shop.slug}`} className="text-[var(--md-sys-color-primary)] hover:underline">
                  このお店の商品を見る →
                </Link>
                <Link href={`/shop/${shop.slug}/tokushoho`} className="text-[var(--md-sys-color-on-surface-variant)] hover:underline">
                  特定商取引法に基づく表記
                </Link>
              </div>
            </section>
          </div>

          {/* 購入 */}
          <aside className="h-fit lg:sticky lg:top-[120px]">
            {su ? (
              <AddToCart
                offeringId={o.id}
                price={o.ecPrice!}
                stock={o.ecStock}
                minQuantity={null}
                shopSlug={shop.slug}
                shopName={shop.name}
                isMine={false}
              />
            ) : (
              // ⚠️ 未ログインでも**価格と送料は見せる**。見えないと検討すらできない。
              //    ログインを求めるのは「買う」瞬間だけ。
              <div className="rounded-[12px] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-lowest)] p-5">
                <p className="text-[12px] text-[var(--md-sys-color-on-surface-variant)]">{shop.name} が販売</p>
                <p className="mt-1 text-[24px] font-bold text-[var(--md-sys-color-on-surface)]">{yen(o.ecPrice!)}</p>
                {soldOut ? (
                  <p className="mt-4 rounded-[10px] bg-[var(--md-sys-color-surface-container)] px-4 py-3 text-center text-[13px] text-[var(--md-sys-color-on-surface-variant)]">
                    売り切れました
                  </p>
                ) : (
                  <>
                    <Link
                      href={`/login?next=${encodeURIComponent(`/market/${o.id}`)}`}
                      className="mt-4 flex w-full items-center justify-center rounded-full bg-[var(--md-sys-color-primary)] px-5 py-3 text-[14px] font-bold text-[var(--md-sys-color-on-primary)] hover:opacity-90"
                    >
                      ログインして購入する
                    </Link>
                    <p className="mt-2 text-center text-[12px] text-[var(--md-sys-color-on-surface-variant)]">
                      はじめての方は{" "}
                      <Link href="/signup" className="text-[var(--md-sys-color-primary)] underline">
                        無料で登録
                      </Link>
                    </p>
                  </>
                )}
              </div>
            )}

            <dl className="mt-4 space-y-2 rounded-[12px] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] p-4 text-[13px]">
              <Row k="お届け方法" v={o.shippingMethod ? `${o.shippingMethod.name}（${shippingKindLabel(o.shippingMethod.kind)}）` : "お店にお問い合わせください"} />
              <Row k="発送までの日数" v={o.ecLeadTimeDays ? `約${o.ecLeadTimeDays}日` : "お店により異なります"} />
              <Row k="消費税" v={`${o.ecTaxRate}%（税込表示）`} />
              {o.ecStock !== null ? <Row k="在庫" v={soldOut ? "売り切れ" : `${o.ecStock}点`} /> : null}
            </dl>

            <p className="mt-3 text-[11px] leading-5 text-[var(--md-sys-color-on-surface-variant)]">
              送料はお届け先によって変わります。お会計の画面で確定します。
            </p>
          </aside>
        </div>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex gap-3">
      <dt className="w-[110px] shrink-0 text-[var(--md-sys-color-on-surface-variant)]">{k}</dt>
      <dd className="min-w-0 flex-1 text-[var(--md-sys-color-on-surface)]">{v}</dd>
    </div>
  );
}
