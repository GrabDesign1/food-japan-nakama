"use client";

// カートに入れる。2026-11-29。
// ⚠️ 価格・在庫の判定はサーバー側でもう一度行う。ここの表示は案内にすぎない。

import Link from "next/link";
import { useActionState, useState } from "react";
import { addToCart, type CartState } from "@/app/(app)/cart/actions";
import { btn } from "@/lib/ui";

export function AddToCart({
  offeringId, price, stock, minQuantity, shopSlug, shopName, isMine,
  wholesalePrice = null, wholesaleMinQuantity = null, canSeeWholesale = false,
}: {
  offeringId: string; price: number; stock: number | null;
  minQuantity: number | null; shopSlug: string; shopName: string; isMine: boolean;
  /** 卸価格。⚠️ 承認バイヤー以外には**サーバー側で null にして渡すこと**。 */
  wholesalePrice?: number | null;
  /** 卸の最小ロット */
  wholesaleMinQuantity?: number | null;
  /** 卸価格を見てよい人か。サーバーが判定した結果 */
  canSeeWholesale?: boolean;
}) {
  // ⚠️ 卸で買えるのは「承認済み」かつ「卸価格が入っている」の両方が揃ったときだけ。
  const wholesaleAvailable = canSeeWholesale && wholesalePrice != null && wholesalePrice > 0;
  const [mode, setMode] = useState<"retail" | "wholesale">("retail");
  const active = mode === "wholesale" && wholesaleAvailable;
  const shownPrice = active ? (wholesalePrice as number) : price;
  const minSrc = active ? wholesaleMinQuantity : minQuantity;
  const min = minSrc && minSrc > 1 ? minSrc : 1;
  const [qty, setQty] = useState(1);
  const [state, action, pending] = useActionState<CartState, FormData>(addToCart, {});
  const soldOut = stock !== null && stock <= 0;
  const yen = (n: number) => `${n.toLocaleString()}円`;

  return (
    <div className="rounded-[12px] border border-[var(--line)] bg-white p-5">
      <p className="text-[12px] text-[var(--muted)]">
        <Link href={`/shop/${shopSlug}`} className="underline hover:text-[var(--ink-2)]">{shopName}</Link> が販売
      </p>
      {/* ⚠️ 卸価格は承認バイヤーにしか出ない。サーバーで null にして渡している。 */}
      {wholesaleAvailable ? (
        <div className="mt-2 inline-flex rounded-full border border-[var(--line)] p-0.5">
          {([
            ["retail", "小売"],
            ["wholesale", "卸"],
          ] as const).map(([v, label]) => (
            <button
              key={v}
              type="button"
              onClick={() => { setMode(v); setQty(1); }}
              className={`rounded-full px-3 py-1 text-[12px] ${
                mode === v
                  ? "bg-[var(--ink)] text-white"
                  : "text-[var(--muted)] hover:text-[var(--ink-2)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}

      <p className="mt-1 text-[24px] font-bold text-[var(--ink)]">{yen(shownPrice)}</p>
      {active ? (
        <p className="mt-1 text-[12px] text-[var(--muted)]">
          卸価格です。小売は{yen(price)}。
        </p>
      ) : null}
      {min > 1 ? <p className="mt-1 text-[12px] text-[var(--muted)]">{min}個からのご注文です</p> : null}
      {stock !== null && !soldOut && stock <= 5 ? (
        <p className="mt-1 text-[12px] text-[#b3261e]">残り{stock}個</p>
      ) : null}

      {isMine ? (
        <p className="mt-4 text-[13px] text-[var(--muted)]">ご自身の商品です。</p>
      ) : soldOut ? (
        <p className="mt-4 rounded-[10px] bg-[var(--line-soft)] px-4 py-3 text-center text-[13px] text-[var(--muted)]">
          売り切れました
        </p>
      ) : (
        <form action={action} className="mt-4 space-y-3">
          <input type="hidden" name="offeringId" value={offeringId} />
          <input type="hidden" name="mode" value={active ? "wholesale" : "retail"} />
          <label className="flex items-center gap-2 text-[13px] text-[var(--ink-2)]">
            数量
            <input
              name="quantity" type="number" min={min} max={stock ?? 99} value={Math.max(qty, min)}
              onChange={(e) => setQty(Number(e.target.value))}
              className="w-20 rounded-[8px] border border-[var(--line)] px-2 py-1.5 text-right"
            />
          </label>
          <button type="submit" disabled={pending} className={`${btn("primary")} w-full justify-center`}>
            {pending ? "入れています…" : "カートに入れる"}
          </button>
        </form>
      )}

      {state.error ? <p className="mt-3 text-[12px] leading-5 text-[#b3261e]">{state.error}</p> : null}
      {state.ok ? (
        <p className="mt-3 text-[12px] leading-5 text-[var(--green-d)]">
          {state.ok} <Link href="/cart" className="underline">カートを見る</Link>
        </p>
      ) : null}
    </div>
  );
}
