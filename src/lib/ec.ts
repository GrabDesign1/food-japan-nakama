// EC のDB層（純粋ロジックは ec-core.ts）。
//
// 第一原則：**動いた時にだけ手数料を頂戴する**。出店無料・月額無料・初期費用なし。
//
// ⚠️ 料率はこのファイルにも書かない。必ず `fee_plans` から読む。
//    DBが空のときの初期値だけ ec-core.ts の SEED_FEE_PLANS にある。

import { prisma } from "@/lib/db";
import {
  SEED_FEE_PLANS,
  FEE_PLAN_WHOLESALE,
  type PurchaseMode,
  calcOrderAmounts,
  type FeeRates,
  type OrderAmounts,
} from "@/lib/ec-core";

/** 料率マスターを投入（既存コードは更新しない＝勝手な上書きを避ける）。
 *  billing.ts の seedBillingProducts と同じ方針。 */
export async function seedFeePlans(): Promise<{ created: number; skipped: number }> {
  let created = 0;
  let skipped = 0;
  for (const p of SEED_FEE_PLANS) {
    const exists = await prisma.feePlan.findUnique({ where: { code: p.code } });
    if (exists) {
      skipped++;
      continue;
    }
    await prisma.feePlan.create({
      data: {
        code: p.code,
        name: p.name,
        description: p.description,
        buyerFeeRate: p.buyerFeeRate,
        sellerFeeRate: p.sellerFeeRate,
        isDefault: p.isDefault,
      },
    });
    created++;
  }
  return { created, skipped };
}

/**
 * この出店者に適用する料率を決める。
 *
 * ⚠️ 順序＝①店に紐づくプラン ②既定プラン(isDefault) ③コード定数。
 *    ③まで落ちるのは「DBのシードがまだ」の初回だけ。ここで例外を投げると
 *    出店者が1円も売れなくなるので、落ちても止めない。
 */
export async function resolveFeeRates(
  shopId: string,
  /** 2026-11-29：小売（マルシェ）か卸か。料率はこれで変わる。 */
  mode: PurchaseMode = "retail"
): Promise<FeeRates & { planCode: string }> {
  // ⚠️⚠️ **卸の注文は、店のプラン設定より「卸プラン」が優先する。**
  //    買い手手数料0%・売り手10%は卸という取引の性質に対する料率であって、
  //    店ごとの交渉結果ではない。ここで店のプランを優先すると、
  //    バイヤーの発注書に購入手数料が乗って経理が通らなくなる。
  if (mode === "wholesale") {
    const w = await prisma.feePlan.findFirst({
      where: { code: FEE_PLAN_WHOLESALE.code, isActive: true },
    });
    if (w) {
      return { buyerFeeRate: w.buyerFeeRate, sellerFeeRate: w.sellerFeeRate, planCode: w.code };
    }
    return {
      buyerFeeRate: FEE_PLAN_WHOLESALE.buyerFeeRate,
      sellerFeeRate: FEE_PLAN_WHOLESALE.sellerFeeRate,
      planCode: FEE_PLAN_WHOLESALE.code,
    };
  }

  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    select: { feePlan: true },
  });
  if (shop?.feePlan && shop.feePlan.isActive) {
    return {
      buyerFeeRate: shop.feePlan.buyerFeeRate,
      sellerFeeRate: shop.feePlan.sellerFeeRate,
      planCode: shop.feePlan.code,
    };
  }

  const fallback = await prisma.feePlan.findFirst({
    where: { isDefault: true, isActive: true },
  });
  if (fallback) {
    return {
      buyerFeeRate: fallback.buyerFeeRate,
      sellerFeeRate: fallback.sellerFeeRate,
      planCode: fallback.code,
    };
  }

  const seed = SEED_FEE_PLANS.find((p) => p.isDefault) ?? SEED_FEE_PLANS[0];
  return {
    buyerFeeRate: seed.buyerFeeRate,
    sellerFeeRate: seed.sellerFeeRate,
    planCode: seed.code,
  };
}

/** 注文金額を、その店の料率で確定する。 */
export async function quoteOrder(
  shopId: string,
  subtotal: number,
  shippingFee: number
): Promise<OrderAmounts & { planCode: string }> {
  const rates = await resolveFeeRates(shopId);
  return { ...calcOrderAmounts(subtotal, shippingFee, rates), planCode: rates.planCode };
}
