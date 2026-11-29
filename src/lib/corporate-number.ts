// 法人番号の純粋ロジック（DB・ネットワーク非依存。vitestの対象）。2026-11-29。
//
// STORESの登録フォームが国税庁のデータで住所まで自動補完していたのを受けて入れた。
// NAKAMAで効く理由：
//   ① 特商法の所在地を手入力させない＝誤記が消える
//   ② **本人確認の材料になる**。destination charge ではチャージバックをNAKAMAが
//      かぶるので、「実在する法人か」が1件あたりの上限（30万円）を上げる判断に直結する
//   ③ **インボイス番号と突合できる**。適格請求書発行事業者の登録番号は
//      `T` ＋ 13桁の法人番号。食い違えば入力ミスかなりすましなので、事務局に警告を出す
//
// ⚠️ DBやfetchを書かないこと。vitest が `@/` を解決できず落ちる
//    （billing-core.ts / billing.ts と同じ分け方）。

/** 13桁の数字だけを取り出す（ハイフン・全角・空白を許す）。 */
export function normalizeCorporateNumber(raw: string): string {
  return raw
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/\D/g, "");
}

/**
 * 法人番号の検査用数字を照合する。
 *
 * 国税庁の仕様：先頭1桁が検査用数字、残り12桁が基礎番号。
 *   検査用数字 = 9 −（ Σ(n=1..12) Pn × Qn ） mod 9
 *   Pn＝基礎番号の下位からn桁目、Qn＝nが奇数なら1・偶数なら2
 *
 * ⚠️ これで「桁の打ち間違い」はほぼ弾ける。実在確認は別（APIで引く）。
 */
export function isValidCorporateNumber(raw: string): boolean {
  const n = normalizeCorporateNumber(raw);
  if (!/^\d{13}$/.test(n)) return false;

  const check = Number(n[0]);
  const base = n.slice(1); // 12桁
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    // 下位から数えて i+1 桁目
    const digit = Number(base[11 - i]);
    const weight = (i + 1) % 2 === 1 ? 1 : 2;
    sum += digit * weight;
  }
  return check === 9 - (sum % 9);
}

/** 適格請求書発行事業者の登録番号（`T` ＋ 13桁）に直す。 */
export function toInvoiceNumber(corporateNumber: string): string | null {
  const n = normalizeCorporateNumber(corporateNumber);
  if (!isValidCorporateNumber(n)) return null;
  return `T${n}`;
}

export type InvoiceMatch =
  | { status: "ok"; message: string }
  | { status: "missing"; message: string }
  | { status: "mismatch"; message: string }
  | { status: "invalid"; message: string };

/**
 * 会員が入力したインボイス登録番号と、登記から引いた法人番号を突き合わせる。
 * ⚠️ 免税事業者は登録番号を持たない。**無いこと自体は異常ではない**ので missing は警告止まり。
 */
export function checkInvoiceAgainstCorporate(
  invoiceRegNo: string | null | undefined,
  corporateNumber: string | null | undefined
): InvoiceMatch {
  const corp = corporateNumber ? normalizeCorporateNumber(corporateNumber) : "";
  const inv = (invoiceRegNo ?? "").trim().toUpperCase().replace(/\s|-/g, "");

  if (!inv) {
    return { status: "missing", message: "インボイス登録番号が未登録です（免税事業者なら問題ありません）。" };
  }
  if (!/^T\d{13}$/.test(inv)) {
    return { status: "invalid", message: `登録番号の形が違います（${inv}）。「T」＋13桁の数字です。` };
  }
  const invDigits = inv.slice(1);
  if (!isValidCorporateNumber(invDigits)) {
    return { status: "invalid", message: `登録番号の検査用数字が合いません（${inv}）。打ち間違いの可能性があります。` };
  }
  if (!corp) {
    return { status: "ok", message: `登録番号は正しい形式です（${inv}）。法人番号が未取得のため突合はしていません。` };
  }
  if (invDigits !== corp) {
    return {
      status: "mismatch",
      message: `⚠️ 登録番号（${inv}）と登記の法人番号（${corp}）が一致しません。別法人の番号か、打ち間違いです。`,
    };
  }
  return { status: "ok", message: `登記の法人番号と一致しています（${inv}）。` };
}
