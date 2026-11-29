// お店の管理（出店者のダッシュボード）。2026-11-29。
//
// 第一原則：**動いた時にだけ手数料を頂戴する**。出店無料・月額無料・初期費用なし。
// ⚠️ この画面に「請求」「お支払い」を出さないこと。売れるまで支払いはゼロ円。
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getOrCreateMemberForUser } from "@/lib/member";
import { getMyShop, getShopDashboard, canOpenShop } from "@/lib/shop";
import { getSellStatus, type SellStatus } from "@/lib/sell-status";
import { SellNextStep } from "@/components/SellNextStep";
import { prisma } from "@/lib/db";
import { formatRate } from "@/lib/ec-core";
import { resolveFeeRates } from "@/lib/ec";
import { getShopRisk } from "@/lib/shop";
import { btn, eyebrowCls, h1Cls, h2Cls } from "@/lib/ui";
import { StripeButton } from "./_components/StripeButtons";
import { SubmitReviewButton } from "./_components/SubmitReviewButton";

export const metadata = { title: "お店の管理" };

const yen = (n: number) => `${n.toLocaleString()}円`;

export default async function ShopAdminPage() {
  const su = await getSessionUser();
  if (!su) redirect("/login");
  const me = await getOrCreateMemberForUser(su);
  const shop = await getMyShop(me.id);

  // ⚠️ お店が無い人にも、台帳の登録状況に応じて「次の一歩」を出す。
  //    「お店をつくる」だけ見せても、そのあと何があるか分からず止まる。
  if (!shop) return <NotYet status={await getSellStatus(me.id)} />;

  const [dash, rates, ecItems, risk, discountCount] = await Promise.all([
    getShopDashboard(shop.id),
    resolveFeeRates(shop.id),
    prisma.offering.count({ where: { memberId: me.id, ecEnabled: true } }),
    getShopRisk(shop.id),
    prisma.shopDiscount.count({ where: { shopId: shop.id, isActive: true } }),
  ]);
  const gate = canOpenShop(shop);

  return (
    <div className="mx-auto max-w-[900px] px-5 py-8">
      <p className={eyebrowCls}>NAKAMA ストア</p>
      <div className="mt-1 flex flex-wrap items-baseline justify-between gap-3">
        <h1 className={h1Cls}>{shop.name}</h1>
        {shop.isOpen ? (
          <Link href={`/shop/${shop.slug}`} className="text-[13px] underline hover:text-[var(--ink-2)]">
            お店を見る → /shop/{shop.slug}
          </Link>
        ) : (
          <span className="rounded-full bg-[var(--line-soft)] px-3 py-1 text-[12px] text-[var(--muted)]">
            準備中（まだ公開されていません）
          </span>
        )}
      </div>

      {/* ── 公開までの3段階 ── */}
      {!shop.isOpen ? (
        <section className="mt-6 rounded-[12px] border border-[var(--line)] bg-white p-5">
          <h2 className={h2Cls}>お店を開くまで</h2>
          <p className="mt-1 text-[12px] leading-5 text-[var(--muted)]">
            出店にお金はかかりません。上の3つがそろうとお店が公開され、商品を出すと並びます。
          </p>
          <ol className="mt-4 space-y-4">
            <Step
              n={1}
              done={!!shop.legalName && !!shop.legalManager && !!shop.legalAddress && !!shop.legalPhone}
              title="お店の情報と、特定商取引法の表記"
              note="法律で、氏名・住所・電話番号の表示が義務づけられています。"
            >
              <Link href="/shop-admin/setup" className={btn("ghost", "sm")}>
                入力する
              </Link>
            </Step>
            <Step
              n={2}
              done={shop.reviewStatus === "approved"}
              title="事務局の審査"
              note={
                shop.reviewStatus === "pending" ? "いま審査中です。しばらくお待ちください。"
                : shop.reviewStatus === "rejected" ? `差し戻されました：${shop.reviewNote ?? "事務局にご確認ください。"}`
                : "特商法の表記と、お酒を扱う場合は免許を確認します。"
              }
            >
              {shop.reviewStatus === "draft" || shop.reviewStatus === "rejected" ? <SubmitReviewButton /> : null}
            </Step>
            <Step
              n={3}
              done={shop.stripeChargesEnabled}
              title="Stripeの本人確認"
              note="売上の受け取り口座を登録します。お金はStripeから直接あなたの口座に入ります。"
            >
              <div className="flex flex-wrap gap-2">
                <StripeButton kind="onboard" variant={shop.stripeAccountId ? "ghost" : "primary"} />
                {shop.stripeAccountId ? <StripeButton kind="refresh" variant="ghost" /> : null}
              </div>
            </Step>
            {/* ⚠️⚠️ **ここを抜かしていた。** 3つ揃っても商品が0件なら、
                お客様には空の棚が見える。「開く」と「並べる」は別の作業。 */}
            <Step
              n={4}
              done={ecItems > 0}
              title="商品を出す"
              note={
                ecItems > 0
                  ? `${ecItems}点を出しています。`
                  : "台帳の「売りたい」に値段と在庫を入れると、お店に並びます。入れ直しは要りません。"
              }
            >
              <Link href="/ledger?mine=1" className={btn(ecItems > 0 ? "ghost" : "primary", "sm")}>
                {ecItems > 0 ? "商品を見る" : "売りたいから商品にする"}
              </Link>
            </Step>
          </ol>
          {!gate.ok ? (
            <p className="mt-4 text-[12px] leading-5 text-[var(--muted)]">
              残り：{gate.missing.join("・")}
            </p>
          ) : null}
        </section>
      ) : null}

      {/* ── 数字 ── */}
      <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="未発送" value={`${dash.unshipped}件`} accent={dash.unshipped > 0} />
        <Stat label="注文" value={`${dash.orderCount}件`} />
        <Stat label="売上（商品代金）" value={yen(dash.gmv)} />
        <Stat label="受け取り額" value={yen(dash.payout)} />
      </section>

      <p className="mt-3 text-[12px] leading-5 text-[var(--muted)]">
        手数料は <strong className="text-[var(--ink)]">売れたときだけ</strong>。
        いまのプランは「{rates.planCode === "wholesale" ? "B2B卸" : "標準（産直・小口）"}」＝
        お客様 {formatRate(rates.buyerFeeRate)} ／ あなた {formatRate(rates.sellerFeeRate)}。
        これまでの手数料は {yen(dash.fee)} です。
      </p>

      {/* ── 入金と上限（2026-11-29）──
          ⚠️ 出店者に黙って制限をかけない。理由と、外れる条件まで出す。 */}
      {!risk.trusted ? (
        <section className="mt-6 rounded-[12px] border border-[var(--line)] bg-[#fafbfb] p-5">
          <h2 className="text-[14px] font-bold text-[var(--ink)]">はじめのうちの決まりごと</h2>
          <ul className="mt-2 space-y-1 text-[13px] leading-6 text-[var(--ink-2)]">
            <li>・売上のお振り込みは、ご注文から<strong>{risk.payoutDelayDays}日後</strong>です</li>
            <li>
              ・1回のご注文は
              <strong>{risk.maxOrderAmount === null ? "上限なし" : `${risk.maxOrderAmount.toLocaleString()}円まで`}</strong>
              です
            </li>
          </ul>
          <p className="mt-2 text-[12px] leading-5 text-[var(--muted)]">
            {risk.reason}
            <br />
            お客様に商品が届いてからお支払いする仕組みです。実績がたまると自動で外れます。
            お急ぎの事情があれば、事務局までご連絡ください。
          </p>
        </section>
      ) : (
        <p className="mt-6 text-[12px] leading-5 text-[var(--muted)]">
          お振り込みはご注文から{risk.payoutDelayDays}日後です。1回のご注文の上限はありません。
        </p>
      )}

      {/* ── 導線 ── */}
      <section className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Tile href="/shop-admin/orders" title="注文" body={dash.unshipped > 0 ? `未発送が${dash.unshipped}件あります` : "受注と発送の登録"} />
        <Tile href="/ledger?mine=1" title={`商品（${ecItems}件）`} body="台帳の出品に「ネットで売る」を立てる" />
        <Tile href="/shop-admin/shipping" title="送料" body={shop.shippingRates.length === 0 ? "まだ設定されていません" : `${shop.shippingRates.length}件の設定`} />
        <Tile
          href="/shop-admin/discounts"
          title="クーポン・まとめて割"
          body={discountCount === 0 ? "まとめ買いで安くする・クーポンを配る" : `${discountCount}件の値引き`}
        />
        <Tile href="/shop-admin/setup" title="お店の情報" body="名前・紹介・特商法の表記" />
      </section>

      {shop.stripeAccountId ? (
        <div className="mt-6">
          <StripeButton kind="dashboard" variant="ghost" />
        </div>
      ) : null}
    </div>
  );
}

function NotYet({ status }: { status: SellStatus }) {
  return (
    <div className="mx-auto max-w-[680px] px-5 py-12 text-center">
      <p className={eyebrowCls}>NAKAMA ストア</p>
      <h1 className={`${h1Cls} mt-2`}>ネットショップを、無料で持てます。</h1>
      <p className="mx-auto mt-4 max-w-[520px] text-[14px] leading-7 text-[var(--ink-2)]">
        月額も初期費用もありません。
        <strong className="text-[var(--ink)]">売れたときだけ</strong>手数料をいただきます。
        売れなければ、お支払いはゼロ円です。
      </p>
      <p className="mx-auto mt-3 max-w-[520px] text-[13px] leading-6 text-[var(--muted)]">
        台帳に載せている「売りたい」が、そのまま商品になります。入れ直しは要りません。
      </p>
      <div className="mx-auto mt-6 max-w-[520px] text-left">
        <SellNextStep status={status} />
      </div>
    </div>
  );
}

function Step({
  n, done, title, note, children,
}: { n: number; done: boolean; title: string; note: string; children?: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span
        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-bold ${
          done ? "bg-[var(--green-d)] text-white" : "bg-[var(--line-soft)] text-[var(--muted)]"
        }`}
      >
        {done ? "✓" : n}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-bold text-[var(--ink)]">{title}</p>
        <p className="mt-0.5 text-[12px] leading-5 text-[var(--muted)]">{note}</p>
        {!done && children ? <div className="mt-2">{children}</div> : null}
      </div>
    </li>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className={`rounded-[12px] border p-4 ${accent ? "border-[#f0a000] bg-[#fff9ec]" : "border-[var(--line)] bg-white"}`}>
      <p className="text-[12px] text-[var(--muted)]">{label}</p>
      <p className="mt-1 text-[18px] font-bold text-[var(--ink)]">{value}</p>
    </div>
  );
}

function Tile({ href, title, body }: { href: string; title: string; body: string }) {
  return (
    <Link href={href} className="rounded-[12px] border border-[var(--line)] bg-white p-5 hover:border-[var(--ink-2)]">
      <p className="text-[15px] font-bold text-[var(--ink)]">{title}</p>
      <p className="mt-1 text-[12px] leading-5 text-[var(--muted)]">{body}</p>
    </Link>
  );
}
