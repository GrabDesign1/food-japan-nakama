// 事務局：サミット公式サイトとの連携（2026-12-01 ユーザー指示「連携」）。
//
// ⚠️⚠️ **この画面のいちばんの価値は「登壇するのに NAKAMA に出ていない会社」の一覧**。
//    2026-12-01 実測で、名古屋の登壇者63人のうち24人は社名が NAKAMA 会員と一致したが、
//    掲載に同意している（listed）会社はごく一部だった。
//    ＝**声をかける相手がここに並ぶ**。取り込みボタンはそのための道具。
// ⚠️ 公式サイトが正。NAKAMA 側は控えなので、ここで内容を編集しない（次の取り込みで消える）。
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { SUMMIT_EVENTS } from "@/lib/summit-share-shared";
import { countProgram, speakerStats } from "@/lib/summit-program";
import { aEyebrow, aH1, aNote, aCard, aCardBody } from "../_components/adminUi";
import { AdminNav } from "../_components/AdminNav";
import { ImportButtons } from "./ImportButtons";
import Link from "next/link";

export const metadata = { title: "サミット連携" };

export default async function AdminSummitPage() {
  const su = await requireAdmin();
  const tenantId = su.app.tenantId;

  const events = await Promise.all(
    SUMMIT_EVENTS.map(async (ev) => {
      const [sessions, stats, speakers] = await Promise.all([
        countProgram(tenantId, ev.slug),
        speakerStats(tenantId, ev.slug),
        // 社名が一致した登壇者と、その会社の掲載状態
        prisma.summitSpeaker.findMany({
          where: { tenantId, eventSlug: ev.slug, memberId: { not: null } },
          select: { name: true, org: true, memberId: true, url: true },
          orderBy: { name: "asc" },
        }),
      ]);
      const ids = [...new Set(speakers.map((s) => s.memberId).filter((v): v is string => !!v))];
      const members = ids.length
        ? await prisma.member.findMany({
            where: { id: { in: ids }, tenantId },
            select: {
              id: true,
              name: true,
              listed: true,
              status: true,
              completionRate: true,
              _count: { select: { users: true } },
            },
          })
        : [];
      return { ev, sessions, stats, speakers, members };
    })
  );

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className={aEyebrow}>ADMIN ・ SUMMIT</p>
        <h1 className={aH1}>サミット連携</h1>
        <p className={`${aNote} mt-1`}>
          公式サイトに置かれている<b className="text-[var(--ink)]">構造化データ</b>を読み、
          セッションと登壇者を NAKAMA に取り込みます。
          <b className="text-[var(--ink)]">写真と経歴は取り込みません</b>
          （お名前と会社名まで。人物の中身は公式ページへのリンクで送ります）。
        </p>
      </div>
      <AdminNav current="summit" />

      {events.map(({ ev, sessions, stats, speakers, members }) => {
        const byId = new Map(members.map((m) => [m.id, m]));
        const notListed = speakers.filter((s) => {
          const m = s.memberId ? byId.get(s.memberId) : undefined;
          return m && !(m.listed && m.status === "APPROVED");
        });

        return (
          <div key={ev.slug} className={aCard}>
            <div className={aCardBody}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-[15px] font-bold text-[var(--ink)]">
                  {ev.shortName}
                  <span className="ml-2 text-[12px] font-normal text-[var(--muted)]">
                    {ev.dates}／{ev.place}
                  </span>
                </h2>
                <div className="flex flex-wrap gap-3 text-[12px]">
                  {ev.siteUrl ? (
                    <a
                      href={ev.siteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[var(--green-d)] underline"
                    >
                      公式サイト
                    </a>
                  ) : null}
                  <Link href={`/summit/${ev.slug}`} className="text-[var(--green-d)] underline">
                    NAKAMAの特設ページ
                  </Link>
                </div>
              </div>

              {!ev.siteUrl ? (
                <p className={`${aNote} mt-2`}>
                  この開催は公式サイトが設定されていません（`summit-share-shared.ts` の `siteUrl`）。
                </p>
              ) : (
                <>
                  <p className={`${aNote} mt-2`}>
                    取り込み済み：セッション <b className="text-[var(--ink)]">{sessions}</b> 件／
                    登壇者 <b className="text-[var(--ink)]">{stats.total}</b> 人
                    （社名あり {stats.withOrg}／NAKAMA会員と一致 {stats.matched}／
                    <b className="text-[var(--ink)]">そのうち掲載に同意ずみ {stats.listed}</b>）
                  </p>

                  <div className="mt-3">
                    <ImportButtons eventSlug={ev.slug} />
                  </div>

                  {/* ⚠️ ここが本題。登壇するのに NAKAMA に出ていない会社 */}
                  {notListed.length > 0 ? (
                    <div className="mt-5 rounded-[6px] border border-[var(--amber-line)] bg-[var(--amber-bg)] p-4">
                      <p className="text-[13px] font-bold text-[var(--amber-ink)]">
                        登壇するのに、NAKAMA に出ていない会社が {notListed.length} 社あります
                      </p>
                      <p className="mt-1 text-[12px] leading-6 text-[var(--amber-ink)]">
                        掲載はご本人の同意が要るため、事務局では出せません。
                        声をかける相手の一覧として使ってください。
                      </p>
                      <ul className="mt-3 flex flex-col gap-1.5">
                        {notListed.map((s) => {
                          // ⚠️ 断定（!）しない。取り違えがあっても画面を落とさない
                          const m = s.memberId ? byId.get(s.memberId) : undefined;
                          if (!m) return null;
                          return (
                            <li
                              key={s.url}
                              className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[12px]"
                            >
                              <span className="font-medium text-[var(--ink)]">{m.name}</span>
                              <span className="text-[var(--muted)]">{s.name} さん</span>
                              <span className="text-[var(--muted)]">
                                記入率 {m.completionRate ?? 0}%
                              </span>
                              <span className="text-[var(--muted)]">
                                {m._count.users > 0 ? "アカウントあり" : "アカウントなし"}
                              </span>
                              <Link
                                href={`/admin/members?q=${encodeURIComponent(m.name)}`}
                                className="text-[var(--green-d)] underline"
                              >
                                会員管理で開く
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ) : stats.matched > 0 ? (
                    <p className={`${aNote} mt-4`}>
                      社名が一致した会社はすべて掲載に同意ずみです。
                    </p>
                  ) : null}

                  {sessions === 0 ? (
                    <p className={`${aNote} mt-4`}>
                      まだ取り込んでいません。「セッションを取り込む」を押してください。
                    </p>
                  ) : null}
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
