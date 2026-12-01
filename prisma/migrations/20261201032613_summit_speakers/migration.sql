-- CreateTable
CREATE TABLE "summit_speakers" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "event_slug" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "org" TEXT,
    "member_id" TEXT,
    "fetched_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "summit_speakers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "summit_speakers_tenant_id_event_slug_name_idx" ON "summit_speakers"("tenant_id", "event_slug", "name");

-- CreateIndex
CREATE INDEX "summit_speakers_tenant_id_member_id_idx" ON "summit_speakers"("tenant_id", "member_id");

-- CreateIndex
CREATE UNIQUE INDEX "summit_speakers_tenant_id_event_slug_source_id_key" ON "summit_speakers"("tenant_id", "event_slug", "source_id");

-- ⚠️⚠️ 新しい表は必ず RLS を有効にし、anon / authenticated から権限を剥がす
ALTER TABLE "summit_speakers" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "summit_speakers" FROM anon, authenticated;
