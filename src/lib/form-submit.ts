"use client";

/**
 * 【フォームを送っても中身を消さない送信】2026-11-30。
 *
 * ⚠️⚠️ **`<form action={formAction}>` は送信後にフォームを自動リセットする**（React 19）。
 *    input / textarea は保存後の値が `defaultValue` に入り直すので見た目は変わらない。
 *    ところが **`<select>` だけは「未選択」に戻る**。
 *    reset が戻す先は option の `selected` **属性**だが、React は選択状態を
 *    プロパティでしか書かないため、属性は**ページを開いた時のまま**だから。
 *
 * ⚠️⚠️ **見た目だけの不具合ではない。データが消える。**
 *    戻ったことに気づかず次に保存すると、空のまま送られて**保存済みの値が上書きで消える**。
 *    2026-11-30、会員から「何度選択しても未選択になる」と報告があり、
 *    実測で**都道府県が4名分消えていた**（住所から復元済み）。
 *
 * ⚠️ React が自動リセットするのは `action` / `formAction` プロパティ経由で送った時だけ。
 *    `onSubmit` から呼べば起きない。`formAction` は transition の中で呼ぶこと。
 *
 * ⚠️ **新規作成のフォームには使わない。** 送ったら空に戻ってほしい場所
 *    （コメント投稿・メモ追加など）では、自動リセットのほうが正しい。
 *    使うのは**すでにある内容を編集して保存し直すフォーム**だけ。
 *
 * 使い方:
 *   const [state, formAction, pending] = useActionState(save, {});
 *   <form onSubmit={submitWithoutReset(formAction)}>…</form>
 */
import { startTransition } from "react";
import type { FormEvent } from "react";

export function submitWithoutReset(formAction: (formData: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    // ⚠️ 押されたボタンの name/value も送る（送信ボタンが複数あるフォームがあるため）
    const submitter = (e.nativeEvent as SubmitEvent).submitter;
    const fd =
      submitter instanceof HTMLButtonElement || submitter instanceof HTMLInputElement
        ? new FormData(form, submitter)
        : new FormData(form);
    startTransition(() => formAction(fd));
  };
}
