"use client";

/**
 * 会員種別を1社1クリックで決める画面（2026-12-01）。
 *
 * ⚠️⚠️ **216社のうち業種が分類できていたのは8社だけだった。**
 *    名簿取り込みが選択肢に無い `"その他"` を決め打ちしていたため、
 *    検索の絞り込みにも、バイヤー向けの配信にも乗らなかった。
 * ⚠️⚠️ **推定で埋まるのは4割。** 残りは社名しか情報が無く、どんなロジックでも当たらない。
 *    だから「推定を増やす」のではなく「**人が速く選べる**」ことを優先して作る。
 *    → プルダウンではなく6つのボタン。1クリックで決まる。保存は最後にまとめて1回。
 * ⚠️ 未保存のまま離脱しないよう、ブラウザに確認を出す（130社選び直しは地獄）。
 */
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { CATEGORY_L1 } from "@/lib/member-taxonomy";
import { saveMemberCategories } from "./actions";
import { aCard, aCardBody, aNote } from "../../_components/adminUi";
import { btn } from "@/lib/ui";

export type PickRow = {
  id: string;
  name: string;
  contactRole: string;
  domain: string;
  website: string;
  /** いま入っている値（"その他" など、選択肢に無いものも含む） */
  current: string;
  guessL1: string | null;
  guessL2: string | null;
  guessWhy: string;
  guessStrong: boolean;
};

type Filter = "all" | "guessed" | "unknown" | "chosen";

export function CategoryPicker({ rows }: { rows: PickRow[] }) {
  // 選んだ内容。id -> { l1, l2 }。⚠️ 保存するまでDBには書かない
  const [picked, setPicked] = useState<Record<string, { l1: string; l2: string }>>({});
  const [filter, setFilter] = useState<Filter>("all");
  const [saving, startSave] = useTransition();
  const [msg, setMsg] = useState<string>("");
  const [err, setErr] = useState<string>("");

  const pickedCount = Object.keys(picked).length;

  // ⚠️ 選んだまま閉じると全部消える。必ず止める
  useEffect(() => {
    if (pickedCount === 0) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [pickedCount]);

  const choose = useCallback((row: PickRow, l1: string) => {
    setPicked((prev) => {
      const next = { ...prev };
      if (next[row.id]?.l1 === l1) {
        delete next[row.id]; // もう一度押したら取り消し
        return next;
      }
      // ⚠️ 推定と同じものを選んだときだけ、推定の細分類も一緒に入れる。
      //    違うものを選んだなら細分類は空にする（ちぐはぐな組み合わせを作らない）
      const l2 = row.guessL1 === l1 ? (row.guessL2 ?? "") : "";
      next[row.id] = { l1, l2 };
      return next;
    });
  }, []);

  const acceptAllStrong = useCallback(() => {
    setPicked((prev) => {
      const next = { ...prev };
      for (const r of rows) {
        if (r.guessL1 && r.guessStrong && !next[r.id]) {
          next[r.id] = { l1: r.guessL1, l2: r.guessL2 ?? "" };
        }
      }
      return next;
    });
  }, [rows]);

  const strongCount = useMemo(
    () => rows.filter((r) => r.guessL1 && r.guessStrong && !picked[r.id]).length,
    [rows, picked]
  );

  const visible = useMemo(() => {
    switch (filter) {
      case "guessed": return rows.filter((r) => r.guessL1);
      case "unknown": return rows.filter((r) => !r.guessL1);
      case "chosen": return rows.filter((r) => picked[r.id]);
      default: return rows;
    }
  }, [rows, filter, picked]);

  function save() {
    setMsg(""); setErr("");
    const entries = Object.entries(picked).map(([id, v]) => ({ id, l1: v.l1, l2: v.l2 }));
    startSave(async () => {
      const r = await saveMemberCategories(entries);
      if (r.error) { setErr(r.error); return; }
      setPicked({});
      setMsg(r.message ?? "保存しました。");
    });
  }

  const TABS: { key: Filter; label: string; n: number }[] = [
    { key: "all", label: "すべて", n: rows.length },
    { key: "guessed", label: "推定あり", n: rows.filter((r) => r.guessL1).length },
    { key: "unknown", label: "推定なし", n: rows.filter((r) => !r.guessL1).length },
    { key: "chosen", label: "選択済み", n: pickedCount },
  ];

  return (
    <div className="flex flex-col gap-3">
      {/* ── 操作の帯。⚠️ 画面に貼り付けて、下までスクロールしても保存できるようにする ── */}
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-[6px] border border-[#E3E6E8] bg-white px-4 py-3 shadow-sm">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setFilter(t.key)}
            className={`rounded-full border px-3 py-1.5 text-[12px] font-medium transition ${
              filter === t.key
                ? "border-[var(--green-d)] bg-[var(--green-d)] text-white"
                : t.n === 0
                  ? "border-[#E3E6E8] bg-white text-[var(--muted)]"
                  : "border-[#E3E6E8] bg-white text-[var(--ink-2)] hover:border-[var(--green-d)]"
            }`}
          >
            {t.label}
            <span className="ml-1.5 tabular-nums opacity-80">{t.n}</span>
          </button>
        ))}

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {strongCount > 0 ? (
            <button type="button" onClick={acceptAllStrong} className={btn("secondary", "sm")}>
              自信の高い推定をまとめて採用（{strongCount}）
            </button>
          ) : null}
          <button
            type="button"
            onClick={save}
            disabled={saving || pickedCount === 0}
            className={btn("primary", "sm")}
          >
            {saving ? "保存中…" : `保存する（${pickedCount}）`}
          </button>
        </div>
      </div>

      {msg ? (
        <p className="rounded-[6px] border border-[var(--green)] bg-[var(--green-soft)] px-4 py-2.5 text-[12px] font-medium text-[var(--green-d)]">
          {msg}
        </p>
      ) : null}
      {err ? (
        <p className="rounded-[6px] border border-[var(--red)] bg-[#FBF1EE] px-4 py-2.5 text-[12px] font-medium text-[var(--red)]">
          {err}
        </p>
      ) : null}
      {pickedCount > 0 ? (
        <p className={aNote}>
          ⚠️ <b className="text-[var(--ink)]">{pickedCount}社が未保存</b>です。
          このページを閉じると選んだ内容は消えます。
        </p>
      ) : null}

      {visible.length === 0 ? (
        <div className={aCard}>
          <div className={aCardBody}>
            <p className={aNote}>該当する会員はいません。</p>
          </div>
        </div>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {visible.map((r) => {
            const p = picked[r.id];
            return (
              <li
                key={r.id}
                className={`rounded-[6px] border bg-white px-4 py-3 ${
                  p ? "border-[var(--green-d)] bg-[#F6FBF8]" : "border-[#E3E6E8]"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                  <div className="min-w-[240px] flex-1">
                    <p className="text-[13px] font-bold text-[var(--ink)]">
                      {r.name || "（名称未設定）"}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-5 text-[var(--muted)]">
                      {[r.contactRole, r.domain].filter(Boolean).join("　/　") || "手がかりなし"}
                      {r.website ? (
                        <>
                          {"　"}
                          <a
                            href={r.website}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[var(--green-d)] underline"
                          >
                            サイトを見る
                          </a>
                        </>
                      ) : null}
                    </p>
                    {r.guessL1 ? (
                      <p className="mt-1 text-[11px] text-[var(--ink-2)]">
                        推定：<b>{r.guessL1}{r.guessL2 ? ` / ${r.guessL2}` : ""}</b>
                        <span className="ml-1.5 text-[var(--muted)]">（{r.guessWhy}）</span>
                        {!r.guessStrong ? (
                          <span className="ml-1.5 rounded bg-[var(--amber-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--amber-ink)]">
                            要確認
                          </span>
                        ) : null}
                      </p>
                    ) : null}
                  </div>

                  {/* ⚠️ プルダウンにしない。1クリックで決まるボタンにする（130社を選ぶため） */}
                  <div className="flex flex-wrap gap-1">
                    {CATEGORY_L1.map((c) => {
                      const on = p?.l1 === c;
                      const isGuess = r.guessL1 === c && !p;
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => choose(r, c)}
                          className={`whitespace-nowrap rounded-[6px] border px-2.5 py-1.5 text-[12px] font-medium transition ${
                            on
                              ? "border-[var(--green-d)] bg-[var(--green-d)] text-white"
                              : isGuess
                                ? "border-[var(--green-d)] bg-[var(--green-soft)] text-[var(--green-d)]"
                                : "border-[#E3E6E8] bg-white text-[var(--ink-2)] hover:border-[var(--green-d)]"
                          }`}
                        >
                          {c}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
