-- AlterTable
ALTER TABLE "shops" ADD COLUMN     "max_order_amount" INTEGER DEFAULT 100000,
ADD COLUMN     "payout_delay_days" INTEGER NOT NULL DEFAULT 14,
ADD COLUMN     "trusted_at" TIMESTAMP(3),
ADD COLUMN     "trusted_by" TEXT;
