import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { goToPlace, startNewGame } from './helpers';

test.use({ viewport: { width: 1280, height: 720 } });

const OUT = process.env.GROUP_PHOTO_OUT ?? 'test-results/group-photo';
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `${OUT}/gp-${name}.png` });
const phase = (page: Page, name: string, timeout = 25_000) =>
  expect(page.getByTestId('group-photo')).toHaveAttribute('data-phase', name, {
    timeout,
  });

async function setTime(page: Page, day: string, time: string) {
  await page.keyboard.press('KeyT');
  const panel = page.getByRole('dialog', { name: 'Time panel' });
  await panel.getByRole('combobox', { name: 'Day' }).selectOption(day);
  await panel.getByLabel('Time', { exact: true }).fill(time);
  await panel.getByRole('button', { name: 'Set time' }).click();
  await page.keyboard.press('KeyT');
}

/** The countdown, a picture at its end, and one while they laugh. */
async function take(page: Page, name: string, press = true) {
  await phase(page, 'ready');
  if (press) await page.keyboard.press('Enter');
  await phase(page, 'after');
  await shot(page, `${name}-after`);
}

const fps = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string>((done) => {
        let n = 0;
        const t = performance.now();
        const step = () => {
          n += 1;
          const spent = performance.now() - t;
          if (spent < 4000) requestAnimationFrame(step);
          else done(((n * 1000) / spent).toFixed(1));
        };
        requestAnimationFrame(step);
      }),
  );

test('A whole group photo in the garden', async ({ page }) => {
  test.setTimeout(360_000);
  const errors: string[] = [];
  const loaded: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('request', (r) => loaded.push(r.url()));
  await startNewGame(page, { graphics: 'medium' });
  await page.getByRole('checkbox', { name: 'Labels' }).uncheck();
  // Nobody before their time, and nothing of it is loaded.
  await setTime(page, 'Sat', '06:00');
  await goToPlace(page, 'area:fountain-1');
  await page.waitForTimeout(2500);
  expect(await page.evaluate(() => Boolean(window.__groupPhoto))).toBe(false);
  expect(loaded.some((u) => /acts-photo\.glb/.test(u))).toBe(false);

  // The same place with and without them; other jobs slow both down alike.
  await setTime(page, 'Sat', '07:40');
  await page.waitForTimeout(3000);
  console.log(
    `group photo: ${await fps(page)} FPS at the fountain without them`,
  );
  await setTime(page, 'Sat', '10:00');
  await page.waitForFunction(
    () => window.__groupPhoto?.report().every((p) => p.ready),
    undefined,
    { timeout: 40_000 },
  );
  await page.evaluate(() => window.__groupPhoto!.visit(7));
  await page.waitForTimeout(2500);
  await shot(page, '1-call');
  console.log(`group photo: ${await fps(page)} FPS while they call`);
  await page.evaluate(() => window.__groupPhoto!.visit());
  await expect(page.locator('.interact-prompt')).toContainText(
    'Take their photo',
  );
  await page.keyboard.press('KeyE');
  await phase(page, 'gather');
  await expect(page.getByTestId('camera-view')).toBeVisible();
  await page.waitForTimeout(1900);
  await shot(page, '2-gather');

  // Smile, victory, arms round shoulders, two in front, the funny one, the jump.
  for (const [i, name] of [
    'smile',
    'victory',
    'friends',
    'front',
    'funny',
    'jump',
  ].entries()) {
    await expect(page.getByTestId('group-photo')).toHaveAttribute(
      'data-pose',
      name,
      { timeout: 20_000 },
    );
    await take(page, `${3 + i}-${name}`);
  }
  await phase(page, 'ready');
  await page.keyboard.press('KeyE');
  const look = page.getByTestId('group-photo-look');
  await expect(look).toBeVisible();
  await expect(page.getByTestId('group-photo-print')).toBeVisible();
  await page.waitForTimeout(3500);
  await shot(page, '9-look');
  // The prints themselves, for a closer look.
  const prints = await page.evaluate(
    () =>
      new Promise<string[]>((done, fail) => {
        const ask = indexedDB.open('fast-lahore.photos', 1);
        ask.onerror = () => fail(new Error('no album'));
        ask.onsuccess = () => {
          const all = ask.result
            .transaction('photos')
            .objectStore('photos')
            .getAll();
          all.onsuccess = () =>
            void Promise.all(
              (all.result as { at: number; picture: Blob }[])
                .sort((a, b) => a.at - b.at)
                .map(
                  (p) =>
                    new Promise<string>((ok) => {
                      const r = new FileReader();
                      r.onload = () => ok(r.result as string);
                      r.readAsDataURL(p.picture);
                    }),
                ),
            ).then(done, fail);
        };
      }),
  );
  expect(prints).toHaveLength(6);
  if (process.env.GROUP_PHOTO_OUT) {
    const { writeFileSync } = await import('node:fs');
    prints.forEach((p, i) =>
      writeFileSync(
        `${OUT}/gp-photo-${i + 1}.jpg`,
        Buffer.from(p.split(',')[1]!, 'base64'),
      ),
    );
  }
  const save = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Save the print' }).click();
  const file = await save;
  expect(file.suggestedFilename()).toMatch(/^group-photo-.*\.jpg$/);
  await file.saveAs(`${OUT}/gp-print.jpg`);

  // The player stands in the group, a friend takes it.
  await page.keyboard.press('Digit1');
  await expect(page.getByTestId('group-photo')).toHaveAttribute(
    'data-way',
    'swap',
  );
  await take(page, '10-with-me', false);
  await expect(look).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1500);
  await page.keyboard.press('Digit2');
  await expect(page.getByTestId('group-photo')).toHaveAttribute(
    'data-way',
    'selfie',
  );
  await take(page, '11-selfie');
  console.log(`group photo: ${await fps(page)} FPS in the selfie`);
  await page.keyboard.press('KeyE');
  await expect(look).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press('Digit4');
  await expect(look).toBeHidden();
  await page.waitForTimeout(1200);
  await shot(page, '12-thanks');
  // One walks on as before.
  await expect(page.getByTestId('camera-view')).toBeHidden();
  await expect(page.getByTestId('player-mode')).toHaveText('first');
  const z = page.getByTestId('player-z');
  const before = await z.textContent();
  await page.keyboard.down('KeyS');
  await page.waitForTimeout(900);
  await page.keyboard.up('KeyS');
  expect(await z.textContent()).not.toBe(before);
  expect(errors).toEqual([]);
});
