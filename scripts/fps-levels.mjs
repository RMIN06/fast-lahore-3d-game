// Real frame rate of every picture level in busy places (dev server needed):
//   PORT=5173 node scripts/fps-levels.mjs [levels, e.g. low,high] [folder for pictures]
import { chromium } from '@playwright/test';

const levels = (process.argv[2] || 'smooth,low,medium,high,ultra').split(',');
const out = process.argv[3];
const PLACES = {
  'gate-5': [0, 4, 180],
  courtyard: [22, 82, 180],
  cafe: [-20, 50, 120],
};
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
page.on('pageerror', (e) => console.log('pageerror', String(e).slice(0, 300)));
page.on(
  'console',
  (m) => m.type() === 'error' && console.log('error', m.text().slice(0, 300)),
);
await page.addInitScript(() =>
  localStorage.setItem(
    'fast-lahore.settings.v1',
    JSON.stringify({ graphics: 'low', volume: 0, clock: 'fast' }),
  ),
);
await page.goto(`http://127.0.0.1:${process.env.PORT ?? 5173}/`);
await page.getByTestId('first-picture').click();
await page.getByRole('button', { name: 'New game' }).click();
await page.getByLabel('Roll number *').fill('23L-1234');
await page.getByLabel('Department *').selectOption('cs');
const started = Date.now();
await page.getByRole('button', { name: 'Start' }).click();
await page
  .getByTestId('load-ms')
  .waitFor({ state: 'attached', timeout: 60000 });
console.log(`playable after ${((Date.now() - started) / 1000).toFixed(1)} s`);
for (const level of levels) {
  for (const [name, [x, z, deg]] of Object.entries(PLACES)) {
    const r = await page.evaluate(
      async ([graphics, x, z, yaw]) => {
        const { useAppStore } = await import('/src/state/app-store.ts');
        const { usePlayerStore } = await import('/src/state/player-store.ts');
        useAppStore.getState().setSettings({ graphics });
        usePlayerStore
          .getState()
          .requestTeleport({ position: [x, 0.5, z], yaw });
        const frames = [];
        let last = performance.now();
        const end = last + 4500;
        while (last < end) {
          await new Promise(requestAnimationFrame);
          const now = performance.now();
          if (now > end - 3000) frames.push(now - last);
          last = now;
        }
        frames.sort((a, b) => a - b);
        const at = (q) => frames[Math.floor(frames.length * q)];
        return {
          fps: (1000 * frames.length) / frames.reduce((a, b) => a + b, 0),
          worst5: 1000 / at(0.95),
        };
      },
      [level, x, z, (deg * Math.PI) / 180],
    );
    console.log(
      `${level.padEnd(7)} ${name.padEnd(10)} ${r.fps.toFixed(0)} FPS, slowest 5% ${r.worst5.toFixed(0)}`,
    );
    if (out)
      await page
        .screenshot({ path: `${out}/${level}-${name}.png`, timeout: 12000 })
        .catch(() => console.log('no picture'));
  }
}
if (out) {
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/settings.png` });
  await page.getByText('Fine-tune the picture').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/settings-fine.png` });
}
process.exit(0);
