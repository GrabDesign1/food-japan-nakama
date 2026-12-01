// サミット公式サイトから、セッションと登壇者を取り込む（2026-12-01 ユーザー指示「連携」）。
//
// なぜこの形にしたか:
//   公式サイト（Onegaizar）側には読み取り用のAPIが無く、`robots.txt` も `/api` を拒んでいる。
//   一方で**各ページに schema.org の構造化データ（JSON-LD）が入っている**＝機械に読ませるために
//   置かれているものなので、これを読む。向こうのコードを触らずに連携できる。
//     - /sessions/<id>  → `@type: Event`（名前・日時・会場・登壇者のお名前）
//     - /speakers/<id>  → `@type: Person`（お名前・worksFor＝会社名）
//
// ⚠️⚠️ **登壇者の写真と経歴は取り込まない。** 公式サイトに公開されている
//    「お名前」と「会社名」までに留め、人物の中身はリンクで公式ページへ送る。
//    NAKAMA の決まり＝**本人の同意なく掲載はダメ**。
// ⚠️⚠️ **公式サイトが正。NAKAMA 側は控え。** 取り込んだ内容を NAKAMA で編集しない
//    （次の取り込みで上書きされる）。申込も受けない（公式サイトへ送る）。
// ⚠️⚠️ **開催ごとにドメインが違う**（宮崎 food.kanpai-lab.com／名古屋 nagoya.food-japan-summit.jp）。
//    読むのは `SUMMIT_EVENTS.siteUrl` と同じドメインだけ。
//
// 解析の素の部分（JSON-LD の読み取り・日時の整形）は summit-program-parse.ts。
// ⚠️ そちらは prisma を読まない（テストから直に呼ぶため）。
import { prisma } from "@/lib/db";
import { findSummitEvent, type SummitEvent } from "@/lib/summit-share-shared";
import {
  MAX_HTML_BYTES,
  PAGE_TIMEOUT_MS,
  PAGES_PER_RUN,
  CONCURRENCY,
  extractJsonLd,
  parseSession,
  parseSpeaker,
  pickFromSitemap,
  sourceIdOf,
} from "@/lib/summit-program-parse";

// 画面からも使うので、ここから出し直す（呼ぶ側が2つのファイルを意識しなくてよいように）
export { formatJst, jstDayKey, PAGES_PER_RUN } from "@/lib/summit-program-parse";

export type ProgramSyncResult = {
  ok: boolean;
  error?: string;
  /** 読んだページ数 */
  read: number;
  /** 新しく入った件数 */
  created: number;
  /** 既にあって中身を更新した件数 */
  updated: number;
  /** 公式サイトから消えていたので下げた件数 */
  removed: number;
  /** 次回に回したページ数（0 なら全部読み終えた） */
  remaining: number;
  /** 社名が一致して、会員に公式の登壇ページを結んだ数 */
  linkedMembers: number;
};

const emptyResult: ProgramSyncResult = {
  ok: false,
  read: 0,
  created: 0,
  updated: 0,
  removed: 0,
  remaining: 0,
  linkedMembers: 0,
};

/** 1ページ取ってくる。⚠️ 上限と制限時間つき。失敗は null（例外を投げない） */
async function fetchPage(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: {
        // ⚠️ 名乗りを変えると別の配信をされることがある（2026-11-26 に経験）。
        //    ⚠️ 名乗りに個人情報（担当者名・メール）を入れない。
        accept: "text/html",
        "user-agent": "FoodJapanNakama/1.0 (+https://nakama.food-japan-summit.jp)",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
    });
    if (!res.ok || !res.body) return null;

    // ⚠️ 丸ごと text() にしない。上限で切る（1ページ500KBあるため）
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        size += value.byteLength;
        if (size >= MAX_HTML_BYTES) {
          await reader.cancel().catch(() => {});
          break;
        }
      }
    }
    const buf = new Uint8Array(size);
    let at = 0;
    for (const c of chunks) {
      const take = Math.min(c.byteLength, size - at);
      buf.set(c.subarray(0, take), at);
      at += take;
      if (at >= size) break;
    }
    return new TextDecoder("utf-8").decode(buf);
  } catch {
    return null;
  }
}

/** sitemap.xml を取って、同じドメインのセッション／登壇者ページを返す */
export async function readSitemap(
  ev: SummitEvent
): Promise<{ sessions: string[]; speakers: string[] } | null> {
  if (!ev.siteUrl) return null;
  const xml = await fetchPage(`${ev.siteUrl}/sitemap.xml`);
  if (!xml) return null;
  return pickFromSitemap(xml, ev.siteUrl);
}

/** まとめて読む（同時 CONCURRENCY 本） */
async function fetchMany<T>(
  urls: string[],
  parse: (html: string) => T | null
): Promise<{ url: string; value: T }[]> {
  const out: { url: string; value: T }[] = [];
  let i = 0;
  async function worker() {
    for (;;) {
      const at = i++;
      if (at >= urls.length) return;
      const url = urls[at];
      const html = await fetchPage(url);
      if (!html) continue;
      const value = parse(html);
      if (value !== null) out.push({ url, value });
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, urls.length) }, worker));
  return out;
}

/**
 * まだ読んでいないものを先に、読んだものを後に並べ、上限で切る。
 * ⚠️ これをしないと、毎回同じ40件を読み直して先に進まない。
 */
function queueOf(all: string[], knownIds: Set<string>): { queue: string[]; remaining: number } {
  const fresh = all.filter((u) => !knownIds.has(sourceIdOf(u)));
  const rest = all.filter((u) => knownIds.has(sourceIdOf(u)));
  const queue = [...fresh, ...rest].slice(0, PAGES_PER_RUN);
  return { queue, remaining: all.length - queue.length };
}

/**
 * セッションを取り込む。
 * ⚠️ 1回で読むのは PAGES_PER_RUN ページまで。残りは「もう一度押す」で続きから入る
 *    （印＝公式サイト側のIDで突き合わせるので、何度押しても重複しない）。
 */
export async function syncSessions(tenantId: string, eventSlug: string): Promise<ProgramSyncResult> {
  const ev = findSummitEvent(eventSlug);
  if (!ev) return { ...emptyResult, error: "その開催はありません。" };
  if (!ev.siteUrl) return { ...emptyResult, error: `${ev.shortName} の公式サイトが設定されていません。` };

  const map = await readSitemap(ev);
  if (!map) return { ...emptyResult, error: "公式サイトの一覧（sitemap.xml）が読めませんでした。" };
  if (map.sessions.length === 0) {
    return { ...emptyResult, error: "公式サイトにセッションのページが見つかりませんでした。" };
  }

  const known = await prisma.summitSession.findMany({
    where: { tenantId, eventSlug },
    select: { sourceId: true },
  });
  const knownIds = new Set(known.map((k) => k.sourceId));
  const { queue, remaining } = queueOf(map.sessions, knownIds);

  const got = await fetchMany(queue, (html) => parseSession(extractJsonLd(html)));

  const out: ProgramSyncResult = { ...emptyResult, ok: true, read: queue.length, remaining };
  for (const { url, value } of got) {
    const sourceId = sourceIdOf(url);
    if (!sourceId) continue;
    const data = {
      url,
      title: value.title,
      description: value.description,
      startAt: value.startAt,
      endAt: value.endAt,
      place: value.place,
      performers: value.performers,
      performerOrgs: value.performerOrgs,
      fetchedAt: new Date(),
    };
    if (knownIds.has(sourceId)) out.updated++;
    else out.created++;
    await prisma.summitSession.upsert({
      where: { tenantId_eventSlug_sourceId: { tenantId, eventSlug, sourceId } },
      create: { tenantId, eventSlug, sourceId, ...data },
      update: data,
    });
  }

  // ⚠️⚠️ **全部読み終えた回だけ**、公式サイトから消えたものを下げる。
  //    途中で切り上げた回に消すと、まだ読んでいないセッションを消してしまう。
  if (remaining === 0 && got.length > 0) {
    const liveIds = map.sessions.map(sourceIdOf).filter(Boolean);
    const gone = await prisma.summitSession.deleteMany({
      where: { tenantId, eventSlug, sourceId: { notIn: liveIds } },
    });
    out.removed = gone.count;
  }
  return out;
}

/**
 * 登壇者ページを読んで控え、**会社名で NAKAMA 会員と突き合わせる**。
 *
 * ⚠️⚠️ **セッション側には会社名が無い**（実測：`performer` はお名前だけ）。
 *    だからここで「お名前 → 会社名」を作る。これが無いと
 *    「このセッションに出ている会社の NAKAMA ページ」に繋げられない。
 * ⚠️ 控えるのは お名前・会社名・公式ページのURL だけ。写真・経歴・肩書は控えない。
 * ⚠️ 社名が完全一致したときだけ結ぶ（似ている程度で別会社に結ぶと事故になる）。
 */
export async function syncSpeakers(tenantId: string, eventSlug: string): Promise<ProgramSyncResult> {
  const ev = findSummitEvent(eventSlug);
  if (!ev) return { ...emptyResult, error: "その開催はありません。" };
  if (!ev.siteUrl) return { ...emptyResult, error: `${ev.shortName} の公式サイトが設定されていません。` };

  const map = await readSitemap(ev);
  if (!map) return { ...emptyResult, error: "公式サイトの一覧（sitemap.xml）が読めませんでした。" };
  if (map.speakers.length === 0) {
    return { ...emptyResult, error: "公式サイトに登壇者のページが見つかりませんでした。" };
  }

  const known = await prisma.summitSpeaker.findMany({
    where: { tenantId, eventSlug },
    select: { sourceId: true },
  });
  const knownIds = new Set(known.map((k) => k.sourceId));
  const { queue, remaining } = queueOf(map.speakers, knownIds);

  const got = await fetchMany(queue, (html) => parseSpeaker(extractJsonLd(html)));

  // ⚠️ 1人ずつDBに聞かない。社名をまとめて引いて手元で照合する
  const orgs = [...new Set(got.map((g) => g.value.org).filter((o): o is string => !!o))];
  const members = orgs.length
    ? await prisma.member.findMany({
        where: { tenantId, name: { in: orgs } },
        select: { id: true, name: true, summitProfileUrl: true },
      })
    : [];
  const byName = new Map(members.map((m) => [m.name, m]));

  const out: ProgramSyncResult = { ...emptyResult, ok: true, read: queue.length, remaining };
  for (const { url, value } of got) {
    const sourceId = sourceIdOf(url);
    if (!sourceId) continue;
    const hit = value.org ? byName.get(value.org) : undefined;
    const data = {
      url,
      name: value.name,
      org: value.org,
      memberId: hit?.id ?? null,
      fetchedAt: new Date(),
    };
    if (knownIds.has(sourceId)) out.updated++;
    else out.created++;
    await prisma.summitSpeaker.upsert({
      where: { tenantId_eventSlug_sourceId: { tenantId, eventSlug, sourceId } },
      create: { tenantId, eventSlug, sourceId, ...data },
      update: data,
    });

    // 会員側にも公式の登壇ページを持たせる（事業者ページから公式へ送るため）
    if (hit && hit.summitProfileUrl !== url) {
      await prisma.member.update({ where: { id: hit.id }, data: { summitProfileUrl: url } });
      out.linkedMembers++;
    }
  }

  // ⚠️ 全部読み終えた回だけ、公式サイトから消えた人を下げる
  if (remaining === 0 && got.length > 0) {
    const liveIds = map.speakers.map(sourceIdOf).filter(Boolean);
    const gone = await prisma.summitSpeaker.deleteMany({
      where: { tenantId, eventSlug, sourceId: { notIn: liveIds } },
    });
    out.removed = gone.count;
  }
  return out;
}

export type ProgramSession = {
  id: string;
  url: string;
  title: string;
  description: string | null;
  startAt: Date | null;
  endAt: Date | null;
  place: string | null;
  /** 登壇者（公式サイトのページへのリンクつき） */
  performers: { name: string; url: string | null }[];
  /** 登壇している会社のうち、NAKAMA に事業者ページがあるもの */
  nakamaMembers: { id: string; name: string }[];
};

/**
 * 画面に出すプログラムを読む。
 *
 * ⚠️⚠️ **会社名が NAKAMA 会員と一致しても、掲載に同意していない会社のリンクは出さない**
 *    （listed:false＝ご本人が「はい」と言っていない。/producers/[id] も見せない決まり）。
 *    突き合わせ（memberId）は事務局が持っていてよいが、**画面に出すのは同意済みだけ**。
 * ⚠️ 公開ページからも呼ぶので tenantId は任意（listShares と同じ作法）。
 */
export async function loadProgram(eventSlug: string, tenantId?: string): Promise<ProgramSession[]> {
  const tenantWhere = tenantId ? { tenantId } : {};
  const [rows, speakers] = await Promise.all([
    prisma.summitSession.findMany({
      where: { eventSlug, ...tenantWhere },
      orderBy: [{ startAt: "asc" }, { title: "asc" }],
    }),
    prisma.summitSpeaker.findMany({
      where: { eventSlug, ...tenantWhere },
      select: { name: true, url: true, memberId: true },
    }),
  ]);
  if (rows.length === 0) return [];

  // お名前 → 公式ページ・会員ID
  const byName = new Map(speakers.map((s) => [s.name, s]));

  const memberIds = [...new Set(speakers.map((s) => s.memberId).filter((v): v is string => !!v))];
  const members = memberIds.length
    ? await prisma.member.findMany({
        // ⚠️ 同意済み（listed）かつ承認済みだけ
        where: { id: { in: memberIds }, ...tenantWhere, status: "APPROVED", listed: true },
        select: { id: true, name: true },
      })
    : [];
  const memberById = new Map(members.map((m) => [m.id, m]));

  return rows.map((r) => {
    const seen = new Set<string>();
    const nakamaMembers: { id: string; name: string }[] = [];
    for (const n of r.performers) {
      const sp = byName.get(n);
      const m = sp?.memberId ? memberById.get(sp.memberId) : undefined;
      if (m && !seen.has(m.id)) {
        seen.add(m.id);
        nakamaMembers.push(m);
      }
    }
    return {
      id: r.id,
      url: r.url,
      title: r.title,
      description: r.description,
      startAt: r.startAt,
      endAt: r.endAt,
      place: r.place,
      performers: r.performers.map((n) => ({ name: n, url: byName.get(n)?.url ?? null })),
      nakamaMembers,
    };
  });
}

/** 事務局の画面に出す件数 */
export async function countProgram(tenantId: string, eventSlug: string): Promise<number> {
  return prisma.summitSession.count({ where: { tenantId, eventSlug } });
}

/** 事務局の画面に出す、登壇者の突き合わせ状況 */
export async function speakerStats(
  tenantId: string,
  eventSlug: string
): Promise<{ total: number; withOrg: number; matched: number; listed: number }> {
  const rows = await prisma.summitSpeaker.findMany({
    where: { tenantId, eventSlug },
    select: { org: true, memberId: true },
  });
  const ids = [...new Set(rows.map((r) => r.memberId).filter((v): v is string => !!v))];
  const listed = ids.length
    ? await prisma.member.count({
        where: { id: { in: ids }, tenantId, status: "APPROVED", listed: true },
      })
    : 0;
  return {
    total: rows.length,
    withOrg: rows.filter((r) => r.org).length,
    matched: ids.length,
    listed,
  };
}
