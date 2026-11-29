"use client";

import { useActionState } from "react";
import { markShipped, type ShipOrderState } from "./actions";
import { btn, input } from "@/lib/ui";

type Order = {
  id: string; code: string; status: string; createdAt: string;
  shipName: string; shipPostalCode: string; shipPrefecture: string;
  shipAddress: string; shipPhone: string; shipNote: string | null;
  subtotal: number; shippingFee: number; payoutAmount: number; sellerFeeAmount: number;
  discountAmount: number; discountNote: string | null;
  items: { title: string; quantity: number; lineTotal: number }[];
  trackingCarrier: string | null; trackingNumber: string | null;
  desiredDelivery: string | null;
};

const yen = (n: number) => `${n.toLocaleString()}円`;
const STATUS: Record<string, string> = {
  pending: "未入金", paid: "入金済み（未発送）", preparing: "準備中",
  shipped: "発送済み", completed: "完了", cancelled: "キャンセル", refunded: "返金済み",
};

export function OrderRow({ order }: { order: Order }) {
  const [state, action, pending] = useActionState<ShipOrderState, FormData>(markShipped, {});
  const needsShipping = order.status === "paid" || order.status === "preparing";

  return (
    <li className={`rounded-[12px] border bg-white p-5 ${needsShipping ? "border-[#f0a000]" : "border-[var(--line)]"}`}>
      <div className="flex flex-wrap items-baseline gap-3">
        <span className="text-[14px] font-bold text-[var(--ink)]">{order.code}</span>
        <span className={`rounded-full px-2.5 py-0.5 text-[12px] ${needsShipping ? "bg-[#fff3d6] text-[#8a6100]" : "bg-[var(--line-soft)] text-[var(--muted)]"}`}>
          {STATUS[order.status] ?? order.status}
        </span>
        <span className="text-[12px] text-[var(--muted)]">{order.createdAt}</span>
      </div>

      <ul className="mt-3 space-y-1 text-[13px] text-[var(--ink-2)]">
        {order.items.map((i, k) => (
          <li key={k} className="flex gap-2">
            <span className="min-w-0 flex-1">{i.title}</span>
            <span className="shrink-0 text-[var(--muted)]">×{i.quantity}</span>
            <span className="shrink-0">{yen(i.lineTotal)}</span>
          </li>
        ))}
      </ul>

      <p className="mt-2 text-[13px] text-[var(--ink-2)]">
        商品 {yen(order.subtotal)}
        {order.discountAmount > 0 ? (
          <span className="text-[var(--muted)]">
            （{order.discountNote ?? "値引き"} −{yen(order.discountAmount)} 適用後）
          </span>
        ) : null}{" "}
        ＋ 送料 {yen(order.shippingFee)} − 手数料 {yen(order.sellerFeeAmount)} ＝
        <strong className="ml-1 text-[var(--ink)]">お受け取り {yen(order.payoutAmount)}</strong>
      </p>

      {/* ⚠️ お届け先は個人情報。画面の外に持ち出さない。 */}
      <div className="mt-3 rounded-[10px] bg-[#fafbfb] px-4 py-3 text-[13px] leading-6 text-[var(--ink-2)]">
        <p className="font-bold text-[var(--ink)]">{order.shipName} 様</p>
        <p>〒{order.shipPostalCode} {order.shipPrefecture}{order.shipAddress}</p>
        <p>{order.shipPhone}</p>
        {order.shipNote ? <p className="mt-1 text-[var(--muted)]">ご要望：{order.shipNote}</p> : null}
        {/* ⚠️ 生鮮は受け取れない日に送るのがいちばんの事故。発送画面で必ず見えるようにする。 */}
        {order.desiredDelivery ? (
          <p className="mt-2 rounded-[8px] bg-[#fff3d6] px-3 py-1.5 font-bold text-[#8a6100]">
            お届け希望：{order.desiredDelivery}
          </p>
        ) : null}
      </div>

      {needsShipping ? (
        <form action={action} className="mt-3 flex flex-wrap items-end gap-2">
          <input type="hidden" name="orderId" value={order.id} />
          <label className="min-w-[130px]">
            <span className="mb-1 block text-[12px] text-[var(--muted)]">運送会社</span>
            <input name="trackingCarrier" placeholder="ヤマト運輸" className={input("sm")} />
          </label>
          <label className="min-w-[170px] flex-1">
            <span className="mb-1 block text-[12px] text-[var(--muted)]">追跡番号</span>
            <input name="trackingNumber" className={input("sm")} />
          </label>
          <button disabled={pending} className={btn("primary", "sm")}>
            {pending ? "登録中…" : "発送しました"}
          </button>
        </form>
      ) : order.trackingNumber ? (
        <p className="mt-3 text-[12px] text-[var(--muted)]">
          {order.trackingCarrier ?? "運送会社"}／{order.trackingNumber}
        </p>
      ) : null}

      {state.error ? <p className="mt-2 text-[12px] text-[#b3261e]">{state.error}</p> : null}
      {state.ok ? <p className="mt-2 text-[12px] text-[var(--green-d)]">{state.ok}</p> : null}
    </li>
  );
}
