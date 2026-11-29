"use client";

// 送料表の編集。2026-11-29。
// ⚠️ ここで決めた金額だけが注文に使われる。出店者が注文ごとに送料を打ち込むことはできない。

import { useActionState } from "react";
import { saveShippingRate, deleteShippingRate, type ShipState } from "./actions";
import { SHIPPING_TYPES } from "@/lib/ec-core";
import { btn, input } from "@/lib/ui";

type Row = { id: string; shippingType: string; prefecture: string | null; fee: number; freeThreshold: number | null };

const yen = (n: number) => `${n.toLocaleString()}円`;

export function ShippingEditor({ rows, prefectures }: { rows: Row[]; prefectures: readonly string[] }) {
  const [sState, sAction, sPending] = useActionState<ShipState, FormData>(saveShippingRate, {});
  const [dState, dAction] = useActionState<ShipState, FormData>(deleteShippingRate, {});

  const hasFlat = (t: string) => rows.some((r) => r.shippingType === t && r.prefecture === null);

  return (
    <div className="space-y-8">
      <section className="rounded-[12px] border border-[var(--line)] bg-white p-5">
        <h2 className="text-[16px] font-bold text-[var(--ink)]">送料を追加・変更する</h2>
        <p className="mt-1 text-[12px] leading-5 text-[var(--muted)]">
          都道府県を空欄にすると「全国一律」になります。個別に決めた都道府県は、そちらが優先されます。
        </p>
        <form action={sAction} className="mt-4 flex flex-wrap items-end gap-3">
          <label className="min-w-[130px]">
            <span className="mb-1 block text-[12px] text-[var(--muted)]">配送区分</span>
            <select name="shippingType" className={input("sm")}>
              {SHIPPING_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
          </label>
          <label className="min-w-[140px]">
            <span className="mb-1 block text-[12px] text-[var(--muted)]">都道府県</span>
            <select name="prefecture" className={input("sm")}>
              <option value="">全国一律</option>
              {prefectures.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          <label className="min-w-[110px]">
            <span className="mb-1 block text-[12px] text-[var(--muted)]">送料（円）</span>
            <input name="fee" inputMode="numeric" required className={input("sm")} />
          </label>
          <label className="min-w-[150px]">
            <span className="mb-1 block text-[12px] text-[var(--muted)]">送料無料になる金額</span>
            <input name="freeThreshold" inputMode="numeric" placeholder="なしなら空欄" className={input("sm")} />
          </label>
          <button disabled={sPending} className={btn("primary", "sm")}>{sPending ? "保存中…" : "保存する"}</button>
        </form>
        {sState.error ? <p className="mt-2 text-[12px] text-[#b3261e]">{sState.error}</p> : null}
        {sState.ok ? <p className="mt-2 text-[12px] text-[var(--green-d)]">{sState.ok}</p> : null}
      </section>

      {SHIPPING_TYPES.map((t) => {
        const list = rows.filter((r) => r.shippingType === t.key);
        return (
          <section key={t.key}>
            <h3 className="text-[14px] font-bold text-[var(--ink)]">{t.label}</h3>
            {!hasFlat(t.key) ? (
              <p className="mt-1 text-[12px] text-[#b3261e]">
                ⚠️ 全国一律が未設定です。個別に決めた都道府県以外へは<strong>注文できません</strong>。
              </p>
            ) : null}
            {list.length === 0 ? (
              <p className="mt-2 text-[12px] text-[var(--muted)]">設定がありません。</p>
            ) : (
              <ul className="mt-2 divide-y divide-[var(--line-soft)] overflow-hidden rounded-[10px] border border-[var(--line)] bg-white">
                {list.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-[13px]">
                    <span className="min-w-[100px] font-bold text-[var(--ink)]">{r.prefecture ?? "全国一律"}</span>
                    <span className="text-[var(--ink-2)]">{yen(r.fee)}</span>
                    {r.freeThreshold !== null ? (
                      <span className="text-[12px] text-[var(--green-d)]">{yen(r.freeThreshold)}以上で送料無料</span>
                    ) : null}
                    <form action={dAction} className="ml-auto">
                      <input type="hidden" name="id" value={r.id} />
                      <button className="text-[12px] text-[var(--muted)] underline hover:text-[#b3261e]">削除</button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
      {dState.error ? <p className="text-[12px] text-[#b3261e]">{dState.error}</p> : null}
    </div>
  );
}
