"use client";

import { useActionState } from "react";
import { submitWithoutReset } from "@/lib/form-submit";
import { reviewShop, assignFeePlan, toggleShopOpen, setShopTrusted, type ReviewState } from "./actions";
import { aBadge, aCard, aCardBody, aCardHead, aH2, aNote } from "../_components/adminUi";
import { annualRevenueLabel, businessStatusLabel } from "@/lib/shop-onboarding";
import { btn, input } from "@/lib/ui";

type Plan = { id: string; code: string; name: string; buyerFeeRate: number; sellerFeeRate: number };
type ShopRow = {
  id: string; name: string; slug: string; isOpen: boolean;
  reviewStatus: string; reviewNote: string | null;
  legalName: string | null; legalManager: string | null; legalAddress: string | null;
  legalPhone: string | null; legalEmail: string | null; legalReturnPolicy: string | null;
  liquorLicenseNo: string | null;
  stripeAccountId: string | null; stripeChargesEnabled: boolean; stripePayoutsEnabled: boolean;
  feePlanId: string | null;
  sellCategories: string[]; businessStatus: string | null; annualRevenue: string | null;
  corporateNumber: string | null;
  invoiceCheck: { status: string; message: string };
  payoutDelayDays: number; maxOrderAmount: number | null;
  trustedAt: string | null; trustedBy: string | null; riskReason: string;
  memberName: string; memberPrefecture: string | null; memberContact: string | null;
};

// ⚠️ 除外せずバッジで区別する（2026-08-11「DRAFT会員が事務局から永久に見えなくなった」事故の教訓）
const STATUS = {
  draft:    { label: "未提出（下書き）", tone: "neutral" },
  pending:  { label: "審査中",         tone: "amber" },
  approved: { label: "承認済み",       tone: "green" },
  rejected: { label: "差し戻し",       tone: "red" },
} as const;

const pct = (bp: number) => `${bp / 100}%`;

export function ReviewCard({ shop, plans }: { shop: ShopRow; plans: Plan[] }) {
  const [rState, rAction, rPending] = useActionState<ReviewState, FormData>(reviewShop, {});
  const [pState, pAction, pPending] = useActionState<ReviewState, FormData>(assignFeePlan, {});
  const [tState, tAction, tPending] = useActionState<ReviewState, FormData>(toggleShopOpen, {});
  const [kState, kAction, kPending] = useActionState<ReviewState, FormData>(setShopTrusted, {});

  const st = STATUS[shop.reviewStatus as keyof typeof STATUS] ?? STATUS.draft;
  const legalMissing = [
    !shop.legalName && "販売業者名",
    !shop.legalManager && "運営統括責任者",
    !shop.legalAddress && "所在地",
    !shop.legalPhone && "電話番号",
  ].filter(Boolean) as string[];

  return (
    <div className={aCard}>
      <div className={aCardHead}>
        <span className={aH2}>{shop.name}</span>
        <span className={aBadge(st.tone)}>{st.label}</span>
        {shop.isOpen ? <span className={aBadge("green")}>公開中</span> : <span className={aBadge("neutral")}>非公開</span>}
        <span className="ml-auto text-[11px] text-[var(--muted)]">/shop/{shop.slug}</span>
      </div>

      <div className={aCardBody}>
        <p className="text-[12px] text-[var(--muted)]">
          {shop.memberName}
          {shop.memberPrefecture ? `（${shop.memberPrefecture}）` : ""}
          {shop.memberContact ? `／担当：${shop.memberContact}` : ""}
        </p>

        {/* ⓪ 何を売るか・規模（審査の材料。2026-11-29） */}
        <p className="mt-2 text-[12px] text-[var(--ink-2)]">
          {shop.sellCategories.length > 0 ? shop.sellCategories.join("・") : "取扱カテゴリ未回答"}
          {" ／ "}
          {businessStatusLabel(shop.businessStatus)}
          {" ／ 年商 "}
          {annualRevenueLabel(shop.annualRevenue)}
        </p>

        {/* ⓪-2 法人番号とインボイスの突合（2026-11-29）
            ⚠️ 不一致は「別法人の番号」か「打ち間違い」。どちらも承認前に潰す。 */}
        <div className="mt-3">
          <p className="text-[12px] font-bold text-[var(--ink)]">⓪ 法人番号・インボイス</p>
          <p className="mt-1 text-[12px] text-[var(--ink-2)]">
            {shop.corporateNumber
              ? <>登記：<strong>{shop.corporateNumber}</strong>（国税庁から取得）</>
              : <span className="text-[var(--muted)]">法人番号が未取得（個人事業主、または自動検索を使わず手入力）</span>}
          </p>
          <p
            className={`mt-1 text-[12px] leading-5 ${
              shop.invoiceCheck.status === "mismatch" || shop.invoiceCheck.status === "invalid"
                ? "font-bold text-[#b3261e]"
                : shop.invoiceCheck.status === "missing"
                  ? "text-[var(--muted)]"
                  : "text-[var(--green-d)]"
            }`}
          >
            {shop.invoiceCheck.message}
          </p>
        </div>

        {/* ① 特商法 */}
        <div className="mt-3">
          <p className="text-[12px] font-bold text-[var(--ink)]">① 特定商取引法に基づく表記</p>
          {legalMissing.length > 0 ? (
            <p className="mt-1 text-[12px] text-[#b3261e]">
              未入力：{legalMissing.join("・")}（法律で省略できません。承認しないこと）
            </p>
          ) : (
            <dl className="mt-1 grid grid-cols-1 gap-x-4 gap-y-0.5 text-[12px] text-[var(--ink-2)] sm:grid-cols-2">
              <div>販売業者：{shop.legalName}</div>
              <div>責任者：{shop.legalManager}</div>
              <div className="sm:col-span-2">所在地：{shop.legalAddress}</div>
              <div>電話：{shop.legalPhone}</div>
              <div>メール：{shop.legalEmail ?? "（未入力）"}</div>
              <div className="sm:col-span-2">返品：{shop.legalReturnPolicy ?? "（未入力）"}</div>
            </dl>
          )}
        </div>

        {/* ② 酒類 */}
        <div className="mt-3">
          <p className="text-[12px] font-bold text-[var(--ink)]">② 酒類</p>
          <p className="mt-1 text-[12px] text-[var(--ink-2)]">
            {shop.liquorLicenseNo
              ? `通信販売酒類小売業免許：${shop.liquorLicenseNo}`
              : "免許の登録なし → お酒を出品させないこと"}
          </p>
        </div>

        {/* ③ Stripe */}
        <div className="mt-3">
          <p className="text-[12px] font-bold text-[var(--ink)]">③ Stripe（本人確認・入金口座）</p>
          <p className="mt-1 text-[12px] text-[var(--ink-2)]">
            {!shop.stripeAccountId ? "未登録" : (
              <>
                決済 {shop.stripeChargesEnabled ? "✅可" : "❌不可"} ／ 入金 {shop.stripePayoutsEnabled ? "✅可" : "❌不可"}
                <span className="ml-2 text-[var(--muted)]">{shop.stripeAccountId}</span>
              </>
            )}
          </p>
        </div>

        {/* ④ リスク（2026-11-29）。destination charge では事故の負担がNAKAMAに来る */}
        <div className="mt-3">
          <p className="text-[12px] font-bold text-[var(--ink)]">④ 制限（チャージバックはNAKAMA負担）</p>
          <p className="mt-1 text-[12px] text-[var(--ink-2)]">
            入金 <strong>{shop.payoutDelayDays}日</strong>据え置き ／ 1件あたり{" "}
            <strong>{shop.maxOrderAmount === null ? "上限なし" : `${shop.maxOrderAmount.toLocaleString()}円まで`}</strong>
            {shop.trustedAt ? (
              <span className="ml-2 text-[var(--green-d)]">
                事務局が確認済み（{shop.trustedAt}{shop.trustedBy ? `／${shop.trustedBy}` : ""}）
              </span>
            ) : null}
          </p>
          <p className="mt-0.5 text-[12px] text-[var(--muted)]">{shop.riskReason}</p>
          <form action={kAction} className="mt-2">
            <input type="hidden" name="shopId" value={shop.id} />
            <input type="hidden" name="trust" value={shop.trustedAt ? "0" : "1"} />
            <button disabled={kPending} className={btn("ghost", "sm")}>
              {kPending ? "反映中…" : shop.trustedAt ? "通常の制限に戻す" : "制限を外す（信用あり）"}
            </button>
          </form>
          {kState.error ? <p className="mt-1 text-[12px] text-[#b3261e]">{kState.error}</p> : null}
          {kState.ok ? <p className="mt-1 text-[12px] text-[var(--green-d)]">{kState.ok}</p> : null}
        </div>

        {shop.reviewNote ? (
          <p className={`${aNote} mt-3`}>前回のメモ：{shop.reviewNote}</p>
        ) : null}

        {/* 審査 */}
        <form action={rAction} className="mt-4 flex flex-wrap items-end gap-2">
          <input type="hidden" name="shopId" value={shop.id} />
          <label className="min-w-[220px] flex-1">
            <span className="mb-1 block text-[11px] text-[var(--muted)]">メモ（差し戻しは必須。出店者に見えます）</span>
            <input name="note" className={input("sm")} />
          </label>
          <button name="decision" value="approved" disabled={rPending || legalMissing.length > 0} className={btn("primary", "sm")}>
            承認する
          </button>
          <button name="decision" value="rejected" disabled={rPending} className={btn("ghost", "sm")}>
            差し戻す
          </button>
        </form>
        {rState.error ? <p className="mt-2 text-[12px] text-[#b3261e]">{rState.error}</p> : null}
        {rState.ok ? <p className="mt-2 text-[12px] text-[var(--green-d)]">{rState.ok}</p> : null}

        {/* 料率 */}
        <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-[#EDF0F2] pt-4">
          <form onSubmit={submitWithoutReset(pAction)} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="shopId" value={shop.id} />
            <label>
              <span className="mb-1 block text-[11px] text-[var(--muted)]">料率プラン</span>
              <select name="feePlanId" defaultValue={shop.feePlanId ?? ""} className={input("sm")}>
                <option value="">既定（standard）</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}（買い手{pct(p.buyerFeeRate)}／売り手{pct(p.sellerFeeRate)}）
                  </option>
                ))}
              </select>
            </label>
            <button disabled={pPending} className={btn("ghost", "sm")}>変更</button>
          </form>

          <form action={tAction}>
            <input type="hidden" name="shopId" value={shop.id} />
            <button disabled={tPending} className={btn("ghost", "sm")}>
              {shop.isOpen ? "公開を止める" : "公開する"}
            </button>
          </form>
        </div>
        {pState.error ? <p className="mt-2 text-[12px] text-[#b3261e]">{pState.error}</p> : null}
        {pState.ok ? <p className="mt-2 text-[12px] text-[var(--green-d)]">{pState.ok}</p> : null}
        {tState.error ? <p className="mt-2 text-[12px] text-[#b3261e]">{tState.error}</p> : null}
        {tState.ok ? <p className="mt-2 text-[12px] text-[var(--green-d)]">{tState.ok}</p> : null}
      </div>
    </div>
  );
}
