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

/**
 * 「姓 名」を分ける。2026-11-29。
 * ⚠️ Stripeへ氏名を事前入力するときに使う。全角スペース・区切り無し・連続スペースを吸収する。
 *    区切りが無ければ**全部を姓**にする（Stripeは姓だけでも受ける。勝手に切らない）。
 */
export function splitJapaneseName(full: string): { last: string; first: string } {
  const t = full.replace(/　/g, " ").trim().replace(/\s+/g, " ");
  if (!t) return { last: "", first: "" };
  const i = t.indexOf(" ");
  return i < 0 ? { last: t, first: "" } : { last: t.slice(0, i), first: t.slice(i + 1) };
}

/**
 * 日本の電話番号を E.164（+81…）に直す。2026-11-29。
 * ⚠️ Stripeへ事前入力するときに必須。`0577-00-0000` のような表記をそのまま渡すと
 *    「is an invalid phone number」で**アカウント作成ごと落ちる**（実測）。
 *    直せないものは null を返し、呼び出し側で**その項目だけ落とす**こと。
 * ⚠️ 判定を緩くしない。怪しい番号を送るくらいなら送らないほうがいい。
 */
export function toE164JP(raw: string | null | undefined): string | null {
  if (!raw) return null;
  // 全角→半角、記号を除去
  const d = raw
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[^\d+]/g, "");

  // 市外局番の先頭0を取ったあとの桁数で妥当性を見る。
  // ⚠️ 固定電話は9桁、携帯(70/80/90)とIP電話(50)は10桁。
  //    「+81 ＋ 10桁」を無条件に通すと、固定電話の桁あふれ（例 +815770000000）を
  //    そのままStripeへ送ってアカウント作成ごと落ちる（2026-11-29 実測）。
  const okNational = (n: string): boolean => {
    if (/^\d{9}$/.test(n)) return true;                       // 固定電話
    if (/^(70|80|90|50)\d{8}$/.test(n)) return true;          // 携帯・IP電話
    return false;
  };

  if (d.startsWith("+81")) {
    const n = d.slice(3);
    return okNational(n) ? `+81${n}` : null;
  }
  if (d.startsWith("+")) return null; // 日本以外は扱わない

  if (!/^0\d+$/.test(d)) return null;
  const n = d.slice(1);
  return okNational(n) ? `+81${n}` : null;
}

/**
 * ひらがなをカタカナに直す。2026-11-29。
 * ⚠️ `Member.contactKana` は**ひらがなで入っている**（プロフィールの「担当者名（ひらがな）」）。
 *    Stripeの `*_name_kana` はカタカナを要求するので、そのまま渡すと弾かれる。
 */
export function toKatakana(raw: string): string {
  return raw.replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
}

/**
 * カード明細に出す英字の接頭辞を、お店のURL（slug）から作る。2026-11-29。
 *
 * ⚠️ これを設定しないと、買い手のカード明細が `Stripe` になる（2026-11-29 実測）。
 *    「飛騨牛を買ったのに明細がStripe」では、身に覚えがないと言われて
 *    チャージバックになる。**NAKAMAが全額かぶる**ので、ここは落とせない。
 * ⚠️ Stripeの制約：2〜10文字、英数字とスペースのみ。`*` や記号は不可。
 *    英字を1文字以上含む必要がある。
 */
export function toStatementPrefix(slug: string, fallback = "NAKAMA"): string {
  const s = slug
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 10);
  // 英字が1文字も無い／短すぎるときは既定値にする
  if (s.length < 2 || !/[A-Z]/.test(s)) return fallback;
  return s;
}
