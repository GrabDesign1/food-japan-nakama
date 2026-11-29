// 受注（出店者）。2026-11-29。
// ⚠️ 状態で絞り込まない。未発送を上に出し、あとはバッジで区別する。
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getOrCreateMemberForUser } from "@/lib/member";
import { prisma } from "@/lib/db";
import { getMyShop } from "@/lib/shop";
import { eyebrowCls, h1Cls } from "@/lib/ui";
import { OrderRow } from "./_OrderRow";

export const metadata = { title: "注文" };

const fmt = (d: Date) =>
  new Intl.DateTimeFormat("ja-JP", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tokyo" }).format(d);

export default async function ShopOrdersPage() {
  const su = await getSessionUser();
  if (!su) redirect("/login");
  const me = await getOrCreateMemberForUser(su);
  const shop = await getMyShop(me.id);
  if (!shop) redirect("/shop-admin");

  const orders = await prisma.shopOrder.findMany({
    // ⚠️ 未入金（pending）は決済の途中で捨てられた注文なので見せない
    where: { shopId: shop.id, status: { not: "pending" } },
    include: { items: true },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  const unshipped = orders.filter((o) => o.status === "paid" || o.status === "preparing");
  const rest = orders.filter((o) => !(o.status === "paid" || o.status === "preparing"));
  const sorted = [...unshipped, ...rest];

  return (
    <div className="mx-auto max-w-[900px] px-5 py-8">
      <p className={eyebrowCls}>NAKAMA ストア</p>
      <h1 className={`${h1Cls} mt-1`}>注文</h1>
      <p className="mt-2 text-[13px] text-[var(--muted)]">
        {unshipped.length > 0
          ? <><strong className="text-[var(--ink)]">未発送が{unshipped.length}件</strong>あります。</>
          : "未発送の注文はありません。"}
      </p>

      {sorted.length === 0 ? (
        <p className="mt-8 text-[13px] text-[var(--muted)]">まだ注文はありません。</p>
      ) : (
        <ul className="mt-6 space-y-4">
          {sorted.map((o) => (
            <OrderRow
              key={o.id}
              order={{
                id: o.id, code: o.code, status: o.status, createdAt: fmt(o.createdAt),
                shipName: o.shipName, shipPostalCode: o.shipPostalCode,
                shipPrefecture: o.shipPrefecture, shipAddress: o.shipAddress,
                shipPhone: o.shipPhone, shipNote: o.shipNote,
                subtotal: o.subtotal, shippingFee: o.shippingFee,
                discountAmount: o.discountAmount, discountNote: o.discountNote,
                payoutAmount: o.payoutAmount, sellerFeeAmount: o.sellerFeeAmount,
                trackingCarrier: o.trackingCarrier, trackingNumber: o.trackingNumber,
                desiredDelivery: o.desiredDeliveryDate
                  ? new Intl.DateTimeFormat("ja-JP", { dateStyle: "long", timeZone: "Asia/Tokyo" }).format(o.desiredDeliveryDate)
                    + (o.desiredDeliverySlot ? `／${o.desiredDeliverySlot}` : "")
                  : null,
                items: o.items.map((i) => ({ title: i.titleSnapshot, quantity: i.quantity, lineTotal: i.lineTotal })),
              }}
            />
          ))}
        </ul>
      )}

      <p className="mt-8 text-[13px]">
        <Link href="/shop-admin" className="underline hover:text-[var(--ink-2)]">お店の管理に戻る</Link>
      </p>
    </div>
  );
}
