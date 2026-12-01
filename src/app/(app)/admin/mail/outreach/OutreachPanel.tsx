"use client";

// 案内メール配信の操作まわり（2026-12-02）。
//
// ⚠️⚠️ **「送信をはじめる」は押し間違えると取り消せない。** 件数を出したうえで、
//    もう一度たずねる。押しやすい色（primary）にしない。
import { useActionState, useState } from "react";
import { btn, input } from "@/lib/ui";
import { aNote } from "../../_components/adminUi";
import {
  sendOutreachTest,
  setOutreachStatus,
  setOutreachLimit,
  type OutreachState,
} from "./actions";

const init: OutreachState = {};

function Msg({ state }: { state: OutreachState }) {
  if (state.error) return <p className="mt-2 text-[12px] text-[var(--red)]">{state.error}</p>;
  if (state.message) return <p className="mt-2 text-[12px] text-[var(--green-d)]">{state.message}</p>;
  return null;
}

export function TestSendForm({ id, defaultTo }: { id: string; defaultTo: string }) {
  const [state, action, pending] = useActionState(sendOutreachTest, init);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="id" value={id} />
      <label className="flex flex-col gap-1">
        <span className="text-[11px] font-medium text-[var(--muted)]">テストの宛先</span>
        <input name="testTo" defaultValue={defaultTo} className={`${input("sm")} w-[260px]`} />
      </label>
      <button type="submit" disabled={pending} className={btn("secondary", "sm")}>
        {pending ? "送信中…" : "1通だけテスト送信"}
      </button>
      <Msg state={state} />
    </form>
  );
}

export function LimitForm({ id, current, options }: { id: string; current: number; options: number[] }) {
  const [state, action, pending] = useActionState(setOutreachLimit, init);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="id" value={id} />
      <label className="flex flex-col gap-1">
        <span className="text-[11px] font-medium text-[var(--muted)]">1日に送る上限</span>
        <select name="dailyLimit" defaultValue={String(current)} className={`${input("sm")} w-[140px]`}>
          {options.map((n) => (
            <option key={n} value={n}>
              {n} 通/日
            </option>
          ))}
        </select>
      </label>
      <button type="submit" disabled={pending} className={btn("secondary", "sm")}>
        変える
      </button>
      <Msg state={state} />
    </form>
  );
}

export function StatusForm({
  id,
  status,
  pendingCount,
  dailyLimit,
}: {
  id: string;
  status: string;
  pendingCount: number;
  dailyLimit: number;
}) {
  const [state, action, busy] = useActionState(setOutreachStatus, init);
  const [confirming, setConfirming] = useState(false);
  const sending = status === "sending";

  if (status === "done") {
    return <p className={aNote}>送り終わりました。</p>;
  }

  if (sending) {
    return (
      <form action={action} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="next" value="paused" />
        <button type="submit" disabled={busy} className={btn("danger", "sm")}>
          {busy ? "…" : "送信を止める"}
        </button>
        <span className={aNote}>残り {pendingCount.toLocaleString()} 件</span>
        <Msg state={state} />
      </form>
    );
  }

  if (!confirming) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setConfirming(true)} className={btn("secondary", "sm")}>
          送信をはじめる…
        </button>
        <span className={aNote}>まだ1通も送っていません（残り {pendingCount.toLocaleString()} 件）</span>
      </div>
    );
  }

  return (
    <form action={action} className="rounded-[6px] border border-[var(--amber-line)] bg-[var(--amber-bg)] p-3">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="next" value="sending" />
      <p className="text-[13px] font-bold text-[var(--amber-ink)]">
        {pendingCount.toLocaleString()} 件へ送りはじめます。送ったメールは取り消せません。
      </p>
      <p className="mt-1 text-[12px] leading-6 text-[var(--amber-ink)]">
        今日送るのは最大 <b>{dailyLimit}</b> 通です。続きは翌日から、1日ずつ送られます。
        テスト送信をまだしていない場合は、先にそちらを確かめてください。
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={btn("action", "sm")}>
          {busy ? "…" : "はい、送信をはじめる"}
        </button>
        <button type="button" onClick={() => setConfirming(false)} className={btn("ghost", "sm")}>
          やめる
        </button>
      </div>
      <Msg state={state} />
    </form>
  );
}
