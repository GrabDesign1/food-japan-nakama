import { describe, it, expect } from "vitest";
import {
  applyDiscounts,
  checkCoupon,
  pickVolumeDiscount,
  normalizeCouponCode,
  generateCouponCode,
  type DiscountRule,
  type DiscountLine,
} from "../discount-core";
import { calcOrderAmounts } from "../ec-core";

const NOW = new Date("2026-11-29T12:00:00+09:00");

function rule(p: Partial<DiscountRule>): DiscountRule {
  return {
    id: "d1",
    kind: "coupon",
    name: "テスト",
    code: null,
    isActive: true,
    valueType: "percent",
    value: 10,
    minQuantity: null,
    minSubtotal: null,
    maxRedemptions: null,
    oncePerMember: false,
    redeemedCount: 0,
    startsAt: null,
    endsAt: null,
    offeringIds: [],
    ...p,
  };
}

const lines: DiscountLine[] = [
  { offeringId: "a", quantity: 3, lineTotal: 3000 },
  { offeringId: "b", quantity: 2, lineTotal: 4000 },
];

describe("まとめて割（volume）", () => {
  it("個数が足りなければ当たらない", () => {
    const r = rule({ kind: "volume", minQuantity: 10, value: 20 });
    expect(pickVolumeDiscount([r], lines, NOW)).toBeNull();
  });

  it("個数が足りれば率で引く（対象は全アイテム＝合計7000円の20%）", () => {
    const r = rule({ kind: "volume", minQuantity: 5, value: 20 });
    expect(pickVolumeDiscount([r], lines, NOW)?.amountOff).toBe(1400);
  });

  it("対象アイテムを指定すると、その行だけが対象になる", () => {
    const r = rule({ kind: "volume", minQuantity: 3, value: 10, offeringIds: ["a"] });
    // a の 3000円 の 10% ＝ 300円。b の 4000円 は対象外。
    expect(pickVolumeDiscount([r], lines, NOW)?.amountOff).toBe(300);
  });

  it("⚠️ 複数当たっても重ねず、一番お得な1つだけを使う", () => {
    const r3 = rule({ id: "v3", kind: "volume", minQuantity: 3, value: 10 });
    const r5 = rule({ id: "v5", kind: "volume", minQuantity: 5, value: 15 });
    const got = pickVolumeDiscount([r3, r5], lines, NOW);
    expect(got?.id).toBe("v5");
    expect(got?.amountOff).toBe(1050); // 7000の15%。10%+15%の25%にはならない
  });

  it("期間外は当たらない", () => {
    const r = rule({
      kind: "volume",
      minQuantity: 1,
      value: 50,
      endsAt: new Date("2026-11-01T00:00:00+09:00"),
    });
    expect(pickVolumeDiscount([r], lines, NOW)).toBeNull();
  });

  it("無効にしたルールは当たらない", () => {
    const r = rule({ kind: "volume", minQuantity: 1, value: 50, isActive: false });
    expect(pickVolumeDiscount([r], lines, NOW)).toBeNull();
  });
});

describe("クーポン", () => {
  it("存在しないコードは見つからないと返す", () => {
    const r = checkCoupon(null, 5000, NOW, { memberUsedCount: 0 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("見つかりません");
  });

  it("期限切れは理由を返す", () => {
    const r = checkCoupon(
      rule({ code: "ABC", endsAt: new Date("2026-11-01T00:00:00+09:00") }),
      5000,
      NOW,
      { memberUsedCount: 0 }
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("期限");
  });

  it("発行数の上限に達していたら断る", () => {
    const r = checkCoupon(
      rule({ code: "ABC", maxRedemptions: 10, redeemedCount: 10 }),
      5000,
      NOW,
      { memberUsedCount: 0 }
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("上限");
  });

  it("1人1回のクーポンを2回使おうとしたら断る", () => {
    const r = checkCoupon(rule({ code: "ABC", oncePerMember: true }), 5000, NOW, {
      memberUsedCount: 1,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("1回");
  });

  it("最低購入額に届かなければ、いくら必要かを返す", () => {
    const r = checkCoupon(rule({ code: "ABC", minSubtotal: 10000 }), 5000, NOW, {
      memberUsedCount: 0,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("10,000円以上");
  });

  it("円引きは対象額を超えない", () => {
    const r = checkCoupon(
      rule({ code: "ABC", valueType: "amount", value: 99999 }),
      5000,
      NOW,
      { memberUsedCount: 0 }
    );
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.applied.amountOff).toBe(5000); // マイナスにしない
  });

  it("送料無料クーポンは小計を引かない", () => {
    const r = checkCoupon(rule({ code: "ABC", valueType: "free_shipping" }), 5000, NOW, {
      memberUsedCount: 0,
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.applied.amountOff).toBe(0);
      expect(r.applied.freeShipping).toBe(true);
    }
  });
});

describe("まとめて割とクーポンの組み合わせ", () => {
  it("⚠️ まとめ割を先に引き、クーポンはその残りにかかる", () => {
    const rules = [
      rule({ id: "v", kind: "volume", minQuantity: 5, value: 20 }), // 7000 → -1400
      rule({ id: "c", kind: "coupon", code: "SALE", value: 10 }), // 5600 → -560
    ];
    const r = applyDiscounts(7000, lines, rules, { couponCode: "sale", now: NOW });
    expect(r.amountOff).toBe(1960);
    expect(r.subtotal).toBe(5040);
    expect(r.applied.map((a) => a.kind)).toEqual(["volume", "coupon"]);
  });

  it("コードが間違っていても、まとめ割は残り、理由だけ返る", () => {
    const rules = [rule({ id: "v", kind: "volume", minQuantity: 5, value: 20 })];
    const r = applyDiscounts(7000, lines, rules, { couponCode: "NOPE", now: NOW });
    expect(r.subtotal).toBe(5600);
    expect(r.couponError).toContain("見つかりません");
  });

  it("小文字やハイフン混じりのコードでも通る", () => {
    const rules = [rule({ id: "c", kind: "coupon", code: "SALE10", value: 10 })];
    const r = applyDiscounts(7000, lines, rules, { couponCode: " sale10 ", now: NOW });
    expect(r.amountOff).toBe(700);
  });

  it("ルールが無ければ素通り", () => {
    const r = applyDiscounts(7000, lines, [], { now: NOW });
    expect(r.subtotal).toBe(7000);
    expect(r.amountOff).toBe(0);
    expect(r.freeShipping).toBe(false);
  });
});

describe("⚠️ 割引しても金額の恒等式が壊れない", () => {
  it("払う額＝出店者の取り分＋NAKAMAの取り分、が割引後も成り立つ", () => {
    const rules = [
      rule({ id: "v", kind: "volume", minQuantity: 5, value: 20 }),
      rule({ id: "c", kind: "coupon", code: "SALE", valueType: "amount", value: 333 }),
    ];
    const d = applyDiscounts(7000, lines, rules, { couponCode: "SALE", now: NOW });
    const a = calcOrderAmounts(d.subtotal, d.freeShipping ? 0 : 800, {
      buyerFeeRate: 500,
      sellerFeeRate: 1500,
    });
    expect(a.payoutAmount + a.feeAmount).toBe(a.chargeAmount);
    // 手数料は「割引後」にかかっている
    expect(a.buyerFeeAmount).toBe(Math.floor((d.subtotal * 500) / 10000));
  });

  it("送料無料クーポンが当たると送料が0で計算される", () => {
    const rules = [rule({ id: "c", kind: "coupon", code: "FREE", valueType: "free_shipping" })];
    const d = applyDiscounts(7000, lines, rules, { couponCode: "FREE", now: NOW });
    expect(d.freeShipping).toBe(true);
    const a = calcOrderAmounts(d.subtotal, d.freeShipping ? 0 : 800, {
      buyerFeeRate: 500,
      sellerFeeRate: 1500,
    });
    expect(a.shippingFee).toBe(0);
    expect(a.payoutAmount + a.feeAmount).toBe(a.chargeAmount);
  });
});

describe("コードの扱い", () => {
  it("記号と小文字を落として大文字英数字にする", () => {
    expect(normalizeCouponCode(" sale-10! ")).toBe("SALE10");
  });

  it("24文字を超えない", () => {
    expect(normalizeCouponCode("A".repeat(50)).length).toBe(24);
  });

  it("⚠️ 自動生成コードに紛らわしい文字（O/0/I/1/L）を使わない", () => {
    let seed = 0;
    const rand = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    for (let i = 0; i < 200; i++) {
      expect(generateCouponCode(rand)).not.toMatch(/[O0I1L]/);
    }
    expect(generateCouponCode(rand).length).toBe(8);
  });
});
