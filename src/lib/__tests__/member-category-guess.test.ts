/**
 * 会員種別の推定（2026-12-01）。
 *
 * ⚠️ ここが返すのは「下書き」。事務局が画面で確認して確定する。
 *    だからテストで守るのは **当てる精度より「嘘をつかないこと」**：
 *    - 選択肢に実在しない値を返さない
 *    - 迷ったら null を返す（当てずっぽうで埋めない）
 *    - 根拠（why）を必ず付ける
 */
import { describe, expect, it } from "vitest";
import { guessMemberCategory, isValidCategoryL1 } from "@/lib/member-category-guess";
import { CATEGORY_L1, l2Options } from "@/lib/member-taxonomy";

const g = (name: string, extra: Partial<Parameters<typeof guessMemberCategory>[0]> = {}) =>
  guessMemberCategory({ name, ...extra });

describe("⚠️ 嘘をつかない", () => {
  it("返す大分類は、必ず選択肢に実在する", () => {
    const names = ["宮崎市役所", "カンロ株式会社", "株式会社紀ノ國屋", "かわむら農園",
      "宮崎大学", "アル・ケッチャーノ", "株式会社ベアレン醸造所", "名も無い会社"];
    for (const n of names) {
      const r = g(n);
      if (r.l1 !== null) expect(CATEGORY_L1).toContain(r.l1);
    }
  });

  it("返す細分類は、必ずその大分類の選択肢に実在する", () => {
    for (const n of ["宮崎市役所", "株式会社紀ノ國屋", "かわむら農園", "株式会社ベアレン醸造所", "宮崎大学"]) {
      const r = g(n);
      if (r.l1 && r.l2) expect(l2Options(r.l1)).toContain(r.l2);
    }
  });

  it("⚠️ 手がかりが無ければ null。当てずっぽうで埋めない", () => {
    const r = g("株式会社SUN");
    expect(r.l1).toBeNull();
    expect(r.why).toBe("手がかりなし");
  });

  it("会社名が空なら null", () => {
    expect(g("").l1).toBeNull();
    expect(guessMemberCategory({ name: null }).l1).toBeNull();
  });

  it("どの答えにも根拠が付く", () => {
    for (const n of ["宮崎市役所", "カンロ株式会社", "謎の会社"]) {
      expect(g(n).why.length).toBeGreaterThan(0);
    }
  });
});

describe("実際の名簿で当てたいもの", () => {
  it("行政はドメインでも社名でも当たる", () => {
    expect(g("宮崎市", { emailDomain: "g.city.miyazaki.miyazaki.jp" }).l1).toBe("行政");
    expect(g("東海農政局経営・事業支援部", { emailDomain: "maff.go.jp" }).l1).toBe("行政");
    expect(g("延岡市役所観光戦略課").l1).toBe("行政");
  });

  it("肩書が「バイヤー」なら小売", () => {
    const r = g("株式会社紀ノ國屋", { contactRole: "精肉・加工肉バイヤー" });
    expect(r.l1).toBe("流通・小売");
    expect(r.why).toContain("肩書");
  });

  it("肩書が「シェフ」なら飲食", () => {
    expect(g("レストラン　Vif", { contactRole: "シェフ" }).l1).toBe("飲食・ホテル");
  });

  it("酒・ビール・ワインは食品メーカー", () => {
    expect(g("株式会社ベアレン醸造所").l1).toBe("食品メーカー");
    expect(g("株式会社 都農ワイン").l2).toBe("酒造・飲料");
    expect(g("宮崎ひでじビール株式会社").l2).toBe("酒造・飲料");
  });

  it("農園・ファームは生産者", () => {
    expect(g("かわむら農園").l1).toBe("生産者");
    expect(g("いけいけファーム株式会社").l1).toBe("生産者");
    expect(g("株式会社加藤えのき").l1).toBe("生産者");
  });

  it("⚠️ 「清園芸農園」をお茶にしない（園芸農園を茶の語に入れていた不具合）", () => {
    const r = g("清園芸農園");
    expect(r.l1).toBe("生産者");
    expect(r.l2).not.toBe("お茶");
  });

  it("大学・高専は支援・その他", () => {
    expect(g("宮崎大学農学部").l2).toBe("大学");
    expect(g("都城工業高等専門学校").l2).toBe("大学");
  });

  it("⚠️ 短い語を単語の中で拾わない（「ＩＴ」が c-IT-yCamp に当たっていた）", () => {
    expect(g("CityCamp株式会社").l1).toBeNull();
  });

  it("全角の社名でも取りこぼさない", () => {
    expect(g("株式会社ＵＮＣＯＶＥＲ　ＴＲＵＴＨ").l1).toBeNull(); // 手がかり無しでよい
    expect(g("ＪＡ宮崎").l1).toBe("行政");
  });
});

describe("いま入っている値が正しいかの判定", () => {
  it("⚠️ 「その他」は選択肢に無いので false（204社がこれだった）", () => {
    expect(isValidCategoryL1("その他")).toBe(false);
  });
  it("「支援・その他」は選択肢にあるので true", () => {
    expect(isValidCategoryL1("支援・その他")).toBe(true);
  });
  it("空・null は false", () => {
    expect(isValidCategoryL1("")).toBe(false);
    expect(isValidCategoryL1(null)).toBe(false);
  });
});
