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

// ── 適格請求書（インボイス）の税率内訳（2026-11-29）─────────────
// ⚠️ 適格請求書には「**税率ごとに区分した対価の額**」と「税率ごとの消費税額」が要る。
//    食品は軽減税率8%、**送料と購入手数料は10%**（役務の提供）。混ぜると領収書が無効になる。
// ⚠️ NAKAMAの価格はすべて税込。税込から割り戻して内訳を出す。

/** 送料・手数料の税率（%）。食品ではないので標準税率。 */
export const SERVICE_TAX_RATE = 10;

export type TaxLine = { amount: number; taxRate: number };

export type TaxBucket = {
  taxRate: number;
  /** 税込の合計 */
  includingTax: number;
  /** 税抜（割り戻し） */
  excludingTax: number;
  /** 消費税額 */
  tax: number;
};

/**
 * 税込金額の集まりを、税率ごとにまとめる。
 * ⚠️ 割り戻しは**税率ごとの合計に対して一度だけ**行う。明細ごとに割り戻して足すと、
 *    端数が積み上がって合計と1円ずれる（適格請求書では「税率ごとに1回」が原則）。
 */
export function buildTaxBreakdown(lines: TaxLine[]): TaxBucket[] {
  const byRate = new Map<number, number>();
  for (const l of lines) {
    if (l.amount === 0) continue;
    byRate.set(l.taxRate, (byRate.get(l.taxRate) ?? 0) + l.amount);
  }
  return [...byRate.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([taxRate, includingTax]) => {
      const excludingTax = Math.floor((includingTax * 100) / (100 + taxRate));
      return { taxRate, includingTax, excludingTax, tax: includingTax - excludingTax };
    });
}

/** 領収書に出す金額一式。 */
export type ReceiptAmounts = {
  buckets: TaxBucket[];
  total: number;
  totalTax: number;
};

/**
 * 値引きを**税率ごとに按分**する。2026-11-29。
 *
 * ⚠️⚠️ **一律の値引きをそのまま引いてはいけない。**
 *    8%の食品と10%の雑貨が混ざったカートで「1000円引き」をどちらから引くかで
 *    消費税額が変わる。適格請求書（インボイス）は**税率ごとの対価の額と消費税額**を
 *    書くことが要件なので、ここを雑にやると請求書が無効になる。
 * ⚠️ 端数は**一番大きい税率区分に寄せる**。そうしないと按分の合計が値引き額と1円ずれ、
 *    合計金額が合わなくなる。
 */
export function allocateByTaxRate(
  items: { lineTotal: number; taxRate: number }[],
  amountOff: number
): Map<number, number> {
  const out = new Map<number, number>();
  if (amountOff <= 0) return out;

  const byRate = new Map<number, number>();
  for (const i of items) {
    if (i.lineTotal === 0) continue;
    byRate.set(i.taxRate, (byRate.get(i.taxRate) ?? 0) + i.lineTotal);
  }
  const total = [...byRate.values()].reduce((a, b) => a + b, 0);
  if (total <= 0) return out;

  const cut = Math.min(amountOff, total);
  let assigned = 0;
  const entries = [...byRate.entries()].sort((a, b) => b[1] - a[1]); // 大きい区分が先
  entries.forEach(([rate, amount], idx) => {
    const v = idx === entries.length - 1 ? cut - assigned : Math.floor((cut * amount) / total);
    out.set(rate, v);
    assigned += v;
  });
  // 端数で最後の区分がマイナスになるのを防ぐ（極端な構成で起きうる）
  const last = entries[entries.length - 1];
  if (last && (out.get(last[0]) ?? 0) < 0) {
    out.set(last[0], 0);
  }
  return out;
}

export function buildReceipt(params: {
  items: { lineTotal: number; taxRate: number }[];
  shippingFee: number;
  buyerFeeAmount: number;
  /** 商品小計からの値引き（まとめ割・クーポン）。税率ごとに按分して引く。 */
  discountAmount?: number;
}): ReceiptAmounts {
  const cuts = allocateByTaxRate(params.items, params.discountAmount ?? 0);
  const lines: TaxLine[] = [
    ...params.items.map((i) => ({ amount: i.lineTotal, taxRate: i.taxRate })),
    ...[...cuts.entries()].map(([taxRate, amount]) => ({ amount: -amount, taxRate })),
    { amount: params.shippingFee, taxRate: SERVICE_TAX_RATE },
    { amount: params.buyerFeeAmount, taxRate: SERVICE_TAX_RATE },
  ];
  const buckets = buildTaxBreakdown(lines);
  return {
    buckets,
    total: buckets.reduce((s, b) => s + b.includingTax, 0),
    totalTax: buckets.reduce((s, b) => s + b.tax, 0),
  };
}

// ── お届け日時（2026-11-29）─────────────────────────────
// ⚠️ 生鮮食品では、受け取れない日に送るのが最大の事故。

/** 選べる時間帯の既定（ヤマト運輸の区分に合わせてある）。 */
export const DEFAULT_DELIVERY_SLOTS = [
  "午前中",
  "14:00-16:00",
  "16:00-18:00",
  "18:00-20:00",
  "19:00-21:00",
] as const;

/**
 * 指定できる最短の日。発送までの日数＋輸送1日を見る。
 * ⚠️ 当日・翌日を選ばせてはいけない。守れない約束になる。
 */
export function earliestDeliveryDate(now: Date, leadTimeDays: number | null): Date {
  const lead = Math.max(leadTimeDays ?? 1, 1);
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + lead + 1); // 発送までの日数 ＋ 輸送1日
  return d;
}

/** 指定できる最長の日（既定は30日先まで）。 */
export function latestDeliveryDate(now: Date, days = 30): Date {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d;
}

export function isSelectableDeliveryDate(
  value: Date,
  now: Date,
  leadTimeDays: number | null
): boolean {
  const t = new Date(value);
  t.setHours(0, 0, 0, 0);
  return t >= earliestDeliveryDate(now, leadTimeDays) && t <= latestDeliveryDate(now);
}

// ── 配送方法ベースの送料計算（2026-11-29。STORES実査を受けて作り直し）──
//
// ⚠️ 以前は `normal/cool/frozen` の固定3種だったが、生産者は「クール便」「大口は路線便」
//    のように自分で配送方法を作りたい。STORESも出店者が自由に作る設計だった。
// ⚠️ 1つのカートに複数の配送方法が混ざったときの扱いは**出店者が選ぶ**：
//      highest … 一番高い送料でまとめて発送（1箱）※STORESの既定
//      sum     … 配送方法ごとに合算（複数箱）
// ⚠️ 送料の設定が無い地域へは**注文させない**（0円にしない）。

export type ShippingCalcMode = "highest" | "sum";

export type MethodRate = {
  shippingMethodId: string;
  prefecture: string | null;
  fee: number;
  freeThreshold: number | null;
};

export type MethodLine = {
  shippingMethodId: string;
  /** その配送方法で送る商品の小計（送料無料ラインの判定に使う） */
  subtotal: number;
};

export type ShippingResult =
  | { ok: true; fee: number; perMethod: { shippingMethodId: string; fee: number }[] }
  | { ok: false; reason: string };

/** 1つの配送方法の送料を引く。都道府県の指定を優先し、無ければ全国一律。 */
export function rateForMethod(
  rates: MethodRate[],
  shippingMethodId: string,
  prefecture: string,
  subtotal: number
): number | null {
  const mine = rates.filter((r) => r.shippingMethodId === shippingMethodId);
  const hit =
    mine.find((r) => r.prefecture === prefecture) ?? mine.find((r) => r.prefecture === null);
  if (!hit) return null;
  if (hit.freeThreshold !== null && subtotal >= hit.freeThreshold) return 0;
  return hit.fee;
}

/**
 * カート全体の送料。
 * ⚠️ 送料無料ラインは**その配送方法ぶんの小計**で判定する。
 *    カート全体で判定すると、別便の商品を足して無料にできてしまう。
 */
export function calcShippingByMethod(
  lines: MethodLine[],
  rates: MethodRate[],
  prefecture: string,
  mode: ShippingCalcMode
): ShippingResult {
  if (lines.length === 0) return { ok: true, fee: 0, perMethod: [] };

  const perMethod: { shippingMethodId: string; fee: number }[] = [];
  for (const l of lines) {
    const fee = rateForMethod(rates, l.shippingMethodId, prefecture, l.subtotal);
    if (fee === null) {
      return {
        ok: false,
        reason: `申し訳ありません。${prefecture}へお届けできない商品がカートに入っています。`,
      };
    }
    perMethod.push({ shippingMethodId: l.shippingMethodId, fee });
  }

  const fee =
    mode === "sum"
      ? perMethod.reduce((s, m) => s + m.fee, 0)
      : perMethod.reduce((mx, m) => Math.max(mx, m.fee), 0);

  return { ok: true, fee, perMethod };
}

/** 温度帯。配送方法を作るときの既定値と、同梱の目安に使う。 */
export const SHIPPING_KINDS = [
  { key: "normal", label: "常温" },
  { key: "cool", label: "冷蔵（クール）" },
  { key: "frozen", label: "冷凍" },
] as const;

export function shippingKindLabel(key: string | null | undefined): string {
  return SHIPPING_KINDS.find((k) => k.key === key)?.label ?? "常温";
}

/** 出店したときに入れておく配送方法の雛形。いきなり空だと送料が設定できない。 */
export const SEED_SHIPPING_METHODS = [
  { name: "宅配便", kind: "normal", sortOrder: 0 },
  { name: "クール便（冷蔵）", kind: "cool", sortOrder: 1 },
  { name: "冷凍便", kind: "frozen", sortOrder: 2 },
] as const;

// ── 小売（マルシェ）と卸の二本立て（2026-11-29）────────────────────
//
// ⚠️⚠️ **卸価格は、承認済みのバイヤーにしか見せない。**
//    卸値が消費者に見えると、その生産者の既存の販路（道の駅・直売所・自社EC）の
//    価格が成り立たなくなる。「NAKAMAに出したら安売りがバレた」は
//    出店者が二度と戻ってこない事故。表示の判定は必ずサーバー側で行うこと。
// ⚠️⚠️ **カートは小売と卸で分ける。** 1つに混ざると、その注文にどちらの料率を
//    当てるかが決まらない（買い手 5% か 0% か）。最小ロットも価格も違う。

export type PurchaseMode = "retail" | "wholesale";

export type PriceableOffering = {
  ecPrice: number | null;
  ecWholesalePrice: number | null;
  /** 卸の最小ロット。小売では使わない。 */
  ecMinQuantity: number | null;
};

/** そのモードでの単価。買えないなら null。 */
export function unitPriceFor(o: PriceableOffering, mode: PurchaseMode): number | null {
  const p = mode === "wholesale" ? o.ecWholesalePrice : o.ecPrice;
  return p != null && p > 0 ? p : null;
}

/**
 * その商品をそのモードで買えるか。
 * ⚠️ 卸は「承認済みバイヤー」かつ「卸価格が入っている」の両方が要る。
 *    どちらか欠けたら買えない。承認だけで小売価格を卸として売らせない。
 */
export function canBuyIn(
  o: PriceableOffering,
  mode: PurchaseMode,
  buyerApprovedForWholesale: boolean
): boolean {
  if (mode === "wholesale" && !buyerApprovedForWholesale) return false;
  return unitPriceFor(o, mode) != null;
}

/** そのモードでの最小注文数。小売は1個から。卸はロット指定に従う。 */
export function minQuantityFor(o: PriceableOffering, mode: PurchaseMode): number {
  if (mode !== "wholesale") return 1;
  return Math.max(1, o.ecMinQuantity ?? 1);
}

/**
 * 卸価格を画面に出してよいか。
 * ⚠️ 「ログインしているか」ではなく「承認されているか」で判定する。
 *    会員登録しただけの人に卸値を見せない。
 */
export function canSeeWholesalePrice(buyerApprovedForWholesale: boolean): boolean {
  return buyerApprovedForWholesale;
}

/** 卸の割安率（%）。小売価格があるときだけ出せる。案内文に使う。 */
export function wholesaleDiscountPercent(o: PriceableOffering): number | null {
  if (o.ecPrice == null || o.ecWholesalePrice == null) return null;
  if (o.ecPrice <= 0 || o.ecWholesalePrice >= o.ecPrice) return null;
  return Math.round(((o.ecPrice - o.ecWholesalePrice) / o.ecPrice) * 100);
}
