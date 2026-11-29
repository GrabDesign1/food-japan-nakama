import type { Prisma } from "@/generated/prisma/client";

/**
 * 【仲間マルシェが公開してよい掲載の条件】2026-11-29。
 *
 * ⚠️⚠️ **公開の条件を画面ごとに書かない。必ずここを通すこと。**
 *    マルシェを作ったとき `isPublic: true` だけで引いてしまい、
 *    `visibility` と**会員の承認状態**の確認が抜けていた。
 *    公開サイトの他のページ（public-content.ts）は3つとも見ている。
 *    1つでも抜けると、本人が公開していないつもりの掲載が世に出る。
 *
 * 公開の3条件（public-content.ts と同じ）：
 *   ① `isPublic: true`          … 本人が公開にしている
 *   ② `visibility: "public"`    … 会員限定ではなく誰でも見てよい
 *   ③ 会員が `APPROVED`          … 審査を通っている事業者
 * ＋ マルシェでは `direction: "GIVE"`（売りたい）だけ。
 *   「探している（WANT）」を買い場に出すと、買えないものに値段が付いて見える。
 */
export const TENANT_SLUG = "food-japan-summit";

/** マルシェに出してよい掲載すべて（買えるもの・商談のもの、両方） */
export const marcheVisibleWhere = {
  direction: "GIVE",
  isPublic: true,
  visibility: "public",
  title: { not: "" },
  member: { status: "APPROVED" },
} as const;

/**
 * いますぐ買えるもの。
 * ⚠️ 店が開いていて（審査通過＋Stripe本人確認済み）、値段が入っているものだけ。
 */
export const marcheBuyableWhere = {
  ...marcheVisibleWhere,
  ecEnabled: true,
  ecPrice: { not: null },
  member: { status: "APPROVED", shop: { isOpen: true } },
} as const;

/**
 * まだ買えない「売りたい」掲載＝**商談で取引するもの**。
 * ⚠️⚠️ これを出さないと、出店の準備が済んだ数件しか並ばず、マルシェが空に見える。
 *    台帳には「売りたい」がすでに登録されている。**買えるものと混ぜない**で、
 *    「商談で」と分かる形で並べること（カートを出さない）。
 */
// ⚠️ ここだけ `as const` を付けない。OR が readonly 配列になると Prisma の型に入らない。
export const marcheNegotiableWhere: Prisma.OfferingWhereInput = {
  ...marcheVisibleWhere,
  OR: [
    { ecEnabled: false },
    { ecPrice: null },
    { member: { shop: null } },
    { member: { shop: { isOpen: false } } },
  ],
};
