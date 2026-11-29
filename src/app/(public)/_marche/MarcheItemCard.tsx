import Link from "next/link";
import Image from "next/image";

/**
 * マルシェの商品カード。2026-11-29。
 * ⚠️ 価格・店名・産地の3つを必ず出す。「誰が作ったか」が分からない食材は買われない。
 * ⚠️ 売り切れを隠さない。押してから分かるほうが腹が立つ。
 * ⚠️⚠️ **台帳の「売りたい」は BtoB 専用で、カートでは買えない。**
 *    取引は**お問い合わせから**始まる（2026-11-29 ユーザー指示）。
 *    消費者向けの商品と同じ顔で並べると、消費者が押して買えずに落胆し、
 *    出品者には的外れな問い合わせが届く。**見た目とボタンの言葉で分ける。**
 */
export type MarcheItem = {
  id: string;
  title: string;
  image: string | null;
  price: number | null;
  stock: number | null;
  shopName: string;
  shopSlug: string;
  prefecture: string | null;
  /** true＝まだ買えない「売りたい」掲載。商談で取引する。 */
  negotiable?: boolean;
  /** 数量の目安（例：500kg／年）。商談のものはこれが価格の代わりになる。 */
  amount?: string | null;
};

const yen = (n: number) => `${n.toLocaleString()}円`;

export function MarcheItemCard({ item }: { item: MarcheItem }) {
  const soldOut = item.stock !== null && item.stock <= 0;
  // ⚠️ BtoBのものは公開プレビュー（お問い合わせの導線がある画面）へ。
  //    /market/[id] は買えるものしか返さない（404になる）。
  const href = item.negotiable ? `/preview/offerings/${item.id}` : `/market/${item.id}`;
  return (
    <Link
      href={href}
      className="group block overflow-hidden rounded-[12px] border border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-lowest)] transition hover:shadow-[0_1px_3px_rgba(0,0,0,.14)]"
    >
      <div className="relative aspect-square w-full overflow-hidden bg-[var(--md-sys-color-surface-container)]">
        {item.image ? (
          <Image
            src={item.image}
            alt=""
            fill
            className="object-cover transition group-hover:scale-[1.03]"
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 220px"
          />
        ) : (
          <span className="flex h-full items-center justify-center text-[28px]" aria-hidden>
            🧺
          </span>
        )}
        {item.negotiable ? (
          <span className="absolute left-2 top-2 rounded-full bg-[var(--md-sys-color-secondary-container)] px-2 py-0.5 text-[11px] font-bold text-[var(--md-sys-color-on-secondary-container)]">
            事業者向け
          </span>
        ) : soldOut ? (
          <span className="absolute inset-x-0 bottom-0 bg-[var(--md-sys-color-inverse-surface)]/85 py-1 text-center text-[12px] font-bold text-[var(--md-sys-color-inverse-on-surface)]">
            売り切れ
          </span>
        ) : item.stock !== null && item.stock <= 5 ? (
          <span className="absolute left-2 top-2 rounded-full bg-[var(--md-sys-color-error-container)] px-2 py-0.5 text-[11px] font-bold text-[var(--md-sys-color-on-error-container)]">
            残り{item.stock}
          </span>
        ) : null}
      </div>

      <div className="p-3">
        <p className="line-clamp-2 min-h-[2.8em] text-[13px] leading-[1.4] text-[var(--md-sys-color-on-surface)]">
          {item.title}
        </p>
        {item.negotiable ? (
          <>
            {item.amount ? (
              <p className="mt-1.5 text-[13px] text-[var(--md-sys-color-on-surface)]">{item.amount}</p>
            ) : null}
            {/* ⚠️ ここを「カートに入れる」と並ぶ言葉にしない。買えないものだと一目で分かるように。 */}
            <p className="mt-1.5 inline-flex items-center gap-1 text-[13px] font-bold text-[var(--md-sys-color-primary)]">
              お問い合わせ
              <span aria-hidden>→</span>
            </p>
          </>
        ) : (
          <p className="mt-1.5 text-[17px] font-bold text-[var(--md-sys-color-on-surface)]">
            {item.price != null ? yen(item.price) : "価格は商談"}
          </p>
        )}
        <p className="mt-1 truncate text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
          {[item.prefecture, item.shopName].filter(Boolean).join("・")}
        </p>
      </div>
    </Link>
  );
}
