import { expect, test } from '@playwright/test';
import { toMenu, waitForGame } from './helpers';

test('any colour, a print and an own picture: kept here, seen on the phone, sent nowhere', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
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
  expect(size).toEqual([206, 256]);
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

test('the figure takes after an own picture, and only colours of it are kept', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await toMenu(page);
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByLabel('Roll number *').fill('00L-0000');
  await page.getByLabel('Department *').selectOption('cs');
  // An invented face, painted here: dark skin, brown hair, a green shirt.
  const drawn = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 412;
    canvas.height = 512;
    const pen = canvas.getContext('2d')!;
    const oval = (c: string, x: number, y: number, a: number, b: number) => {
      pen.fillStyle = c;
      pen.beginPath();
      pen.ellipse(x, y, a, b, 0, 0, Math.PI * 2);
      pen.fill();
    };
    pen.fillStyle = '#7f98a8';
    pen.fillRect(0, 0, 412, 512);
    oval('#3a2418', 208, 196, 83, 103);
    pen.fillStyle = '#7d5034';
    pen.fillRect(176, 220, 64, 140);
    pen.fillStyle = '#1d6b45';
    pen.fillRect(38, 344, 340, 168);
    oval('#7d5034', 208, 220, 68, 92);
    oval('#1a120e', 182, 204, 12, 6);
    oval('#1a120e', 234, 204, 12, 6);
    return canvas.toDataURL('image/png').split(',')[1]!;
  });
  await page.locator('input[type="file"]').setInputFiles({
    name: 'me.png',
    mimeType: 'image/png',
    buffer: Buffer.from(drawn, 'base64'),
  });
  await expect(page.getByText('Your figure takes after it.')).toBeVisible();
  await page.getByRole('tab', { name: 'Face' }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/wardrobe-face.png' });
  await page.getByRole('button', { name: 'Start' }).click();
  await waitForGame(page);
  const avatar = await page.evaluate(async () => {
    const { useAppStore } = (await import(
      '/src/state/app-store.ts' as string
    )) as {
      useAppStore: { getState(): { profile?: { avatar: unknown } } };
    };
    return useAppStore.getState().profile?.avatar;
  });
  expect(avatar).toMatchObject({
    hair: 'short',
    skinTone: '#7a4e33',
    wear: {
      tone: expect.stringMatching(/^#[67]/) as unknown,
      hair: expect.stringMatching(/^#[34]/) as unknown,
    },
  });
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
