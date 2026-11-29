/**
 * 【値引きのDB層】2026-11-29。計算そのものは `discount-core.ts`（純粋関数・テスト22件）。
 * ここは「DBから読む」「使用回数を数える」だけに徹する。
 */
import { prisma } from "@/lib/db";
import type { DiscountRule } from "@/lib/discount-core";

export type DiscountRow = {
  id: string;
  kind: string;
  name: string;
  code: string | null;
  isActive: boolean;
  valueType: string;
  value: number;
  minQuantity: number | null;
  minSubtotal: number | null;
  maxRedemptions: number | null;
  oncePerMember: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
  offeringIds: string[];
};

function toRule(d: DiscountRow, redeemedCount: number): DiscountRule {
  return {
    id: d.id,
    kind: d.kind === "volume" ? "volume" : "coupon",
    name: d.name,
    code: d.code,
    isActive: d.isActive,
    valueType:
      d.valueType === "amount" ? "amount" : d.valueType === "free_shipping" ? "free_shipping" : "percent",
    value: d.value,
    minQuantity: d.minQuantity,
    minSubtotal: d.minSubtotal,
    maxRedemptions: d.maxRedemptions,
    oncePerMember: d.oncePerMember,
    redeemedCount,
    startsAt: d.startsAt,
    endsAt: d.endsAt,
    offeringIds: d.offeringIds,
  };
}

/**
 * 見積もりに使うルールを読む。
 * ⚠️ **使用回数はカウンタ列ではなく、記録テーブルを数えて出す。**
 *    カウンタはキャンセル・返金のたびにずれ、「100枚限定が120枚」になる。
 * ⚠️ まとめ割は全部読むが、クーポンは**コードが一致する1枚だけ**読む。
 *    全部読むと、他店・他人のコードが見積もりのレスポンスに乗ってしまう。
 */
export async function loadRulesForQuote(
  shopId: string,
  couponCode: string | null
): Promise<DiscountRule[]> {
  const where = couponCode
    ? { shopId, isActive: true, OR: [{ kind: "volume" }, { kind: "coupon", code: couponCode }] }
    : { shopId, isActive: true, kind: "volume" };

  const rows = await prisma.shopDiscount.findMany({ where });
  if (rows.length === 0) return [];

  const counts = await prisma.shopDiscountRedemption.groupBy({
    by: ["discountId"],
    where: { discountId: { in: rows.map((r) => r.id) } },
    _count: { _all: true },
  });
  const byId = new Map(counts.map((c) => [c.discountId, c._count._all]));
  return rows.map((r) => toRule(r, byId.get(r.id) ?? 0));
}

/** その会員がそのクーポンを使った回数（「お一人さま1回まで」の判定用）。 */
export async function countMemberUse(discountId: string, memberId: string): Promise<number> {
  return prisma.shopDiscountRedemption.count({ where: { discountId, memberId } });
}

/** 出店者の管理画面用。使用回数つきで一覧する。 */
export async function listShopDiscounts(shopId: string) {
  const rows = await prisma.shopDiscount.findMany({
    where: { shopId },
    orderBy: [{ kind: "asc" }, { createdAt: "desc" }],
  });
  const counts = await prisma.shopDiscountRedemption.groupBy({
    by: ["discountId"],
    where: { discountId: { in: rows.map((r) => r.id) } },
    _count: { _all: true },
    _sum: { amountOff: true },
  });
  const byId = new Map(counts.map((c) => [c.discountId, c]));
  return rows.map((r) => ({
    ...r,
    usedCount: byId.get(r.id)?._count._all ?? 0,
    usedAmount: byId.get(r.id)?._sum.amountOff ?? 0,
  }));
}

/**
 * ショップページに出す「まとめて割」の案内文。
 * ⚠️ 値引きは**買う前に見えていないと意味がない**。カートで初めて出るのでは、
 *    まとめ買いを促せない。
 */
export function describeVolumeRule(r: {
  valueType: string;
  value: number;
  minQuantity: number | null;
}): string {
  const n = r.minQuantity ?? 1;
  if (r.valueType === "free_shipping") return `${n}点以上のご購入で送料無料`;
  if (r.valueType === "amount") return `${n}点以上のご購入で${r.value.toLocaleString()}円引き`;
  return `${n}点以上のご購入で${r.value}%OFF`;
}
