/**
 * 【値引きの計算】2026-11-29。STORESの「クーポン・まとめ割」を実査して作った。
 *
 * ⚠️⚠️ **このファイルはDBに触らない。** `@/` も import しない。
 *    理由：vitest が `@/` を解決できず、DBを掴むとテストが書けなくなるため（実際に踏んだ）。
 *    DBを読む処理は `src/lib/discount.ts` 側に置くこと。
 *
 * ⚠️⚠️ **手数料は「割引後の小計」にかける。**
 *    割引前にかけると、出店者が値引きしたのに NAKAMA の取り分が減らず、
 *    値引きぶんを出店者が丸ごとかぶることになる。それは約束と違う。
 *
 * 2種類だけにしてある：
 *   volume（まとめて割）… 数量で**自動**。B2B卸のロット割はこれ。コード入力は要らない。
 *   coupon（クーポン）  … **コード入力**で効く。展示会で配る、商談のきっかけに使う。
 */

export type DiscountKind = "coupon" | "volume";
/** percent＝率(%)／amount＝円／free_shipping＝送料無料 */
export type DiscountValueType = "percent" | "amount" | "free_shipping";

export type DiscountRule = {
  id: string;
  kind: DiscountKind;
  name: string;
  /** coupon のときだけ。大文字英数字。 */
  code: string | null;
  isActive: boolean;
  valueType: DiscountValueType;
  /** percent なら 1〜100、amount なら円。free_shipping では使わない。 */
  value: number;
  /** volume：この個数以上で効く */
  minQuantity: number | null;
  /** coupon：この金額以上の購入で使える（税込・割引前） */
  minSubtotal: number | null;
  /** coupon：発行数の上限。null＝無制限 */
  maxRedemptions: number | null;
  /** coupon：1人1回まで */
  oncePerMember: boolean;
  redeemedCount: number;
  startsAt: Date | null;
  endsAt: Date | null;
  /** 対象アイテム。**空＝すべてのアイテム** */
  offeringIds: string[];
};

export type DiscountLine = {
  offeringId: string;
  quantity: number;
  /** その行の合計（税込） */
  lineTotal: number;
};

export type AppliedDiscount = {
  id: string;
  name: string;
  kind: DiscountKind;
  /** 小計から引く額（円）。送料無料のときは 0。 */
  amountOff: number;
  freeShipping: boolean;
};

export type DiscountResult = {
  applied: AppliedDiscount[];
  /** 値引き後の小計 */
  subtotal: number;
  /** 小計からの値引き合計 */
  amountOff: number;
  /** 送料を 0 にするか */
  freeShipping: boolean;
  /** コードを入れたのに効かなかった理由。効いたとき・入れていないときは undefined */
  couponError?: string;
};

/** 期間の内か。境界は含む。 */
function inPeriod(r: DiscountRule, now: Date): boolean {
  if (r.startsAt && now.getTime() < r.startsAt.getTime()) return false;
  if (r.endsAt && now.getTime() > r.endsAt.getTime()) return false;
  return true;
}

/** そのルールが対象にしている行だけ取り出す。offeringIds が空なら全部。 */
function targetLines(r: DiscountRule, lines: DiscountLine[]): DiscountLine[] {
  if (r.offeringIds.length === 0) return lines;
  const set = new Set(r.offeringIds);
  return lines.filter((l) => set.has(l.offeringId));
}

/**
 * 値引き額を出す。
 * ⚠️ **対象額を超えて引かない。** 超えると小計がマイナスになり、
 *    手数料・入金額の恒等式（payout + fee === charge）が壊れる。
 */
function cutFor(r: DiscountRule, targetTotal: number): number {
  if (r.valueType === "free_shipping") return 0;
  const raw =
    r.valueType === "percent"
      ? Math.floor((targetTotal * r.value) / 100)
      : r.value;
  return Math.max(0, Math.min(raw, targetTotal));
}

/**
 * まとめて割（volume）を当てる。
 * ⚠️ **当たるルールが複数あっても、一番お得な1つだけを使う。** 重ねない。
 *    重ねると「3個で10%OFF」と「5個で15%OFF」が両方乗って25%引きになってしまう。
 */
export function pickVolumeDiscount(
  rules: DiscountRule[],
  lines: DiscountLine[],
  now: Date
): AppliedDiscount | null {
  let best: AppliedDiscount | null = null;

  for (const r of rules) {
    if (r.kind !== "volume" || !r.isActive || !inPeriod(r, now)) continue;

    const t = targetLines(r, lines);
    if (t.length === 0) continue;

    const qty = t.reduce((s, l) => s + l.quantity, 0);
    if (r.minQuantity != null && qty < r.minQuantity) continue;

    const total = t.reduce((s, l) => s + l.lineTotal, 0);
    const amountOff = cutFor(r, total);
    const freeShipping = r.valueType === "free_shipping";
    if (amountOff <= 0 && !freeShipping) continue;

    const cand: AppliedDiscount = { id: r.id, name: r.name, kind: "volume", amountOff, freeShipping };
    // 送料無料どうしは先に見つけたほう。金額の値引きは大きいほう。
    if (!best || cand.amountOff > best.amountOff) best = cand;
  }
  return best;
}

export type CouponContext = {
  /** その会員がこのクーポンを使った回数（1人1回の判定に使う） */
  memberUsedCount: number;
};

export type CouponCheck =
  | { ok: true; applied: AppliedDiscount }
  | { ok: false; error: string };

/**
 * クーポンを1枚当てる。
 * ⚠️ 断る理由は**具体的に返す**。「使えません」だけだと、買い手は入力ミスなのか
 *    期限切れなのか分からず、そのまま離脱する。
 */
export function checkCoupon(
  rule: DiscountRule | null,
  /** 値引きの対象になる額（まとめて割を引いたあとの小計） */
  subtotal: number,
  now: Date,
  ctx: CouponContext
): CouponCheck {
  if (!rule) return { ok: false, error: "そのクーポンコードは見つかりませんでした。" };
  if (rule.kind !== "coupon") return { ok: false, error: "そのクーポンコードは見つかりませんでした。" };
  if (!rule.isActive) return { ok: false, error: "このクーポンはいま使えません。" };
  if (rule.startsAt && now.getTime() < rule.startsAt.getTime()) {
    return { ok: false, error: "このクーポンはまだ使えません。" };
  }
  if (rule.endsAt && now.getTime() > rule.endsAt.getTime()) {
    return { ok: false, error: "このクーポンは期限が切れています。" };
  }
  if (rule.maxRedemptions != null && rule.redeemedCount >= rule.maxRedemptions) {
    return { ok: false, error: "このクーポンは上限に達しました。" };
  }
  if (rule.oncePerMember && ctx.memberUsedCount > 0) {
    return { ok: false, error: "このクーポンはお一人さま1回までです。" };
  }
  if (rule.minSubtotal != null && subtotal < rule.minSubtotal) {
    return {
      ok: false,
      error: `${rule.minSubtotal.toLocaleString()}円以上のお買い物で使えます。`,
    };
  }

  const amountOff = cutFor(rule, subtotal);
  const freeShipping = rule.valueType === "free_shipping";
  if (amountOff <= 0 && !freeShipping) {
    return { ok: false, error: "このクーポンはこの注文では値引きになりません。" };
  }
  return { ok: true, applied: { id: rule.id, name: rule.name, kind: "coupon", amountOff, freeShipping } };
}

/**
 * まとめて割 → クーポン の順に当てて、最終の小計を出す。
 * ⚠️ 順番を変えないこと。クーポンを先に当てると、まとめ割がクーポン後の安い額にかかり、
 *    出店者の想定より値引きが小さくなる（買い手に不利）。
 */
export function applyDiscounts(
  subtotal: number,
  lines: DiscountLine[],
  rules: DiscountRule[],
  opts: { couponCode?: string | null; now?: Date; memberUsedCount?: number } = {}
): DiscountResult {
  if (!Number.isInteger(subtotal) || subtotal < 0) {
    throw new Error("subtotal must be a non-negative integer");
  }
  const now = opts.now ?? new Date();
  const applied: AppliedDiscount[] = [];

  const vol = pickVolumeDiscount(rules, lines, now);
  if (vol) applied.push(vol);

  let running = subtotal - (vol?.amountOff ?? 0);
  let couponError: string | undefined;

  const code = opts.couponCode?.trim().toUpperCase();
  if (code) {
    const rule = rules.find((r) => r.kind === "coupon" && (r.code ?? "").toUpperCase() === code) ?? null;
    const res = checkCoupon(rule, running, now, { memberUsedCount: opts.memberUsedCount ?? 0 });
    if (res.ok) {
      applied.push(res.applied);
      running -= res.applied.amountOff;
    } else {
      couponError = res.error;
    }
  }

  const amountOff = applied.reduce((s, a) => s + a.amountOff, 0);
  const freeShipping = applied.some((a) => a.freeShipping);

  // ⚠️ ここが崩れると注文金額が壊れる。最後に必ず確かめる。
  if (running !== subtotal - amountOff || running < 0) {
    throw new Error(`discount mismatch: subtotal=${subtotal} off=${amountOff} running=${running}`);
  }

  return { applied, subtotal: running, amountOff, freeShipping, couponError };
}

/** 入力されたコードを正規化する。大文字englishと数字だけ残す。 */
export function normalizeCouponCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 24);
}

/** コードを自動で作る（STORESの「自動入力」と同じ役割）。紛らわしい文字は使わない。 */
export function generateCouponCode(rand: () => number = Math.random): string {
  // ⚠️ O/0, I/1, L は見間違える。紙に印刷して手で打つ場面があるので外す。
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 8; i++) s += alphabet[Math.floor(rand() * alphabet.length)];
  return s;
}
