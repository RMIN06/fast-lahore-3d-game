import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startNewGame } from './helpers';

// Lost in the fog: an evening with all lamps on, one line that says what to
// do, a light at the edge for every call, and the real hour afterwards.

test.use({ viewport: { width: 1280, height: 720 } });

const inside = <T>(page: Page, work: string): Promise<T> =>
  page.evaluate(async (code) => {
    const at = (p: string) => import(/* @vite-ignore */ p);
    const store = await at('/src/state/minigame-store.ts');
    const game = store.sessionRef.current?.inner;
    const player = store.physicsRef.current.player;
    return new Function('game', 'player', code)(game, player);
  }, work) as Promise<T>;
const real = (page: Page) =>
  page.evaluate(async () => {
    const at = (p: string) => import(/* @vite-ignore */ p);
    const { pretend, skyMinutes } = await at('/src/state/pretend.ts');
    const { air } = await at('/src/realism/atmosphere.ts');
    const { usePlayerStore } = await at('/src/state/player-store.ts');
    return JSON.parse(
      JSON.stringify({
        minutes: skyMinutes(),
        pretend,
        torch: air.uTorch.value,
        fog: air.uWeather.value.x,
        horizon: air.uHorizon.value,
        view: usePlayerStore.getState().mode,
      }),
    ) as Record<string, unknown>;
  });
const goal = (page: Page) => page.getByTestId('goal-line');

test('an evening in the fog, and the day afterwards', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.routeWebSocket(/.*/, () => {});
  await page.addInitScript(() => {
    localStorage.setItem(
      'fast-lahore.settings.v1',
      JSON.stringify({ graphics: 'low', volume: 0, clock: 'fast' }),
    );
  });
  await startNewGame(page);
  await page.evaluate(async () => {
    const at = (p: string) => import(/* @vite-ignore */ p);
    (await at('/src/state/clock-store.ts')).gameClock.paused = true;
  });
  await page.waitForTimeout(1500);
  const before = await real(page);
  await page.evaluate(async () => {
    const at = (p: string) => import(/* @vite-ignore */ p);
    const { useMiniGameStore } = await at('/src/state/minigame-store.ts');
    useMiniGameStore.getState().start('fogfriend', 'rounds');
  });
  await expect(page.getByTestId('start-card')).toContainText('Zain', {
    timeout: 30_000,
  });
  await page.keyboard.press('KeyE');
  const hud = page.getByTestId('minigame-hud');
  await expect(hud).toHaveAttribute('data-state', /film opening/);
  await page.keyboard.press('KeyE');
  await expect(hud).toHaveAttribute('data-state', /film -/);
  await expect(goal(page)).toHaveText('Listen: where is Zain?');

  // Lamps on, torch on, evening.
  const now = await page.evaluate(async () => {
    const at = (p: string) => import(/* @vite-ignore */ p);
    const { air } = await at('/src/realism/atmosphere.ts');
    const { lampLight } = await at('/src/realism/lamps.ts');
    return { torch: air.uTorch.value.w, lamps: lampLight.value.x };
  });
  expect(now.torch).toBeGreaterThan(1);
  expect(now.lamps).toBeGreaterThan(0.95);
  // The picture is dark, but nobody plays in the black.
  const mean = await page.evaluate(
    (url) =>
      new Promise<number>((done) => {
        const img = new Image();
        img.onload = () => {
          const c = document.createElement('canvas');
          c.width = 64;
          c.height = 36;
          const g = c.getContext('2d')!;
          g.drawImage(img, 0, 0, 64, 36);
          const { data } = g.getImageData(0, 0, 64, 36);
          let sum = 0;
          for (let i = 0; i < data.length; i += 4)
            sum += (data[i]! + data[i + 1]! + data[i + 2]!) / 3;
          done(sum / (data.length / 4));
        };
        img.src = url;
      }),
    `data:image/png;base64,${(await page.screenshot()).toString('base64')}`,
  );
  expect(mean).toBeGreaterThan(28);
  expect(mean).toBeLessThan(150);

  // A call shows its side at the edge.
  await inside(page, 'game.callers[0].next = 0.05');
  await expect(page.getByTestId('fog-arc')).toHaveAttribute('data-angle', /\d/);
  // One of his things: found by standing beside it.
  await inside(
    page,
    'const [x, y, z] = game.signs.list[0].at; player.teleport([x + 1, y + 0.1, z]);',
  );
  await expect(hud).toHaveAttribute('data-state', /things 1/);

  // Beside Zain the line says what to press; then he is found.
  await inside(
    page,
    'const [x, y, z] = game.callers[0].who.at; player.teleport([x + 1.2, y + 0.1, z]);',
  );
  await expect(goal(page)).toHaveText('E: ask "Zain?"');
  await page.keyboard.press('KeyE');
  await expect(hud).toHaveAttribute('data-state', /found 1 .*film found/);
  await expect(hud).toHaveAttribute('data-state', /round 2 .*film -/, {
    timeout: 20_000,
  });

  await page.keyboard.press('Escape');
  await page.getByTestId('esc-leave').click();
  await expect(page.getByTestId('mg-last')).toHaveText('fogfriend:exited');
  await expect(page.getByTestId('fog-arc')).toHaveCount(0);
  await expect.poll(() => real(page), { timeout: 20_000 }).toEqual(before);
  expect(errors).toEqual([]);
});
