import Link from "next/link";
import { InfoPage } from "../_components/InfoPage";
import { btn } from "@/lib/ui";
import { JsonLd, webPageJsonLd } from "../_components/JsonLd";

export const metadata = {
  title: "学び・セミナー｜FOOD JAPAN NAKAMA",
  description: "食のトップリーダーや現場の実践者から、商品開発、販路、地域共創、食品ロスなどを学べます。",
};

export default function LearnPage() {
  return (
    <InfoPage
      eyebrow="LEARN"
      title="学び・セミナー"
      lead="食のトップリーダーや現場の実践者から、商品開発、販路、地域共創、食品ロスなどを学べます。開催予定は順次公開します。"
    >
      {/* 2026-12-03：このURLが何のページかをAI検索に渡す（それまで構造化データが無かった） */}
      <JsonLd
        data={webPageJsonLd({
          path: "/learn",
          name: "学び・セミナー｜FOOD JAPAN NAKAMA",
          description:
            "食のトップリーダーや現場の実践者から、商品開発、販路、地域共創、食品ロスなどを学ぶセミナーとアーカイブ。",
          about: ["セミナー", "商品開発", "販路開拓", "地域共創", "食品ロス"],
        })}
      />
      <div className="rounded-[10px] border border-dashed border-[var(--line)] bg-white p-8 text-center text-[13px] text-[var(--muted)]">
        現在、公開中のセミナーはありません。開催が決まり次第、こちらに掲載します。
      </div>
      <div>
        <Link href="/signup" className={btn("primary")}>無料で登録する</Link>
      </div>
    </InfoPage>
  );
}
