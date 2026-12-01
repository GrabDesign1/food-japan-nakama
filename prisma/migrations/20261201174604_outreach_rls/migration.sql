-- ⚠️⚠️ 新しい表は必ず RLS を有効にし、anon / authenticated から権限を剥がす。
--    （付け忘れが過去に2回あった。サーバー側は service role で触るので影響しない）
-- ⚠️ この2つの表には**会員ではない人のメールアドレスが数千件**入る。
--    ブラウザから直接引けてしまうと名簿がそのまま漏れる。
ALTER TABLE "outreaches" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "outreaches" FROM anon, authenticated;

ALTER TABLE "outreach_recipients" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "outreach_recipients" FROM anon, authenticated;
