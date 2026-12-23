// Screenshot of the world viewer or the game (dev server must run on port 5173):
//   node scripts/shot.mjs out.png "parts=north,block-A&q=medium&cam=2,1.7,3,15,4,50" [width height]
//   node scripts/shot.mjs out.png /some/page?query
import { chromium } from '@playwright/test';

const [out, query = '', w = '1100', h = '640'] = process.argv.slice(2);
const url =
  'http://localhost:5173' +
  (query.startsWith('/') ? query : `/lawns.html?${query}`);
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({
  viewport: { width: Number(w), height: Number(h) },
});
page.on(
  'console',
  (m) =>
    ['error', 'warning'].includes(m.type()) &&
    console.log(m.type(), m.text().slice(0, 300)),
);
page.on('pageerror', (e) => console.log('pageerror', String(e).slice(0, 500)));
await page.goto(url);
await page
  .waitForFunction(() => document.title === 'ready', null, { timeout: 90000 })
  .catch(() => console.log('not ready after 90 s'));
await page.waitForTimeout(1200);
console.log(
  (await page
    .locator('#stats')
    .textContent()
    .catch(() => '')) ?? '',
);
await page.screenshot({ path: out });
await browser.close();
