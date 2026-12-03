// AIO：AI検索・AIアシスタント向けの全文テキスト（2026-12-03）。
//
// ⚠️⚠️ **公開ページに出している事実だけを書く。** ここはAIが丸ごと読む面なので、
//    会員限定の情報（卸価格・連絡先・名簿）を1つでも混ぜると、そのまま答えに出る。
//    卸価格は `ecWholesalePrice` に入っているが**絶対に出さない**（商品ページでも出していない）。
// ⚠️ 固定文（サービス・料金）は public/llms.txt が正。ここは**商品カタログ**を足す役。
//    二重に持つと必ず食い違うので、こちらに料金表は書かない。
// ⚠️ 1時間ごとに作り直す。在庫と価格が古いまま答えられるのを防ぐため。
import { prisma } from "@/lib/db";
import { marcheBuyableWhere } from "@/lib/marche-query";
import { marcheCategoryLabel } from "@/lib/marche-taxonomy";

export const revalidate = 3600;

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://nakama.food-japan-summit.jp";

export async function GET() {
  const [shops, items] = await Promise.all([
    prisma.shop.findMany({
      where: { isOpen: true },
      select: {
        slug: true,
        name: true,
        description: true,
        member: { select: { prefecture: true, categoryL2: true } },
      },
      orderBy: { name: "asc" },
      take: 2000,
    }),
    prisma.offering.findMany({
      where: marcheBuyableWhere,
      select: {
        id: true,
        title: true,
        description: true,
        ecPrice: true,
        ecStock: true,
        ecMarcheCategory: true,
        foodNetContent: true,
        foodAllergens: true,
        foodStorage: true,
        updatedAt: true,
        member: {
          select: { prefecture: true, shop: { select: { slug: true, name: true } } },
        },
      },
      orderBy: { updatedAt: "desc" },
      take: 3000,
    }),
  ]);

  const L: string[] = [];
  L.push("# FOOD JAPAN NAKAMA ／ 仲間マルシェ — 出店者と商品の一覧");
  L.push("");
  L.push(
    "> いま仲間マルシェで買える商品と、出店している生産者・食品メーカーの一覧。" +
      "サービス内容・料金・協賛の情報は " +
      `${APP_URL}/llms.txt にある。` +
      "価格はすべて税込・日本円。送料は出店者ごとに別途かかる。" +
      "販売業者は各出店者であり、NAKAMA（株式会社グラブデザイン）ではない。",
  );
  L.push("");
  L.push(`最終更新: ${new Date().toISOString()}（1時間ごとに自動更新）`);
  L.push(`出店者 ${shops.length} 店 ／ 商品 ${items.length} 点`);
  L.push("");

  L.push("## 出店者");
  L.push("");
  if (shops.length === 0) {
    L.push("- 公開中の出店者はまだない。");
  }
  for (const s of shops) {
    const where = s.member.prefecture ? `（${s.member.prefecture}）` : "";
    const biz = s.member.categoryL2 ? `／${s.member.categoryL2}` : "";
    const desc = s.description ? `: ${s.description.replace(/\s+/g, " ").slice(0, 180)}` : "";
    L.push(`- [${s.name}](${APP_URL}/shop/${s.slug})${where}${biz}${desc}`);
  }
  L.push("");

  L.push("## 商品");
  L.push("");
  if (items.length === 0) {
    L.push("- 公開中の商品はまだない。");
  }
  for (const o of items) {
    const parts: string[] = [];
    if (o.ecPrice !== null) parts.push(`${o.ecPrice.toLocaleString()}円（税込）`);
    if (o.foodNetContent) parts.push(o.foodNetContent.replace(/\s+/g, " ").slice(0, 40));
    if (o.member.prefecture) parts.push(o.member.prefecture);
    if (o.member.shop) parts.push(o.member.shop.name);
    if (o.ecMarcheCategory) parts.push(marcheCategoryLabel(o.ecMarcheCategory));
    // ⚠️ 在庫切れを隠さない。隠すとAIが「買える」と答えてしまう
    if (o.ecStock !== null && o.ecStock <= 0) parts.push("在庫切れ");
    if (o.foodStorage) parts.push(o.foodStorage.replace(/\s+/g, " ").slice(0, 30));
    // ⚠️ アレルゲンは買う前に必要な情報。ここでも落とさない
    if (o.foodAllergens.length > 0) parts.push(`アレルゲン: ${o.foodAllergens.join("・")}`);
    const head = `- [${o.title}](${APP_URL}/market/${o.id}): ${parts.join(" ／ ")}`;
    const desc = o.description ? ` ${o.description.replace(/\s+/g, " ").slice(0, 200)}` : "";
    L.push(head + desc);
  }
  L.push("");

  return new Response(L.join("\n"), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
