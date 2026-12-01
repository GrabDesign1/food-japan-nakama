import { describe, it, expect } from "vitest";
import { atena, subject, body, compose, SUBJECT_MAX, MIYAZAKI } from "@/lib/outreach-compose-attendee";

const came = { email: "a@example.com", name: "松下亮子", company: "ハッピーエイジングプロジェクト", role: "代表理事", came: true };
const noShow = { email: "b@example.com", name: "井上雄彦", company: "", role: "1級フードアナリスト", came: false };

describe("宛名", () => {
  it("会社名とお名前が揃っていれば2行にする", () => {
    expect(atena(came)).toBe("ハッピーエイジングプロジェクト\n松下亮子 様");
  });
  it("会社名が無ければお名前だけ", () => {
    expect(atena(noShow)).toBe("井上雄彦 様");
  });
  it("会社名だけならご担当者様", () => {
    expect(atena({ email: "c@e.com", company: "株式会社あ", came: true })).toBe("株式会社あ\nご担当者様");
  });
  it("どちらも無ければご担当者様", () => {
    expect(atena({ email: "c@e.com", came: true })).toBe("ご担当者様");
  });
});

describe("件名", () => {
  it("来場した方は御礼から始まる", () => {
    expect(subject(came)).toContain("ありがとうございました");
  });
  it("上限に収まる", () => {
    for (const r of [came, noShow, { email: "x@e.com", name: "長谷川四郎左衛門太郎", came: true }])
      expect(subject(r).length).toBeLessThanOrEqual(SUBJECT_MAX);
  });
  it("来ていない方に「ご参加」と書かない", () => {
    expect(subject(noShow)).not.toContain("ご参加");
  });
});

describe("本文", () => {
  it("来場した方には会場までお越しいただいた御礼を書く", () => {
    const t = body(came);
    expect(t).toContain("宮崎観光ホテルまでお越しいただき");
    expect(t).toContain("二日間でできたご縁");
  });
  it("⚠️ 来ていない方に「お越しいただき」「会場でできたご縁」と書かない", () => {
    const t = body(noShow);
    expect(t).not.toContain("お越しいただき、ありがとう");
    expect(t).not.toContain("会場でできたご縁");
    expect(t).toContain("当日は会場でお会いできませんでした");
  });
  it("⚠️ 配信停止の差し込み口が必ず入る（無いと送信側が止める）", () => {
    for (const r of [came, noShow]) expect(body(r)).toContain("{UNSUB}");
  });
  it("⚠️ 特定電子メール法の表示（氏名・住所）が入る", () => {
    const t = body(came);
    expect(t).toContain("株式会社グラブデザイン　梅原 卓也");
    expect(t).toContain("〒102-0073 東京都千代田区九段北1丁目2-1");
  });
  it("料金の2つは両方書く（1,100円を落とさない）", () => {
    const t = body(came);
    expect(t).toContain("産直15%／卸10%");
    expect(t).toContain("1,100円");
  });
  it("⚠️ 開催日・会場は sponsor.ts と同じ文字列を使う", () => {
    expect(MIYAZAKI).toBe("2026年11月17日（火）・18日（水）／宮崎観光ホテル");
  });
  it("宛名を二重に書かない", () => {
    const t = body(came);
    expect(t.match(/松下亮子/g)?.length).toBe(1);
  });
});

describe("compose", () => {
  it("件名と本文を返す", () => {
    const c = compose(came);
    expect(c.subject.length).toBeGreaterThan(0);
    expect(c.body).toContain("FOOD JAPAN NAKAMA");
  });
});
