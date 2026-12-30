import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { toMenu } from './helpers';

// The opening film for somebody who has never been here: nothing is stored in this
// browser, so these tests do not use `startNewGame`.

test.describe.configure({ timeout: 240_000 });

const watch = (page: Page) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
};

async function register(page: Page, body: 'Male' | 'Female') {
  await page.goto('/');
  await toMenu(page);
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByLabel('Roll number *').fill('23L-1234');
  await page.getByLabel('Department *').selectOption({ index: 1 });
  await page.getByRole('radio', { name: body, exact: true }).check();
  await page.getByRole('button', { name: 'Start' }).click();
}
const opening = (page: Page) => page.getByTestId('opening');

/** Where the player is, and what of the film is left. */
const now = (page: Page) =>
  page.evaluate(async () => {
    const at = (p: string) => import(/* @vite-ignore */ p);
    const { physicsRef, useMiniGameStore } = await at(
      '/src/state/minigame-store.ts',
    );
    const { useAppStore } = await at('/src/state/app-store.ts');
    const { pretend } = await at('/src/state/pretend.ts');
    const feet = physicsRef.current.player.feet() as number[];
    const { position } = useAppStore.getState().spawn;
    return {
      fromSpawn: Math.hypot(feet[0]! - position[0], feet[2]! - position[2]),
      pretends: Boolean(
        pretend.minutes ?? pretend.weather ?? (pretend.hold || pretend.empty),
      ),
      overlay: useAppStore.getState().overlay as string | null,
      game: useMiniGameStore.getState().active as unknown,
      seen: localStorage.getItem('fast-lahore.keep.proxy.v1'),
      saved: JSON.parse(
        Object.entries(localStorage).find(([k]) => k.includes('save'))![1],
      ).position,
      spawn: position,
    };
  });

const arrived = async (page: Page) => {
  await expect(page.getByTestId('controls-hint')).toBeVisible({
    timeout: 90_000,
  });
  await expect(page.getByTestId('minigame-result')).toHaveCount(0);
  await expect
    .poll(async () => (await now(page)).fromSpawn, { timeout: 30_000 })
    .toBeLessThan(1);
  const day = await now(page);
  expect(day).toMatchObject({ pretends: false, overlay: null });
  expect(day.game).toBeUndefined();
  expect(day.seen).toContain('true');
  // The places of the film were never written into the save.
  expect(Math.abs(day.saved.x - day.spawn[0])).toBeLessThan(1);
  expect(Math.abs(day.saved.z - day.spawn[2])).toBeLessThan(1);
};

test('a new student hears the roll call, sees the film and stands on the campus', async ({
  page,
}) => {
  const errors = watch(page);
  await register(page, 'Male');
  // A cold development server needs a while for this part of the game.
  await expect(opening(page)).toHaveAttribute('data-stage', 'roll', {
    timeout: 60_000,
  });
  await expect(opening(page)).toHaveAttribute('data-stage', 'film', {
    timeout: 150_000,
  });
  // The film keeps its time: about 35 seconds, however slowly the pictures come.
  const began = Date.now();
  await expect(opening(page)).toHaveCount(0, { timeout: 70_000 });
  const seconds = (Date.now() - began) / 1000;
  expect(seconds).toBeGreaterThan(20);
  expect(seconds).toBeLessThan(50);
  await arrived(page);
  // It does not come again by itself, but can be watched from the menu.
  await page.reload();
  await toMenu(page);
  await page.getByRole('button', { name: 'Watch the intro' }).click();
  await expect(opening(page)).toBeAttached({ timeout: 60_000 });
  await page.keyboard.press('Escape');
  await expect(opening(page)).toHaveCount(0);
  await arrived(page);
  expect(errors).toEqual([]);
});

for (const [stage, key] of [
  ['film', 'Space'],
  ['roll', 'Escape'],
] as const)
  test(`one press of ${key} ends the ${stage}`, async ({ page }) => {
    const errors = watch(page);
    await register(page, 'Female');
    await expect(opening(page)).toHaveAttribute('data-stage', stage, {
      timeout: 150_000,
    });
    await page.waitForTimeout(1500);
    await page.keyboard.press(key);
    await expect(opening(page)).toHaveCount(0, { timeout: 15_000 });
    await arrived(page);
    expect(errors).toEqual([]);
  });
