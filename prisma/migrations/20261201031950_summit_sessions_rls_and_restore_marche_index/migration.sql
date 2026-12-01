-- CreateIndex
CREATE INDEX "offerings_ec_marche_category_idx" ON "offerings"("ec_marche_category");

-- ⚠️⚠️ 新しい表は必ず RLS を有効にし、anon / authenticated から権限を剥がす。
--    （付け忘れが過去に2回あった。サーバー側は service role で触るので影響しない）
ALTER TABLE "summit_sessions" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "summit_sessions" FROM anon, authenticated;
