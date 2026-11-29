"use client";

/** 卸バイヤー1名の承認スイッチ。2026-11-29。 */
import { useActionState } from "react";
import { setWholesaleApproval, type BuyerState } from "./actions";
import { aCard, aCardBody, aNote } from "../_components/adminUi";
import { btn } from "@/lib/ui";

export type BuyerMember = {
  id: string;
  name: string;
  category: string;
  prefecture: string;
  hasInvoiceNo: boolean;
  approved: boolean;
  orderCount: number;
};

export function BuyerRow({ member }: { member: BuyerMember }) {
  const [state, action, pending] = useActionState<BuyerState, FormData>(setWholesaleApproval, {});

  return (
    <li className={aCard}>
      <div className={`${aCardBody} flex flex-wrap items-center justify-between gap-3`}>
        <div className="min-w-0">
          <p className="text-[14px] font-bold text-[var(--ink)]">
            {member.name}
            {member.approved ? (
              <span className="ml-2 rounded-full bg-[var(--md-sys-color-tertiary-container,#fae0a6)] px-2 py-0.5 text-[11px] font-normal text-[var(--md-sys-color-on-tertiary-container,#261a00)]">
                卸バイヤー承認済み
              </span>
            ) : null}
          </p>
          <p className={`${aNote} mt-0.5`}>
            {[
              member.category || "業種未設定",
              member.prefecture,
              member.hasInvoiceNo ? "インボイス登録番号あり" : "インボイス登録番号なし",
              `注文 ${member.orderCount}件`,
            ]
              .filter(Boolean)
              .join("・")}
          </p>
          {state.ok ? <p className="mt-1 text-[12px] text-[var(--ink)]">{state.ok}</p> : null}
          {state.error ? <p className="mt-1 text-[12px] text-[var(--red)]">{state.error}</p> : null}
        </div>

        <form action={action}>
          <input type="hidden" name="memberId" value={member.id} />
          <input type="hidden" name="approve" value={member.approved ? "off" : "on"} />
          <button disabled={pending} className={btn(member.approved ? "ghost" : "primary", "sm")}>
            {pending ? "処理中…" : member.approved ? "承認を取り消す" : "卸バイヤーとして承認"}
          </button>
        </form>
      </div>
    </li>
  );
}
