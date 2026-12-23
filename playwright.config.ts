import { defineConfig, devices } from '@playwright/test';

// E2E_PORT=5180 tests against `npm run dev:frozen`, which ignores file changes.
const url = `http://127.0.0.1:${process.env.E2E_PORT ?? 5173}`;

export default defineConfig({
  testDir: './tests',
  // The 30-minute soak (M14) runs only with npm run test:soak (SOAK=1).
  testIgnore: process.env.SOAK ? [] : ['**/soak.spec.ts'],
  // WebGL scenes render in software in headless Chromium; running them in
  // parallel starves each other of CPU and makes real-time tests time out.
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  use: {
    baseURL: url,
    trace: 'retain-on-failure',
    // Real graphics chip when there is one: the realistic campus is far too
    // slow in software. CI machines fall back to software by themselves.
    channel: 'chromium',
    launchOptions: {
      args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=default'],
    },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev -- --port 5173 --strictPort',
    url,
    reuseExistingServer: !process.env.CI,
  },
});
