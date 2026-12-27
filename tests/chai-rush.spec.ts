import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { goToPlace, startCard, startNewGame } from './helpers';

// Chai rush with its hands: from the milk to the glass on the ledge, keys
// faster than the hands, and nothing left behind. The pictures are for a look
// at the signs, the pans and the bread; they are not compared.

const state = async (page: Page) =>
  (await page.getByTestId('minigame-hud').getAttribute('data-state')) ?? '';
const part = async (page: Page, i: number) => (await state(page)).split('|')[i];

test('chai rush: cook, pour and serve at two sizes', async ({ page }, info) => {
  test.setTimeout(300_000);
  await page.routeWebSocket(/.*/, () => {});
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const picture = async (name: string) =>
    info.attach(name, {
      body: await page.screenshot(),
      contentType: 'image/png',
    });

  await page.setViewportSize({ width: 1280, height: 720 });
  await startNewGame(page);
  await goToPlace(page, 'space:F-G-CAFE');
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  await phone.getByTestId('play-chairush-calm').click();
  await startCard(page);
  await expect.poll(() => part(page, 0), { timeout: 40_000 }).toBe('morning');
  await page.keyboard.press('Digit1');
  await expect.poll(() => part(page, 0)).toBe('open');
  await picture('empty');

  // Faster than any hand: all of them count.
  for (const k of ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyD'])
    await page.keyboard.press(k);
  await expect.poll(() => part(page, 5)).toBe('drink');
  expect(await part(page, 6)).toBe('raw,cold');
  await expect
    .poll(() => part(page, 6), { timeout: 30_000 })
    .toBe('ready,cold');
  await picture('boils');
  await page.keyboard.press('KeyR');
  await expect.poll(() => part(page, 5)).toBe('drink+chai+chai');
  await picture('pouring');

  // Monday: everybody wants chai or a cold drink, and both are there.
  await expect
    .poll(async () => (await part(page, 7)) ?? '', { timeout: 60_000 })
    .toMatch(/waiting/);
  const guest = (await part(page, 7))!
    .split(',')
    .find((g) => g.includes('waiting'))!;
  const before = await part(page, 5);
  await page.keyboard.press(`Digit${Number(guest[0]) + 1}`);
  await expect.poll(() => part(page, 5)).not.toBe(before);
  await picture('serving');
  await page.waitForTimeout(1300);
  await picture('sip');

  // Bread: dough, golden, forgotten.
  await page.keyboard.press('KeyS');
  await page.waitForTimeout(700);
  await picture('dough');
  await page.waitForTimeout(3300);
  await page.keyboard.press('KeyS');
  await page.waitForTimeout(700);
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.waitForTimeout(500);
  await picture('golden-4x3');
  await expect(page.getByTestId('minigame-hud')).toContainText(/burns/, {
    timeout: 30_000,
  });
  await picture('burnt-4x3');
  await page.keyboard.press('KeyX');
  await expect(page.getByTestId('minigame-hud')).toContainText(/Away with/);

  // The limit inside buildings.
  expect(
    Number(await page.getByTestId('draw-calls').textContent()),
  ).toBeLessThanOrEqual(250);

  await page.keyboard.press('Escape');
  await page.getByTestId('esc-leave').click();
  await expect(page.getByTestId('mg-last')).toHaveText('chairush:exited');
  await expect(page.getByTestId('mg-leaks')).toHaveText(
    'bodies 0 colliders 0 objects 0',
  );
  expect(errors).toEqual([]);
});
