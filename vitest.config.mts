/**
 * vitest の設定。2026-12-01。
 *
 * ⚠️⚠️ **これが無いと `@/` を読んでいるファイルをテストできなかった。**
 *    そのため「純粋なロジックは `@/` を import しないファイルに置く」という
 *    回避策を取ってきた（CLAUDE.md の落とし穴に記載）。
 *    公開の必須条件（offering-publish.ts）のように、既存の `@/` 依存があって
 *    かつ**間違えると案件が1件も公開できなくなる**ロジックはテストしたいので、
 *    別名解決だけ足した。
 *
 * ⚠️ **別名が通るようになっても、DBに触るファイルをテストに持ち込まないこと。**
 *    `@/lib/db` を読むファイルを import すると、テストが本番DBへ繋ぎにいく。
 *    ロジックとDBアクセスを分ける方針そのものは変えていない。
 */
import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
});
