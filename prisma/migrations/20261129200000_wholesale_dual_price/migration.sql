-- 二重価格（小売＝マルシェ／卸）。2026-11-29。
-- ⚠️ すべて追加のみ。既存データに触る文は無い。
-- ⚠️ carts の一意制約を (member_id, shop_id) → (member_id, shop_id, mode) に広げる。
--    既存行はすべて mode='retail' になるので、重複は発生しない（広げる方向の変更）。

-- AlterTable
ALTER TABLE "offerings" ADD COLUMN     "ec_wholesale_price" INTEGER;

-- AlterTable
ALTER TABLE "members" ADD COLUMN     "wholesale_approved_at" TIMESTAMP(3),
ADD COLUMN     "wholesale_approved_by" TEXT;

-- AlterTable
ALTER TABLE "carts" ADD COLUMN     "mode" TEXT NOT NULL DEFAULT 'retail';

-- AlterTable
ALTER TABLE "shop_orders" ADD COLUMN     "mode" TEXT NOT NULL DEFAULT 'retail';

-- DropIndex / CreateIndex（一意制約を広げる）
-- ⚠️ 既存の一意制約を外してから張り直す。既存行は mode='retail' で揃うため衝突しない。
DROP INDEX "carts_member_id_shop_id_key";
CREATE UNIQUE INDEX "carts_member_id_shop_id_mode_key" ON "carts"("member_id", "shop_id", "mode");
