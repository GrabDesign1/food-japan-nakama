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
import { PREFECTURES } from "@/lib/member-taxonomy";
import { eyebrowCls, h1Cls } from "@/lib/ui";
import { CheckoutForm } from "./_CheckoutForm";

export const metadata = { title: "お会計" };

export default async function CheckoutPage({
  params, searchParams,
}: {
  params: Promise<{ shopId: string }>;
  searchParams: Promise<{ pref?: string }>;
}) {
  const su = await getSessionUser();
  if (!su) redirect("/login");
  const me = await getOrCreateMemberForUser(su);
  const { shopId } = await params;
  const sp = await searchParams;

  const carts = await listMyCarts(me.id);
  const view = carts.find((c) => c.shop.id === shopId);
  if (!view) redirect("/cart");

  const shop = await prisma.shop.findUnique({ where: { id: shopId } });
  if (!shop) notFound();

  // 既定は会員プロフィールの都道府県
  const pref =
    sp.pref && PREFECTURES.includes(sp.pref) ? sp.pref
    : me.prefecture && PREFECTURES.includes(me.prefecture) ? me.prefecture
    : "";

  const q = pref ? await quoteCart(me.id, shopId, pref) : null;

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
          quoteError={q && !q.ok ? q.error : null}
          initialQuote={
            q && q.ok
              ? {
                  subtotal: q.quote.subtotal,
                  shippingFee: q.quote.shippingFee,
                  buyerFeeRate: q.quote.buyerFeeRate,
                  buyerFeeAmount: q.quote.buyerFeeAmount,
                  chargeAmount: q.quote.chargeAmount,
                }
              : null
          }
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
