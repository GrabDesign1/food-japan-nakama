"use client";

/**
 * クーポン・まとめて割の作成フォーム。2026-11-29。
 * ⚠️ STORESは「クーポン」と「まとめて割」を別々の画面にしているが、
 *    入力項目の7割が同じなので1つにまとめ、**種類で出し分ける**。
 *    出店者に2つの画面を覚えさせない。
 */
import { useActionState, useState } from "react";
import { saveDiscount, suggestCouponCode, type DiscountState } from "./actions";
import { btn, input } from "@/lib/ui";

type Item = { id: string; title: string };

export function DiscountForm({ items, onDone }: { items: Item[]; onDone?: () => void }) {
  const [state, action, pending] = useActionState<DiscountState, FormData>(saveDiscount, {});
  const [kind, setKind] = useState<"coupon" | "volume">("volume");
  const [valueType, setValueType] = useState<"percent" | "amount" | "free_shipping">("percent");
  const [code, setCode] = useState("");
  const [allItems, setAllItems] = useState(true);

  return (
    <form action={action} className="rounded-lg border border-[var(--line)] bg-white p-5">
      <input type="hidden" name="kind" value={kind} />

      {/* 種類 */}
      <fieldset>
        <legend className="text-[13px] font-bold text-[var(--ink)]">種類</legend>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {([
            ["volume", "まとめて割", "決まった点数以上で自動で安くなります。コードは要りません。卸のロット割に向いています。"],
            ["coupon", "クーポン", "お客様がコードを入れると安くなります。展示会で配る、商談のきっかけに。"],
          ] as const).map(([v, label, help]) => (
            <label
              key={v}
              className={`cursor-pointer rounded-lg border p-3 ${
                kind === v ? "border-[var(--ink)] bg-[var(--bg-soft)]" : "border-[var(--line)]"
              }`}
            >
              <span className="flex items-center gap-2">
                <input
                  type="radio"
                  name="_kind"
                  checked={kind === v}
                  onChange={() => setKind(v)}
                  className="accent-[var(--ink)]"
                />
                <span className="text-[14px] font-bold text-[var(--ink)]">{label}</span>
              </span>
              <span className="mt-1 block text-[12px] leading-5 text-[var(--muted)]">{help}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className="mt-5 block">
        <span className="text-[13px] font-bold text-[var(--ink)]">名前</span>
        <span className="ml-2 text-[12px] text-[var(--muted)]">お客様にも見えます</span>
        <input
          name="name"
          required
          maxLength={40}
          placeholder={kind === "volume" ? "例：10点以上まとめ買い割" : "例：展示会クーポン"}
          className={`${input()} mt-1`}
        />
      </label>

      {kind === "volume" ? (
        <label className="mt-4 block">
          <span className="text-[13px] font-bold text-[var(--ink)]">何点以上で効くか</span>
          <span className="ml-2 text-[12px] text-[var(--muted)]">2点以上</span>
          <input
            name="minQuantity"
            inputMode="numeric"
            required
            defaultValue="10"
            className={`${input()} mt-1 max-w-[160px]`}
          />
        </label>
      ) : (
        <div className="mt-4">
          <span className="text-[13px] font-bold text-[var(--ink)]">クーポンコード</span>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <input
              name="code"
              required
              maxLength={24}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="SALE2026"
              className={`${input()} max-w-[220px] font-mono tracking-widest`}
            />
            <button
              type="button"
              onClick={async () => setCode(await suggestCouponCode())}
              className={btn("ghost", "sm")}
            >
              自動で作る
            </button>
          </div>
          <p className="mt-1 text-[12px] text-[var(--muted)]">
            大文字の英数字のみ。紙に印刷して手で打つ場面があるため、
            見間違えやすい O・0・I・1・L は自動生成では使いません。
          </p>
        </div>
      )}

      {/* 内容 */}
      <fieldset className="mt-5">
        <legend className="text-[13px] font-bold text-[var(--ink)]">内容</legend>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          {([
            ["percent", "割引率（％）"],
            ["amount", "値引き（円）"],
            ["free_shipping", "送料無料"],
          ] as const).map(([v, label]) => (
            <label key={v} className="flex items-center gap-1.5 text-[13px] text-[var(--ink)]">
              <input
                type="radio"
                name="valueType"
                value={v}
                checked={valueType === v}
                onChange={() => setValueType(v)}
                className="accent-[var(--ink)]"
              />
              {label}
            </label>
          ))}
        </div>
        {valueType !== "free_shipping" ? (
          <div className="mt-2 flex items-center gap-2">
            <input
              name="value"
              inputMode="numeric"
              required
              defaultValue={valueType === "percent" ? "10" : "500"}
              className={`${input()} max-w-[140px]`}
            />
            <span className="text-[13px] text-[var(--muted)]">
              {valueType === "percent" ? "％ OFF" : "円引き"}
            </span>
          </div>
        ) : null}
      </fieldset>

      {/* 対象 */}
      <fieldset className="mt-5">
        <legend className="text-[13px] font-bold text-[var(--ink)]">対象の商品</legend>
        <label className="mt-2 flex items-center gap-2 text-[13px] text-[var(--ink)]">
          <input
            type="checkbox"
            checked={allItems}
            onChange={(e) => setAllItems(e.target.checked)}
            className="accent-[var(--ink)]"
          />
          すべての商品
        </label>
        {!allItems ? (
          items.length === 0 ? (
            <p className="mt-2 text-[12px] text-[var(--muted)]">
              ネットで売る商品がまだありません。先に台帳で「ネットで売る」を立ててください。
            </p>
          ) : (
            <div className="mt-2 max-h-[200px] space-y-1 overflow-y-auto rounded border border-[var(--line-soft)] p-2">
              {items.map((i) => (
                <label key={i.id} className="flex items-center gap-2 text-[13px] text-[var(--ink)]">
                  <input type="checkbox" name="offeringIds" value={i.id} className="accent-[var(--ink)]" />
                  {i.title}
                </label>
              ))}
            </div>
          )
        ) : null}
      </fieldset>

      {kind === "coupon" ? (
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="text-[13px] font-bold text-[var(--ink)]">最低購入額</span>
            <span className="ml-2 text-[12px] text-[var(--muted)]">任意</span>
            <input name="minSubtotal" inputMode="numeric" placeholder="10000" className={`${input()} mt-1`} />
          </label>
          <label className="block">
            <span className="text-[13px] font-bold text-[var(--ink)]">発行数の上限</span>
            <span className="ml-2 text-[12px] text-[var(--muted)]">任意・空なら無制限</span>
            <input name="maxRedemptions" inputMode="numeric" placeholder="100" className={`${input()} mt-1`} />
          </label>
          <label className="flex items-center gap-2 text-[13px] text-[var(--ink)] sm:col-span-2">
            <input type="checkbox" name="oncePerMember" className="accent-[var(--ink)]" />
            お一人さま1回まで
          </label>
        </div>
      ) : null}

      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="text-[13px] font-bold text-[var(--ink)]">開始日</span>
          <span className="ml-2 text-[12px] text-[var(--muted)]">任意</span>
          <input type="date" name="startsAt" className={`${input()} mt-1`} />
        </label>
        <label className="block">
          <span className="text-[13px] font-bold text-[var(--ink)]">終了日</span>
          <span className="ml-2 text-[12px] text-[var(--muted)]">任意・その日いっぱい有効</span>
          <input type="date" name="endsAt" className={`${input()} mt-1`} />
        </label>
      </div>

      {state.error ? (
        <p className="mt-4 text-[13px] text-[var(--danger,#b00)]">{state.error}</p>
      ) : null}
      {state.ok ? <p className="mt-4 text-[13px] text-[var(--ink)]">{state.ok}</p> : null}

      <div className="mt-5 flex flex-wrap gap-3">
        <button type="submit" disabled={pending} className={btn("primary")}>
          {pending ? "保存しています…" : "保存する"}
        </button>
        {onDone ? (
          <button type="button" onClick={onDone} className={btn("ghost")}>
            やめる
          </button>
        ) : null}
      </div>
    </form>
  );
}
