// 卸バイヤーの承認（事務局）。2026-11-29。
//
// ⚠️ 状態で絞り込まない。全件出してバッジで区別する
//    （2026-08-11「DRAFT会員が事務局から永久に見えなくなった」事故の教訓）。
import { redirect } from "next/navigation";
import { getSessionUser, isAdminRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { aCard, aCardBody, aEyebrow, aH1, aNote } from "../_components/adminUi";
import { AdminNav } from "../_components/AdminNav";
import { BuyerRow } from "./_BuyerRow";

export const metadata = { title: "卸バイヤーの承認" };

/** 卸の買い手になりうる業種。⚠️ 生産者は売り手なので既定の候補に出さない。 */
const BUYER_CATEGORIES = ["流通・小売", "飲食・ホテル", "食品メーカー"];

export default async function AdminBuyersPage() {
  const su = await getSessionUser();
  if (!su) redirect("/login");
  if (!isAdminRole(su.app.role)) redirect("/dashboard");

  const members = await prisma.member.findMany({
    where: {
      OR: [
        { wholesaleApprovedAt: { not: null } },
        { categoryL1: { in: BUYER_CATEGORIES } },
      ],
    },
    select: {
      id: true, name: true, categoryL1: true, categoryL2: true,
      prefecture: true, invoiceRegNo: true,
      wholesaleApprovedAt: true,
      _count: { select: { shopOrders: true } },
    },
    orderBy: [{ wholesaleApprovedAt: "desc" }, { name: "asc" }],
    take: 300,
  });

  const approved = members.filter((m) => m.wholesaleApprovedAt);

  return (
    <div className="mx-auto max-w-[1100px] px-5 py-6">
      <p className={aEyebrow}>ADMIN</p>
      <h1 className={`${aH1} mt-1`}>卸バイヤーの承認</h1>
      <AdminNav current="buyers" />

      <div className={`${aCard} mt-5`}>
        <div className={aCardBody}>
          <p className={aNote}>
            承認した会員だけが<strong className="text-[var(--ink)]">卸価格を見られます</strong>。
            卸値が消費者に見えると、その生産者の直売所や自社ECの価格が崩れます。
            実在と業態を確かめてから承認してください。
          </p>
          <p className={`${aNote} mt-2`}>
            いま承認済み：<strong className="text-[var(--ink)]">{approved.length}名</strong>
            ／ 候補を含めて {members.length}名を表示
          </p>
        </div>
      </div>

      {members.length === 0 ? (
        <div className={`${aCard} mt-5`}>
          <div className={aCardBody}>
            <p className={aNote}>
              卸バイヤーの候補になる会員（流通・小売／飲食・ホテル／食品メーカー）がまだいません。
            </p>
          </div>
        </div>
      ) : (
        <ul className="mt-5 space-y-2">
          {members.map((m) => (
            <BuyerRow
              key={m.id}
              member={{
                id: m.id,
                name: m.name,
                category: [m.categoryL1, m.categoryL2].filter(Boolean).join(" / "),
                prefecture: m.prefecture ?? "",
                hasInvoiceNo: Boolean(m.invoiceRegNo),
                approved: Boolean(m.wholesaleApprovedAt),
                orderCount: m._count.shopOrders,
              }}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
