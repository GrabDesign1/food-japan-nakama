"use client";

// カート。2026-11-29。
// ⚠️ 出店者ごとに分けて表示し、店ごとに決済する。
//    送料・発送・返品・入金先が店ごとに違うので、まとめられない。

import Link from "next/link";
import Image from "next/image";
import { useActionState } from "react";
import { updateCartItem, type CartState } from "./actions";
import { btn } from "@/lib/ui";

type Line = {
  offeringId: string; title: string; image: string | null;
  unitPrice: number; quantity: number; lineTotal: number;
  stock: number | null; problem: string | null;
};
type View = {
  /** retail（マルシェ＝小売）/ wholesale（卸）。カートは分かれている。 */
  mode: "retail" | "wholesale";
  shop: { id: string; slug: string; name: string };
  lines: Line[]; subtotal: number; buyable: boolean;
};

const yen = (n: number) => `${n.toLocaleString()}円`;

export function CartList({ carts }: { carts: View[] }) {
  return (
    <div className="space-y-8">
      {carts.map((c) => (
        <section key={`${c.shop.id}:${c.mode}`} className="overflow-hidden rounded-[12px] border border-[var(--line)] bg-white">
          <div className="flex flex-wrap items-center gap-3 border-b border-[var(--line-soft)] px-5 py-3">
            <Link href={`/shop/${c.shop.slug}`} className="text-[14px] font-bold text-[var(--ink)] hover:underline">
              {c.shop.name}
            </Link>
            {/* ⚠️ 小売と卸はカートが別。どちらのカートか必ず分かるようにする
                （価格も最小ロットも手数料も違うため）。 */}
            {c.mode === "wholesale" ? (
              <span className="rounded-full bg-[var(--md-sys-color-tertiary-container,#fae0a6)] px-2 py-0.5 text-[11px] font-bold text-[var(--md-sys-color-on-tertiary-container,#261a00)]">
                卸
              </span>
            ) : null}
          </div>

          <ul className="divide-y divide-[var(--line-soft)]">
            {c.lines.map((l) => <Row key={l.offeringId} line={l} />)}
          </ul>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line-soft)] px-5 py-4">
            <p className="text-[13px] text-[var(--muted)]">
              商品代金 <strong className="text-[16px] text-[var(--ink)]">{yen(c.subtotal)}</strong>
              <span className="ml-2 text-[12px]">送料と手数料は次の画面で確定します</span>
            </p>
            {c.buyable ? (
              <Link href={`/cart/${c.shop.id}/checkout?mode=${c.mode}`} className={btn("primary", "sm")}>
                購入に進む
              </Link>
            ) : (
              <span className="text-[13px] text-[#b3261e]">買えない商品があります</span>
            )}
          </div>
        </section>
      ))}
    </div>
  );
}

function Row({ line }: { line: Line }) {
  const [state, action, pending] = useActionState<CartState, FormData>(updateCartItem, {});
  const max = line.stock ?? 99;

  return (
    <li className="flex flex-wrap items-center gap-4 px-5 py-4">
      <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-[8px] bg-[var(--line-soft)]">
        {line.image ? <Image src={line.image} alt="" fill className="object-cover" sizes="64px" /> : null}
      </div>
      <div className="min-w-0 flex-1">
        <Link href={`/ledger/${line.offeringId}`} className="line-clamp-2 text-[14px] font-bold text-[var(--ink)] hover:underline">
          {line.title}
        </Link>
        <p className="mt-0.5 text-[13px] text-[var(--ink-2)]">{yen(line.unitPrice)}</p>
        {line.problem ? <p className="mt-1 text-[12px] text-[#b3261e]">{line.problem}</p> : null}
        {state.error ? <p className="mt-1 text-[12px] text-[#b3261e]">{state.error}</p> : null}
      </div>
      <form action={action} className="flex items-center gap-2">
        <input type="hidden" name="offeringId" value={line.offeringId} />
        <input
          name="quantity" type="number" min={0} max={max} defaultValue={line.quantity}
          className="w-16 rounded-[8px] border border-[var(--line)] px-2 py-1 text-right text-[13px]"
        />
        <button disabled={pending} className="text-[12px] text-[var(--muted)] underline hover:text-[var(--ink-2)]">
          {pending ? "…" : "変更"}
        </button>
      </form>
      <p className="w-[90px] shrink-0 text-right text-[14px] font-bold text-[var(--ink)]">{yen(line.lineTotal)}</p>
    </li>
  );
}
