import { expect, test } from '@playwright/test';
import { startNewGame } from './helpers';

// Bomb F Block from the phone to the last cup of chai. The long ways are jumped
// over; every step is still the game's own.

test.use({ viewport: { width: 960, height: 540 } });

test('four boxes, an empty block, a button, ruins to walk in, and F Block stands again', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.routeWebSocket(/.*/, () => {});
  await page.addInitScript(() =>
    localStorage.setItem(
      'fast-lahore.settings.v1',
      JSON.stringify({ graphics: 'low', volume: 0.5, clock: 'fast' }),
    ),
  );
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await startNewGame(page);
  await page.keyboard.press('KeyP');
  const phone = page.getByRole('dialog', { name: 'Phone' });
  await phone.getByRole('tab', { name: 'Games' }).click();
  await phone.getByTestId('play-bombfblock-boom').click();
  await page.getByTestId('card-start').click();

  /** Runs in the page with the running game. */
  const game = <T>(body: string) =>
    page.evaluate(async (code) => {
      const at = (p: string) => import(/* @vite-ignore */ p);
      const { live } = await at('/src/minigames/bombfblock/game.ts');
      return new Function('live', 'g', code)(live, live.game) as T;
    }, body);
  const step = () => game<string>('return g ? g.step : "none"');
  // It begins when the walking map of the campus is there.
  await expect.poll(step, { timeout: 45_000 }).toBe('find');
  await expect(page.getByTestId('goal-line')).toContainText('Find 4 more');

  // Four boxes out of twelve places, picked up with E; the first keeps its arrow.
  expect(await game<number>('return g.hidden.length')).toBe(4);
  expect(await game<string>('return g.hidden[0].search.pointer')).toBe('box');
  for (let n = 1; n <= 4; n += 1) {
    await game(
      'const h = g.hidden[0].hide.stand; g.ctx.player.teleport([h[0], h[1] + 0.1, h[2]]);',
    );
    await page.waitForTimeout(400);
    await page.keyboard.press('KeyE');
    await expect.poll(() => game<number>('return g.have')).toBe(n);
    // For the next one the arrow leads only into its area.
    if (n < 4)
      expect(
        await game<boolean>(
          'g.hidden[0].search.update(0, 99); return g.hidden[0].search.pointer === "area"',
        ),
      ).toBe(true);
  }
  await expect.poll(step).toBe('plant');

  // One corner by hand; let go too early and nothing is lost.
  await game(
    'const c = g.at.corners[g.next()].at; g.guard.again(c); g.ctx.player.teleport([c[0], c[1] + 0.1, c[2]]);',
  );
  await page.waitForTimeout(300);
  await page.keyboard.down('KeyE');
  await page.waitForTimeout(700);
  await page.keyboard.up('KeyE');
  await expect.poll(() => game<number>('return g.have')).toBe(4);
  await page.keyboard.down('KeyE');
  await expect
    .poll(() => game<number>('return g.placed.filter(Boolean).length'), {
      timeout: 20_000,
    })
    .toBe(1);
  await page.keyboard.up('KeyE');

  await game('g.jump("dark")');
  await expect.poll(step, { timeout: 150_000 }).toBe('out');
  // Pressed too early: it must not press the button later.
  await page.keyboard.press('KeyE');
  await game(
    'const l = g.at.line; setTimeout(() => g.ctx.player.teleport([l[0], l[1] + 0.1, l[2]]), 6000);',
  );
  await expect.poll(step, { timeout: 60_000 }).toBe('button');
  expect(await game<number>('return g.inside')).toBe(0);
  await page.waitForTimeout(800);
  expect(await step()).toBe('button');
  await page.keyboard.press('KeyE');
  await expect.poll(step).toBe('count');
  await expect.poll(step, { timeout: 40_000 }).toBe('show');
  await expect.poll(step, { timeout: 60_000 }).toBe('again');
  await page.waitForTimeout(1500);
  await page.keyboard.press('KeyE');
  await expect.poll(step).toBe('ruins');
  await expect
    .poll(() => game<boolean>('return Boolean(g.cup)'), { timeout: 15_000 })
    .toBe(true);
  const back = await game<number[]>('return [...g.at.back]');
  await game(
    'const c = g.cup.at; g.ctx.player.teleport([c[0] + 1, c[1] + 1, c[2]]);',
  );
  await page.waitForTimeout(1500);
  // The heap carries the player.
  expect(
    await game<number>('return g.ctx.player.feet()[1] - g.cup.at[1]'),
  ).toBeGreaterThan(-1.8);
  await page.keyboard.press('KeyE');

  // Everything is as before.
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const at = (p: string) => import(/* @vite-ignore */ p);
        const { razed } = await at('/src/state/razed.ts');
        const { useConductStore } = await at('/src/state/conduct-store.ts');
        return [
          razed.count,
          useConductStore.getState().progress.missions.includes('bombfblock'),
          useConductStore.getState().progress.bombs,
          document.documentElement.classList.contains('playing-film'),
        ];
      }),
    )
    .toEqual([0, true, 0, false]);
  // Outside, not in a room or a wall of the block that stands again.
  await expect
    .poll(() =>
      page.evaluate(
        async ([x, z]) => {
          const at = (p: string) => import(/* @vite-ignore */ p);
          const { usePlayerStore } = await at('/src/state/player-store.ts');
          const p = usePlayerStore.getState().position;
          return Math.hypot(p[0] - x!, p[2] - z!) < 3;
        },
        [back[0]!, back[2]!],
      ),
    )
    .toBe(true);
  expect(errors).toEqual([]);
});
