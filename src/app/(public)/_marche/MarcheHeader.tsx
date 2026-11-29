import Link from "next/link";
import { MARCHE_CATEGORIES } from "@/lib/marche-taxonomy";
import { MarcheLogo } from "./MarcheLogo";

/**
 * 仲間マルシェのヘッダー。2026-11-29。
 *
 * ⚠️⚠️ **買い物の画面なので、検索とカートを最上段から外さない。**
 *    Yahoo!ショッピングも楽天も、スクロールしても検索窓が消えない。
 *    食材は「あれ買おう」と思い出した瞬間に探せないと、そのまま離脱する。
 * ⚠️ 「事業者の方へ」を必ず置く。NAKAMAの本体は共創CRM（B2B）で、
 *    マルシェはその売り先。事業者がトップに来たとき迷子にしてはいけない。
 */
export function MarcheHeader({ loggedIn }: { loggedIn: boolean }) {
  return (
    <header className="sticky top-0 z-30 border-b border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface)]">
      <div className="mx-auto flex max-w-[1180px] flex-wrap items-center gap-3 px-4 py-2.5">
        {/* ⚠️ ヘッダーはロゴの上段だけ。全体を入れるとキャッチコピーが潰れて読めない。
            ⚠️ 375px ではロゴ＋ボタンが1行に収まらず2段に折れた（実測）。
               スマホだけ小さくして1行に戻す。ロゴは inline style で寸法を決めるため、
               レスポンシブは2つ置いて出し分ける。 */}
        <Link href="/" className="flex shrink-0 items-center" aria-label="仲間マルシェ トップへ">
          <span className="sm:hidden">
            <MarcheLogo variant="wordmark" height={24} priority />
          </span>
          <span className="hidden sm:block">
            <MarcheLogo variant="wordmark" height={32} priority />
          </span>
        </Link>

        {/* 検索。⚠️ GETで /market に飛ばす。JSが無くても動くこと。 */}
        <form action="/market" className="order-3 flex min-w-0 flex-1 basis-full items-center gap-2 sm:order-none sm:basis-auto">
          <label htmlFor="marche-q" className="sr-only">
            商品を探す
          </label>
          <div className="flex min-w-0 flex-1 items-center rounded-full border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-lowest)] px-4 focus-within:border-[var(--md-sys-color-primary)]">
            <input
              id="marche-q"
              name="q"
              placeholder="飛騨牛、新米、味噌…"
              className="min-w-0 flex-1 bg-transparent py-2 text-[14px] text-[var(--md-sys-color-on-surface)] outline-none placeholder:text-[var(--md-sys-color-on-surface-variant)]"
            />
            <button
              type="submit"
              className="-mr-2 shrink-0 rounded-full px-3 py-1.5 text-[13px] font-bold text-[var(--md-sys-color-primary)] hover:bg-[var(--md-sys-color-primary-container)]"
            >
              探す
            </button>
          </div>
        </form>

        <nav className="ml-auto flex shrink-0 items-center gap-1 text-[13px]">
          <Link
            href="/business"
            className="hidden rounded-full px-3 py-2 text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container)] sm:inline-flex"
          >
            事業者の方へ
          </Link>
          <Link
            href="/cart"
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container)]"
          >
            <span aria-hidden>🛒</span>
            <span className="hidden sm:inline">カート</span>
          </Link>
          <Link
            href={loggedIn ? "/dashboard" : "/login"}
            className="inline-flex items-center rounded-full bg-[var(--md-sys-color-primary)] px-4 py-2 font-bold text-[var(--md-sys-color-on-primary)] hover:opacity-90"
          >
            {loggedIn ? "マイページ" : "ログイン"}
          </Link>
        </nav>
      </div>

      {/* 売り場の横並び。⚠️ 横スクロールで全部に触れるようにする（折りたたまない）。 */}
      <nav aria-label="売り場" className="border-t border-[var(--md-sys-color-outline-variant)]">
        <ul className="mx-auto flex max-w-[1180px] gap-1 overflow-x-auto px-3 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {MARCHE_CATEGORIES.map((c) => (
            <li key={c.key} className="shrink-0">
              <Link
                href={`/market?cat=${c.key}`}
                className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[13px] text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container)] hover:text-[var(--md-sys-color-on-surface)]"
              >
                <span aria-hidden>{c.icon}</span>
                {c.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
