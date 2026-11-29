"use server";

// 配信停止（ログイン不要）。2026-11-29。
//
// ⚠️⚠️ **ログインを求めない。** 「ログインして設定から」では止められず、
//    代わりに迷惑メール報告を押される。報告が増えるとドメイン評価が落ち、
//    ログイン認証メールまで届かなくなる。止めたい人がすぐ止められることが到達率を守る。
// ⚠️ 誰でも押せるURLだが、**署名つきトークンなので他人のアドレスは止められない**
//    （mail-unsub-core.ts・テスト8件）。

import { revalidatePath } from "next/cache";
import { emailFromUnsubToken, suppress } from "@/lib/mail-unsub";
import { prisma } from "@/lib/db";

export type UnsubState = { ok?: boolean; error?: string };

export async function doUnsubscribe(_prev: UnsubState, fd: FormData): Promise<UnsubState> {
  const token = String(fd.get("token") ?? "");
  const email = emailFromUnsubToken(token);
  if (!email) {
    return { error: "このリンクは使えません。お手数ですが info@grab-design.com までご連絡ください。" };
  }

  await suppress(email, "unsubscribed");

  // ⚠️ 会員の同意フラグも同時に下ろす。片方だけだと、別の経路から広告メールが出てしまう。
  await prisma.user
    .updateMany({ where: { email }, data: { marketingOptInAt: null } })
    .catch(() => {});

  revalidatePath("/admin/mail");
  return { ok: true };
}
