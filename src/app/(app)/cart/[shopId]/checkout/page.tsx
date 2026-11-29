// お会計。2026-11-29。
//
// ⚠️ 送料と手数料は**サーバーで確定する**。クライアントから渡された金額は一切使わない。
// ⚠️ 都道府県を変えたら ?pref= が変わり、ここで計算し直す。
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getOrCreateMemberForUser } from "@/lib/member";
import { prisma } from "@/lib/db";
import { listMyCarts, quoteCart } from "@/lib/cart";
import { normalizeCouponCode } from "@/lib/discount-core";
import type { PurchaseMode } from "@/lib/ec-core";
import { PREFECTURES } from "@/lib/member-taxonomy";
import { earliestDeliveryDate, latestDeliveryDate, DEFAULT_DELIVERY_SLOTS } from "@/lib/ec-core";
import { eyebrowCls, h1Cls } from "@/lib/ui";
import { CheckoutForm } from "./_CheckoutForm";

export const metadata = { title: "お会計" };

export default async function CheckoutPage({
  params, searchParams,
}: {
  params: Promise<{ shopId: string }>;
  searchParams: Promise<{ pref?: string; coupon?: string; mode?: string }>;
}) {
  const su = await getSessionUser();
  if (!su) redirect("/login");
  const me = await getOrCreateMemberForUser(su);
  const { shopId } = await params;
  const sp = await searchParams;

  // ⚠️ 小売と卸でカートが別。どちらのカートの会計かをURLで受け取る。
  const mode: PurchaseMode = sp.mode === "wholesale" ? "wholesale" : "retail";
  const carts = await listMyCarts(me.id);
  const view = carts.find((c) => c.shop.id === shopId && c.mode === mode);
  if (!view) redirect("/cart");

  const shop = await prisma.shop.findUnique({ where: { id: shopId } });
  if (!shop) notFound();

  // 既定は会員プロフィールの都道府県
  const pref =
    sp.pref && PREFECTURES.includes(sp.pref) ? sp.pref
    : me.prefecture && PREFECTURES.includes(me.prefecture) ? me.prefecture
    : "";

  // ⚠️ クーポンもサーバーで判定する。画面側で割引を計算しない。
  //    コードはURLに載せる（都道府県と同じやり方）。効かなければ理由を返す。
  const coupon = normalizeCouponCode(sp.coupon ?? "") || null;
  const q = pref ? await quoteCart(me.id, shopId, pref, coupon, mode) : null;

  // ⚠️ 選べる日の範囲はサーバーが決める。守れない日を画面に出さない。
  const ymd = (d: Date) =>
    new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" }).format(d); // YYYY-MM-DD
  const lead = view.lines.reduce((mx, l) => Math.max(mx, l.leadTimeDays ?? 1), 1);
  const now = new Date();
  const delivery = shop.deliveryDateEnabled
    ? {
        minDate: ymd(earliestDeliveryDate(now, lead)),
        maxDate: ymd(latestDeliveryDate(now)),
        slots: shop.deliveryTimeSlots.length > 0
          ? shop.deliveryTimeSlots
          : [...DEFAULT_DELIVERY_SLOTS],
      }
    : null;

  return (
    <div className="mx-auto max-w-[1000px] px-5 py-8">
      <p className={eyebrowCls}>
        <Link href="/cart" className="underline hover:text-[var(--ink-2)]">カート</Link> ／ お会計
      </p>
      <h1 className={`${h1Cls} mt-1`}>お会計</h1>

      <div className="mt-8">
        <CheckoutForm
          shopId={shopId}
          shopName={view.shop.name}
          prefectures={PREFECTURES}
          initialPrefecture={pref}
          delivery={delivery}
          quoteError={q && !q.ok ? q.error : null}
          initialQuote={
            q && q.ok
              ? {
                  subtotal: q.quote.subtotal,
                  shippingFee: q.quote.shippingFee,
                  buyerFeeRate: q.quote.buyerFeeRate,
                  buyerFeeAmount: q.quote.buyerFeeAmount,
                  chargeAmount: q.quote.chargeAmount,
                  discountAmount: q.quote.discount.amountOff,
                  discountNames: q.quote.discount.applied.map((a) => a.name),
                  freeShipping: q.quote.discount.freeShipping,
                }
              : null
          }
          mode={mode}
          coupon={coupon ?? ""}
          couponError={q && q.ok ? (q.quote.discount.couponError ?? null) : null}
          lines={view.lines.map((l) => ({
            offeringId: l.offeringId, title: l.title, quantity: l.quantity, lineTotal: l.lineTotal,
          }))}
          defaults={{
            name: me.name ?? "",
            postalCode: me.postalCode ?? "",
            address: [me.city, me.address].filter(Boolean).join(""),
            phone: me.contactMobile ?? "",
          }}
        />
      </div>
    </div>
  );
}
