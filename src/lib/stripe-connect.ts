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

import Stripe from "stripe";
import { stripeEc as stripe } from "@/lib/stripe-ec";
import { prisma } from "@/lib/db";
import { NEW_SHOP_PAYOUT_DELAY_DAYS } from "@/lib/shop-risk";
import { splitJapaneseName, toE164JP, toKatakana, toStatementPrefix } from "@/lib/shop-onboarding";

export class StripeNotConfiguredError extends Error {
  constructor() {
    super("Stripeが設定されていません。事務局にご連絡ください。");
  }
}

/** Stripeへ事前に渡せる出店者の情報。分かるものだけ入れる。 */
export type ConnectPrefill = {
  /** 13桁。あれば法人として作り、Stripeの tax_id に入る */
  corporateNumber?: string | null;
  legalName?: string | null;
  /** 運営統括責任者（個人事業主のときの氏名にも使う） */
  legalManager?: string | null;
  /** 担当者名のかな。⚠️ Stripeはカタカナを要求するので、ひらがなは変換して渡すこと */
  legalManagerKana?: string | null;
  legalPhone?: string | null;
  legalEmail?: string | null;
  postalCode?: string | null;
  prefecture?: string | null;
  city?: string | null;
  line1?: string | null;
  url?: string | null;
  productDescription?: string | null;
};

/**
 * ⚠️ **ToS（利用規約への同意）だけは API で代行できない。**
 *   `tos_acceptance` を渡すと Stripe が
 *   「cannot accept the Terms of Service on behalf of accounts where
 *     controller[requirement_collection]=stripe」で弾く（Express/Standard共通）。
 *   → **それ以外は作成時に事前入力できる**ので、出店者の入力を極力減らす。
 *   2026-11-29 のテスト決済で、事前入力すると残りが
 *   「本人確認書類」と「ToS同意」の2つだけになることを確認した。
 */
function buildPrefill(p: ConnectPrefill, shopName: string): Stripe.AccountCreateParams {
  const out: Stripe.AccountCreateParams = {};

  // ⚠️ 電話は E.164 に直せたものだけ渡す。直せない表記を送ると
  //    「is an invalid phone number」でアカウント作成ごと落ちる（2026-11-29 実測）。
  const phone = toE164JP(p.legalPhone);

  out.business_profile = {
    name: shopName,
    // 5499 = Miscellaneous Food Stores
    mcc: "5499",
    ...(p.url ? { url: p.url } : {}),
    ...(p.productDescription ? { product_description: p.productDescription } : {}),
    ...(phone ? { support_phone: phone } : {}),
  };

  const address = {
    ...(p.postalCode ? { postal_code: p.postalCode.replace(/\D/g, "") } : {}),
    ...(p.prefecture ? { state: p.prefecture } : {}),
    ...(p.city ? { city: p.city } : {}),
    ...(p.line1 ? { line1: p.line1 } : {}),
  };
  const hasAddress = Object.keys(address).length > 0;

  // ⚠️⚠️ **法人（business_type: "company"）を宣言してはいけない。**
  //   2026-11-29 に実測したところ、宣言した瞬間に Stripe が
  //   取締役（directors.*）・代表者（representative.*）・カナ住所まで要求しはじめ、
  //   出店者に残る項目が **25件 → 37件に増えた**。こちらが埋められない項目ばかりで逆効果。
  //   法人番号を持っていても business_type は伏せ、出店者にStripeの画面で選ばせる。
  //   （法人番号は NAKAMA 側の審査とインボイス突合で使う。Stripeには渡さない）
  //
  //   個人事業主は逆に効く：25件 → 11件（14件を肩代わり）。
  if (!p.corporateNumber && p.legalManager?.trim()) {
    const { last, first } = splitJapaneseName(p.legalManager);
    out.business_type = "individual";
    const kana = p.legalManagerKana ? splitJapaneseName(toKatakana(p.legalManagerKana)) : null;
    out.individual = {
      ...(last ? { last_name_kanji: last } : {}),
      ...(first ? { first_name_kanji: first } : {}),
      ...(kana?.last ? { last_name_kana: kana.last } : {}),
      ...(kana?.first ? { first_name_kana: kana.first } : {}),
      ...(p.legalEmail ? { email: p.legalEmail } : {}),
      ...(phone ? { phone } : {}),
      ...(hasAddress ? { address_kanji: address } : {}),
    };
  }

  return out;
}

/**
 * 出店者のConnectアカウントを作る（まだ本人確認は済んでいない）。
 *
 * ⚠️ **事前入力に失敗しても出店を止めない。** Stripeが値を受け付けなかったときは
 *    何も入れずに作り直す。入力を減らすのは便利機能であって、出店の前提ではない。
 */
export async function createConnectAccount(params: {
  shopId: string;
  email: string;
  shopName: string;
  /** お店のURL。カード明細の英字表記に使う */
  slug: string;
  prefill?: ConnectPrefill;
}): Promise<string> {
  if (!stripe) throw new StripeNotConfiguredError();

  const base: Stripe.AccountCreateParams = {
    type: "express",
    country: "JP",
    email: params.email,
    business_profile: { name: params.shopName, mcc: "5499" },
    capabilities: {
      card_payments: { requested: true },
      transfers: { requested: true },
    },
    settings: {
      // ⚠️⚠️ **これを入れないと、買い手のカード明細が `Stripe` になる**（2026-11-29 実測）。
      //    「飛騨牛を買ったのに明細がStripe」は身に覚えがないと言われ、チャージバックになる。
      //    destination charge ＋ on_behalf_of では**接続アカウント側の表記**が使われるので、
      //    ここで店ごとに入れる。NAKAMAが全額かぶる損失を減らすための設定でもある。
      card_payments: {
        statement_descriptor_prefix: toStatementPrefix(params.slug),
        ...(params.shopName ? { statement_descriptor_prefix_kanji: params.shopName.slice(0, 10) } : {}),
      },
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
  };

  let account: Stripe.Account;
  try {
    account = await stripe.accounts.create(
      params.prefill ? { ...base, ...buildPrefill(params.prefill, params.shopName) } : base
    );
  } catch (e) {
    console.error(
      "[stripe-connect] 事前入力つきの作成に失敗したので、入力なしで作り直します:",
      e instanceof Error ? e.message : e
    );
    account = await stripe.accounts.create(base);
  }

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


/**
 * お店の名前・URLが変わったとき、カード明細の表記を追従させる。
 *
 * ⚠️ 明細表記が実態とずれると、買い手が「身に覚えがない」と言ってチャージバックになる。
 *    destination charge ではそれを**NAKAMAが全額かぶる**ので、ずれたままにしない。
 * ⚠️ 失敗しても保存は止めない。表記の更新は本筋ではない。
 */
export async function syncStatementDescriptor(shopId: string): Promise<void> {
  if (!stripe) return;
  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    select: { stripeAccountId: true, slug: true, name: true },
  });
  if (!shop?.stripeAccountId) return;

  try {
    await stripe.accounts.update(shop.stripeAccountId, {
      settings: {
        card_payments: {
          statement_descriptor_prefix: toStatementPrefix(shop.slug),
          ...(shop.name ? { statement_descriptor_prefix_kanji: shop.name.slice(0, 10) } : {}),
        },
      },
    });
  } catch (e) {
    console.error(
      `[stripe-connect] 明細表記を更新できませんでした (${shopId}):`,
      e instanceof Error ? e.message : e
    );
  }
}
