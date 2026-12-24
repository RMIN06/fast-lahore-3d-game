import { defineConfig } from 'vitest/config';

// 30 s: some tests play whole games or days, and a laptop may be busy.
export default defineConfig({
  test: { include: ['src/**/*.test.ts'], testTimeout: 30_000 },
});
