"use client";

// 取り込みボタン（2026-12-01）。⚠️ 押した結果をその場に出す。黙って終わらせない。
import { useActionState } from "react";
import { importSessions, importSpeakers, type ProgramState } from "./actions";
import { btn } from "@/lib/ui";

function Result({ state }: { state: ProgramState }) {
  if (state.error) {
    return <p className="mt-2 text-[12px] leading-6 text-[var(--red)]">{state.error}</p>;
  }
  if (state.message) {
    return <p className="mt-2 text-[12px] leading-6 text-[var(--green-d)]">{state.message}</p>;
  }
  return null;
}

export function ImportButtons({ eventSlug }: { eventSlug: string }) {
  const [sessionState, sessionAction, sessionPending] = useActionState<ProgramState, FormData>(
    importSessions,
    {}
  );
  const [speakerState, speakerAction, speakerPending] = useActionState<ProgramState, FormData>(
    importSpeakers,
    {}
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <form action={sessionAction}>
          <input type="hidden" name="eventSlug" value={eventSlug} />
          <button type="submit" disabled={sessionPending} className={btn("secondary", "sm")}>
            {sessionPending ? "読んでいます…" : "セッションを取り込む"}
          </button>
        </form>
        <form action={speakerAction}>
          <input type="hidden" name="eventSlug" value={eventSlug} />
          <button type="submit" disabled={speakerPending} className={btn("secondary", "sm")}>
            {speakerPending ? "読んでいます…" : "登壇者を取り込む・会員と結ぶ"}
          </button>
        </form>
      </div>
      <Result state={sessionState} />
      <Result state={speakerState} />
    </div>
  );
}
