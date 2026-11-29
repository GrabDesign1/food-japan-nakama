-- 配信停止リスト。2026-11-29。
-- ⚠️ 追加のみ。既存データに触る文は無い。
-- ⚠️ 新テーブルは同じマイグレーションでRLSまで書く（CLAUDE.md の必須手順）。
--    ⚠️⚠️ このテーブルは**メールアドレスの一覧**そのもの。匿名キーから読めてはいけない。

-- CreateTable
CREATE TABLE "mail_suppressions" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mail_suppressions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "mail_suppressions_email_key" ON "mail_suppressions"("email");

-- CreateIndex
CREATE INDEX "mail_suppressions_reason_idx" ON "mail_suppressions"("reason");

-- AlterTable
ALTER TABLE "email_jobs" ADD COLUMN     "suppressed_count" INTEGER NOT NULL DEFAULT 0;

-- RLS
ALTER TABLE "mail_suppressions" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "mail_suppressions" FROM anon, authenticated;
