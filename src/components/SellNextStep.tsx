import Link from "next/link";
import type { SellStatus } from "@/lib/sell-status";
import { btn } from "@/lib/ui";

/**
 * 「売れる状態」までの次の一歩を1つだけ出す。2026-11-29。
 *
 * ⚠️⚠️ **やることを並べない。次の1つだけ出す。** 6つ並べると、どれから手を付けるか
 *    分からなくなって、結局どれもやらない。
 * ⚠️ 進捗を数字で見せる。「あと2つ」が見えると人は進む。見えないと止まる。
 * ⚠️ 置く場所：台帳の一覧・登録直後・お店の管理。
 *    **登録して終わりにさせない**のが目的なので、台帳側に必ず置くこと。
 */
export function SellNextStep({
  status,
  /** compact＝台帳一覧などに挟む細い帯 */
  variant = "card",
}: {
  status: SellStatus;
  variant?: "card" | "compact";
}) {
  // 売れる状態なら、わざわざ急かさない
  if (status.step === "done") {
    if (variant === "compact") return null;
    return (
      <div className="rounded-[12px] border border-[var(--line)] bg-[var(--green-soft)] p-4">
        <p className="text-[13px] font-bold text-[var(--ink)]">お店は公開中です</p>
        <p className="mt-1 text-[12px] text-[var(--ink-2)]">{status.note}</p>
      </div>
    );
  }

  const pct = Math.round((status.doneCount / status.totalCount) * 100);

  if (variant === "compact") {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-[10px] border border-[var(--line)] bg-[var(--orange-soft)] px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold text-[var(--ink)]">
            ネットでも売れます — つぎは「{status.title}」
          </p>
          <p className="mt-0.5 text-[12px] leading-5 text-[var(--ink-2)]">{status.note}</p>
        </div>
        <Link href={status.href} className={`${btn("primary", "sm")} shrink-0`}>
          {status.cta}
        </Link>
      </div>
    );
  }

  return (
    <section className="rounded-[12px] border border-[var(--line)] bg-white p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-bold text-[var(--ink)]">ネットで売るまで、あと{status.totalCount - status.doneCount}つ</h2>
        <span className="text-[12px] text-[var(--muted)]">
          {status.doneCount} / {status.totalCount}
        </span>
      </div>

      {/* ⚠️ 進捗バー。色だけに頼らず、数字も上に出してある。 */}
      <div
        className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--line-soft)]"
        role="progressbar"
        aria-valuenow={status.doneCount}
        aria-valuemin={0}
        aria-valuemax={status.totalCount}
        aria-label="ネットで売るまでの進み具合"
      >
        <div className="h-full rounded-full bg-[var(--green)]" style={{ width: `${pct}%` }} />
      </div>

      <p className="mt-4 text-[14px] font-bold text-[var(--ink)]">つぎは「{status.title}」</p>
      <p className="mt-1 text-[13px] leading-6 text-[var(--ink-2)]">{status.note}</p>

      <Link href={status.href} className={`${btn("primary")} mt-4 inline-flex`}>
        {status.cta}
      </Link>

      <p className="mt-3 text-[12px] leading-5 text-[var(--muted)]">
        出店は無料です。月額はかかりません。売れたときだけ手数料をいただきます。
      </p>
    </section>
  );
}
