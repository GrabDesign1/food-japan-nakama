-- AlterTable
ALTER TABLE "offerings" ADD COLUMN     "ec_tax_rate" INTEGER NOT NULL DEFAULT 8;

-- AlterTable
ALTER TABLE "shop_order_items" ADD COLUMN     "tax_rate_snapshot" INTEGER NOT NULL DEFAULT 8;

-- AlterTable
ALTER TABLE "shop_orders" ADD COLUMN     "desired_delivery_date" TIMESTAMP(3),
ADD COLUMN     "desired_delivery_slot" TEXT,
ADD COLUMN     "receipt_issued_at" TIMESTAMP(3),
ADD COLUMN     "receipt_name" TEXT;

-- AlterTable
ALTER TABLE "shops" ADD COLUMN     "accept_bank_transfer" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "accept_konbini" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "corporate_number" TEXT,
ADD COLUMN     "corporate_verified_at" TIMESTAMP(3),
ADD COLUMN     "delivery_date_enabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "delivery_time_slots" TEXT[];
