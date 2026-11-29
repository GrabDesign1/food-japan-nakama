"use client";

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded-full border border-[var(--line)] px-4 py-1.5 text-[13px] text-[var(--ink-2)] hover:border-[var(--ink-2)]"
    >
      印刷する
    </button>
  );
}
