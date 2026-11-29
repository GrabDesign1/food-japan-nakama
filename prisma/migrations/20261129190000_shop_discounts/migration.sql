-- 値引き（クーポン・まとめ割）。2026-11-29。STORESの「クーポン・まとめ割」実査を受けて追加。
-- ⚠️ すべて追加のみ。既存のデータに触る文は無い。
-- ⚠️ 新テーブルは同じマイグレーションでRLSまで書く（CLAUDE.md の必須手順）。

-- AlterTable
ALTER TABLE "shop_orders" ADD COLUMN     "discount_amount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "discount_note" TEXT;

-- CreateTable
CREATE TABLE "shop_discounts" (
    "id" TEXT NOT NULL,
    "shop_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "value_type" TEXT NOT NULL,
    "value" INTEGER NOT NULL DEFAULT 0,
    "min_quantity" INTEGER,
    "min_subtotal" INTEGER,
    "max_redemptions" INTEGER,
    "once_per_member" BOOLEAN NOT NULL DEFAULT false,
    "starts_at" TIMESTAMP(3),
    "ends_at" TIMESTAMP(3),
    "offering_ids" TEXT[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shop_discounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_discount_redemptions" (
    "id" TEXT NOT NULL,
    "discount_id" TEXT NOT NULL,
    "member_id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "amount_off" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shop_discount_redemptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "shop_discounts_shop_id_kind_is_active_idx" ON "shop_discounts"("shop_id", "kind", "is_active");

-- CreateIndex
-- ⚠️ code は NULL を許す（まとめ割にはコードが無い）。Postgres の既定は NULLS DISTINCT なので
--    コード無しの行はいくつでも作れる。コード付きの重複だけを止める、という意図どおりの挙動。
CREATE UNIQUE INDEX "shop_discounts_shop_id_code_key" ON "shop_discounts"("shop_id", "code");

-- CreateIndex
CREATE INDEX "shop_discount_redemptions_discount_id_member_id_idx" ON "shop_discount_redemptions"("discount_id", "member_id");

-- CreateIndex
CREATE UNIQUE INDEX "shop_discount_redemptions_discount_id_order_id_key" ON "shop_discount_redemptions"("discount_id", "order_id");

-- AddForeignKey
ALTER TABLE "shop_discounts" ADD CONSTRAINT "shop_discounts_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_discount_redemptions" ADD CONSTRAINT "shop_discount_redemptions_discount_id_fkey" FOREIGN KEY ("discount_id") REFERENCES "shop_discounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RLS。匿名キーからは一切触れないようにする。
-- ⚠️ shop_discount_redemptions には member_id が入る＝誰が何を買ったかが読めてしまう。
ALTER TABLE "shop_discounts" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "shop_discounts" FROM anon, authenticated;
ALTER TABLE "shop_discount_redemptions" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "shop_discount_redemptions" FROM anon, authenticated;
