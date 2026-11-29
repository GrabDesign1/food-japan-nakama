"use client";

import { useActionState } from "react";
import Link from "next/link";
import { doUnsubscribe, type UnsubState } from "./actions";
import { btn } from "@/lib/ui";

export function UnsubForm({ token, masked }: { token: string; masked: string }) {
  const [state, action, pending] = useActionState<UnsubState, FormData>(doUnsubscribe, {});

  if (state.ok) {
    return (
      <div className="rounded-[12px] border border-[var(--line)] bg-white p-6 text-center">
        <p className="text-[16px] font-bold text-[var(--ink)]">配信を停止しました。</p>
        <p className="mt-2 text-[13px] leading-6 text-[var(--ink-2)]">
          {masked} 宛の案内メールは、今後お送りしません。
        </p>
        <p className="mt-3 text-[12px] leading-5 text-[var(--muted)]">
          ご注文やお問い合わせの返信など、お取引に必要なご連絡はお送りすることがあります。
          すべて止めたい場合は info@grab-design.com までご連絡ください。
        </p>
        <Link href="/" className={`${btn("ghost", "sm")} mt-5 inline-flex`}>
          仲間マルシェを見る
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="rounded-[12px] border border-[var(--line)] bg-white p-6 text-center">
      <input type="hidden" name="token" value={token} />
      <p className="text-[15px] text-[var(--ink)]">
        {masked} 宛の案内メールを停止しますか？
      </p>
      <p className="mt-2 text-[12px] leading-5 text-[var(--muted)]">
        ログインは要りません。押すだけで止まります。
      </p>
      {state.error ? (
        <p className="mt-3 text-[13px] leading-6 text-[#b3261e]">{state.error}</p>
      ) : null}
      <button type="submit" disabled={pending} className={`${btn("primary")} mt-5`}>
        {pending ? "停止しています…" : "配信を停止する"}
      </button>
    </form>
  );
}
