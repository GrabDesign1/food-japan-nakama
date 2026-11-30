"use client";

// 台帳の出品を「ネットで売る」状態にするフォーム。2026-11-29。
// ⚠️ 食品カテゴリは、食品表示法の項目が埋まるまで販売を開始できない（サーバー側でも検証）。

import { useActionState, useState } from "react";
import { submitWithoutReset } from "@/lib/form-submit";
import { MARCHE_CATEGORIES } from "@/lib/marche-taxonomy";
import { saveEcItem, type ItemState } from "./actions";
import { ALLERGENS_MANDATORY, ALLERGENS_RECOMMENDED } from "@/lib/ec-core";
import { btn, input, h2FormCls } from "@/lib/ui";

export type EcItemInitial = {
  offeringId: string; title: string; isFood: boolean;
  ecEnabled: boolean; ecPrice: string; ecWholesalePrice: string; ecStock: string; ecMinQuantity: string;
  ecMarcheCategory: string;
  ecSku: string; ecWeightGram: string; ecShippingMethodId: string; ecLeadTimeDays: string;
  foodName: string; foodIngredients: string; foodAllergens: string[];
  foodNetContent: string; foodBestBefore: string; foodStorage: string;
  foodMaker: string; foodNutrition: string;
};

export type ShippingMethodOption = { id: string; name: string; kindLabel: string };

export function EcItemForm({
  initial, methods,
}: { initial: EcItemInitial; methods: ShippingMethodOption[] }) {
  const [state, action, pending] = useActionState<ItemState, FormData>(saveEcItem, {});
  const [enabled, setEnabled] = useState(initial.ecEnabled);

  return (
    <form onSubmit={submitWithoutReset(action)} className="space-y-8">
      <input type="hidden" name="offeringId" value={initial.offeringId} />

      <label className="flex items-start gap-3 rounded-[12px] border border-[var(--line)] bg-white p-4">
        <input
          type="checkbox" name="ecEnabled" checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
          className="mt-1 h-4 w-4"
        />
        <span>
          <span className="block text-[14px] font-bold text-[var(--ink)]">このままネットで売る</span>
          <span className="mt-0.5 block text-[12px] leading-5 text-[var(--muted)]">
            オンにすると、この台帳の出品がカートに入るようになります。
            出店料はかかりません。売れたときだけ手数料をいただきます。
          </span>
        </span>
      </label>

      <section className="space-y-4">
        <h2 className={h2FormCls}>売り方</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <F label="販売価格（税込・円）" required={enabled} hint="仲間マルシェで消費者に出す価格。台帳の「応相談」とは別の、決済に使う確定価格です。">
            <input name="ecPrice" inputMode="numeric" defaultValue={initial.ecPrice} className={input()} />
          </F>
          <F
            label="卸価格（税込・円）"
            hint="空欄なら卸に出しません。承認されたバイヤーにしか見えないので、直売所や自社ECの価格は崩れません。"
          >
            <input
              name="ecWholesalePrice"
              inputMode="numeric"
              defaultValue={initial.ecWholesalePrice}
              className={input()}
            />
          </F>
          <F label="在庫数" hint="空欄にすると在庫を管理しません（受注生産など）。">
            <input name="ecStock" inputMode="numeric" defaultValue={initial.ecStock} className={input()} />
          </F>
          <F label="最小注文数（卸のロット）" hint="卸で買うときだけ効きます。例：20（20個から）。マルシェは1個から買えます。">
            <input name="ecMinQuantity" inputMode="numeric" defaultValue={initial.ecMinQuantity} className={input()} />
          </F>
          <F
            label="マルシェの売り場"
            hint="仲間マルシェのどの棚に並べるか。未選択だと「その他」になり、見つけてもらいにくくなります。"
          >
            <select
              name="ecMarcheCategory"
              defaultValue={initial.ecMarcheCategory}
              className={input()}
            >
              <option value="">選んでください</option>
              {MARCHE_CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.icon} {c.label}（{c.hint}）
                </option>
              ))}
            </select>
          </F>
          <F label="商品コード（SKU）">
            <input name="ecSku" defaultValue={initial.ecSku} className={input()} />
          </F>
          <F
            label="配送方法"
            required={enabled}
            hint={
              methods.length === 0
                ? "配送方法がまだありません。先に「送料」の画面で作ってください。"
                : "送料はこの配送方法ごとに決まります。「送料」の画面で増やせます。"
            }
          >
            <select name="ecShippingMethodId" defaultValue={initial.ecShippingMethodId} className={input()}>
              <option value="">選んでください</option>
              {methods.map((m) => (
                <option key={m.id} value={m.id}>{m.name}（{m.kindLabel}）</option>
              ))}
            </select>
          </F>
          <F label="発送までの日数" hint="例：3（ご注文から3日以内に発送）">
            <input name="ecLeadTimeDays" inputMode="numeric" defaultValue={initial.ecLeadTimeDays} className={input()} />
          </F>
          <F label="重さ（g）" hint="将来、重さで送料を出すときに使います。">
            <input name="ecWeightGram" inputMode="numeric" defaultValue={initial.ecWeightGram} className={input()} />
          </F>
        </div>
      </section>

      {initial.isFood ? (
        <section className="space-y-4">
          <h2 className={h2FormCls}>食品表示</h2>
          <p className="rounded-[10px] bg-[#fff9ec] px-4 py-3 text-[12px] leading-5 text-[#8a6100]">
            食品をネットで売るときは、袋やラベルに書いてある内容を、ページにも載せる必要があります。
            <strong>下の6項目が埋まるまで、販売は開始できません。</strong>
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <F label="名称" required={enabled}><input name="foodName" defaultValue={initial.foodName} className={input()} /></F>
            <F label="内容量" required={enabled}><input name="foodNetContent" defaultValue={initial.foodNetContent} className={input()} /></F>
            <F label="期限表示" required={enabled} hint="例：製造日から30日（賞味期限）">
              <input name="foodBestBefore" defaultValue={initial.foodBestBefore} className={input()} />
            </F>
            <F label="保存方法" required={enabled} hint="例：直射日光を避け常温で保存">
              <input name="foodStorage" defaultValue={initial.foodStorage} className={input()} />
            </F>
          </div>
          <F label="原材料名・添加物" required={enabled} hint="重量の多い順に書きます。">
            <textarea name="foodIngredients" rows={3} defaultValue={initial.foodIngredients} className={input()} />
          </F>
          <F label="製造者・加工者と所在地" required={enabled}>
            <input name="foodMaker" defaultValue={initial.foodMaker} className={input()} />
          </F>

          <fieldset>
            <legend className="mb-1 text-[13px] font-bold text-[var(--ink)]">アレルゲン</legend>
            <p className="mb-2 text-[12px] text-[var(--muted)]">含まれるものにチェックを入れてください。</p>
            <p className="mb-1 text-[12px] font-bold text-[#b3261e]">表示義務（8品目）</p>
            <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1">
              {ALLERGENS_MANDATORY.map((a) => <Chk key={a} name="foodAllergens" value={a} checked={initial.foodAllergens.includes(a)} />)}
            </div>
            <p className="mb-1 text-[12px] font-bold text-[var(--muted)]">表示推奨（20品目）</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {ALLERGENS_RECOMMENDED.map((a) => <Chk key={a} name="foodAllergens" value={a} checked={initial.foodAllergens.includes(a)} />)}
            </div>
          </fieldset>

          <F label="栄養成分表示" hint="熱量・たんぱく質・脂質・炭水化物・食塩相当量">
            <textarea name="foodNutrition" rows={2} defaultValue={initial.foodNutrition} className={input()} />
          </F>
        </section>
      ) : null}

      {state.error ? <p className="rounded-[10px] bg-[#fdecec] px-4 py-3 text-[13px] leading-5 text-[#b3261e]">{state.error}</p> : null}
      {state.ok ? <p className="rounded-[10px] bg-[#edf7ee] px-4 py-3 text-[13px] leading-5 text-[var(--green-d)]">{state.ok}</p> : null}

      <button type="submit" disabled={pending} className={btn("primary")}>
        {pending ? "保存しています…" : "保存する"}
      </button>
    </form>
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

function Chk({ name, value, checked }: { name: string; value: string; checked: boolean }) {
  return (
    <label className="flex items-center gap-1.5 text-[13px] text-[var(--ink-2)]">
      <input type="checkbox" name={name} value={value} defaultChecked={checked} className="h-3.5 w-3.5" />
      {value}
    </label>
  );
}
