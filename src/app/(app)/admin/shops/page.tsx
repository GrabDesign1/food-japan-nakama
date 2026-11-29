// 出店審査（事務局）。2026-11-29。
//
// ⚠️ 状態で絞り込まない。全件出してバッジで区別する
//    （2026-08-11「DRAFT会員が事務局から永久に見えなくなった」事故の教訓）。
// ⚠️ 審査で必ず見る3点：①特商法の表記 ②酒類免許 ③Stripeの本人確認。
import { redirect } from "next/navigation";
import { getSessionUser, isAdminRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { listShopsForReview } from "@/lib/shop";
import { getShopRisk } from "@/lib/shop";
import { checkInvoiceAgainstCorporate } from "@/lib/corporate-number";
import { aEyebrow, aH1, aNote } from "../_components/adminUi";
import { AdminNav } from "../_components/AdminNav";
import { ReviewCard } from "./_ReviewCard";

export const metadata = { title: "出店審査" };

export default async function AdminShopsPage() {
  const su = await getSessionUser();
  if (!su) redirect("/login");
  if (!isAdminRole(su.app.role)) redirect("/dashboard");

  const [shops, plans] = await Promise.all([
    listShopsForReview(),
    prisma.feePlan.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
  ]);
  const risks = new Map(
    await Promise.all(shops.map(async (s) => [s.id, await getShopRisk(s.id)] as const))
  );
  const fmtDate = (d: Date | null) =>
    d ? new Intl.DateTimeFormat("ja-JP", { dateStyle: "medium", timeZone: "Asia/Tokyo" }).format(d) : null;

  const pending = shops.filter((s) => s.reviewStatus === "pending").length;

  return (
    <div className="px-5 py-6">
      <AdminNav current="shops" />
      <p className={`${aEyebrow} mt-4`}>NAKAMA ストア</p>
      <h1 className={aH1}>出店審査</h1>
      <p className={`${aNote} mt-1`}>
        出店は無料。売れたときだけ手数料をいただきます。
        {pending > 0 ? <strong className="ml-1 text-[var(--ink)]">審査待ちが{pending}件あります。</strong> : null}
      </p>

      {shops.length === 0 ? (
        <p className={`${aNote} mt-8`}>まだ出店の申請はありません。</p>
      ) : (
        <div className="mt-5 space-y-4">
          {shops.map((s) => (
            <ReviewCard
              key={s.id}
              plans={plans.map((p) => ({
                id: p.id, code: p.code, name: p.name,
                buyerFeeRate: p.buyerFeeRate, sellerFeeRate: p.sellerFeeRate,
              }))}
              shop={{
                id: s.id, name: s.name, slug: s.slug, isOpen: s.isOpen,
                reviewStatus: s.reviewStatus, reviewNote: s.reviewNote,
                legalName: s.legalName, legalManager: s.legalManager,
                legalAddress: s.legalAddress, legalPhone: s.legalPhone,
                legalEmail: s.legalEmail, legalReturnPolicy: s.legalReturnPolicy,
                liquorLicenseNo: s.liquorLicenseNo,
                stripeAccountId: s.stripeAccountId,
                stripeChargesEnabled: s.stripeChargesEnabled,
                stripePayoutsEnabled: s.stripePayoutsEnabled,
                feePlanId: s.feePlanId,
                corporateNumber: s.corporateNumber,
                // ⚠️ インボイス登録番号は T＋13桁の法人番号。登記と食い違えば警告を出す。
                invoiceCheck: checkInvoiceAgainstCorporate(s.member.invoiceRegNo, s.corporateNumber),
                sellCategories: s.sellCategories,
                businessStatus: s.businessStatus,
                annualRevenue: s.annualRevenue,
                payoutDelayDays: s.payoutDelayDays,
                maxOrderAmount: s.maxOrderAmount,
                trustedAt: fmtDate(s.trustedAt),
                trustedBy: s.trustedBy,
                riskReason: risks.get(s.id)?.reason ?? "",
                memberName: s.member.name,
                memberPrefecture: s.member.prefecture,
                memberContact: s.member.contactName,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
