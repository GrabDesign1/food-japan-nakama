// Stripe Connect（Express）。2026-11-29。
//
// ⚠️⚠️ **NAKAMAは一円も預からない。**
//    destination charge で、買い手のカードから Stripe が直接
//      ・出店者へ（商品代金 − 売り手手数料 ＋ 送料）
//      ・NAKAMAへ（application_fee ＝ 買い手手数料 ＋ 売り手手数料）
//    と分けて送る。NAKAMAの口座を資金が通過しないので、資金移動業の論点を避けられる。
//    既存の宿題 ledger/.../actions.ts:5「エスクロー未実装＝資金決済法の整理が必要」への回答。
//
// ⚠️ Stripeの決済手数料（約3.6%）はプラットフォーム負担が既定。
//    20%のうち実入りは約16.4%。GMVが伸びたら個別料率を交渉すること。

import { stripeEc as stripe } from "@/lib/stripe-ec";
import { prisma } from "@/lib/db";
import { NEW_SHOP_PAYOUT_DELAY_DAYS } from "@/lib/shop-risk";

export class StripeNotConfiguredError extends Error {
  constructor() {
    super("Stripeが設定されていません。事務局にご連絡ください。");
  }
}

/** 出店者のConnectアカウントを作る（まだ本人確認は済んでいない）。 */
export async function createConnectAccount(params: {
  shopId: string;
  email: string;
  shopName: string;
}): Promise<string> {
  if (!stripe) throw new StripeNotConfiguredError();

  const account = await stripe.accounts.create({
    type: "express",
    country: "JP",
    email: params.email,
    business_profile: {
      name: params.shopName,
      // ⚠️ 5499 = Miscellaneous Food Stores。食品の小売。
      mcc: "5499",
    },
    capabilities: {
      card_payments: { requested: true },
      transfers: { requested: true },
    },
    settings: {
      payouts: {
        // ⚠️ 新しい出店者は入金を14日据え置く（商品が届いてから払う）。
        //    destination charge ではチャージバックがNAKAMAの残高から引かれるため、
        //    信用が貯まるまで「出す速さ」を絞って損失の上限を作る。
        //    実績がつくと syncShopRisk() が4日へ戻す。定数＝src/lib/shop-risk.ts
        schedule: {
          interval: "weekly",
          weekly_anchor: "monday",
          delay_days: NEW_SHOP_PAYOUT_DELAY_DAYS,
        },
      },
    },
    metadata: { nakama_shop_id: params.shopId },
  });

  await prisma.shop.update({
    where: { id: params.shopId },
    data: { stripeAccountId: account.id },
  });
  return account.id;
}

/** 本人確認のためにStripeへ送るURL。**有効期限が短いので毎回作り直す。** */
export async function createOnboardingLink(params: {
  stripeAccountId: string;
  returnUrl: string;
  refreshUrl: string;
}): Promise<string> {
  if (!stripe) throw new StripeNotConfiguredError();
  const link = await stripe.accountLinks.create({
    account: params.stripeAccountId,
    type: "account_onboarding",
    return_url: params.returnUrl,
    refresh_url: params.refreshUrl,
  });
  return link.url;
}

/** 出店者がStripeの管理画面（入金履歴など）を見るためのURL。 */
export async function createLoginLink(stripeAccountId: string): Promise<string> {
  if (!stripe) throw new StripeNotConfiguredError();
  const link = await stripe.accounts.createLoginLink(stripeAccountId);
  return link.url;
}

/**
 * Stripe側の状態をDBに取り込む。
 * ⚠️ `charges_enabled` が true になるまで、この店では決済できない。
 *    本人確認が終わったかどうかは**Stripeが正**。DBの値を信じて決済を通さないこと。
 */
export async function syncConnectStatus(shopId: string): Promise<{
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  requirementsDue: string[];
}> {
  if (!stripe) throw new StripeNotConfiguredError();
  const shop = await prisma.shop.findUnique({ where: { id: shopId } });
  if (!shop?.stripeAccountId) return { chargesEnabled: false, payoutsEnabled: false, requirementsDue: [] };

  const acct = await stripe.accounts.retrieve(shop.stripeAccountId);
  const chargesEnabled = acct.charges_enabled === true;
  const payoutsEnabled = acct.payouts_enabled === true;

  await prisma.shop.update({
    where: { id: shopId },
    data: {
      stripeChargesEnabled: chargesEnabled,
      stripePayoutsEnabled: payoutsEnabled,
      stripeOnboardedAt: chargesEnabled && !shop.stripeOnboardedAt ? new Date() : shop.stripeOnboardedAt,
    },
  });

  return {
    chargesEnabled,
    payoutsEnabled,
    requirementsDue: acct.requirements?.currently_due ?? [],
  };
}
