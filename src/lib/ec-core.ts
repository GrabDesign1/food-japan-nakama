// EC の純粋ロジック（DB非依存。vitest の対象）。
//
// 第一原則：**動いた時にだけ手数料を頂戴する**（2026-11-29 ユーザー決定）。
//   出店無料・月額無料・初期費用なし。売れたときだけ取引額から頂く。
//   ⚠️ あとから月額を足すとこの約束が崩れる。固定費は未来にわたって取らない。
//
// ⚠️⚠️ **料率をこのファイルに直書きして使わないこと。**
//   ここにあるのは「DBが空のときの初期値」だけ。実際の計算は必ず
//   `fee_plans` から読んだ値を `calcOrderAmounts` に渡すこと。
//   理由＝産直(20%)とB2B卸(10%)で別料率が要る／大口は必ず交渉してくる／
//   キャンペーンを打てなくなる／過去注文は当時の料率で残っていないと経理が合わない。
//   既存ルール「金額は billing-core.ts の定数から出す。手で書かない」と同じ考え方。

/** 料率は基点（basis point）で持つ。500 = 5.00%。
 *  ⚠️ 小数(%)で持つと丸め誤差で1円ずれる。整数で持ち、計算時だけ /10000 する。 */
export const BP = 10_000;

/** 既定プラン（産直・小口）。買い手5% / 売り手15% ＝ 計20%。 */
export const FEE_PLAN_STANDARD = {
  code: "standard",
  name: "標準（産直・小口）",
  description: "B2C・飲食店の小口仕入れ向け。買い手5%・売り手15%。",
  buyerFeeRate: 500,
  sellerFeeRate: 1500,
  isDefault: true,
} as const;

/** B2B卸プラン。買い手0% / 売り手10%。
 *  ⚠️ 買い手手数料をゼロにしているのは、バイヤーが発注書に「購入手数料」が
 *     乗ること自体を嫌う（経理が通さない）ため。買い手の障壁を作らない。 */
export const FEE_PLAN_WHOLESALE = {
  code: "wholesale",
  name: "B2B卸",
  description: "バイヤー・小売への卸向け。買い手0%・売り手10%。",
  buyerFeeRate: 0,
  sellerFeeRate: 1000,
  isDefault: false,
} as const;

export const SEED_FEE_PLANS = [FEE_PLAN_STANDARD, FEE_PLAN_WHOLESALE];

export type FeeRates = {
  /** 基点。500 = 5.00% */
  buyerFeeRate: number;
  /** 基点。1500 = 15.00% */
  sellerFeeRate: number;
};

export type OrderAmounts = {
  /** 商品代金合計（税込）。手数料の計算対象はここだけ */
  subtotal: number;
  /** 送料。手数料はかけない */
  shippingFee: number;
  buyerFeeRate: number;
  buyerFeeAmount: number;
  sellerFeeRate: number;
  sellerFeeAmount: number;
  /** NAKAMAの取り分 */
  feeAmount: number;
  /** 出店者の取り分 */
  payoutAmount: number;
  /** 買い手への請求額 */
  chargeAmount: number;
};

/**
 * 注文金額の確定。
 *
 * ⚠️ **手数料の対象は商品代金（subtotal）のみ。送料にはかけない。**
 *    その代わり送料は送料表から自動計算し、出店者に自由入力させない。
 *    そうしないと「商品1円＋送料9,999円」で手数料を回避できてしまう。
 *    料率で縛るのではなく、構造で塞ぐ。
 *
 * ⚠️ **送料は出店者の取り分に乗せる。** 運送会社に払うのは出店者だから。
 *
 * 丸めは両方とも切り捨て。NAKAMAの取り分が1円減る方向にしておけば、
 * 買い手から取りすぎることも、売り手から引きすぎることもない。
 */
export function calcOrderAmounts(
  subtotal: number,
  shippingFee: number,
  rates: FeeRates
): OrderAmounts {
  if (!Number.isInteger(subtotal) || subtotal < 0) {
    throw new Error("subtotal must be a non-negative integer");
  }
  if (!Number.isInteger(shippingFee) || shippingFee < 0) {
    throw new Error("shippingFee must be a non-negative integer");
  }
  for (const r of [rates.buyerFeeRate, rates.sellerFeeRate]) {
    if (!Number.isInteger(r) || r < 0 || r > BP) {
      throw new Error("fee rate must be an integer between 0 and 10000 (bp)");
    }
  }

  const buyerFeeAmount = Math.floor((subtotal * rates.buyerFeeRate) / BP);
  const sellerFeeAmount = Math.floor((subtotal * rates.sellerFeeRate) / BP);

  const feeAmount = buyerFeeAmount + sellerFeeAmount;
  const payoutAmount = subtotal - sellerFeeAmount + shippingFee;
  const chargeAmount = subtotal + shippingFee + buyerFeeAmount;

  // 恒等式：出店者の取り分 ＋ NAKAMAの取り分 ＝ 買い手の支払額
  // ここが崩れるとお金が消えるか湧く。必ず守る。
  if (payoutAmount + feeAmount !== chargeAmount) {
    throw new Error(
      `amount mismatch: payout(${payoutAmount}) + fee(${feeAmount}) !== charge(${chargeAmount})`
    );
  }

  return {
    subtotal,
    shippingFee,
    buyerFeeRate: rates.buyerFeeRate,
    buyerFeeAmount,
    sellerFeeRate: rates.sellerFeeRate,
    sellerFeeAmount,
    feeAmount,
    payoutAmount,
    chargeAmount,
  };
}

/** 表示用：基点 → "5%" / "12.5%" */
export function formatRate(bp: number): string {
  const pct = (bp / 100).toFixed(2).replace(/\.?0+$/, "");
  return `${pct}%`;
}

/**
 * 送料を決める。
 * ⚠️ 都道府県の指定がある行を優先し、無ければ全国一律（prefecture=null）を使う。
 *    どちらも無ければ「この地域には送れない」＝ null を返す（0円にしない）。
 */
export type ShippingRate = {
  shippingType: string;
  prefecture: string | null;
  fee: number;
  freeThreshold: number | null;
};

export function resolveShippingFee(
  rates: ShippingRate[],
  shippingType: string,
  prefecture: string,
  subtotal: number
): number | null {
  const sameType = rates.filter((r) => r.shippingType === shippingType);
  const hit =
    sameType.find((r) => r.prefecture === prefecture) ??
    sameType.find((r) => r.prefecture === null);
  if (!hit) return null;
  if (hit.freeThreshold !== null && subtotal >= hit.freeThreshold) return 0;
  return hit.fee;
}

/** 注文番号。人が読んで伝えられる長さにする（電話で言える）。 */
export function generateOrderCode(now: Date, random: () => number = Math.random): string {
  const y = now.getFullYear().toString().slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const n = Math.floor(random() * 1_000_000).toString().padStart(6, "0");
  return `N${y}${m}${d}-${n}`;
}

/** カートに入れられるか。理由つきで返す（UIにそのまま出す）。 */
export type PurchasableInput = {
  ecEnabled: boolean;
  ecPrice: number | null;
  ecStock: number | null;
  ecMinQuantity: number | null;
  shopIsOpen: boolean;
  shopChargesEnabled: boolean;
};

export function checkPurchasable(
  o: PurchasableInput,
  quantity: number
): { ok: true } | { ok: false; reason: string } {
  if (!o.shopIsOpen) return { ok: false, reason: "このお店はまだ公開されていません。" };
  if (!o.shopChargesEnabled)
    return { ok: false, reason: "このお店はまだ決済の準備中です。" };
  if (!o.ecEnabled) return { ok: false, reason: "この商品はネット販売をしていません。" };
  if (o.ecPrice === null || o.ecPrice <= 0)
    return { ok: false, reason: "販売価格が設定されていません。" };
  if (!Number.isInteger(quantity) || quantity < 1)
    return { ok: false, reason: "数量を1以上で指定してください。" };
  const min = o.ecMinQuantity ?? 1;
  if (quantity < min) return { ok: false, reason: `この商品は${min}個からの注文です。` };
  if (o.ecStock !== null && quantity > o.ecStock)
    return { ok: false, reason: `在庫が${o.ecStock}個しかありません。` };
  return { ok: true };
}

// ── 食品表示法（2026-11-29）──────────────────────────────
// ⚠️ 食品をネットで売るときは、容器包装の表示事項をページにも出す必要がある。
//    一般的なEC仕様では抜けやすい。食品カテゴリでは必須入力にすること。

/** 特定原材料8品目（表示が**義務**）。 */
export const ALLERGENS_MANDATORY = [
  "えび", "かに", "くるみ", "小麦", "そば", "卵", "乳", "落花生",
] as const;

/** 特定原材料に準ずるもの20品目（表示が**推奨**）。 */
export const ALLERGENS_RECOMMENDED = [
  "アーモンド", "あわび", "いか", "いくら", "オレンジ", "カシューナッツ",
  "キウイフルーツ", "牛肉", "ごま", "さけ", "さば", "大豆", "鶏肉",
  "バナナ", "豚肉", "まつたけ", "もも", "やまいも", "りんご", "ゼラチン",
] as const;

export const ALLERGENS_28: readonly string[] = [...ALLERGENS_MANDATORY, ...ALLERGENS_RECOMMENDED];

/** 配送区分。 */
export const SHIPPING_TYPES = [
  { key: "normal", label: "常温" },
  { key: "cool", label: "冷蔵（クール）" },
  { key: "frozen", label: "冷凍" },
] as const;

export function shippingTypeLabel(key: string | null | undefined): string {
  return SHIPPING_TYPES.find((t) => t.key === key)?.label ?? "常温";
}

/** 食品カテゴリで、ネット販売に出すために埋まっていないといけない表示項目。 */
export type FoodLabel = {
  foodName: string | null;
  foodIngredients: string | null;
  foodNetContent: string | null;
  foodBestBefore: string | null;
  foodStorage: string | null;
  foodMaker: string | null;
};

export function missingFoodLabels(f: FoodLabel): string[] {
  const need: [keyof FoodLabel, string][] = [
    ["foodName", "名称"],
    ["foodIngredients", "原材料名"],
    ["foodNetContent", "内容量"],
    ["foodBestBefore", "期限表示"],
    ["foodStorage", "保存方法"],
    ["foodMaker", "製造者・所在地"],
  ];
  return need.filter(([k]) => !f[k]?.trim()).map(([, label]) => label);
}
