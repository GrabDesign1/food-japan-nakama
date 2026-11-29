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

// ── 氏名の分割（Stripeへの事前入力。2026-11-29）──
import { splitJapaneseName } from "../shop-onboarding";

describe("splitJapaneseName", () => {
  it("半角スペースで分ける", () => {
    expect(splitJapaneseName("梅原 卓也")).toEqual({ last: "梅原", first: "卓也" });
  });
  it("全角スペースでも分ける", () => {
    expect(splitJapaneseName("梅原　卓也")).toEqual({ last: "梅原", first: "卓也" });
  });
  it("区切りが無ければ全部を姓にする（勝手に切らない）", () => {
    expect(splitJapaneseName("梅原卓也")).toEqual({ last: "梅原卓也", first: "" });
  });
  it("前後と連続のスペースを吸収する", () => {
    expect(splitJapaneseName("  梅原   卓也  ")).toEqual({ last: "梅原", first: "卓也" });
  });
  it("ミドルネームがあれば2つ目以降はすべて名にする", () => {
    expect(splitJapaneseName("John Michael Smith")).toEqual({ last: "John", first: "Michael Smith" });
  });
  it("空なら空を返す", () => {
    expect(splitJapaneseName("   ")).toEqual({ last: "", first: "" });
  });
});

// ── 電話番号のE.164化（Stripeへの事前入力。2026-11-29）──
import { toE164JP } from "../shop-onboarding";

describe("toE164JP", () => {
  it("固定電話（10桁）を直す", () => {
    expect(toE164JP("0577-00-0000")).toBe("+81577000000");
    expect(toE164JP("03-6825-3901")).toBe("+81368253901");
    expect(toE164JP("0368253901")).toBe("+81368253901");
  });
  it("携帯（11桁）を直す", () => {
    expect(toE164JP("090-1234-5678")).toBe("+819012345678");
  });
  it("全角・空白・括弧を吸収する", () => {
    expect(toE164JP("０３－６８２５－３９０１")).toBe("+81368253901");
    expect(toE164JP("03 (6825) 3901")).toBe("+81368253901");
  });
  it("すでに +81 ならそのまま通す", () => {
    expect(toE164JP("+81368253901")).toBe("+81368253901");
  });
  it("桁が合わなければ null（送らない）", () => {
    expect(toE164JP("123")).toBeNull();
    expect(toE164JP("0577-00-00000000")).toBeNull();
    expect(toE164JP("3685253901")).toBeNull();   // 先頭0なし
    expect(toE164JP("+815770000000")).toBeNull(); // 桁あふれ（実際に落ちた値）
  });
  it("日本以外は扱わない", () => {
    expect(toE164JP("+1-415-555-0100")).toBeNull();
  });
  it("空なら null", () => {
    expect(toE164JP(null)).toBeNull();
    expect(toE164JP("")).toBeNull();
    expect(toE164JP("   ")).toBeNull();
  });
});

// ── ひらがな→カタカナ（Stripeの *_name_kana はカタカナ必須。2026-11-29）──
import { toKatakana } from "../shop-onboarding";

describe("toKatakana", () => {
  it("ひらがなをカタカナにする", () => {
    expect(toKatakana("うめはら たくや")).toBe("ウメハラ タクヤ");
  });
  it("すでにカタカナならそのまま", () => {
    expect(toKatakana("ウメハラ")).toBe("ウメハラ");
  });
  it("漢字・英数字は触らない", () => {
    expect(toKatakana("梅原 Taro 123")).toBe("梅原 Taro 123");
  });
  it("小書き文字も変換する", () => {
    expect(toKatakana("きゃっ")).toBe("キャッ");
  });
});

// ── カード明細の接頭辞（2026-11-29）──
import { toStatementPrefix } from "../shop-onboarding";

describe("toStatementPrefix", () => {
  it("slugから英数字だけ取り出して大文字にする", () => {
    expect(toStatementPrefix("hida-beef-farm")).toBe("HIDABEEFFA"); // 10文字で切る
    expect(toStatementPrefix("hidagyu")).toBe("HIDAGYU");
  });
  it("10文字で切る（Stripeの上限）", () => {
    expect(toStatementPrefix("abcdefghijklmnop").length).toBe(10);
  });
  it("短すぎる・英字が無いときは既定値にする", () => {
    expect(toStatementPrefix("a")).toBe("NAKAMA");
    expect(toStatementPrefix("12345")).toBe("NAKAMA");
    expect(toStatementPrefix("")).toBe("NAKAMA");
  });
  it("記号は落とす（Stripeが受け付けない）", () => {
    expect(toStatementPrefix("hida_gyu.farm")).toBe("HIDAGYUFAR");
  });
  it("2文字以上あればそのまま使う", () => {
    expect(toStatementPrefix("ab")).toBe("AB");
  });
});
