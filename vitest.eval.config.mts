import { defineConfig } from 'vitest/config';

// 評測連真實資料庫、會呼叫 Gemini（花額度），跟 pnpm test 分開：pnpm eval
process.loadEnvFile('.env.local');

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    include: ['eval/**/*.eval.ts'],
    environment: 'node',
    testTimeout: 30 * 60 * 1000,
    fileParallelism: false,
  },
});
