// The built game as if it were live, two browsers, the real room server.
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
const LIVE = 'https://fast-lahore-3d-game.vercel.app';
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' };
const b = await chromium.launch({ channel: 'chromium', args: ['--ignore-gpu-blocklist'] });
const out = process.argv[2];
const t0 = Date.now();
const say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1), ...a);
const shot = (p, f) => p.screenshot({ path: out + f, timeout: 90000 }).catch(() => say('no picture', f));
async function player(name, query = '') {
  const c = await b.newContext({ viewport: { width: 1000, height: 600 } });
  await c.route(LIVE + '/**', async (r) => {
    const { pathname } = new URL(r.request().url());
    try {
      const body = await readFile(join('dist', pathname === '/' ? 'index.html' : decodeURIComponent(pathname)));
      await r.fulfill({ body, contentType: TYPE[extname(pathname) || '.html'] ?? 'application/octet-stream' });
    } catch { await r.fulfill({ status: 404, body: '' }); }
  });
  await c.addInitScript(() => localStorage.setItem('fast-lahore.settings.v1', JSON.stringify({ graphics: 'low', clock: 'fast', volume: 0 })));
  const p = await c.newPage();
  p.setDefaultTimeout(120000);
  const bad = [];
  p.on('pageerror', (e) => bad.push(e.message));
  p.on('console', (m) => m.type() === 'error' && bad.push(m.text().slice(0, 200)));
  p.on('websocket', (w) => { say(name, 'line', w.url().replace(/room\/.*/, 'room/…')); w.on('close', () => say(name, 'line closed')); });
  await p.goto(LIVE + '/' + query);
  await p.getByRole('button', { name: 'New game' }).click();
  await p.getByLabel('Roll number *').fill('23L-1234');
  await p.getByLabel('Department *').selectOption('cs');
  await p.getByRole('button', { name: /Enter|Start/ }).first().click();
  await p.waitForTimeout(12000);
  return { p, bad, name };
}
try {
  const a = await player('A');
  await a.p.keyboard.press('KeyO');
  const pa = a.p.getByTestId('friends-panel');
  await pa.getByLabel('Your name in the room').fill('Player One');
  await pa.locator('.friends__part button.primary').last().click();
  const code = (await a.p.getByTestId('room-code').textContent({ timeout: 120000 })).trim();
  say('room made', code.length, 'letters');
  const c = await player('B');
  await c.p.keyboard.press('KeyO');
  const pc = c.p.getByTestId('friends-panel');
  await pc.getByLabel('Your name in the room').fill('Player Two');
  await pc.getByLabel('Room code').fill(code);
  await pc.getByRole('button', { name: 'Join', exact: true }).click();
  await c.p.getByTestId('friend').filter({ hasText: 'Player One' }).waitFor({ timeout: 120000 });
  await a.p.getByTestId('friend').filter({ hasText: 'Player Two' }).waitFor({ timeout: 120000 });
  say('both see each other in the list');
  await shot(c.p, '/mp-panel.jpg');
  await c.p.getByRole('button', { name: 'Close' }).click();
  await a.p.getByRole('button', { name: 'Close' }).click();
  await c.p.keyboard.down('KeyW'); await c.p.waitForTimeout(2500); await c.p.keyboard.up('KeyW');
  await a.p.waitForTimeout(2000);
  await shot(a.p, '/mp-a.jpg');
  await shot(c.p, '/mp-b.jpg');
  await c.p.close();
  await a.p.waitForTimeout(3000);
  for (const x of [a, c]) say(x.name, 'errors', x.bad.length, x.bad.slice(0, 4));
} catch (e) { say('FAILED', e.message.slice(0, 700)); let i = 0; for (const x of b.contexts()) for (const p of x.pages()) await shot(p, `/mp-fail${i++}.jpg`); }
await b.close();
