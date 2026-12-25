// Draws the pictures of the photo hunt from the game's own world (no photographs):
//   node scripts/photo-hunt.mjs [port of a dev server, 5173] [id ...]
// Places and directions come from data/details/photo-hunt.json.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

const [port = '5173', ...only] = process.argv.slice(2);
const folder = 'public/games/photo-hunt';
mkdirSync(folder, { recursive: true });
const stop = setTimeout(() => {
  console.error('time limit');
  process.exit(1);
}, 280_000);
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
page.on('pageerror', (e) => console.log('pageerror', String(e).slice(0, 400)));
await page.route('**/title-capture.html', (route) =>
  route.fulfill({
    contentType: 'text/html',
    body: '<body style="margin:0"><script type="module" src="/src/ui/title/capture-page.ts"></script>',
  }),
);
await page.goto(`http://127.0.0.1:${port}/title-capture.html`);
await page.waitForFunction(() => document.title === 'ready', null, {
  timeout: 120_000,
});
const ids = await page.evaluate(async () => {
  const { photoHunt } = await import('/src/minigames/world/photo/spots.ts');
  return photoHunt.spots.map((s) => s.id);
});
for (const id of ids.filter((i) => !only.length || only.includes(i))) {
  const url = await page.evaluate(async (which) => {
    const spots = await import('/src/minigames/world/photo/spots.ts');
    const rules = await import('/src/minigames/world/photo/rules.ts');
    const { loadCampus } = await import('/src/world/campus-loader.ts');
    const { default: json } = await import('/data/campus.json');
    const { campus } = loadCampus(json, { mode: 'site-plan' });
    const s = spots.spotsOf(campus).find((o) => o.id === which);
    const [x, ground, z] = s.at,
      eye = ground + spots.EYE,
      far = 20 * Math.cos(s.pitch);
    const [big] = window.drawShot({
      cam: [
        x,
        eye,
        z,
        x - Math.sin(s.yaw) * far,
        eye + 20 * Math.sin(s.pitch),
        z - Math.cos(s.yaw) * far,
      ],
      minutes: spots.photoHunt.minutes,
      fov: rules.pictureLens(s.zoom),
      width: 1080,
      height: 720,
    });
    // Drawn large and made small: smooth edges.
    const image = await createImageBitmap(await (await fetch(big)).blob());
    const canvas = document.createElement('canvas');
    canvas.width = 540;
    canvas.height = 360;
    const g = canvas.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(image, 0, 0, 540, 360);
    return canvas.toDataURL('image/webp', 0.8);
  }, id);
  const bytes = Buffer.from(url.split(',')[1], 'base64');
  writeFileSync(`${folder}/${id}.webp`, bytes);
  console.log(id, Math.round(bytes.length / 1024), 'KB');
}
clearTimeout(stop);
process.exit(0); // closing a browser that still holds the world takes ten seconds
