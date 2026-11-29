import { describe, it, expect } from "vitest";
import {
  MARCHE_CATEGORIES,
  marcheCategoryLabel,
  guessMarcheCategory,
} from "../marche-taxonomy";

describe("マルシェの売り場", () => {
  it("キーが重複していない", () => {
    const keys = MARCHE_CATEGORIES.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("未設定は「その他」と表示する", () => {
    expect(marcheCategoryLabel(null)).toBe("その他");
    expect(marcheCategoryLabel("nope")).toBe("その他");
    expect(marcheCategoryLabel("vegetable")).toBe("野菜");
  });
});

describe("売り場の推測（初期値を埋めるためだけのもの）", () => {
  it.each([
    ["飛騨牛 サーロイン 500g", "meat"],
    ["平飼いたまご 20個", "meat"],
    ["完熟マンゴー 2玉", "fruit"],
    ["新米 コシヒカリ 5kg", "rice"],
    ["天然醸造 味噌 1kg", "seasoning"],
    ["山廃仕込 日本酒 720ml", "sake"],
    ["有機栽培 煎茶", "drink"],
    ["のどぐろ 干物セット", "seafood"],
    ["牧場の牛乳 1L", "dairy"],
    ["季節の野菜セット", "vegetable"],
  ])("「%s」→ %s", (title, key) => {
    expect(guessMarcheCategory(title)).toBe(key);
  });

  it("⚠️ 分からないものは null を返す。勝手に野菜売り場へ入れない", () => {
    expect(guessMarcheCategory("おまかせ便 Aセット")).toBeNull();
    expect(guessMarcheCategory("おまかせ便", "食材・原料")).toBeNull();
  });

  it("台帳が食材以外なら加工品に寄せる", () => {
    expect(guessMarcheCategory("なにかの商品", "技術・ノウハウ")).toBe("processed");
  });

  it("⚠️ お酒がお茶や菓子に取られない（判定の順序）", () => {
    expect(guessMarcheCategory("酒粕クッキー")).toBe("sake");
    expect(guessMarcheCategory("クラフトビール 6本")).toBe("sake");
  });
});
