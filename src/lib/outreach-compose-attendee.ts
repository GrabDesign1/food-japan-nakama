/**
 * 【宮崎の参加者向けの文面】2026-12-02。A・Bとは別に書き起こしたもの
 * （ユーザー指示「参加者向けは、A・Bとは別に書き起こす」）。
 *
 * ⚠️⚠️ **この方々は会場で実際にお会いしている。** A（商談会にご案内したが来ていない方）の
 *    文面でも他人行儀になる。名簿にお名前・ご所属・役職があるので、宛名もきちんと書ける。
 * ⚠️⚠️ **来場した方と、お申し込みだけで当日お越しにならなかった方で、冒頭を分ける。**
 *    来ていない方に「ご参加ありがとうございました」と書くと、すぐに嘘だと分かる。
 * ⚠️ 開催日・会場は実測値（`src/lib/sponsor.ts` の miyazaki）。ここを間違えると
 *    「本当に主催者か」を疑われる。
 * ⚠️ 「売りたい」「仲間マルシェ」「料金」の4段はユーザーが文面ごと指定したもの。
 *    `outreach-compose.ts` の `offer()` を**そのまま**使う（2つに書き分けない）。
 */
import { SIGNATURE, offer, UNSUB_PLACEHOLDER } from "@/lib/outreach-compose";

/** 開催の事実。⚠️ `src/lib/sponsor.ts` の miyazaki と必ず同じにすること */
export const MIYAZAKI = "2026年11月17日（火）・18日（水）／宮崎観光ホテル";

export type AttendeeRow = {
  email: string;
  /** お名前（名簿にある。空のこともある） */
  name?: string | null;
  /** 会社名・団体名（空のこともある。個人でお越しの方） */
  company?: string | null;
  role?: string | null;
  /** 当日お越しになったか */
  came: boolean;
};

const trim = (s?: string | null) => (s ?? "").replace(/[\s　]+/g, " ").trim();

/**
 * 宛名。⚠️ **会社名と同じお名前を二度書かない。**
 *    名簿の「会社名・団体名」が空の方（個人でお越しの方）はお名前だけにする。
 */
export function atena(row: AttendeeRow): string {
  const co = trim(row.company);
  const nm = trim(row.name);
  if (co && nm) return `${co}\n${nm} 様`;
  if (nm) return `${nm} 様`;
  if (co) return `${co}\nご担当者様`;
  return "ご担当者様";
}

export const SUBJECT_MAX = 42;

/**
 * 件名。⚠️ **御礼を先に書く。** 受信箱で最初に見えるのが「ご案内」だと、
 *    会場でお会いした相手からの連絡だと気づかれないまま流れる。
 */
export function subject(row: AttendeeRow): string {
  const nm = trim(row.name);
  if (row.came) {
    const c = [
      `${nm}様、宮崎ではありがとうございました｜出会いの続きを`,
      `宮崎ではありがとうございました｜出会いの続きをNAKAMAで`,
      `宮崎ではありがとうございました｜FOOD JAPAN NAKAMA`,
    ];
    for (const s of c) if (s.length <= SUBJECT_MAX) return s;
    return c[c.length - 1];
  }
  const c = [
    `宮崎へのお申し込みをありがとうございました｜NAKAMAのご案内`,
    `宮崎へのお申し込みをありがとうございました`,
  ];
  for (const s of c) if (s.length <= SUBJECT_MAX) return s;
  return c[c.length - 1];
}

/**
 * 冒頭。来場した方／当日お越しにならなかった方で分ける。
 * ⚠️ 御礼を二度重ねない（「ありがとうございました」と「御礼を申し上げます」を並べない）。
 */
function opening(row: AttendeeRow): string {
  const me = `FOOD JAPAN SUMMIT 実行委員長、株式会社グラブデザインの梅原卓也です。`;
  if (row.came) {
    return `${me}
11月17日・18日の「FOOD JAPAN SUMMIT 2026 in MIYAZAKI」に
宮崎観光ホテルまでお越しいただき、ありがとうございました。`;
  }
  return `${me}
11月17日・18日の「FOOD JAPAN SUMMIT 2026 in MIYAZAKI」に
お申し込みいただき、ありがとうございました。
当日は会場でお会いできませんでしたので、改めてご案内させてください。`;
}

/**
 * 本題への橋渡し。
 * ⚠️⚠️ **来ていない方に「会場でできたご縁」と書かない。** その方には会場での出会いが無い。
 *    嘘になるだけでなく、文面を使い回していることがはっきり伝わる。
 */
function bridge(row: AttendeeRow): string {
  if (row.came) {
    return `会場でお話しされた方のお名前を、まだ覚えていらっしゃるうちに
お伝えしたいことがあります。

二日間でできたご縁は、放っておくと静かに薄れていきます。
名刺は残っても、次にご連絡する理由がないからです。
その続きをつくる場として「FOOD JAPAN NAKAMA」を開いています。
出していただける場所が2つあります。`;
  }
  return `サミットは二日間で終わりますが、つくり手と買い手の出会いは
そのあとも続けていけるようにしたいと思っています。

その場として「FOOD JAPAN NAKAMA」を開いています。
会期に関わらずお使いいただけます。出していただける場所が2つあります。`;
}

export function body(row: AttendeeRow): string {
  return `${atena(row)}

${opening(row)}

${bridge(row)}

${offer("A")}

まず1品だけ、載せてみていただけませんか。
写真とひとことがあれば出せます。ご不明な点はこのメールにご返信ください。

${SIGNATURE}
───────────────
今後のご案内が不要でしたら、このメールにご返信いただくか、
下記からお手続きください。以後お送りしません。
${UNSUB_PLACEHOLDER}`;
}

export function compose(row: AttendeeRow): { subject: string; body: string } {
  return { subject: subject(row), body: body(row) };
}
