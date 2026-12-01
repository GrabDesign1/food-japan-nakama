/**
 * 【案内メールの名簿を取り込む】2026-12-02。
 *
 * 使い方（ドライラン＝DBを触らずに件数と見本だけ出す）:
 *   npx tsx scripts/outreach-import.ts --dry
 * 本番:
 *   npx tsx scripts/outreach-import.ts
 *
 * ⚠️⚠️ **取り込んだだけでは1通も飛ばない。** キャンペーンの状態は draft で作る。
 *    送るのは事務局の画面で「送信をはじめる」を押してから。
 * ⚠️⚠️ **「配信停止」「案内不要」「不達」の行は、名簿に入れる前に `MailSuppression` へ入れる。**
 *    止めてと言われた人に送るのが、迷惑メール報告の最大の原因。
 * ⚠️ 何度流しても同じ結果になる（送信済みの行は書き換えない）。
 */
import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
dotenv.config({ path: ".env.local" });

/** 名簿の置き場所。⚠️ OneDrive の中なので、コードはここから読むだけ（書かない） */
const DIR =
  process.env.OUTREACH_LIST_DIR ||
  "/Users/umeharatakuya/Desktop/00_デスクトップ/企画書/スナックフォーラム/送付リスト";

const FILE_A = "下書き_A_商談会に誘った方.csv";
const FILE_B = "下書き_B_宮崎その他.csv";
const FILE_MASTER = "統合送付先リスト_2026-12-01.csv";

// ⚠️⚠️ **A と B は別のキャンペーンにする。** 送信は「キャンペーン単位」で始めるので、
//    1つにまとめると B だけ送ることができない（2026-12-02 ユーザー指示「ｂだけに送付する」）。
const CAMPAIGNS = {
  A: {
    name: "A：11/17 宮崎の商談会にお誘いした方へ",
    note: "2026-11-17 宮崎の商談会にご案内した先。⚠️ いちばん反応が見込める層なので、Bの結果を見てから送る。",
  },
  B: {
    name: "B：宮崎のご案内をお送りした先へ",
    note: "商談会以外で宮崎のご案内をお送りした先。まずここから送って反応を見る。",
  },
} as const;

/** ⚠️ 素朴なCSV読み（引用符と改行入りセルに対応）。名簿の本文に改行が入っている */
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

function read(file: string): Record<string, string>[] {
  const p = path.join(DIR, file);
  if (!fs.existsSync(p)) throw new Error(`名簿が見つかりません: ${p}`);
  return parseCsv(fs.readFileSync(p, "utf8"));
}

async function main() {
  const dry = process.argv.includes("--dry");

  const { prisma } = await import("../src/lib/db");
  const { normalizeEmail } = await import("../src/lib/mail-unsub-core");
  const { compose } = await import("../src/lib/outreach-compose");
  const { isSendableEmail } = await import("../src/lib/outreach-core");
  const { importRecipients } = await import("../src/lib/outreach");

  // ── 1. マスタから、会社名・お名前・地名・業種を引く表をつくる ──────────
  const master = read(FILE_MASTER);
  const info = new Map<string, Record<string, string>>();
  for (const m of master) {
    const e = normalizeEmail(m["メール"] ?? "");
    if (e) info.set(e, m);
  }

  // ── 2. 「送ってはいけない人」を先に止める ────────────────────────
  const stopList: { email: string; reason: string; note: string }[] = [];
  for (const m of master) {
    const e = normalizeEmail(m["メール"] ?? "");
    if (!e) continue;
    const ng = (m["案内不要/配信停止"] ?? "").trim();
    const bounced = (m["不達"] ?? "").trim();
    if (ng === "配信停止") stopList.push({ email: e, reason: "unsubscribed", note: "名簿の配信停止（2026-12-02 取り込み）" });
    else if (ng === "案内不要") stopList.push({ email: e, reason: "unsubscribed", note: "名簿の案内不要（2026-12-02 取り込み）" });
    else if (bounced) stopList.push({ email: e, reason: "hard_bounce", note: "名簿の不達（2026-12-02 取り込み）" });
  }

  // ── 3. A・B の宛先を作る ──────────────────────────────────
  type Row = Parameters<typeof importRecipients>[1][number];
  const rows: Row[] = [];
  let noInfo = 0;
  for (const [file, batch] of [[FILE_A, "A"], [FILE_B, "B"]] as const) {
    for (const r of read(file)) {
      const email = normalizeEmail(r["メール"] ?? "");
      if (!isSendableEmail(email)) continue;
      const m = info.get(email);
      if (!m) noInfo++;
      const src = {
        company: m?.["会社名・店名"] || r["会社名"] || "",
        person: m?.["お名前"] || "",
        pref: m?.["県"] || r["県"] || "",
        city: m?.["市町村"] || r["市町村"] || "",
        industry: m?.["業種"] || r["業種"] || "",
      };
      const { subject, body } = compose(src, batch);
      rows.push({ email, company: src.company, pref: src.pref, city: src.city, industry: src.industry, batch, subject, body });
    }
  }

  // 同じアドレスは1回だけ（A を優先）
  const uniq = new Map<string, Row>();
  for (const r of rows) if (!uniq.has(r.email)) uniq.set(r.email, r);
  const list = [...uniq.values()];

  const stopSet = new Set(stopList.map((s) => s.email));
  const blocked = list.filter((r) => stopSet.has(r.email)).length;

  console.log("── 取り込む内容 ──────────────────────────");
  console.log(`  マスタ         ${master.length} 行`);
  console.log(`  宛先           ${list.length} 件（A ${list.filter((r) => r.batch === "A").length} / B ${list.filter((r) => r.batch === "B").length}）`);
  console.log(`  マスタに無い   ${noInfo} 件（下書きCSVの値で作る）`);
  console.log(`  先に止める     ${stopList.length} 件（うち今回の宛先に含まれる ${blocked} 件）`);
  console.log("── 見本（1件目）──────────────────────────");
  console.log(`件名: ${list[0]?.subject}`);
  console.log(list[0]?.body.split("\n").slice(0, 8).join("\n"));
  console.log("──────────────────────────────────────");

  if (dry) {
    console.log("--dry なのでDBは触っていません。");
    await prisma.$disconnect();
    return;
  }

  // ⚠️ 止めるほうを先に入れる。取り込みの途中で落ちても、送ってはいけない人は止まっている
  // ⚠️ すでにある行の理由は塗り替えない（本人の停止を、あとのバウンスで上書きしない）
  const added = await prisma.mailSuppression.createMany({
    data: stopList.map((x) => ({ email: x.email, reason: x.reason, note: x.note })),
    skipDuplicates: true,
  });
  console.log(`配信停止リストに追加: ${added.count} 件（名簿に印のある ${stopList.length} 件のうち、残りは登録済み）`);

  const tenant = await prisma.tenant.findFirst({ select: { id: true } });
  if (!tenant) throw new Error("テナントが見つかりません");

  for (const batch of ["A", "B"] as const) {
    const meta = CAMPAIGNS[batch];
    const campaign =
      (await prisma.outreach.findFirst({ where: { tenantId: tenant.id, name: meta.name } })) ??
      (await prisma.outreach.create({
        data: {
          tenantId: tenant.id,
          name: meta.name,
          note: meta.note,
          status: "draft", // ⚠️ 取り込んだだけでは送らない
          dailyLimit: 50,
        },
      }));

    const mine = list.filter((r) => r.batch === batch);
    const res = await importRecipients(campaign.id, mine);
    console.log(
      `${meta.name}：新規 ${res.created} / 更新 ${res.updated} / 形が不正で除外 ${res.invalid}（状態 ${campaign.status}）`
    );
  }
  console.log("⚠️ 送信はまだ始まっていません。事務局の画面で「送信をはじめる」を押してください。");

  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
