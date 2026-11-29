"use server";

// 出店まわりのServer Action。2026-11-29。
//
// 第一原則：**動いた時にだけ手数料を頂戴する**。出店は無料。ここで課金しない。
// ⚠️ 自分の店しか触れないこと。memberId で必ず絞る。

import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { getOrCreateMemberForUser } from "@/lib/member";
import { prisma } from "@/lib/db";
import { normalizeSlug, validateSlug, canOpenShop } from "@/lib/shop";
import { SELL_CATEGORY_KEYS, BUSINESS_STATUS_KEYS, ANNUAL_REVENUE_KEYS } from "@/lib/shop-onboarding";
import { isValidCorporateNumber, normalizeCorporateNumber } from "@/lib/corporate-number";
import { searchCorporateByName, isHoujinBangouConfigured, type CorporateCandidate } from "@/lib/houjin-bangou";
import { DEFAULT_DELIVERY_SLOTS, SEED_SHIPPING_METHODS } from "@/lib/ec-core";
import {
  createConnectAccount,
  createOnboardingLink,
  createLoginLink,
  syncConnectStatus,
  syncStatementDescriptor,
} from "@/lib/stripe-connect";

export type ActionState = { ok?: string; error?: string; redirectTo?: string };

async function me() {
  const su = await getSessionUser();
  if (!su) return null;
  return getOrCreateMemberForUser(su);
}

const s = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");

/** 出店申請（下書きの作成・更新）。無料。 */
export async function saveShop(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const m = await me();
  if (!m) return { error: "ログインしてからお試しください。" };

  const name = s(fd.get("name"));
  if (!name) return { error: "お店の名前を入れてください。" };

  const slug = normalizeSlug(s(fd.get("slug")));
  const slugError = validateSlug(slug);
  if (slugError) return { error: slugError };

  const taken = await prisma.shop.findFirst({
    where: { slug, memberId: { not: m.id } },
    select: { id: true },
  });
  if (taken) return { error: "このURLはすでに使われています。別の文字列にしてください。" };

  // ⚠️ 事業の規模を聞くのは営業のためではなく**審査の材料**。
  //    destination charge ではチャージバックをNAKAMAがかぶるので、
  //    相手の実体が分からないまま1件あたりの上限を上げられない。
  const sellCategories = fd.getAll("sellCategories")
    .filter((v): v is string => typeof v === "string")
    .filter((v) => SELL_CATEGORY_KEYS.includes(v));
  const corpRaw = normalizeCorporateNumber(s(fd.get("corporateNumber")));
  const corporateNumber = corpRaw && isValidCorporateNumber(corpRaw) ? corpRaw : null;
  if (corpRaw && !corporateNumber) {
    return { error: "法人番号の検査用数字が合いません。13桁をご確認ください。" };
  }
  const deliverySlots = fd.getAll("deliveryTimeSlots")
    .filter((v): v is string => typeof v === "string")
    .filter((v) => (DEFAULT_DELIVERY_SLOTS as readonly string[]).includes(v));

  const businessStatusRaw = s(fd.get("businessStatus"));
  const annualRevenueRaw = s(fd.get("annualRevenue"));

  const data = {
    name,
    slug,
    description: s(fd.get("description")) || null,
    sellCategories,
    businessStatus: BUSINESS_STATUS_KEYS.includes(businessStatusRaw) ? businessStatusRaw : null,
    annualRevenue: ANNUAL_REVENUE_KEYS.includes(annualRevenueRaw) ? annualRevenueRaw : null,
    // ── 特定商取引法に基づく表記 ──
    // ⚠️ 販売業者は出店者。既存の /tokushoho（NAKAMA自身のもの）とは別物。
    legalName: s(fd.get("legalName")) || null,
    legalManager: s(fd.get("legalManager")) || null,
    legalPostalCode: s(fd.get("legalPostalCode")) || null,
    legalAddress: s(fd.get("legalAddress")) || null,
    legalPhone: s(fd.get("legalPhone")) || null,
    legalEmail: s(fd.get("legalEmail")) || null,
    legalReturnPolicy: s(fd.get("legalReturnPolicy")) || null,
    liquorLicenseNo: s(fd.get("liquorLicenseNo")) || null,
    // ⚠️ 法人番号は検査用数字が合うものだけ保存する。打ち間違いを入れない。
    corporateNumber: corporateNumber,
    corporateVerifiedAt: corporateNumber ? new Date() : null,
    // ── お届け日時（生鮮は受け取れる日に送らないと事故になる）──
    deliveryDateEnabled: s(fd.get("deliveryDateEnabled")) === "on",
    deliveryTimeSlots: deliverySlots,
    // ── 決済手段 ──
    acceptKonbini: s(fd.get("acceptKonbini")) === "on",
    acceptBankTransfer: s(fd.get("acceptBankTransfer")) === "on",
  };

  const existing = await prisma.shop.findUnique({ where: { memberId: m.id }, select: { id: true } });
  const shop = await prisma.shop.upsert({
    where: { memberId: m.id },
    create: { memberId: m.id, ...data },
    update: data,
  });

  // ⚠️ 初回だけ、配送方法の雛形を入れる。空のままだと送料が1件も設定できず、
  //    「送料 → 商品 → 決済」の順に進めない（STORESも送料が1番目だった）。
  if (!existing) {
    await prisma.shopShippingMethod.createMany({
      data: SEED_SHIPPING_METHODS.map((sm) => ({ ...sm, shopId: shop.id })),
    });
  }

  // ⚠️ 店名・URLを変えたら、カード明細の表記も合わせる（ずれるとチャージバックの元）
  await syncStatementDescriptor(shop.id);

  revalidatePath("/shop-admin");
  return { ok: "保存しました。" };
}

/** 事務局に審査を出す。 */
export async function submitShopForReview(): Promise<ActionState> {
  const m = await me();
  if (!m) return { error: "ログインしてからお試しください。" };

  const shop = await prisma.shop.findUnique({ where: { memberId: m.id } });
  if (!shop) return { error: "先にお店の情報を保存してください。" };

  // 特商法の必須項目が埋まっていないと審査に出せない
  const missing: string[] = [];
  if (!shop.legalName?.trim()) missing.push("販売業者名");
  if (!shop.legalManager?.trim()) missing.push("運営統括責任者");
  if (!shop.legalAddress?.trim()) missing.push("所在地");
  if (!shop.legalPhone?.trim()) missing.push("電話番号");
  if (missing.length > 0) {
    return { error: `特定商取引法の表記が足りません：${missing.join("・")}。法律で省略できない項目です。` };
  }

  await prisma.shop.update({
    where: { id: shop.id },
    data: { reviewStatus: "pending", reviewNote: null },
  });
  revalidatePath("/shop-admin");
  return { ok: "審査に出しました。事務局からご連絡します。" };
}

/** Stripeの本人確認へ進む。URLを返すのでクライアントで遷移する。 */
export async function startStripeOnboarding(): Promise<ActionState> {
  const m = await me();
  if (!m) return { error: "ログインしてからお試しください。" };

  const shop = await prisma.shop.findUnique({ where: { memberId: m.id } });
  if (!shop) return { error: "先にお店の情報を保存してください。" };

  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  try {
    let accountId = shop.stripeAccountId;
    if (!accountId) {
      const emails = await prisma.user.findMany({
        where: { memberId: m.id },
        select: { email: true },
        take: 1,
      });
      const email = shop.legalEmail || emails[0]?.email;
      if (!email) return { error: "連絡先メールアドレスが分かりませんでした。" };

      // ⚠️ すでに持っている情報は全部Stripeへ渡す。出店者に同じことを二度書かせない。
      //    ToSの同意と本人確認書類だけはStripeの画面でしか受けられない（2026-11-29 実測）。
      //    法人番号は日本では Stripe の tax_id にあたるので、そのまま渡る。
      const base = process.env.NEXT_PUBLIC_SITE_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "";
      accountId = await createConnectAccount({
        shopId: shop.id,
        email,
        shopName: shop.name,
        slug: shop.slug,
        prefill: {
          corporateNumber: shop.corporateNumber,
          legalName: shop.legalName,
          legalManager: shop.legalManager,
          legalManagerKana: m.contactKana,
          legalPhone: shop.legalPhone,
          legalEmail: shop.legalEmail ?? email,
          postalCode: shop.legalPostalCode ?? m.postalCode,
          prefecture: m.prefecture,
          city: m.city,
          line1: m.address,
          url: base ? `${base}/shop/${shop.slug}` : null,
          productDescription: shop.description ?? "食品の通信販売",
        },
      });
    }
    const url = await createOnboardingLink({
      stripeAccountId: accountId,
      returnUrl: `${base}/shop-admin?stripe=done`,
      refreshUrl: `${base}/shop-admin?stripe=retry`,
    });
    return { redirectTo: url };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Stripeに接続できませんでした。" };
  }
}

/** Stripeの状態を取り込み直す。審査済みかつ決済可能なら店を公開する。 */
export async function refreshStripeStatus(): Promise<ActionState> {
  const m = await me();
  if (!m) return { error: "ログインしてからお試しください。" };
  const shop = await prisma.shop.findUnique({ where: { memberId: m.id } });
  if (!shop) return { error: "お店がまだありません。" };

  try {
    await syncConnectStatus(shop.id);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Stripeに接続できませんでした。" };
  }

  const fresh = await prisma.shop.findUnique({ where: { id: shop.id } });
  if (!fresh) return { error: "お店が見つかりませんでした。" };

  const gate = canOpenShop(fresh);
  if (gate.ok && !fresh.isOpen) {
    await prisma.shop.update({ where: { id: fresh.id }, data: { isOpen: true } });
    revalidatePath("/shop-admin");
    return { ok: "お店を公開しました。" };
  }
  revalidatePath("/shop-admin");
  return gate.ok ? { ok: "最新の状態にしました。" } : { ok: `あと：${gate.missing.join("・")}` };
}

/** Stripeの管理画面（入金履歴）へ。 */
export async function openStripeDashboard(): Promise<ActionState> {
  const m = await me();
  if (!m) return { error: "ログインしてからお試しください。" };
  const shop = await prisma.shop.findUnique({ where: { memberId: m.id } });
  if (!shop?.stripeAccountId) return { error: "Stripeの登録がまだです。" };
  try {
    return { redirectTo: await createLoginLink(shop.stripeAccountId) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Stripeに接続できませんでした。" };
  }
}


/**
 * 社名から国税庁の法人番号を引く（出店申請のステップ2で使う）。
 * ⚠️ APIキーが未設定でも落とさない。候補0件を返して手入力に任せる。
 */
export async function lookupCorporate(
  name: string
): Promise<{ configured: boolean; candidates: CorporateCandidate[] }> {
  const su = await getSessionUser();
  if (!su) return { configured: false, candidates: [] };
  if (!isHoujinBangouConfigured) return { configured: false, candidates: [] };
  return { configured: true, candidates: await searchCorporateByName(name) };
}
