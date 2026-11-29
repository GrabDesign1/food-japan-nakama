// 出店申請で聞くことの選択肢。2026-11-29。
// STORESの登録フォーム（dashboard.stores.app の business_information）を参考にした。
//
// ⚠️ STORESの質問をそのまま移していない。NAKAMAに要らないもの（利用予定サービス・
//    運用開始時期・実店舗数）は落とし、**審査に効くものだけ**残した。
// ⚠️ 事業規模を聞くのは営業のためではなく審査の材料。destination charge では
//    チャージバックをNAKAMAがかぶるので、相手の実体が分からないまま上限を上げられない。

/** 何を売るか。台帳（Offering）のカテゴリに揃える。 */
export const SELL_CATEGORIES = [
  { key: "食材・原料", icon: "🥬", note: "青果・精肉・鮮魚・米・調味料など" },
  { key: "加工食品", icon: "🍱", note: "惣菜・菓子・加工品" },
  { key: "飲料", icon: "🍶", note: "茶・ジュース・酒類" },
  { key: "食品以外の物販", icon: "📦", note: "器・資材・雑貨" },
  { key: "技術・ノウハウ", icon: "🛠", note: "レシピ・加工受託" },
  { key: "その他", icon: "✳️", note: "上にないもの" },
] as const;

export const SELL_CATEGORY_KEYS: string[] = SELL_CATEGORIES.map((c) => c.key);

/** いま売っているか。はじめての出店者ほど、こちらで手当てが要る。 */
export const BUSINESS_STATUSES = [
  { key: "selling", label: "すでに販売している", note: "店頭・ネット・卸のいずれかで売っています" },
  { key: "not_yet", label: "まだ販売していない", note: "これから売りはじめます" },
] as const;

export const BUSINESS_STATUS_KEYS: string[] = BUSINESS_STATUSES.map((b) => b.key);

/** 年間の売上規模。審査と、1件あたりの上限の判断に使う。 */
export const ANNUAL_REVENUES = [
  { key: "lt_10m", label: "〜1,000万円" },
  { key: "10m_50m", label: "1,000万円〜5,000万円" },
  { key: "50m_100m", label: "5,000万円〜1億円" },
  { key: "100m_500m", label: "1億円〜5億円" },
  { key: "gt_500m", label: "5億円以上" },
] as const;

export const ANNUAL_REVENUE_KEYS: string[] = ANNUAL_REVENUES.map((r) => r.key);

export function annualRevenueLabel(key: string | null | undefined): string {
  return ANNUAL_REVENUES.find((r) => r.key === key)?.label ?? "未回答";
}

export function businessStatusLabel(key: string | null | undefined): string {
  return BUSINESS_STATUSES.find((b) => b.key === key)?.label ?? "未回答";
}
