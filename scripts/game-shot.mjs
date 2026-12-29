// Screenshots of the real game (dev server on port 5173):
//   node scripts/game-shot.mjs <out folder> <name>@<place>@<minutes> ...
// place = "x,z,yaw" or "x,z,yaw,y" (metres, degrees; y = height of the feet) or a dev-overlay target (gate:gate-5, area:..., space:...). minutes = time of day.
// Add GRAPHICS=low|medium|high|auto, KEYS="KeyV" (pressed before each shot), WAIT=ms.
import { chromium } from '@playwright/test';

const [out, ...shots] = process.argv.slice(2);
setTimeout(() => {
  console.log('time limit');
  process.exit(1);
}, 58000);
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on(
  'console',
  (m) =>
    ['error', 'warning'].includes(m.type()) &&
    console.log(m.type(), m.text().slice(0, 300)),
);
page.on('pageerror', (e) => console.log('pageerror', String(e).slice(0, 500)));
await page.addInitScript(
  (g) =>
    localStorage.setItem(
      'fast-lahore.settings.v1',
      JSON.stringify({ graphics: g, volume: 0, clock: 'fast' }),
    ),
  process.env.GRAPHICS ?? 'medium',
);
await page.goto(`http://localhost:${process.env.PORT ?? 5180}/`);
await page.getByTestId('first-picture').click();
await page.getByRole('button', { name: 'New game' }).click();
await page.getByLabel('Roll number *').fill('23L-1234');
await page.getByLabel('Department *').selectOption('cs');
await page.getByRole('button', { name: 'Start' }).click();
await page
  .getByTestId('load-ms')
  .waitFor({ state: 'attached', timeout: 60000 })
  .catch(() => console.log('still loading after 60 s'));
if (!process.env.DEV)
  await page.addStyleTag({ content: '.dev-overlay { opacity: 0 }' }); // set DEV=1 to show it (HIDE the overlay otherwise)
console.log(
  'load ms',
  await page
    .getByTestId('load-ms')
    .textContent()
    .catch(() => '?'),
);
for (const shot of shots) {
  const [name, place, minutes] = shot.split('@');
  await page.evaluate(
    async ([p, m]) => {
      const { useClockStore } = await import('/src/state/clock-store.ts');
      const { usePlayerStore } = await import('/src/state/player-store.ts');
      const { taskTeleport } = await import('/src/dev/task-teleport.ts');
      // minutes, or minutes/day (0 = Monday, 4 = Friday)
      const [time, day] = (m ?? '').split('/').map(Number);
      if (m) useClockStore.getState().setTime(time, day);
      // "x,z,yaw" in metres and degrees, or a dev-overlay target such as area:lawns-central.
      const [x, z, yaw, y] = p.split(',').map(Number);
      const to = Number.isFinite(x)
        ? { position: [x, y || 0.5, z], yaw: ((yaw || 0) * Math.PI) / 180 }
        : taskTeleport(p);
      if (to) usePlayerStore.getState().requestTeleport(to);
      else console.warn('unknown place', p);
    },
    [place, minutes],
  );
  await page.waitForTimeout(Number(process.env.WAIT ?? 2500));
  for (const key of (process.env.KEYS ?? '').split(',').filter(Boolean))
    await page.keyboard.press(key);
  await page
    .screenshot({ path: `${out}/${name}.png`, timeout: 12000 })
    .catch((e) => console.log('no shot', String(e).slice(0, 90)));
  const read = (id) =>
    page
      .getByTestId(id)
      .textContent()
      .catch(() => '?');
  console.log(
    name,
    'fps',
    await read('fps'),
    'calls',
    await read('draw-calls'),
    'tris',
    await read('triangles'),
  );
}
process.exit(0); // closing the browser can hang while the game renders
