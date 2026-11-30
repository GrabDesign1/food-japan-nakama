"use client";

// お会計。2026-11-29。
// ⚠️ 金額はサーバーで確定する。ここに出す数字は「都道府県を選んだ時点の見積」。
//    最終的な請求額はサーバーが計算し直す。

import { useActionState, useState, useTransition } from "react";
import { submitWithoutReset } from "@/lib/form-submit";
import { useRouter, usePathname } from "next/navigation";
import { startCheckout, type CartState } from "../../actions";
import { btn, input } from "@/lib/ui";

type Line = { offeringId: string; title: string; quantity: number; lineTotal: number };
type Quote = {
  subtotal: number; shippingFee: number; buyerFeeRate: number;
  buyerFeeAmount: number; chargeAmount: number;
  /** 値引き（まとめて割・クーポン）。subtotal は**値引き後**の額。 */
  discountAmount: number; discountNames: string[]; freeShipping: boolean;
} | null;

const yen = (n: number) => `${n.toLocaleString()}円`;

export function CheckoutForm({
  shopId, shopName, lines, prefectures, initialQuote, initialPrefecture, quoteError, defaults, delivery,
  coupon, couponError, mode,
}: {
  shopId: string; shopName: string; lines: Line[];
  prefectures: readonly string[];
  initialQuote: Quote; initialPrefecture: string; quoteError: string | null;
  /** retail（マルシェ＝小売）/ wholesale（卸） */
  mode: "retail" | "wholesale";
  /** いま適用を試しているクーポンコード */
  coupon: string;
  /** 入れたのに効かなかった理由。効いていれば null */
  couponError: string | null;
  defaults: { name: string; postalCode: string; address: string; phone: string };
  /** お届け希望日。出店者が無効にしていれば null */
  delivery: { minDate: string; maxDate: string; slots: string[] } | null;
}) {
  const [state, action, pending] = useActionState<CartState, FormData>(
    async (prev, fd) => {
      const r = await startCheckout(prev, fd);
      if (r.redirectTo) window.location.href = r.redirectTo;
      return r;
    },
    {}
  );
  const [pref, setPref] = useState(initialPrefecture);
  const [couponInput, setCouponInput] = useState(coupon);
  const router = useRouter();
  const pathname = usePathname();
  const [recalcing, startRecalc] = useTransition();

  // ⚠️ 送料は都道府県で変わる。選び直したらサーバーで計算し直す
  //    （画面側で金額を組み立てない。請求額はサーバーが正）。
  function reload(nextPref: string, nextCoupon: string) {
    const qs = new URLSearchParams();
    if (nextPref) qs.set("pref", nextPref);
    if (nextCoupon) qs.set("coupon", nextCoupon);
    if (mode !== "retail") qs.set("mode", mode);
    startRecalc(() => router.replace(`${pathname}?${qs.toString()}`, { scroll: false }));
  }

  function onPrefChange(v: string) {
    setPref(v);
    reload(v, coupon);
  }

  return (
    <form onSubmit={submitWithoutReset(action)} className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_320px]">
      <input type="hidden" name="shopId" value={shopId} />
      <input type="hidden" name="mode" value={mode} />
      {/* ⚠️ 画面に出した値引きと、実際に請求する額を必ず一致させるため、
          適用できたコードだけをサーバーへ渡す。 */}
      <input type="hidden" name="couponCode" value={couponError ? "" : coupon} />

      <div className="space-y-5">
        <h2 className="text-[16px] font-bold text-[var(--ink)]">お届け先</h2>
        <F label="お名前" required>
          <input name="shipName" required defaultValue={defaults.name} className={input()} />
        </F>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[160px_1fr]">
          <F label="郵便番号" required>
            <input name="shipPostalCode" required defaultValue={defaults.postalCode} className={input()} />
          </F>
          <F label="都道府県" required hint="送料はここで決まります。">
            <select
              name="shipPrefecture" required value={pref}
              onChange={(e) => onPrefChange(e.target.value)}
              className={input()}
            >
              <option value="">選んでください</option>
              {prefectures.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </F>
        </div>
        <F label="住所（市区町村・番地・建物）" required>
          <input name="shipAddress" required defaultValue={defaults.address} className={input()} />
        </F>
        <F label="電話番号" required hint="運送会社からのご連絡に使います。">
          <input name="shipPhone" required defaultValue={defaults.phone} className={input()} />
        </F>
        <F label="ご要望">
          <textarea name="shipNote" rows={3} className={input()} />
        </F>

        {/* ── お届け希望日（2026-11-29）──
            ⚠️ 生鮮は受け取れない日に届くのがいちばんの事故。選べる範囲はサーバーが決める。 */}
        {delivery ? (
          <>
            <h2 className="pt-2 text-[16px] font-bold text-[var(--ink)]">お届け希望</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <F label="お届け希望日" hint={`${delivery.minDate} 以降をお選びいただけます。`}>
                <input
                  type="date" name="desiredDeliveryDate"
                  min={delivery.minDate} max={delivery.maxDate}
                  className={input()}
                />
              </F>
              {delivery.slots.length > 0 ? (
                <F label="時間帯">
                  <select name="desiredDeliverySlot" className={input()}>
                    <option value="">指定なし</option>
                    {delivery.slots.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </F>
              ) : null}
            </div>
          </>
        ) : null}

        {/* ── 領収書（2026-11-29）。B2Bバイヤーは必ず要求する ── */}
        <h2 className="pt-2 text-[16px] font-bold text-[var(--ink)]">領収書</h2>
        <F label="宛名" hint="空欄なら、お届け先のお名前で発行します。ご購入後すぐに印刷できます。">
          <input name="receiptName" defaultValue={defaults.name} className={input()} />
        </F>
      </div>

      <aside className="h-fit rounded-[12px] border border-[var(--line)] bg-white p-5 lg:sticky lg:top-6">
        <p className="text-[13px] font-bold text-[var(--ink)]">
          {shopName}
          {mode === "wholesale" ? (
            <span className="ml-2 rounded-full bg-[var(--md-sys-color-tertiary-container,#fae0a6)] px-2 py-0.5 text-[11px] text-[var(--md-sys-color-on-tertiary-container,#261a00)]">
              卸
            </span>
          ) : null}
        </p>
        <ul className="mt-3 space-y-1.5 text-[13px] text-[var(--ink-2)]">
          {lines.map((l) => (
            <li key={l.offeringId} className="flex gap-2">
              <span className="min-w-0 flex-1 truncate">{l.title}</span>
              <span className="shrink-0 text-[var(--muted)]">×{l.quantity}</span>
              <span className="shrink-0">{yen(l.lineTotal)}</span>
            </li>
          ))}
        </ul>

        {/* ── クーポン（2026-11-29）── */}
        <div className="mt-4 border-t border-[var(--line-soft)] pt-4">
          <label className="text-[12px] font-bold text-[var(--ink)]">クーポンコード</label>
          <div className="mt-1 flex gap-2">
            <input
              value={couponInput}
              onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
              placeholder="お持ちの方のみ"
              className={`${input("sm")} min-w-0 flex-1 font-mono tracking-widest`}
            />
            <button
              type="button"
              disabled={recalcing}
              onClick={() => reload(pref, couponInput.replace(/[^A-Za-z0-9]/g, "").toUpperCase())}
              className={btn("ghost", "sm")}
            >
              使う
            </button>
          </div>
          {couponError ? (
            <p className="mt-1.5 text-[12px] leading-5 text-[#b3261e]">{couponError}</p>
          ) : coupon ? (
            <p className="mt-1.5 text-[12px] text-[var(--ink-2)]">クーポンが適用されました。</p>
          ) : null}
        </div>

        <div className="mt-4 space-y-1.5 border-t border-[var(--line-soft)] pt-4 text-[13px]">
          <Row
            label="商品代金"
            value={initialQuote ? yen(initialQuote.subtotal + initialQuote.discountAmount) : "—"}
          />
          {initialQuote && initialQuote.discountAmount > 0 ? (
            <Row
              label={initialQuote.discountNames.join("・") || "値引き"}
              value={`−${yen(initialQuote.discountAmount)}`}
            />
          ) : null}
          <Row
            label="送料"
            value={
              recalcing
                ? "計算しています…"
                : !initialQuote
                  ? "都道府県を選ぶと出ます"
                  : initialQuote.freeShipping
                    ? "無料"
                    : yen(initialQuote.shippingFee)
            }
          />
          {initialQuote && initialQuote.buyerFeeAmount > 0 ? (
            <Row label={`購入手数料（${initialQuote.buyerFeeRate / 100}%）`} value={yen(initialQuote.buyerFeeAmount)} />
          ) : null}
        </div>
        <div className="mt-3 flex items-baseline justify-between border-t border-[var(--line-soft)] pt-3">
          <span className="text-[13px] font-bold text-[var(--ink)]">お支払い額</span>
          <span className="text-[20px] font-bold text-[var(--ink)]">
            {initialQuote ? yen(initialQuote.chargeAmount) : "—"}
          </span>
        </div>

        {quoteError ? <p className="mt-3 text-[12px] leading-5 text-[#b3261e]">{quoteError}</p> : null}
        {state.error ? <p className="mt-3 text-[12px] leading-5 text-[#b3261e]">{state.error}</p> : null}

        <button
          type="submit" disabled={pending || recalcing || !initialQuote}
          className={`${btn("primary")} mt-4 w-full justify-center`}
        >
          {pending ? "決済画面へ移動しています…" : "お支払いへ進む"}
        </button>
        <p className="mt-3 text-[11px] leading-5 text-[var(--muted)]">
          お支払いは Stripe の画面で行います。カード情報をNAKAMAが保持することはありません。
        </p>
      </aside>
    </form>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-[var(--muted)]">{label}</span>
      <span className="text-[var(--ink-2)]">{value}</span>
    </div>
  );
}

function F({ label, required, hint, children }: { label: string; required?: boolean; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[13px] font-bold text-[var(--ink)]">
        {label}{required ? <span className="ml-1 text-[#b3261e]">必須</span> : null}
      </span>
      {children}
      {hint ? <span className="mt-1 block text-[12px] leading-[17px] text-[var(--muted)]">{hint}</span> : null}
    </label>
  );
}
