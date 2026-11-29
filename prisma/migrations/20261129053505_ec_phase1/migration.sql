-- AlterTable
ALTER TABLE "offerings" ADD COLUMN     "ec_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "ec_lead_time_days" INTEGER,
ADD COLUMN     "ec_min_quantity" INTEGER,
ADD COLUMN     "ec_price" INTEGER,
ADD COLUMN     "ec_shipping_type" TEXT,
ADD COLUMN     "ec_sku" TEXT,
ADD COLUMN     "ec_stock" INTEGER,
ADD COLUMN     "ec_variants" JSONB,
ADD COLUMN     "ec_weight_gram" INTEGER,
ADD COLUMN     "food_allergens" TEXT[],
ADD COLUMN     "food_best_before" TEXT,
ADD COLUMN     "food_ingredients" TEXT,
ADD COLUMN     "food_maker" TEXT,
ADD COLUMN     "food_name" TEXT,
ADD COLUMN     "food_net_content" TEXT,
ADD COLUMN     "food_nutrition" TEXT,
ADD COLUMN     "food_storage" TEXT;

-- CreateTable
CREATE TABLE "fee_plans" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "buyer_fee_rate" INTEGER NOT NULL,
    "seller_fee_rate" INTEGER NOT NULL,
    "volume_threshold" INTEGER,
    "volume_seller_fee_rate" INTEGER,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fee_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shops" (
    "id" TEXT NOT NULL,
    "member_id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "header_url" TEXT,
    "is_open" BOOLEAN NOT NULL DEFAULT false,
    "stripe_account_id" TEXT,
    "stripe_charges_enabled" BOOLEAN NOT NULL DEFAULT false,
    "stripe_payouts_enabled" BOOLEAN NOT NULL DEFAULT false,
    "stripe_onboarded_at" TIMESTAMP(3),
    "fee_plan_id" TEXT,
    "legal_name" TEXT,
    "legal_manager" TEXT,
    "legal_postal_code" TEXT,
    "legal_address" TEXT,
    "legal_phone" TEXT,
    "legal_email" TEXT,
    "legal_return_policy" TEXT,
    "review_status" TEXT NOT NULL DEFAULT 'draft',
    "reviewed_at" TIMESTAMP(3),
    "reviewed_by" TEXT,
    "review_note" TEXT,
    "liquor_license_no" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shops_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_shipping_rates" (
    "id" TEXT NOT NULL,
    "shop_id" TEXT NOT NULL,
    "shipping_type" TEXT NOT NULL,
    "prefecture" TEXT,
    "fee" INTEGER NOT NULL,
    "free_threshold" INTEGER,

    CONSTRAINT "shop_shipping_rates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "carts" (
    "id" TEXT NOT NULL,
    "member_id" TEXT NOT NULL,
    "shop_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "carts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cart_items" (
    "id" TEXT NOT NULL,
    "cart_id" TEXT NOT NULL,
    "offering_id" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cart_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_orders" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "shop_id" TEXT NOT NULL,
    "buyer_member_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "subtotal" INTEGER NOT NULL,
    "shipping_fee" INTEGER NOT NULL,
    "buyer_fee_rate" INTEGER NOT NULL,
    "buyer_fee_amount" INTEGER NOT NULL,
    "seller_fee_rate" INTEGER NOT NULL,
    "seller_fee_amount" INTEGER NOT NULL,
    "fee_amount" INTEGER NOT NULL,
    "payout_amount" INTEGER NOT NULL,
    "charge_amount" INTEGER NOT NULL,
    "ship_name" TEXT NOT NULL,
    "ship_postal_code" TEXT NOT NULL,
    "ship_prefecture" TEXT NOT NULL,
    "ship_address" TEXT NOT NULL,
    "ship_phone" TEXT NOT NULL,
    "ship_note" TEXT,
    "stripe_payment_intent_id" TEXT,
    "stripe_checkout_id" TEXT,
    "paid_at" TIMESTAMP(3),
    "shipped_at" TIMESTAMP(3),
    "tracking_carrier" TEXT,
    "tracking_number" TEXT,
    "completed_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "cancel_reason" TEXT,
    "refunded_amount" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shop_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_order_items" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "offering_id" TEXT,
    "title_snapshot" TEXT NOT NULL,
    "price_snapshot" INTEGER NOT NULL,
    "image_snapshot" TEXT,
    "quantity" INTEGER NOT NULL,
    "line_total" INTEGER NOT NULL,

    CONSTRAINT "shop_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "fee_plans_code_key" ON "fee_plans"("code");

-- CreateIndex
CREATE UNIQUE INDEX "shops_member_id_key" ON "shops"("member_id");

-- CreateIndex
CREATE UNIQUE INDEX "shops_slug_key" ON "shops"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "shops_stripe_account_id_key" ON "shops"("stripe_account_id");

-- CreateIndex
CREATE INDEX "shops_is_open_idx" ON "shops"("is_open");

-- CreateIndex
CREATE INDEX "shops_review_status_idx" ON "shops"("review_status");

-- CreateIndex
CREATE UNIQUE INDEX "shop_shipping_rates_shop_id_shipping_type_prefecture_key" ON "shop_shipping_rates"("shop_id", "shipping_type", "prefecture");

-- CreateIndex
CREATE UNIQUE INDEX "carts_member_id_shop_id_key" ON "carts"("member_id", "shop_id");

-- CreateIndex
CREATE UNIQUE INDEX "cart_items_cart_id_offering_id_key" ON "cart_items"("cart_id", "offering_id");

-- CreateIndex
CREATE UNIQUE INDEX "shop_orders_code_key" ON "shop_orders"("code");

-- CreateIndex
CREATE UNIQUE INDEX "shop_orders_stripe_payment_intent_id_key" ON "shop_orders"("stripe_payment_intent_id");

-- CreateIndex
CREATE UNIQUE INDEX "shop_orders_stripe_checkout_id_key" ON "shop_orders"("stripe_checkout_id");

-- CreateIndex
CREATE INDEX "shop_orders_shop_id_status_idx" ON "shop_orders"("shop_id", "status");

-- CreateIndex
CREATE INDEX "shop_orders_buyer_member_id_idx" ON "shop_orders"("buyer_member_id");

-- CreateIndex
CREATE INDEX "shop_orders_created_at_idx" ON "shop_orders"("created_at");

-- CreateIndex
CREATE INDEX "shop_order_items_order_id_idx" ON "shop_order_items"("order_id");

-- AddForeignKey
ALTER TABLE "shops" ADD CONSTRAINT "shops_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shops" ADD CONSTRAINT "shops_fee_plan_id_fkey" FOREIGN KEY ("fee_plan_id") REFERENCES "fee_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_shipping_rates" ADD CONSTRAINT "shop_shipping_rates_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carts" ADD CONSTRAINT "carts_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carts" ADD CONSTRAINT "carts_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_cart_id_fkey" FOREIGN KEY ("cart_id") REFERENCES "carts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_offering_id_fkey" FOREIGN KEY ("offering_id") REFERENCES "offerings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_orders" ADD CONSTRAINT "shop_orders_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_orders" ADD CONSTRAINT "shop_orders_buyer_member_id_fkey" FOREIGN KEY ("buyer_member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_order_items" ADD CONSTRAINT "shop_order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "shop_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
