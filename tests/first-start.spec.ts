import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { waitForGame } from './helpers';

// The first minutes of somebody who has never been here: nothing is stored in
// this browser, so these tests do not use `startNewGame`.

const KEPT = 'fast-lahore.keep.first-steps.v1';

const watch = (page: Page) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
};

async function begin(page: Page, department: string, body: 'Male' | 'Female') {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  await page.getByRole('button', { name: 'New game' }).click();
  await expect(page.getByRole('radio', { name: 'Fast day' })).toBeChecked();
  await page.getByLabel('Roll number *').fill('23L-1234');
  await page.getByLabel('Department *').selectOption(department);
  await page.getByRole('radio', { name: body, exact: true }).check();
  await page.getByRole('button', { name: 'Start' }).click();
  await waitForGame(page);
  await expect(page.getByTestId('first-goal')).toBeVisible({ timeout: 30_000 });
}

/** People in the first view, nearer than 25 m, and the one who invites. */
const view = (page: Page) =>
  page.evaluate(async () => {
    const at = (p: string) => import(/* @vite-ignore */ p);
    const { usePlayerStore } = await at('/src/state/player-store.ts');
    const { useFirstStepsStore } = await at('/src/state/first-steps-store.ts');
    const { position, yaw } = usePlayerStore.getState();
    const { guide } = useFirstStepsStore.getState();
    const people = window.__acts!.people();
    return {
      seen: people.filter((p) => {
        const a =
          Math.atan2(position[0] - p.position[0], position[2] - p.position[2]) -
          yaw;
        return (
          p.distance < 25 &&
          Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.83
        );
      }).length,
      guide: people.find((p) => p.id === guide?.id)?.body,
      metres: people.find((p) => p.id === guide?.id)?.distance,
    };
  });

/** Turns towards the student and walks until E is for them. */
async function walkToGuide(page: Page) {
  await page.keyboard.down('KeyW');
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const at = (p: string) => import(/* @vite-ignore */ p);
          const { useFirstStepsStore } = await at(
            '/src/state/first-steps-store.ts',
          );
          const { physicsRef } = await at('/src/state/minigame-store.ts');
          const { near, turn } = useFirstStepsStore.getState();
          const { player } = physicsRef.current;
          if (!near) player.setYaw(player.yaw() + turn);
          return near as boolean;
        }),
      { timeout: 40_000, intervals: [150] },
    )
    .toBe(true);
  await page.keyboard.up('KeyW');
}

test('a new student by day: the goal, the walk, the salam and a game', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors = watch(page);
  await begin(page, 'cs', 'Male');
  await expect(page.getByTestId('hud-clock')).toContainText(/Mon 11:/);
  await expect(page.getByTestId('first-goal')).toContainText('Say salam to');
  await expect(page.getByTestId('first-hint')).toContainText('walk');
  await expect(page.getByTestId('first-hint')).not.toContainText('phone');
  await expect(page.getByTestId('controls-hint')).toHaveCount(0);
  const first = await view(page);
  expect(first.seen).toBeGreaterThanOrEqual(4);
  expect(first.guide).toBe('male');
  expect(first.metres).toBeLessThan(12);
  await expect(page.getByTestId('invite')).toHaveCount(0);

  await walkToGuide(page);
  await expect(page.getByTestId('first-prompt')).toContainText('Say salam');
  await page.keyboard.press('e');
  const invitation = page.getByTestId('first-invite');
  await expect(invitation).toContainText('street cricket');
  await page.keyboard.press('y');
  await expect(page.getByTestId('start-card')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('start-card')).toContainText('Street cricket');
  await expect(invitation).toHaveCount(0);

  // Out of the game: one hint for the phone, and the phone ends it.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('start-card')).toHaveCount(0);
  await expect(page.getByTestId('first-hint')).toContainText('your phone');
  await page.keyboard.press('p');
  await expect(page.getByRole('dialog', { name: 'Phone' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('first-hint')).toHaveCount(0);
  expect(await page.evaluate((k) => localStorage.getItem(k), KEPT)).toBe(
    '{"done":true}',
  );
  expect(errors).toEqual([]);
});

test('a woman meets a woman, says not now, and Continue brings nothing back', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors = watch(page);
  await begin(page, 'civil', 'Female');
  const first = await view(page);
  expect(first.seen).toBeGreaterThanOrEqual(4);
  expect(first.guide).toBe('female');
  await walkToGuide(page);
  await page.keyboard.press('e');
  await expect(page.getByTestId('first-invite')).toBeVisible();
  await page.keyboard.press('x');
  await expect(page.getByTestId('first-invite')).toHaveCount(0);
  await expect(page.getByTestId('first-hint')).toContainText('your phone');

  // A save is there now: the next visit is one of somebody who knows the campus.
  await page.reload();
  await page.getByTestId('continue').click();
  await waitForGame(page);
  await expect(page.getByTestId('controls-hint')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByTestId('first-goal')).toHaveCount(0);
  await expect(page.getByTestId('first-hint')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('who opens the phone at once is left alone', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = watch(page);
  await begin(page, 'ee', 'Male');
  expect((await view(page)).seen).toBeGreaterThanOrEqual(4);
  await page.keyboard.press('p');
  await expect(page.getByRole('dialog', { name: 'Phone' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Phone' })).toBeHidden();
  await expect(page.getByTestId('first-goal')).toHaveCount(0);
  await expect(page.getByTestId('first-hint')).toHaveCount(0);
  await expect(page.getByTestId('task-line')).toContainText('Open your phone');
  expect(errors).toEqual([]);
});
