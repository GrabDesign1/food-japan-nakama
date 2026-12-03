// 開催ごとの特設ページ（公開側）。2026-11-26
//
// ⚠️⚠️ **出るのは、事務局が「公開ページに出す」を押したものだけ**（featured）。
//    会員が共有しただけのものは、ここには1件も出ない。会場の写真には人の顔が写るため。
// ⚠️ 写真とリンク画像は /api/summit-media から配る（外部URLを直接出さない・公開URLも作らない）。
// ⚠️ 開催を増やすときは summit-share-shared.ts の SUMMIT_EVENTS に1行足し、
//    **middleware の PUBLIC_PATHS にもそのパスを足す**（忘れるとログインを求められる）。
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { listShares, countShares } from "@/lib/summit-share";
import { loadProgram, formatJst, jstDayKey } from "@/lib/summit-program";
import { SUMMIT_EVENTS, findSummitEvent } from "@/lib/summit-share-shared";
import { ShareCard } from "../../../(app)/summit/share/_components/ShareCard";
import { btn } from "@/lib/ui";
import { summitEventJsonLd } from "@/lib/summit-event";
import { JsonLd, breadcrumbJsonLd } from "../../_components/JsonLd";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://nakama.food-japan-summit.jp";

export const revalidate = 300;

export function generateStaticParams() {
  return SUMMIT_EVENTS.map((e) => ({ event: e.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ event: string }>;
}): Promise<Metadata> {
  const ev = findSummitEvent((await params).event);
  if (!ev) return {};
  return {
    title: `${ev.name}｜当日の記録`,
    description: ev.upcoming
      ? `${ev.name} は ${ev.dates}、${ev.place} で開催します。当日の様子は、参加した方々の写真・動画・記事でご紹介します。`
      : `${ev.name}（${ev.dates}／${ev.place}）の様子を、参加した方々の写真・動画・記事でご紹介します。`,
  };
}

export default async function PublicSummitEventPage({
  params,
}: {
  params: Promise<{ event: string }>;
}) {
  const ev = findSummitEvent((await params).event);
  if (!ev) notFound();

  const [shares, total, program] = await Promise.all([
    listShares({ eventSlug: ev.slug, onlyFeatured: true, take: 60 }),
    countShares(ev.slug, true),
    loadProgram(ev.slug),
  ]);

  // 日ごとにまとめる（12/15・12/16 のように2日ある開催があるため）
  const byDay = new Map<string, typeof program>();
  for (const s of program) {
    const k = jstDayKey(s.startAt) || "日時未定";
    const arr = byDay.get(k) ?? [];
    arr.push(s);
    byDay.set(k, arr);
  }
  const days = [...byDay.entries()];

  return (
    <div className="mx-auto max-w-[900px] px-4 py-12">
      {/*
        ⚠️ 2026-12-03：催しの構造化データ（日付・会場・主催・来場チケット・登壇者）。
           これが無いと、Google と AI検索は「宮崎で11月17日に何があるか」を本文から
           推測するしかなく、検索結果の催しの枠にも出ない。
           データは src/lib/summit-event.ts（@id はこのページ固有にする）。
      */}
      {ev.slug === "2026-miyazaki" || ev.slug === "2026-nagoya" ? (
        <JsonLd
          data={summitEventJsonLd({
            key: ev.slug === "2026-miyazaki" ? "miyazaki" : "nagoya",
            id: `${APP_URL}/summit/${ev.slug}#event`,
            url: `${APP_URL}/summit/${ev.slug}`,
            description: ev.upcoming
              ? `${ev.name} は ${ev.dates}、${ev.place} で開催する食の事業者サミット。登壇、試食・試飲、展示、商談、ネットワーキングを通じて、生産者・食品メーカー・流通・小売・飲食・行政・大学をつなぐ。`
              : `${ev.name}（${ev.dates}／${ev.place}）の記録。食の事業者サミットとして、登壇、試食・試飲、展示、商談、ネットワーキングを行った。`,
          })}
        />
      ) : null}
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "FOOD JAPAN NAKAMA", path: "/business" },
          { name: ev.name, path: `/summit/${ev.slug}` },
        ])}
      />
      <p className="text-[11px] font-semibold tracking-[0.2em] text-[var(--muted)]">{ev.name}</p>
      <h1 className="mt-2 font-serif text-[28px] leading-tight text-[var(--ink)] sm:text-[36px]">
        {ev.heading}
      </h1>
      <p className="mt-3 text-[13px] text-[var(--muted)]">
        {ev.dates}　／　{ev.place}
      </p>
      {/* ⚠️ これからの開催と、終わった開催で書き分ける。終わったら upcoming を false に */}
      <p className="mt-4 max-w-[46em] text-[15px] leading-8 text-[var(--ink-2)]">
        {ev.upcoming ? (
          <>
            {ev.name} は、{ev.dates}に{ev.place}で開催します。
            当日の様子は、参加された方々が持ち寄る写真・動画・記事で、随時ご紹介します。
            生まれた出会いは、
          </>
        ) : (
          <>
            {ev.name} の様子を、参加した方々が持ち寄った写真・動画・記事でご紹介します。
            ここで生まれた出会いは、
          </>
        )}
        <Link href="/" className="underline underline-offset-2 hover:no-underline">FOOD JAPAN NAKAMA</Link>
        で続いています。
      </p>

      {/* 他の開催への行き来 */}
      {SUMMIT_EVENTS.length > 1 ? (
        <div className="mt-6 flex flex-wrap gap-2">
          {SUMMIT_EVENTS.map((o) => (
            <Link
              key={o.slug}
              href={`/summit/${o.slug}`}
              aria-current={o.slug === ev.slug ? "page" : undefined}
              className={`rounded-full border px-4 py-1.5 text-[12px] font-semibold ${
                o.slug === ev.slug
                  ? "border-[var(--ink)] bg-[var(--ink)] text-white"
                  : "border-[var(--line)] text-[var(--ink-2)] hover:border-[var(--ink)]"
              }`}
            >
              {o.shortName}
            </Link>
          ))}
        </div>
      ) : null}

      {/*
        ── 公式サイトへ送る（2026-12-01 ユーザー指示「連携」）──
        ⚠️⚠️ **チケットと最新の内容は公式サイトが正**。NAKAMA 側は控えなので、
           申込・詳細は必ず向こうへ送る（ここで申込を受けない）。
        ⚠️ 開催ごとにドメインが違う（宮崎 food.kanpai-lab.com／名古屋 nagoya.food-japan-summit.jp）。
           SUMMIT_EVENTS.siteUrl から出す。URLをこのファイルに書かない。
      */}
      {ev.siteUrl ? (
        <div className="mt-6 flex flex-wrap gap-3">
          <a
            href={ev.applyUrl ?? ev.siteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={btn("primary")}
          >
            {ev.upcoming ? "公式サイトで申し込む" : "公式サイトを見る"}
          </a>
          {ev.timetableUrl ? (
            <a
              href={ev.timetableUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={btn("secondary")}
            >
              タイムテーブル
            </a>
          ) : null}
        </div>
      ) : null}

      {/* ── プログラム（公式サイトの控え）── */}
      {program.length > 0 ? (
        <section className="mt-12">
          <h2 className="font-serif text-[22px] text-[var(--ink)]">プログラム</h2>
          <p className="mt-1 text-[12px] leading-6 text-[var(--muted)]">
            公式サイトの内容をそのまま載せています。最新の内容と申込は
            <a
              href={ev.siteUrl ?? "#"}
              target="_blank"
              rel="noopener noreferrer"
              className="mx-1 underline underline-offset-2"
            >
              公式サイト
            </a>
            をご確認ください。
          </p>

          <div className="mt-5 flex flex-col gap-7">
            {days.map(([day, items]) => (
              <div key={day}>
                <p className="text-[13px] font-bold text-[var(--ink)]">{day}</p>
                <ul className="mt-2 flex flex-col divide-y divide-[var(--line-soft)] rounded-[12px] border border-[var(--line)] bg-white">
                  {items.map((s) => (
                    <li key={s.id} className="px-4 py-4 sm:px-5">
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-4">
                        <p className="shrink-0 text-[12px] font-bold tabular-nums text-[var(--green-d)] sm:w-[92px]">
                          {formatJst(s.startAt, false)}
                          {s.endAt ? `–${formatJst(s.endAt, false)}` : ""}
                        </p>
                        <div className="min-w-0 flex-1">
                          <a
                            href={s.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[14px] font-medium leading-6 text-[var(--ink)] underline-offset-2 hover:underline"
                          >
                            {s.title}
                          </a>
                          {s.place ? (
                            <p className="mt-0.5 text-[11px] text-[var(--muted)]">{s.place}</p>
                          ) : null}
                          {s.performers.length ? (
                            <p className="mt-1 text-[12px] leading-6 text-[var(--ink-2)]">
                              {s.performers.map((p, i) => (
                                <span key={`${s.id}-${p.name}-${i}`}>
                                  {i > 0 ? "・" : ""}
                                  {p.url ? (
                                    <a
                                      href={p.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="underline-offset-2 hover:underline"
                                    >
                                      {p.name}
                                    </a>
                                  ) : (
                                    p.name
                                  )}
                                </span>
                              ))}
                            </p>
                          ) : null}
                          {/* ⚠️ 出るのは掲載に同意している会社だけ（loadProgram で絞っている） */}
                          {s.nakamaMembers.length ? (
                            <p className="mt-1.5 flex flex-wrap gap-1.5">
                              {s.nakamaMembers.map((m) => (
                                <Link
                                  key={m.id}
                                  href={`/producers/${m.id}`}
                                  className="rounded-full border border-[var(--green)] bg-[var(--green-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--green-d)]"
                                >
                                  {m.name}を NAKAMA で見る →
                                </Link>
                              ))}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {shares.length === 0 ? (
        <div className="mt-10 rounded-[12px] border border-[var(--line)] bg-white px-6 py-12 text-center">
          <p className="text-[15px] font-bold text-[var(--ink)]">
            {ev.upcoming ? "開催に向けて準備中です。" : "ただいま準備中です。"}
          </p>
          <p className="mx-auto mt-2 max-w-[32em] text-[13px] leading-7 text-[var(--ink-2)]">
            {ev.upcoming
              ? "開催後、参加された方から届いた写真・動画・記事を、順に掲載していきます。"
              : "参加された方から届いた写真・動画・記事を、順に掲載していきます。"}
          </p>
        </div>
      ) : (
        <>
          <div className="mt-10 columns-1 gap-5 sm:columns-2 [&>*]:mb-5 [&>*]:break-inside-avoid">
            {shares.map((s) => (
              <ShareCard key={s.id} s={s} linkAuthor={false} />
            ))}
          </div>
          {total > shares.length ? (
            <p className="mt-6 text-center text-[12px] text-[var(--muted)]">
              ほかにも {total - shares.length}件 あります。
            </p>
          ) : null}
        </>
      )}

      <div className="mt-14 rounded-[12px] border border-[var(--green)] bg-[var(--green-soft)] px-6 py-9 text-center">
        <p className="text-[17px] font-bold leading-9 text-[var(--ink)]">
          {ev.upcoming
            ? "当日お会いする方と、そのあとも続けませんか。"
            : "当日お会いした方と、そのあとも続けませんか。"}
        </p>
        <p className="mx-auto mt-2 max-w-[36em] text-[13px] leading-7 text-[var(--ink-2)]">
          写真・動画・記事の持ち寄りは、参加された方（会員）のページから行えます。
        </p>
        <div className="mt-5 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            href={`/summit/share?e=${ev.slug}`}
            className={`${btn("primary", "lg")} w-full max-w-[320px] sm:w-auto`}
          >
            写真・動画・記事を共有する
          </Link>
          <Link href="/signup" className={`${btn("secondary", "lg")} w-full max-w-[320px] sm:w-auto`}>
            無料で登録する
          </Link>
        </div>
      </div>
    </div>
  );
}
