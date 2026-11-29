/**
 * 【仲間マルシェの分類】2026-11-29。
 *
 * ⚠️⚠️ **台帳9分類（offering-taxonomy.ts）とは別物。** あちらは共創CRMの分類で、
 *    食べ物がぜんぶ「食材・原料」に入ってしまう。消費者が買い物をするときに
 *    「食材・原料」というタブを押すことはない。買う人の言葉で分け直す。
 * ⚠️ 道の駅の売り場を思い浮かべて並べてある（野菜 → 果物 → 米 → 肉 → …）。
 *    五十音順でもアルファベット順でもない。**売り場の順**。
 */

export type MarcheCategory = {
  key: string;
  label: string;
  /** 絵文字。⚠️ アイコン画像が無くても成立させるため。差し替え可能。 */
  icon: string;
  /** その売り場の説明。空の売り場でも何が並ぶか分かるように。 */
  hint: string;
};

export const MARCHE_CATEGORIES: MarcheCategory[] = [
  { key: "vegetable", label: "野菜", icon: "🥬", hint: "旬の野菜、土つき野菜、珍しい品種" },
  { key: "fruit", label: "果物", icon: "🍎", hint: "季節の果物、贈答用、訳あり" },
  { key: "rice", label: "米・穀物", icon: "🌾", hint: "新米、玄米、雑穀、粉" },
  { key: "meat", label: "肉・卵", icon: "🥩", hint: "銘柄牛、地鶏、豚、平飼い卵" },
  { key: "seafood", label: "魚介", icon: "🐟", hint: "鮮魚、干物、貝、海藻" },
  { key: "dairy", label: "乳製品", icon: "🧀", hint: "牛乳、チーズ、ヨーグルト、バター" },
  { key: "processed", label: "加工品・惣菜", icon: "🍱", hint: "漬物、佃煮、冷凍惣菜、レトルト" },
  { key: "seasoning", label: "調味料", icon: "🧂", hint: "味噌、醤油、油、だし、スパイス" },
  { key: "sweets", label: "菓子・スイーツ", icon: "🍰", hint: "和菓子、洋菓子、ジェラート" },
  { key: "drink", label: "飲みもの・お茶", icon: "🍵", hint: "お茶、コーヒー、ジュース" },
  { key: "sake", label: "お酒", icon: "🍶", hint: "日本酒、焼酎、ワイン、クラフトビール" },
  { key: "flower", label: "花・その他", icon: "💐", hint: "生花、鉢物、食にまつわる道具" },
];

export const MARCHE_CATEGORY_KEYS = MARCHE_CATEGORIES.map((c) => c.key);

export function marcheCategory(key: string | null | undefined): MarcheCategory | undefined {
  if (!key) return undefined;
  return MARCHE_CATEGORIES.find((c) => c.key === key);
}

export function marcheCategoryLabel(key: string | null | undefined): string {
  return marcheCategory(key)?.label ?? "その他";
}

/**
 * 台帳の分類と商品名から、マルシェの売り場を**推測**する。
 *
 * ⚠️⚠️ **これは初期値を埋めるためだけのもの。出店者が選び直せること。**
 *    推測が外れた商品が勝手に別の売り場に並ぶと、出店者は自分の商品を見失う。
 * ⚠️ 長い語を先に判定する（「乳製品」より先に「牛乳」を見ない。順序を変えないこと）。
 */
const GUESS_RULES: { key: string; words: string[] }[] = [
  { key: "sake", words: ["日本酒", "焼酎", "ワイン", "ビール", "酒", "梅酒", "リキュール"] },
  { key: "drink", words: ["茶", "コーヒー", "珈琲", "ジュース", "ドリンク", "サイダー", "甘酒"] },
  { key: "sweets", words: ["菓子", "ケーキ", "プリン", "アイス", "ジェラート", "どら焼", "饅頭", "羊羹", "クッキー"] },
  { key: "seasoning", words: ["味噌", "みそ", "醤油", "しょうゆ", "だし", "出汁", "ドレッシング", "ソース", "塩", "酢", "油", "スパイス", "こうじ", "麹"] },
  { key: "dairy", words: ["牛乳", "チーズ", "ヨーグルト", "バター", "乳"] },
  { key: "seafood", words: ["魚", "鮮魚", "干物", "海藻", "のり", "海苔", "いか", "たこ", "えび", "かに", "貝", "ほたて", "うなぎ", "鰻", "さば", "鯖", "鮭"] },
  { key: "meat", words: ["牛", "豚", "鶏", "肉", "ハム", "ソーセージ", "ベーコン", "卵", "たまご"] },
  { key: "rice", words: ["米", "玄米", "もち", "餅", "小麦", "粉", "雑穀", "そば", "蕎麦", "うどん", "麺", "パスタ"] },
  { key: "fruit", words: ["みかん", "りんご", "ぶどう", "いちご", "桃", "梨", "柿", "メロン", "すいか", "レモン", "果物", "フルーツ", "マンゴー", "キウイ"] },
  { key: "vegetable", words: ["野菜", "トマト", "きゅうり", "なす", "いも", "芋", "ねぎ", "キャベツ", "大根", "人参", "にんじん", "玉ねぎ", "たまねぎ", "きのこ", "椎茸", "しいたけ"] },
  { key: "flower", words: ["花", "鉢", "苗"] },
];

export function guessMarcheCategory(title: string, ledgerCategory?: string | null): string | null {
  const t = `${title}`;
  for (const r of GUESS_RULES) {
    if (r.words.some((w) => t.includes(w))) return r.key;
  }
  // ⚠️ 台帳の分類が「食材・原料」でも、何の食材かは分からない。推測しないで null を返す。
  //    勝手に「野菜」へ入れると、肉の生産者が野菜売り場に並ぶ。
  if (ledgerCategory && ledgerCategory !== "食材・原料") return "processed";
  return null;
}
