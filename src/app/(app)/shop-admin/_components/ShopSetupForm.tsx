"use client";

// 出店申請フォーム。2026-11-29。
// STORESの登録フォーム（dashboard.stores.app の business_information）を参考に、2段階にした。
//
// 真似したところ：
//   ・上に「①基本情報 → ②事業情報」の進み具合を出す
//   ・項目ごとに **見出し＋なぜ聞くかの一文**
//   ・「あとから変更できます」で心理的なハードルを下げる
//   ・プレースホルダに実例を入れる
//   ・最後にまとめて1つの確認チェック
//
// ⚠️ 特商法の4項目（販売業者名・運営統括責任者・所在地・電話）は**法律で省略できない**。
//    必須にして、空のまま審査へ出させない（サーバー側でも弾いている）。

import { useActionState, useState } from "react";
import { submitWithoutReset } from "@/lib/form-submit";
import { saveShop, type ActionState } from "../actions";
import { SELL_CATEGORIES, BUSINESS_STATUSES, ANNUAL_REVENUES } from "@/lib/shop-onboarding";
import { DEFAULT_DELIVERY_SLOTS } from "@/lib/ec-core";
import { CorporateLookup } from "./CorporateLookup";
import { btn, input } from "@/lib/ui";

type Props = {
  initial: {
    name: string; slug: string; description: string;
    sellCategories: string[]; businessStatus: string; annualRevenue: string;
    legalName: string; legalManager: string; legalPostalCode: string;
    legalAddress: string; legalPhone: string; legalEmail: string;
    legalReturnPolicy: string; liquorLicenseNo: string;
    corporateNumber: string;
    deliveryDateEnabled: boolean; deliveryTimeSlots: string[];
    acceptKonbini: boolean; acceptBankTransfer: boolean;
  };
  suggest: { name: string; contactName: string; postalCode: string; address: string };
};

export function ShopSetupForm({ initial, suggest }: Props) {
  const [state, action, pending] = useActionState<ActionState, FormData>(saveShop, {});
  const [step, setStep] = useState<1 | 2>(1);
  // ⚠️ 配列が undefined でも落とさない。ここで落ちると出店画面が丸ごと真っ白になる。
  const [cats, setCats] = useState<string[]>(initial.sellCategories ?? []);
  const [agreed, setAgreed] = useState(false);
  // ⚠️ 法人番号から流し込むので、特商法の3欄は制御する
  const [legalName, setLegalName] = useState(initial.legalName || suggest.name);
  const [legalPostalCode, setLegalPostalCode] = useState(initial.legalPostalCode || suggest.postalCode);
  const [legalAddress, setLegalAddress] = useState(initial.legalAddress || suggest.address);

  const toggleCat = (k: string) =>
    setCats((c) => (c.includes(k) ? c.filter((x) => x !== k) : [...c, k]));

  return (
    <div>
      <Progress step={step} />

      <form onSubmit={submitWithoutReset(action)} className="mt-8">
        {/* 選択したカテゴリは、どちらのステップでも必ず送る */}
        {cats.map((c) => <input key={c} type="hidden" name="sellCategories" value={c} />)}

        {/* ───────── ステップ1：基本情報 ───────── */}
        <div className={step === 1 ? "space-y-8" : "hidden"}>
          <header>
            <h2 className="font-serif text-[22px] leading-[30px] text-[var(--ink)]">準備をはじめましょう</h2>
            <p className="mt-2 text-[13px] leading-6 text-[var(--muted)]">
              まずは、お店のことを教えてください。
              <strong className="text-[var(--ink)]">出店にお金はかかりません。</strong>
              月額も初期費用もなく、売れたときだけ手数料をいただきます。
            </p>
          </header>

          <section>
            <H>何を売りますか</H>
            <Why>複数選べます。あとから変更できます。</Why>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {SELL_CATEGORIES.map((c) => {
                const on = cats.includes(c.key);
                return (
                  <button
                    key={c.key} type="button" onClick={() => toggleCat(c.key)}
                    // ⚠️ 中身が span だけだと読み上げで「ボタン」としか聞こえない。名前を付ける。
                    aria-pressed={on}
                    aria-label={`${c.key}（${c.note}）`}
                    className={`rounded-[12px] border p-4 text-left transition ${
                      on ? "border-[var(--ink)] bg-[var(--line-soft)]" : "border-[var(--line)] bg-white hover:border-[var(--ink-2)]"
                    }`}
                  >
                    <span className="text-[20px]">{c.icon}</span>
                    <span className="mt-1 block text-[13px] font-bold text-[var(--ink)]">{c.key}</span>
                    <span className="mt-0.5 block text-[11px] leading-4 text-[var(--muted)]">{c.note}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="space-y-5">
            <Field label="お店の名前" required why="ブランド名・屋号でもかまいません。あとから変更できます。">
              <input name="name" required defaultValue={initial.name || suggest.name}
                placeholder="飛騨牛ファーム" className={input()} />
            </Field>

            <Field label="お店のURL" required why="お客様に配る住所になります。あとから変えると、配った住所が切れます。">
              <div className="flex items-center gap-1">
                <span className="shrink-0 text-[13px] text-[var(--muted)]">/shop/</span>
                <input name="slug" required defaultValue={initial.slug}
                  placeholder="hida-beef-farm" className={input()} />
              </div>
            </Field>

            <Field label="お店の紹介" why="お客様が最初に読むところです。あとから書き足せます。">
              <textarea name="description" rows={4} defaultValue={initial.description}
                placeholder="岐阜県飛騨市で三代、黒毛和牛を育てています。" className={input()} />
            </Field>
          </section>

          <section className="space-y-5">
            <div>
              <H>いま、販売していますか</H>
              <Why>はじめての方には、事務局から準備のご案内をします。</Why>
              <div className="mt-3 space-y-2">
                {BUSINESS_STATUSES.map((b) => (
                  <label key={b.key} className="flex cursor-pointer items-start gap-3 rounded-[10px] border border-[var(--line)] bg-white p-3.5 hover:border-[var(--ink-2)]">
                    <input type="radio" name="businessStatus" value={b.key}
                      defaultChecked={initial.businessStatus === b.key} className="mt-0.5 h-4 w-4" />
                    <span>
                      <span className="block text-[13px] font-bold text-[var(--ink)]">{b.label}</span>
                      <span className="mt-0.5 block text-[12px] text-[var(--muted)]">{b.note}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <Field
              label="年間の売上"
              why="店頭・ネットを問わない、おおよその規模で結構です。1回のご注文の上限を決めるときの参考にします。"
            >
              <select name="annualRevenue" defaultValue={initial.annualRevenue} className={input()}>
                <option value="">選んでください</option>
                {ANNUAL_REVENUES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
              </select>
            </Field>
          </section>

          <div className="flex items-center gap-3">
            <button type="button" onClick={() => setStep(2)} className={btn("primary")}>
              次へ進む
            </button>
            <button type="submit" disabled={pending} className="text-[13px] text-[var(--muted)] underline hover:text-[var(--ink-2)]">
              {pending ? "保存しています…" : "いったん保存して終わる"}
            </button>
          </div>
        </div>

        {/* ───────── ステップ2：事業情報 ───────── */}
        <div className={step === 2 ? "space-y-8" : "hidden"}>
          <header>
            <h2 className="font-serif text-[22px] leading-[30px] text-[var(--ink)]">法律で必要なことを教えてください</h2>
            <p className="mt-2 rounded-[10px] bg-[#fff9ec] px-4 py-3 text-[13px] leading-6 text-[#8a6100]">
              ネットで物を売るときは、特定商取引法で表示が義務づけられています。
              <strong>売り主はあなたであって、NAKAMAではありません。</strong>
              氏名・住所・電話番号は省略できません。
            </p>
          </header>

          <CorporateLookup
            initialNumber={initial.corporateNumber}
            defaultName={initial.legalName || suggest.name}
            onPick={(c) => {
              setLegalName(c.name);
              if (c.postalCode) setLegalPostalCode(c.postalCode);
              if (c.addressLine) setLegalAddress(c.addressLine);
            }}
          />

          <section className="space-y-5">
            <Field label="販売業者（法人名・屋号）" required why="登記されている名称、または屋号を書いてください。">
              <input name="legalName" required value={legalName} onChange={(e) => setLegalName(e.target.value)} className={input()} />
            </Field>
            <Field label="運営統括責任者" required why="お店の責任者のお名前です。">
              <input name="legalManager" required defaultValue={initial.legalManager || suggest.contactName}
                placeholder="梅原 卓也" className={input()} />
            </Field>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-[180px_1fr]">
              <Field label="郵便番号">
                <input name="legalPostalCode" value={legalPostalCode} onChange={(e) => setLegalPostalCode(e.target.value)}
                  placeholder="509-4221" className={input()} />
              </Field>
              <Field label="所在地" required>
                <input name="legalAddress" required value={legalAddress} onChange={(e) => setLegalAddress(e.target.value)}
                  placeholder="岐阜県飛騨市古川町〇〇1-2-3" className={input()} />
              </Field>
            </div>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <Field label="電話番号" required why="ハイフンはあってもなくても構いません。">
                <input name="legalPhone" required defaultValue={initial.legalPhone}
                  placeholder="0577-00-0000" className={input()} />
              </Field>
              <Field label="連絡先メールアドレス" why="お客様からのお問い合わせ先になります。">
                <input name="legalEmail" type="email" defaultValue={initial.legalEmail} className={input()} />
              </Field>
            </div>
            <Field label="返品・交換について" why="食品は「お客様都合の返品不可」が一般的です。不良品のときの扱いまで書いてください。">
              <textarea name="legalReturnPolicy" rows={3} defaultValue={initial.legalReturnPolicy}
                placeholder="生鮮食品のため、お客様都合による返品はお受けできません。品質に不備があった場合は、到着後2日以内にご連絡ください。"
                className={input()} />
            </Field>
          </section>

          <section className="space-y-4">
            <H>お届け日時のご指定</H>
            <Why>
              生鮮品では、お客様が受け取れない日に届くのがいちばんの事故です。
              受け取れる日を選んでもらえるようにしておくことを強くおすすめします。
            </Why>
            <label className="flex cursor-pointer items-start gap-3 rounded-[10px] border border-[var(--line)] bg-white p-3.5">
              <input type="checkbox" name="deliveryDateEnabled" defaultChecked={initial.deliveryDateEnabled} className="mt-0.5 h-4 w-4" />
              <span className="text-[13px] leading-6 text-[var(--ink-2)]">
                お客様に<strong className="text-[var(--ink)]">お届け希望日</strong>を選んでもらう
              </span>
            </label>
            <div>
              <p className="mb-2 text-[12px] text-[var(--muted)]">選べる時間帯（チェックしたものだけ出ます）</p>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                {DEFAULT_DELIVERY_SLOTS.map((slot) => (
                  <label key={slot} className="flex items-center gap-1.5 text-[13px] text-[var(--ink-2)]">
                    <input type="checkbox" name="deliveryTimeSlots" value={slot}
                      defaultChecked={(initial.deliveryTimeSlots ?? []).includes(slot)} className="h-3.5 w-3.5" />
                    {slot}
                  </label>
                ))}
              </div>
            </div>
          </section>

          <section className="space-y-4">
            <H>カード以外のお支払い</H>
            <Why>
              入金までに日数がかかります。<strong>入金が確認できるまで在庫を押さえたまま待つ</strong>ことになるので、
              必要なときだけ入れてください。バイヤー相手なら銀行振込があると喜ばれます。
            </Why>
            <label className="flex cursor-pointer items-start gap-3 rounded-[10px] border border-[var(--line)] bg-white p-3.5">
              <input type="checkbox" name="acceptKonbini" defaultChecked={initial.acceptKonbini} className="mt-0.5 h-4 w-4" />
              <span className="text-[13px] leading-6 text-[var(--ink-2)]">コンビニ払いを受ける</span>
            </label>
            <label className="flex cursor-pointer items-start gap-3 rounded-[10px] border border-[var(--line)] bg-white p-3.5">
              <input type="checkbox" name="acceptBankTransfer" defaultChecked={initial.acceptBankTransfer} className="mt-0.5 h-4 w-4" />
              <span className="text-[13px] leading-6 text-[var(--ink-2)]">銀行振込を受ける</span>
            </label>
          </section>

          <section>
            <H>お酒を売る場合だけ</H>
            <Why>お酒をネットで売るには、通信販売酒類小売業免許が要ります。扱わないなら空欄で結構です。</Why>
            <input name="liquorLicenseNo" defaultValue={initial.liquorLicenseNo}
              placeholder="高山法第〇〇号" className={`${input()} mt-3`} />
          </section>

          <label className="flex cursor-pointer items-start gap-3 rounded-[12px] border border-[var(--line)] bg-white p-4">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 h-4 w-4" />
            <span className="text-[13px] leading-6 text-[var(--ink-2)]">
              上の内容に誤りがないこと、<strong className="text-[var(--ink)]">商品の売り主が自分であること</strong>、
              売れたときに手数料がかかることを確認しました。
            </span>
          </label>

          {state.error ? <p className="rounded-[10px] bg-[#fdecec] px-4 py-3 text-[13px] leading-5 text-[#b3261e]">{state.error}</p> : null}
          {state.ok ? <p className="rounded-[10px] bg-[#edf7ee] px-4 py-3 text-[13px] leading-5 text-[var(--green-d)]">{state.ok}</p> : null}

          <div className="flex items-center gap-3">
            <button type="button" onClick={() => setStep(1)} className={btn("ghost")}>戻る</button>
            <button type="submit" disabled={pending || !agreed} className={btn("primary")}>
              {pending ? "保存しています…" : "確認して保存する"}
            </button>
          </div>
        </div>
      </form>

      {step === 1 && state.error ? (
        <p className="mt-4 rounded-[10px] bg-[#fdecec] px-4 py-3 text-[13px] leading-5 text-[#b3261e]">{state.error}</p>
      ) : null}
      {step === 1 && state.ok ? (
        <p className="mt-4 rounded-[10px] bg-[#edf7ee] px-4 py-3 text-[13px] leading-5 text-[var(--green-d)]">{state.ok}</p>
      ) : null}
    </div>
  );
}

function Progress({ step }: { step: 1 | 2 }) {
  const items = [
    { n: 1, label: "基本情報" },
    { n: 2, label: "事業情報" },
  ];
  return (
    <ol className="flex items-center justify-center gap-4">
      {items.map((it, i) => (
        <li key={it.n} className="flex items-center gap-4">
          <div className="flex flex-col items-center gap-1">
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-full text-[13px] font-bold ${
                step >= it.n ? "bg-[var(--ink)] text-white" : "bg-[var(--line-soft)] text-[var(--muted)]"
              }`}
            >
              {it.n}
            </span>
            <span className={`text-[11px] ${step >= it.n ? "text-[var(--ink)]" : "text-[var(--muted)]"}`}>
              {it.label}
            </span>
          </div>
          {i < items.length - 1 ? <span className="h-px w-12 bg-[var(--line)]" aria-hidden /> : null}
        </li>
      ))}
    </ol>
  );
}

function H({ children }: { children: React.ReactNode }) {
  return <h3 className="text-[15px] font-bold text-[var(--ink)]">{children}</h3>;
}
function Why({ children }: { children: React.ReactNode }) {
  return <p className="mt-0.5 text-[12px] leading-5 text-[var(--muted)]">{children}</p>;
}
function Field({
  label, required, why, children,
}: { label: string; required?: boolean; why?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-[15px] font-bold text-[var(--ink)]">
        {label}
        {required ? <span className="ml-2 text-[11px] text-[#b3261e]">必須</span> : null}
      </span>
      {why ? <span className="mb-2 mt-0.5 block text-[12px] leading-5 text-[var(--muted)]">{why}</span> : <span className="mb-2 block" />}
      {children}
    </label>
  );
}
