"use client";

import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import { saveProfile, type ProfileState } from "../actions";
import { submitWithoutReset } from "@/lib/form-submit";
import { ImageUploader } from "./ImageUploader";
import { AvatarUploader } from "./AvatarUploader";
import { LogoUploader } from "./LogoUploader";
import {
  CATEGORY_L1,
  l2Options,
  PREFECTURES,
  SIZES,
  START_TIMINGS,
} from "@/lib/member-taxonomy";
import { btn, inputBare } from "@/lib/ui";
import { FIXED_KINDS, MEMBER_LINK_FREE_SLOTS } from "@/lib/member-links-shared";

export type LinkValue = { kind: string; label: string; url: string };

export type MemberData = {
  name: string;
  avatarUrl: string | null;
  companyLogoUrl: string | null;
  brandLogoUrl: string | null;
  contactName: string | null;
  contactKana: string | null;
  /** 携帯番号（2026-11-28・必須）。⚠️ 名簿・事業者ページには出さない */
  contactMobile: string | null;
  contactRole: string | null;
  contactBio: string | null;
  /** 発信しているところ（2026-11-25）。決まった種類＋自由欄 */
  links?: LinkValue[];
  contactPhotoUrl: string | null;
  categoryL1: string;
  categoryL2: string | null;
  prefecture: string | null;
  city: string | null;
  postalCode: string | null;
  address: string | null;
  website: string | null;
  founded: string | null;
  size: string | null;
  description: string | null;
  imageUrls: string[];
  featureText: string | null;
  hasLicense: boolean;
  licenseName: string | null;
  invoiceRegNo: string | null;
  bankAccount: string | null;
  productItems: string | null;
  productVolume: string | null;
  equipmentText: string | null;
  salesAreaText: string | null;
  logisticsText: string | null;
  foodlossText: string | null;
  collabStyle: string | null;
  challengeText: string | null;
  startTiming: string | null;
};

/**
 * ⚠️⚠️ **タブの名前は中身と合っていないと探せない**（2026-12-01 ユーザー指示
 *    「自社のPRを明確にできるようにすること／自社の活動PR・会社概要」）。
 *    「基本情報」「事業内容」では、会社の紹介文をどこに書くのか分からなかった。
 *    会社の事実（概要）と、人に読ませる文章（PR）を言葉の上で分ける。
 */
const TABS = ["会社概要", "活動PR", "組みたい相手"] as const;

/**
 * ⚠️⚠️ **折りたたみの中に入れる欄**（活動PRタブ）。
 *    実測（2026-12-01）：アカウントを持つ9社のうち7社が紹介文か強みを書けている。
 *    つまり**書く人は書く**。詰まっているのは「何から書けばいいか分からない」ところ。
 *    だから欄を消すのではなく、**先に読ませたい3つ（紹介文・写真・強み）だけ出す**。
 * ⚠️⚠️ **unmount しない。`hidden` で隠すだけ。** 外すと FormData に乗らず、
 *    保存のたびに中の値が黙って消える（`src/lib/form-submit.ts` と同じ事故）。
 */
const FOLDED_KEYS = ["equipmentText", "salesAreaText", "logisticsText", "foodlossText"];

const labelCls = "flex flex-col gap-1 text-[12px] text-[var(--ink-2)]";
const inputBase =
  inputBare();
const normalSkin = "border border-[var(--line)] bg-white";
// 未入力の重要項目を促すための淡い黄色ハイライト
const guideSkin = "border border-[var(--amber-line)] bg-[var(--amber-bg)]";
const inputCls = `${inputBase} ${normalSkin}`;

// 記入を促したい項目と、それが属するタブ（アドバイス＆ハイライト用）
const GUIDE_FIELDS: { key: keyof MemberData; label: string; tab: number }[] = [
  { key: "name", label: "事業者名", tab: 0 },
  { key: "contactName", label: "担当者名", tab: 0 },
  // ⚠️ 必須（2026-11-28）。ここに入れないと「すべて入力済み」と出てしまい、
  //    上の「携帯番号をご登録ください」の帯と食い違う。
  { key: "contactMobile", label: "携帯番号", tab: 0 },
  { key: "contactRole", label: "担当者の肩書", tab: 0 },
  { key: "contactBio", label: "担当者のひとこと", tab: 0 },
  { key: "categoryL1", label: "会員種別（大分類）", tab: 0 },
  { key: "categoryL2", label: "会員種別（細分類）", tab: 0 },
  { key: "prefecture", label: "都道府県", tab: 0 },
  { key: "city", label: "市区町村", tab: 0 },
  { key: "postalCode", label: "郵便番号", tab: 0 },
  { key: "address", label: "住所", tab: 0 },
  { key: "description", label: "事業紹介", tab: 1 },
  { key: "featureText", label: "強み・特徴", tab: 1 },
  { key: "equipmentText", label: "設備・加工能力", tab: 1 },
  { key: "salesAreaText", label: "販路・売り場", tab: 1 },
  { key: "logisticsText", label: "現在の困りごと", tab: 1 },
  { key: "foodlossText", label: "余っている食材・規格外品", tab: 1 },
  { key: "collabStyle", label: "組みたい相手・共創のイメージ", tab: 2 },
  { key: "challengeText", label: "解決したい課題", tab: 2 },
  { key: "startTiming", label: "共創を始めたい時期", tab: 2 },
];

function isEmpty(v?: string | null) {
  return !((v ?? "").trim());
}

function Field({
  label,
  name,
  defaultValue,
  placeholder,
  required,
  guide,
  inputMode,
  hint,
}: {
  label: string;
  name: string;
  defaultValue?: string | null;
  placeholder?: string;
  required?: boolean;
  guide?: boolean;
  inputMode?: "tel" | "email" | "numeric";
  /** 入力欄の下に出す一行。⚠️ 「公開されません」のような、入力をためらわせない説明に使う */
  hint?: string;
}) {
  // ⚠️ 必須なのに未入力のときも、案内の色で目立たせる（guide 指定が無くても）
  const hl = (guide || required) && isEmpty(defaultValue);
  return (
    <label className={labelCls}>
      <span>
        {label}
        {required ? <span className="text-[var(--red)]"> ＊</span> : null}
        {hl ? <span className="ml-1 text-[11px] text-[var(--amber)]">未入力</span> : null}
      </span>
      <input
        name={name}
        defaultValue={defaultValue ?? ""}
        placeholder={placeholder}
        required={required}
        inputMode={inputMode}
        className={`${inputBase} ${hl ? guideSkin : normalSkin}`}
      />
      {hint ? (
        <span className="mt-1 block text-[11px] leading-[17px] text-[var(--muted)]">{hint}</span>
      ) : null}
    </label>
  );
}

function Area({
  label,
  name,
  defaultValue,
  placeholder,
  guide,
}: {
  label: string;
  name: string;
  defaultValue?: string | null;
  placeholder?: string;
  guide?: boolean;
}) {
  const hl = guide && isEmpty(defaultValue);
  return (
    <label className={labelCls}>
      <span>
        {label}
        {hl ? <span className="ml-1 text-[11px] text-[var(--amber)]">未入力</span> : null}
      </span>
      <textarea
        name={name}
        defaultValue={defaultValue ?? ""}
        placeholder={placeholder}
        rows={3}
        className={`${inputBase} ${hl ? guideSkin : normalSkin}`}
      />
    </label>
  );
}

function SelectField({
  label,
  name,
  options,
  defaultValue,
  guide,
}: {
  label: string;
  name: string;
  options: string[];
  defaultValue?: string | null;
  guide?: boolean;
}) {
  const hl = guide && isEmpty(defaultValue);
  return (
    <label className={labelCls}>
      <span>
        {label}
        {hl ? <span className="ml-1 text-[11px] text-[var(--amber)]">未選択</span> : null}
      </span>
      <select
        name={name}
        defaultValue={defaultValue ?? ""}
        className={`${inputBase} ${hl ? guideSkin : normalSkin}`}
      >
        <option value="">未選択</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );
}

import { AiProfileDraftBox } from "./AiProfileDraftBox";
import { AI_PROFILE_FIELDS, type ProfileDraft } from "@/lib/ai-profile-core";

export function ProfileForm({
  member,
  aiEnabled = false,
}: {
  member: MemberData;
  /** 下書き支援を出すか（OPENAI_API_KEY があるときだけ true） */
  aiEnabled?: boolean;
}) {
  const [tab, setTab] = useState(0);
  // 発信しているところ。決まった種類は kind で引き、「管理しているページ」は other を順に並べる
  const savedLinks = member.links ?? [];
  const linkUrl = (kind: string) => savedLinks.find((x) => x.kind === kind)?.url ?? "";
  const others = savedLinks.filter((x) => x.kind === "other");
  const [l1, setL1] = useState(member.categoryL1 ?? "");
  // 細分類は大分類に依存するため制御コンポーネントにし、大分類変更時に整合を取る
  const [l2, setL2] = useState(member.categoryL2 ?? "");
  const [hasLicense, setHasLicense] = useState(member.hasLicense);
  /**
   * 活動PRタブの「くわしく書く」。
   * ⚠️ すでに何か書いてある人は最初から開く（閉じると「消えた」と思われる）。
   */
  const [detailOpen, setDetailOpen] = useState(
    !!(member.equipmentText || member.salesAreaText || member.logisticsText
      || member.foodlossText || member.licenseName || member.invoiceRegNo || member.bankAccount)
  );
  // 下書きの反映先。各入力欄は非制御（defaultValue）なので、name で引いて値を書き込む
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState<ProfileState, FormData>(
    saveProfile,
    {}
  );

  /**
   * 【保存すると「会員種別・都道府県・事業規模」が未選択に戻る】2026-11-30。
   * 会員からの報告「何度選択しても保存時に未選択になることで完了が出来ません」。
   *
   * ⚠️⚠️ **`action={formAction}` を使わない。** React 19 は送信後にフォームを
   *    自動リセットし、**`<select>` だけが「未選択」に戻る**。
   *    戻ったまま次に保存すると空で上書きされ、**保存済みの値が消える**。
   *    理由と実害は `src/lib/form-submit.ts` に書いてある。必ず読むこと。
   */

  /**
   * 【未入力の欄まで連れて行く】2026-11-28 ユーザー指摘「電話番号登録してくれの注意書きに内部リンクがない」。
   *
   * ⚠️⚠️ **`setTab` だけでは何も起きない。** 携帯番号は tab 0（基本情報）にあり、
   *    初期表示がすでに tab 0 なので、チップを押しても**画面が1ミリも動かなかった**。
   *    「（クリックで移動）」と書いてあるのに動かない＝リンクが無いのと同じ。
   * ⚠️ タブを描き替えてから動かす（切り替え前の欄を掴むと null になる）。
   * ⚠️ スクロールしてから focus する。先に focus すると iPhone がキーボードを出して位置がずれる。
   */
  const goToField = useCallback((key: string, toTab: number) => {
    setTab(toTab);
    // ⚠️⚠️ **`display:none` の中は scrollIntoView が効かない**（offsetParent が null）。
    //    折りたたみの中の欄を指しているなら、先に開く。開かずに動かすと、
    //    「（クリックで移動）」と書いてあるのに画面が1ミリも動かない。
    if (FOLDED_KEYS.includes(key)) setDetailOpen(true);
    requestAnimationFrame(() => {
      const el = formRef.current?.elements.namedItem(key);
      if (!(el instanceof HTMLElement)) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      window.setTimeout(() => {
        if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
          || el instanceof HTMLSelectElement) el.focus({ preventScroll: true });
      }, 400);
    });
  }, []);

  /**
   * 帯の「いま登録する」など、外から `/profile#contactMobile` で来たときに
   * その欄まで連れて行く。⚠️ 初回だけ。以後ユーザーの操作を奪わない。
   */
  useEffect(() => {
    const key = window.location.hash.slice(1);
    if (!key) return;
    const f = GUIDE_FIELDS.find((g) => g.key === key);
    if (f) goToField(String(f.key), f.tab);
  }, [goToField]);

  // 大分類を変えたら、細分類が新しい大分類の選択肢に無ければクリアする
  function onChangeL1(next: string) {
    setL1(next);
    if (!l2Options(next).includes(l2)) setL2("");
  }

  // 未入力の重要項目（アドバイス表示用）。categoryL1/L2は選択状態を反映。
  const missing = GUIDE_FIELDS.filter((f) =>
    f.key === "categoryL1"
      ? isEmpty(l1)
      : f.key === "categoryL2"
        ? isEmpty(l2)
        : isEmpty(member[f.key] as string | null)
  );

  /**
   * 下書きをフォームの各欄へ書き込む。空文字の項目は今の入力を消さない。
   * 入力欄は非制御（defaultValue）なので name で引いて直接書く。
   * ただし会員種別だけは制御コンポーネントなので state を更新する。
   */
  function applyDraft(draft: ProfileDraft) {
    const form = formRef.current;
    const applied: string[] = [];
    const overwritten: string[] = [];
    if (!form) return { applied, overwritten };

    // 会員種別は大分類→細分類の順で、選択肢に無い値は入れない
    if (draft.categoryL1 && CATEGORY_L1.includes(draft.categoryL1)) {
      if (l1) overwritten.push("会員種別（大分類）");
      setL1(draft.categoryL1);
      applied.push("会員種別（大分類）");
      const opts = l2Options(draft.categoryL1);
      if (draft.categoryL2 && opts.includes(draft.categoryL2)) {
        if (l2) overwritten.push("会員種別（細分類）");
        setL2(draft.categoryL2);
        applied.push("会員種別（細分類）");
      } else if (!opts.includes(l2)) {
        setL2("");
      }
    }

    for (const f of AI_PROFILE_FIELDS) {
      if (f.key === "categoryL1" || f.key === "categoryL2") continue; // 上で処理済み
      const value = draft[f.key];
      if (!value) continue;
      const el = form.elements.namedItem(f.key);
      if (el instanceof HTMLSelectElement) {
        // 選択肢に無い値は入れない（AIが作った値でフォームを壊さない）
        if (![...el.options].some((o) => o.value === value)) continue;
        if (el.value) overwritten.push(f.label);
        el.value = value;
        applied.push(f.label);
        continue;
      }
      if (!(el instanceof HTMLInputElement) && !(el instanceof HTMLTextAreaElement)) continue;
      if (el.value.trim()) overwritten.push(f.label);
      el.value = value;
      applied.push(f.label);
    }
    return { applied, overwritten };
  }

  return (
    <form ref={formRef} onSubmit={submitWithoutReset(formAction)} className="flex flex-col gap-5">
      {/* 記入アドバイス */}
      {missing.length > 0 ? (
        <div className="rounded-[10px] border border-[var(--amber-line)] bg-[var(--amber-bg)] p-4">
          <div className="text-[13px] font-semibold text-[var(--amber-ink)]">
            あと {missing.length}項目でプロフィールが完成します
          </div>
          <p className="mt-1 text-[12px] leading-5 text-[var(--amber-ink)]">
            埋めるほど検索で上位に表示され、共創パートナーに見つけてもらいやすくなります。未入力の欄は黄色くハイライトしています（クリックで移動）。
          </p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {missing.map((f) => (
              <button
                type="button"
                key={f.key}
                onClick={() => goToField(String(f.key), f.tab)}
                className="rounded-full border border-[var(--amber-line)] bg-white px-2.5 py-1 text-[11px] font-medium text-[var(--amber-ink)] transition hover:bg-[var(--amber-soft)]"
              >
                {f.label} →
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="rounded-[10px] border border-[var(--green)] bg-[var(--green-soft)] px-4 py-3 text-[13px] font-semibold text-[var(--green-d)]">
          ✓ プロフィールはすべて入力済みです。ありがとうございます！
        </div>
      )}

      {/* 下書き支援（APIキーがある環境のみ／2026-08-14）。
          「活動PR」「組みたい相手」の両方の項目を埋めるので、タブの外側に置く。 */}
      {aiEnabled ? (
        <AiProfileDraftBox
          memberName={member.name ?? ""}
          category={[l1, l2].filter(Boolean).join(" / ")}
          area={[member.prefecture, member.city].filter(Boolean).join("")}
          onApply={applyDraft}
        />
      ) : null}

      {/* タブ */}
      <div className="flex gap-1 border-b border-[var(--line)]">
        {TABS.map((t, i) => (
          <button
            type="button"
            key={t}
            onClick={() => setTab(i)}
            className={`-mb-px border-b-2 px-4 py-2 text-[13px] ${
              tab === i
                ? "border-[var(--green)] text-[var(--green-d)]"
                : "border-transparent text-[var(--muted)] hover:text-[var(--ink-2)]"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {/*
        1. 基本情報
        ⚠️⚠️ **スマホは1列。** 2026-11-28 ユーザー報告「iPhoneでみるとレイアウトがグチャグチャ」。
           ここは `grid-cols-2` が**画面幅に関係なく2列固定**だった。375pxだと1欄あたり約160px。
           「東京都千代田区九段北1-2-1…」が1行に収まらず、住所もURLも読めない短冊になっていた。
        ⚠️ 子の `col-span-2` は使わない。1列のときに**存在しない2列目を作ってしまう**。
           幅いっぱいは `col-span-full`（= grid-column: 1 / -1）で、1列でも2列でも正しく効く。
      */}
      <div className={tab === 0 ? "grid grid-cols-1 gap-4 sm:grid-cols-2" : "hidden"}>
        <div className="col-span-full flex flex-col gap-5 border-b border-[var(--line)] pb-5">
          <AvatarUploader
            url={member.avatarUrl}
            initial={(member.name?.[0] ?? "?").toUpperCase()}
          />
          <div className="grid gap-5 sm:grid-cols-2">
            <LogoUploader kind="company" label="会社ロゴ" url={member.companyLogoUrl} />
            <LogoUploader kind="brand" label="ブランドロゴ" url={member.brandLogoUrl} />
          </div>
        </div>
        <div className="col-span-full">
          <Field
            label="事業者名"
            name="name"
            defaultValue={member.name}
            placeholder="株式会社◯◯"
            required
            guide
          />
        </div>
        <Field
          label="担当者名"
          name="contactName"
          defaultValue={member.contactName}
          placeholder="宮崎 太郎"
          required
          guide
        />
        <Field
          label="担当者名（ひらがな）"
          name="contactKana"
          defaultValue={member.contactKana}
          placeholder="みやざき たろう"
        />
        {/*
          携帯番号（2026-11-28 ユーザー指示「携帯番号は登録するようにして」「登録必須」）。
          ⚠️⚠️ **名簿にも事業者ページにも出さない。** 本人の同意なく掲載しない（2026-11-26）。
             この注意書きを消さないこと。書いていないと、公開されると思って入力をためらわれる。
          ⚠️ 090/080/070 の11桁だけ通す（固定電話はSMSが届かない）。判定は lib/mobile.ts。
        */}
        <Field
          label="携帯番号（必須）"
          name="contactMobile"
          defaultValue={member.contactMobile}
          placeholder="090-1234-5678"
          required
          inputMode="tel"
          hint="公開されません。事務局からの緊急のご連絡と、お知らせの送信にだけ使います。"
        />

        {/* 担当者ご本人の紹介（2026-11-23 ユーザー指示「担当者の紹介ができてないよ」）。
            ⚠️ 会員は会社だが、相手が会うのは人。プロフィールの一番上に出るのはここ。 */}
        <div className="col-span-full mt-1 rounded-[10px] border border-[var(--line)] bg-[var(--green-soft)] p-4">
          <p className="text-[13px] font-bold text-[var(--ink)]">あなた（担当者）の紹介</p>
          <p className="mt-1 text-[12px] leading-6 text-[var(--ink-2)]">
            相手が最初に見るのは、会社ではなく<strong>あなた</strong>です。
            顔と肩書とひとことがあるだけで、名刺を交換してもらえる数が変わります。
          </p>
          <div className="mt-4 grid gap-5 sm:grid-cols-2">
            <LogoUploader kind="face" label="顔写真" url={member.contactPhotoUrl} />
            <Field
              label="肩書"
              name="contactRole"
              defaultValue={member.contactRole}
              placeholder="代表取締役 / 営業部長 など"
              guide
            />
          </div>
          <div className="mt-4">
            <Area
              label="ひとこと（自己紹介）"
              name="contactBio"
              defaultValue={member.contactBio}
              placeholder="宮崎で30年、ピーマンをつくっています。業務用の引き合いを探しています。お気軽にお声がけください。"
              guide
            />
          </div>
        </div>

        {/* 発信しているところ（2026-11-25 ユーザー指示「自分の記事をキュレーションできるようにして」）。
            ⚠️ URL の安全確認はサーバー側（member-links.ts の safeUrl）。ここは入力欄だけ。 */}
        <div className="rounded-lg border border-[var(--green-d)] bg-white p-4">
          <p className="text-[13px] font-bold text-[var(--ink)]">発信しているところ</p>
          <p className="mt-1 text-[12px] leading-6 text-[var(--ink-2)]">
            書いているもの・載せているものがあれば、ここにまとめてください。
            あなたのページから、仲間がそのまま読みにいけます。
            <strong>空欄のものは出ません。</strong>
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {FIXED_KINDS.map((f) => (
              <Field
                key={f.kind}
                label={f.label}
                name={`link_${f.kind}`}
                defaultValue={linkUrl(f.kind)}
                placeholder={f.placeholder}
              />
            ))}
          </div>
          <p className="mt-5 text-[12px] font-bold text-[var(--ink)]">管理しているページ</p>
          <p className="mt-1 text-[11px] leading-5 text-[var(--muted)]">
            オウンドメディア、ECサイト、ブログ、プレスリリースの置き場など。
          </p>
          <div className="mt-3 flex flex-col gap-3">
            {Array.from({ length: MEMBER_LINK_FREE_SLOTS }, (_, i) => (
              <div key={i} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                <Field
                  label={`名前 ${i + 1}`}
                  name={`link_other_label_${i}`}
                  defaultValue={others[i]?.label ?? ""}
                  placeholder="自社のオンラインショップ"
                />
                <Field
                  label={`URL ${i + 1}`}
                  name={`link_other_url_${i}`}
                  defaultValue={others[i]?.url ?? ""}
                  placeholder="https://shop.example.co.jp"
                />
              </div>
            ))}
          </div>
        </div>

        <label className={labelCls}>
          <span>
            会員種別（大分類）<span className="text-[var(--red)]"> ＊</span>
            {isEmpty(l1) ? <span className="ml-1 text-[11px] text-[var(--amber)]">未選択</span> : null}
          </span>
          <select
            name="categoryL1"
            value={l1}
            onChange={(e) => onChangeL1(e.target.value)}
            className={`${inputBase} ${isEmpty(l1) ? guideSkin : normalSkin}`}
          >
            <option value="">未選択</option>
            {CATEGORY_L1.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className={labelCls}>
          <span>
            会員種別（細分類）
            {isEmpty(l2) ? <span className="ml-1 text-[11px] text-[var(--amber)]">未選択</span> : null}
          </span>
          <select
            name="categoryL2"
            value={l2}
            onChange={(e) => setL2(e.target.value)}
            className={`${inputBase} ${isEmpty(l2) ? guideSkin : normalSkin}`}
          >
            <option value="">未選択</option>
            {l2Options(l1).map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </label>

        <SelectField
          label="都道府県"
          name="prefecture"
          options={PREFECTURES}
          defaultValue={member.prefecture}
          guide
        />
        <Field
          label="市区町村"
          name="city"
          defaultValue={member.city}
          placeholder="宮崎市"
          guide
        />

        {/* 本店所在地 */}
        <div className="col-span-full rounded-md border border-[var(--line)] bg-[var(--canvas)] p-4">
          <div className="mb-3 text-[12px] font-medium text-[var(--ink-2)]">
            本店所在地
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field
              label="郵便番号"
              name="postalCode"
              defaultValue={member.postalCode}
              placeholder="880-0000"
              guide
            />
            <div />
            <div className="col-span-full">
              <Field
                label="住所"
                name="address"
                defaultValue={member.address}
                placeholder="宮崎県宮崎市中央通1-2-3◯◯ビル４F"
                guide
              />
            </div>
          </div>
        </div>

        <Field
          label="Webサイト"
          name="website"
          defaultValue={member.website}
          placeholder="https://"
        />
        <Field
          label="設立"
          name="founded"
          defaultValue={member.founded}
          placeholder="2010年"
        />
        <SelectField
          label="事業規模"
          name="size"
          options={SIZES}
          defaultValue={member.size}
        />
      </div>

      {/* 2. 活動PR */}
      <div className={tab === 1 ? "flex flex-col gap-4" : "hidden"}>
        {/* ⚠️ 相手が最初に読むのはここ。先に目的を言ってから欄を出す */}
        <p className="rounded-[6px] bg-[var(--green-soft)] px-4 py-3 text-[12px] leading-6 text-[var(--ink-2)]">
          ここに書いた文章が、<b className="text-[var(--ink)]">あなたの事業者ページの一番上</b>に出ます。
          「売りたい」「探している」を見た相手が、あなたを調べにきたときに読む場所です。
          まずは<b className="text-[var(--ink)]">事業紹介だけ</b>で十分です。
        </p>
        <Area
          label="事業紹介（どんな事業をしているか）"
          name="description"
          defaultValue={member.description}
          placeholder="どんな事業をしているかを簡潔に"
          guide
        />

        <ImageUploader images={member.imageUrls} />

        <Area
          label="強み・特徴"
          name="featureText"
          defaultValue={member.featureText}
          guide
        />

        {/*
          ── ここから下は折りたたみ（2026-12-01）──
          ⚠️⚠️ **`hidden` で隠すだけ。絶対に unmount しない。**
             外すと FormData に乗らず、保存のたびに中身が黙って消える。
        */}
        <button
          type="button"
          onClick={() => setDetailOpen((v) => !v)}
          className="flex w-full flex-col items-start gap-1 rounded-[6px] border border-[var(--line)] bg-[var(--canvas)] px-4 py-3 text-left text-[13px] font-medium text-[var(--ink-2)] transition hover:border-[var(--green)] sm:flex-row sm:items-center sm:justify-between sm:gap-4"
          aria-expanded={detailOpen}
        >
          <span>
            くわしく書く（任意）
            <span className="mt-0.5 block text-[11px] font-normal leading-5 text-[var(--muted)] sm:mt-0 sm:ml-2 sm:inline">
              許認可・請求書の情報・生産品目・設備・販路・困りごと
            </span>
          </span>
          <span className="whitespace-nowrap text-[var(--muted)]">
            {detailOpen ? "閉じる ▲" : "開く ▼"}
          </span>
        </button>

        <div className={detailOpen ? "flex flex-col gap-4" : "hidden"}>
        {/* 許認可 */}
        <div className="flex flex-col gap-2">
          <div className="text-[12px] text-[var(--ink-2)]">許認可</div>
          <div className="flex gap-5 text-[13px] text-[var(--ink)]">
            <label className="flex items-center gap-1.5">
              <input
                type="radio"
                name="hasLicense"
                value="yes"
                checked={hasLicense}
                onChange={() => setHasLicense(true)}
              />
              あり
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="radio"
                name="hasLicense"
                value="no"
                checked={!hasLicense}
                onChange={() => setHasLicense(false)}
              />
              なし
            </label>
          </div>
          {hasLicense ? (
            <input
              name="licenseName"
              defaultValue={member.licenseName ?? ""}
              placeholder="許認可名（例：食品衛生法 営業許可、HACCP認証 など）"
              className={inputCls}
            />
          ) : null}
        </div>

        {/* 請求書の作成に使う項目（任意）。記入率には影響しない */}
        <div className="flex flex-col gap-2 rounded-[10px] border border-[var(--line)] bg-[#FAFBF9] p-4">
          <div className="text-[13px] font-bold text-[var(--ink)]">請求書に使う情報（任意）</div>
          <p className="text-[11px] leading-5 text-[var(--muted)]">
            取引が成立したあとに納品書・請求書を作るときだけ使います。
            相手に見えるのは、あなたが発行した書類の上だけです。
          </p>
          <label className="flex flex-col gap-1 text-[12px] text-[var(--ink-2)]">
            適格請求書発行事業者の登録番号
            <input
              name="invoiceRegNo"
              defaultValue={member.invoiceRegNo ?? ""}
              placeholder="T1234567890123（未登録の場合は空欄のまま）"
              className={inputCls}
            />
          </label>
          <label className="flex flex-col gap-1 text-[12px] text-[var(--ink-2)]">
            振込先
            <input
              name="bankAccount"
              defaultValue={member.bankAccount ?? ""}
              placeholder="例：○○銀行 △△支店 普通 1234567 カ）グラブデザイン"
              className={inputCls}
            />
          </label>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label="生産品目名"
            name="productItems"
            defaultValue={member.productItems}
            placeholder="リーフレタス、ネギ、ブロッコリー 等"
          />
          <Field
            label="生産量"
            name="productVolume"
            defaultValue={member.productVolume}
            placeholder="露地2ha／各品目50ケース/週 程度"
          />
        </div>

        <Area
          label="設備・加工能力"
          name="equipmentText"
          defaultValue={member.equipmentText}
          placeholder="例：真空パック、急速冷凍、HACCP対応ライン"
          guide
        />
        <Area
          label="現在行っている販路・売り場"
          name="salesAreaText"
          defaultValue={member.salesAreaText}
          guide
        />
        <Area
          label="現在の困りごと"
          name="logisticsText"
          defaultValue={member.logisticsText}
          placeholder="例：小ロットの配送先が見つからない、繁忙期の人手が足りない など"
          guide
        />
        <Area
          label="余っている食材や規格外品"
          name="foodlossText"
          defaultValue={member.foodlossText}
          guide
        />
        </div>
      </div>

      {/* 3. 組みたい相手 */}
      <div className={tab === 2 ? "flex flex-col gap-4" : "hidden"}>
        <Area
          label="組みたい相手・共創のイメージ"
          name="collabStyle"
          defaultValue={member.collabStyle}
          placeholder="例：規格外の野菜を加工してくれる食品メーカーを探しています"
          guide
        />
        <Area
          label="解決したい課題"
          name="challengeText"
          defaultValue={member.challengeText}
          guide
        />
        <SelectField
          label="共創を始めたい時期"
          name="startTiming"
          options={START_TIMINGS}
          defaultValue={member.startTiming}
          guide
        />
      </div>

      {/* 保存 */}
      <div className="flex items-center gap-3 border-t border-[var(--line)] pt-4">
        <button
          type="submit"
          disabled={pending}
          className={btn("primary")}
        >
          {pending ? "保存中…" : "保存する"}
        </button>
        {state.ok ? (
          <span className="text-[12px] text-[var(--green-d)]">保存しました。</span>
        ) : null}
        {state.error ? (
          <span className="text-[12px] text-[var(--red)]">{state.error}</span>
        ) : null}
        <span className="ml-auto text-[11px] text-[var(--muted)]">
          ＊は必須。画像は選ぶとすぐ保存されます。
        </span>
      </div>
    </form>
  );
}
