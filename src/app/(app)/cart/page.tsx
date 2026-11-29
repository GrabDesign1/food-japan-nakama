// カート。2026-11-29。
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getOrCreateMemberForUser } from "@/lib/member";
import { listMyCarts } from "@/lib/cart";
import { btn, eyebrowCls, h1Cls } from "@/lib/ui";
import { CartList } from "./_CartList";

export const metadata = { title: "カート" };

export default async function CartPage() {
  const su = await getSessionUser();
  if (!su) redirect("/login");
  const me = await getOrCreateMemberForUser(su);
  const carts = await listMyCarts(me.id);

  return (
    <div className="mx-auto max-w-[900px] px-5 py-8">
      <p className={eyebrowCls}>NAKAMA ストア</p>
      <h1 className={`${h1Cls} mt-1`}>カート</h1>

      {carts.length === 0 ? (
        <div className="mt-8 rounded-[12px] border border-[var(--line)] bg-white p-10 text-center">
          <p className="text-[14px] text-[var(--ink-2)]">カートは空です。</p>
          <Link href="/market" className={`${btn("primary", "sm")} mt-4 inline-flex`}>商品を見る</Link>
        </div>
      ) : (
        <>
          <p className="mt-2 text-[12px] leading-5 text-[var(--muted)]">
            お店ごとにお会計が分かれます。送料と発送がお店ごとに違うためです。
          </p>
          <div className="mt-6">
            <CartList carts={carts} />
          </div>
        </>
      )}
    </div>
  );
}
