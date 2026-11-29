import { describe, it, expect } from "vitest";
import { signUnsubToken, verifyUnsubToken, normalizeEmail } from "../mail-unsub-core";

const KEY = "test-key-0123456789";

describe("配信停止トークン", () => {
  it("作って検証すると、元のアドレスが戻る", () => {
    const t = signUnsubToken("Foo@Example.com", KEY);
    expect(verifyUnsubToken(t, KEY)).toBe("foo@example.com");
  });

  it("⚠️ URLにアドレスが平文で出ない", () => {
    const t = signUnsubToken("foo@example.com", KEY);
    expect(t).not.toContain("@");
    expect(t).not.toContain("example.com");
  });

  it("⚠️ 署名を1文字でも変えたら受け付けない", () => {
    const t = signUnsubToken("foo@example.com", KEY);
    const [p, s] = t.split(".");
    const broken = `${p}.${s.slice(0, -1)}${s.endsWith("A") ? "B" : "A"}`;
    expect(verifyUnsubToken(broken, KEY)).toBeNull();
  });

  it("⚠️ 中身（アドレス）を差し替えたら受け付けない", () => {
    const mine = signUnsubToken("foo@example.com", KEY);
    const other = signUnsubToken("bar@example.com", KEY);
    const forged = `${other.split(".")[0]}.${mine.split(".")[1]}`;
    expect(verifyUnsubToken(forged, KEY)).toBeNull();
  });

  it("⚠️ 鍵が違えば通らない", () => {
    const t = signUnsubToken("foo@example.com", KEY);
    expect(verifyUnsubToken(t, "another-key")).toBeNull();
  });

  it("壊れた入力で落ちない", () => {
    for (const bad of ["", ".", "abc", "a.b", "....", "%%%.$$$", "x".repeat(500)]) {
      expect(verifyUnsubToken(bad, KEY)).toBeNull();
    }
  });

  it("⚠️ 署名が合っても、中身がメール形式でなければ弾く", () => {
    // 「メールではない文字列」を正しい鍵で署名したものを作る
    const payload = Buffer.from("not-an-email", "utf8")
      .toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const { createHmac } = require("node:crypto") as typeof import("node:crypto");
    const sig = createHmac("sha256", KEY).update(payload).digest()
      .toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "").slice(0, 32);
    expect(verifyUnsubToken(`${payload}.${sig}`, KEY)).toBeNull();
  });

  it("大文字・前後の空白は同じ人として扱う", () => {
    expect(normalizeEmail("  A@B.COM ")).toBe("a@b.com");
    expect(verifyUnsubToken(signUnsubToken(" A@B.com ", KEY), KEY)).toBe("a@b.com");
  });
});
