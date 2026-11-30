/**
 * 【会員種別を会社名から推定する】2026-12-01。
 *
 * ⚠️⚠️ **216社のうち、業種が分類できていたのは8社だけだった。**
 *    名簿から会員を作るとき `categoryL1: "その他"` を決め打ちで入れていた
 *    （`onegaizar-sync.ts`）。「その他」は**選択肢に存在しない値**なので、
 *    - 検索で業種を絞ると204社が出てこない
 *    - バイヤー向けの配信対象が3社しか引けない
 *    - プロフィールを開くと「未選択」に見える（選択肢に無い値だから）
 *    となっていた。
 *
 * ⚠️⚠️ **ここが返すのは「下書き」。そのままDBに書かない。**
 *    お茶は生産者か食品メーカーか、商社は流通か支援か、実際に迷うものが多い。
 *    必ず `why`（根拠）を一緒に返し、事務局が画面で見て確定する。
 * ⚠️ **迷ったら null を返す。** 当てずっぽうで「支援・その他」に寄せると、
 *    分類したつもりで中身が無い状態になり、かえって直しにくくなる。
 */
import { CATEGORY_L1, l2Options } from "@/lib/member-taxonomy";

export type CategoryGuess = {
  /** 推定した大分類。決められなければ null */
  l1: string | null;
  /** 推定した細分類（自信があるときだけ） */
  l2: string | null;
  /** なぜそう判断したか。⚠️ これが無いと人は確認できない */
  why: string;
  /** high = ほぼ確実、low = 要確認 */
  confidence: "high" | "low";
};

export type GuessInput = {
  name: string | null;
  /** 担当者の肩書。「バイヤー」「シェフ」は業種そのものを言い当てる */
  contactRole?: string | null;
  /** 連絡先メールのドメイン。lg.jp / go.jp などは行政の決め手になる */
  emailDomain?: string | null;
  website?: string | null;
};

type Rule = {
  l1: string;
  l2?: string;
  label: string;
  /** 社名に出てきたら当てる語 */
  words?: string[];
  /** 肩書に出てきたら当てる語 */
  roleWords?: string[];
  /** ドメインに出てきたら当てる語 */
  domainWords?: string[];
  confidence?: "high" | "low";
};

/**
 * ⚠️⚠️ **並び順が答えを決める。** 上から順に、最初に当たったものを採る。
 *    例：「薩摩園 鎌田茶業株式会社」は「製茶/茶業」にも当たるが、
 *    先に「農園」規則が当たると生産者になってしまう。具体的な語を上に置く。
 */
const RULES: Rule[] = [
  // ── 行政（いちばん紛れが少ないので最初に見る）──
  {
    l1: "行政", l2: "地方自治体", label: "行政",
    domainWords: ["lg.jp", "city.", "pref.", "town.", "vill."],
    confidence: "high",
  },
  { l1: "行政", l2: "省庁", label: "行政（省庁）", domainWords: ["go.jp"], confidence: "high" },
  {
    l1: "行政", l2: "地方自治体", label: "行政",
    words: ["市役所", "県庁", "町役場", "村役場", "市議会", "県議会", "交通局", "農政局", "振興局"],
    confidence: "high",
  },
  { l1: "行政", l2: "JA", label: "JA", words: ["農業協同組合", "ＪＡ"], confidence: "high" },

  // ── 大学・研究・学校（支援側）──
  {
    l1: "支援・その他", l2: "大学", label: "大学・学校",
    words: ["大学", "高等専門学校", "高専", "学園", "学院", "高等学校"],
    confidence: "high",
  },
  {
    l1: "支援・その他", l2: "研究機関", label: "研究機関",
    words: ["研究所", "研究センター", "試験場", "開発センター"],
    confidence: "low",
  },

  // ── 飲食・ホテル（肩書が強い手がかり）──
  {
    l1: "飲食・ホテル", l2: "飲食店", label: "飲食（肩書）",
    roleWords: ["シェフ", "料理人", "板前", "パティシエ", "バリスタ"],
    confidence: "high",
  },
  {
    l1: "飲食・ホテル", l2: "ホテル", label: "ホテル・旅館",
    words: ["ホテル", "旅館", "リゾート"],
    confidence: "high",
  },
  {
    l1: "飲食・ホテル", l2: "飲食店", label: "飲食店",
    words: ["レストラン", "食堂", "居酒屋", "料理店", "餃子専門店", "寿司", "焼肉", "ラーメン",
      "フードサービス", "料理屋"],
    confidence: "high",
  },
  {
    l1: "飲食・ホテル", l2: "飲食チェーン", label: "飲食チェーン",
    words: ["カフェ", "珈琲店", "coffee", "cafe"],
    confidence: "low",
  },

  // ── 流通・小売 ──
  {
    l1: "流通・小売", l2: "スーパー・小売", label: "小売（肩書がバイヤー）",
    roleWords: ["バイヤー"],
    confidence: "high",
  },
  {
    l1: "流通・小売", l2: "スーパー・小売", label: "スーパー・小売",
    words: ["スーパー", "百貨店", "ストア", "マート", "小売", "量販"],
    confidence: "high",
  },
  {
    l1: "流通・小売", l2: "卸・商社", label: "卸・商社",
    words: ["商事", "商社", "卸", "問屋", "物産"],
    confidence: "high",
  },
  { l1: "流通・小売", l2: "EC", label: "EC", words: ["ドットコム", "通販"], confidence: "low" },
  {
    l1: "流通・小売", l2: "卸・商社", label: "商店（卸・小売のことが多い）",
    words: ["商店", "酒販"],
    confidence: "low",
  },

  // ── 食品メーカー ──
  {
    l1: "食品メーカー", l2: "酒造・飲料", label: "酒・飲料",
    words: ["酒造", "醸造", "ワイン", "ビール", "焼酎", "日本酒", "ブルワリー", "beer", "酒類"],
    confidence: "high",
  },
  {
    l1: "食品メーカー", l2: "食品製造", label: "食品メーカー",
    words: ["製菓", "製茶", "製粉", "製麺", "製パン", "乳業", "蒲鉾", "かまぼこ", "水産加工",
      "食品", "フーズ", "foods", "菓子", "黒酢", "味噌", "醤油", "茶業",
      "チョコレート", "chocolate", "製茶本舗", "ベーカリー"],
    confidence: "high",
  },
  {
    l1: "食品メーカー", l2: "食品加工", label: "食品加工",
    words: ["加工", "惣菜", "そうざい"],
    confidence: "low",
  },

  // ── 生産者 ──
  { l1: "生産者", l2: "水産", label: "水産", words: ["水産", "漁業", "漁協"], confidence: "high" },
  { l1: "生産者", l2: "野菜・青果", label: "きのこ", words: ["えのき", "しいたけ", "椎茸", "きのこ"], confidence: "high" },
  { l1: "生産者", l2: "酪農・乳業", label: "酪農", words: ["酪農", "牧場"], confidence: "high" },
  // ⚠️ 「園芸農園」を入れていたせいで「清園芸農園」がお茶になっていた。茶に限った語だけにする
  { l1: "生産者", l2: "お茶", label: "お茶", words: ["茶園", "茶農", "茶畑"], confidence: "low" },
  {
    l1: "生産者", l2: "野菜・青果", label: "生産者",
    words: ["農園", "ファーム", "farm", "農場", "農産", "アグリ", "agri", "園芸", "農事組合"],
    confidence: "high",
  },
  { l1: "生産者", l2: "果樹", label: "果樹", words: ["果樹", "フルーツ", "果実"], confidence: "low" },
  { l1: "生産者", l2: "畜産", label: "畜産", words: ["畜産", "養豚", "養鶏"], confidence: "high" },
  { l1: "生産者", l2: "米穀", label: "米穀", words: ["米穀", "精米"], confidence: "low" },

  // ── 支援・その他（最後。ここに落ちるものは幅が広いので自信は低い）──
  {
    l1: "支援・その他", l2: "物流", label: "物流・包装",
    words: ["運輸", "運送", "物流", "倉庫", "紙器", "包装", "パック"],
    confidence: "low",
  },
  {
    l1: "支援・その他", l2: "マーケティング", label: "広告・マーケティング",
    words: ["広告", "宣伝", "マーケティング", "プロモーション", "通信社", "デザイン", "印刷"],
    confidence: "low",
  },
  {
    l1: "支援・その他", l2: "SaaSサービス", label: "IT・システム",
    // ⚠️ 2文字以下の語を入れないこと。「ＩＴ」を入れたら c-IT-yCamp に当たった（2026-12-01）
    words: ["システム", "テクノロジ", "technolog", "ソフトウェア", "デジタル", "ソリューション"],
    confidence: "low",
  },
  {
    l1: "支援・その他", l2: "", label: "一般社団法人・協議会",
    words: ["一般社団法人", "公益財団法人", "協議会", "商工会", "振興機構"],
    confidence: "low",
  },
];

/** 比較しやすい形に揃える（全角英数と大文字小文字の差で取りこぼさない） */
function norm(s: string | null | undefined): string {
  return (s ?? "")
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .toLowerCase();
}

export function guessMemberCategory(input: GuessInput): CategoryGuess {
  const name = norm(input.name);
  const role = norm(input.contactRole);
  const domain = norm(input.emailDomain) + " " + norm(input.website);

  if (!name.trim()) {
    return { l1: null, l2: null, why: "会社名が空", confidence: "low" };
  }

  for (const r of RULES) {
    const hitWord = r.words?.find((w) => name.includes(norm(w)));
    const hitRole = r.roleWords?.find((w) => role.includes(norm(w)));
    const hitDomain = r.domainWords?.find((w) => domain.includes(norm(w)));
    const hit = hitWord ?? hitRole ?? hitDomain;
    if (!hit) continue;

    const where = hitWord ? "社名" : hitRole ? "肩書" : "ドメイン";
    // ⚠️ 細分類は、大分類の選択肢に実在するものしか返さない
    //    （実在しない値を入れると、プロフィールで「未選択」に見える＝今回の事故の原因）
    const l2 = r.l2 && l2Options(r.l1).includes(r.l2) ? r.l2 : null;
    return {
      l1: CATEGORY_L1.includes(r.l1) ? r.l1 : null,
      l2,
      why: `${where}に「${hit}」`,
      confidence: r.confidence ?? "low",
    };
  }

  // ⚠️ 当てずっぽうで埋めない。人が決める
  return { l1: null, l2: null, why: "手がかりなし", confidence: "low" };
}

/**
 * いまDBに入っている値が、選択肢として正しいかどうか。
 * ⚠️ `"その他"` のような**選択肢に無い値**を「入っている」と数えないための関数。
 */
export function isValidCategoryL1(v: string | null | undefined): boolean {
  return !!v && CATEGORY_L1.includes(v);
}
