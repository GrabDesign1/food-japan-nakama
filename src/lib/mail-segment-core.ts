/**
 * 【配信の宛先セグメント｜定義と差し込み】2026-11-29。
 *
 * ⚠️⚠️ **このファイルはDBに触らない。`@/` も import しない。**
 *    vitest が `@/` を解決できず、テストが書けなくなる。
 *    ⚠️ 2026-11-29、CLAUDE.md に自分で書いてあるのに、また同じ穴に落ちた。
 *    DBを読む `resolveSegment` は `mail-segment.ts` にある。
 */

export type SegmentKey =
  | "all_members" // 承認済みの全会員
  | "no_listing" // 「売りたい」を1件も登録していない会員
  | "listing_no_shop" // 売りたいはあるが、お店を作っていない
  | "shop_not_open" // お店はあるが、まだ公開に至っていない
  | "shop_open" // 公開中の出店者
  | "buyers"; // 流通・小売／飲食・ホテル／食品メーカー（買い手になりうる）

export const SEGMENTS: { key: SegmentKey; label: string; hint: string }[] = [
  { key: "all_members", label: "承認済みの全会員", hint: "事務連絡や全体のお知らせに" },
  { key: "no_listing", label: "まだ何も登録していない方", hint: "「売りたい」の登録をお願いする" },
  { key: "listing_no_shop", label: "登録はあるが出店していない方", hint: "いちばん効く。あと一歩の方たち" },
  { key: "shop_not_open", label: "お店を作ったが公開前の方", hint: "審査・本人確認で止まっている方" },
  { key: "shop_open", label: "公開中の出店者", hint: "出店者向けのお知らせに" },
  { key: "buyers", label: "買い手になりうる会員", hint: "流通・小売／飲食・ホテル／食品メーカー" },
];

export const BUYER_CATEGORIES = ["流通・小売", "飲食・ホテル", "食品メーカー"];

export type SegmentTarget = {
  memberId: string;
  memberName: string;
  email: string;
  /** 差し込み用 */
  personName: string;
};

/**
 * 差し込み。`{{会社名}}` `{{担当者名}}`。
 *
 * ⚠️⚠️ **埋める値が空のときに「{{担当者名}}」をそのまま出さない。**
 *    テンプレートの地が見えた瞬間に「一斉送信だ」と分かり、読まれなくなる。
 *    担当者名が無ければ「ご担当者」に落とす。
 */
export function fillTemplate(
  body: string,
  t: { memberName: string; personName: string }
): string {
  return body
    .replace(/\{\{会社名\}\}/g, t.memberName || "貴社")
    .replace(/\{\{担当者名\}\}/g, t.personName || "ご担当者");
}

/** 本文に差し込みタグが残っていないか（送信前の確認に使う）。 */
export function leftoverTags(body: string): string[] {
  return [...new Set(body.match(/\{\{[^}]*\}\}/g) ?? [])].filter(
    (t) => t !== "{{会社名}}" && t !== "{{担当者名}}"
  );
}
