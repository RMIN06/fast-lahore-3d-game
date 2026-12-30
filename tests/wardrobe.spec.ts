import { expect, test } from '@playwright/test';
import { toMenu, waitForGame } from './helpers';

test('any colour, a print and an own picture: kept here, seen on the phone, sent nowhere', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    // The face finder says as an error which part of it computes.
    if (m.type() === 'error' && !m.text().startsWith('INFO:'))
      errors.push(m.text());
  });
  const sent: string[] = [];
  page.on('request', (r) => {
    if (r.method() !== 'GET') sent.push(r.url());
  });
  await page.goto('/');
  await toMenu(page);
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByLabel('Roll number *').fill('00L-0000');
  await page.getByLabel('Department *').selectOption('cs');
  await page.getByRole('radio', { name: 'Female', exact: true }).check();
  await page.getByRole('radio', { name: 'Block print' }).check();
  await page.getByRole('button', { name: 'Outfit colour: any colour' }).click();
  const wheel = page.getByRole('slider', {
    name: 'Outfit colour: colour wheel',
  });
  const before = await wheel.getAttribute('aria-valuetext');
  await wheel.focus();
  await page.keyboard.press('ArrowRight');
  await expect(wheel).not.toHaveAttribute('aria-valuetext', before!);
  const colour = await wheel.getAttribute('aria-valuetext');
  await page.getByRole('tab', { name: 'Scarf' }).click();
  await page.getByRole('radio', { name: 'Dots' }).check();
  await page.getByRole('checkbox', { name: 'Sunglasses' }).check();

  const file = page.locator('input[type="file"]');
  await file.setInputFiles('package.json');
  await expect(page.getByRole('alert')).toContainText('JPG, PNG or WebP');
  await file.setInputFiles('public/games/cards/attendance.webp');
  const own = page.getByAltText('Your own picture');
  await expect(own).toBeVisible();
  const size = await own.evaluate((i: HTMLImageElement) => [
    i.naturalWidth,
    i.naturalHeight,
  ]);
  expect(size).toEqual([618, 768]);
  await expect(page.locator('.card__took')).toBeVisible();
  await page.screenshot({ path: 'test-results/wardrobe-card.png' });

  await page.getByRole('button', { name: 'Start' }).click();
  await waitForGame(page);
  const kept = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  expect(kept).toContain(colour!);
  await page.keyboard.press('KeyP');
  await expect(page.getByAltText('You', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/wardrobe-phone.png' });
  expect(sent).toEqual([]);

  // Taken away again: nothing of it stays.
  await page.evaluate(() => location.reload());
  await toMenu(page);
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByAltText('Your own picture')).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      localStorage.getItem('fast-lahore.own-picture.v1'),
    ),
  ).toBeNull();
  expect(errors).toEqual([]);
});

test('the figure has the face of an own picture, found and kept in this browser', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const outside: string[] = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (/^http/.test(url.protocol) && url.hostname !== 'localhost')
      if (url.hostname !== '127.0.0.1') outside.push(r.url());
    if (r.method() !== 'GET') outside.push(r.url());
  });
  const finder: string[] = [];
  page.on('request', (r) => {
    if (/face-finder.*task/.test(r.url())) finder.push(r.url());
  });
  await page.goto('/');
  await toMenu(page);
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByLabel('Roll number *').fill('00L-0000');
  await page.getByLabel('Department *').selectOption('cs');
  // Nobody pays for the finder who has no picture.
  expect(finder).toEqual([]);
  // Somebody without a face: said in words, and the figure stays as it is.
  await page
    .locator('input[type="file"]')
    .setInputFiles('public/favicon-180.png');
  await expect(page.getByText('No face found')).toBeVisible();
  // An invented man, drawn by the game itself (tests/fixtures).
  await page
    .locator('input[type="file"]')
    .setInputFiles('tests/fixtures/portrait.jpg');
  const wish = page.getByRole('checkbox', { name: 'My face on my figure' });
  await expect(wish).toBeChecked();
  const own = () =>
    page.evaluate(async () => {
      const { faces } = (await import(
        '/src/world/own-figure.ts' as string
      )) as { faces: { worn: number } };
      return faces.worn;
    });
  await expect.poll(own).toBe(1);
  // The hair of the picture is on the figure as well.
  expect(
    await page.evaluate(async () => {
      const { faces } = (await import(
        '/src/world/own-figure.ts' as string
      )) as { faces: { hair: boolean } };
      return faces.hair;
    }),
  ).toBe(true);
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/wardrobe-face.png' });
  await wish.uncheck();
  await expect.poll(own).toBe(0);
  await wish.check();
  await expect.poll(own).toBe(1);
  await page.getByRole('button', { name: 'Start' }).click();
  await waitForGame(page);
  await expect.poll(own).toBe(1);

  // The next time the place of the face is known, and the finder is not needed.
  finder.length = 0;
  await page.evaluate(() => location.reload());
  await toMenu(page);
  await page.getByRole('button', { name: /^Continue/ }).click();
  await waitForGame(page);
  await expect.poll(own).toBe(1);
  expect(finder).toEqual([]);
  expect(outside).toEqual([]);
});

test('the old figure stays until the body of the new one has arrived', async ({
  page,
}) => {
  test.setTimeout(240_000);
  let open!: () => void;
  const door = new Promise<void>((done) => (open = done));
  let asked = 0;
  await page.route('**/world/people/student_f*', async (route) => {
    asked += 1;
    await door;
    await route.continue();
  });
  await page.goto('/');
  await toMenu(page);
  await page.getByRole('button', { name: 'New game' }).click();
  // The middle of the figure: how much of it is a shirt as blue as the first one.
  const stage = page.getByRole('img', { name: 'Avatar preview' });
  const blue = async () => {
    const box = (await stage.boundingBox())!;
    const shot = await page.screenshot({
      clip: {
        x: box.x + box.width * 0.4,
        y: box.y + box.height * 0.3,
        width: box.width * 0.2,
        height: box.height * 0.15,
      },
    });
    return page.evaluate(async (data) => {
      const picture = await createImageBitmap(
        await (await fetch(`data:image/png;base64,${data}`)).blob(),
      );
      const canvas = new OffscreenCanvas(picture.width, picture.height);
      const pen = canvas.getContext('2d')!;
      pen.drawImage(picture, 0, 0);
      const p = pen.getImageData(0, 0, picture.width, picture.height).data;
      let n = 0;
      for (let i = 0; i < p.length; i += 4) if (p[i + 2]! > p[i]! * 1.5) n += 4;
      return n / p.length;
    }, shot.toString('base64'));
  };
  await expect.poll(blue, { timeout: 60_000 }).toBeGreaterThan(0.3);
  await page.getByRole('radio', { name: 'Female', exact: true }).check();
  await expect.poll(() => asked).toBeGreaterThan(0);
  await page.waitForTimeout(2500);
  expect(await blue()).toBeGreaterThan(0.3);
  await page.screenshot({ path: 'test-results/wardrobe-waits.png' });
  open();
  await page.waitForTimeout(5000);
  await page.screenshot({ path: 'test-results/wardrobe-arrived.png' });
});
