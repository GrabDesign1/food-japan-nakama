import Link from "next/link";
import { InfoPage } from "../_components/InfoPage";
import { btn } from "@/lib/ui";
import { JsonLd, howToJsonLd } from "../_components/JsonLd";

export const metadata = { title: "利用の流れ｜FOOD JAPAN NAKAMA" };

const STEPS = [
  { n: 1, title: "無料で登録する", body: "メールアドレスで登録します。登録・掲載・応募は無料で、クレジットカードは必要ありません。" },
  { n: 2, title: "プロフィール・案件を掲載", body: "自社の事業内容や、売りたい（提供したい）／探している（調達したい）／共創パートナー募集案件を掲載します。" },
  { n: 3, title: "パートナーを探して問い合わせ", body: "掲載案件を検索し、気になる相手へメッセージで問い合わせます。問い合わせの送信は無料です。紹介料がかかるのは初回の接点だけで、①「探している（調達したい）」案件へ最初の提案を送るとき（通常案件1,100円・NAKAMA確認済み案件3,300円・税込）②自社の「売りたい（提供したい）」案件に届いた問い合わせを初めて開くとき（1,100円・税込。2026年8月26日から）です。そのあとの継続メッセージは何往復でも無料です。" },
  { n: 4, title: "商談・共創へ", body: "やり取りを重ね、具体的な取引や共創プロジェクトにつなげます。事務局による相手探し・商談調整・実証支援が必要な場合は、個別にご相談ください。" },
];

export default function FlowPage() {
  return (
    <InfoPage eyebrow="HOW IT WORKS" title="利用の流れ">
      {/* ⚠️ 2026-12-03：手順はページの STEPS から作る。別に書くと必ず食い違う */}
      <JsonLd
        data={howToJsonLd({
          path: "/flow",
          name: "FOOD JAPAN NAKAMA の利用の流れ",
          description:
            "登録から掲載、問い合わせ、商談・共創までの4ステップ。登録・掲載・応募は無料で、紹介料がかかるのは初回の接点だけ。",
          steps: STEPS.map((s) => ({ name: s.title, text: s.body })),
        })}
      />
      <div className="flex flex-col gap-3">
        {STEPS.map((s) => (
          <div key={s.n} className="flex gap-4 rounded-[10px] border border-[var(--line)] bg-white p-5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--green)] text-[15px] font-bold text-white">{s.n}</span>
            <div>
              <h2 className="text-[15px] font-semibold text-[var(--ink)]">{s.title}</h2>
              <p className="mt-1 text-[13px] leading-6 text-[var(--ink-2)]">{s.body}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        <Link href="/signup" className={btn("primary")}>無料で登録する</Link>
        <Link href="/consultation?type=theme" className={btn("secondary")}>共創テーマを相談する</Link>
      </div>
    </InfoPage>
  );
}
