// The cards of the opening film: node scripts/build-opening-cards.mjs [port] [id,id]
// Needs the dev server. Writes public/intro/*.webp and src/opening/cards.json.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const [port = '5173', only] = process.argv.slice(2),
  SHEET = 'src/opening/cards.json';
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'],
});
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('PAGE', e.message));
  page.on(
    'console',
    (m) => m.type() === 'error' && console.log(m.text().slice(0, 300)),
  );
  await page.goto(`http://127.0.0.1:${port}/src/dev/opening/cards.html`, {
    waitUntil: 'commit',
    timeout: 90_000,
  });
  await page.waitForFunction(() => document.title === 'ready', undefined, {
    timeout: 120_000,
  });
  const sheet = only ? JSON.parse(readFileSync(SHEET, 'utf8')) : {};
  mkdirSync('public/intro', { recursive: true });
  let all = 0;
  const keep = ({ data, at, size }, name) => {
    const bytes = Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'),
      file = `intro/${name}.webp`;
    writeFileSync(`public/${file}`, bytes);
    all += bytes.length;
    const round = (v) => v.map((x) => Math.round(x * 100) / 100);
    return { file, at: round(at), size: round(size) };
  };
  for (const id of only?.split(',') ??
    (await page.evaluate(() => window.cards))) {
    const card = await page.evaluate((x) => window.card(x), id);
    sheet[id] = {
      ...keep(card, id),
      ...(card.mouth ? { mouth: keep(card.mouth, `${id}-open`) } : {}),
    };
    console.log(
      id,
      sheet[id].size.join(' x '),
      card.mouth ? 'mouth' : 'NO MOUTH',
    );
  }
  writeFileSync(SHEET, `${JSON.stringify(sheet, null, 2)}\n`);
  console.log(`${(all / 1000).toFixed(0)} KB`);
} finally {
  await browser.close();
}
