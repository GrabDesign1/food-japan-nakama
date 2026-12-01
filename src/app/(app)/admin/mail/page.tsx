// メール配信（事務局）。2026-11-29。
//
// ⚠️⚠️ **ここは216名にまとめて送る画面。** /admin/members のチェックボックス方式は
//    少人数向けで、まとまった相手には使えなかった。
// ⚠️ 送信そのものは既存の `EmailJob`（中断しても再開・二重送信しない）に載せている。
import { redirect } from "next/navigation";
import Link from "next/link";
import { btn } from "@/lib/ui";
import { getSessionUser, isAdminRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { countSegments } from "@/lib/mail-segment";
import { aCard, aCardBody, aEyebrow, aH1, aNote } from "../_components/adminUi";
import { AdminNav } from "../_components/AdminNav";
import { MailComposer } from "./MailComposer";
import { SuppressionPanel } from "./SuppressionPanel";

export const metadata = { title: "メール配信" };

const fmt = (d: Date) =>
  new Intl.DateTimeFormat("ja-JP", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tokyo" }).format(d);

export default async function AdminMailPage() {
  const su = await getSessionUser();
  if (!su) redirect("/login");
  if (!isAdminRole(su.app.role)) redirect("/dashboard");

  const [counts, jobs, suppressions, suppressionCount, bounceByKind, webhookConfigured] = await Promise.all([
    countSegments(su.app.tenantId, "notice"),
    prisma.emailJob.findMany({
      where: { tenantId: su.app.tenantId },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    prisma.mailSuppression.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.mailSuppression.count(),
    // ⚠️ バウンスの件数は MailEvent を数えて出す（カウンタ列は持たない）
    prisma.mailEvent.groupBy({ by: ["kind"], _count: true }),
    Promise.resolve(Boolean(process.env.RESEND_WEBHOOK_SECRET)),
  ]);
  const bounce = Object.fromEntries(bounceByKind.map((b) => [b.kind, b._count])) as Record<string, number>;

  return (
    <div className="mx-auto max-w-[1100px] px-5 py-6">
      <p className={aEyebrow}>ADMIN</p>
      <h1 className={`${aH1} mt-1`}>メール配信</h1>
      <AdminNav current="mail" />

      <div className={`${aCard} mt-5`}>
        <div className={aCardBody}>
          <p className={aNote}>
            会員をまとめて選んで送ります。<strong className="text-[var(--ink)]">配信停止リンクは自動で付きます</strong>
            （押すだけで止まる・ログイン不要）。止めた方へは、以後どの配信でも送りません。
          </p>
          <p className={`${aNote} mt-1`}>
            いま配信停止：<strong className="text-[var(--ink)]">{suppressionCount}件</strong>
            {bounce.hard || bounce.soft || bounce.complaint ? (
              <>
                {" "}／ 宛先不明 {bounce.hard ?? 0}・一時失敗 {bounce.soft ?? 0}・迷惑メール報告{" "}
                {bounce.complaint ?? 0}
              </>
            ) : null}
          </p>
          {/* ⚠️⚠️ **鍵が未設定だとバウンスを受け取れない。** 届かなかったアドレスに送り続けて
              ドメイン評価が落ち、最後はログイン認証メールまで届かなくなる。必ず気づけるように出す。 */}
          {!webhookConfigured ? (
            <p className="mt-2 rounded-[8px] border border-[var(--red)] bg-[#FBF1EE] px-3 py-2 text-[12px] leading-6 text-[var(--red)]">
              ⚠️ バウンスを受け取れていません（<code>RESEND_WEBHOOK_SECRET</code> が未設定）。
              このまま一斉配信すると、届かないアドレスに送り続けてドメインの評価が落ちます。
              Resend の Webhooks に{" "}
              <code>https://nakama.food-japan-summit.jp/api/resend/webhook</code>{" "}
              を登録し、<code>email.bounced</code> と <code>email.complained</code> を選んで、
              出てきた署名シークレットを環境変数に入れてください。
            </p>
          ) : null}
        </div>
      </div>

      {/* ⚠️ 会員ではない相手への案内メールは別の画面・別の送信ドメイン（2026-12-02）。
          ここから行けないと、作っても誰も気づかない。 */}
      <div className={`${aCard} mt-3`}>
        <div className={`${aCardBody} flex flex-wrap items-center justify-between gap-3`}>
          <p className={aNote}>
            会員ではない相手（過去に商談会・サミットのご案内をお送りした名簿）へは、
            <strong className="text-[var(--ink)]">1件ずつ文面を変えた案内メール</strong>を別の画面から送ります。
            送信元も分けてあります（<code>news.food-japan-summit.jp</code>）。
          </p>
          <Link href="/admin/mail/outreach" className={btn("secondary", "sm")}>
            案内メールの配信へ
          </Link>
        </div>
      </div>

      <div className="mt-5">
        <MailComposer counts={counts} />
      </div>

      {/* ── 送信の履歴 ── */}
      <section className="mt-8">
        <h2 className="text-[14px] font-bold text-[var(--ink)]">送信の履歴</h2>
        {jobs.length === 0 ? (
          <div className={`${aCard} mt-2`}>
            <div className={aCardBody}>
              <p className={aNote}>まだ配信していません。</p>
            </div>
          </div>
        ) : (
          <ul className="mt-2 space-y-2">
            {jobs.map((j) => (
              <li key={j.id} className={aCard}>
                <div className={`${aCardBody} flex flex-wrap items-start justify-between gap-3`}>
                  <div className="min-w-0">
                    <p className="text-[13px] font-bold text-[var(--ink)]">
                      {j.subject}
                      <span className="ml-2 rounded bg-[var(--line-soft)] px-1.5 py-0.5 text-[11px] font-normal text-[var(--muted)]">
                        {j.kind === "ad" ? "広告" : "利用案内"}
                      </span>
                      {j.status === "running" ? (
                        <span className="ml-2 rounded bg-[var(--orange-soft)] px-1.5 py-0.5 text-[11px] font-normal text-[var(--ink-2)]">
                          送信中
                        </span>
                      ) : null}
                    </p>
                    <p className={`${aNote} mt-0.5`}>
                      {fmt(j.createdAt)}／{j.createdByName}
                    </p>
                  </div>
                  <div className="text-right text-[12px] text-[var(--muted)]">
                    <p>
                      送信 <strong className="text-[var(--ink)]">{j.sentCount}</strong>
                      {j.failedCount > 0 ? (
                        <span className="ml-2 text-[var(--red)]">失敗 {j.failedCount}</span>
                      ) : null}
                    </p>
                    {j.suppressedCount > 0 ? <p>配信停止で除外 {j.suppressedCount}</p> : null}
                    {j.skippedCount > 0 ? <p>未同意などで除外 {j.skippedCount}</p> : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ── 配信停止リスト ── */}
      <section className="mt-8">
        <h2 className="text-[14px] font-bold text-[var(--ink)]">配信停止リスト</h2>
        <p className={`${aNote} mt-1`}>
          ⚠️ 本人が止めたもの・宛先不明で止まったものは<strong className="text-[var(--ink)]">解除できません</strong>
          （本人の意思のため）。解除できるのは事務局が手で入れたものだけです。
        </p>
        <div className="mt-2">
          <SuppressionPanel
            rows={suppressions.map((r) => ({
              email: r.email,
              reason: r.reason,
              note: r.note,
              createdAt: fmt(r.createdAt),
            }))}
            total={suppressionCount}
          />
        </div>
      </section>
    </div>
  );
}
