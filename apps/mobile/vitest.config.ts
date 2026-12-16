import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    coverage: { provider: 'v8', include: ['src/sync/**/*.ts'], exclude: ['src/**/*.test.ts', 'src/sync/sqlite.ts', 'src/sync/db.ts', 'src/sync/db.web.ts'], thresholds: { lines: 90, functions: 90, branches: 90, statements: 90 } },
  },
});
