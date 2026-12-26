import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { solve, readPuzzle } from '../src/minigames/parkingpuzzle/rules';
import { goToPlace, startNewGame } from './helpers';

// Carrom, chai rush, the parking puzzle, street cricket and the bike that will
// not start: each opens from the phone, is played a little with the real keys,
// and leaves nothing behind.

test.use({ viewport: { width: 1000, height: 600 } });

async function play(page: Page, id: string, mode: string) {
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  const button = phone.getByTestId(`play-${id}-${mode}`);
  await expect(button).toBeEnabled();
  await page.waitForTimeout(300);
  await button.click();
  await expect(phone).toBeHidden();
  await expect(page.getByTestId('mg-id')).toHaveText(`${id}:${mode}`);
  // Under a start card there is no score yet.
  await expect(
    page.getByTestId('minigame-hud').or(page.getByTestId('card-start')).first(),
  ).toBeVisible();
  // The game itself is downloaded now.
  // A game with a start card shows that first; the screen behind it waits.
  await expect(
    page
      .getByTestId('card-start')
      .or(page.getByTestId('minigame-hud').filter({ hasNotText: 'One moment' }))
      .first(),
  ).toBeVisible({ timeout: 30_000 });
}
async function leave(page: Page, id: string) {
  await page.keyboard.press('Escape');
  // Games with a start card ask first.
  const sure = page.getByTestId('esc-leave');
  await expect(
    sure
      .or(page.getByTestId('mg-last').filter({ hasText: `${id}:exited` }))
      .first(),
  ).toBeVisible();
  if (await sure.isVisible()) await sure.click();
  await expect(page.getByTestId('mg-last')).toHaveText(`${id}:exited`);
  await expect(page.getByTestId('mg-leaks')).toHaveText(
    'bodies 0 colliders 0 objects 0',
  );
  await expect(page.getByTestId('minigame-hud')).toBeHidden();
  const result = page.getByTestId('mg-result');
  if (await result.isVisible())
    await result.getByRole('button', { name: 'Close' }).click();
}
const state = async (page: Page) =>
  ((await page.getByTestId('minigame-hud').getAttribute('data-state')) ??
    '') as string;
const part = async (page: Page, i: number) => (await state(page)).split('|')[i];

async function begin(page: Page) {
  // Files saved while a test runs must not reload its page.
  await page.routeWebSocket(/.*/, () => {});
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await startNewGame(page);
  return errors;
}

test('carrom and chai rush', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = await begin(page);
  await goToPlace(page, 'space:A-G-STUDENTCENTRE');
  await play(page, 'carrom', 'easy');
  // A toss decides who begins; the computer may flick first, and again if it pockets.
  await expect.poll(() => part(page, 0), { timeout: 90_000 }).toBe('aim');
  await page.keyboard.down('Space');
  await page.waitForTimeout(700);
  await page.keyboard.up('Space');
  await expect.poll(() => part(page, 0)).not.toBe('aim');
  // The coins come to rest and somebody plays on.
  await expect
    .poll(() => part(page, 0), { timeout: 40_000 })
    .toMatch(/aim|think|show/);
  await leave(page, 'carrom');

  await goToPlace(page, 'space:F-G-CAFE');
  await play(page, 'chairush', 'calm');
  await page.keyboard.press('Digit1');
  await expect.poll(() => part(page, 0)).toBe('open');
  for (const k of ['KeyQ', 'KeyW', 'KeyE', 'KeyR']) {
    await page.keyboard.press(k);
    await page.waitForTimeout(150);
  }
  await expect(page.getByTestId('minigame-hud')).toContainText(/boils/, {
    timeout: 20_000,
  });
  await page.keyboard.press('KeyR');
  await expect.poll(() => state(page)).toContain('chai');
  await leave(page, 'chairush');
  expect(errors).toEqual([]);
});

test('the three games in the bike yard', async ({ page }) => {
  test.setTimeout(300_000);
  const errors = await begin(page);
  await goToPlace(page, 'area:bike-parking');

  // The first yard, solved with the keyboard only.
  await play(page, 'parkingpuzzle', 'first');
  await expect.poll(() => part(page, 0)).toBe('play');
  const data = JSON.parse(
    readFileSync('data/details/parking-levels.json', 'utf8'),
  ) as { levels: { yard: string }[] };
  const puzzle = readPuzzle(data.levels[0]!.yard);
  const at = [...puzzle.start];
  for (const { vehicle, to } of solve(puzzle)!) {
    for (let i = 0; i < 20 && Number(await part(page, 4)) !== vehicle; i += 1) {
      await page.keyboard.press('KeyE');
      await page.waitForTimeout(80);
    }
    const by = to - at[vehicle]!;
    const key = puzzle.vehicles[vehicle]!.flat
      ? by > 0
        ? 'ArrowRight'
        : 'ArrowLeft'
      : by > 0
        ? 'ArrowDown'
        : 'ArrowUp';
    for (let i = 0; i < Math.abs(by); i += 1) {
      await page.keyboard.press(key);
      await page.waitForTimeout(120);
    }
    at[vehicle] = to;
  }
  await expect.poll(() => part(page, 0), { timeout: 15_000 }).toBe('won');
  await expect(page.getByTestId('mg-question')).toContainText(
    'Nobody can do it in fewer',
  );
  await leave(page, 'parkingpuzzle');

  await play(page, 'streetcricket', 'three');
  await expect(page.getByTestId('mg-question')).toContainText('Make 8');
  await page.keyboard.press('Digit1');
  await expect(page.getByTestId('mg-status')).toContainText('balls left');
  // A ball nobody plays at is a dot ball or bowled; either way it is called.
  await expect(page.getByTestId('mg-status')).toContainText('7 balls left', {
    timeout: 25_000,
  });
  await leave(page, 'streetcricket');

  // Bilal's tap: kick, look, open it with the hand, kick again.
  await play(page, 'bikerepair', 'friends');
  await page.getByTestId('card-start').click();
  await expect(page.getByTestId('minigame-hud')).toBeVisible();
  await expect.poll(() => part(page, 0)).toBe('work');
  await page.keyboard.press('Space');
  await page.waitForTimeout(2500);
  const bike = <T>(code: string) =>
    page.evaluate(async (c) => {
      const from = (path: string) => import(/* @vite-ignore */ path);
      const s = (await from('/src/state/minigame-store.ts')).sessionRef.current;
      return new Function('g', c)(s.inner ?? s) as unknown;
    }, code) as Promise<T>;
  await bike("g.press('tap')");
  await page.waitForTimeout(1200);
  await page.keyboard.down('KeyE');
  await expect
    .poll(() => bike<boolean>('return g.bike.tapOpen'), { timeout: 15_000 })
    .toBe(true);
  await page.keyboard.up('KeyE');
  for (let i = 0; i < 8 && (await part(page, 0)) === 'work'; i += 1) {
    await page.keyboard.press('Space');
    await page.waitForTimeout(2600);
  }
  expect(await part(page, 0)).not.toBe('work');
  await leave(page, 'bikerepair');
  expect(errors).toEqual([]);
});

test('each game starts with E at its own place', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = await begin(page);
  for (const [id, target] of [
    ['carrom', 'space:A-G-STUDENTCENTRE'],
    ['chairush', 'space:F-G-CAFE'],
    ['parkingpuzzle', 'area:bike-parking'],
    ['streetcricket', 'area:bike-parking'],
    ['bikerepair', 'area:bike-parking'],
  ] as const) {
    await goToPlace(page, target);
    const focus = page.getByTestId('focus-id');
    // Walk round the spot until it can be seen: some sides are furniture.
    for (let side = 0; side < 8; side += 1) {
      await page.evaluate(
        async ([game, k]) => {
          // Paths of the dev server: the modules the game itself runs.
          const from = (path: string) => import(/* @vite-ignore */ path);
          const { gameSpotsHere, physicsRef } = await from(
            '/src/state/minigame-store.ts',
          );
          const { taskData } = await from('/src/state/task-store.ts');
          const spot = gameSpotsHere(taskData().fixtures).find(
            (s: { id: string }) => s.id === game,
          );
          const [x, y, z] = spot.position,
            a = spot.yaw + (k * Math.PI) / 4,
            r = 1.3;
          const { player } = physicsRef.current;
          player.teleport([x + Math.sin(a) * r, y + 0.1, z + Math.cos(a) * r]);
          player.setYaw(a);
        },
        [id, side] as const,
      );
      await page.waitForTimeout(500);
      if ((await focus.textContent()) === `game:${id}`) break;
    }
    await expect(focus).toHaveText(`game:${id}`);
    await page.keyboard.press('KeyE');
    const card = page.getByTestId('card-start');
    await expect(page.getByTestId('mg-question').or(card).first()).toBeVisible({
      timeout: 30_000,
    });
    // The score comes with the game, not with its card.
    if (await card.isVisible()) await card.click();
    await expect(page.getByTestId('minigame-hud')).toBeVisible();
    await leave(page, id);
  }
  expect(errors).toEqual([]);
});
