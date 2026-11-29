import { describe, it, expect } from "vitest";
import {
  evaluateTrust,
  checkOrderAmountLimit,
  NEW_SHOP_PAYOUT_DELAY_DAYS,
  TRUSTED_PAYOUT_DELAY_DAYS,
  NEW_SHOP_MAX_ORDER_AMOUNT,
} from "../shop-risk";

const NOW = new Date("2026-11-29T00:00:00+09:00");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

describe("evaluateTrust", () => {
  it("出店したばかりの店は、14日据え置き・30万円まで", () => {
    const r = evaluateTrust({ completedOrders: 0, firstPaidAt: null, troubledOrders: 0, trustedAt: null }, NOW);
    expect(r.trusted).toBe(false);
    expect(r.payoutDelayDays).toBe(NEW_SHOP_PAYOUT_DELAY_DAYS);
    expect(r.maxOrderAmount).toBe(NEW_SHOP_MAX_ORDER_AMOUNT);
  });

  it("5件かつ30日を満たすと、制限が外れる", () => {
    const r = evaluateTrust({ completedOrders: 5, firstPaidAt: daysAgo(30), troubledOrders: 0, trustedAt: null }, NOW);
    expect(r.trusted).toBe(true);
    expect(r.payoutDelayDays).toBe(TRUSTED_PAYOUT_DELAY_DAYS);
    expect(r.maxOrderAmount).toBeNull();
  });

  it("件数が足りなければ外れない", () => {
    const r = evaluateTrust({ completedOrders: 4, firstPaidAt: daysAgo(90), troubledOrders: 0, trustedAt: null }, NOW);
    expect(r.trusted).toBe(false);
    expect(r.reason).toContain("あと1件");
  });

  it("日数が足りなければ外れない", () => {
    const r = evaluateTrust({ completedOrders: 20, firstPaidAt: daysAgo(10), troubledOrders: 0, trustedAt: null }, NOW);
    expect(r.trusted).toBe(false);
    expect(r.reason).toContain("30日");
  });

  it("返金・チャージバックがあれば、条件を満たしていても自動では外さない", () => {
    const r = evaluateTrust({ completedOrders: 50, firstPaidAt: daysAgo(365), troubledOrders: 1, trustedAt: null }, NOW);
    expect(r.trusted).toBe(false);
    expect(r.maxOrderAmount).toBe(NEW_SHOP_MAX_ORDER_AMOUNT);
    expect(r.reason).toContain("事務局");
  });

  it("事務局が手で確認した店は、何があっても制限なし", () => {
    const r = evaluateTrust(
      { completedOrders: 0, firstPaidAt: null, troubledOrders: 3, trustedAt: daysAgo(1) },
      NOW
    );
    expect(r.trusted).toBe(true);
    expect(r.maxOrderAmount).toBeNull();
    expect(r.payoutDelayDays).toBe(TRUSTED_PAYOUT_DELAY_DAYS);
  });

  it("据え置き日数は、日本のStripeの最短（4日）を下回らない", () => {
    for (const t of [true, false]) {
      const r = evaluateTrust(
        { completedOrders: 99, firstPaidAt: daysAgo(999), troubledOrders: 0, trustedAt: t ? NOW : null },
        NOW
      );
      expect(r.payoutDelayDays).toBeGreaterThanOrEqual(4);
    }
  });
});

describe("checkOrderAmountLimit", () => {
  it("上限なしなら、いくらでも通る", () => {
    expect(checkOrderAmountLimit(99_999_999, null).ok).toBe(true);
  });
  it("ちょうど上限は通る", () => {
    expect(checkOrderAmountLimit(300_000, 300_000).ok).toBe(true);
  });
  it("1円でも超えたら断る", () => {
    const r = checkOrderAmountLimit(300_001, 300_000);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain("300,000円");
  });
  it("既定の上限は30万円", () => {
    expect(NEW_SHOP_MAX_ORDER_AMOUNT).toBe(300_000);
  });
});
