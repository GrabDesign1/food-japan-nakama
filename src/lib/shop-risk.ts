// 出店者のリスク管理の純粋ロジック（DB非依存。vitestの対象）。2026-11-29。
//
// ⚠️ DBに触る処理をこのファイルに書かないこと。vitest が `@/` を解決できず、
//    テストファイルごと落ちる（billing-core.ts / billing.ts と同じ分け方）。
//    DB側は src/lib/shop.ts の getShopRisk / syncShopRisk。
//
// なぜ要るか：
//   この EC は destination charge（indirect charge）なので、Stripe公式のとおり
//   **チャージバック・返金はプラットフォーム（NAKAMA）の残高から引かれる**。
//   `on_behalf_of` を付けても、負担は移らない（明細表記とブランディングが移るだけ）。
//   NAKAMAの取り分は20%だが、事故ったときの持ち出しは100%。
//   出店者の残高から回収（transfer reversal）できるが、空なら取り戻せない。
//
// そこで、信用が貯まるまでは**出せる額と出す速さ**を絞る。
//   ① 入金を14日据え置く（商品が届いてから払う）
//   ② 1件あたりの上限を10万円にする
// どちらも Stripe が推奨している定番の手当て。
//
// ⚠️ 数字はここにしか書かない。画面やアクションに直書きしないこと。

/** 新しい出店者の入金据え置き日数。商品が届き切ってから払う。 */
export const NEW_SHOP_PAYOUT_DELAY_DAYS = 14;

/** 信用がついた出店者の据え置き日数。日本のStripeの最短は4日。 */
export const TRUSTED_PAYOUT_DELAY_DAYS = 4;

/** 新しい出店者の、1件あたりの上限（円・税込）。2026-11-29 ユーザー指示で10万→30万。
 *  ⚠️ ここを上げると、事故ったときのNAKAMAの持ち出しの上限も上がる。
 *     「1件30万円 × 据え置き14日以内に発送済みの件数」が最悪ケース。 */
export const NEW_SHOP_MAX_ORDER_AMOUNT = 300_000;

/** 信用がつく条件：完了した注文の件数。 */
export const TRUST_MIN_COMPLETED_ORDERS = 5;

/** 信用がつく条件：はじめての入金からの日数。 */
export const TRUST_MIN_DAYS_SINCE_FIRST_SALE = 30;

export type TrustInput = {
  /** 発送まで終わった注文の件数（cancelled/refunded は数えない） */
  completedOrders: number;
  /** はじめて売れた日。まだ売れていなければ null */
  firstPaidAt: Date | null;
  /** 返金・チャージバックになった件数 */
  troubledOrders: number;
  /** 事務局が手で信用ありにした日時 */
  trustedAt: Date | null;
};

export type TrustResult = {
  trusted: boolean;
  payoutDelayDays: number;
  maxOrderAmount: number | null;
  /** 画面にそのまま出す説明 */
  reason: string;
};

/**
 * 出店者の信用を判定する。
 *
 * ⚠️ 事務局が手で信用ありにした店（trustedAt）は、無条件で制限を外す。
 *    長い付き合いのある生産者に、機械的な条件を当てないため。
 * ⚠️ 返金・チャージバックが1件でもあったら、自動では信用をつけない。
 *    事務局が中身を見て判断する。
 */
export function evaluateTrust(input: TrustInput, now: Date): TrustResult {
  if (input.trustedAt) {
    return {
      trusted: true,
      payoutDelayDays: TRUSTED_PAYOUT_DELAY_DAYS,
      maxOrderAmount: null,
      reason: "事務局が確認済みです。制限はありません。",
    };
  }

  if (input.troubledOrders > 0) {
    return {
      trusted: false,
      payoutDelayDays: NEW_SHOP_PAYOUT_DELAY_DAYS,
      maxOrderAmount: NEW_SHOP_MAX_ORDER_AMOUNT,
      reason: `返金・チャージバックが${input.troubledOrders}件あります。事務局が確認するまで、制限は続きます。`,
    };
  }

  const days =
    input.firstPaidAt === null
      ? 0
      : Math.floor((now.getTime() - input.firstPaidAt.getTime()) / 86_400_000);

  const okOrders = input.completedOrders >= TRUST_MIN_COMPLETED_ORDERS;
  const okDays = days >= TRUST_MIN_DAYS_SINCE_FIRST_SALE;

  if (okOrders && okDays) {
    return {
      trusted: true,
      payoutDelayDays: TRUSTED_PAYOUT_DELAY_DAYS,
      maxOrderAmount: null,
      reason: `完了した注文が${input.completedOrders}件、はじめての販売から${days}日。制限を外しました。`,
    };
  }

  const need: string[] = [];
  if (!okOrders) need.push(`あと${TRUST_MIN_COMPLETED_ORDERS - input.completedOrders}件の発送完了`);
  if (!okDays) need.push(`はじめての販売から${TRUST_MIN_DAYS_SINCE_FIRST_SALE}日（いま${days}日）`);

  return {
    trusted: false,
    payoutDelayDays: NEW_SHOP_PAYOUT_DELAY_DAYS,
    maxOrderAmount: NEW_SHOP_MAX_ORDER_AMOUNT,
    reason: `${need.join("／")}で、制限が外れます。`,
  };
}

/** 1件あたりの上限を超えていないか。超えていたら理由つきで断る。 */
export function checkOrderAmountLimit(
  chargeAmount: number,
  maxOrderAmount: number | null
): { ok: true } | { ok: false; reason: string } {
  if (maxOrderAmount === null) return { ok: true };
  if (chargeAmount <= maxOrderAmount) return { ok: true };
  return {
    ok: false,
    reason:
      `このお店では、1回のご注文は${maxOrderAmount.toLocaleString()}円までです` +
      `（お届けまでの実績がたまると外れます）。` +
      `数量を減らすか、お店へ直接お問い合わせください。`,
  };
}
