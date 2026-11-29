// 出店（ショップ）のDB層。2026-11-29。
//
// 第一原則：**動いた時にだけ手数料を頂戴する**。出店は無料・月額なし・初期費用なし。
// ⚠️ ここに「出店料」「月額」の概念を持ち込まないこと。約束が崩れる。

import { prisma } from "@/lib/db";
import { stripeEc as stripe } from "@/lib/stripe-ec";
import { evaluateTrust, type TrustResult } from "@/lib/shop-risk";
import type { Shop } from "@/generated/prisma/client";

/** 出店が公開される条件。3つ全部そろって初めて店が見える。 */
export function canOpenShop(s: Pick<Shop,
  "reviewStatus" | "stripeChargesEnabled" | "legalName" | "legalManager" | "legalAddress" | "legalPhone">
): { ok: true } | { ok: false; missing: string[] } {
  const missing: string[] = [];
  if (s.reviewStatus !== "approved") missing.push("事務局の審査");
  if (!s.stripeChargesEnabled) missing.push("Stripeの本人確認");
  // ⚠️ 特商法：販売業者は出店者。氏名・住所・電話は省略できない。空のまま公開させない。
  if (!s.legalName?.trim()) missing.push("特商法：販売業者名");
  if (!s.legalManager?.trim()) missing.push("特商法：運営統括責任者");
  if (!s.legalAddress?.trim()) missing.push("特商法：所在地");
  if (!s.legalPhone?.trim()) missing.push("特商法：電話番号");
  return missing.length === 0 ? { ok: true } : { ok: false, missing };
}

/** slug に使える文字か。URLに出るので厳しめに。 */
export function normalizeSlug(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
}

export function validateSlug(slug: string): string | null {
  if (slug.length < 3) return "お店のURLは3文字以上にしてください。";
  if (slug.length > 32) return "お店のURLは32文字までです。";
  if (!/^[a-z0-9][a-z0-9-]*[a-z0-9]$/.test(slug))
    return "お店のURLは英小文字・数字・ハイフンだけで、先頭と末尾は英数字にしてください。";
  // 既存ルートとぶつかると店が開けない
  const reserved = ["admin", "api", "shop", "market", "cart", "orders", "login", "signup", "new", "edit", "settings"];
  if (reserved.includes(slug)) return "このURLは使えません。別の文字列にしてください。";
  return null;
}

export async function getMyShop(memberId: string) {
  return prisma.shop.findUnique({
    where: { memberId },
    include: { feePlan: true, shippingRates: { orderBy: [{ shippingType: "asc" }, { prefecture: "asc" }] } },
  });
}

export async function getShopBySlug(slug: string) {
  return prisma.shop.findUnique({ where: { slug }, include: { member: true } });
}

/** 公開中の店だけ（買い手に見せる用）。 */
export async function getOpenShopBySlug(slug: string) {
  const s = await getShopBySlug(slug);
  if (!s || !s.isOpen) return null;
  return s;
}

/** 出店者の未発送件数など、ダッシュボードの数字。 */
export async function getShopDashboard(shopId: string) {
  const [unshipped, paidTotal, monthOrders] = await Promise.all([
    prisma.shopOrder.count({ where: { shopId, status: { in: ["paid", "preparing"] } } }),
    prisma.shopOrder.aggregate({
      where: { shopId, status: { in: ["paid", "preparing", "shipped", "completed"] } },
      _sum: { payoutAmount: true, feeAmount: true, subtotal: true },
      _count: true,
    }),
    prisma.shopOrder.findMany({
      where: { shopId },
      orderBy: { createdAt: "desc" },
      take: 5,
      include: { items: true },
    }),
  ]);
  return {
    unshipped,
    orderCount: paidTotal._count,
    gmv: paidTotal._sum.subtotal ?? 0,
    payout: paidTotal._sum.payoutAmount ?? 0,
    fee: paidTotal._sum.feeAmount ?? 0,
    recent: monthOrders,
  };
}

/** 事務局の審査一覧。
 *  ⚠️ 除外条件で絞らないこと。状態はバッジで区別する
 *     （2026-08-11 の「DRAFT会員が事務局から永久に見えなくなった」事故の教訓）。 */
export async function listShopsForReview() {
  return prisma.shop.findMany({
    include: { member: { select: { id: true, name: true, prefecture: true, contactName: true, invoiceRegNo: true } }, feePlan: true },
    orderBy: [{ reviewStatus: "asc" }, { updatedAt: "desc" }],
  });
}
// ── 出店者のリスク（入金の据え置き・1件あたりの上限）。純粋ロジック＝src/lib/shop-risk.ts ──


/** いまのこの店の、信用と制限。画面にもそのまま出す。 */
export async function getShopRisk(shopId: string, now = new Date()): Promise<TrustResult> {
  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    select: { trustedAt: true },
  });

  const [completedOrders, troubledOrders, firstPaid] = await Promise.all([
    // 発送まで終わったもの＝実際に商品が相手に渡ったもの
    prisma.shopOrder.count({ where: { shopId, status: { in: ["shipped", "completed"] } } }),
    prisma.shopOrder.count({ where: { shopId, status: "refunded" } }),
    prisma.shopOrder.findFirst({
      where: { shopId, paidAt: { not: null } },
      orderBy: { paidAt: "asc" },
      select: { paidAt: true },
    }),
  ]);

  return evaluateTrust(
    {
      completedOrders,
      troubledOrders,
      firstPaidAt: firstPaid?.paidAt ?? null,
      trustedAt: shop?.trustedAt ?? null,
    },
    now
  );
}

/**
 * 信用を再判定して、DBとStripeに反映する。
 * 注文が発送済みになったときと、事務局が手で操作したときに呼ぶ。
 *
 * ⚠️ Stripeへの反映に失敗しても、DBの値は更新する。
 *    据え置き日数はStripe側が正だが、ここで例外を投げると発送登録まで巻き添えになる。
 */
export async function syncShopRisk(shopId: string, now = new Date()): Promise<TrustResult> {
  const risk = await getShopRisk(shopId, now);

  const shop = await prisma.shop.update({
    where: { id: shopId },
    data: { payoutDelayDays: risk.payoutDelayDays, maxOrderAmount: risk.maxOrderAmount },
  });

  if (stripe && shop.stripeAccountId && shop.stripePayoutsEnabled) {
    try {
      await stripe.accounts.update(shop.stripeAccountId, {
        settings: {
          payouts: {
            schedule: {
              interval: "weekly",
              weekly_anchor: "monday",
              delay_days: risk.payoutDelayDays,
            },
          },
        },
      });
    } catch (e) {
      console.error(`[shop-risk] Stripeの入金予定を更新できませんでした (${shopId}):`, e);
    }
  }

  return risk;
}
