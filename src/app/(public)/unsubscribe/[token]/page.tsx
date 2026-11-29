// 配信停止（ログイン不要）。2026-11-29。
//
// ⚠️⚠️ **middleware の PUBLIC_PATHS に `/unsubscribe` を入れること。**
//    ここがログイン必須だと、止めたい人が止められず迷惑メール報告に流れる。
// ⚠️ 検索に出さない（noindex）。個人宛のリンクなので。
import type { Metadata } from "next";
import { emailFromUnsubToken } from "@/lib/mail-unsub";
import { eyebrowCls, h1Cls } from "@/lib/ui";
import { UnsubForm } from "./UnsubForm";

export const metadata: Metadata = {
  title: "メール配信の停止",
  robots: { index: false, follow: false },
};

/** 画面にアドレスを丸ごと出さない（肩越しに見られる場所で開かれることがある）。 */
function mask(email: string): string {
  const [u, d] = email.split("@");
  if (!d) return "ご登録のアドレス";
  const head = u.slice(0, 2);
  return `${head}${"*".repeat(Math.max(1, u.length - 2))}@${d}`;
}

export default async function UnsubscribePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const email = emailFromUnsubToken(token);

  return (
    <div className="mx-auto max-w-[560px] px-5 py-16">
      <p className={eyebrowCls}>FOOD JAPAN NAKAMA</p>
      <h1 className={`${h1Cls} mt-1`}>メール配信の停止</h1>

      <div className="mt-6">
        {email ? (
          <UnsubForm token={token} masked={mask(email)} />
        ) : (
          <div className="rounded-[12px] border border-[var(--line)] bg-white p-6 text-center">
            <p className="text-[15px] text-[var(--ink)]">このリンクは使えません。</p>
            <p className="mt-2 text-[13px] leading-6 text-[var(--ink-2)]">
              リンクが途中で切れている可能性があります。
              お手数ですが{" "}
              <a href="mailto:info@grab-design.com" className="underline">info@grab-design.com</a>{" "}
              までご連絡ください。すぐに停止いたします。
            </p>
          </div>
        )}
      </div>

      <p className="mt-6 text-[12px] leading-6 text-[var(--muted)]">
        株式会社グラブデザイン／〒102-0073 東京都千代田区九段北1-2-1／03-6825-3901
      </p>
    </div>
  );
}
