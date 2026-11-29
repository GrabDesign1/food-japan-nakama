import { describe, it, expect } from "vitest";
import {
  verifyResendSignature,
  makeResendSignature,
  classifyBounce,
  shouldSuppressSoft,
  WEBHOOK_TOLERANCE_SEC,
} from "../mail-webhook-core";

const SECRET = "whsec_" + Buffer.from("0123456789abcdef0123456789abcdef").toString("base64");
const NOW = 1_800_000_000;
const ID = "msg_abc";
const TS = String(NOW);
const BODY = JSON.stringify({ type: "email.bounced", data: { to: ["x@example.com"] } });

const base = { id: ID, timestamp: TS, body: BODY, secret: SECRET, nowSec: NOW };

describe("Resend webhook の署名検証", () => {
  it("正しい署名は通る", () => {
    const sig = makeResendSignature(ID, TS, BODY, SECRET);
    expect(verifyResendSignature({ ...base, signature: sig }).ok).toBe(true);
  });

  it("⚠️ 署名が無ければ拒否（誰でも任意の人を配信停止にできてしまう）", () => {
    const r = verifyResendSignature({ ...base, signature: null });
    expect(r.ok).toBe(false);
  });

  it("⚠️ 鍵が未設定なら拒否（フェイルクローズ）", () => {
    const r = verifyResendSignature({ ...base, secret: "", signature: "v1,x" });
    expect(r).toEqual({ ok: false, reason: "secret not configured" });
  });

  it("⚠️ 本文を1文字でも変えたら拒否", () => {
    const sig = makeResendSignature(ID, TS, BODY, SECRET);
    expect(verifyResendSignature({ ...base, body: BODY + " ", signature: sig }).ok).toBe(false);
  });

  it("⚠️ 別の鍵で作った署名は拒否", () => {
    const other = "whsec_" + Buffer.from("ffffffffffffffffffffffffffffffff").toString("base64");
    const sig = makeResendSignature(ID, TS, BODY, other);
    expect(verifyResendSignature({ ...base, signature: sig }).ok).toBe(false);
  });

  it("⚠️ 古いリクエストの投げ直し（リプレイ）を拒否", () => {
    const oldTs = String(NOW - WEBHOOK_TOLERANCE_SEC - 1);
    const sig = makeResendSignature(ID, oldTs, BODY, SECRET);
    const r = verifyResendSignature({ ...base, timestamp: oldTs, signature: sig });
    expect(r).toEqual({ ok: false, reason: "timestamp out of tolerance" });
  });

  it("許容範囲内の時刻なら通る（未来方向のずれも）", () => {
    for (const d of [-200, 0, 200]) {
      const ts = String(NOW + d);
      const sig = makeResendSignature(ID, ts, BODY, SECRET);
      expect(verifyResendSignature({ ...base, timestamp: ts, signature: sig }).ok).toBe(true);
    }
  });

  it("署名が複数並んでいても、1つ合えば通る（鍵の入れ替え中）", () => {
    const good = makeResendSignature(ID, TS, BODY, SECRET);
    expect(verifyResendSignature({ ...base, signature: `v1,ZmFrZQ== ${good}` }).ok).toBe(true);
  });

  it("壊れた入力で落ちない", () => {
    for (const sig of ["", "v1", ",", "v1,", "xxxx"]) {
      expect(verifyResendSignature({ ...base, signature: sig }).ok).toBe(false);
    }
    expect(verifyResendSignature({ ...base, timestamp: "abc", signature: "v1,x" }).ok).toBe(false);
  });
});

describe("バウンスの種類", () => {
  it("迷惑メール報告は complaint", () => {
    expect(classifyBounce("email.complained")).toBe("complaint");
  });
  it("宛先が存在しない＝hard", () => {
    expect(classifyBounce("email.bounced", "Permanent")).toBe("hard");
    expect(classifyBounce("email.bounced", "hard_bounce")).toBe("hard");
  });
  it("一時的＝soft", () => {
    expect(classifyBounce("email.bounced", "Transient")).toBe("soft");
    expect(classifyBounce("email.bounced", "soft")).toBe("soft");
  });
  it("⚠️ 種類が分からないバウンスは soft（即停止すると生きている宛先を切る）", () => {
    expect(classifyBounce("email.bounced", null)).toBe("soft");
    expect(classifyBounce("email.bounced", "なにか")).toBe("soft");
  });
  it("配信成功などは other（何もしない）", () => {
    expect(classifyBounce("email.delivered")).toBe("other");
    expect(classifyBounce("email.sent")).toBe("other");
  });
});

describe("soft バウンスの打ち切り", () => {
  it("3回目で止める", () => {
    expect(shouldSuppressSoft(1)).toBe(false);
    expect(shouldSuppressSoft(2)).toBe(false);
    expect(shouldSuppressSoft(3)).toBe(true);
    expect(shouldSuppressSoft(4)).toBe(true);
  });
});

describe("⚠️ 鍵の解釈ちがいに耐える（2026-11-30 の実障害）", () => {
  const signWith = (key: Buffer) => {
    const { createHmac } = require("node:crypto") as typeof import("node:crypto");
    return `v1,${createHmac("sha256", key).update(`${ID}.${TS}.${BODY}`).digest("base64")}`;
  };

  it("base64デコードした鍵（Svixの標準）で通る", () => {
    const key = Buffer.from(SECRET.replace(/^whsec_/, ""), "base64");
    expect(verifyResendSignature({ ...base, signature: signWith(key) }).ok).toBe(true);
  });

  it("鍵を文字列のまま使う実装でも通る", () => {
    const key = Buffer.from(SECRET.replace(/^whsec_/, ""), "utf8");
    expect(verifyResendSignature({ ...base, signature: signWith(key) }).ok).toBe(true);
  });

  it("whsec_ を含めた文字列でも通る", () => {
    expect(verifyResendSignature({ ...base, signature: signWith(Buffer.from(SECRET, "utf8")) }).ok).toBe(true);
  });

  it("⚠️ 候補を増やしても、まったく違う鍵は通らない", () => {
    const other = Buffer.from("totally-different-secret", "utf8");
    expect(verifyResendSignature({ ...base, signature: signWith(other) }).ok).toBe(false);
  });

  it("前後に空白が混ざった鍵でも通る（貼り付け事故）", () => {
    const key = Buffer.from(SECRET.replace(/^whsec_/, ""), "base64");
    const r = verifyResendSignature({ ...base, secret: `  ${SECRET}\n`, signature: signWith(key) });
    expect(r.ok).toBe(true);
  });
});
