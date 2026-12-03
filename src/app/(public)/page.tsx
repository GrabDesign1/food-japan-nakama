// 仲間マルシェ（トップ）。2026-11-29。
//
// ⚠️⚠️ **ここは消費者が買い物をする場所。** 2026-11-29 までトップだった
//    事業者向けの入口（売りたい／探している／共創したい／メンバー）は
//    そのまま /business へ移した。リンクとSEOを壊さないため削除していない。
//
// ⚠️ NAKAMAの本体は共創CRM（B2B）で、マルシェはその**売り先**。
//    「生産者をAI・DX・ECで売り先まで支える」の、売り先にあたる面。
//    だから生産者の顔と産地を前に出す。商品だけ並べると他社のECと区別がつかない。
//
// ⚠️ M3の色ロールを使うため `.app-tone` で包んでいる。公開LPの既存ページには影響しない
//    （globals.css は触っていない。このページの中だけ）。
import Link from "next/link";
import Image from "next/image";
import type { Metadata } from "next";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { MARCHE_CATEGORIES, guessMarcheCategory } from "@/lib/marche-taxonomy";
import { marcheBuyableWhere, marcheVisibleWhere, marcheNegotiableWhere } from "@/lib/marche-query";
import { formatAmount } from "@/lib/offering-taxonomy";
import { describeVolumeRule } from "@/lib/discount";
import { MarcheHeader } from "./_marche/MarcheHeader";
import { MarcheLogo } from "./_marche/MarcheLogo";
import { MarcheItemCard, type MarcheItem } from "./_marche/MarcheItemCard";
import { JsonLd, itemListJsonLd } from "./_components/JsonLd";

export const metadata: Metadata = {
  title: "仲間マルシェ｜生産者から、まっすぐ食卓へ",
  description:
    "全国の生産者・食品メーカーが自分の手で売る産直マルシェ。野菜、果物、米、肉、魚介、加工品、お酒まで。間に問屋は入りません。",
};

// ⚠️ 在庫と新着が動くので、長くキャッシュしない。
export const revalidate = 300;

export default async function MarchePage() {
  const su = await getSessionUser();

  // ⚠️⚠️ 公開の条件は `src/lib/marche-query.ts` に集約してある。ここに直接書かないこと
  //    （isPublic だけで引いて visibility と会員の承認確認が抜けた事故があった）。

  const [items, shops, prefRows, catRows, negotiables, volumeRules] = await Promise.all([
    prisma.offering.findMany({
      where: marcheBuyableWhere,
      select: {
        id: true, title: true, imageUrls: true, ecPrice: true, ecStock: true,
        member: { select: { prefecture: true, shop: { select: { slug: true, name: true } } } },
      },
      orderBy: { updatedAt: "desc" },
      take: 24,
    }),
    prisma.shop.findMany({
      where: { isOpen: true },
      select: {
        id: true, slug: true, name: true, description: true, headerUrl: true,
        member: { select: { prefecture: true, categoryL2: true } },
      },
      orderBy: { updatedAt: "desc" },
      take: 8,
    }),
    prisma.offering.groupBy({
      by: ["memberId"],
      where: marcheVisibleWhere,
      _count: true,
    }),
    // ⚠️⚠️ **売り場の件数は groupBy では出せない。**
    //    台帳の「売りたい」には `ecMarcheCategory` が入っていない（出品設定で初めて付く）。
    //    groupBy だと全部 null に寄り、12枚の棚が全部「準備中」になって死んだ店に見える。
    //    未設定ぶんは商品名から売り場を推測して数える。
    // ⚠️ 推測はその場の表示だけ。DBには書かない（出店者が選び直せる余地を残す）。
    // ⚠️ 全件をメモリに載せるので上限を切る。数が増えたら ecMarcheCategory の
    //    一括設定に切り替えること。
    prisma.offering.findMany({
      where: marcheVisibleWhere,
      select: { ecMarcheCategory: true, title: true, category: true },
      take: 500,
    }),
    // ⚠️⚠️ **台帳の「売りたい」も並べる。** 出品設定まで済んだ数件しか出さないと
    //    マルシェが空に見える（実際に空だった）。買えるものとは分けて「商談」と示す。
    prisma.offering.findMany({
      where: marcheNegotiableWhere,
      select: {
        id: true, title: true, imageUrls: true, category: true,
        amountValue: true, amountUnit: true, amountPeriod: true, amountText: true,
        member: { select: { name: true, prefecture: true } },
      },
      orderBy: { updatedAt: "desc" },
      take: 18,
    }),
    prisma.shopDiscount.findMany({
      where: {
        kind: "volume",
        isActive: true,
        shop: { isOpen: true },
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: new Date() } }] },
          { OR: [{ endsAt: null }, { endsAt: { gte: new Date() } }] },
        ],
      },
      select: {
        id: true, valueType: true, value: true, minQuantity: true,
        shop: { select: { slug: true, name: true } },
      },
      orderBy: { minQuantity: "asc" },
      take: 6,
    }),
  ]);

  // 産地の集計。⚠️ groupBy は memberId までしか取れないので、都道府県はここで寄せる。
  const members = prefRows.length
    ? await prisma.member.findMany({
        where: { id: { in: prefRows.map((r) => r.memberId) } },
        select: { id: true, prefecture: true },
      })
    : [];
  const countByMember = new Map(prefRows.map((r) => [r.memberId, r._count]));
  const byPref = new Map<string, number>();
  for (const m of members) {
    if (!m.prefecture) continue;
    byPref.set(m.prefecture, (byPref.get(m.prefecture) ?? 0) + (countByMember.get(m.id) ?? 0));
  }
  const prefectures = [...byPref.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);

  const countByCat = new Map<string, number>();
  for (const r of catRows) {
    const key = r.ecMarcheCategory ?? guessMarcheCategory(r.title, r.category) ?? "";
    if (!key) continue;
    countByCat.set(key, (countByCat.get(key) ?? 0) + 1);
  }

  const negotiableCards: MarcheItem[] = negotiables.map((o) => ({
    id: o.id,
    title: o.title,
    image: o.imageUrls[0] ?? null,
    price: null,
    stock: null,
    shopName: o.member.name,
    shopSlug: "",
    prefecture: o.member.prefecture,
    negotiable: true,
    amount: formatAmount(o),
  }));

  const cards: MarcheItem[] = items.map((o) => ({
    id: o.id,
    title: o.title,
    image: o.imageUrls[0] ?? null,
    price: o.ecPrice,
    stock: o.ecStock,
    shopName: o.member.shop?.name ?? "",
    shopSlug: o.member.shop?.slug ?? "",
    prefecture: o.member.prefecture,
  }));

  return (
    <div className="app-tone bg-[var(--md-sys-color-surface)]">
      {/* 2026-12-03：新着商品をAI検索に渡す（組織・サイトのJSON-LDは (public)/layout.tsx 側） */}
      {/* ⚠️ 0件のときは出さない。空の ItemList は「何も無い」と宣言するのと同じ */}
      {items.length > 0 ? (
        <JsonLd data={itemListJsonLd("/", "仲間マルシェの新着商品", items)} />
      ) : null}
      <MarcheHeader loggedIn={Boolean(su)} />

      {/* ── ヒーロー ───────────────────────────────── */}
      {/* ── ヒーロー ─────────────────────────────────
          ⚠️⚠️ **縦に場所を取らせない**（2026-11-29 ユーザー指示「場所取らないように細く」）。
             買い物の画面なので、主役は売り場と商品。ヒーローが1画面を占めると、
             スクロールしないと商品に辿り着けず、そのまま帰られる。
          ⚠️ 左にロゴ・右に言葉の2段組み。縦に積むと、それだけで画面の高さを食う。
             スマホでは積むしかないので、そのぶん余白と文字を詰める。 */}
      <section className="border-b border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)]">
        <div className="mx-auto max-w-[1180px] px-4 py-5 sm:py-7">
          {/* ⚠️ 2段組みは md（768px）から。lg（1024px）からにすると、1000px のノートPCで
                1段に落ちてヒーローが間延びする（実測）。 */}
            <div className="grid grid-cols-1 items-center gap-4 md:grid-cols-[minmax(0,280px)_1fr] md:gap-7 lg:grid-cols-[minmax(0,360px)_1fr] lg:gap-10">
            {/* ⚠️ ヒーローのロゴはキャッチコピーまで入った全体版。名前を一番伝える場所。 */}
            <MarcheLogo variant="full" priority />

            <div className="min-w-0">
              <h1 className="text-[18px] font-bold leading-[1.4] tracking-[0.02em] text-[var(--md-sys-color-on-surface)] sm:text-[24px]">
                生産者から、まっすぐ食卓へ。
              </h1>
              {/* ⚠️ スマホは2行で止める。ここで3〜4行使うと、商品が1画面目から消える。 */}
              <p className="mt-2 line-clamp-2 max-w-[620px] text-[13px] leading-6 text-[var(--md-sys-color-on-surface-variant)] sm:line-clamp-none">
                FOOD JAPAN SUMMIT に集まった全国の生産者・食品メーカーが、自分の手で売っています。
                間に問屋は入りません。
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2 sm:mt-4 sm:gap-2.5">
                <Link
                  href="/market"
                  className="inline-flex items-center rounded-full bg-[var(--md-sys-color-primary)] px-5 py-2.5 text-[13px] font-bold text-[var(--md-sys-color-on-primary)] hover:opacity-90"
                >
                  {/* ⚠️ 件数は「いま買えるもの」だけを数える。
                      事業者向け（お問い合わせ）のぶんを混ぜて「商品◯件」と出すと、
                      押した人が1つも買えずに戻ることになる。 */}
                  ぜんぶの商品を見る
                  {cards.length > 0 ? <span className="ml-1 opacity-80">（{cards.length}）</span> : null}
                </Link>
                <Link
                  href="/business"
                  className="inline-flex items-center rounded-full border border-[var(--md-sys-color-outline)] px-5 py-2.5 text-[13px] text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container)]"
                >
                  {/* ⚠️ スマホはヘッダーの「事業者の方へ」を隠しているので、ここが唯一の入口。
                      長い文言だと折り返して2行ぶん場所を取るため、短くする。 */}
                  <span className="sm:hidden">事業者の方へ</span>
                  <span className="hidden sm:inline">売りたい方・仕入れたい方はこちら</span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-[1180px] px-4 pb-16">
        {/* ── 売り場 ─────────────────────────────── */}
        <Section title="売り場から探す" note="道の駅の棚と同じ並びです。">
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {MARCHE_CATEGORIES.map((c) => {
              const n = countByCat.get(c.key) ?? 0;
              return (
                <li key={c.key}>
                  <Link
                    href={`/market?cat=${c.key}`}
                    className="flex h-full flex-col items-center gap-1 rounded-[12px] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-lowest)] px-2 py-4 text-center hover:bg-[var(--md-sys-color-surface-container)]"
                  >
                    <span className="text-[24px]" aria-hidden>{c.icon}</span>
                    <span className="text-[13px] font-bold text-[var(--md-sys-color-on-surface)]">{c.label}</span>
                    <span className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                      {n > 0 ? `${n}点` : "準備中"}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Section>

        {/* ── 新着 ───────────────────────────────── */}
        <Section
          title="あたらしく並んだもの"
          note="出品されたばかりの商品です。"
          more={{ href: "/market", label: "もっと見る" }}
        >
          {cards.length === 0 ? (
            <Empty
              title="いますぐ買える商品はまだありません。"
              body="出店の準備が進んでいます。下の「事業者どうしの取引」は、いまでもお問い合わせいただけます。"
              cta={{ href: "/listings?type=give", label: "事業者向けの取引を見る" }}
            />
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {cards.map((i) => (
                <li key={i.id}>
                  <MarcheItemCard item={i} />
                </li>
              ))}
            </ul>
          )}
        </Section>

        {/* ── 商談で取引するもの（台帳の「売りたい」）───────────── */}
        {negotiableCards.length > 0 ? (
          <Section
            title="事業者どうしの取引"
            note="業務用の大口、規格外品、余剰品など。こちらは事業者さま向けで、カートでは購入できません。お問い合わせから話を始めてください。"
            more={{ href: "/listings?type=give", label: "ぜんぶ見る" }}
          >
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {negotiableCards.map((i) => (
                <li key={i.id}>
                  <MarcheItemCard item={i} />
                </li>
              ))}
            </ul>
          </Section>
        ) : null}

        {/* ── まとめ買い ─────────────────────────── */}
        {volumeRules.length > 0 ? (
          <Section title="まとめ買いがお得なお店" note="コードは要りません。お会計で自動で引かれます。">
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {volumeRules.map((r) => (
                <li key={r.id}>
                  <Link
                    href={`/shop/${r.shop.slug}`}
                    className="flex h-full flex-col justify-between rounded-[12px] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-tertiary-container)] p-4 hover:opacity-90"
                  >
                    <p className="text-[15px] font-bold text-[var(--md-sys-color-on-tertiary-container)]">
                      {describeVolumeRule(r)}
                    </p>
                    <p className="mt-2 text-[12px] text-[var(--md-sys-color-on-tertiary-container)] opacity-80">
                      {r.shop.name}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        ) : null}

        {/* ── 産地 ───────────────────────────────── */}
        {prefectures.length > 0 ? (
          <Section title="産地から探す">
            <ul className="flex flex-wrap gap-2">
              {prefectures.map(([pref, n]) => (
                <li key={pref}>
                  <Link
                    href={`/market?pref=${encodeURIComponent(pref)}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-lowest)] px-4 py-2 text-[13px] text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container)]"
                  >
                    {pref}
                    <span className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">{n}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        ) : null}

        {/* ── 作り手 ─────────────────────────────── */}
        <Section title="作り手から探す" note="顔が見える人から買えます。">
          {shops.length === 0 ? (
            <Empty
              title="出店しているお店はまだありません。"
              body="生産者の方は無料で出店できます。月額はかからず、売れたときだけ手数料をいただきます。"
              cta={{ href: "/shop-admin", label: "出品をはじめる（無料）" }}
            />
          ) : (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {shops.map((s) => (
                <li key={s.id}>
                  <Link
                    href={`/shop/${s.slug}`}
                    className="block h-full overflow-hidden rounded-[12px] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-lowest)] hover:shadow-[0_1px_3px_rgba(0,0,0,.14)]"
                  >
                    <div className="relative aspect-[3/1] w-full bg-[var(--md-sys-color-surface-container)]">
                      {s.headerUrl ? (
                        <Image src={s.headerUrl} alt="" fill className="object-cover" sizes="300px" />
                      ) : null}
                    </div>
                    <div className="p-3">
                      <p className="truncate text-[14px] font-bold text-[var(--md-sys-color-on-surface)]">{s.name}</p>
                      <p className="mt-0.5 truncate text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                        {[s.member.prefecture, s.member.categoryL2].filter(Boolean).join("・")}
                      </p>
                      {s.description ? (
                        <p className="mt-1.5 line-clamp-2 text-[12px] leading-5 text-[var(--md-sys-color-on-surface-variant)]">
                          {s.description}
                        </p>
                      ) : null}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>

        {/* ── 事業者向け ─────────────────────────── */}
        <section className="mt-14 rounded-[16px] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)] p-6 sm:p-8">
          <p className="text-[12px] tracking-[0.1em] text-[var(--md-sys-color-on-surface-variant)]">FOR BUSINESS</p>
          <h2 className="mt-1 text-[20px] font-bold leading-[1.5] text-[var(--md-sys-color-on-surface)]">
            生産者を、AI・DX・ECで「売り先」まで支えます。
          </h2>
          <p className="mt-3 max-w-[680px] text-[14px] leading-7 text-[var(--md-sys-color-on-surface-variant)]">
            出店は無料。月額はかかりません。売れたときだけ手数料をいただきます。
            マルシェ（消費者向け）と卸（バイヤー向け）に、同じ商品を一度の登録で出せます。
            バイヤーには卸価格だけが見え、消費者には出ません。直売所や自社ECの価格は崩れません。
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            {/* ⚠️⚠️ **出品への入口を、説明ページ経由にしない。** これまでは /business という
                長いLPに飛ばすだけで、作業の画面に辿り着けなかった。
                ここは**その場で始められる**ボタンにする（未ログインならログインを挟む）。 */}
            <Link
              href="/shop-admin"
              className="inline-flex items-center rounded-full bg-[var(--md-sys-color-primary)] px-6 py-3 text-[14px] font-bold text-[var(--md-sys-color-on-primary)] hover:opacity-90"
            >
              出品をはじめる（無料）
            </Link>
            <Link
              href="/business"
              className="inline-flex items-center rounded-full border border-[var(--md-sys-color-outline)] px-6 py-3 text-[14px] text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container)]"
            >
              くわしく見る
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}

function Section({
  title, note, more, children,
}: {
  title: string;
  note?: string;
  more?: { href: string; label: string };
  children: React.ReactNode;
}) {
  return (
    <section className="mt-9">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[18px] font-bold leading-[1.5] text-[var(--md-sys-color-on-surface)]">{title}</h2>
        {more ? (
          <Link href={more.href} className="text-[13px] text-[var(--md-sys-color-primary)] hover:underline">
            {more.label} →
          </Link>
        ) : null}
      </div>
      {note ? (
        <p className="mt-1 text-[12px] text-[var(--md-sys-color-on-surface-variant)]">{note}</p>
      ) : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** ⚠️ 0件の画面を必ず置く。空白のまま返すと「壊れている」と思われる。 */
function Empty({
  title, body, cta,
}: {
  title: string;
  body: string;
  cta: { href: string; label: string };
}) {
  return (
    <div className="rounded-[12px] border border-dashed border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-lowest)] p-8 text-center">
      <p className="text-[14px] text-[var(--md-sys-color-on-surface)]">{title}</p>
      <p className="mx-auto mt-2 max-w-[520px] text-[13px] leading-6 text-[var(--md-sys-color-on-surface-variant)]">
        {body}
      </p>
      <Link
        href={cta.href}
        className="mt-4 inline-flex items-center rounded-full border border-[var(--md-sys-color-outline)] px-5 py-2.5 text-[13px] text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container)]"
      >
        {cta.label}
      </Link>
    </div>
  );
}
