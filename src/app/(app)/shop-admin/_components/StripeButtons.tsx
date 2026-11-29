"use client";

// Stripeへ送る／状態を取り込むボタン。2026-11-29。
// ⚠️ 本人確認のリンクは有効期限が短い。押すたびに作り直す（URLを保存しない）。

import { useState, useTransition } from "react";
import {
  startStripeOnboarding,
  refreshStripeStatus,
  openStripeDashboard,
  type ActionState,
} from "../actions";
import { btn } from "@/lib/ui";

type Kind = "onboard" | "refresh" | "dashboard";

const LABEL: Record<Kind, { idle: string; busy: string }> = {
  onboard: { idle: "Stripeで本人確認をする", busy: "Stripeへ移動しています…" },
  refresh: { idle: "状態を最新にする", busy: "確認しています…" },
  dashboard: { idle: "入金の履歴を見る（Stripe）", busy: "開いています…" },
};

export function StripeButton({ kind, variant = "primary" }: { kind: Kind; variant?: "primary" | "ghost" }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<ActionState | null>(null);

  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={pending}
        className={btn(variant, "sm")}
        onClick={() =>
          start(async () => {
            const fn =
              kind === "onboard" ? startStripeOnboarding
              : kind === "refresh" ? refreshStripeStatus
              : openStripeDashboard;
            const r = await fn();
            if (r.redirectTo) {
              window.location.href = r.redirectTo;
              return;
            }
            setMsg(r);
          })
        }
      >
        {pending ? LABEL[kind].busy : LABEL[kind].idle}
      </button>
      {msg?.error ? <p className="text-[12px] leading-5 text-[#b3261e]">{msg.error}</p> : null}
      {msg?.ok ? <p className="text-[12px] leading-5 text-[var(--green-d)]">{msg.ok}</p> : null}
    </div>
  );
}
