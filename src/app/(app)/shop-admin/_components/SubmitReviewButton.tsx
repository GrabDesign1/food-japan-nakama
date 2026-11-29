"use client";

import { useState, useTransition } from "react";
import { submitShopForReview, type ActionState } from "../actions";
import { btn } from "@/lib/ui";

export function SubmitReviewButton() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<ActionState | null>(null);
  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={pending}
        className={btn("primary", "sm")}
        onClick={() => start(async () => setMsg(await submitShopForReview()))}
      >
        {pending ? "送っています…" : "事務局に審査を出す"}
      </button>
      {msg?.error ? <p className="text-[12px] leading-5 text-[#b3261e]">{msg.error}</p> : null}
      {msg?.ok ? <p className="text-[12px] leading-5 text-[var(--green-d)]">{msg.ok}</p> : null}
    </div>
  );
}
