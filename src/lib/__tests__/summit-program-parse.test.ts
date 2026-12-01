// サミット公式サイトの読み取りのテスト（2026-12-01）。
//
// ⚠️⚠️ ここで使っている JSON-LD は **2026-12-01 に nagoya.food-japan-summit.jp から
//    実際に取ったもの**（値だけ短くした）。向こうの形が変わったらここが落ちる。
//    落ちたら「公式サイトの形が変わった」ということなので、直すのは取り込み側。
import { describe, it, expect } from "vitest";
import {
  extractJsonLd,
  parseSession,
  parseSpeaker,
  pickFromSitemap,
  sourceIdOf,
  formatJst,
  jstDayKey,
} from "@/lib/summit-program-parse";

/** 実物と同じ形（セッションページ） */
const SESSION_HTML = `<!DOCTYPE html><html><head><title>x</title>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[]}</script>
</head><body><div>読み込んでいます…</div>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Event","name":"＜商品相談会＞ベイシア 太田氏との個別商談会｜名古屋 12/16","url":"https://nagoya.food-japan-summit.jp/sessions/cmwtrfixe0001c8cbw377kq7z","startDate":"2026-12-16T04:00:00.000Z","endDate":"2026-12-16T07:00:00.000Z","description":"生鮮・水産・畜産のつくり手と、流通バイヤーによる商談会","image":"https://onegaizar.com/media/xxx","location":{"@type":"Place","name":"名鉄グランドホテル 11階 桐の間"},"performer":[{"@type":"Person","name":"太田善治"}],"organizer":{"@type":"Organization","name":"フードジャパンサミット実行委員会"}}</script>
</body></html>`;

/** 実物と同じ形（登壇者ページ） */
const SPEAKER_HTML = `<html><head>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Person","name":"梅澤 朋央","url":"https://nagoya.food-japan-summit.jp/speakers/cmtmr9hb00030hkcaq31rhfa0","image":"https://onegaizar.com/media/yyy","jobTitle":"執行役員 マーケティング本部　本部長","description":"長い経歴がここに入る","worksFor":{"@type":"Organization","name":"合同会社折兼ホールディングス"},"sameAs":["https://www.orikane.co.jp/"]}</script>
</head><body></body></html>`;

describe("extractJsonLd", () => {
  it("</head> より後ろにある JSON-LD も拾う", () => {
    // ⚠️ 公式サイトは本文の途中にメタ情報を置くことがある（2026-11-26 に踏んだ）
    const blocks = extractJsonLd(SESSION_HTML);
    expect(blocks.length).toBe(2);
    expect(blocks.map((b) => b["@type"])).toContain("Event");
  });

  it("壊れた JSON-LD が1つあっても、他は読む", () => {
    const html = `<script type="application/ld+json">{壊れている}</script>${SPEAKER_HTML}`;
    expect(extractJsonLd(html).length).toBe(1);
  });

  it("JSON-LD が無ければ空", () => {
    expect(extractJsonLd("<html><body>なにもない</body></html>")).toEqual([]);
  });
});

describe("parseSession", () => {
  it("名前・日時・会場・登壇者を読む", () => {
    const s = parseSession(extractJsonLd(SESSION_HTML));
    expect(s).not.toBeNull();
    expect(s!.title).toContain("ベイシア 太田氏との個別商談会");
    expect(s!.place).toBe("名鉄グランドホテル 11階 桐の間");
    expect(s!.performers).toEqual(["太田善治"]);
    expect(s!.startAt?.toISOString()).toBe("2026-12-16T04:00:00.000Z");
  });

  it("⚠️ セッション側には会社名が入っていない（だから登壇者ページが要る）", () => {
    const s = parseSession(extractJsonLd(SESSION_HTML));
    expect(s!.performerOrgs).toEqual([]);
  });

  it("Event が無ければ null（他の型を間違って読まない）", () => {
    expect(parseSession(extractJsonLd(SPEAKER_HTML))).toBeNull();
  });

  it("名前が空なら取り込まない", () => {
    expect(parseSession([{ "@type": "Event", name: "   " }])).toBeNull();
  });
});

describe("parseSpeaker", () => {
  it("お名前と会社名を読む", () => {
    const p = parseSpeaker(extractJsonLd(SPEAKER_HTML));
    expect(p).toEqual({ name: "梅澤 朋央", org: "合同会社折兼ホールディングス" });
  });

  it("⚠️ 写真・経歴・肩書は読まない（本人の同意なく掲載しないため）", () => {
    const p = parseSpeaker(extractJsonLd(SPEAKER_HTML)) as unknown as Record<string, unknown>;
    expect(Object.keys(p).sort()).toEqual(["name", "org"]);
  });

  it("会社名が無くても、お名前だけで読める", () => {
    expect(parseSpeaker([{ "@type": "Person", name: "山田 太郎" }])).toEqual({
      name: "山田 太郎",
      org: null,
    });
  });
});

describe("pickFromSitemap", () => {
  const xml = `<?xml version="1.0"?><urlset>
    <url><loc>https://nagoya.food-japan-summit.jp</loc></url>
    <url><loc>https://nagoya.food-japan-summit.jp/sessions</loc></url>
    <url><loc>https://nagoya.food-japan-summit.jp/sessions/abc123</loc></url>
    <url><loc>https://nagoya.food-japan-summit.jp/speakers/def456</loc></url>
    <url><loc>https://nagoya.food-japan-summit.jp/timetable</loc></url>
    <url><loc>https://example.com/sessions/evil</loc></url>
  </urlset>`;

  it("セッションと登壇者の個別ページだけ取る（一覧ページは取らない）", () => {
    const r = pickFromSitemap(xml, "https://nagoya.food-japan-summit.jp");
    expect(r.sessions).toEqual(["https://nagoya.food-japan-summit.jp/sessions/abc123"]);
    expect(r.speakers).toEqual(["https://nagoya.food-japan-summit.jp/speakers/def456"]);
  });

  it("⚠️ 別のドメインは追わない", () => {
    const r = pickFromSitemap(xml, "https://nagoya.food-japan-summit.jp");
    expect(r.sessions.some((u) => u.includes("example.com"))).toBe(false);
  });

  it("開催ごとにドメインが違う（宮崎のURLで名古屋のページは取らない）", () => {
    const r = pickFromSitemap(xml, "https://food.kanpai-lab.com");
    expect(r).toEqual({ sessions: [], speakers: [] });
  });
});

describe("sourceIdOf", () => {
  it("URLの末尾をIDにする", () => {
    expect(sourceIdOf("https://nagoya.food-japan-summit.jp/sessions/abc123")).toBe("abc123");
  });
  it("URLでなければ空（例外を投げない）", () => {
    expect(sourceIdOf("これはURLではない")).toBe("");
  });
});

describe("日時の表示", () => {
  // ⚠️⚠️ ここが本番で一度間違えたところ。UTC の 04:00 は日本時間の 13:00
  const d = new Date("2026-12-16T04:00:00.000Z");

  it("日本時間で出す（サーバーがUTCでもずれない）", () => {
    expect(formatJst(d, false)).toBe("13:00");
  });

  it("日付つきでも日本時間", () => {
    expect(formatJst(d)).toContain("12月16日");
    expect(formatJst(d)).toContain("13:00");
  });

  it("日ごとの見出しは日本時間の日付で切る", () => {
    // UTC だと 12/15 23:30 でも、日本時間では 12/16
    expect(jstDayKey(new Date("2026-12-15T23:30:00.000Z"))).toContain("12月16日");
  });

  it("日時が無いときは空文字（画面に undefined を出さない）", () => {
    expect(formatJst(null)).toBe("");
    expect(jstDayKey(null)).toBe("");
  });
});
