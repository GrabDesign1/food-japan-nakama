import { describe, it, expect } from "vitest";
import { fillTemplate, SEGMENTS, leftoverTags } from "../mail-segment-core";

describe("差し込み", () => {
  it("会社名・担当者名が入る", () => {
    const r = fillTemplate("{{会社名}} {{担当者名}} 様", { memberName: "株式会社A", personName: "山田" });
    expect(r).toBe("株式会社A 山田 様");
  });

  it("⚠️ 空のときにテンプレートの地を出さない（一斉送信だと分かると読まれない）", () => {
    const r = fillTemplate("{{会社名}} {{担当者名}} 様", { memberName: "", personName: "" });
    expect(r).toBe("貴社 ご担当者 様");
    expect(r).not.toContain("{{");
  });

  it("同じタグが何度出ても全部置き換わる", () => {
    const r = fillTemplate("{{会社名}}・{{会社名}}", { memberName: "A社", personName: "" });
    expect(r).toBe("A社・A社");
  });

  it("タグが無い本文はそのまま", () => {
    expect(fillTemplate("こんにちは", { memberName: "A", personName: "B" })).toBe("こんにちは");
  });
});

describe("セグメントの定義", () => {
  it("キーが重複していない", () => {
    const keys = SEGMENTS.map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it("全部に説明がある（押す前に誰に届くか分かるように）", () => {
    for (const s of SEGMENTS) expect(s.hint.length).toBeGreaterThan(0);
  });
});

describe("差し込みタグの消し忘れ", () => {
  it("知らないタグが残っていたら教える（{{値段}} など）", () => {
    expect(leftoverTags("{{会社名}} {{値段}} {{担当者名}}")).toEqual(["{{値段}}"]);
  });
  it("正しいタグだけなら空", () => {
    expect(leftoverTags("{{会社名}}{{担当者名}}")).toEqual([]);
  });
});
