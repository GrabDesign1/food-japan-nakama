/**
 * Food Japan Summit の**開催そのもの**の公開情報（来場チケットと登壇者）。
 * 構造化データ（src/app/(event)/sponsor/page.tsx の Event JSON-LD）専用のデータ置き場。
 *
 * 背景（2026-10-11）：Search Console が Event の構造化データに
 * 「項目『offers』がありません」「項目『performer』がありません」を2件（宮崎・名古屋）出した。
 * どちらも**重大ではない推奨項目**だが、公式サイトに実データが揃っていたので埋めた。
 *
 * ⚠️ **協賛プランを offers に入れてはいけない**。schema.org の Event.offers は
 *    「**来場チケットの販売**」を指す。協賛プラン（src/lib/sponsor.ts）をここに入れると
 *    検索結果に入場券のように出て誤解を生む。ここに入れるのは公式サイトで
 *    一般販売している**来場パスだけ**。協賛プランは public/llms.txt の文章が担当。
 *
 * ⚠️ **出典は外部サイト。変わったらここも直す**（NAKAMA側では自動追従しない）。
 *      宮崎: https://food.kanpai-lab.com/apply  /  https://food.kanpai-lab.com/speakers
 *      名古屋: https://nagoya.food-japan-summit.jp/apply  /  .../speakers
 *    2026-10-11 時点の掲載内容を転記。価格はすべて**税込**（公式サイトの表記どおり）。
 *
 * ⚠️ 価格は早割と通常の**2本立て**で持つ。1本だけ書くと早割終了日（2026-10-31）を境に
 *    構造化データが実価格と食い違う。validFrom / validThrough で期間を明示して
 *    放置しても嘘にならないようにしている。**この作りを1本に戻さないこと。**
 *
 * ⚠️ availability は現在すべて InStock（2026-10-11 時点で完売表記なし）。
 *    完売・受付終了が出たら該当チケットを SoldOut に変える。
 */

import { HOST, NAKAMA_URL, SUMMIT_TITLE, VENUES } from "@/lib/sponsor";

/** 早割の締め切り（両会期共通。公式サイト表記「早割は 2026年10月31日 23:59 まで」） */
const EARLY_THROUGH = "2026-10-31T23:59:59+09:00";
/** 通常価格に切り替わる時刻 */
const REGULAR_FROM = "2026-11-01T00:00:00+09:00";

type Ticket = {
  /** 公式サイトの券種名そのまま */
  name: string;
  /** 通常価格（税込）。早割が無い券種はこれだけ */
  regular: number;
  /** 早割価格（税込）。無い券種は undefined */
  early?: number;
  /** 販売終了（公式サイトに「販売は〜まで」がある券種だけ） */
  salesThrough?: string;
};

type VenueEventInfo = {
  /** 購入ページ */
  ticketUrl: string;
  tickets: Ticket[];
  /** 公式サイト「ご登壇者一覧」の掲載順。MC を含む */
  speakers: string[];
};

export const SUMMIT_EVENT_INFO: Record<"miyazaki" | "nagoya", VenueEventInfo> = {
  miyazaki: {
    ticketUrl: "https://food.kanpai-lab.com/apply",
    tickets: [
      {
        name: "1DAY セッションパス（講演の聴講のみ）",
        early: 5000,
        regular: 7800,
        salesThrough: "2026-11-17T16:00:00+09:00",
      },
      {
        name: "1DAY フルカンファレンスパス（ネットワーキングパーティ・ランチ・試飲/試食会付）",
        early: 22000,
        regular: 26000,
        salesThrough: "2026-11-17T16:00:00+09:00",
      },
      {
        // 早割・販売終了の表記が無い券種。無いものは書かない。
        name: "商品商談会 商談パス",
        regular: 29000,
      },
      {
        name: "2DAY 霧島フィールド視察ツアー付きフルカンファレンスパス",
        early: 44800,
        regular: 48000,
        salesThrough: "2026-11-10T23:59:59+09:00",
      },
    ],
    speakers: [
      "青木 寛", "小山 典孝", "津本 光弘", "神戸 達也", "内山 妙子",
      "渡邊 秀太郎", "里見 順子", "山本 一成", "柏原 光太郎", "岡田 健吾",
      "嶌田 洋一", "奥谷 孝司", "永野 時彦", "山田 早輝子", "萩原 ゆみ",
      "岩佐 大輝", "角谷 直樹", "山下 貴嗣", "赤尾 誠二", "津曲 晋作",
      "大窪 和利", "原 智彦", "浅野 龍昇", "寺田 和弘", "小林 智哉",
      "西 利実", "SHIN ISHIKAWA", "梅澤 朋央", "袈裟丸 未央", "鎌田 俊作",
      "齊藤 慎介", "篠崎 功", "石垣 元気", "中原 貴之", "坂東 淳子",
      "村﨑 政文", "西村 遼平", "崎原 秀利", "玉田 大祐", "加藤 守",
      "和田 花織", "戸髙 洋子", "伊藤 智之", "河野 愛", "山上 剛史",
    ],
  },
  nagoya: {
    ticketUrl: "https://nagoya.food-japan-summit.jp/apply",
    tickets: [
      { name: "1DAY セッションパス（聴講のみ）", early: 5000, regular: 6800 },
      {
        name: "12月15日 1DAY フルカンファレンスパス（スナックかすがい・ネットワーキングパーティ）",
        early: 18000,
        regular: 20000,
      },
      {
        name: "2DAY フルカンファレンスパス（スナックかすがい・ネットワーキングパーティ）",
        early: 23000,
        regular: 25000,
      },
      { name: "2DAY セッションパス", early: 10000, regular: 12000 },
    ],
    speakers: [
      "河合 辰信", "盛田 淳夫", "若月 貴子", "林 太郎", "小山 典孝",
      "杉本 達哉", "小椋 広法", "原 智彦", "阿部 寛", "村井 裕一郎",
      "梅澤 朋央", "奥谷 孝司", "山上 剛史", "内山 妙子", "道野 正",
      "平松 良海", "森 勇樹", "本田 二仲", "小林 智哉", "豊吉 隆一郎",
      "岩佐 大輝", "大尾嘉 宏人", "林 俊輔",
    ],
  },
};

/**
 * Event.offers（来場チケット）を組み立てる。
 * 早割がある券種は「早割（〜10/31）」「通常（11/1〜）」の2件に分ける。
 */
export function summitOffers(key: "miyazaki" | "nagoya") {
  const { ticketUrl, tickets } = SUMMIT_EVENT_INFO[key];
  const base = {
    "@type": "Offer" as const,
    priceCurrency: "JPY",
    url: ticketUrl,
    availability: "https://schema.org/InStock",
  };

  return tickets.flatMap((t) => {
    const regular = {
      ...base,
      name: t.early ? `${t.name}（通常価格）` : t.name,
      price: String(t.regular),
      // 早割がある券種は、通常価格が有効になるのは早割終了の翌日から
      ...(t.early ? { validFrom: REGULAR_FROM } : {}),
      ...(t.salesThrough ? { validThrough: t.salesThrough } : {}),
    };
    if (!t.early) return [regular];
    return [
      {
        ...base,
        name: `${t.name}（早割）`,
        price: String(t.early),
        validThrough: EARLY_THROUGH,
      },
      regular,
    ];
  });
}

/** Event.performer（公式サイトで公表済みの登壇者） */
export function summitPerformers(key: "miyazaki" | "nagoya") {
  return SUMMIT_EVENT_INFO[key].speakers.map((name) => ({
    "@type": "Person" as const,
    name,
  }));
}

/**
 * 開催ごとの日付・会場。
 *
 * ⚠️⚠️ **ここが開催日の唯一の出どころ**（2026-12-03）。
 *    それまでは /sponsor のページ内に "2026-11-17" と直書きされ、
 *    `SUMMIT_EVENTS`（src/lib/summit-share-shared.ts）の和文表記と**二重に**持っていた。
 *    片方だけ直すと、検索結果に出る日付とページの日付が食い違う。
 * ⚠️ 名古屋の会場は資料上「（予定）」付き。その但し書きごと構造化データに入れる
 *    （確定と誤解させないため。src/lib/sponsor.ts の注意書きと同じ理由）。
 */
const EVENT_FACTS = {
  miyazaki: {
    name: "宮崎",
    startDate: "2026-11-17",
    endDate: "2026-11-18",
    venueSuffix: "",
    addressLocality: "宮崎市",
    addressRegion: "宮崎県",
  },
  nagoya: {
    name: "名古屋（TechGALA連携）",
    startDate: "2026-12-15",
    endDate: "2026-12-16",
    venueSuffix: "（予定）",
    addressLocality: "名古屋市",
    addressRegion: "愛知県",
  },
} as const;

/**
 * Event の構造化データを1件作る。
 *
 * ⚠️ `offers` は**来場チケットだけ**。協賛プランを入れてはいけない（このファイル冒頭の注意）。
 * ⚠️ `id` / `url` は**載せるページのもの**を渡す。同じ催しを /sponsor と /summit/[slug] の
 *    両方に出すので、@id を使い回すと検索側で1件に潰れ、どちらかがインデックスから落ちる。
 */
export function summitEventJsonLd(opts: {
  key: "miyazaki" | "nagoya";
  id: string;
  url: string;
  description: string;
  image?: string[];
}) {
  const f = EVENT_FACTS[opts.key];
  return {
    "@context": "https://schema.org",
    "@type": "Event",
    "@id": opts.id,
    name: `${SUMMIT_TITLE} ${f.name}`,
    startDate: f.startDate,
    endDate: f.endDate,
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: {
      "@type": "Place",
      name: `${VENUES[opts.key].venue}${f.venueSuffix}`,
      address: {
        "@type": "PostalAddress",
        addressLocality: f.addressLocality,
        addressRegion: f.addressRegion,
        addressCountry: "JP",
      },
    },
    organizer: { "@type": "Organization", name: HOST, url: NAKAMA_URL },
    description: opts.description,
    ...(opts.image ? { image: opts.image } : {}),
    url: opts.url,
    offers: summitOffers(opts.key),
    performer: summitPerformers(opts.key),
  };
}
