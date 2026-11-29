"use client";

// 出店申請フォーム。2026-11-29。
// ⚠️ 特商法の4項目（販売業者名・運営統括責任者・所在地・電話）は**法律で省略できない**。
//    必須にして、空のまま審査へ出させない。

import { useActionState } from "react";
import { saveShop, type ActionState } from "../actions";
import { btn, input, h2FormCls } from "@/lib/ui";

type Props = {
  initial: {
    name: string; slug: string; description: string;
    legalName: string; legalManager: string; legalPostalCode: string;
    legalAddress: string; legalPhone: string; legalEmail: string;
    legalReturnPolicy: string; liquorLicenseNo: string;
  };
  /** 会員プロフィールからの既定値（空欄のときだけ使う） */
  suggest: { name: string; contactName: string; postalCode: string; address: string };
};

export function ShopSetupForm({ initial, suggest }: Props) {
  const [state, action, pending] = useActionState<ActionState, FormData>(saveShop, {});

  return (
    <form action={action} className="space-y-8">
      <section className="space-y-4">
        <h2 className={h2FormCls}>お店のこと</h2>

        <Field label="お店の名前" required hint="会社名と違う屋号でもかまいません。">
          <input name="name" required defaultValue={initial.name || suggest.name} className={input()} />
        </Field>

        <Field label="お店のURL" required hint="英小文字・数字・ハイフン。あとから変えると、配った住所が切れます。">
          <div className="flex items-center gap-1">
            <span className="shrink-0 text-[13px] text-[var(--muted)]">/shop/</span>
            <input name="slug" required defaultValue={initial.slug} placeholder="hida-beef-farm" className={input()} />
          </div>
        </Field>

        <Field label="お店の紹介">
          <textarea name="description" rows={4} defaultValue={initial.description} className={input()} />
        </Field>
      </section>

      <section className="space-y-4">
        <h2 className={h2FormCls}>特定商取引法に基づく表記</h2>
        <p className="text-[12px] leading-5 text-[var(--muted)]">
          ネットで物を売るときは、法律で表示が義務づけられています。
          <strong className="text-[var(--ink)]">売り主はあなたであって、NAKAMAではありません。</strong>
          氏名・住所・電話番号は省略できません。
        </p>

        <Field label="販売業者（法人名・屋号）" required>
          <input name="legalName" required defaultValue={initial.legalName || suggest.name} className={input()} />
        </Field>
        <Field label="運営統括責任者" required>
          <input name="legalManager" required defaultValue={initial.legalManager || suggest.contactName} className={input()} />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[160px_1fr]">
          <Field label="郵便番号">
            <input name="legalPostalCode" defaultValue={initial.legalPostalCode || suggest.postalCode} className={input()} />
          </Field>
          <Field label="所在地" required>
            <input name="legalAddress" required defaultValue={initial.legalAddress || suggest.address} className={input()} />
          </Field>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="電話番号" required>
            <input name="legalPhone" required defaultValue={initial.legalPhone} className={input()} />
          </Field>
          <Field label="連絡先メールアドレス">
            <input name="legalEmail" type="email" defaultValue={initial.legalEmail} className={input()} />
          </Field>
        </div>
        <Field label="返品・交換について" hint="食品は「お客様都合の返品不可」が一般的です。不良品の扱いまで書いてください。">
          <textarea name="legalReturnPolicy" rows={3} defaultValue={initial.legalReturnPolicy} className={input()} />
        </Field>
      </section>

      <section className="space-y-4">
        <h2 className={h2FormCls}>お酒を売る場合だけ</h2>
        <Field
          label="通信販売酒類小売業免許の番号"
          hint="お酒をネットで売るには、この免許が要ります。お酒を扱わないなら空欄のままで結構です。"
        >
          <input name="liquorLicenseNo" defaultValue={initial.liquorLicenseNo} className={input()} />
        </Field>
      </section>

      {state.error ? (
        <p className="rounded-[10px] bg-[#fdecec] px-4 py-3 text-[13px] leading-5 text-[#b3261e]">{state.error}</p>
      ) : null}
      {state.ok ? (
        <p className="rounded-[10px] bg-[#edf7ee] px-4 py-3 text-[13px] leading-5 text-[var(--green-d)]">{state.ok}</p>
      ) : null}

      <button type="submit" disabled={pending} className={btn("primary")}>
        {pending ? "保存しています…" : "保存する"}
      </button>
    </form>
  );
}

function Field({
  label, required, hint, children,
}: { label: string; required?: boolean; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[13px] font-bold text-[var(--ink)]">
        {label}
        {required ? <span className="ml-1 text-[#b3261e]">必須</span> : null}
      </span>
      {children}
      {hint ? <span className="mt-1 block text-[12px] leading-[17px] text-[var(--muted)]">{hint}</span> : null}
    </label>
  );
}
