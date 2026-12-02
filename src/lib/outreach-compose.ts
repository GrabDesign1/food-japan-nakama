/**
 * 【案内メールの件名・本文を1件ずつ組み立てる】2026-12-02。
 *
 * ⚠️⚠️ **相手の仕事を推測で書かない。** 根拠は2つだけ。
 *    (1) 名簿の「業種」欄　(2) 会社名が自分で名乗っている語（「〇〇製茶」「〇〇水産」）。
 *    どちらも無い相手には、仕事に踏み込まず控えめに書く。間違った決めつけを送るより、
 *    何も言わないほうが失礼にならない。
 * ⚠️⚠️ 由来で言い回しを変える。業種欄＝「拝見し」、会社名から＝「伺い」。
 *    会社名からの読み取りは当て推量なので、断定の強さを落とす。
 * ⚠️⚠️ **勧誘を含むので特定電子メール法上は「広告」。** 送信者の氏名・住所・配信停止の
 *    方法を本文に必ず入れる（第4条）。`{UNSUB}` は送信時に実URLへ差し替える。
 *
 * ⚠️ このファイルは prisma にも環境変数にも触らない（vitest から直に呼ぶため）。
 *    DBを触る処理は `outreach.ts` 側。
 */

/** 送る組。A＝11/17宮崎の商談会にお誘いした方 / B＝それ以外の宮崎のご案内先 */
export type Batch = "A" | "B";

export type Row = {
  company?: string | null;
  person?: string | null;
  industry?: string | null;
  pref?: string | null;
  city?: string | null;
};

/** ⚠️ 「さま」を入れていないと「宮崎マルチメディア専門学校 戸田さま」→「戸田さま様へ」に
 *    なる（2026-12-03。pending に32件あった） */
const ROLE = /(ご担当者様|ご担当者様|担当者様|ご担当者|担当者|御中|各位|様|さま|サマ)$/;

const ROLEWORDS = [
  "営業・販路開拓", "営業・商品開発", "営業・販売", "製造・販売", "商品企画", "販路開拓",
  "営業部", "営業課", "営業", "販売", "購買", "広報", "商品開発", "企画", "代表取締役", "代表",
  "店主", "工場長", "事業部", "精肉・販売", "精肉", "通販", "直売所", "工房",
];

const TITLE_SPLIT =
  /(代表取締役|代表者|専務取締役|常務取締役|取締役|オーナーシェフ|総料理長|料理長|営業部長|本部長|支店長|工場長|オーナー|シェフ|専務|常務|部長|課長|店長|店主|社長|会長|理事長|主任|係長|当主|園主|杜氏|代表)/;

/** 法人格（マスク用）。⚠️ 長いものから順に並べる */
const CORP_MASK =
  /(株式会社|有限会社|合同会社|合名会社|合資会社|一般社団法人|一般財団法人|公益社団法人|公益財団法人|農事組合法人|協同組合|企業組合|医療法人|社会福祉法人)/g;

/**
 * 役職語より後ろを落とす。
 *
 * ⚠️⚠️ **切る前に法人格を隠す。** 「有限会社長友ビニールハウス」には **「社長」という並びが
 *    含まれている**ので、そのまま split すると「有限会」になる。
 *    （2026-12-03。`有限会社長田製茶` `株式会社長崎雲仙ハム` `小林製薬株式会社長谷川…` など
 *    **109件が「有限会様へ」「株式会様へ」で出るところだった**）
 */
function maskCorp(raw: string): { masked: string; holes: string[] } {
  const holes: string[] = [];
  const masked = raw.replace(CORP_MASK, (m) => {
    holes.push(m);
    return `\u0000${holes.length - 1}\u0000`;
  });
  return { masked, holes };
}

function unmaskCorp(masked: string, holes: string[]): string {
  return masked.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => holes[Number(i)]);
}

function splitAtTitle(raw: string): string {
  const { masked, holes } = maskCorp(raw);
  return unmaskCorp(masked.split(TITLE_SPLIT)[0], holes);
}

/** 人名ではない末尾の語。⚠️ これを「名」と見ると会社名が削れる */
const HONOR_WORDS = /^(ご担当者|担当者|御中|各位|様)$/;

const TRIM_CHARS = "　 ・/|,、";

/**
 * 会社名の末尾にくっついた担当者名を落とす。
 *
 * ⚠️⚠️ **手がかりは末尾の「様」。** 名簿は「株式会社不二家糟屋 昌一 様」のように、
 *    会社名・担当者名・敬称がひと続きで入っている行が多い。
 *    先に「様」を外してしまうと**担当者名かどうかを見分ける手がかりが消える**ので、
 *    敬称を落とす前にここで判定する（2026-12-02。これをやらずに50通出したあと、
 *    残り4,446件のうち約200件の件名に知らない方の個人名が載ると分かった）。
 * ⚠️ 落としすぎないよう、次をすべて満たすときだけ落とす。
 *    ・「様」で終わる
 *    ・その直前が「1〜4文字＋スペース＋1〜5文字」（姓と名の形）
 *    ・その2語が組織を表す語を含まない（営業所・工房・本店…）
 *    ・落としたあとに会社名が2文字以上残る
 */
const ORGWORD = /[店館所部課園社室局組会隊班科]|工房|農場|牧場|本店|支店|営業|センター/;
/** 法人格。⚠️ 長いものから順に並べる（「合同会社」が「会社」に食われないように） */
const CORP_RE = /(株式会社|有限会社|合同会社|合名会社|合資会社|一般社団法人|一般財団法人|農事組合法人|協同組合)/;

/** 「会社名 姓 名 様」── 姓の前にスペースがあり、切り離せる形 */
const NAME_SPACED = /^(.+?[^\s　])[ 　]([^\s　]{1,4})[ 　]([^\s　]{1,5})[ 　]?様$/;

/**
 * 「会社名＋姓」が切れ目なく続いたあとに名がある形を見つける。
 *
 * ⚠️⚠️ **どこまでが会社名か、文字だけでは決められない。**
 *    「ネスレ日本株式会社小堺 吉樹」は「ネスレ日本株式会社」＋「小堺 吉樹」だが、
 *    「合志物産販売株式会社合志物産館 志来菜彩」は全部が屋号かもしれない。
 *    見分けがつかない行は**会社名を使わない**（空を返す）。件名は地名や業種だけで作れる。
 *    他人の個人名を件名に載せるより、そのほうがよい。
 *    （2026-12-02。50通出したあと、残り4,446件のうち約200件がこの形だと分かった）
 * ⚠️ 法人格の後ろに続く部分が「館・工房・営業所」などの組織語なら、屋号とみて残す。
 */
function isAmbiguousPersonTail(s: string): boolean {
  const parts = s.split(/[ 　]+/).filter(Boolean);
  if (parts.length < 2) return false;
  const last = parts[parts.length - 1];
  const prev = parts[parts.length - 2];
  if (last.length > 5 || ORGWORD.test(last)) return false;

  const m = CORP_RE.exec(prev);
  if (!m) return false;
  const glued = prev.slice(m.index + m[0].length);
  // 法人格でちょうど終わっている（「有限会社 北村製茶」）＝人名ではない
  if (!glued) return false;
  // 「○○株式会社△△工房 豆華」のような屋号は残す
  if (ORGWORD.test(glued)) return false;
  return true;
}

/** 漢字だけの1〜4文字。日本人の名（下の名前）はほぼこの形 */
const KANJI_ONLY = /^[一-龥々]{1,4}$/;

/**
 * これを含んでいれば、末尾の人名を落としても「会社名」として通る文字列が残る。
 * ⚠️ ここに無い語しか持たない行（「獺祭桜井」「やなぎだサポート柳田」）は、
 *    人名を落とすと会社名の形が残らないので**会社名を使わない**（空を返す）。
 */
const ORGLIKE =
  /(株式会社|有限会社|合同会社|合名会社|合資会社|一般社団法人|一般財団法人|公益社団法人|公益財団法人|農事組合法人|協同組合|企業組合|医療法人|社会福祉法人|学校|大学|農協|漁協|組合|協会|連合|公社|財団|社団|法人|商店|本舗|食堂|旅館|ホテル|工房|農場|牧場|農園|果樹園|製茶|酒造|醸造|水産|畜産|乳業|製菓|製麺|ベーカリー|カフェ|ファーム|センター|[店館所部課園社室局屋])/;

/**
 * 末尾にくっついた担当者名を落とす。**落として会社名が残らないなら空を返す。**
 *
 * ⚠️⚠️ 落とすのは**漢字だけ1〜4文字**の語に限る。ひらがな・カタカナの末尾語は
 *    屋号のことが多い（「米粉Sweets専門店 さつき」「呑処 ひだまり」）。
 *    人名を消すために屋号まで消すと、件名が地名だけになって誰宛か分からなくなる。
 * ⚠️ 他人の個人名を件名に出すより、会社名を使わないほうがよい。件名は地名と業種で作れる。
 */
function stripPersonTail(raw: string): string {
  // ⚠️⚠️ **法人格を隠してから見る。** 隠さないと「株式会社」の **「社」** を組織語と取って
  //    「株式会社九州築地」→「株式会」になる（2026-12-03。テスト4本が落ちた）
  const { masked, holes } = maskCorp(raw);
  let cur = masked;
  for (let i = 0; i < 3; i++) {
    const parts = cur.split(/[ 　]+/).filter(Boolean);
    if (parts.length < 2) break;
    const last = unmaskCorp(parts[parts.length - 1], holes);
    // ⚠️ 末尾そのものが会社名の形なら落とさない（「有限会社 北村製茶」の「北村製茶」）
    if (ORGWORD.test(last) || ORGLIKE.test(last) || !KANJI_ONLY.test(last)) break;
    const rest = parts.slice(0, -1).join(" ");
    // ⚠️⚠️ 直前が「工房・農場・牧場・直売所・工場」で終わるなら、後ろは**屋号**。
    //    「高取食品株式会社／手造りとうふ工房 豆華」の「豆華」は人名ではない。
    //    「紀ノ國屋 中野」の「中野」とは字の形では見分けられないので、
    //    屋号を名乗る語をここに並べて区別する（`屋` は入れない。「○○屋 姓」が多い）
    if (/(工房|農場|牧場|直売所|工場)$/.test(unmaskCorp(parts[parts.length - 2], holes))) break;
    if (!ORGLIKE.test(unmaskCorp(rest, holes))) return ""; // 会社名の形が残らない
    cur = rest;
  }
  // 「姓 名」だけの行は会社名ではない（「兒玉 ツバサ」「原 敬」）
  const two = cur.split(/[ 　]+/).filter(Boolean);
  if (two.length === 2 && /^[一-龥々]{1,3}$/.test(two[0]) && /^[ぁ-んァ-ヶー一-龥々]{1,4}$/.test(two[1])) {
    if (!ORGLIKE.test(unmaskCorp(cur, holes))) return "";
  }

  const g = GLUED_SURNAME.exec(cur);
  if (g) {
    const head = cur.slice(0, cur.length - g[2].length);
    // ⚠️ 同じ姓が前にも出ていなければ、それは姓ではなく業種・屋号の語
    if (head.includes(g[2])) {
      const cut = unmaskCorp(head, holes);
      return ORGLIKE.test(cut) && cut.length >= 2 ? cut : "";
    }
  }
  return unmaskCorp(cur, holes);
}

/**
 * スペースが無く、組織語の直後に姓が貼りついた形。
 * 「上野果樹園上野」「今村農園今村」「あふぎ屋内山」「長門デザイン事務所長門」
 *
 * ⚠️ `屋` を入れているのはここだけ。`ORGWORD` に入れると「○○屋」という
 *    まともな屋号まで人名扱いになる。
 * ⚠️⚠️ **当てるのは「同じ姓が前にも出ている」ときだけ。**（2026-12-03）
 *    字の形だけで見ると「株式会社 松屋珈琲店」の **珈琲店** や
 *    「株式会社ムクノ 中津本社工場」の **工場** まで姓とみなして削ってしまう。
 *    この形の名簿は「上野果樹園 **上野**」「今村農園 **今村**」のように
 *    **屋号に入っている姓がもう一度くり返される**ので、それを手がかりにする。
 */
const GLUED_SURNAME =
  /(株式会社|有限会社|合同会社|農事組合法人|協同組合|[店館所部課園社室局屋])([一-龥々]{2,4})$/;

/** 会社名の末尾にくっついた担当者名を落とす。空文字＝会社名として使えない。 */
function dropTrailingPersonName(raw: string): string {
  const spaced = NAME_SPACED.exec(raw);
  if (spaced) {
    const [, head, sei, mei] = spaced;
    // ⚠️ 「ご担当者」「御中」は名ではない。これを名と見ると会社名まで削れる
    if (HONOR_WORDS.test(mei) || HONOR_WORDS.test(sei)) return raw;
    // ⚠️⚠️ 読み仮名のカッコの途中で切らない。
    //    「IL PARCO（イル パルコ） ご担当者様」を「IL PARCO（イル」にしてしまう
    //    （2026-12-03。カッコ内の読みがスペースで分かれている行で起きる）
    if (/[（(]/.test(head) && !/[）)]/.test(head)) return raw;
    if (!ORGWORD.test(sei) && !ORGWORD.test(mei)) {
      const rest = head.replace(/[　 ・/|,、]+$/, "").trim();
      if (rest.length >= 2) return rest;
    }
  }
  return raw;
}

/** 法人格だけの文字列。⚠️ これだけ残っても会社名にならない */
const CORP_FORMS = new Set([
  "株式会社", "有限会社", "合同会社", "合名会社", "合資会社", "一般社団法人", "一般財団法人",
  "公益社団法人", "公益財団法人", "農事組合法人", "協同組合", "企業組合", "医療法人", "社会福祉法人",
]);

function trimEdges(s: string): string {
  let out = s;
  while (out.length > 0 && TRIM_CHARS.includes(out[0])) out = out.slice(1);
  while (out.length > 0 && TRIM_CHARS.includes(out[out.length - 1])) out = out.slice(0, -1);
  return out.trim();
}

/**
 * 会社名から、役職・担当者名・敬称を落とす。
 * ⚠️ 名簿には人名が会社名にくっついた行が多い（「株式会社九州築地代表取締役 築地加代子」）。
 *    そのまま件名に出すと、知らない人の個人名が件名に載る。
 */
export function cleanCompany(raw?: string | null, person?: string | null): string {
  let s = (raw ?? "").trim();
  if (!s) return "";

  // ⚠️⚠️ **敬称を外す前に**、末尾の「様」を手がかりに担当者名を落とす
  s = dropTrailingPersonName(s);

  // 役職語より後ろは会社名ではない
  s = splitAtTitle(s).trim();

  for (let i = 0; i < 4; i++) {
    let s2 = s.replace(ROLE, "").trim();
    for (const w of ROLEWORDS) if (s2.endsWith(w)) s2 = s2.slice(0, -w.length).trim();
    s2 = trimEdges(s2);
    if (s2 === s) break;
    s = s2;
  }

  // お名前欄の氏名が末尾にくっついていたら落とす
  // ⚠️⚠️ **落とした結果が「有限会社」だけになるなら、落とさない。**
  //    「有限会社のざき」＋ お名前「のざき」のような行で社名が消えてしまい、
  //    宛名が「有限会社／のざき 様」と割れる（2026-12-01 の下書きで実際に起きた）。
  const p = (person ?? "").trim();
  if (p) {
    for (const cand of new Set([p, p.replace(/ /g, ""), p.replace(/　/g, "")])) {
      if (cand.length >= 2 && s.endsWith(cand) && s.length > cand.length) {
        const rest = trimEdges(s.slice(0, -cand.length));
        if (rest && !CORP_FORMS.has(rest)) s = rest;
      }
    }
  }
  const out = trimEdges(s);
  // ⚠️ 最後にもう一度。敬称を外したあとでも「○○株式会社小堺 吉樹」の形は残る
  if (isAmbiguousPersonTail(out)) return "";
  const kept = stripPersonTail(out);
  // 法人格だけ・1文字だけ残ったものは会社名として使えない
  if (kept.length < 2 || CORP_FORMS.has(kept)) return "";
  return kept;
}

/** 会社名が名乗っている語 → 仕事の言い方。⚠️ 上から順に当てるので、細かいものを先に置く */
const NAME_HINTS: [RegExp, string][] = [
  [/こめ酢|米酢|酢造|黒酢|お酢/, "お酢づくり"],
  [/味噌|みそ|醤油|しょうゆ|糀|麹/, "発酵と調味料づくり"],
  [/酒造|醸造|蔵元|酒店|酒販/, "酒づくり"],
  [/製茶|茶園|茶舗|お茶|茶業/, "お茶づくり"],
  [/水産|漁業|鮮魚|海産/, "魚と加工品の仕事"],
  [/養鶏|ブロイラー|鶏|とり/, "鶏の仕事"],
  [/養豚|豚|ポーク/, "養豚"],
  [/牧場|畜産|和牛|精肉|食肉|ミート/, "畜産とお肉の仕事"],
  [/椎茸|しいたけ|きのこ|茸/, "きのこづくり"],
  [/農園|ファーム|農場|農産|農業|青果/, "農産物づくり"],
  [/製菓|菓子|スイーツ|洋菓子|和菓子/, "お菓子づくり"],
  [/ベーカリー|パン/, "パンづくり"],
  [/製麺|麺|そば|うどん|ラーメン/, "麺づくり"],
  [/乳業|牧舎|チーズ/, "乳製品づくり"],
  [/蜂蜜|はちみつ|養蜂/, "養蜂と蜂蜜づくり"],
  [/みかん|柑橘|ゆず|柚子|マンゴー|いちご|苺|ぶどう|果樹|フルーツ/, "果物づくり"],
  [/海苔|のり/, "海苔づくり"],
  [/珈琲|コーヒー|ロースター/, "珈琲の仕事"],
  [/豆腐|とうふ/, "豆腐づくり"],
  [/漬物|つけもの|たくあん|キムチ/, "漬物づくり"],
  [/佃煮|つくだ煮/, "佃煮づくり"],
  [/乾物|干物|ひもの/, "乾物づくり"],
  [/ジェラート|アイス|氷菓/, "冷菓づくり"],
  [/塩|製塩/, "塩づくり"],
  [/油|オイル|オリーブ/, "油の仕事"],
  [/卵|たまご|タマゴ/, "卵の仕事"],
  [/米|こめ|精米/, "お米づくり"],
  [/食品|フーズ|食産|製造所|加工/, "食品づくり"],
];

/** 業種欄の言い回しを、人に向けた言い方へ直す */
const INDUSTRY_WORDS: Record<string, string> = {
  食品製造: "食品づくり", "菓子・食品製造": "お菓子と食品づくり", 食品メーカー: "食品づくり",
  菓子: "お菓子づくり", "農業・青果": "青果づくり", 農業: "農業", 農業法人: "農産物づくり",
  野菜: "野菜づくり", "畜産・食肉": "畜産とお肉の仕事", 養豚: "養豚", 豚: "養豚",
  茶: "お茶づくり", 水産: "水産の仕事", 水産加工: "水産加工", "水産・水産加工": "魚と加工品の仕事",
  "漁業・養殖・水産加工": "漁業と水産加工", 酒蔵: "酒づくり", 酒造: "酒づくり",
  "酒造・飲料": "酒と飲料づくり", 酒類: "酒づくり", 日本酒: "日本酒づくり", 焼酎: "焼酎づくり",
  ワイン: "ワインづくり", ビール醸造: "ビール醸造", 製麺: "麺づくり", 惣菜: "惣菜づくり",
  乳業: "乳製品づくり", パン: "パンづくり", 食品: "食品の仕事",
  "小売・流通": "食品を売り場へ届けるお仕事", 飲食: "お店の仕事", フレンチ: "お店の仕事",
  イタリアン: "お店の仕事", "宿泊・観光": "宿と地域のお仕事", 宿泊: "宿のお仕事",
  "酒造（日本酒）": "日本酒づくり",
};

/** 中身の無い業種欄。⚠️ そのまま文章に出すと「不明づくり」のような文になる */
const VAGUE_INDUSTRY = new Set(["不明", "未確認", "その他", "業種詳細未分類", "", "メール", "要確認"]);

/** 漠然としすぎて相手に響かない業種。会社名から読めるならそちらを優先する */
const BROAD_INDUSTRY = new Set([
  "食品製造", "菓子・食品製造", "食品メーカー", "食品", "その他", "農業", "食品の仕事", "食品づくり",
]);

/**
 * ⚠️⚠️ **地名の欄に入っている「地域未確認」は地名ではない。**
 *    名簿の取り込み時に入った目印なので、そのまま使うと
 *    「地域未確認で食にまつわるお仕事をされていると伺い」という文面が
 *    数千通飛ぶ（2026-12-01 の下書きで実際に 1,972 件そうなっていた）。
 */
const VAGUE_PLACE = new Set(["地域未確認", "不明", "未確認", "要確認", "その他", "-", "—"]);

export type WorkSource = "industry" | "name" | null;

/**
 * 仕事の言い方と、その由来を返す。
 * 由来 industry＝名簿にそう書いてある（「拝見し」と言える）。
 * 由来 name＝会社名からの読み取り（「伺い」にとどめる）。
 */
export function workPhrase(row: Row): { word: string | null; source: WorkSource } {
  const company = cleanCompany(row.company, row.person);
  const industryRaw = (row.industry ?? "").trim();

  // 「農業法人（ぶどう）」のような書き方は、括弧の中が本体
  const m = /^農業法人[（(](.+?)[）)]$/.exec(industryRaw);
  if (m) {
    const inner = m[1].trim();
    const word = /(づくり|生産|加工)$/.test(inner) ? inner : `${inner}づくり`;
    return { word, source: "industry" };
  }

  if (BROAD_INDUSTRY.has(industryRaw)) {
    for (const [pat, w] of NAME_HINTS) if (pat.test(company)) return { word: w, source: "name" };
  }

  if (industryRaw && !VAGUE_INDUSTRY.has(industryRaw)) {
    if (INDUSTRY_WORDS[industryRaw]) return { word: INDUSTRY_WORDS[industryRaw], source: "industry" };

    let t = industryRaw.replace(/^(株式会社|有限会社|合同会社|農事組合法人)/, "").trim();
    t = t.replace(/;/g, "・").replace(/\|/g, "・").replace(/ {2}/g, " ").trim();

    // ⚠️ 業種欄の括弧が会社名と同じことを繰り返している行がある
    //    （「養豚（観音池ポーク）・加工」＋ 会社名「観音池ポーク」）。重複は落とす。
    for (const inner of [...t.matchAll(/[（(]([^（）()]+)[）)]/g)].map((x) => x[1])) {
      if (inner && company.includes(inner)) {
        t = trimEdges(t.replace(new RegExp(`[（(]${escapeRe(inner)}[）)]`), ""));
      }
    }

    // 業種欄に会社名がそのまま入っている行は使わない
    const looksLikeCompanyName =
      !!company && (t.startsWith(company.slice(0, 4)) || t.includes("株式会社") || t.includes("有限会社"));
    if (t && !looksLikeCompanyName && t.length <= 26) return { word: t, source: "industry" };
  }

  for (const [pat, w] of NAME_HINTS) if (pat.test(company)) return { word: w, source: "name" };
  return { word: null, source: null };
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * 件名・本文に出す地名を1つ決める。市町村があればそちら、無ければ県。
 * ⚠️ 市町村欄に住所がまるごと入っている行がある（「宮崎県宮崎市橘通西4-6-7」）。
 *    番地まで件名に出さない。市区町村までで切る。
 */
export function place(pref?: string | null, city?: string | null): string | null {
  const p = (pref ?? "").trim();
  let c = (city ?? "").trim();

  if (VAGUE_PLACE.has(c)) c = "";
  if (c) {
    if (p && c.startsWith(p)) c = c.slice(p.length).trim();
    const m = /([一-龥ぁ-んァ-ヶ]{2,8}?[市区町村])/.exec(c);
    if (m) c = m[1];
    else if (/[0-9０-９\-－丁目番地]/.test(c)) c = "";
    if (c.length < 2) c = "";
  }

  const pp = VAGUE_PLACE.has(p) ? "" : p;
  return c || pp || null;
}

/** 件名の上限。⚠️ これを超えると受信箱で切れて、肝心の社名が見えない */
export const SUBJECT_MAX = 42;

/**
 * 件名を作る。⚠️ **長すぎるときは切り捨てず、語順を変えて収める。**
 *    途中で切れた件名は、それだけで読まれない。
 */
export function subject(row: Row): string {
  const nm = cleanCompany(row.company, row.person);
  const { word } = workPhrase(row);
  const pl = place(row.pref, row.city);

  if (!nm) {
    if (word && pl) return `${pl}の${word}を、仲間マルシェと卸の売り場へ`;
    if (word) return `${word}を、仲間マルシェと卸の売り場へ`;
    if (pl) return `${pl}の食を、仲間マルシェと卸の売り場へ｜FOOD JAPAN NAKAMA`;
    return "仲間マルシェと卸の「売りたい」のご案内｜FOOD JAPAN NAKAMA";
  }

  const cands: string[] = [];
  if (word && pl) cands.push(`${nm}様の${word}を、仲間マルシェと卸の売り場へ｜${pl}`);
  if (word) cands.push(`${nm}様の${word}を、仲間マルシェと卸の売り場へ`);
  if (word) cands.push(`${word}を、仲間マルシェと卸の売り場へ｜${nm}様`);
  if (pl) cands.push(`${nm}様へ｜${pl}の食を、仲間マルシェと卸の売り場へ`);
  cands.push(`${nm}様へ｜仲間マルシェと卸の「売りたい」のご案内`);
  cands.push(`仲間マルシェと卸の「売りたい」のご案内｜${nm}様`);

  for (const c of cands) if (c.length <= SUBJECT_MAX) return c;
  return cands[cands.length - 1];
}

/**
 * ⚠️⚠️ **特定電子メール法 第4条の表示。** 送信者の氏名・住所・配信停止の方法。
 *    住所を書かないと違反になる。会社ページの住所と必ず同じにすること
 *    （`src/app/(public)/company/page.tsx`）。
 */
export const SIGNATURE = `FOOD JAPAN SUMMIT 実行委員長
株式会社グラブデザイン　梅原 卓也
〒102-0073 東京都千代田区九段北1丁目2-1
https://nagoya.food-japan-summit.jp/`;

/**
 * ⚠️⚠️ **料金は `/pricing` と `ec-core.ts` に合わせること。** 2026-12-02 の時点で
 *    産直15%・卸10%は EC（仲間マルシェ）の**売り手**手数料（`FEE_PLAN_STANDARD` /
 *    `FEE_PLAN_WHOLESALE`）。「売りたい」台帳の取引に売買手数料はかからず、
 *    かかるのは**初回の問い合わせを開くとき 1,100円**（紹介クレジット1枚）だけ。
 *    2026-12-01 の下書きは「売れたときだけ手数料（マルシェ15%・卸10%）」とだけ書いていて、
 *    台帳側の 1,100円 に触れていなかった。
 * ⚠️⚠️ **ここに書いてよいのは、確かめられることだけ。**
 *    2026-12-01 の下書きには「紀ノ國屋やベイシアのような買い手も見ています」と書いていたが、
 *    その2社が宮崎の商談会に来ていた事実を確認できなかったので外した。
 *    確かめていない社名を数千通に書かない。
 */
export function offer(_batch: Batch): string {
  // ⚠️⚠️ **この4行はユーザーが文面ごと指定したもの（2026-12-02）。**
  //    言い回しを勝手に整えない。A・B で出し分けもしない。
  return `■ 売りたい ── 小売・流通・飲食のバイヤーへ
　卸の条件（ロット・価格帯・出荷の目安）を添えて、1品から出せます。
　小売・流通・飲食の買い手に見ていただく場です。
　また貴社のBtoBのサービスも掲載できます。

■ 仲間マルシェ ── お客様へ直接
　つくり手から消費者へ、そのまま買っていただける売り場です。
　育て方や背景、食べ方まで書けるので、店頭では伝えきれないことが伝わります。

会員登録・商品の掲載・案件の閲覧・問い合わせの送信は無料です。
カードの登録も要りません。お金がかかるのは、次の2つだけです。
　・仲間マルシェで売れたとき … 売上から手数料（産直15%／卸10%）
　・自社の「売りたい」に届いた問い合わせを、最初に開くとき … 1件 1,100円
　　（開いたあとは、同じ相手と何往復しても無料です）

▼ 事業者の方へ　https://nakama.food-japan-summit.jp/business
▼ 会員登録　　　https://nakama.food-japan-summit.jp/signup
▼ 利用料金　　　https://nakama.food-japan-summit.jp/pricing`;
}

/** 本文に差し込む配信停止URLの目印。⚠️ 送信の直前に実URLへ置き換える */
export const UNSUB_PLACEHOLDER = "{UNSUB}";

/**
 * 本文を作る。
 * ⚠️⚠️ **A と B で冒頭を変える。** B は 11/17 の商談会にお誘いしていない。
 *    送っていないご案内を「お送りしていました」と書くと、最初の2行で嘘になる。
 */
export function body(row: Row, batch: Batch): string {
  const nm = cleanCompany(row.company, row.person);
  const { word, source } = workPhrase(row);
  const pl = place(row.pref, row.city);

  let pn = (row.person ?? "").trim();
  const flat = (x: string) => x.replace(/[\s　]/g, "");
  // ⚠️ 会社名と同じ文字列を「様」付きでもう一度出さない（宛名が二重になる）
  if (pn && nm && (flat(pn) === flat(nm) || (flat(nm).endsWith(flat(pn)) && flat(pn).length >= 2))) pn = "";

  const atena = pn ? `${pn} 様` : "ご担当者様";
  const head = nm ? `${nm}\n${atena}` : atena;

  let lead: string;
  if (word && source === "industry" && pl) lead = `${pl}で${word}に取り組んでいらっしゃることを拝見し、ご連絡しました。`;
  else if (word && source === "industry") lead = `${word}に取り組んでいらっしゃることを拝見し、ご連絡しました。`;
  else if (word && pl) lead = `${pl}で${word}をされていると伺い、ご連絡しました。`;
  else if (word) lead = `${word}をされていると伺い、ご連絡しました。`;
  else if (pl) lead = `${pl}で食にまつわるお仕事をされていると伺い、ご連絡しました。`;
  else lead = "食にまつわるお仕事をされていると伺い、ご連絡しました。";

  // ⚠️⚠️ **B にサミットの話を書かない**（2026-12-02 ユーザー指示
  //    「参加してないので、ワザワザサミットに触れることはないかと思う」）。
  //    B は 11/17 の商談会にもサミットにも参加していない。こちらの都合で名前を出しても、
  //    相手には身に覚えがない話にしかならない。名乗りと、場の説明だけにする。
  //    ⚠️ 差出人名（FOOD JAPAN SUMMIT 実行委員会）と署名の肩書は残す。
  //       これは「誰が送ったか」の表示であって、相手に関わりがあったという話ではない。
  const opening =
    batch === "A"
      ? `FOOD JAPAN SUMMIT 実行委員会、株式会社グラブデザインの梅原卓也です。
11月17日に宮崎で開いた商談会のご案内をお送りしていました。その節はありがとうございました。`
      : `株式会社グラブデザインの梅原卓也と申します。`;

  const bridge =
    batch === "A"
      ? `商談会は一日で終わってしまいます。
せっかく知ったつくり手の方とのご縁が、その日限りで途切れてしまうのが
ずっともったいないと思っていました。
会期のあとも、つくり手と買い手が続けて出会える場として
「FOOD JAPAN NAKAMA」をつくりました。出していただける場所が2つあります。`
      : `つくり手と、小売・流通・飲食の買い手が続けて出会える場として
「FOOD JAPAN NAKAMA」をつくりました。出していただける場所が2つあります。`;

  return `${head}

${opening}

${lead}

${bridge}

${offer(batch)}

まず1品だけ、載せてみていただけませんか。
写真とひとことがあれば出せます。ご不明な点はこのメールにご返信ください。

${SIGNATURE}
───────────────
今後のご案内が不要でしたら、このメールにご返信いただくか、
下記からお手続きください。以後お送りしません。
${UNSUB_PLACEHOLDER}`;
}

/** 1件分の下書き */
export function compose(row: Row, batch: Batch): { subject: string; body: string } {
  return { subject: subject(row), body: body(row, batch) };
}
