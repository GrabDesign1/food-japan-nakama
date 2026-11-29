"use client";

// 配送方法と送料。2026-11-29（STORES実査を受けて作り直し）。
//
// ⚠️ 配送方法は出店者が自由に作る（宅配便・クール便・路線便…）。固定3種では
//    「大口は路線便」のような実務が表現できない。
// ⚠️ 送料は表からの自動計算のみ。注文ごとの手入力は作らない（手数料の抜け道になる）。

import { useActionState, useState } from "react";
import {
  saveShippingMethod, deleteShippingMethod,
  saveShippingRate, deleteShippingRate, saveShippingCalcMode,
  type ShipState,
} from "./actions";
import { SHIPPING_KINDS, shippingKindLabel } from "@/lib/ec-core";
import { btn, input } from "@/lib/ui";

type Rate = { id: string; prefecture: string | null; fee: number; freeThreshold: number | null };
type Method = {
  id: string; name: string; kind: string; leadTimeDays: number | null;
  itemCount: number; rates: Rate[];
};

const yen = (n: number) => `${n.toLocaleString()}円`;

export function ShippingEditor({
  methods, prefectures, calcMode,
}: { methods: Method[]; prefectures: readonly string[]; calcMode: string }) {
  const [mState, mAction, mPending] = useActionState<ShipState, FormData>(saveShippingMethod, {});
  const [dState, dAction] = useActionState<ShipState, FormData>(deleteShippingMethod, {});
  const [cState, cAction, cPending] = useActionState<ShipState, FormData>(saveShippingCalcMode, {});

  return (
    <div className="space-y-10">
      {/* ── 計算方法 ── */}
      <section className="rounded-[12px] border border-[var(--line)] bg-white p-5">
        <h2 className="text-[16px] font-bold text-[var(--ink)]">配送方法がまたがったとき</h2>
        <p className="mt-1 text-[12px] leading-5 text-[var(--muted)]">
          常温とクールを一緒に買われたときなど、1つのご注文に配送方法が混ざったときの送料の決め方です。
        </p>
        <form action={cAction} className="mt-3 space-y-2">
          {[
            { v: "highest", label: "一番高い送料でまとめて発送する", note: "1箱で送る店向け。お客様の負担が軽い" },
            { v: "sum", label: "配送方法ごとに送料を合算する", note: "別便で送る店向け。実費に近い" },
          ].map((o) => (
            <label key={o.v} className="flex cursor-pointer items-start gap-3 rounded-[10px] border border-[var(--line)] p-3 hover:border-[var(--ink-2)]">
              <input type="radio" name="shippingCalcMode" value={o.v} defaultChecked={calcMode === o.v} className="mt-0.5 h-4 w-4" />
              <span>
                <span className="block text-[13px] font-bold text-[var(--ink)]">{o.label}</span>
                <span className="mt-0.5 block text-[12px] text-[var(--muted)]">{o.note}</span>
              </span>
            </label>
          ))}
          <button disabled={cPending} className={btn("ghost", "sm")}>{cPending ? "保存中…" : "保存する"}</button>
        </form>
        {cState.ok ? <p className="mt-2 text-[12px] text-[var(--green-d)]">{cState.ok}</p> : null}
        {cState.error ? <p className="mt-2 text-[12px] text-[#b3261e]">{cState.error}</p> : null}
      </section>

      {/* ── 配送方法を追加 ── */}
      <section className="rounded-[12px] border border-[var(--line)] bg-white p-5">
        <h2 className="text-[16px] font-bold text-[var(--ink)]">配送方法を追加する</h2>
        <p className="mt-1 text-[12px] leading-5 text-[var(--muted)]">
          「宅配便」「クール便」「路線便」など、実際に使う便の名前で作ってください。商品ごとに選べます。
        </p>
        <form action={mAction} className="mt-3 flex flex-wrap items-end gap-3">
          <label className="min-w-[180px] flex-1">
            <span className="mb-1 block text-[12px] text-[var(--muted)]">名前</span>
            <input name="name" required placeholder="クール便" className={input("sm")} />
          </label>
          <label className="min-w-[140px]">
            <span className="mb-1 block text-[12px] text-[var(--muted)]">温度帯</span>
            <select name="kind" className={input("sm")}>
              {SHIPPING_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
            </select>
          </label>
          <label className="min-w-[140px]">
            <span className="mb-1 block text-[12px] text-[var(--muted)]">発送までの日数</span>
            <input name="leadTimeDays" inputMode="numeric" placeholder="3" className={input("sm")} />
          </label>
          <button disabled={mPending} className={btn("primary", "sm")}>{mPending ? "追加中…" : "追加する"}</button>
        </form>
        {mState.ok ? <p className="mt-2 text-[12px] text-[var(--green-d)]">{mState.ok}</p> : null}
        {mState.error ? <p className="mt-2 text-[12px] text-[#b3261e]">{mState.error}</p> : null}
        {dState.error ? <p className="mt-2 text-[12px] text-[#b3261e]">{dState.error}</p> : null}
        {dState.ok ? <p className="mt-2 text-[12px] text-[var(--green-d)]">{dState.ok}</p> : null}
      </section>

      {/* ── 配送方法ごとの送料 ── */}
      {methods.length === 0 ? (
        <p className="text-[13px] text-[var(--muted)]">配送方法がありません。上から追加してください。</p>
      ) : (
        methods.map((m) => (
          <MethodBlock key={m.id} method={m} prefectures={prefectures} onDelete={dAction} />
        ))
      )}
    </div>
  );
}

function MethodBlock({
  method, prefectures, onDelete,
}: { method: Method; prefectures: readonly string[]; onDelete: (fd: FormData) => void }) {
  const [rState, rAction, rPending] = useActionState<ShipState, FormData>(saveShippingRate, {});
  const [xState, xAction] = useActionState<ShipState, FormData>(deleteShippingRate, {});
  const [open, setOpen] = useState(method.rates.length === 0);
  const hasFlat = method.rates.some((r) => r.prefecture === null);

  return (
    <section className="overflow-hidden rounded-[12px] border border-[var(--line)] bg-white">
      <header className="flex flex-wrap items-center gap-3 border-b border-[var(--line-soft)] px-5 py-3.5">
        <span className="text-[15px] font-bold text-[var(--ink)]">{method.name}</span>
        <span className="rounded-full bg-[var(--line-soft)] px-2.5 py-0.5 text-[11px] text-[var(--muted)]">
          {shippingKindLabel(method.kind)}
        </span>
        <span className="text-[12px] text-[var(--muted)]">
          {method.rates.length}件の送料 ／ {method.itemCount}商品
          {method.leadTimeDays ? ` ／ 発送まで${method.leadTimeDays}日` : ""}
        </span>
        <div className="ml-auto flex items-center gap-3">
          <button type="button" onClick={() => setOpen((v) => !v)} className="text-[12px] underline text-[var(--muted)] hover:text-[var(--ink-2)]">
            {open ? "閉じる" : "送料を設定"}
          </button>
          <form action={onDelete}>
            <input type="hidden" name="id" value={method.id} />
            <button className="text-[12px] text-[var(--muted)] underline hover:text-[#b3261e]">削除</button>
          </form>
        </div>
      </header>

      {!hasFlat ? (
        <p className="border-b border-[var(--line-soft)] bg-[#fdecec] px-5 py-2.5 text-[12px] text-[#b3261e]">
          ⚠️ 全国一律が未設定です。個別に決めた都道府県以外へは<strong>注文できません</strong>。
        </p>
      ) : null}

      {method.rates.length > 0 ? (
        <ul className="divide-y divide-[var(--line-soft)]">
          {method.rates.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-2.5 text-[13px]">
              <span className="min-w-[100px] font-bold text-[var(--ink)]">{r.prefecture ?? "全国一律"}</span>
              <span className="text-[var(--ink-2)]">{yen(r.fee)}</span>
              {r.freeThreshold !== null ? (
                <span className="text-[12px] text-[var(--green-d)]">{yen(r.freeThreshold)}以上で送料無料</span>
              ) : null}
              <form action={xAction} className="ml-auto">
                <input type="hidden" name="id" value={r.id} />
                <button className="text-[12px] text-[var(--muted)] underline hover:text-[#b3261e]">削除</button>
              </form>
            </li>
          ))}
        </ul>
      ) : null}

      {open ? (
        <form action={rAction} className="flex flex-wrap items-end gap-3 border-t border-[var(--line-soft)] bg-[#fafbfb] px-5 py-4">
          <input type="hidden" name="shippingMethodId" value={method.id} />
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
          <label className="min-w-[160px]">
            <span className="mb-1 block text-[12px] text-[var(--muted)]">送料無料になる金額</span>
            <input name="freeThreshold" inputMode="numeric" placeholder="なしなら空欄" className={input("sm")} />
          </label>
          <button disabled={rPending} className={btn("primary", "sm")}>{rPending ? "保存中…" : "保存する"}</button>
        </form>
      ) : null}

      {rState.ok ? <p className="px-5 py-2 text-[12px] text-[var(--green-d)]">{rState.ok}</p> : null}
      {rState.error ? <p className="px-5 py-2 text-[12px] text-[#b3261e]">{rState.error}</p> : null}
      {xState.error ? <p className="px-5 py-2 text-[12px] text-[#b3261e]">{xState.error}</p> : null}
    </section>
  );
}
