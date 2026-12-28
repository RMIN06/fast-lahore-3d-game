import { expect, test } from '@playwright/test';
import { startNewGame } from './helpers';

// A car in Bomb F Block: E takes it, E leaves it, a box beside it comes first,
// and nothing is left of it when one leaves the game.

test.use({ viewport: { width: 960, height: 540 } });

test('a car to the next box, and the campus as before after leaving', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.routeWebSocket(/.*/, () => {});
  await page.addInitScript(() =>
    localStorage.setItem(
      'fast-lahore.settings.v1',
      JSON.stringify({ graphics: 'low', volume: 0.5, clock: 'fast' }),
    ),
  );
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startNewGame(page);
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  await phone.getByTestId('play-bombfblock-boom').click();
  await page.getByTestId('card-start').click();

  const game = <T>(body: string) =>
    page.evaluate(async (code) => {
      const at = (p: string) => import(/* @vite-ignore */ p);
      const { live } = await at('/src/minigames/bombfblock/game.ts');
      const driving = await at('/src/driving/api.ts');
      return new Function('g', 'driving', code)(live.game, driving) as T;
    }, body);
  await expect
    .poll(() => game<string>('return g ? g.step : "none"'), {
      timeout: 45_000, // it begins when the walking map of the campus is there
    })
    .toBe('find');

  // Beside the nearest vehicle, looking at it.
  const beside = `const p = g.ctx.player, v = driving.nearest(p.feet(), 80);
    const s = Math.sin(v.yaw), c = Math.cos(v.yaw), d = 1.7;
    p.teleport([v.position[0] + s * d, v.position[1] + 0.1, v.position[2] + c * d]);
    p.setYaw(v.yaw);`;
  await game(beside);
  await expect.poll(() => game<unknown>('return g.car.offer()')).toBeTruthy();
  await page.keyboard.press('KeyE');
  await expect
    .poll(() => game<boolean>('return driving.isDriving()'), {
      timeout: 20_000,
    })
    .toBe(true);
  await page.keyboard.press('KeyE');
  await expect
    .poll(() => game<boolean>('return Boolean(driving.current())'), {
      timeout: 20_000,
    })
    .toBe(false);
  expect(await game<boolean>('return Boolean(g.car.last)')).toBe(true);

  // The box is taken, not a car.
  await game(
    'const h = g.hidden[0].hide.stand; g.ctx.player.teleport([h[0], h[1] + 0.1, h[2]]);',
  );
  await page.waitForTimeout(400);
  await page.keyboard.press('KeyE');
  await expect.poll(() => game<number>('return g.have')).toBe(1);

  // Out of the game from the seat.
  await game(beside);
  await expect.poll(() => game<unknown>('return g.car.offer()')).toBeTruthy();
  await page.keyboard.press('KeyE');
  await expect
    .poll(() => game<boolean>('return Boolean(driving.current())'))
    .toBe(true);
  await page.evaluate(async () => {
    const at = (p: string) => import(/* @vite-ignore */ p);
    const { useMiniGameStore } = await at('/src/state/minigame-store.ts');
    useMiniGameStore.getState().exit();
  });
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const at = (p: string) => import(/* @vite-ignore */ p);
        const driving = await at('/src/driving/api.ts');
        const { useMiniGameStore } = await at('/src/state/minigame-store.ts');
        const { useHealthStore } = await at('/src/state/health-store.ts');
        return [
          Boolean(useMiniGameStore.getState().active),
          Boolean(driving.current()),
          driving.mayDrive(),
          driving.gamePeople.size,
          useHealthStore.getState().health,
        ];
      }),
    )
    .toEqual([false, false, false, 0, 100]);
  await expect(page.getByTestId('mg-leaks')).toHaveText(
    'bodies 0 colliders 0 objects 0',
  );
  expect(errors).toEqual([]);
});
