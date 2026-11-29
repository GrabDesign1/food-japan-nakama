// EC（マーケットプレイス）専用の Stripe クライアント。2026-11-29。
//
// ⚠️⚠️ **なぜ既存の `@/lib/stripe` と分けるのか。**
//   ① 不審請求率（dispute rate）はアカウント単位で見られる。Stripe公式：
//      「When your platform is the merchant of record, card networks such as Visa and
//        Mastercard monitor your dispute rates. If you exceed their thresholds, you could
//        enter monitoring programs that might impose fines.」
//      destination charge では NAKAMA が merchant of record になるので、
//      **出店者が1社やらかすと、同じアカウントに同居している FireRocket / mind2d.ai の
//      決済まで巻き添えになる。** 既存アカウント acct_1RGznuDgEoD6OzQj は3事業が同居している。
//   ② 既存アカウントの明細表記は `FIREROCKET / ファイアーロケット`。
//   ③ **既存の鍵を差し替えてはいけない。** NAKAMAビジネス会員の継続課金・顧客・
//      請求書がそちらに生きている。差し替えると会費の引き落としが止まる。
//      だから「ECだけ別鍵」にして、会費・クレジットは `@/lib/stripe` のまま動かす。
//
// ⚠️ `STRIPE_EC_SECRET_KEY` が未設定のうちは、既存の `STRIPE_SECRET_KEY` に落ちる。
//    新アカウントができるまでの間も動く。落ちているあいだは起動時に警告を出す。

import Stripe from "stripe";

const ecKey = process.env.STRIPE_EC_SECRET_KEY;
const fallbackKey = process.env.STRIPE_SECRET_KEY;

/** EC専用の鍵が入っているか（＝アカウントを分け終わったか）。 */
export const isEcStripeSeparated = Boolean(ecKey);

if (!ecKey && fallbackKey) {
  console.warn(
    "[stripe-ec] STRIPE_EC_SECRET_KEY が未設定のため、既存のStripeアカウントに相乗りしています。" +
      "ECの不審請求が FireRocket / mind2d の決済に波及します。新アカウントの鍵を入れてください。"
  );
}

const key = ecKey ?? fallbackKey;

/** EC（出店者への送金・買い手からの決済）で使う Stripe クライアント。 */
export const stripeEc: Stripe | null = key ? new Stripe(key) : null;

/** EC用のWebhook署名シークレット。EC用が無ければ既存に落ちる。 */
export const ecWebhookSecret =
  process.env.STRIPE_EC_WEBHOOK_SECRET ?? process.env.STRIPE_WEBHOOK_SECRET;
