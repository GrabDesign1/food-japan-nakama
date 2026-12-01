-- DropIndex
DROP INDEX "offerings_ec_marche_category_idx";

-- AlterTable
ALTER TABLE "members" ADD COLUMN     "summit_profile_url" TEXT;

-- CreateTable
CREATE TABLE "summit_sessions" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "event_slug" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "start_at" TIMESTAMP(3),
    "end_at" TIMESTAMP(3),
    "place" TEXT,
    "performers" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "performer_orgs" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "fetched_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "summit_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "summit_sessions_tenant_id_event_slug_start_at_idx" ON "summit_sessions"("tenant_id", "event_slug", "start_at");

-- CreateIndex
CREATE UNIQUE INDEX "summit_sessions_tenant_id_event_slug_source_id_key" ON "summit_sessions"("tenant_id", "event_slug", "source_id");
