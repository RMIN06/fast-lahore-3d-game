import { defineConfig } from 'vitest/config';

// 2 minutes: some tests play whole games or days, and a laptop may be busy.
export default defineConfig({
  test: { include: ['src/**/*.test.ts'], testTimeout: 120_000 },
});
