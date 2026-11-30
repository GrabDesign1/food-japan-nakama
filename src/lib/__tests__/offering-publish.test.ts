/**
 * 公開の必須条件（2026-12-01 に 売りたて14項目 → 3項目 へ変更）。
 *
 * ⚠️ ここを間違えると「1件も公開できない」か「空っぽの案件が並ぶ」のどちらかになる。
 *    実際、14項目のときは承認会員217社で公開3件だった。
 */
import { describe, expect, it } from "vitest";
import {
  missingForPublish,
  recommendedMissingForGive,
  recommendedMissingForWant,
  type PublishCheckInput,
} from "@/lib/offering-publish";

const 未来 = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
const 過去 = new Date(Date.now() - 24 * 60 * 60 * 1000);

/** 何も書いていない「売りたい（食材・原料）」 */
const 空: PublishCheckInput = {
  direction: "GIVE", category: "食材・原料", title: "",
  area: null, amountValue: null, amountText: null,
  priceType: null, priceAmount: null, priceUnit: null, minOrderText: null,
  itemCondition: null, storageType: null, shelfLifeText: null,
  specification: null, supplyFrequency: null, deliveryMethods: [],
  applicationDeadline: null, description: null,
  featureDiff: null, usageIdeas: null, desiredPartner: null,
};
/** 3項目だけ埋めた最小の「売りたい」 */
const 最小: PublishCheckInput = {
  ...空, title: "宮崎のピーマン", description: "ハウス栽培のピーマンです。",
  priceType: "negotiable",
};

describe("売りたて（GIVE）の公開", () => {
  it("タイトル・説明・希望価格の3つが揃えば公開できる", () => {
    expect(missingForPublish(最小)).toEqual([]);
  });

  it("3つ揃っていなければ、その3つだけを返す（14項目を突きつけない）", () => {
    expect(missingForPublish(空)).toEqual([
      "募集タイトル",
      "この商品・原料について（詳細説明）",
      "希望価格",
    ]);
  });

  it("⚠️ 募集期限は必須ではないが、過去の日付なら止める", () => {
    expect(missingForPublish({ ...最小, applicationDeadline: 未来 })).toEqual([]);
    expect(missingForPublish({ ...最小, applicationDeadline: 過去 })).toEqual([
      "募集期限（過去の日付です）",
    ]);
  });

  it("価格を「固定」にしたなら、金額と単位は要る（選んだのに空は誤り）", () => {
    const 固定 = { ...最小, priceType: "fixed" as const };
    expect(missingForPublish(固定)).toEqual(["価格の金額と単位"]);
    expect(missingForPublish({ ...固定, priceAmount: 500, priceUnit: "kg" })).toEqual([]);
  });
});

describe("公開の必須から外した項目は、警告として残っている", () => {
  it("⚠️ 捨てていない。11項目が recommended に出る", () => {
    const rec = recommendedMissingForGive(最小);
    for (const k of [
      "他の商品との違い・特徴", "おすすめの使い方・売り場", "希望する相手", "募集期限",
      "提供可能量", "最小取引量", "保存状態", "賞味・取扱期限", "品質・規格", "提供頻度",
    ]) {
      expect(rec).toContain(k);
    }
  });

  it("警告が出ても、公開そのものは止まらない", () => {
    expect(recommendedMissingForGive(最小).length).toBeGreaterThan(0);
    expect(missingForPublish(最小)).toEqual([]);
  });

  it("書けば警告から消える", () => {
    const 埋めた = { ...最小, featureDiff: "糖度が高い", applicationDeadline: 未来 };
    expect(recommendedMissingForGive(埋めた)).not.toContain("他の商品との違い・特徴");
    expect(recommendedMissingForGive(埋めた)).not.toContain("募集期限");
  });

  it("探している（WANT）には売り手向けの警告を出さない", () => {
    expect(recommendedMissingForGive({ ...最小, direction: "WANT" })).toEqual([]);
  });
});

describe("探している（WANT）の公開は、これまでどおり3項目", () => {
  it("タイトル・募集タイプ・使用目的", () => {
    expect(missingForPublish({ ...空, direction: "WANT" })).toEqual([
      "募集タイトル",
      "募集タイプ（何を探していますか）",
      "使用目的・販売先",
    ]);
  });

  it("揃えば公開できる", () => {
    expect(
      missingForPublish({
        ...空, direction: "WANT", title: "ピーマンを探しています",
        seekingType: "商品", usageContext: "総菜に使います",
      })
    ).toEqual([]);
  });

  it("売りたい（GIVE）には買い手向けの警告を出さない", () => {
    expect(recommendedMissingForWant(最小)).toEqual([]);
  });
});
