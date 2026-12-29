import { expect, test } from '@playwright/test';
import { startNewGame } from './helpers';

// Bomb F Block can be lost: the clock runs out, or the guard who looks for the
// boxes has somebody for the third time. Both end with a card and "again".

test.use({ viewport: { width: 960, height: 540 } });

test('the clock warns and ends the evening, the guard hunts, and one may try again', async ({
  page,
}, info) => {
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
      return new Function('live', 'g', code)(live, live.game) as T;
    }, body);
  const step = () => game<string>('return g ? g.step : "none"');
  const picture = (name: string) =>
    page.screenshot({ path: info.outputPath(`${name}.png`) });
  await expect.poll(step, { timeout: 45_000 }).toBe('find');
  const score = page.getByTestId('mg-score');
  await expect(score).toHaveText(/^\d:\d\d$/);
  await expect(page.getByTestId('mg-status')).toContainText('of 4 boxes');

  // After the first box somebody else looks for them too.
  expect(await game<boolean>('return Boolean(g.seeker)')).toBe(false);
  await game('g.found1 = true');
  await expect.poll(() => game<boolean>('return Boolean(g.seeker)')).toBe(true);
  // Before his lamp: he runs, and brings one back to the car park.
  const before = (metres: number, rest: number) =>
    game(
      `const s = g.seeker, y = s.body.rig.group.rotation.y, a = s.at; s.rest = ${rest}; s.stands = 9; s.body.goto(undefined);
       g.ctx.player.teleport([a[0] - Math.sin(y) * ${metres}, a[1] + 0.1, a[2] - Math.cos(y) * ${metres}]); g.ctx.player.setYaw(y + Math.PI);`,
    );
  await before(5, 9);
  await page.waitForTimeout(1200);
  await picture('hunted');
  for (let n = 1; n <= 2; n += 1) {
    await before(2.5, 0);
    await expect
      .poll(() => game<number>('return g.caught'), { timeout: 20_000 })
      .toBe(n);
    await expect
      .poll(() => game<number>('return g.chasing'), { timeout: 15_000 })
      .toBe(0);
  }
  expect(await step()).toBe('find');

  // The last seconds.
  await game('g.fuse.left = 21.5');
  await expect(score).toHaveClass(/is-urgent/, { timeout: 8000 });
  await picture('late');
  await game('g.fuse.left = 0.5');
  await expect.poll(step).toBe('lost');
  await page.waitForTimeout(2200);
  await picture('lost');
  await expect(page.getByText('Time is up. F Block still stands')).toBeVisible({
    timeout: 20_000,
  });
  await picture('card');

  // And again: a whole new clock.
  await page.keyboard.press('Enter');
  await expect.poll(step, { timeout: 45_000 }).toBe('find');
  expect(await game<number>('return g.fuse.left')).toBeGreaterThan(60);
  expect(errors).toEqual([]);
});
