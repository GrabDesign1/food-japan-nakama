-- CreateTable
CREATE TABLE "outreaches" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "daily_limit" INTEGER NOT NULL DEFAULT 50,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "outreaches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outreach_recipients" (
    "id" TEXT NOT NULL,
    "outreach_id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "company" TEXT,
    "pref" TEXT,
    "city" TEXT,
    "industry" TEXT,
    "batch" TEXT NOT NULL DEFAULT 'A',
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "reason" TEXT,
    "sent_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "outreach_recipients_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "outreaches_tenant_id_created_at_idx" ON "outreaches"("tenant_id", "created_at");

-- CreateIndex
CREATE INDEX "outreaches_status_idx" ON "outreaches"("status");

-- CreateIndex
CREATE INDEX "outreach_recipients_outreach_id_status_batch_idx" ON "outreach_recipients"("outreach_id", "status", "batch");

-- CreateIndex
CREATE INDEX "outreach_recipients_email_idx" ON "outreach_recipients"("email");

-- CreateIndex
CREATE UNIQUE INDEX "outreach_recipients_outreach_id_email_key" ON "outreach_recipients"("outreach_id", "email");

-- AddForeignKey
ALTER TABLE "outreach_recipients" ADD CONSTRAINT "outreach_recipients_outreach_id_fkey" FOREIGN KEY ("outreach_id") REFERENCES "outreaches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
