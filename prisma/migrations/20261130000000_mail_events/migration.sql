-- メール配信のイベント記録（バウンス・迷惑メール報告）。2026-11-30。
-- ⚠️ 追加のみ。既存データに触る文は無い。
-- ⚠️⚠️ このテーブルは**メールアドレスの一覧**。匿名キーから読めてはいけない。

-- CreateTable
CREATE TABLE "mail_events" (
    "id" TEXT NOT NULL,
    "provider_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "detail" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mail_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "mail_events_provider_id_key" ON "mail_events"("provider_id");

-- CreateIndex
CREATE INDEX "mail_events_email_kind_idx" ON "mail_events"("email", "kind");

-- CreateIndex
CREATE INDEX "mail_events_created_at_idx" ON "mail_events"("created_at");

-- RLS
ALTER TABLE "mail_events" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "mail_events" FROM anon, authenticated;
