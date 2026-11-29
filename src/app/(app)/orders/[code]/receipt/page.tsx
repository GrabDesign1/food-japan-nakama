// 領収書（適格請求書）。2026-11-29。
//
// ⚠️⚠️ **発行者は出店者であって、NAKAMAではない。** NAKAMAは場と決済を提供しているだけ。
//    ここを間違えると、買い手が仕入税額控除を受けられない。
// ⚠️ 適格請求書に要るもの（消費税法）：
//    ①発行者の氏名・名称と**登録番号** ②取引年月日 ③取引内容（軽減税率対象である旨）
//    ④**税率ごとに区分した対価の額の合計と適用税率** ⑤**税率ごとの消費税額**
//    ⑥交付を受ける者の氏名・名称
// ⚠️ 登録番号が無い出店者（免税事業者）は**適格請求書を出せない**。
//    その場合は「領収書」として出し、登録番号の欄を出さない。嘘の番号を書かない。
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getOrCreateMemberForUser } from "@/lib/member";
import { prisma } from "@/lib/db";
import { buildReceipt, SERVICE_TAX_RATE } from "@/lib/ec-core";
import { toInvoiceNumber } from "@/lib/corporate-number";
import { PrintButton } from "./PrintButton";

export const metadata = { title: "領収書" };

const yen = (n: number) => `${n.toLocaleString()}円`;
const fmt = (d: Date) =>
  new Intl.DateTimeFormat("ja-JP", { dateStyle: "long", timeZone: "Asia/Tokyo" }).format(d);

export default async function ReceiptPage({ params }: { params: Promise<{ code: string }> }) {
  const su = await getSessionUser();
  if (!su) redirect("/login");
  const me = await getOrCreateMemberForUser(su);
  const { code } = await params;

  // ⚠️ 自分の注文しか見られない
  const o = await prisma.shopOrder.findFirst({
    where: { code, buyerMemberId: me.id },
    include: { items: true, shop: true },
  });
  if (!o) notFound();
  // 未入金の注文に領収書は出さない
  if (o.status === "pending" || o.status === "cancelled") notFound();

  const r = buildReceipt({
    items: o.items.map((i) => ({ lineTotal: i.lineTotal, taxRate: i.taxRateSnapshot })),
    shippingFee: o.shippingFee,
    buyerFeeAmount: o.buyerFeeAmount,
    // ⚠️ 値引きは税率ごとに按分して引く。8%の食品と10%の品が混ざるカートで、
    //    どちらから引くかで消費税額が変わるため（適格請求書の要件）。
    discountAmount: o.discountAmount,
  });

  // 登録番号は**登記から引いた法人番号**を正とする。手入力のinvoiceRegNoは使わない。
  const invoiceNo = o.shop.corporateNumber ? toInvoiceNumber(o.shop.corporateNumber) : null;
  const isQualified = Boolean(invoiceNo);
  const hasReduced = r.buckets.some((b) => b.taxRate === 8);

  return (
    <div className="mx-auto max-w-[720px] px-5 py-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/orders/${o.code}`} className="text-[13px] underline hover:text-[var(--ink-2)]">
          ← 注文の詳細に戻る
        </Link>
        <PrintButton />
      </div>

      <article className="rounded-[12px] border border-[var(--line)] bg-white p-8 print:border-0 print:p-0">
        <h1 className="text-center font-serif text-[24px] text-[var(--ink)]">
          {isQualified ? "領収書（適格請求書）" : "領収書"}
        </h1>
        <p className="mt-1 text-center text-[12px] text-[var(--muted)]">No. {o.code}</p>

        <div className="mt-8 flex flex-wrap items-end justify-between gap-6">
          <div className="min-w-[220px]">
            <p className="border-b border-[var(--ink)] pb-1 text-[18px] text-[var(--ink)]">
              {o.receiptName?.trim() || o.shipName}　様
            </p>
          </div>
          <p className="text-[13px] text-[var(--muted)]">
            {fmt(o.paidAt ?? o.createdAt)}
          </p>
        </div>

        <p className="mt-6 text-center text-[28px] font-bold text-[var(--ink)]">{yen(r.total)}</p>
        <p className="mt-1 text-center text-[12px] text-[var(--muted)]">（消費税 {yen(r.totalTax)} を含む）</p>
        <p className="mt-2 text-center text-[13px] text-[var(--ink-2)]">上記、正に領収いたしました。</p>

        {/* ③ 取引内容 */}
        <table className="mt-8 w-full border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-[var(--line)] text-left text-[12px] text-[var(--muted)]">
              <th className="py-2 font-normal">品目</th>
              <th className="py-2 text-right font-normal">数量</th>
              <th className="py-2 text-right font-normal">金額（税込）</th>
            </tr>
          </thead>
          <tbody>
            {o.items.map((i) => (
              <tr key={i.id} className="border-b border-[var(--line-soft)]">
                <td className="py-2 text-[var(--ink)]">
                  {i.titleSnapshot}
                  {i.taxRateSnapshot === 8 ? <span className="ml-1 text-[var(--muted)]">※</span> : null}
                </td>
                <td className="py-2 text-right text-[var(--ink-2)]">{i.quantity}</td>
                <td className="py-2 text-right text-[var(--ink-2)]">{yen(i.lineTotal)}</td>
              </tr>
            ))}
            {o.discountAmount > 0 ? (
              <tr className="border-b border-[var(--line-soft)]">
                <td className="py-2 text-[var(--ink)]">
                  値引き
                  {o.discountNote ? (
                    <span className="ml-1 text-[12px] text-[var(--muted)]">（{o.discountNote}）</span>
                  ) : null}
                </td>
                <td className="py-2 text-right text-[var(--ink-2)]">1</td>
                <td className="py-2 text-right text-[var(--ink-2)]">−{yen(o.discountAmount)}</td>
              </tr>
            ) : null}
            {o.shippingFee > 0 ? (
              <tr className="border-b border-[var(--line-soft)]">
                <td className="py-2 text-[var(--ink)]">送料</td>
                <td className="py-2 text-right text-[var(--ink-2)]">1</td>
                <td className="py-2 text-right text-[var(--ink-2)]">{yen(o.shippingFee)}</td>
              </tr>
            ) : null}
            {o.buyerFeeAmount > 0 ? (
              <tr className="border-b border-[var(--line-soft)]">
                <td className="py-2 text-[var(--ink)]">購入手数料</td>
                <td className="py-2 text-right text-[var(--ink-2)]">1</td>
                <td className="py-2 text-right text-[var(--ink-2)]">{yen(o.buyerFeeAmount)}</td>
              </tr>
            ) : null}
          </tbody>
        </table>

        {/* ④⑤ 税率ごとの対価の額と消費税額 */}
        <table className="mt-6 w-full border-collapse text-[13px]">
          <tbody>
            {r.buckets.map((b) => (
              <tr key={b.taxRate} className="border-b border-[var(--line-soft)]">
                <td className="py-2 text-[var(--ink-2)]">
                  {b.taxRate}%対象{b.taxRate === 8 ? "（軽減税率）" : ""}
                </td>
                <td className="py-2 text-right text-[var(--ink-2)]">{yen(b.excludingTax)}</td>
                <td className="py-2 text-right text-[var(--muted)]">消費税 {yen(b.tax)}</td>
              </tr>
            ))}
            <tr>
              <td className="py-2 font-bold text-[var(--ink)]">合計（税込）</td>
              <td className="py-2 text-right font-bold text-[var(--ink)]" colSpan={2}>{yen(r.total)}</td>
            </tr>
          </tbody>
        </table>

        {hasReduced ? (
          <p className="mt-2 text-[11px] text-[var(--muted)]">※は軽減税率（8%）対象品目です。</p>
        ) : null}
        <p className="mt-1 text-[11px] text-[var(--muted)]">
          送料・購入手数料は標準税率（{SERVICE_TAX_RATE}%）です。
        </p>

        {/* ① 発行者 */}
        <div className="mt-10 border-t border-[var(--line)] pt-5 text-[13px] leading-6">
          <p className="text-[12px] text-[var(--muted)]">発行者</p>
          <p className="mt-1 font-bold text-[var(--ink)]">{o.shop.legalName ?? o.shop.name}</p>
          {o.shop.legalPostalCode || o.shop.legalAddress ? (
            <p className="text-[var(--ink-2)]">
              {o.shop.legalPostalCode ? `〒${o.shop.legalPostalCode} ` : ""}
              {o.shop.legalAddress}
            </p>
          ) : null}
          {o.shop.legalPhone ? <p className="text-[var(--ink-2)]">{o.shop.legalPhone}</p> : null}
          {invoiceNo ? (
            <p className="mt-1 text-[var(--ink)]">登録番号：{invoiceNo}</p>
          ) : (
            <p className="mt-1 text-[12px] text-[var(--muted)]">
              ※この発行者は適格請求書発行事業者の登録がないため、仕入税額控除の対象外です。
            </p>
          )}
        </div>

        <p className="mt-6 text-[11px] leading-5 text-[var(--muted)]">
          この商品は上記の事業者が販売しました。NAKAMA（株式会社グラブデザイン）は取引の場と決済の仕組みを提供しています。
        </p>
      </article>
    </div>
  );
}

