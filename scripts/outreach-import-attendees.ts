/**
 * 【宮崎の参加者の名簿を取り込む】2026-12-02。
 *
 * 使い方（DBを触らず件数と見本だけ）:
 *   npx tsx scripts/outreach-import-attendees.ts --dry
 * 本番:
 *   npx tsx scripts/outreach-import-attendees.ts
 *
 * ⚠️⚠️ **取り込んだだけでは1通も飛ばない。** 状態は draft で作る。
 * ⚠️⚠️ **ご登壇者・運営は入れない。** 元の xlsx には3つのシートがあるが、
 *    ここで送るのは「参加者」だけ（2026-12-02 ユーザー指示
 *    「登壇者ではなく、こちらの参加者の方へ送付したい」）。
 *    読み込む CSV も参加者シートから起こしたものに限ること。
 * ⚠️ 来場された方を先に送る。batch "C1"=来場 / "C2"=未来場（`pickSendable` が
 *    batch の昇順で選ぶので、C1 が先に出る）。未来場の方も送る（ユーザー指示）。
 * ⚠️ 何度流しても同じ結果になる（送信済みの行は書き換えない）。
 */
import dotenv from "dotenv";
import fs from "node:fs";
dotenv.config({ path: ".env.local" });

/** 参加者シートから起こした CSV。⚠️ 読むだけ */
const CSV =
  process.env.OUTREACH_ATTENDEE_CSV ||
  "/Users/umeharatakuya/Desktop/00_デスクトップ/デスクトップ - 梅原卓也のMacBook Pro/OneDrive - 株式会社グラブデザイン/ドキュメント - 株式会社グラブデザイン/ClaudeCODE/C_宮崎の参加者_117名.csv";

const CAMPAIGN = {
  name: "C：11/17-18 宮崎にご参加いただいた方へ",
  note: "FOOD JAPAN SUMMIT 2026 in MIYAZAKI の参加者（ご登壇者・運営は含まない）。会場でお会いしているので文面は別立て。1日30件でゆっくり送る。",
};

/** ⚠️ 素朴なCSV読み（引用符と改行入りセルに対応） */
function parseCsv(text: string): Record<string, string>[] {
  const src = text.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') { quoted = true; continue; }
    if (ch === ",") { row.push(cell); cell = ""; continue; }
    if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; continue; }
    if (ch === "\r") continue;
    cell += ch;
  }
  if (cell !== "" || row.length > 0) { row.push(cell); rows.push(row); }
  const head = rows.shift() ?? [];
  return rows
    .filter((r) => r.some((v) => v.trim() !== ""))
    .map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
}

async function main() {
  const dry = process.argv.includes("--dry");

  const { prisma } = await import("../src/lib/db");
  const { normalizeEmail } = await import("../src/lib/mail-unsub-core");
  const { compose } = await import("../src/lib/outreach-compose-attendee");
  const { isSendableEmail } = await import("../src/lib/outreach-core");
  const { importRecipients } = await import("../src/lib/outreach");

  if (!fs.existsSync(CSV)) throw new Error(`名簿が見つかりません: ${CSV}`);
  const src = parseCsv(fs.readFileSync(CSV, "utf8"));

  type Row = Parameters<typeof importRecipients>[1][number];
  const uniq = new Map<string, Row>();
  let invalid = 0;
  for (const r of src) {
    const email = normalizeEmail(r["メール"] ?? "");
    if (!isSendableEmail(email)) { invalid++; continue; }
    const came = (r["来場"] ?? "").trim() === "来場";
    const { subject, body } = compose({
      email,
      name: r["お名前"] || "",
      company: r["会社名・団体名"] || "",
      role: r["役職"] || "",
      came,
    });
    // ⚠️ 同じアドレスは1回だけ。来場した行を優先して残す
    const cur = uniq.get(email);
    if (!cur || (came && cur.batch === "C2")) {
      uniq.set(email, {
        email,
        company: r["会社名・団体名"] || "",
        pref: "",
        city: "",
        industry: "",
        batch: came ? "C1" : "C2",
        subject,
        body,
      });
    }
  }
  const list = [...uniq.values()];
  const came = list.filter((r) => r.batch === "C1").length;

  // 送ってはいけない人が混ざっていないか（止めるのは送信時にも再確認している）
  const stopped = await prisma.mailSuppression.findMany({
    where: { email: { in: list.map((r) => r.email) } },
    select: { email: true, reason: true },
  });

  console.log("── 取り込む内容 ──────────────────────────");
  console.log(`  CSV           ${src.length} 行`);
  console.log(`  宛先          ${list.length} 件（来場 ${came} / 未来場 ${list.length - came}）`);
  console.log(`  形が不正      ${invalid} 件`);
  console.log(`  配信停止済み  ${stopped.length} 件（送信時に skipped になる）`);
  console.log("── 見本（1件目）──────────────────────────");
  console.log(`件名: ${list[0]?.subject}`);
  console.log(list[0]?.body.split("\n").slice(0, 6).join("\n"));
  console.log("──────────────────────────────────────");

  if (dry) {
    console.log("--dry なのでDBは触っていません。");
    await prisma.$disconnect();
    return;
  }

  const tenant = await prisma.tenant.findFirst({ select: { id: true } });
  if (!tenant) throw new Error("テナントが見つかりません");

  const campaign =
    (await prisma.outreach.findFirst({ where: { tenantId: tenant.id, name: CAMPAIGN.name } })) ??
    (await prisma.outreach.create({
      data: {
        tenantId: tenant.id,
        name: CAMPAIGN.name,
        note: CAMPAIGN.note,
        status: "draft", // ⚠️ 取り込んだだけでは送らない
        dailyLimit: 30,
      },
    }));

  const res = await importRecipients(campaign.id, list);
  console.log(`${CAMPAIGN.name}：新規 ${res.created} / 更新 ${res.updated} / 除外 ${res.invalid}（状態 ${campaign.status}）`);
  console.log("⚠️ 送信はまだ始まっていません。事務局の画面で「送信をはじめる」を押してください。");

  await prisma.$disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
