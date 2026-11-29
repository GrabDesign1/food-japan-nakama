/**
 * 【配信の宛先セグメント｜DBから引く】2026-11-29。
 * 定義と差し込みは `mail-segment-core.ts`（DBに触らない・テストあり）。
 *
 * ⚠️⚠️ **1件ずつチェックを入れる方式では216名に送れない。** /admin/members の
 *    チェックボックスは少人数向け。まとまった相手に送るための抽出をここに持つ。
 * ⚠️⚠️ **「広告」は同意者にしか送れない**（特定電子メール法）。
 *    種別が ad のときは `marketingOptInAt` が入っている宛先だけに絞る。
 *    ⚠️ 勧誘を1行でも混ぜた瞬間に広告になる。「利用案内」で送るなら本文に勧誘を入れないこと。
 * ⚠️ 配信停止リストの除外は送信側（`removeSuppressed`）でやる。ここではやらない
 *    （二重に書くと、片方を直し忘れる）。
 */
import { prisma } from "@/lib/db";
import {
  BUYER_CATEGORIES,
  type SegmentKey,
  type SegmentTarget,
} from "@/lib/mail-segment-core";

/**
 * セグメントの宛先を取り出す。
 * ⚠️ APPROVED 以外（DRAFT・SUSPENDED）は常に外す。
 */
export async function resolveSegment(
  tenantId: string,
  key: SegmentKey,
  kind: "notice" | "ad"
): Promise<SegmentTarget[]> {
  const base = { tenantId, status: "APPROVED" as const };

  const where = (() => {
    switch (key) {
      case "no_listing":
        return { ...base, offerings: { none: { direction: "GIVE" as const } } };
      case "listing_no_shop":
        return {
          ...base,
          offerings: { some: { direction: "GIVE" as const } },
          shop: { is: null },
        };
      case "shop_not_open":
        return { ...base, shop: { is: { isOpen: false } } };
      case "shop_open":
        return { ...base, shop: { is: { isOpen: true } } };
      case "buyers":
        return { ...base, categoryL1: { in: BUYER_CATEGORIES } };
      default:
        return base;
    }
  })();

  const members = await prisma.member.findMany({
    where,
    select: {
      id: true,
      name: true,
      contactName: true,
      // ⚠️⚠️ **事前登録のアドレスも宛先にする。** 2026-11-30 実測で、
      //    承認済み216名のうち**ログインユーザーが居るのは11名だけ**、
      //    残り205名は `preregEmail` しか持っていなかった。
      //    ここを見ないと、作った配信の仕組みが11名にしか届かない。
      preregEmail: true,
      users: {
        where: { status: "ACTIVE" },
        select: { email: true, marketingOptInAt: true },
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: { name: "asc" },
  });

  const out: SegmentTarget[] = [];
  const seen = new Set<string>(); // ⚠️ 同じアドレスへ2通送らない

  for (const m of members) {
    const push = (email: string) => {
      const e = email.trim().toLowerCase();
      if (!e || seen.has(e)) return;
      seen.add(e);
      out.push({
        memberId: m.id,
        memberName: m.name || "（名称未設定）",
        email,
        personName: m.contactName || "",
      });
    };

    const users = kind === "ad" ? m.users.filter((u) => u.marketingOptInAt) : m.users;
    for (const u of users) push(u.email);

    // ⚠️⚠️ **事前登録のアドレスへ送れるのは「利用案内」だけ。**
    //    この方たちは案内メールへの同意を取っていない（ログインすらしていない）。
    //    広告（勧誘を含むもの）を送ると特定電子メール法に反する。
    // ⚠️ ログインユーザーが居る会員では使わない（同じ人に2通行く）。
    if (kind === "notice" && m.users.length === 0 && m.preregEmail) {
      push(m.preregEmail);
    }
  }
  return out;
}

/** 画面に出す「このセグメントは何件か」。送る前に必ず見せる。 */
export async function countSegments(
  tenantId: string,
  kind: "notice" | "ad"
): Promise<Record<string, number>> {
  const keys: SegmentKey[] = [
    "all_members",
    "no_listing",
    "listing_no_shop",
    "shop_not_open",
    "shop_open",
    "buyers",
  ];
  const out: Record<string, number> = {};
  for (const k of keys) {
    out[k] = (await resolveSegment(tenantId, k, kind)).length;
  }
  return out;
}
