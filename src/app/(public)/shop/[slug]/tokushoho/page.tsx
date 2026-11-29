// 出店者ごとの特定商取引法に基づく表記。2026-11-29。
//
// ⚠️⚠️ **これは法令上の必須ページ。消さないこと。**
//    既存の /tokushoho は NAKAMA 自身（クレジット・会費の販売）のもの。別物。
//    ここの販売業者は出店者であって、NAKAMAではない。
// ⚠️ 氏名・住所・電話番号は省略できない。空欄で公開されないよう、
//    出店審査（/admin/shops）で必ず確認すること。
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getOpenShopBySlug } from "@/lib/shop";
import { eyebrowCls, h1Cls } from "@/lib/ui";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const shop = await getOpenShopBySlug(slug);
  return { title: shop ? `特定商取引法に基づく表記｜${shop.name}` : "お店が見つかりません" };
}

export default async function ShopTokushohoPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const shop = await getOpenShopBySlug(slug);
  if (!shop) notFound();

  const rows: [string, string][] = [
    ["販売業者", shop.legalName ?? shop.name],
    ["運営統括責任者", shop.legalManager ?? "—"],
    ["所在地", [shop.legalPostalCode ? `〒${shop.legalPostalCode}` : "", shop.legalAddress ?? ""].filter(Boolean).join(" ")],
    ["電話番号", shop.legalPhone ?? "—"],
    ["メールアドレス", shop.legalEmail ?? "—"],
    ["販売価格", "各商品ページに表示する価格（消費税込み）"],
    ["商品代金以外の必要料金", "送料、購入手数料（お支払い画面に表示します）、通信料はお客様のご負担となります。"],
    ["お支払い方法", "クレジットカード（Stripeによる決済）"],
    ["お支払い時期", "ご注文時にお支払いが確定します。"],
    ["引渡し時期", "各商品ページに記載の発送目安に従って発送します。"],
    ["返品・交換", shop.legalReturnPolicy ?? "商品の性質上、お客様都合の返品はお受けできません。不良品・誤配送の場合は到着後すみやかにご連絡ください。"],
  ];
  if (shop.liquorLicenseNo) rows.push(["酒類販売管理", `通信販売酒類小売業免許：${shop.liquorLicenseNo}`]);

  return (
    <div className="mx-auto max-w-[760px] px-5 py-10">
      <p className={eyebrowCls}>
        <Link href={`/shop/${shop.slug}`} className="underline hover:text-[var(--ink-2)]">{shop.name}</Link>
      </p>
      <h1 className={`${h1Cls} mt-1`}>特定商取引法に基づく表記</h1>

      <dl className="mt-8 overflow-hidden rounded-[12px] border border-[var(--line)] bg-white">
        {rows.map(([k, v], i) => (
          <div key={k} className={`gap-x-6 px-5 py-4 sm:flex ${i > 0 ? "border-t border-[var(--line-soft)]" : ""}`}>
            <dt className="shrink-0 text-[13px] font-bold text-[var(--ink)] sm:w-[200px]">{k}</dt>
            <dd className="mt-1 min-w-0 flex-1 whitespace-pre-wrap text-[13px] leading-6 text-[var(--ink-2)] sm:mt-0">{v}</dd>
          </div>
        ))}
      </dl>

      <p className="mt-6 text-[12px] leading-6 text-[var(--muted)]">
        この商品の販売者は上記の事業者です。NAKAMA（株式会社グラブデザイン）は取引の場と決済の仕組みを提供しています。
        NAKAMA自身の表記は <Link href="/tokushoho" className="underline">こちら</Link>。
      </p>
    </div>
  );
}
