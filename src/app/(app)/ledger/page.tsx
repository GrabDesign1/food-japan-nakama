import { redirect } from "next/navigation";
import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { getOrCreateMemberForUser } from "@/lib/member";
import { prisma } from "@/lib/db";
import { OfferingCard } from "@/components/OfferingCard";
import { EmptyState } from "@/components/EmptyState";
import { duplicateOffering } from "./actions";
import { views24hMap } from "@/lib/offering-views";
import { btn, eyebrowCls, h1Cls, h2Cls } from "@/lib/ui";
import { getSellStatus } from "@/lib/sell-status";
import { SellNextStep } from "@/components/SellNextStep";

export default async function LedgerPage() {
  const su = await getSessionUser();
  if (!su) redirect("/login");
  const member = await getOrCreateMemberForUser(su);

  const offerings = await prisma.offering.findMany({
    where: { memberId: member.id },
    orderBy: { updatedAt: "desc" },
  });

  const viewMap = await views24hMap(offerings.map((o) => o.id));
  // 案件ごとに届いた提案・問い合わせの件数（相手から1通以上あるスレッド）
  const receivedGroups = offerings.length
    ? await prisma.thread.groupBy({
        by: ["offeringId"],
        where: {
          offeringId: { in: offerings.map((o) => o.id) },
          OR: [{ fromMemberId: member.id }, { toMemberId: member.id }],
          messages: { some: { senderMemberId: { not: member.id } } },
        },
        _count: { _all: true },
      })
    : [];
  const receivedMap = new Map(
    receivedGroups.filter((g) => g.offeringId).map((g) => [g.offeringId as string, g._count._all])
  );
  // ⚠️⚠️ **登録して終わりにさせない。** 台帳に「売りたい」を入れても、
  //    ネットで売れる状態になるまでに何が要るかが画面に出ていなかった。
  //    承認会員216名に対して登録3件（2026-11-29 実測）＝ここが詰まっている。
  const sell = await getSellStatus(member.id);

  const withViews = offerings.map((o) => ({ ...o, views24h: viewMap.get(o.id) ?? 0 }));
  const gives = withViews.filter((o) => o.direction === "GIVE");
  const wants = withViews.filter((o) => o.direction === "WANT");

  return (
    <div className="flex flex-col gap-6">
      {/* 見出しとボタンを横並びに固定していたため、ボタンに幅を取られて見出しが
          「探してい／る）」で改行していた。入りきらないときはボタンを下の行へ折り返す。 */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-[280px] flex-1">
          <p className={eyebrowCls}>LISTINGS</p>
          <h1 className={h1Cls}>案件を登録する（売りたい・探している）</h1>
          <p className="mt-1 text-[13px] text-[var(--ink-2)]">
            商品・原料・食品副産物・資材・サービス・協業テーマなど「売りたい（提供したい）」「探している（調達したい）」を登録しましょう。
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/ledger/new?direction=GIVE" className={`${btn("primary")} whitespace-nowrap`}>
            ＋ 売りたい（提供したい）を登録
          </Link>
          <Link href="/ledger/new?direction=WANT" className={`${btn("amber")} whitespace-nowrap`}>
            ＋ 探している（調達したい）を登録する
          </Link>
        </div>
      </div>

      {/* ⚠️ 「売りたい」の見出しの直前に置く。登録した人の目が次に向く場所。 */}
      {gives.length > 0 && sell.step !== "done" ? <SellNextStep status={sell} variant="compact" /> : null}

      <Section title="売りたい（提供したい）" direction="GIVE" items={gives} receivedMap={receivedMap} />
      <Section title="探している（調達したい）" direction="WANT" items={wants} receivedMap={receivedMap} />
    </div>
  );
}

function Section({
  title,
  direction,
  items,
  receivedMap,
}: {
  title: string;
  direction: "GIVE" | "WANT";
  /** 案件ID → 届いた提案・問い合わせの件数 */
  receivedMap: Map<string, number>;
  items: {
    id: string;
    direction: string;
    category: string;
    title: string;
    area: string | null;
    imageUrls: string[];
    amountValue: number | null;
    amountUnit: string | null;
    amountPeriod: string | null;
    amountText: string | null;
    isPublic: boolean;
    tags: string[];
    views24h?: number;
  }[];
}) {
  return (
    <div>
      <h2 className={`${h2Cls} mb-3`}>
        {title}
      </h2>
      {items.length === 0 ? (
        <EmptyState
          compact
          title={direction === "GIVE" ? "「売りたい（提供したい）」はまだ登録がありません" : "探している（調達したい）商品・原料はまだ登録がありません"}
          description={
            direction === "GIVE"
              ? "商品・食材・規格外品など、動かせるものを1件ずつ登録すると、買いたい相手から見つけてもらえます。"
              : "商品名が決まっていなくても、用途や希望条件から募集できます。登録すると、対応できる生産者や食品事業者から提案を受けられます。"
          }
        >
          <Link
            href={`/ledger/new?direction=${direction}`}
            className={btn(direction === "GIVE" ? "primary" : "amber", "sm")}
          >
            {direction === "GIVE" ? "＋ 売りたい（提供したい）を登録" : "＋ 探している（調達したい）を登録する"}
          </Link>
        </EmptyState>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((o) => (
            <div key={o.id} className="relative">
              {!o.isPublic ? (
                <span className="absolute left-2 top-2 z-10 rounded bg-[var(--ink)]/80 px-2 py-0.5 text-[10px] text-white">
                  下書き
                </span>
              ) : null}
              <OfferingCard o={o} />
              <div className="mt-1 flex flex-wrap gap-1.5">
                <Link href={`/ledger/${o.id}/edit`} className={btn("secondary", "sm")}>
                  編集
                </Link>
                {/* 毎日の出荷分を出せるように、前回の内容を引き継いだ下書きを作る */}
                <form action={duplicateOffering.bind(null, o.id)}>
                  <button className={btn("secondary", "sm")}>この内容で新しく登録</button>
                </form>
                {/* 届いた件数があるときは目立たせる（案件一覧から対応状況が分かるように） */}
                <Link
                  href={`/ledger/${o.id}/proposals`}
                  className={btn((receivedMap.get(o.id) ?? 0) > 0 ? "action" : "secondary", "sm")}
                >
                  届いた{o.direction === "GIVE" ? "問い合わせ" : "提案"}
                  {(receivedMap.get(o.id) ?? 0) > 0 ? `（${receivedMap.get(o.id)}）` : ""}
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
