/**
 * 【売れる状態までの進み具合】2026-11-29。
 *
 * ⚠️⚠️ **「売りたい」を登録しても、売れる状態になるまでに何が要るか画面に出ていなかった。**
 *    台帳に登録 → お店をつくる → 特商法 → 審査 → Stripe本人確認 → 商品を出す、と6つある。
 *    どこで止まっているかを**出品者が自分で分かる**ようにしないと、登録して終わりになる。
 *    実際、承認会員216名に対して「売りたい」の登録は3件しかなかった（2026-11-29 実測）。
 *
 * ⚠️ 「あと何が要るか」は1つだけ返す。全部並べると、どれから手を付けるか分からなくなる。
 */
import { prisma } from "@/lib/db";
import { canOpenShop } from "@/lib/shop";

export type SellStep =
  | "no_listing"   // 台帳に「売りたい」がまだ無い
  | "no_shop"      // お店をつくっていない
  | "legal"        // 特商法の表記が空
  | "review"       // 審査に出していない／審査中／差し戻し
  | "stripe"       // Stripeの本人確認が済んでいない
  | "no_item"      // お店は開いたが、ネットで売る商品が0件
  | "done";        // 売れる状態

export type SellStatus = {
  step: SellStep;
  /** いま何をすればよいか（1つだけ） */
  title: string;
  /** なぜ要るか */
  note: string;
  /** その作業の画面 */
  href: string;
  cta: string;
  /** 6段階のうち何段目まで終わったか（進捗バー用） */
  doneCount: number;
  totalCount: number;
  /** 台帳の「売りたい」の件数 */
  giveCount: number;
  /** ネットで売る設定にしてある件数 */
  ecCount: number;
  shopIsOpen: boolean;
};

export const SELL_TOTAL_STEPS = 6;

export async function getSellStatus(memberId: string): Promise<SellStatus> {
  const [shop, giveCount, ecCount] = await Promise.all([
    prisma.shop.findUnique({ where: { memberId } }),
    prisma.offering.count({ where: { memberId, direction: "GIVE" } }),
    prisma.offering.count({ where: { memberId, direction: "GIVE", ecEnabled: true } }),
  ]);

  const base = { giveCount, ecCount, shopIsOpen: Boolean(shop?.isOpen), totalCount: SELL_TOTAL_STEPS };

  if (giveCount === 0) {
    return {
      ...base, step: "no_listing", doneCount: 0,
      title: "売りたいものを登録する",
      note: "ここに登録したものが、そのまま商品になります。入れ直しは要りません。",
      href: "/ledger/new?direction=GIVE",
      cta: "売りたいを登録する",
    };
  }
  if (!shop) {
    return {
      ...base, step: "no_shop", doneCount: 1,
      // ⚠️ 2026-12-01 ユーザー指示：BtoB（バイヤー）で登録したものを、そのまま
      //    「仲間マルシェ（BtoC）にも出してみよう」と続ける。言い回しをそこに揃える。
      //    「お店をつくる」だけだと、何のための店なのかが伝わらない。
      title: "仲間マルシェ（消費者向け）にも出す",
      note: "いま登録したものを、そのまま消費者にも売れます。お店をつくるだけです（無料・月額なし）。",
      href: "/shop-admin/setup",
      cta: "マルシェに出す",
    };
  }

  const gate = canOpenShop(shop);
  const legalOk = Boolean(
    shop.legalName?.trim() && shop.legalManager?.trim() && shop.legalAddress?.trim() && shop.legalPhone?.trim()
  );
  if (!legalOk) {
    return {
      ...base, step: "legal", doneCount: 2,
      title: "特定商取引法の表記を入れる",
      note: "法律で、販売業者名・責任者・所在地・電話番号の表示が義務づけられています。空のままでは公開できません。",
      href: "/shop-admin/setup",
      cta: "入力する",
    };
  }
  if (shop.reviewStatus !== "approved") {
    const pending = shop.reviewStatus === "pending";
    return {
      ...base, step: "review", doneCount: 3,
      title: pending ? "事務局の審査を待つ" : "審査に出す",
      note: pending
        ? "いま確認しています。結果はご連絡します。"
        : shop.reviewStatus === "rejected"
          ? `差し戻されました：${shop.reviewNote ?? "事務局にご確認ください。"}`
          : "特商法の表記と、お酒を扱う場合は免許を確認します。",
      href: "/shop-admin",
      cta: pending ? "状況を見る" : "審査に出す",
    };
  }
  if (!shop.stripeChargesEnabled) {
    return {
      ...base, step: "stripe", doneCount: 4,
      title: "Stripeの本人確認をする",
      note: "売上の受け取り口座を登録します。お金はStripeから直接あなたの口座に入ります。",
      href: "/shop-admin",
      cta: "本人確認へ進む",
    };
  }
  if (ecCount === 0) {
    return {
      ...base, step: "no_item", doneCount: 5,
      // ⚠️⚠️ ここを抜かしていた。3つ揃っても商品が0なら、お客様には空の店が見える。
      title: "マルシェに出す商品を選ぶ",
      note: "登録済みの「売りたい」に値段と在庫を入れると、そのまま仲間マルシェに並びます。登録し直す必要はありません。",
      href: "/ledger?mine=1",
      cta: "売りたいから選ぶ",
    };
  }
  if (!gate.ok) {
    return {
      ...base, step: "review", doneCount: 5,
      title: "公開まであと少し",
      note: `残り：${gate.missing.join("・")}`,
      href: "/shop-admin",
      cta: "お店の管理へ",
    };
  }
  return {
    ...base, step: "done", doneCount: 6,
    title: "売れる状態です",
    note: `${ecCount}点を販売中です。`,
    href: "/shop-admin",
    cta: "お店の管理へ",
  };
}
