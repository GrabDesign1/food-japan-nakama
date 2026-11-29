import { describe, it, expect } from "vitest";
import {
  calcOrderAmounts,
  resolveShippingFee,
  checkPurchasable,
  generateOrderCode,
  formatRate,
  FEE_PLAN_STANDARD,
  FEE_PLAN_WHOLESALE,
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
