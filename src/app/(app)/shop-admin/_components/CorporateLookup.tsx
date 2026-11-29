"use client";

// 法人番号の自動補完。2026-11-29。STORESの登録フォームを参考にした。
//
// 社名を打つ → 国税庁から候補 → 選ぶと法人番号・所在地が入る。
// ⚠️ APIキーが未設定のときは検索欄を出さず、手入力のままにする（出店を止めない）。
// ⚠️ 返ってくるのは**登記上の情報**。実態と違うことはある。審査ではこれだけで承認しない。

import { useState, useTransition } from "react";
import { lookupCorporate } from "../actions";
import type { CorporateCandidate } from "@/lib/houjin-bangou";
import { btn, input } from "@/lib/ui";

export function CorporateLookup({
  initialNumber,
  defaultName,
  onPick,
}: {
  initialNumber: string;
  defaultName: string;
  /** 選ばれたら、特商法の欄へ流し込む */
  onPick: (c: CorporateCandidate) => void;
}) {
  const [q, setQ] = useState(defaultName);
  const [list, setList] = useState<CorporateCandidate[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [picked, setPicked] = useState<string>(initialNumber);
  const [pending, start] = useTransition();

  function search() {
    start(async () => {
      const r = await lookupCorporate(q);
      if (!r.configured) { setUnavailable(true); setList([]); return; }
      setList(r.candidates);
    });
  }

  return (
    <div className="rounded-[12px] border border-[var(--line)] bg-white p-5">
      <p className="text-[15px] font-bold text-[var(--ink)]">法人番号</p>
      <p className="mt-0.5 text-[12px] leading-5 text-[var(--muted)]">
        社名で探すと、国税庁のデータから法人番号と登記上の住所が入ります。下の住所欄も自動で埋まります。
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          value={q} onChange={(e) => setQ(e.target.value)}
          placeholder="株式会社○○" className={`${input("sm")} min-w-[220px] flex-1`}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); search(); } }}
        />
        <button type="button" onClick={search} disabled={pending || q.trim().length < 2} className={btn("ghost", "sm")}>
          {pending ? "探しています…" : "社名で探す"}
        </button>
      </div>

      {/* 選ばれた法人番号は hidden で送る（手入力も許す） */}
      <input type="hidden" name="corporateNumber" value={picked} />

      {picked ? (
        <p className="mt-3 rounded-[8px] bg-[#edf7ee] px-3 py-2 text-[12px] leading-5 text-[var(--green-d)]">
          法人番号 <strong>{picked}</strong> を登録します。
          インボイス登録番号は <strong>T{picked}</strong> になります。
          <button type="button" onClick={() => setPicked("")} className="ml-2 underline">やり直す</button>
        </p>
      ) : null}

      {unavailable ? (
        <p className="mt-3 text-[12px] leading-5 text-[var(--muted)]">
          いま自動検索が使えません。下の欄に手で入力してください（あとから直せます）。
        </p>
      ) : null}

      {list && list.length === 0 && !unavailable ? (
        <p className="mt-3 text-[12px] leading-5 text-[var(--muted)]">
          見つかりませんでした。社名の一部だけで試すか、下の欄に手で入力してください。
        </p>
      ) : null}

      {list && list.length > 0 ? (
        <ul className="mt-3 divide-y divide-[var(--line-soft)] overflow-hidden rounded-[10px] border border-[var(--line)]">
          {list.map((c) => (
            <li key={c.corporateNumber}>
              <button
                type="button"
                onClick={() => { setPicked(c.corporateNumber); onPick(c); setList(null); }}
                className="block w-full px-4 py-3 text-left hover:bg-[var(--line-soft)]"
              >
                <span className="block text-[13px] font-bold text-[var(--ink)]">{c.name}</span>
                <span className="mt-0.5 block text-[12px] text-[var(--muted)]">
                  法人番号: {c.corporateNumber}
                </span>
                <span className="block text-[12px] text-[var(--muted)]">{c.addressLine}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
