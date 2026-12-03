import type { MetadataRoute } from "next";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://nakama.food-japan-summit.jp";

// 会員専用・APIはクロール不可。公開ページはすべて許可。
const DISALLOW = [
  "/dashboard",
  "/profile",
  "/ledger",
  "/deals",
  "/projects",
  "/messages",
  "/billing",
  "/admin",
  "/search",
  "/api/",
  "/auth/",
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  // ⚠️ カート・注文・決済は本人のものしかない。クロールさせる意味がなく、
  //    検索結果に出ると「空のカート」が入口になる（2026-12-03に追加）
  "/cart",
  "/orders",
  "/cards",
  "/connections",
  "/favorites",
  "/join/",
  "/unsubscribe/",
];

/**
 * AI検索・AIアシスタントのクローラ。
 *
 * ⚠️⚠️ **名前を書いていないクローラは `*` の規則で動く**ので、許可そのものは
 *    `*` で足りている。ここに並べているのは **AI側が「このサイトは学習・引用を
 *    拒んでいない」と判断する材料**にするため（Google-Extended と
 *    Applebot-Extended は、名前が無いと「許可していない」と読む実装がある）。
 * ⚠️ 載せるのは公開ページだけ。DISALLOW は `*` と同一にすること。
 *    片方だけ緩めると、会員ページがAIの答えに混ざる。
 * ⚠️ 2026-12-03に追加したぶん：Claude-SearchBot / anthropic-ai / Amazonbot /
 *    Applebot / DuckAssistBot / Google-CloudVertexBot / MistralAI-User /
 *    cohere-ai / YouBot / Ai2Bot / Bingbot / Yeti / PetalBot
 */
const AI_AGENTS = [
  // OpenAI
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  // Anthropic
  "ClaudeBot",
  "Claude-User",
  "Claude-SearchBot",
  "anthropic-ai",
  // Perplexity
  "PerplexityBot",
  "Perplexity-User",
  // Google（AI Overview・Gemini の学習可否）
  "Google-Extended",
  "Google-CloudVertexBot",
  // Apple（Siri・Spotlight の要約）
  "Applebot",
  "Applebot-Extended",
  // Microsoft / Bing（Copilot の土台）
  "Bingbot",
  // Meta（Meta AI）
  "meta-externalagent",
  // Amazon（Alexa・Rufus）
  "Amazonbot",
  // DuckDuckGo の AI 回答
  "DuckAssistBot",
  // そのほかのAI検索・学習データ
  "MistralAI-User",
  "cohere-ai",
  "YouBot",
  "Ai2Bot",
  "CCBot",
  // 国内外の検索（Naver・Huawei）
  "Yeti",
  "PetalBot",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: DISALLOW },
      ...AI_AGENTS.map((userAgent) => ({ userAgent, allow: "/", disallow: DISALLOW })),
    ],
    sitemap: `${APP_URL}/sitemap.xml`,
    host: APP_URL,
  };
}
