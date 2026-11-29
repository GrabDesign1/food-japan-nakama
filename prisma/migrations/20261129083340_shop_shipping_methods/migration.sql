-- AlterTable
ALTER TABLE "offerings" ADD COLUMN     "ec_shipping_method_id" TEXT;

-- AlterTable
ALTER TABLE "shop_shipping_rates" ADD COLUMN     "shipping_method_id" TEXT;

-- AlterTable
ALTER TABLE "shops" ADD COLUMN     "shipping_calc_mode" TEXT NOT NULL DEFAULT 'highest';

-- CreateTable
CREATE TABLE "shop_shipping_methods" (
    "id" TEXT NOT NULL,
    "shop_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'normal',
    "note" TEXT,
    "lead_time_days" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shop_shipping_methods_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "shop_shipping_methods_shop_id_sort_order_idx" ON "shop_shipping_methods"("shop_id", "sort_order");

-- CreateIndex
CREATE INDEX "shop_shipping_rates_shipping_method_id_idx" ON "shop_shipping_rates"("shipping_method_id");

-- AddForeignKey
ALTER TABLE "offerings" ADD CONSTRAINT "offerings_ec_shipping_method_id_fkey" FOREIGN KEY ("ec_shipping_method_id") REFERENCES "shop_shipping_methods"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_shipping_methods" ADD CONSTRAINT "shop_shipping_methods_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_shipping_rates" ADD CONSTRAINT "shop_shipping_rates_shipping_method_id_fkey" FOREIGN KEY ("shipping_method_id") REFERENCES "shop_shipping_methods"("id") ON DELETE CASCADE ON UPDATE CASCADE;
