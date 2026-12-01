// 「誰に・何通まで送るか」のテスト（2026-12-02）。
//
// ⚠️⚠️ ここが壊れると、止めてと言われた人に送る／新しいドメインで一気に出して
//    評価を落とす、という取り返しのつかない事故になる。
import { describe, it, expect } from "vitest";
import {
  warmupLimit,
  WARMUP_PER_DAY,
  isSendableEmail,
  fillUnsub,
  pickSendable,
  percentDone,
  daysLeft,
  isRetryable,
  SEND_INTERVAL_MS,
} from "@/lib/outreach-core";
import { UNSUB_PLACEHOLDER } from "@/lib/outreach-compose";

describe("warmupLimit", () => {
  it("初日は少なく、日を追って増える", () => {
    expect(warmupLimit(0)).toBe(50);
    expect(warmupLimit(1)).toBe(100);
    expect(warmupLimit(2)).toBe(200);
  });

  it("最後の値で頭打ちになる（際限なく増えない）", () => {
    const last = WARMUP_PER_DAY[WARMUP_PER_DAY.length - 1];
    expect(warmupLimit(99)).toBe(last);
  });

  it("負の日数は0（画面の計算違いで送り出さない）", () => {
    expect(warmupLimit(-1)).toBe(0);
  });
});

describe("isSendableEmail", () => {
  it("ふつうのアドレスは通る", () => {
    expect(isSendableEmail("Info@Example.co.jp")).toBe(true);
  });

  it("形が壊れているものは弾く", () => {
    for (const v of ["", "  ", "example.co.jp", "a@b", "a b@example.com", "@example.com"]) {
      expect(isSendableEmail(v)).toBe(false);
    }
  });

  it("⚠️ 全角が混ざった行を弾く（名簿にある）", () => {
    expect(isSendableEmail("ｉｎｆｏ@example.com")).toBe(false);
    expect(isSendableEmail("info@例え.jp")).toBe(false);
  });
});

describe("fillUnsub", () => {
  const b = `本文です。\n${UNSUB_PLACEHOLDER}`;

  it("目印をURLに差し替える", () => {
    expect(fillUnsub(b, "https://x.test/u/abc")).toBe("本文です。\nhttps://x.test/u/abc");
  });

  it("⚠️⚠️ 目印が無い本文は送らせない（null を返す）", () => {
    expect(fillUnsub("配信停止リンクの無い本文", "https://x.test/u/abc")).toBeNull();
  });

  it("⚠️ URLでないものは受け付けない", () => {
    expect(fillUnsub(b, "/u/abc")).toBeNull();
    expect(fillUnsub(b, "")).toBeNull();
  });
});

describe("pickSendable", () => {
  const c = (id: string, email: string, batch = "A") => ({ id, email, batch });

  it("⚠️⚠️ 停止リストに載っている人は送らない", () => {
    const r = pickSendable([c("1", "stop@x.test"), c("2", "ok@x.test")], new Set(["stop@x.test"]), 10);
    expect(r.send.map((x) => x.id)).toEqual(["2"]);
    expect(r.skip).toEqual([{ id: "1", reason: "suppressed" }]);
  });

  it("大文字違いでも同じ人として止める", () => {
    const r = pickSendable([c("1", "STOP@X.test")], new Set(["stop@x.test"]), 10);
    expect(r.send).toEqual([]);
  });

  it("A を B より先に送る", () => {
    const r = pickSendable([c("b1", "b@x.test", "B"), c("a1", "a@x.test", "A")], new Set(), 10);
    expect(r.send.map((x) => x.id)).toEqual(["a1", "b1"]);
  });

  it("上限を超えて送らない", () => {
    const list = Array.from({ length: 10 }, (_, i) => c(String(i), `u${i}@x.test`));
    expect(pickSendable(list, new Set(), 3).send).toHaveLength(3);
  });

  it("同じアドレスが2回あっても1回だけ", () => {
    const r = pickSendable([c("1", "a@x.test"), c("2", "A@x.test")], new Set(), 10);
    expect(r.send).toHaveLength(1);
    expect(r.skip).toEqual([{ id: "2", reason: "duplicate" }]);
  });

  it("形の壊れたアドレスは送らずに理由を残す", () => {
    const r = pickSendable([c("1", "こわれている")], new Set(), 10);
    expect(r.send).toEqual([]);
    expect(r.skip).toEqual([{ id: "1", reason: "invalid" }]);
  });

  it("空でも落ちない", () => {
    expect(pickSendable([], new Set(), 10)).toEqual({ send: [], skip: [] });
  });
});

describe("percentDone / daysLeft", () => {
  it("送った分と送らないと決めた分を進捗に数える", () => {
    expect(percentDone({ total: 100, sent: 40, pending: 50, failed: 0, skipped: 10 })).toBe(50);
  });

  it("0件なら0%（0除算しない）", () => {
    expect(percentDone({ total: 0, sent: 0, pending: 0, failed: 0, skipped: 0 })).toBe(0);
  });

  it("残り日数を切り上げで出す", () => {
    expect(daysLeft(450, 200)).toBe(3);
    expect(daysLeft(0, 200)).toBe(0);
  });

  it("1日0通なら『分からない』（Infinity を画面に出さない）", () => {
    expect(daysLeft(100, 0)).toBeNull();
  });
});

describe("isRetryable", () => {
  it("⚠️⚠️ 回数制限は、やり直せる失敗（failed にして永久に送らないのは誤り）", () => {
    expect(isRetryable("429 Too Many Requests")).toBe(true);
    expect(isRetryable(new Error("rate_limit_exceeded"))).toBe(true);
  });

  it("一時的な通信の失敗もやり直す", () => {
    for (const m of ["ETIMEDOUT", "socket hang up", "fetch failed", "503 Service Unavailable"]) {
      expect(isRetryable(m)).toBe(true);
    }
  });

  it("⚠️ 宛先が存在しない類はやり直さない（投げ直すほど評価が落ちる）", () => {
    for (const m of ["validation_error: invalid to field", "422 Unprocessable Entity", ""]) {
      expect(isRetryable(m)).toBe(false);
    }
  });
});

describe("SEND_INTERVAL_MS", () => {
  it("⚠️ 0 ではない（毎秒2通の制限に当たる）", () => {
    expect(SEND_INTERVAL_MS).toBeGreaterThan(0);
  });
});
