import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { goToPlace, startNewGame, startRally } from './helpers';

// The mouse wheel zooms on foot and in a game that leads the camera itself, and
// is remembered. The case of the paper bridge leads to its table upstairs.

test.use({ viewport: { width: 960, height: 540 } });

const zoom = (page: Page, key: string) =>
  page.evaluate(async (key) => {
    const path = '/src/state/zoom.ts';
    const { zoomGoal } = await import(/* @vite-ignore */ path);
    return zoomGoal(key) as number;
  }, key);

test.beforeEach(async ({ page }) => {
  await page.routeWebSocket(/.*/, () => {});
  await page.addInitScript(() =>
    localStorage.setItem(
      'fast-lahore.settings.v1',
      JSON.stringify({ graphics: 'low', volume: 0.5, clock: 'fast' }),
    ),
  );
});

test('the wheel zooms on foot and at badminton, each on its own, and is kept', async ({
  page,
}, info) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startNewGame(page);
  const picture = (name: string) =>
    page.screenshot({ path: info.outputPath(`${name}.png`) });
  await goToPlace(page, 'area:badminton');
  await page.mouse.move(400, 260);
  await page.evaluate(async () => {
    const path = '/src/state/player-store.ts';
    const { usePlayerStore } = await import(/* @vite-ignore */ path);
    usePlayerStore.getState().setMode('third');
  });
  await page.waitForTimeout(1200);
  await picture('walk-usual');
  for (let i = 0; i < 6; i += 1) await page.mouse.wheel(0, 100);
  await expect.poll(() => zoom(page, 'walk')).toBeGreaterThan(1.5);
  await page.waitForTimeout(1200);
  await picture('walk-far');
  // It is kept for the next visit.
  await expect
    .poll(() =>
      page.evaluate(
        () => localStorage.getItem('fast-lahore.keep.zoom.v1') ?? '',
      ),
    )
    .toContain('walk');

  // A game with its own camera.
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  await phone.getByTestId('play-badminton-quick').click();
  await expect(page.getByTestId('mg-id')).toHaveText('badminton:quick');
  await startRally(page);
  await expect(page.getByTestId('mg-status')).not.toHaveText('Starting…');
  await page.waitForTimeout(5000);
  await page.mouse.move(400, 260);
  expect(await zoom(page, 'badminton')).toBe(1);
  await picture('badminton-usual');
  for (let i = 0; i < 6; i += 1) await page.mouse.wheel(0, 100);
  await expect.poll(() => zoom(page, 'badminton')).toBeGreaterThan(1.3);
  await page.waitForTimeout(800);
  await picture('badminton-far');
  // Only the lens is wider; the game's camera stays where the game wants it.
  const lens = await page.evaluate(async () => {
    const path = '/src/state/minigame-store.ts';
    const { sessionRef } = await import(/* @vite-ignore */ path);
    const s = sessionRef.current;
    return (s?.inner ?? s?.real ?? s).ctx.camera.zoom as number;
  });
  expect(lens).toBeLessThan(0.8);
  expect(await zoom(page, 'walk')).toBeGreaterThan(1.5);
  expect(errors).toEqual([]);
});

test('the paper bridge: the way leads up to the empty table', async ({
  page,
}, info) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startNewGame(page);
  await page.keyboard.press('KeyP');
  await page.getByTestId('open-mystery').click();
  await page.getByTestId('mystery-tab-cases').click();
  await page.getByTestId('open-case-paper-bridge').click();
  await expect(page.getByTestId('way-glue')).toBeVisible();
  await page.screenshot({ path: info.outputPath('case.png') });
  await page.keyboard.press('KeyP');
  await expect(page.getByTestId('guide')).toContainText('first floor');
  // The walking map knows a way from here up to the table.
  const metres = () =>
    page.evaluate(async () => {
      const path = '/src/state/guide-store.ts';
      const { useGuideStore } = await import(/* @vite-ignore */ path);
      return useGuideStore.getState().metres as number;
    });
  await expect.poll(metres, { timeout: 30_000 }).toBeGreaterThan(20);
  await page.screenshot({ path: info.outputPath('led.png') });

  // Before the table, as if one had walked.
  const before = (metres: number) =>
    page.evaluate(async (far) => {
      const load = (path: string) => import(/* @vite-ignore */ path);
      const { CASES } = await load('/src/mystery/data.ts');
      const { spotAt } = await load('/src/mystery/spots.ts');
      const { usePlayerStore } = await load('/src/state/player-store.ts');
      const s = spotAt(CASES[0].facts[0].at);
      const x = s.position[0] - Math.sin(s.yaw) * far,
        z = s.position[2] - Math.cos(s.yaw) * far;
      usePlayerStore.getState().requestTeleport({
        position: [x, s.floor, z],
        yaw: s.yaw + Math.PI,
      });
    }, metres);
  await before(4.2);
  await page.waitForTimeout(3000);
  await page.screenshot({ path: info.outputPath('table-far.png') });
  await before(1.5);
  const prompt = page.getByTestId('interact-prompt');
  await expect(prompt).toContainText('The empty table', { timeout: 30_000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: info.outputPath('table.png') });
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('mystery-fact')).toContainText('clean square');
  expect(errors).toEqual([]);
});
