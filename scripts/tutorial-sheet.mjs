// Pictures of a tutorial without the game, from the running dev server:
//   node scripts/tutorial-sheet.mjs "id=bombfblock" out.jpg
//   node scripts/tutorial-sheet.mjs "id=bombfblock&step=2&t=1.5" out.jpg
// More than one: node scripts/tutorial-sheet.mjs "id=a" a.jpg "id=b" b.jpg
// What can be asked for: src/tutorials/preview.ts. Another port: SHEET_PORT=5173.
import { chromium } from '@playwright/test';

const jobs = process.argv.slice(2);
const root = `http://127.0.0.1:${process.env.SHEET_PORT ?? 5290}/src/tutorials/preview.html`;
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('ERROR', e.stack ?? String(e)));
  page.on('console', (m) => m.type() === 'error' && console.log(m.text()));
  for (let i = 0; i < jobs.length; i += 2) {
    await page.goto(`${root}?${jobs[i]}`);
    await page.waitForFunction(() => document.title === 'ready', undefined, {
      timeout: 60_000,
    });
    await page
      .locator('canvas')
      .screenshot({ path: jobs[i + 1], type: 'jpeg', quality: 88 });
    console.log(jobs[i + 1]);
  }
} finally {
  await browser.close();
}
