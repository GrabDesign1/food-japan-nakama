import { describe, it, expect } from "vitest";
import {
  normalizeCorporateNumber,
  isValidCorporateNumber,
  toInvoiceNumber,
  checkInvoiceAgainstCorporate,
} from "../corporate-number";

// 国税庁から実際に引いた実在の番号（株式会社グラブデザイン）
const GRAB = "9010001091731";

describe("normalizeCorporateNumber", () => {
  it("ハイフン・空白・全角を落として13桁にする", () => {
    expect(normalizeCorporateNumber("9010-0010-91731")).toBe(GRAB);
    expect(normalizeCorporateNumber(" 9010001091731 ")).toBe(GRAB);
    expect(normalizeCorporateNumber("９０１０００１０９１７３１")).toBe(GRAB);
  });
});

describe("isValidCorporateNumber（検査用数字）", () => {
  it("実在の番号は通る", () => {
    expect(isValidCorporateNumber(GRAB)).toBe(true);
  });

  it("1桁でも打ち間違えると弾ける", () => {
    // 末尾を変える
    expect(isValidCorporateNumber("9010001091732")).toBe(false);
    // 途中を変える
    expect(isValidCorporateNumber("9010001091631")).toBe(false);
  });

  it("検査用数字が違えば弾ける", () => {
    expect(isValidCorporateNumber("1010001091731")).toBe(false);
  });

  it("桁数が違えば弾ける", () => {
    expect(isValidCorporateNumber("901000109173")).toBe(false);
    expect(isValidCorporateNumber("90100010917310")).toBe(false);
    expect(isValidCorporateNumber("")).toBe(false);
    expect(isValidCorporateNumber("abcdefghijklm")).toBe(false);
  });
});

describe("toInvoiceNumber", () => {
  it("T＋13桁にする", () => expect(toInvoiceNumber(GRAB)).toBe(`T${GRAB}`));
  it("不正な番号は null", () => expect(toInvoiceNumber("9010001091732")).toBeNull());
});

describe("checkInvoiceAgainstCorporate", () => {
  it("一致すれば ok", () => {
    const r = checkInvoiceAgainstCorporate(`T${GRAB}`, GRAB);
    expect(r.status).toBe("ok");
  });

  it("別法人の番号なら mismatch（なりすまし・取り違えを拾う）", () => {
    const r = checkInvoiceAgainstCorporate("T5010401067252", GRAB);
    expect(r.status).toBe("mismatch");
    expect(r.message).toContain("一致しません");
  });

  it("形が違えば invalid", () => {
    expect(checkInvoiceAgainstCorporate("1234567890123", GRAB).status).toBe("invalid");
    expect(checkInvoiceAgainstCorporate("T12345", GRAB).status).toBe("invalid");
  });

  it("検査用数字が合わなければ invalid（打ち間違い）", () => {
    expect(checkInvoiceAgainstCorporate("T9010001091732", null).status).toBe("invalid");
  });

  it("未登録は missing（免税事業者なので異常ではない）", () => {
    const r = checkInvoiceAgainstCorporate(null, GRAB);
    expect(r.status).toBe("missing");
    expect(r.message).toContain("免税事業者");
  });

  it("ハイフンや小文字tも受ける", () => {
    expect(checkInvoiceAgainstCorporate(`t${GRAB}`, GRAB).status).toBe("ok");
    expect(checkInvoiceAgainstCorporate(`T-9010-0010-91731`, GRAB).status).toBe("ok");
  });

  it("法人番号が未取得でも、形式が正しければ ok（突合はしない）", () => {
    const r = checkInvoiceAgainstCorporate(`T${GRAB}`, null);
    expect(r.status).toBe("ok");
    expect(r.message).toContain("突合はしていません");
  });
});
