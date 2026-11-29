-- EC（2026-11-29）で追加した7テーブルのRLS。
-- 新テーブルは必ずRLSを有効化し、匿名キーで触れないようにする（CLAUDE.md の必須手順）。
--
-- ⚠️ 特に "shop_orders" は**買い手の氏名・住所・電話**を持つ。漏れると個人情報の事故になる。
-- ⚠️ "shops" は出店者の特商法表記（代表者名・住所・電話）を持つ。公開ページでは
--    サーバー側で必要な列だけを選んで出す。テーブルごと読ませない。
-- アプリは Prisma が postgres ロールで直結するため、この REVOKE の影響を受けない。

ALTER TABLE "fee_plans"            ENABLE ROW LEVEL SECURITY;
ALTER TABLE "shops"                ENABLE ROW LEVEL SECURITY;
ALTER TABLE "shop_shipping_rates"  ENABLE ROW LEVEL SECURITY;
ALTER TABLE "carts"                ENABLE ROW LEVEL SECURITY;
ALTER TABLE "cart_items"           ENABLE ROW LEVEL SECURITY;
ALTER TABLE "shop_orders"          ENABLE ROW LEVEL SECURITY;
ALTER TABLE "shop_order_items"     ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "fee_plans"           FROM anon, authenticated;
REVOKE ALL ON TABLE "shops"               FROM anon, authenticated;
REVOKE ALL ON TABLE "shop_shipping_rates" FROM anon, authenticated;
REVOKE ALL ON TABLE "carts"               FROM anon, authenticated;
REVOKE ALL ON TABLE "cart_items"          FROM anon, authenticated;
REVOKE ALL ON TABLE "shop_orders"         FROM anon, authenticated;
REVOKE ALL ON TABLE "shop_order_items"    FROM anon, authenticated;
