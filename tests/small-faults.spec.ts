import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { leaveByMenu, startCard, startNewGame } from './helpers';

// Small faults that were found while playing, so that they do not come back.

const overlay = (page: Page) =>
  page.evaluate(async () => {
    const path = '/src/state/app-store.ts';
    const { useAppStore } = await import(/* @vite-ignore */ path);
    return useAppStore.getState().overlay as string | null;
  });
const locked = (page: Page) =>
  page.evaluate(() => Boolean(document.pointerLockElement));
/** What Esc does while the browser holds the mouse: the page gets no key, only this. */
const escWithMouse = (page: Page) =>
  page.evaluate(() => document.exitPointerLock());
const clickPicture = async (page: Page) => {
  // Refused for a moment after the mouse was given back.
  await expect(async () => {
    await page
      .locator('canvas')
      .first()
      .click({ position: { x: 500, y: 260 } });
    expect(await locked(page)).toBe(true);
  }).toPass({ timeout: 15_000 });
};
const goTo = async (page: Page, target: string) => {
  await page.getByLabel('Task target').fill(target);
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  await page.waitForTimeout(700);
};

test('Esc needs one press, and no menu opens over a game', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startNewGame(page);

  await test.step('walking: one Esc opens the menu, one closes it', async () => {
    await clickPicture(page);
    await escWithMouse(page);
    await expect.poll(() => overlay(page)).toBe('pause');
    // Some browsers report one press as key and lost mouse: a key at once is the same one.
    await page.waitForTimeout(400);
    await page.keyboard.press('Escape');
    await expect.poll(() => overlay(page)).toBeNull();
    await page.waitForTimeout(400);
    expect(await overlay(page)).toBeNull();
  });

  await test.step('a menu key gives the mouse back without the pause menu', async () => {
    await clickPicture(page);
    await page.keyboard.press('KeyM');
    await expect.poll(() => locked(page)).toBe(false);
    await page.waitForTimeout(400);
    expect(await overlay(page)).toBe('map');
    await page.keyboard.press('Escape');
    await expect.poll(() => overlay(page)).toBeNull();
  });

  await test.step('chess from the chooser after a click on the picture', async () => {
    await goTo(page, 'space:A-G-STUDENTCENTRE');
    await clickPicture(page);
    await page.evaluate(async () => {
      const load = (path: string) => import(/* @vite-ignore */ path);
      const { useMiniGameStore } = await load('/src/state/minigame-store.ts');
      useMiniGameStore.getState().start('chess', 'easy');
    });
    await expect(page.getByTestId('mg-id')).toHaveText('chess:easy');
    await startCard(page);
    await expect.poll(() => locked(page)).toBe(false);
    // The browser says yes to a click from before the game only now.
    await page.evaluate(async () => {
      await document.querySelector('canvas')!.requestPointerLock();
    });
    await expect.poll(() => locked(page)).toBe(false);
    await page.waitForTimeout(500);
    expect(await overlay(page)).toBeNull();
    await expect(page.getByTestId('minigame-hud')).toBeVisible();
    await leaveByMenu(page);
    await expect(page.getByTestId('minigame-hud')).toBeHidden();
    expect(await overlay(page)).toBeNull();
  });
  expect(errors).toEqual([]);
});

test('Esc in a torn photo is a small menu, and the prize comes once', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await startNewGame(page);
  const mystery = (act: 'begin' | 'finish') =>
    page.evaluate(async (what) => {
      const path = '/src/mystery/store.ts';
      const { useMysteryStore } = await import(/* @vite-ignore */ path);
      const now = () => useMysteryStore.getState();
      if (what === 'finish') return now().finish();
      now().start('story');
      for (let i = 0; i < 4; i += 1) now().solve();
    }, act);
  await mystery('begin');
  await expect(page.getByTestId('mystery-hud')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('mystery-esc')).toBeVisible();
  await page.keyboard.press('Digit1');
  await expect(page.getByTestId('mystery-esc')).toBeHidden();
  await expect(page.getByTestId('mystery-hud')).toBeVisible();
  await mystery('finish');
  const prize = page.getByTestId('mystery-prize');
  await expect(prize).toBeVisible({ timeout: 2_000 });
  await page.keyboard.press('Escape');
  await expect(prize).toBeHidden();
  await page.waitForTimeout(4_000);
  await expect(prize).toBeHidden();
  // The hunt was the last thing, so the app opens there.
  await page.keyboard.press('KeyP');
  const icon = page.getByTestId('open-mystery'),
    tab = page.getByTestId('mystery-tab-hunt');
  await expect(icon.or(tab).first()).toBeVisible({ timeout: 20_000 });
  if (await icon.isVisible()) await icon.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
});

test('the Arabic typeface comes after a first download that failed', async ({
  page,
}) => {
  test.setTimeout(180_000);
  let asked = 0;
  await page.route('**/amiri-quran*.woff*', (route) => {
    // The development server also sends the address of the file as a script.
    if (route.request().resourceType() !== 'font') return route.continue();
    asked += 1;
    return asked === 1 ? route.abort() : route.continue();
  });
  await page.goto('/');
  const ready = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    await load('/src/ui/phone/quran/faith.css');
    const { arabicFont } = await load('/src/ui/phone/quran/use-answer.ts');
    await arabicFont();
    await arabicFont(); // it is here now: nothing more is asked for
    return [...document.fonts].some(
      (f) => f.family.includes('Amiri Quran') && f.status === 'loaded',
    );
  });
  expect(asked).toBe(2);
  expect(ready).toBe(true);
});
