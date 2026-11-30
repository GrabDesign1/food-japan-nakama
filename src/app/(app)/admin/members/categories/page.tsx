// 事務局：会員種別の一括整理（2026-12-01）。
//
// ⚠️⚠️ **なぜこの画面が要るか。** 2026-12-01 実測で、承認会員216社のうち
//    業種が分類できていたのは**8社だけ**だった。名簿から会員を作るとき
//    `categoryL1: "その他"` を決め打ちで入れていたため（選択肢に無い値）、
//    - 検索で業種を絞ると204社が出てこない
//    - バイヤー向けの一斉配信の対象が3社しか引けない
//    - 事業者ページに「その他」とだけ出る
//    となっていた。
// ⚠️ 推定で埋まるのは4割。残りは社名しか情報が無いので、人が選ぶしかない。
//    だから「速く選べること」に全振りしている（1社1クリック・保存は最後に1回）。
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { CATEGORY_L1 } from "@/lib/member-taxonomy";
import { guessMemberCategory } from "@/lib/member-category-guess";
import { aEyebrow, aH1, aNote, aCard, aCardBody } from "../../_components/adminUi";
import { AdminNav } from "../../_components/AdminNav";
import { CategoryPicker, type PickRow } from "./CategoryPicker";

export const metadata = { title: "会員種別の整理" };

export default async function AdminMemberCategoriesPage() {
  const su = await requireAdmin();
  const tenantId = su.app.tenantId;

  const [all, todo] = await Promise.all([
    prisma.member.count({ where: { tenantId } }),
    prisma.member.findMany({
      // ⚠️ 「選択肢に無い値」も未分類として扱う（"その他" がまさにそれ）
      where: { tenantId, NOT: { categoryL1: { in: CATEGORY_L1 } } },
      select: {
        id: true, name: true, contactRole: true, website: true,
        preregEmail: true, categoryL1: true,
        users: { select: { email: true }, take: 1 },
      },
      orderBy: [{ name: "asc" }],
    }),
  ]);

  const rows: PickRow[] = todo.map((m) => {
    const email = m.preregEmail || m.users[0]?.email || "";
    const domain = email.split("@")[1] ?? "";
    const g = guessMemberCategory({
      name: m.name, contactRole: m.contactRole, emailDomain: domain, website: m.website,
    });
    return {
      id: m.id,
      name: m.name ?? "",
      contactRole: m.contactRole ?? "",
      domain,
      website: m.website ?? "",
      current: m.categoryL1 ?? "",
      guessL1: g.l1,
      guessL2: g.l2,
      guessWhy: g.why,
      guessStrong: g.confidence === "high",
    };
  });

  const done = all - rows.length;
  const guessed = rows.filter((r) => r.guessL1).length;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className={aEyebrow}>ADMIN ・ MEMBERS</p>
        <h1 className={aH1}>会員種別の整理（残り {rows.length} 社）</h1>
        <p className={`${aNote} mt-1`}>
          会員 {all} 社のうち、<b className="text-[var(--ink)]">分類できているのは {done} 社</b>です。
          残り {rows.length} 社のうち {guessed} 社は会社名などから推定できました。
        </p>
      </div>
      <AdminNav current="members" />

      <div className={aCard}>
        <div className={aCardBody}>
          <p className={aNote}>
            ⚠️ 会員種別は<b className="text-[var(--ink)]">料金とは関係ありません</b>（業種の分類です）。
            ここが空のままだと、<b className="text-[var(--ink)]">検索の業種で絞ったときに出てこない</b>・
            <b className="text-[var(--ink)]">バイヤー向けの一斉配信の対象に入らない</b>ので、
            名簿としてもマッチングとしても働きません。
          </p>
          <p className={`${aNote} mt-1`}>
            緑の枠が付いているボタンが推定です。合っていればそのまま押し、違えば別のものを押してください。
            もう一度押すと取り消せます。<b className="text-[var(--ink)]">最後に「保存する」を1回</b>押せば確定します。
          </p>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-[6px] border border-[var(--green)] bg-[var(--green-soft)] px-4 py-3 text-[13px] font-bold text-[var(--green-d)]">
          会員種別はすべて分類済みです。
        </div>
      ) : (
        <CategoryPicker rows={rows} />
      )}
    </div>
  );
}
