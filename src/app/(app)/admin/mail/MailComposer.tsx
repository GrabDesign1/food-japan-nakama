"use client";

/**
 * セグメント配信の作成画面。2026-11-29。
 *
 * ⚠️⚠️ **「テスト送信 → 件数を確かめる → 送る」の順を崩さない。**
 *    216名に送り間違えると取り消せない。本送信は件数を手で打たないと押せない。
 * ⚠️ 「広告」と「利用案内」の違いを画面で説明する。書き手が判断を誤ると法令違反になる。
 */
import { useActionState, useState } from "react";
import { sendTestMail, sendSegmentMail, type MailState } from "./actions";
import { SEGMENTS, type SegmentKey } from "@/lib/mail-segment-core";
import { btn, input } from "@/lib/ui";
import { aCard, aCardBody, aNote } from "../_components/adminUi";

export function MailComposer({ counts }: { counts: Record<string, number> }) {
  const [segment, setSegment] = useState<SegmentKey>("listing_no_shop");
  const [kind, setKind] = useState<"notice" | "ad">("notice");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");

  const [testState, testAction, testPending] = useActionState<MailState, FormData>(sendTestMail, {});
  const [sendState, sendAction, sendPending] = useActionState<MailState, FormData>(sendSegmentMail, {});

  const n = counts[segment] ?? 0;

  const hidden = (
    <>
      <input type="hidden" name="segment" value={segment} />
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="subject" value={subject} />
      <input type="hidden" name="body" value={body} />
    </>
  );

  return (
    <div className="space-y-4">
      {/* ── 宛先 ── */}
      <section className={aCard}>
        <div className={aCardBody}>
          <h2 className="text-[14px] font-bold text-[var(--ink)]">だれに送るか</h2>
          <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {SEGMENTS.map((sg) => {
              const c = counts[sg.key] ?? 0;
              const on = segment === sg.key;
              return (
                <li key={sg.key}>
                  <label
                    className={`flex cursor-pointer items-start gap-2 rounded-[8px] border p-3 ${
                      on ? "border-[var(--ink)] bg-[var(--bg-soft,#f7f7f7)]" : "border-[#E3E6E8]"
                    } ${c === 0 ? "opacity-60" : ""}`}
                  >
                    <input
                      type="radio"
                      name="_segment"
                      checked={on}
                      onChange={() => setSegment(sg.key)}
                      className="mt-0.5 accent-[var(--ink)]"
                    />
                    <span className="min-w-0">
                      <span className="block text-[13px] font-bold text-[var(--ink)]">
                        {sg.label}
                        <span className="ml-2 font-normal text-[var(--muted)]">{c}件</span>
                      </span>
                      <span className="block text-[11px] leading-5 text-[var(--muted)]">{sg.hint}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* ── 種別 ── */}
      <section className={aCard}>
        <div className={aCardBody}>
          <h2 className="text-[14px] font-bold text-[var(--ink)]">メールの種類</h2>
          <p className={`${aNote} mt-1`}>
            ⚠️ 勧誘（入会・購入・オプションのおすすめ）が<strong className="text-[var(--ink)]">1行でも入れば「広告」</strong>です。
            広告は、案内メールに同意した方にしか送れません（特定電子メール法）。
          </p>
          <div className="mt-3 space-y-2">
            {(
              [
                ["notice", "利用案内（勧誘なし）", "使い方・手続き・変更のお知らせ。未同意の方にも送れます。"],
                ["ad", "広告（勧誘あり）", "入会・購入のおすすめを含む。同意した方だけに届きます。"],
              ] as const
            ).map(([v, label, help]) => (
              <label key={v} className="flex items-start gap-2">
                <input
                  type="radio"
                  name="_kind"
                  checked={kind === v}
                  onChange={() => setKind(v)}
                  className="mt-1 accent-[var(--ink)]"
                />
                <span>
                  <span className="block text-[13px] font-bold text-[var(--ink)]">{label}</span>
                  <span className="block text-[11px] leading-5 text-[var(--muted)]">{help}</span>
                </span>
              </label>
            ))}
          </div>
        </div>
      </section>

      {/* ── 本文 ── */}
      <section className={aCard}>
        <div className={aCardBody}>
          <h2 className="text-[14px] font-bold text-[var(--ink)]">本文</h2>
          <label className="mt-3 block">
            <span className="text-[12px] text-[var(--muted)]">件名</span>
            <input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              maxLength={120}
              placeholder="仲間マルシェ、はじまりました（出店は無料です）"
              className={`${input("sm")} mt-1 w-full`}
            />
          </label>
          <label className="mt-3 block">
            <span className="text-[12px] text-[var(--muted)]">本文</span>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={14}
              placeholder={"FOOD JAPAN SUMMIT でお会いした皆さまへ\n\nサミットから生まれた食のEC「仲間マルシェ」を公開しました。\n…"}
              className={`${input("sm")} mt-1 w-full font-mono leading-7`}
            />
          </label>
          <p className={`${aNote} mt-2`}>
            署名（会社名・住所・電話）と<strong className="text-[var(--ink)]">配信停止リンク</strong>は、
            送信時に自動で付きます。本文に書かなくて大丈夫です。
          </p>
        </div>
      </section>

      {/* ── テスト送信 ── */}
      <section className={aCard}>
        <div className={aCardBody}>
          <h2 className="text-[14px] font-bold text-[var(--ink)]">① まずテスト送信</h2>
          <p className={`${aNote} mt-1`}>
            自分あてに1通送って、見た目と<strong className="text-[var(--ink)]">配信停止リンクが動くか</strong>を確かめます。
          </p>
          <form action={testAction} className="mt-3 flex flex-wrap items-center gap-2">
            {hidden}
            <input
              name="testTo"
              placeholder="空欄なら自分のアドレスへ"
              className={`${input("sm")} min-w-[240px] flex-1`}
            />
            <button disabled={testPending || !subject || !body} className={btn("ghost", "sm")}>
              {testPending ? "送信中…" : "テスト送信"}
            </button>
          </form>
          {testState.message ? (
            <p className="mt-2 text-[12px] text-[var(--green-d)]">{testState.message}</p>
          ) : null}
          {testState.error ? (
            <p className="mt-2 text-[12px] text-[var(--red)]">{testState.error}</p>
          ) : null}
        </div>
      </section>

      {/* ── 本送信 ── */}
      <section className={`${aCard} border-[var(--red)]`}>
        <div className={aCardBody}>
          <h2 className="text-[14px] font-bold text-[var(--ink)]">② 本当に送る</h2>
          <p className={`${aNote} mt-1`}>
            <strong className="text-[var(--ink)]">{n}件</strong>に送ります。送信は取り消せません。
            押し間違い防止のため、件数を半角数字で入れてください。
          </p>
          <form action={sendAction} className="mt-3 flex flex-wrap items-center gap-2">
            {hidden}
            <input
              name="confirm"
              inputMode="numeric"
              placeholder={`${n}`}
              className={`${input("sm")} w-[120px]`}
            />
            <button
              disabled={sendPending || n === 0 || !subject || !body}
              className={btn("danger", "sm")}
            >
              {sendPending ? "送信を開始しています…" : `${n}件に送信する`}
            </button>
          </form>
          {sendState.message ? (
            <p className="mt-2 text-[12px] text-[var(--green-d)]">{sendState.message}</p>
          ) : null}
          {sendState.error ? (
            <p className="mt-2 text-[12px] text-[var(--red)]">{sendState.error}</p>
          ) : null}
        </div>
      </section>
    </div>
  );
}
