// サミット公式サイトの構造化データを読む「素の部分」（2026-12-01）。
//
// ⚠️⚠️ **このファイルから prisma を読まないこと。** テストから直に呼ぶために分けている
//    （summit-share-shared.ts と同じ理由）。DBを触る処理は summit-program.ts 側。
// ⚠️⚠️ **HTMLの見た目（class 名やタグの並び）は読まない。** 読むのは JSON-LD だけ。
//    当てにすると公式サイトの改修で黙って壊れる。

/** 1ページあたりの読み取り上限。⚠️ 公式サイトは1ページ200〜500KBある（実測） */
export const MAX_HTML_BYTES = 1_500_000;
/** 1ページの待ち時間 */
export const PAGE_TIMEOUT_MS = 10_000;
/** 1回の取り込みで読むページ数の上限。⚠️ 画面が時間切れになるのを防ぐ */
export const PAGES_PER_RUN = 40;
/** 同時に読む数。⚠️ 相手のサイトに負荷をかけない */
export const CONCURRENCY = 4;

export function str(v: unknown, max = 500): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t ? t.slice(0, max) : null;
}

export function date(v: unknown): Date | null {
  const s = str(v, 40);
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** HTML の中の JSON-LD を全部取り出す（読めないものは捨てる） */
export function extractJsonLd(html: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(m[1]);
      for (const one of Array.isArray(parsed) ? parsed : [parsed]) {
        if (one && typeof one === "object") out.push(one as Record<string, unknown>);
      }
    } catch {
      // 壊れていたら黙って捨てる（1つ読めなくても他は読む）
    }
  }
  return out;
}

export type ParsedSession = {
  title: string;
  description: string | null;
  startAt: Date | null;
  endAt: Date | null;
  place: string | null;
  performers: string[];
  performerOrgs: string[];
};

/**
 * セッションページの `Event` を、保存する形に直す。
 * ⚠️ 実測（2026-12-01）：`performer` には**お名前しか入っていない**。
 *    会社名は登壇者ページ（Person.worksFor）にしか無いので、ここでは空のままになる。
 */
export function parseSession(blocks: Record<string, unknown>[]): ParsedSession | null {
  const ev = blocks.find((b) => b["@type"] === "Event");
  if (!ev) return null;
  const title = str(ev.name, 300);
  if (!title) return null;

  const loc = ev.location as { name?: unknown } | undefined;
  const perf = Array.isArray(ev.performer) ? ev.performer : ev.performer ? [ev.performer] : [];

  const performers: string[] = [];
  const performerOrgs: string[] = [];
  for (const p of perf) {
    const o = p as { name?: unknown; worksFor?: { name?: unknown } };
    const n = str(o?.name, 100);
    if (n && !performers.includes(n)) performers.push(n);
    const org = str(o?.worksFor?.name, 150);
    if (org && !performerOrgs.includes(org)) performerOrgs.push(org);
  }

  return {
    title,
    description: str(ev.description, 2000),
    startAt: date(ev.startDate),
    endAt: date(ev.endDate),
    place: str(loc?.name, 200),
    performers: performers.slice(0, 20),
    performerOrgs: performerOrgs.slice(0, 20),
  };
}

export type ParsedSpeaker = { name: string; org: string | null };

/**
 * 登壇者ページの `Person` を読む。
 * ⚠️⚠️ **写真(image)・経歴(description)・肩書(jobTitle)は読まない。**
 *    NAKAMA の決まり＝本人の同意なく掲載はダメ。人物の中身は公式ページへリンクで送る。
 */
export function parseSpeaker(blocks: Record<string, unknown>[]): ParsedSpeaker | null {
  const p = blocks.find((b) => b["@type"] === "Person");
  if (!p) return null;
  const name = str(p.name, 100);
  if (!name) return null;
  const worksFor = p.worksFor as { name?: unknown } | undefined;
  return { name, org: str(worksFor?.name, 150) };
}

/**
 * 日本時間で「12月15日(月) 9:40」の形にする。
 * ⚠️⚠️ **タイムゾーンを必ず指定する。** サーバー（Vercel）はUTCなので、指定しないと
 *    9:40 のセッションが 0:40 と出る（2026-12-01 に実際に取り違えた）。
 */
export function formatJst(d: Date | null, withDate = true): string {
  if (!d) return "";
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    ...(withDate ? { month: "long", day: "numeric", weekday: "short" } : {}),
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

/** 「12月15日(月)」だけ（日ごとの見出しに使う） */
export function jstDayKey(d: Date | null): string {
  if (!d) return "";
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(d);
}

/** URL の末尾をIDとして使う */
export function sourceIdOf(url: string): string {
  try {
    const p = new URL(url).pathname.split("/").filter(Boolean);
    return p[p.length - 1] ?? "";
  } catch {
    return "";
  }
}

/**
 * sitemap.xml から、**同じドメインの** セッション／登壇者ページだけ取り出す。
 * ⚠️⚠️ 外部のURLが混じっても追わない（開催ごとにドメインが違うため、ホスト名で必ず絞る）。
 */
export function pickFromSitemap(xml: string, siteUrl: string): { sessions: string[]; speakers: string[] } {
  let host: string;
  try {
    host = new URL(siteUrl).host;
  } catch {
    return { sessions: [], speakers: [] };
  }

  const locs = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1]);
  const sessions: string[] = [];
  const speakers: string[] = [];
  for (const l of locs) {
    let u: URL;
    try {
      u = new URL(l);
    } catch {
      continue;
    }
    if (u.host !== host) continue;
    if (/^\/sessions\/[^/]+$/.test(u.pathname)) sessions.push(u.toString());
    else if (/^\/speakers\/[^/]+$/.test(u.pathname)) speakers.push(u.toString());
  }
  return { sessions, speakers };
}
