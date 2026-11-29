"use client";

/** 配信停止リストの表示と、事務局による追加・解除。2026-11-29。 */
import { useActionState } from "react";
import { toggleSuppression, type MailState } from "./actions";
import { btn, input } from "@/lib/ui";
import { aCard, aCardBody, aNote } from "../_components/adminUi";

const REASON_LABEL: Record<string, string> = {
  unsubscribed: "本人が停止",
  hard_bounce: "宛先が存在しない",
  complaint: "迷惑メール報告",
  manual: "事務局が追加",
};

export function SuppressionPanel({
  rows,
  total,
}: {
  rows: { email: string; reason: string; note: string | null; createdAt: string }[];
  total: number;
}) {
  const [state, action, pending] = useActionState<MailState, FormData>(toggleSuppression, {});

  return (
    <div className={aCard}>
      <div className={aCardBody}>
        <form action={action} className="flex flex-wrap items-center gap-2">
          <input name="email" placeholder="メールアドレス" className={`${input("sm")} min-w-[240px] flex-1`} />
          <button name="remove" value="0" disabled={pending} className={btn("ghost", "sm")}>
            停止に追加
          </button>
          <button name="remove" value="1" disabled={pending} className={btn("ghost", "sm")}>
            解除（事務局追加ぶんのみ）
          </button>
        </form>
        {state.message ? <p className="mt-2 text-[12px] text-[var(--green-d)]">{state.message}</p> : null}
        {state.error ? <p className="mt-2 text-[12px] text-[var(--red)]">{state.error}</p> : null}

        {rows.length === 0 ? (
          <p className={`${aNote} mt-4`}>配信停止はまだありません。</p>
        ) : (
          <>
            <table className="mt-4 w-full border-collapse text-[12px]">
              <tbody>
                {rows.map((r) => (
                  <tr key={r.email} className="border-b border-[#E3E6E8]">
                    <td className="py-1.5 pr-2 font-mono text-[var(--ink)]">{r.email}</td>
                    <td className="py-1.5 pr-2 text-[var(--muted)]">
                      {REASON_LABEL[r.reason] ?? r.reason}
                    </td>
                    <td className="py-1.5 text-right text-[var(--muted)]">{r.createdAt}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {total > rows.length ? (
              <p className={`${aNote} mt-2`}>ほか {total - rows.length} 件（新しい50件を表示）</p>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
