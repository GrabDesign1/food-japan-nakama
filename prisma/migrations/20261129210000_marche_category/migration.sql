-- NAKAMAマルシェの売り場。2026-11-29。
-- ⚠️ 追加のみ。既存データに触る文は無い。
-- ⚠️ 台帳9分類（offerings.category）とは別の列。あちらは共創CRMの分類で、
--    食べ物が全部「食材・原料」に入ってしまい、消費者の買い物には使えない。

-- AlterTable
ALTER TABLE "offerings" ADD COLUMN     "ec_marche_category" TEXT;

-- CreateIndex
CREATE INDEX "offerings_ec_marche_category_idx" ON "offerings"("ec_marche_category");
