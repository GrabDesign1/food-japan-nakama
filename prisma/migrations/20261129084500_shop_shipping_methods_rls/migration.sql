-- 配送方法テーブルのRLS。2026-11-29。
-- 新テーブルは必ずRLSを有効化し、匿名キーで触れないようにする（CLAUDE.md の必須手順）。
-- ⚠️ ec_corporate_delivery_receipt / shop_shipping_methods のときに付け忘れた。
--    新しいテーブルを作ったら、同じマイグレーションでRLSまで書くこと。
-- アプリは Prisma が postgres ロールで直結するため、この REVOKE の影響を受けない。

ALTER TABLE "shop_shipping_methods" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "shop_shipping_methods" FROM anon, authenticated;
