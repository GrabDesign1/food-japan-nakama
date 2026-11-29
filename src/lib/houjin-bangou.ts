// 国税庁 法人番号システム Web-API の呼び出し。2026-11-29。
// 純粋ロジック（検査用数字・インボイス突合）は src/lib/corporate-number.ts。
//
// STORESの登録フォームが同じことをしていたので真似した。
// 社名を打つ → 候補を出す → 選ぶと法人番号・登記住所が入る。
//
// ⚠️ `HOUJIN_BANGOU_APP_ID` が未設定なら、静かに「候補なし」を返す。
//    APIが使えなくても手入力で出店できる状態を保つ（落とさない）。
// ⚠️ 返ってくるのは**登記上の情報**。実態と違うことはある（本店移転の未登記など）。
//    審査では「実在する法人か」の材料として使い、これだけで承認しない。

const ENDPOINT = "https://api.houjin-bangou.nta.go.jp/4";

export type CorporateCandidate = {
  corporateNumber: string;
  name: string;
  nameKana: string | null;
  postalCode: string | null;
  prefecture: string | null;
  city: string | null;
  street: string | null;
  /** 画面に出す1行の住所 */
  addressLine: string;
};

export const isHoujinBangouConfigured = Boolean(process.env.HOUJIN_BANGOU_APP_ID);

/** 社名で検索する。最大10件。 */
export async function searchCorporateByName(name: string): Promise<CorporateCandidate[]> {
  const appId = process.env.HOUJIN_BANGOU_APP_ID;
  const q = name.trim();
  if (!appId || q.length < 2) return [];

  const url =
    `${ENDPOINT}/name?id=${encodeURIComponent(appId)}` +
    `&name=${encodeURIComponent(q)}&type=12&mode=2&close=0`;

  try {
    const res = await fetch(url, {
      // 国税庁側に素性を明かす必要はないが、既定のUAは避ける
      headers: { "User-Agent": "nakama-ec/1.0" },
      // 出店申請の途中で待たせすぎない
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.error(`[houjin-bangou] HTTP ${res.status}`);
      return [];
    }
    return parseCsv(await res.text()).slice(0, 10);
  } catch (e) {
    console.error("[houjin-bangou] 検索に失敗:", e instanceof Error ? e.message : e);
    return [];
  }
}

/**
 * 国税庁のCSVを読む。
 * ⚠️ 列の並びは公開仕様（type=12）。先頭から
 *    0:一連番号 1:法人番号 2:処理区分 ... 6:名称 ... 9:郵便番号
 *    10:都道府県 11:市区町村 12:丁目番地 13:国外住所 ...
 *    変わる可能性があるので、取れなければ空文字で流す（落とさない）。
 */
function parseCsv(text: string): CorporateCandidate[] {
  const out: CorporateCandidate[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const c = splitCsvLine(line);
    const corporateNumber = c[1] ?? "";
    const name = c[6] ?? "";
    if (!/^\d{13}$/.test(corporateNumber) || !name) continue;

    const postalCode = c[9] || null;
    const prefecture = c[10] || null;
    const city = c[11] || null;
    const street = c[12] || null;
    out.push({
      corporateNumber,
      name,
      nameKana: c[30] || null,
      postalCode,
      prefecture,
      city,
      street,
      addressLine: [prefecture, city, street].filter(Boolean).join(""),
    });
  }
  return out;
}

/** ダブルクォート対応の最小CSVパーサ（住所にカンマが入る）。 */
function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; } else quoted = false;
      } else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { cells.push(cur); cur = ""; }
    else cur += ch;
  }
  cells.push(cur);
  return cells;
}
