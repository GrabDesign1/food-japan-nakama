// 注文の詳細（買い手）。2026-11-29。
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getOrCreateMemberForUser } from "@/lib/member";
import { prisma } from "@/lib/db";
import { eyebrowCls, h1Cls } from "@/lib/ui";

export const metadata = { title: "注文の詳細" };

const yen = (n: number) => `${n.toLocaleString()}円`;
const fmt = (d: Date | null) =>
  d ? new Intl.DateTimeFormat("ja-JP", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tokyo" }).format(d) : "—";
const STATUS: Record<string, string> = {
  paid: "お支払い済み（発送をお待ちください）", preparing: "準備中", shipped: "発送済み",
  completed: "完了", cancelled: "キャンセル", refunded: "返金済み",
};

export default async function OrderDetailPage({
  params, searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ paid?: string }>;
}) {
  const su = await getSessionUser();
  if (!su) redirect("/login");
  const me = await getOrCreateMemberForUser(su);
  const { code } = await params;
  const sp = await searchParams;

  // ⚠️ 自分の注文しか見られない
  const o = await prisma.shopOrder.findFirst({
    where: { code, buyerMemberId: me.id },
    include: { items: true, shop: { select: { name: true, slug: true } } },
  });
  if (!o) notFound();

  return (
    <div className="mx-auto max-w-[760px] px-5 py-8">
      <p className={eyebrowCls}>
        <Link href="/orders" className="underline hover:text-[var(--ink-2)]">購入履歴</Link> ／ {o.code}
      </p>
      <h1 className={`${h1Cls} mt-1`}>
        <Link href={`/shop/${o.shop.slug}`} className="hover:underline">{o.shop.name}</Link>
      </h1>

      {sp.paid === "1" && o.status === "pending" ? (
        <p className="mt-4 rounded-[10px] bg-[#fff9ec] px-4 py-3 text-[13px] leading-6 text-[#8a6100]">
          お支払いの確認中です。少し時間をおいて、この画面を開き直してください。
        </p>
      ) : null}
      {o.status !== "pending" ? (
        <p className="mt-4 rounded-[10px] bg-[#edf7ee] px-4 py-3 text-[13px] leading-6 text-[var(--green-d)]">
          {STATUS[o.status] ?? o.status}
        </p>
      ) : null}

      <section className="mt-6 overflow-hidden rounded-[12px] border border-[var(--line)] bg-white">
        <ul className="divide-y divide-[var(--line-soft)]">
          {o.items.map((i) => (
            <li key={i.id} className="flex gap-3 px-5 py-3 text-[13px]">
              <span className="min-w-0 flex-1 text-[var(--ink)]">{i.titleSnapshot}</span>
              <span className="shrink-0 text-[var(--muted)]">×{i.quantity}</span>
              <span className="shrink-0 text-[var(--ink-2)]">{yen(i.lineTotal)}</span>
            </li>
          ))}
        </ul>
        <div className="space-y-1 border-t border-[var(--line-soft)] px-5 py-4 text-[13px]">
          <Line label="商品代金" value={yen(o.subtotal + o.discountAmount)} />
          {o.discountAmount > 0 ? (
            <Line label={o.discountNote ?? "値引き"} value={`−${yen(o.discountAmount)}`} />
          ) : null}
          <Line label="送料" value={yen(o.shippingFee)} />
          {o.buyerFeeAmount > 0 ? <Line label={`購入手数料（${o.buyerFeeRate / 100}%）`} value={yen(o.buyerFeeAmount)} /> : null}
          <div className="flex items-baseline justify-between border-t border-[var(--line-soft)] pt-2">
            <span className="font-bold text-[var(--ink)]">お支払い額</span>
            <span className="text-[18px] font-bold text-[var(--ink)]">{yen(o.chargeAmount)}</span>
          </div>
        </div>
      </section>

      <section className="mt-6 rounded-[12px] border border-[var(--line)] bg-white p-5 text-[13px] leading-6">
        <p className="font-bold text-[var(--ink)]">お届け先</p>
        <p className="mt-1 text-[var(--ink-2)]">
          {o.shipName} 様<br />
          〒{o.shipPostalCode} {o.shipPrefecture}{o.shipAddress}<br />
          {o.shipPhone}
        </p>
        {o.shippedAt ? (
          <p className="mt-3 text-[var(--ink-2)]">
            発送：{fmt(o.shippedAt)}
            {o.trackingCarrier ? `／${o.trackingCarrier}` : ""}
            {o.trackingNumber ? `／追跡番号 ${o.trackingNumber}` : ""}
          </p>
        ) : null}
      </section>

      {/* ⚠️ 機能を作ったらUIに繋ぐ。領収書への導線が無いと作った意味がない。 */}
      {o.status !== "pending" && o.status !== "cancelled" ? (
        <p className="mt-6">
          <Link
            href={`/orders/${o.code}/receipt`}
            className="inline-flex rounded-full border border-[var(--line)] px-4 py-2 text-[13px] text-[var(--ink-2)] hover:border-[var(--ink-2)]"
          >
            領収書を表示・印刷する
          </Link>
        </p>
      ) : null}

      {o.desiredDeliveryDate ? (
        <p className="mt-4 text-[13px] text-[var(--ink-2)]">
          お届け希望：{new Intl.DateTimeFormat("ja-JP", { dateStyle: "long", timeZone: "Asia/Tokyo" }).format(o.desiredDeliveryDate)}
          {o.desiredDeliverySlot ? `／${o.desiredDeliverySlot}` : ""}
        </p>
      ) : null}

      <p className="mt-6 text-[12px] leading-6 text-[var(--muted)]">
        この商品の販売者は {o.shop.name} です。
        <Link href={`/shop/${o.shop.slug}/tokushoho`} className="ml-1 underline">特定商取引法に基づく表記</Link>
      </p>
    </div>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between">
      <span className="text-[var(--muted)]">{label}</span>
      <span className="text-[var(--ink-2)]">{value}</span>
    </div>
  );
}
