"use client";

/** クーポン・まとめて割の一覧。2026-11-29。 */
import { useActionState, useState } from "react";
import { DiscountForm } from "./_DiscountForm";
import { toggleDiscount, deleteDiscount, type DiscountState } from "./actions";
import { btn } from "@/lib/ui";

export type Row = {
  id: string;
  kind: string;
  name: string;
  code: string | null;
  isActive: boolean;
  valueType: string;
  value: number;
  minQuantity: number | null;
  minSubtotal: number | null;
  maxRedemptions: number | null;
  oncePerMember: boolean;
  startsAt: string | null;
  endsAt: string | null;
  itemScope: string;
  usedCount: number;
  usedAmount: number;
};

function effect(r: Row): string {
  if (r.valueType === "free_shipping") return "送料無料";
  if (r.valueType === "amount") return `${r.value.toLocaleString()}円引き`;
  return `${r.value}％OFF`;
}

function RowActions({ r }: { r: Row }) {
  const [tState, toggle, tPending] = useActionState<DiscountState, FormData>(toggleDiscount, {});
  const [dState, del, dPending] = useActionState<DiscountState, FormData>(deleteDiscount, {});
  return (
    <div className="flex flex-wrap items-center gap-2">
      <form action={toggle}>
        <input type="hidden" name="id" value={r.id} />
        <input type="hidden" name="next" value={r.isActive ? "off" : "on"} />
        <button disabled={tPending} className={btn("ghost", "sm")}>
          {r.isActive ? "停止する" : "有効にする"}
        </button>
      </form>
      <form action={del}>
        <input type="hidden" name="id" value={r.id} />
        <button
          disabled={dPending}
          className="text-[12px] text-[var(--muted)] underline hover:text-[var(--ink-2)]"
        >
          削除
        </button>
      </form>
      {tState.ok || dState.ok ? (
        <span className="text-[12px] text-[var(--muted)]">{tState.ok ?? dState.ok}</span>
      ) : null}
    </div>
  );
}

export function DiscountList({
  rows,
  items,
}: {
  rows: Row[];
  items: { id: string; title: string }[];
}) {
  const [adding, setAdding] = useState(false);
  const volume = rows.filter((r) => r.kind === "volume");
  const coupons = rows.filter((r) => r.kind === "coupon");

  return (
    <div>
      {adding ? (
        <div className="mb-8">
          <DiscountForm items={items} onDone={() => setAdding(false)} />
        </div>
      ) : (
        <button onClick={() => setAdding(true)} className={`${btn("primary")} mb-8`}>
          値引きを作る
        </button>
      )}

      {rows.length === 0 && !adding ? (
        <div className="rounded-lg border border-dashed border-[var(--line)] p-8 text-center">
          <p className="text-[14px] text-[var(--ink)]">まだ値引きはありません。</p>
          <p className="mt-2 text-[13px] leading-6 text-[var(--muted)]">
            卸でまとめ買いしてもらうなら「まとめて割」、
            展示会や商談で配るなら「クーポン」です。
          </p>
        </div>
      ) : null}

      {([
        ["まとめて割", volume, "点数が増えると自動で安くなります。コードは要りません。"],
        ["クーポン", coupons, "お客様がコードを入れると安くなります。"],
      ] as const).map(([title, list, help]) =>
        list.length === 0 ? null : (
          <section key={title} className="mb-8">
            <h2 className="text-[16px] font-bold text-[var(--ink)]">{title}</h2>
            <p className="mt-1 text-[12px] text-[var(--muted)]">{help}</p>
            <ul className="mt-3 space-y-2">
              {list.map((r) => (
                <li
                  key={r.id}
                  className={`rounded-lg border p-4 ${
                    r.isActive ? "border-[var(--line)] bg-white" : "border-[var(--line-soft)] bg-[var(--bg-soft)]"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[14px] font-bold text-[var(--ink)]">
                        {r.name}
                        {!r.isActive ? (
                          <span className="ml-2 rounded bg-[var(--line)] px-1.5 py-0.5 text-[11px] font-normal text-[var(--muted)]">
                            停止中
                          </span>
                        ) : null}
                      </p>
                      <p className="mt-1 text-[13px] text-[var(--ink-2)]">
                        {r.kind === "volume" ? `${r.minQuantity}点以上で ` : null}
                        <strong className="text-[var(--ink)]">{effect(r)}</strong>
                        <span className="ml-2 text-[var(--muted)]">／ {r.itemScope}</span>
                      </p>
                      {r.code ? (
                        <p className="mt-1 font-mono text-[13px] tracking-widest text-[var(--ink)]">{r.code}</p>
                      ) : null}
                      <p className="mt-1 text-[12px] text-[var(--muted)]">
                        {[
                          r.minSubtotal ? `${r.minSubtotal.toLocaleString()}円以上` : null,
                          r.maxRedemptions ? `${r.usedCount}/${r.maxRedemptions}枚` : null,
                          r.oncePerMember ? "お一人さま1回" : null,
                          r.startsAt || r.endsAt ? `${r.startsAt ?? ""}〜${r.endsAt ?? ""}` : null,
                        ]
                          .filter(Boolean)
                          .join("・") || "条件なし"}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[12px] text-[var(--muted)]">使われた回数</p>
                      <p className="text-[18px] font-bold text-[var(--ink)]">{r.usedCount}</p>
                      {r.usedAmount > 0 ? (
                        <p className="text-[12px] text-[var(--muted)]">
                          計 {r.usedAmount.toLocaleString()}円引き
                        </p>
                      ) : null}
                    </div>
                  </div>
                  <div className="mt-3">
                    <RowActions r={r} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )
      )}
    </div>
  );
}
