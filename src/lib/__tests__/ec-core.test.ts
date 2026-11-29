import { describe, it, expect } from "vitest";
import {
  calcOrderAmounts,
  resolveShippingFee,
  checkPurchasable,
  generateOrderCode,
  formatRate,
  FEE_PLAN_STANDARD,
  FEE_PLAN_WHOLESALE,
  allocateByTaxRate,
  unitPriceFor,
  canBuyIn,
  minQuantityFor,
  canSeeWholesalePrice,
  wholesaleDiscountPercent,
} from "../ec-core";

const STD = { buyerFeeRate: 500, sellerFeeRate: 1500 };   // 産直 5% / 15%
const WHS = { buyerFeeRate: 0, sellerFeeRate: 1000 };     // 卸   0% / 10%

describe("calcOrderAmounts：ユーザーが示した数字と一致すること", () => {
  it("1万円の商品で、NAKAMAの取り分は2,000円", () => {
    const a = calcOrderAmounts(10_000, 0, STD);
    expect(a.buyerFeeAmount).toBe(500);
    expect(a.sellerFeeAmount).toBe(1_500);
    expect(a.feeAmount).toBe(2_000);       // ← 「１万円で２０００円だ」
    expect(a.payoutAmount).toBe(8_500);    // 売り手が受け取る
    expect(a.chargeAmount).toBe(10_500);   // 買い手が払う
  });

  it.each([
    [100_000, 20_000],
    [10_000_000, 2_000_000],
    [100_000_000, 20_000_000],
    [1_000_000_000, 200_000_000],
    [10_000_000_000, 2_000_000_000],
  ])("取引額 %i 円 → 手数料 %i 円（20%）", (gmv, fee) => {
    expect(calcOrderAmounts(gmv, 0, STD).feeAmount).toBe(fee);
  });
});

describe("B2B卸プラン", () => {
  it("買い手は手数料ゼロ。売り手から10%だけ", () => {
    const a = calcOrderAmounts(100_000, 0, WHS);
    expect(a.buyerFeeAmount).toBe(0);
    expect(a.sellerFeeAmount).toBe(10_000);
    expect(a.chargeAmount).toBe(100_000); // 発注書に手数料が乗らない
    expect(a.payoutAmount).toBe(90_000);
  });
});

describe("送料の扱い", () => {
  it("送料には手数料をかけない", () => {
    const withShip = calcOrderAmounts(10_000, 800, STD);
    const without = calcOrderAmounts(10_000, 0, STD);
    expect(withShip.feeAmount).toBe(without.feeAmount);
  });

  it("送料は出店者の取り分に乗る（運送会社に払うのは出店者）", () => {
    const a = calcOrderAmounts(10_000, 800, STD);
    expect(a.payoutAmount).toBe(8_500 + 800);
    expect(a.chargeAmount).toBe(10_000 + 800 + 500);
  });
});

describe("恒等式：お金が消えたり湧いたりしないこと", () => {
  it.each([
    [1, 0], [7, 3], [999, 1], [1_234, 567], [99_999, 1_100], [123_456_789, 3_000],
  ])("subtotal=%i shipping=%i で payout + fee === charge", (sub, ship) => {
    for (const rates of [STD, WHS, { buyerFeeRate: 333, sellerFeeRate: 777 }]) {
      const a = calcOrderAmounts(sub, ship, rates);
      expect(a.payoutAmount + a.feeAmount).toBe(a.chargeAmount);
    }
  });

  it("端数は切り捨て＝取りすぎない", () => {
    // 999 × 5% = 49.95 → 49
    const a = calcOrderAmounts(999, 0, STD);
    expect(a.buyerFeeAmount).toBe(49);
    expect(a.sellerFeeAmount).toBe(149); // 999 × 15% = 149.85 → 149
  });

  it("不正な入力は弾く", () => {
    expect(() => calcOrderAmounts(-1, 0, STD)).toThrow();
    expect(() => calcOrderAmounts(1.5, 0, STD)).toThrow();
    expect(() => calcOrderAmounts(100, 0, { buyerFeeRate: 10_001, sellerFeeRate: 0 })).toThrow();
  });
});

describe("シードの料率が、決めたとおりであること", () => {
  it("standard は 5% / 15%", () => {
    expect(FEE_PLAN_STANDARD.buyerFeeRate).toBe(500);
    expect(FEE_PLAN_STANDARD.sellerFeeRate).toBe(1500);
  });
  it("wholesale は 0% / 10%", () => {
    expect(FEE_PLAN_WHOLESALE.buyerFeeRate).toBe(0);
    expect(FEE_PLAN_WHOLESALE.sellerFeeRate).toBe(1000);
  });
});

describe("resolveShippingFee", () => {
  const rates = [
    { shippingType: "normal", prefecture: null, fee: 800, freeThreshold: 10_000 },
    { shippingType: "normal", prefecture: "沖縄県", fee: 2_000, freeThreshold: null },
    { shippingType: "cool", prefecture: null, fee: 1_200, freeThreshold: null },
  ];

  it("都道府県の指定がある行を優先する", () => {
    expect(resolveShippingFee(rates, "normal", "沖縄県", 1_000)).toBe(2_000);
  });
  it("無ければ全国一律を使う", () => {
    expect(resolveShippingFee(rates, "normal", "愛知県", 1_000)).toBe(800);
  });
  it("送料無料ラインを超えたら0円", () => {
    expect(resolveShippingFee(rates, "normal", "愛知県", 10_000)).toBe(0);
  });
  it("沖縄は無料ラインの設定がないので超えても有料", () => {
    expect(resolveShippingFee(rates, "normal", "沖縄県", 50_000)).toBe(2_000);
  });
  it("設定が無い配送区分は null（0円にしない）", () => {
    expect(resolveShippingFee(rates, "frozen", "愛知県", 1_000)).toBeNull();
  });
});

describe("checkPurchasable", () => {
  const base = {
    ecEnabled: true, ecPrice: 1_000, ecStock: 10, ecMinQuantity: null,
    shopIsOpen: true, shopChargesEnabled: true,
  };

  it("通常は買える", () => expect(checkPurchasable(base, 1).ok).toBe(true));

  it.each([
    ["店が未公開", { shopIsOpen: false }, 1],
    ["決済の準備中", { shopChargesEnabled: false }, 1],
    ["EC未設定", { ecEnabled: false }, 1],
    ["価格なし", { ecPrice: null }, 1],
    ["在庫越え", {}, 11],
    ["数量0", {}, 0],
  ])("%s は理由つきで断る", (_label, patch, qty) => {
    const r = checkPurchasable({ ...base, ...patch }, qty);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason.length).toBeGreaterThan(0);
  });

  it("最小ロットを下回ると断る（卸のケース）", () => {
    const r = checkPurchasable({ ...base, ecMinQuantity: 20, ecStock: 100 }, 5);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain("20");
  });

  it("在庫管理しない商品（null）はいくつでも買える", () => {
    expect(checkPurchasable({ ...base, ecStock: null }, 9_999).ok).toBe(true);
  });
});

describe("その他", () => {
  it("注文番号は日付入りで電話で言える長さ", () => {
    const code = generateOrderCode(new Date("2026-12-02T10:00:00+09:00"), () => 0.123456);
    expect(code).toMatch(/^N\d{6}-\d{6}$/);
  });
  it("formatRate", () => {
    expect(formatRate(500)).toBe("5%");
    expect(formatRate(1500)).toBe("15%");
    expect(formatRate(1250)).toBe("12.5%");
  });
});

// ── 適格請求書の税率内訳（2026-11-29）──
import {
  buildTaxBreakdown,
  buildReceipt,
  SERVICE_TAX_RATE,
  earliestDeliveryDate,
  isSelectableDeliveryDate,
} from "../ec-core";

describe("buildTaxBreakdown：税率ごとに分ける", () => {
  it("食品8%と送料10%が混ざっても、税率ごとに分かれる", () => {
    const b = buildTaxBreakdown([
      { amount: 10_800, taxRate: 8 },
      { amount: 1_100, taxRate: 10 },
    ]);
    expect(b).toHaveLength(2);
    expect(b[0]).toEqual({ taxRate: 8, includingTax: 10_800, excludingTax: 10_000, tax: 800 });
    expect(b[1]).toEqual({ taxRate: 10, includingTax: 1_100, excludingTax: 1_000, tax: 100 });
  });

  it("同じ税率はまとめてから1回だけ割り戻す（端数を積み上げない）", () => {
    // 明細ごとに割り戻すと 92+92+92=276、まとめると 277 になるケース
    const each = [{ amount: 100, taxRate: 8 }, { amount: 100, taxRate: 8 }, { amount: 100, taxRate: 8 }];
    const b = buildTaxBreakdown(each);
    expect(b).toHaveLength(1);
    expect(b[0].includingTax).toBe(300);
    expect(b[0].excludingTax).toBe(Math.floor((300 * 100) / 108));
    expect(b[0].excludingTax + b[0].tax).toBe(300);
  });

  it("0円の行は無視する（送料無料のときに0%の行を作らない）", () => {
    const b = buildTaxBreakdown([{ amount: 1_080, taxRate: 8 }, { amount: 0, taxRate: 10 }]);
    expect(b).toHaveLength(1);
  });

  it("税抜＋消費税は必ず税込に戻る", () => {
    for (const amt of [1, 7, 99, 1_234, 99_999, 1_000_000]) {
      for (const rate of [8, 10]) {
        const [b] = buildTaxBreakdown([{ amount: amt, taxRate: rate }]);
        expect(b.excludingTax + b.tax).toBe(amt);
      }
    }
  });
});

describe("buildReceipt", () => {
  it("送料と購入手数料は10%で、商品の税率とは別に立つ", () => {
    const r = buildReceipt({
      items: [{ lineTotal: 10_800, taxRate: 8 }],
      shippingFee: 800,
      buyerFeeAmount: 500,
    });
    expect(SERVICE_TAX_RATE).toBe(10);
    expect(r.buckets).toHaveLength(2);
    expect(r.buckets.find((b) => b.taxRate === 8)?.includingTax).toBe(10_800);
    expect(r.buckets.find((b) => b.taxRate === 10)?.includingTax).toBe(1_300); // 送料+手数料
    expect(r.total).toBe(12_100);
  });

  it("酒類（10%）と食品（8%）が同じ注文に混ざっても分かれる", () => {
    const r = buildReceipt({
      items: [{ lineTotal: 5_400, taxRate: 8 }, { lineTotal: 3_300, taxRate: 10 }],
      shippingFee: 0,
      buyerFeeAmount: 0,
    });
    expect(r.buckets.map((b) => b.taxRate)).toEqual([8, 10]);
    expect(r.total).toBe(8_700);
  });
});

describe("お届け日時", () => {
  const NOW = new Date("2026-12-01T10:00:00+09:00");

  it("発送日数＋輸送1日より前は選べない", () => {
    const e = earliestDeliveryDate(NOW, 3);
    expect(isSelectableDeliveryDate(new Date("2026-12-04"), NOW, 3)).toBe(false);
    expect(isSelectableDeliveryDate(e, NOW, 3)).toBe(true);
  });

  it("発送日数が未設定でも、翌々日より前は選べない（守れない約束をしない）", () => {
    expect(isSelectableDeliveryDate(new Date("2026-12-01"), NOW, null)).toBe(false);
    expect(isSelectableDeliveryDate(new Date("2026-12-02"), NOW, null)).toBe(false);
    expect(isSelectableDeliveryDate(new Date("2026-12-03"), NOW, null)).toBe(true);
  });

  it("30日より先は選べない", () => {
    expect(isSelectableDeliveryDate(new Date("2026-12-31"), NOW, 1)).toBe(true);
    expect(isSelectableDeliveryDate(new Date("2027-02-01"), NOW, 1)).toBe(false);
  });
});

// ── 配送方法ベースの送料（2026-11-29）──
import { calcShippingByMethod, rateForMethod, type MethodRate } from "../ec-core";

const RATES: MethodRate[] = [
  // 宅配便
  { shippingMethodId: "m_normal", prefecture: null, fee: 800, freeThreshold: 10_000 },
  { shippingMethodId: "m_normal", prefecture: "沖縄県", fee: 2_000, freeThreshold: null },
  // クール便
  { shippingMethodId: "m_cool", prefecture: null, fee: 1_200, freeThreshold: null },
  // 路線便は沖縄の設定だけ（全国一律なし）
  { shippingMethodId: "m_route", prefecture: "愛知県", fee: 5_000, freeThreshold: null },
];

describe("rateForMethod", () => {
  it("都道府県の指定を優先する", () => {
    expect(rateForMethod(RATES, "m_normal", "沖縄県", 1_000)).toBe(2_000);
  });
  it("無ければ全国一律", () => {
    expect(rateForMethod(RATES, "m_normal", "愛知県", 1_000)).toBe(800);
  });
  it("送料無料ラインを超えたら0円", () => {
    expect(rateForMethod(RATES, "m_normal", "愛知県", 10_000)).toBe(0);
  });
  it("無料ラインの設定が無い便は、いくら買っても有料", () => {
    expect(rateForMethod(RATES, "m_cool", "愛知県", 999_999)).toBe(1_200);
  });
  it("設定の無い地域は null（0円にしない）", () => {
    expect(rateForMethod(RATES, "m_route", "東京都", 1_000)).toBeNull();
  });
});

describe("calcShippingByMethod：計算方法を出店者が選ぶ", () => {
  const mixed = [
    { shippingMethodId: "m_normal", subtotal: 3_000 },
    { shippingMethodId: "m_cool", subtotal: 4_000 },
  ];

  it("highest＝一番高い送料でまとめて発送（STORESの既定）", () => {
    const r = calcShippingByMethod(mixed, RATES, "愛知県", "highest");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.fee).toBe(1_200); // 800 と 1200 の高いほう
  });

  it("sum＝配送方法ごとに合算（別便で出す店）", () => {
    const r = calcShippingByMethod(mixed, RATES, "愛知県", "sum");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.fee).toBe(2_000); // 800 + 1200
  });

  it("送料無料は**その配送方法ぶんの小計**で判定する", () => {
    // 常温だけで1万円 → 常温は無料。クールは有料のまま
    const r = calcShippingByMethod(
      [{ shippingMethodId: "m_normal", subtotal: 10_000 }, { shippingMethodId: "m_cool", subtotal: 500 }],
      RATES, "愛知県", "sum"
    );
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.fee).toBe(1_200);
  });

  it("別便の商品を足して無料にはできない", () => {
    // 合計1万円でも、常温ぶんは5,000円なので無料にならない
    const r = calcShippingByMethod(
      [{ shippingMethodId: "m_normal", subtotal: 5_000 }, { shippingMethodId: "m_cool", subtotal: 5_000 }],
      RATES, "愛知県", "sum"
    );
    if (r.ok) expect(r.fee).toBe(800 + 1_200);
  });

  it("1つでも送れない地域があれば、注文させない", () => {
    const r = calcShippingByMethod(
      [{ shippingMethodId: "m_normal", subtotal: 1_000 }, { shippingMethodId: "m_route", subtotal: 1_000 }],
      RATES, "東京都", "highest"
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain("東京都");
  });

  it("カートが空なら0円", () => {
    const r = calcShippingByMethod([], RATES, "愛知県", "highest");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.fee).toBe(0);
  });
});

// ── 値引きの税率按分（2026-11-29）─────────────────────────
describe("allocateByTaxRate（値引きを税率ごとに按分）", () => {
  it("⚠️ 按分の合計は、必ず値引き額とぴったり一致する（1円もずらさない）", () => {
    const items = [
      { lineTotal: 3333, taxRate: 8 },
      { lineTotal: 6667, taxRate: 10 },
    ];
    for (const off of [1, 7, 333, 1000, 3333, 9999]) {
      const m = allocateByTaxRate(items, off);
      expect([...m.values()].reduce((a, b) => a + b, 0)).toBe(off);
    }
  });

  it("税率が1つなら全部そこに乗る", () => {
    const m = allocateByTaxRate([{ lineTotal: 5000, taxRate: 8 }], 1200);
    expect(m.get(8)).toBe(1200);
  });

  it("値引きが対象額を超えても、対象額までしか引かない", () => {
    const m = allocateByTaxRate([{ lineTotal: 1000, taxRate: 8 }], 99999);
    expect(m.get(8)).toBe(1000);
  });

  it("値引き0なら空", () => {
    expect(allocateByTaxRate([{ lineTotal: 1000, taxRate: 8 }], 0).size).toBe(0);
  });

  it("⚠️ 8%と10%が混ざった領収書で、値引き後も税額が税率ごとに正しく出る", () => {
    const r = buildReceipt({
      items: [
        { lineTotal: 10800, taxRate: 8 }, // 食品
        { lineTotal: 11000, taxRate: 10 }, // 雑貨
      ],
      shippingFee: 880,
      buyerFeeAmount: 1090,
      discountAmount: 2000,
    });
    // 合計＝21800 − 2000 ＋ 880 ＋ 1090
    expect(r.total).toBe(21770);
    // 税率ごとの区分が残っていること（インボイスの要件）
    expect(r.buckets.map((b) => b.taxRate).sort((a, b) => a - b)).toEqual([8, 10]);
    for (const b of r.buckets) {
      expect(b.excludingTax + b.tax).toBe(b.includingTax);
    }
    expect(r.buckets.reduce((s, b) => s + b.includingTax, 0)).toBe(r.total);
  });

  it("値引きを渡さない従来の呼び方でも壊れない", () => {
    const r = buildReceipt({
      items: [{ lineTotal: 10800, taxRate: 8 }],
      shippingFee: 0,
      buyerFeeAmount: 0,
    });
    expect(r.total).toBe(10800);
  });
});

// ── 小売と卸の二本立て（2026-11-29）─────────────────────────
describe("小売（マルシェ）と卸", () => {
  const both = { ecPrice: 1000, ecWholesalePrice: 700, ecMinQuantity: 10 };
  const retailOnly = { ecPrice: 1000, ecWholesalePrice: null, ecMinQuantity: null };
  const wholesaleOnly = { ecPrice: null, ecWholesalePrice: 700, ecMinQuantity: 20 };

  it("モードごとに単価が切り替わる", () => {
    expect(unitPriceFor(both, "retail")).toBe(1000);
    expect(unitPriceFor(both, "wholesale")).toBe(700);
  });

  it("⚠️ 承認されていない人は、卸価格が入っていても卸で買えない", () => {
    expect(canBuyIn(both, "wholesale", false)).toBe(false);
    expect(canBuyIn(both, "wholesale", true)).toBe(true);
  });

  it("⚠️ 承認されていても、卸価格が無い商品は卸で買えない（小売価格を卸値にしない）", () => {
    expect(canBuyIn(retailOnly, "wholesale", true)).toBe(false);
  });

  it("卸専用の商品はマルシェに出ない", () => {
    expect(canBuyIn(wholesaleOnly, "retail", true)).toBe(false);
    expect(unitPriceFor(wholesaleOnly, "retail")).toBeNull();
  });

  it("価格が0や未設定なら買えない", () => {
    expect(unitPriceFor({ ecPrice: 0, ecWholesalePrice: null, ecMinQuantity: null }, "retail")).toBeNull();
  });

  it("最小ロットは卸のときだけ効く", () => {
    expect(minQuantityFor(both, "retail")).toBe(1);
    expect(minQuantityFor(both, "wholesale")).toBe(10);
    expect(minQuantityFor(retailOnly, "wholesale")).toBe(1);
  });

  it("⚠️ 卸価格を見せてよいのは承認済みの人だけ", () => {
    expect(canSeeWholesalePrice(false)).toBe(false);
    expect(canSeeWholesalePrice(true)).toBe(true);
  });

  it("卸の割安率を出す。小売より高い・同じなら出さない", () => {
    expect(wholesaleDiscountPercent(both)).toBe(30);
    expect(wholesaleDiscountPercent(retailOnly)).toBeNull();
    expect(wholesaleDiscountPercent({ ecPrice: 700, ecWholesalePrice: 700, ecMinQuantity: null })).toBeNull();
    expect(wholesaleDiscountPercent({ ecPrice: 700, ecWholesalePrice: 900, ecMinQuantity: null })).toBeNull();
  });
});
