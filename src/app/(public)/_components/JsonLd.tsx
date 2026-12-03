// 構造化データ（JSON-LD）をページに埋め込む。SEO/AIO用。
export function JsonLd({ data }: { data: object }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
    />
  );
}

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://nakama.food-japan-summit.jp";

/** サイト全体: 運営組織とWebサイト */
export const ORG_WEBSITE_JSONLD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${APP_URL}/#org`,
      name: "株式会社グラブデザイン",
      url: "https://www.grab-design.com/",
      logo: `${APP_URL}/logo-mark.png`,
      address: {
        "@type": "PostalAddress",
        postalCode: "102-0073",
        addressRegion: "東京都",
        addressLocality: "千代田区",
        streetAddress: "九段北1-2-1",
        addressCountry: "JP",
      },
      contactPoint: {
        "@type": "ContactPoint",
        email: "info@grab-design.com",
        telephone: "+81-3-6825-3901",
        contactType: "customer service",
        availableLanguage: "ja",
      },
    },
    {
      "@type": "WebSite",
      "@id": `${APP_URL}/#website`,
      url: `${APP_URL}/`,
      name: "FOOD JAPAN NAKAMA",
      description:
        "食の売りたい（提供したい）／探している（調達したい）／共創パートナー募集を集める無料登録型の共創プラットフォーム。生産者・食品メーカー・小売・飲食・流通・自治体・大学をつなぎ、事務局が共創テーマ設計から事業化まで個別支援する。",
      publisher: { "@id": `${APP_URL}/#org` },
      inLanguage: "ja",
      /**
       * サイト内検索（検索結果にサイトリンク検索ボックスが出る条件）。
       * ⚠️ 出すのは**クロールを許可しているURL**だけ。会員用の /search は
       *    robots.ts で Disallow しているので使えない。公開の /market を指す。
       *    （2026-12-03）
       */
      potentialAction: {
        "@type": "SearchAction",
        target: {
          "@type": "EntryPoint",
          urlTemplate: `${APP_URL}/market?q={search_term_string}`,
        },
        "query-input": "required name=search_term_string",
      },
    },
    {
      /**
       * 仲間マルシェ自体をひとつの「お店」として示す。
       * ⚠️ 運営会社（#org＝グラブデザイン）とは別の節点。AI検索は
       *    「仲間マルシェとは何か」を会社概要ではなくここから読む。（2026-12-03）
       */
      "@type": ["OnlineStore", "Organization"],
      "@id": `${APP_URL}/#marche`,
      name: "仲間マルシェ",
      alternateName: "FOOD JAPAN NAKAMA 仲間マルシェ",
      url: `${APP_URL}/`,
      description:
        "全国の生産者・食品メーカーが直接出店する産直オンラインマルシェ。注文ごとに生産者から直送し、代金は Stripe が出店者へ直接支払う。送料・お届け日時・特定商取引法の表記は出店者ごとに掲載。",
      currenciesAccepted: "JPY",
      areaServed: "JP",
      parentOrganization: { "@id": `${APP_URL}/#org` },
    },
  ],
};

/** 旧・月額会員のJSON-LD（2026-08-10 最終決定書により月額の新規申込停止。未使用・復旧用に保持） */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const MEMBERSHIP_JSONLD_LEGACY = {
  "@context": "https://schema.org",
  "@type": "Service",
  "@id": `${APP_URL}/pricing#membership`,
  name: "FOOD JAPAN NAKAMA 月額会員",
} as const;

/** 共創プロデュース */
export const PRODUCE_JSONLD = {
  "@context": "https://schema.org",
  "@type": "Service",
  "@id": `${APP_URL}/produce#service`,
  name: "共創プロデュース",
  serviceType: "食品事業の企画・実証・事業化の個別支援",
  description:
    "事務局の担当者がプロジェクトに入り、共創テーマ設計・相手探し・企画・実証・事業化まで動かす有料の個別支援。共創テーマ設計 着手金15万円〜、企画・実証設計 50万円〜、継続プロデュース 月額30万円〜（いずれも税抜）＋成功報酬（個別設定）。",
  provider: { "@id": `${APP_URL}/#org` },
  areaServed: "JP",
  url: `${APP_URL}/produce`,
};

/** クラウドファンディング支援 */
export const CROWDFUNDING_JSONLD = {
  "@context": "https://schema.org",
  "@type": "Service",
  "@id": `${APP_URL}/crowdfunding#service`,
  name: "クラウドファンディング支援",
  serviceType: "クラウドファンディングを活用したマーケティング・テスト販売の支援",
  description:
    "Makuake等のクラウドファンディングを活用し、販売前に需要・価格・顧客を検証して最初のファンと販売実績をつくるマーケティング支援。企画設計からページ制作、公開中の運用、終了後の販路づくりまで伴走。料金は応援購入総額の35％（Makuake手数料20％＋当事務局支援手数料15％）＋着手金10万円。",
  provider: { "@id": `${APP_URL}/#org` },
  areaServed: "JP",
  url: `${APP_URL}/crowdfunding`,
};

export const FOODLOSS_JSONLD = {
  "@context": "https://schema.org",
  "@type": "Service",
  "@id": `${APP_URL}/food-loss#service`,
  name: "食品ロス・食品副産物の活用支援",
  serviceType: "食品ロス・規格外品・食品副産物の活用相談、再資源化・事業化支援",
  // 金額はページに出さない方針（2026-08-16 ユーザー指示）。構造化データにも載せない
  description:
    "規格外農産物、余剰在庫、売れ残り、ビール粕、コーヒーかす、食品加工残さなどの活用を支援。用途調査、相手探し、商品開発、飼料・肥料化、地域循環の実証まで相談可能。費用は支援内容に応じて個別見積。",
  provider: { "@id": `${APP_URL}/#org` },
  areaServed: "JP",
  url: `${APP_URL}/food-loss`,
};

export const HANRO_JSONLD = {
  "@context": "https://schema.org",
  "@type": "Service",
  "@id": `${APP_URL}/hanro#service`,
  name: "販路開拓支援",
  serviceType: "食品の販路開拓支援（商品・販売条件の整理、候補企業の調査・打診、商談準備）",
  description:
    "食品メーカー、生産者、地域事業者の販路開拓を支援。商品・販売条件の整理から、候補企業の調査・打診、商談準備までを個別に伴走する準委任型のサービス。売上・商談成立は保証しない。",
  provider: { "@id": `${APP_URL}/#org` },
  areaServed: "JP",
  url: `${APP_URL}/hanro`,
};

/** パンくず（表示しているリンクと同じ内容だけを入れる） */
export function breadcrumbJsonLd(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: `${APP_URL}${it.path}`,
    })),
  };
}

/** FAQページ用: Q&A配列から FAQPage を生成（回答は文字列のみ対象） */
export function faqJsonLd(qa: [string, React.ReactNode][]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: qa
      .filter((pair): pair is [string, string] => typeof pair[1] === "string")
      .map(([q, a]) => ({
        "@type": "Question",
        name: q,
        acceptedAnswer: { "@type": "Answer", text: a },
      })),
  };
}

// ───────────────────────────────────────────────────────────────────
// 仲間マルシェ（2026-12-03）
//
// ⚠️⚠️ **商品ページに価格・在庫の構造化データが無いと、Googleの商品枠にも
//    AI検索の答えにも一切出ない。** 11-29にマルシェを作ってから、商品も店も
//    sitemap にすら入っていなかった（2026-12-03に発見）。
// ⚠️ 書いていいのは**ページに表示している事実だけ**。返品条件・送料は出店者ごとに
//    違い、ここで機械的に決められないので**入れない**。
//    （嘘の構造化データは手動対策の対象になる。空欄より害が大きい）
// ───────────────────────────────────────────────────────────────────

/** 仲間マルシェの商品。Product + Offer。 */
export function productJsonLd(o: {
  id: string;
  title: string;
  description: string | null;
  imageUrls: string[];
  ecPrice: number | null;
  ecStock: number | null;
  ecSku: string | null;
  ecWeightGram: number | null;
  foodMaker: string | null;
  member: { name: string; prefecture: string | null; shop: { slug: string; name: string } | null };
}) {
  const url = `${APP_URL}/market/${o.id}`;
  const shopName = o.member.shop?.name ?? o.member.name;
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    "@id": `${url}#product`,
    name: o.title,
    url,
    ...(o.description ? { description: o.description.slice(0, 500) } : {}),
    ...(o.imageUrls.length > 0 ? { image: o.imageUrls } : {}),
    // 生産者そのものがブランド。NAKAMAはブランドではない
    brand: { "@type": "Brand", name: shopName },
    ...(o.foodMaker ? { manufacturer: { "@type": "Organization", name: o.foodMaker } } : {}),
    ...(o.ecSku ? { sku: o.ecSku } : {}),
    ...(o.ecWeightGram
      ? { weight: { "@type": "QuantitativeValue", value: o.ecWeightGram, unitCode: "GRM" } }
      : {}),
    offers: {
      "@type": "Offer",
      url,
      price: o.ecPrice,
      priceCurrency: "JPY",
      // ⚠️ ecPrice は税込（schema.prisma 参照）。税別と誤解されないよう明示する
      priceSpecification: {
        "@type": "PriceSpecification",
        price: o.ecPrice,
        priceCurrency: "JPY",
        valueAddedTaxIncluded: true,
      },
      itemCondition: "https://schema.org/NewCondition",
      availability:
        o.ecStock !== null && o.ecStock <= 0
          ? "https://schema.org/OutOfStock"
          : "https://schema.org/InStock",
      // ⚠️ 売主は**出店者**。NAKAMAではない（特商法の表記と揃える）
      seller: {
        "@type": "Organization",
        name: shopName,
        ...(o.member.shop ? { url: `${APP_URL}/shop/${o.member.shop.slug}` } : {}),
      },
    },
  };
}

/** 出店者のお店ページ。 */
export function shopJsonLd(
  shop: { slug: string; name: string; description: string | null; headerUrl: string | null },
  itemCount: number,
) {
  const url = `${APP_URL}/shop/${shop.slug}`;
  return {
    "@context": "https://schema.org",
    "@type": "OnlineStore",
    "@id": `${url}#store`,
    name: shop.name,
    url,
    ...(shop.description ? { description: shop.description.slice(0, 500) } : {}),
    ...(shop.headerUrl ? { image: shop.headerUrl } : {}),
    currenciesAccepted: "JPY",
    areaServed: "JP",
    // 出品数。AI検索は「何が買えるのか」を知りたがる
    ...(itemCount > 0
      ? { makesOffer: { "@type": "Offer", itemOffered: { "@type": "Product", name: `${shop.name}の商品（${itemCount}点）` } } }
      : {}),
    parentOrganization: { "@id": `${APP_URL}/#org` },
  };
}

/** 商品の並び（トップ・一覧）。AIに「ここで何が買えるか」を渡す。 */
export function itemListJsonLd(
  path: string,
  name: string,
  items: { id: string; title: string; ecPrice: number | null }[],
) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    "@id": `${APP_URL}${path}#itemlist`,
    name,
    numberOfItems: items.length,
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: `${APP_URL}/market/${it.id}`,
      name: it.title,
    })),
  };
}

// ───────────────────────────────────────────────────────────────────
// 2026-12-03：構造化データが1件も無かったページを埋める。
// ⚠️ 全ページを棚卸ししたら、/pricing（料金）・/business（事業者向けトップ）・
//    /listings・/flow・/about・/company・/learn・/consultation・/contact・
//    /summit/[event] が**空**だった。価格と催しは、AI検索がいちばん聞かれる事実。
// ───────────────────────────────────────────────────────────────────

/**
 * 料金。
 * ⚠️⚠️ **ページに表示している金額と1円でも違えてはいけない。**
 *    AI検索はここを読んで金額を答える。/pricing を直したらここも直す。
 * ⚠️ 個別支援（販路・共創プロデュース等）は幅があるので入れない。
 *    それぞれの Service JSON-LD（HANRO_JSONLD など）が担当する。
 */
export const PRICING_JSONLD = {
  "@context": "https://schema.org",
  "@type": "Service",
  "@id": `${APP_URL}/pricing#service`,
  name: "FOOD JAPAN NAKAMA の利用",
  serviceType: "食の事業者向け共創プラットフォームの利用",
  description:
    "プロフィール登録、案件の閲覧・検索・掲載、応募・問い合わせの送信は無料。初回の接点（「探している」案件への初回提案、届いた問い合わせの初回開封）だけが紹介クレジットで有料。提案・開封のあとの継続メッセージは無料。",
  provider: { "@id": `${APP_URL}/#org` },
  areaServed: "JP",
  url: `${APP_URL}/pricing`,
  hasOfferCatalog: {
    "@type": "OfferCatalog",
    name: "FOOD JAPAN NAKAMA の料金",
    itemListElement: [
      {
        "@type": "Offer",
        name: "無料利用（登録・掲載・閲覧・応募・継続メッセージ）",
        price: 0,
        priceCurrency: "JPY",
        description:
          "プロフィール登録、案件の閲覧・検索・登録、応募・問い合わせの送信、提案・開封のあとの継続メッセージ（何往復でも無料）。クレジットカードの登録は不要。",
        url: `${APP_URL}/pricing`,
      },
      {
        "@type": "Offer",
        name: "紹介クレジット 1件（通常案件への初回提案／問い合わせの初回開封）",
        price: 1100,
        priceCurrency: "JPY",
        priceSpecification: {
          "@type": "PriceSpecification",
          price: 1100,
          priceCurrency: "JPY",
          valueAddedTaxIncluded: true,
        },
        url: `${APP_URL}/pricing`,
      },
      {
        "@type": "Offer",
        name: "紹介クレジット 3件（NAKAMA確認済み案件への初回提案）",
        price: 3300,
        priceCurrency: "JPY",
        priceSpecification: {
          "@type": "PriceSpecification",
          price: 3300,
          priceCurrency: "JPY",
          valueAddedTaxIncluded: true,
        },
        url: `${APP_URL}/pricing`,
      },
      {
        "@type": "Offer",
        name: "紹介クレジット 5クレジットパック",
        price: 5500,
        priceCurrency: "JPY",
        priceSpecification: {
          "@type": "PriceSpecification",
          price: 5500,
          priceCurrency: "JPY",
          valueAddedTaxIncluded: true,
        },
        url: `${APP_URL}/pricing`,
      },
      {
        "@type": "Offer",
        name: "紹介クレジット 10クレジットパック",
        price: 11000,
        priceCurrency: "JPY",
        priceSpecification: {
          "@type": "PriceSpecification",
          price: 11000,
          priceCurrency: "JPY",
          valueAddedTaxIncluded: true,
        },
        url: `${APP_URL}/pricing`,
      },
      {
        "@type": "Offer",
        name: "NAKAMAビジネス会員（任意・月額）",
        price: 22000,
        priceCurrency: "JPY",
        priceSpecification: {
          "@type": "UnitPriceSpecification",
          price: 22000,
          priceCurrency: "JPY",
          valueAddedTaxIncluded: true,
          unitText: "月",
          billingDuration: 1,
          billingIncrement: 1,
        },
        description:
          "毎月50クレジット（1クレジットあたり440円・繰越なし）、追加クレジットの単品購入が20%割引、掲載オプションが20%割引。",
        url: `${APP_URL}/pricing`,
      },
    ],
  },
};

/** 記事（実績）。⚠️ 日付は記事の公開日ではなく取り組みの時期なので、`period` は出さない。 */
export function caseArticleJsonLd(c: {
  slug: string;
  title: string;
  lead: string;
  image: string;
  tags: string[];
}) {
  const url = `${APP_URL}/cases/${c.slug}`;
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    "@id": `${url}#article`,
    headline: c.title.slice(0, 110),
    description: c.lead,
    image: [`${APP_URL}${c.image}`],
    url,
    inLanguage: "ja",
    keywords: c.tags.join(", "),
    author: { "@id": `${APP_URL}/#org` },
    publisher: { "@id": `${APP_URL}/#org` },
    isPartOf: { "@id": `${APP_URL}/#website` },
    articleSection: "実績",
  };
}

/** 情報ページ（本文があるだけのページ）。「このURLは何のページか」をAIに渡す。 */
export function webPageJsonLd(opts: {
  path: string;
  name: string;
  description: string;
  /** about に出す語（AIが主題を取り違えないように） */
  about?: string[];
}) {
  const url = `${APP_URL}${opts.path}`;
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": `${url}#webpage`,
    url,
    name: opts.name,
    description: opts.description,
    inLanguage: "ja",
    isPartOf: { "@id": `${APP_URL}/#website` },
    publisher: { "@id": `${APP_URL}/#org` },
    ...(opts.about ? { about: opts.about.map((t) => ({ "@type": "Thing", name: t })) } : {}),
  };
}

/** 利用の流れ（手順）。 */
export function howToJsonLd(opts: {
  path: string;
  name: string;
  description: string;
  steps: { name: string; text: string }[];
}) {
  const url = `${APP_URL}${opts.path}`;
  return {
    "@context": "https://schema.org",
    "@type": "HowTo",
    "@id": `${url}#howto`,
    name: opts.name,
    description: opts.description,
    url,
    inLanguage: "ja",
    // ⚠️ 無料で始められることは手順の前提。estimatedCost を 0 にして明示する
    estimatedCost: { "@type": "MonetaryAmount", currency: "JPY", value: 0 },
    step: opts.steps.map((s, i) => ({
      "@type": "HowToStep",
      position: i + 1,
      name: s.name,
      text: s.text,
      url: `${url}#step-${i + 1}`,
    })),
  };
}
