// 案内メールの件名・本文のテスト（2026-12-02）。
//
// ⚠️⚠️ ここで守っているのは「**5,666通に同じ間違いが載らないこと**」。
//    1件の取り違えではなく、全件に効く型の崩れを見張る。
import { describe, it, expect } from "vitest";
import {
  cleanCompany,
  workPhrase,
  place,
  subject,
  body,
  compose,
  SUBJECT_MAX,
  UNSUB_PLACEHOLDER,
} from "@/lib/outreach-compose";

describe("cleanCompany", () => {
  it("役職より後ろは会社名ではない", () => {
    // ⚠️ 実際の名簿にある形。そのまま件名に出すと知らない人の個人名が載る
    expect(cleanCompany("株式会社九州築地代表取締役 築地加代子")).toBe("株式会社九州築地");
  });

  it("お名前欄の氏名が末尾についていたら落とす", () => {
    expect(cleanCompany("有限会社ゼフィルス神谷 泰", "神谷 泰")).toBe("有限会社ゼフィルス");
  });

  it("敬称・部署名を落とす", () => {
    expect(cleanCompany("〇〇食品 営業部 御中")).toBe("〇〇食品");
    expect(cleanCompany("〇〇牧場 精肉")).toBe("〇〇牧場");
  });

  it("空なら空（例外を投げない）", () => {
    expect(cleanCompany("")).toBe("");
    expect(cleanCompany(null)).toBe("");
    expect(cleanCompany(undefined, undefined)).toBe("");
  });
});

describe("workPhrase", () => {
  it("業種欄があれば『拝見し』と言える強さ（industry）", () => {
    expect(workPhrase({ industry: "焼酎", company: "〇〇酒造" })).toEqual({
      word: "焼酎づくり",
      source: "industry",
    });
  });

  it("会社名からの読み取りは控えめ（name）", () => {
    expect(workPhrase({ company: "有限会社お茶の坂本園" })).toEqual({
      word: "お茶づくり",
      source: "name",
    });
  });

  it("⚠️ 醤油蔵を酒づくりにしない（2026-12-01 に取り違えた）", () => {
    expect(workPhrase({ company: "有限会社桐原醸造（カネキ醤油）" }).word).toBe("発酵と調味料づくり");
  });

  it("⚠️ こめ酢をお菓子にしない（2026-12-01 に取り違えた）", () => {
    expect(workPhrase({ company: "株式会社福山こめ酢" }).word).toBe("お酢づくり");
  });

  it("業種欄の括弧が会社名と同じことを繰り返していたら落とす", () => {
    expect(workPhrase({ industry: "養豚（観音池ポーク）・加工", company: "観音池ポーク" }).word).toBe(
      "養豚・加工"
    );
  });

  it("中身の無い業種欄は使わない", () => {
    for (const v of ["不明", "未確認", "その他", "要確認", ""]) {
      expect(workPhrase({ industry: v, company: "〇〇商店" }).word).toBeNull();
    }
  });

  it("手がかりが無ければ null（推測で書かない）", () => {
    expect(workPhrase({ company: "株式会社サンライズ" })).toEqual({ word: null, source: null });
  });
});

describe("place", () => {
  it("⚠️⚠️ 『地域未確認』は地名ではない（2026-12-01 に 1,972 件そう書いていた）", () => {
    expect(place("地域未確認", "")).toBeNull();
    expect(place("地域未確認", "地域未確認")).toBeNull();
  });

  it("市町村欄に住所がまるごと入っていても、市区町村までで切る", () => {
    expect(place("宮崎県", "宮崎県宮崎市橘通西4-6-7")).toBe("宮崎市");
  });

  it("番地しか無ければ県に落とす", () => {
    expect(place("宮崎県", "4-6-7")).toBe("宮崎県");
  });

  it("市町村があればそちらを使う", () => {
    expect(place("鹿児島県", "霧島市")).toBe("霧島市");
  });

  it("どちらも無ければ null", () => {
    expect(place("", "")).toBeNull();
    expect(place(null, null)).toBeNull();
  });
});

describe("subject", () => {
  const row = { company: "有限会社お茶の坂本園", industry: "茶", pref: "大分県", city: "" };

  it("会社名・仕事・地名が入る", () => {
    expect(subject(row)).toBe("有限会社お茶の坂本園様のお茶づくりを、仲間マルシェと卸の売り場へ｜大分県");
  });

  it("⚠️ 長くても切り捨てず、語順を変えて収める", () => {
    const long = {
      company: "一般社団法人とても長い名前の食品加工協同組合連合会",
      industry: "食品製造",
      pref: "宮崎県",
      city: "宮崎市",
    };
    const s = subject(long);
    expect(s).not.toContain("…");
    expect(s).toContain("一般社団法人とても長い名前の食品加工協同組合連合会");
  });

  it("⚠️ 『地域未確認』が件名に出ない", () => {
    const s = subject({ company: "〇〇商店", industry: "", pref: "地域未確認", city: "" });
    expect(s).not.toContain("地域未確認");
  });

  it("手がかりが何も無くても件名は出る", () => {
    expect(subject({})).toBe("仲間マルシェと卸の「売りたい」のご案内｜FOOD JAPAN NAKAMA");
  });

  it("ほとんどの行は上限に収まる", () => {
    expect(subject(row).length).toBeLessThanOrEqual(SUBJECT_MAX);
  });
});

describe("body", () => {
  const row = { company: "株式会社ひなたいちご園", industry: "いちご", pref: "宮崎県", city: "都城市" };

  it("⚠️⚠️ A は『商談会のご案内をお送りしていました』と書く", () => {
    expect(body(row, "A")).toContain("11月17日に宮崎で開いた商談会のご案内をお送りしていました");
  });

  it("⚠️⚠️ B は参加していない。本文でサミット・商談会に触れない（2026-12-02 ユーザー指示）", () => {
    const b = body(row, "B");
    // 署名の肩書（FOOD JAPAN SUMMIT 実行委員長）より前＝本文だけを見る
    const main = b.slice(0, b.indexOf("FOOD JAPAN SUMMIT 実行委員長"));
    expect(main).not.toContain("サミット");
    expect(main).not.toContain("SUMMIT");
    expect(main).not.toContain("商談会");
    expect(main).toContain("株式会社グラブデザインの梅原卓也と申します");
  });

  it("A のほうは商談会に触れてよい（実際にお誘いしている）", () => {
    const b = body(row, "A");
    expect(b).toContain("11月17日に宮崎で開いた商談会のご案内をお送りしていました");
  });

  it("⚠️⚠️ 特定電子メール法の表示：氏名・住所・配信停止の目印が必ず入る", () => {
    for (const batch of ["A", "B"] as const) {
      const b = body(row, batch);
      expect(b).toContain("株式会社グラブデザイン　梅原 卓也");
      expect(b).toContain("〒102-0073 東京都千代田区九段北1丁目2-1");
      // ⚠️ 署名のURLはサミット公式（2026-12-02 ユーザー指定）
      expect(b).toContain("https://nagoya.food-japan-summit.jp/");
      expect(b).toContain(UNSUB_PLACEHOLDER);
    }
  });

  it("⚠️⚠️ 入口は /business（事業者の方へ）。2026-12-02 ユーザー指示", () => {
    expect(body(row, "B")).toContain("https://nakama.food-japan-summit.jp/business");
  });

  it("⚠️⚠️ お金のかかるところを隠さない（台帳の初回開封 1,100円）", () => {
    const b = body(row, "B");
    expect(b).toContain("産直15%／卸10%");
    expect(b).toContain("1,100円");
  });

  it("⚠️ 確かめていない社名を書かない（紀ノ國屋・ベイシア）", () => {
    const b = body(row, "A");
    expect(b).not.toContain("紀ノ國屋");
    expect(b).not.toContain("ベイシア");
  });

  it("宛名が会社名と二重にならない", () => {
    const b = body({ company: "有限会社のざき", person: "のざき" }, "A");
    expect(b.startsWith("有限会社のざき\nご担当者様")).toBe(true);
  });

  it("お名前があれば個人名で呼ぶ", () => {
    const b = body({ company: "株式会社あさひ", person: "山田 太郎" }, "A");
    expect(b.startsWith("株式会社あさひ\n山田 太郎 様")).toBe(true);
  });

  it("⚠️ 『地域未確認で〜』という文が出ない", () => {
    const b = body({ company: "〇〇商店", pref: "地域未確認" }, "B");
    expect(b).not.toContain("地域未確認");
  });

  it("手がかりが無いときは仕事に踏み込まない", () => {
    const b = body({ company: "株式会社サンライズ" }, "A");
    expect(b).toContain("食にまつわるお仕事をされていると伺い");
  });
});

describe("compose", () => {
  it("件名と本文をまとめて返す", () => {
    const r = compose({ company: "〇〇製茶", pref: "静岡県" }, "A");
    expect(r.subject).toContain("お茶づくり");
    expect(r.body).toContain("お茶づくり");
  });
});
