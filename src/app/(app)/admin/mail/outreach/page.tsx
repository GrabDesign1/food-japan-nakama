// 案内メール配信（会員ではない相手への一斉送信）。2026-12-02。
//
// ⚠️⚠️ **/admin/mail とは別の仕組み。** あちらは会員216名へ同じ文面を送る画面。
//    こちらは**1件ずつ文面が違う**5,666件の名簿を、1日ずつに分けて送る。
// ⚠️⚠️ **送信ドメインが別**（`news.food-japan-summit.jp`）。会員のログイン認証メールは
//    grab-design.com から出ているので、評価が落ちても会員のログインは巻き込まれない。
// ⚠️ この画面には会員ではない人のメールアドレスが並ぶ。事務局だけが見る。
import { redirect } from "next/navigation";
import Link from "next/link";
import { getSessionUser, isAdminRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { aCard, aCardBody, aEyebrow, aH1, aNote, aBadge, aTable, aTh, aTd } from "../../_components/adminUi";
import { AdminNav } from "../../_components/AdminNav";
import { percentDone, daysLeft, WARMUP_PER_DAY } from "@/lib/outreach-core";
import { progressOf } from "@/lib/outreach";
import { TestSendForm, LimitForm, StatusForm } from "./OutreachPanel";

export const metadata = { title: "案内メールの配信" };

const STATUS_LABEL: Record<string, { text: string; tone: "neutral" | "green" | "amber" | "blue" }> = {
  draft: { text: "下書き（まだ送らない）", tone: "neutral" },
  sending: { text: "送信中", tone: "green" },
  paused: { text: "止めている", tone: "amber" },
  done: { text: "送り終えた", tone: "blue" },
};

export default async function AdminOutreachPage() {
  const su = await getSessionUser();
  if (!su) redirect("/login");
  if (!isAdminRole(su.app.role)) redirect("/dashboard");

  const campaigns = await prisma.outreach.findMany({
    where: { tenantId: su.app.tenantId },
    orderBy: { createdAt: "desc" },
  });

  const rows = await Promise.all(
    campaigns.map(async (c) => {
      const p = await progressOf(c.id);
      const [sample, failed] = await Promise.all([
        prisma.outreachRecipient.findFirst({
          where: { outreachId: c.id, status: "pending" },
          orderBy: [{ batch: "asc" }, { createdAt: "asc" }],
          select: { email: true, company: true, subject: true, body: true, batch: true },
        }),
        prisma.outreachRecipient.findMany({
          where: { outreachId: c.id, status: "failed" },
          orderBy: { updatedAt: "desc" },
          take: 10,
          select: { email: true, reason: true },
        }),
      ]);
      const byBatch = await prisma.outreachRecipient.groupBy({
        by: ["batch", "status"],
        where: { outreachId: c.id },
        _count: { _all: true },
      });
      return { c, p, sample, failed, byBatch };
    })
  );

  return (
    <div className="mx-auto max-w-[1100px] px-5 py-6">
      <p className={aEyebrow}>ADMIN ・ OUTREACH</p>
      <h1 className={`${aH1} mt-1`}>案内メールの配信</h1>
      <AdminNav current="mail" />

      <div className={`${aCard} mt-5`}>
        <div className={aCardBody}>
          <p className={aNote}>
            過去に商談会・サミットのご案内をお送りした先へ、
            <strong className="text-[var(--ink)]">1件ずつ文面を変えて</strong>お送りします。
            会員向けの一斉送信は{" "}
            <Link href="/admin/mail" className="text-[var(--green-d)] underline">
              メール配信
            </Link>{" "}
            です（別の仕組み・別の送信元）。
          </p>
          <p className={`${aNote} mt-1`}>
            送信元は <code>news.food-japan-summit.jp</code>。
            ⚠️ 作ったばかりのドメインなので、
            <strong className="text-[var(--ink)]">1日の上限を少しずつ上げます</strong>
            （{WARMUP_PER_DAY.join(" → ")} 通/日）。いきなり増やすと迷惑メール扱いになり、
            以後どの案内も届かなくなります。
          </p>
        </div>
      </div>

      {rows.length === 0 ? (
        // ⚠️ 0件のときに何も出ないと「壊れている」と思われる。次にすることを書く。
        <div className={`${aCard} mt-5`}>
          <div className={aCardBody}>
            <p className={aNote}>
              配信はまだありません。名簿の取り込みは
              <code className="mx-1">npx tsx scripts/outreach-import.ts</code>
              で行います（取り込んだだけでは1通も送りません）。
            </p>
          </div>
        </div>
      ) : (
        <div className="mt-5 space-y-5">
          {rows.map(({ c, p, sample, failed, byBatch }) => {
            const label = STATUS_LABEL[c.status] ?? STATUS_LABEL.draft;
            const left = daysLeft(p.pending, c.dailyLimit);
            const countOf = (batch: string, status: string) =>
              byBatch.find((b) => b.batch === batch && b.status === status)?._count._all ?? 0;

            return (
              <section key={c.id} className={aCard}>
                <div className={aCardBody}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-[15px] font-bold text-[var(--ink)]">{c.name}</h2>
                      {c.note ? <p className={`${aNote} mt-0.5`}>{c.note}</p> : null}
                    </div>
                    <span className={aBadge(label.tone)}>{label.text}</span>
                  </div>

                  {/* ── 進み具合 ── */}
                  <div className="mt-4">
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#EDF0F2]">
                      <div
                        className="h-full rounded-full bg-[var(--green-d)]"
                        style={{ width: `${percentDone(p)}%` }}
                      />
                    </div>
                    <p className={`${aNote} mt-1.5`}>
                      全 <b className="text-[var(--ink)]">{p.total.toLocaleString()}</b> 件 ／ 送信済み{" "}
                      <b className="text-[var(--ink)]">{p.sent.toLocaleString()}</b> ／ 残り{" "}
                      {p.pending.toLocaleString()}
                      {p.skipped > 0 ? <> ／ 送らない {p.skipped.toLocaleString()}</> : null}
                      {p.failed > 0 ? (
                        <span className="ml-1 text-[var(--red)]">／ 失敗 {p.failed.toLocaleString()}</span>
                      ) : null}
                      {left !== null && left > 0 ? <>　（この調子だとあと約 {left} 日）</> : null}
                    </p>
                  </div>

                  {/* ── 組ごとの内訳 ── */}
                  <table className={`${aTable} mt-4`}>
                    <thead>
                      <tr>
                        <th className={aTh}>組</th>
                        <th className={aTh}>残り</th>
                        <th className={aTh}>送信済み</th>
                        <th className={aTh}>送らない</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        { k: "A", label: "A：11/17 宮崎の商談会にお誘いした方" },
                        { k: "B", label: "B：宮崎のご案内をお送りした先" },
                      ].map((b) => (
                        <tr key={b.k}>
                          <td className={aTd}>{b.label}</td>
                          <td className={aTd}>{countOf(b.k, "pending").toLocaleString()}</td>
                          <td className={aTd}>{countOf(b.k, "sent").toLocaleString()}</td>
                          <td className={aTd}>
                            {(countOf(b.k, "skipped") + countOf(b.k, "failed")).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {/* ── 操作 ── */}
                  <div className="mt-5 flex flex-col gap-3 border-t border-[#E3E6E8] pt-4">
                    <LimitForm id={c.id} current={c.dailyLimit} options={[...WARMUP_PER_DAY]} />
                    <TestSendForm id={c.id} defaultTo={su.app.email} />
                    <StatusForm
                      id={c.id}
                      status={c.status}
                      pendingCount={p.pending}
                      dailyLimit={c.dailyLimit}
                    />
                  </div>

                  {/* ── 次に出す1通（そのままの文面）── */}
                  {sample ? (
                    <details className="mt-5 border-t border-[#E3E6E8] pt-4">
                      <summary className="cursor-pointer text-[13px] font-bold text-[var(--ink)]">
                        次に出る1通を見る（{sample.company || sample.email}）
                      </summary>
                      <p className={`${aNote} mt-2`}>
                        件名：<b className="text-[var(--ink)]">{sample.subject}</b>
                      </p>
                      <pre className="mt-2 max-h-[420px] overflow-auto whitespace-pre-wrap rounded-[6px] bg-[#F7F9FA] p-3 text-[12px] leading-6 text-[var(--ink-2)]">
                        {sample.body}
                      </pre>
                      <p className={`${aNote} mt-1`}>
                        ⚠️ 末尾の <code>{"{UNSUB}"}</code> は、送るときに1人ずつ違う配信停止URLに変わります。
                      </p>
                    </details>
                  ) : null}

                  {/* ── 失敗した宛先 ── */}
                  {failed.length > 0 ? (
                    <div className="mt-5 border-t border-[#E3E6E8] pt-4">
                      <h3 className="text-[13px] font-bold text-[var(--red)]">送れなかった宛先</h3>
                      <ul className="mt-2 space-y-1">
                        {failed.map((f) => (
                          <li key={f.email} className="text-[12px] text-[var(--muted)]">
                            {f.email}
                            {f.reason ? <span className="ml-2">{f.reason}</span> : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
