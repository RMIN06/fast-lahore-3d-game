// Draws the title picture again after the campus changed (dev server on port 5173):
//   node src/ui/title/capture.mjs <folder> '{"name":"a","cam":[x,y,z,tx,ty,tz],"minutes":440,"fov":45,"width":1920,"height":1080,"depth":true}' ...
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';

const [folder, ...shots] = process.argv.slice(2);
const start = Date.now();
const stop = setTimeout(() => {
  console.log('time limit');
  process.exit(1);
}, 100_000);
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
page.on('pageerror', (e) => console.log('pageerror', String(e).slice(0, 400)));
page.on(
  'console',
  (m) => m.type() === 'error' && console.log(m.text().slice(0, 400)),
);
await page.route('**/title-capture.html', (route) =>
  route.fulfill({
    contentType: 'text/html',
    body: '<body style="margin:0"><script type="module" src="/src/ui/title/capture-page.ts"></script>',
  }),
);
await page.goto('http://localhost:5173/title-capture.html');
await page.waitForFunction(() => document.title === 'ready', null, {
  timeout: 80_000,
});
console.log('world ready', Date.now() - start, 'ms');
for (const text of shots) {
  const shot = JSON.parse(text);
  const images = await page.evaluate((s) => window.drawShot(s), shot);
  images.forEach((url, i) =>
    writeFileSync(
      `${folder}/${shot.name}${i ? '-depth' : ''}.png`,
      Buffer.from(url.split(',')[1], 'base64'),
    ),
  );
  console.log(shot.name, Date.now() - start, 'ms');
}
clearTimeout(stop);
process.exit(0); // closing a browser that still holds the world takes ten seconds
