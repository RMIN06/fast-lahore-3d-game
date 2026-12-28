import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// The opening of the game for somebody who has never been here: nothing is stored in
// this browser, so these tests do not use `startNewGame`.

test.describe.configure({ timeout: 240_000 });

const watch = (page: Page) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
};

async function register(page: Page, body: 'Male' | 'Female') {
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByLabel('Roll number *').fill('23L-1234');
  await page.getByLabel('Department *').selectOption({ index: 1 });
  await page.getByRole('radio', { name: body, exact: true }).check();
  await page.getByRole('button', { name: 'Start' }).click();
}

const stage = (page: Page, name: string, timeout = 60_000) =>
  expect(page.locator(`[data-testid=opening][data-stage=${name}]`)).toBeVisible(
    { timeout },
  );

/** Where the player is, and what of the night is left. */
const now = (page: Page) =>
  page.evaluate(async () => {
    const at = (p: string) => import(/* @vite-ignore */ p);
    const { physicsRef } = await at('/src/state/minigame-store.ts');
    const { useAppStore } = await at('/src/state/app-store.ts');
    const { pretend } = await at('/src/state/pretend.ts');
    const { gameClock } = await at('/src/state/clock-store.ts');
    const { air } = await at('/src/realism/atmosphere.ts');
    const feet = physicsRef.current.player.feet() as number[];
    const { position } = useAppStore.getState().spawn;
    return {
      fromSpawn: Math.hypot(feet[0]! - position[0], feet[2]! - position[2]),
      night: Boolean(
        pretend.minutes ?? pretend.weather ?? (pretend.hold || pretend.empty),
      ),
      hour: gameClock.minutes / 60,
      torch: air.uTorch.value.w as number,
      film: document.documentElement.className,
      saved: JSON.parse(
        Object.entries(localStorage).find(([k]) => k.includes('save'))![1],
      ).position,
      spawn: position,
    };
  });

/** Runs like a player who knows the way: W and Shift, turned towards the goal. */
async function runTo(page: Page, name: string, key?: string) {
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  await expect
    .poll(
      async () => {
        const left = await page.evaluate(async () => {
          const at = (p: string) => import(/* @vite-ignore */ p);
          const { live } = await at('/src/opening/game.ts');
          const { walkMap } = await at('/src/state/npc-store.ts');
          const { walk } = await at('/src/minigames/world/routes.ts');
          const g = live.game;
          if (!g) return 'over';
          const { player } = g.ctx;
          const to =
            g.stage === 'run'
              ? g.places.corners[g.corner].at
              : g.stage === 'dash'
                ? g.places.line
                : g.goalDay.door;
          const f = player.feet();
          const way: number[][] = walk(walkMap.query, f, to) ?? [to];
          const next =
            way.find((q) => Math.hypot(q[0]! - f[0], q[2]! - f[2]) > 1.2) ?? to;
          player.setYaw(Math.atan2(f[0] - next[0]!, f[2] - next[2]!));
          return g.stage as string;
        });
        const keys = page.getByTestId('opening-keys');
        if (key && (await keys.isVisible()))
          if (
            (
              await keys.textContent({ timeout: 500 }).catch(() => '')
            )?.includes(key)
          )
            await page.keyboard.press(`Key${key}`, { delay: 60 });
        return left;
      },
      { timeout: 90_000, intervals: [60] },
    )
    .toBe(name);
  await page.keyboard.up('KeyW');
  await page.keyboard.up('ShiftLeft');
}

test('the last night: the film, the run, the button, and four years earlier', async ({
  page,
}) => {
  const errors = watch(page);
  await page.goto('/');
  await register(page, 'Male');
  await expect(page.getByTestId('opening-phone')).toContainText('Kahan ho??', {
    timeout: 60_000,
  });
  await stage(page, 'sky', 90_000);
  await expect(page.getByTestId('opening-title')).toContainText(
    'The last night',
  );
  await stage(page, 'runner');
  await expect(page.getByTestId('opening-line')).toContainText('Bhaag!');
  await stage(page, 'run');
  await expect(page.getByTestId('opening-goal')).toContainText('F Block');
  await runTo(page, 'plant', 'E');
  await stage(page, 'dash');
  await expect(page.getByTestId('opening-goal')).toContainText('red button');
  await runTo(page, 'table', 'E');
  await stage(page, 'black');
  await expect(page.getByTestId('opening-title')).toContainText(
    'Four years earlier',
  );
  await stage(page, 'walk');
  const day = await now(page);
  expect(day.night).toBe(false);
  expect(day.hour).toBeLessThan(13);
  await runTo(page, 'leave');
  await expect(page.getByTestId('opening-message')).toContainText('B3');
  await expect(page.getByTestId('opening')).toHaveCount(0, { timeout: 30_000 });
  // The day goes on where one stands, with everything the campus shows.
  await expect(page.getByTestId('controls-hint')).toBeVisible();
  await expect(page.getByTestId('minigame-result')).toHaveCount(0);
  expect((await now(page)).fromSpawn).toBeGreaterThan(5);
  expect(errors).toEqual([]);
});

test('Space held skips it to the first morning, and it does not come again', async ({
  page,
}) => {
  const errors = watch(page);
  await page.goto('/');
  await register(page, 'Female');
  await expect(page.getByTestId('opening-phone')).toContainText('Hira', {
    timeout: 60_000,
  });
  await stage(page, 'sky', 90_000);
  // A short press skips nothing.
  await page.keyboard.press('Space', { delay: 100 });
  await stage(page, 'light');
  await page.keyboard.down('Space');
  await expect(page.getByTestId('opening')).toHaveCount(0, { timeout: 15_000 });
  await page.keyboard.up('Space');
  const day = await now(page);
  expect(day.fromSpawn).toBeLessThan(1);
  expect(day.night).toBe(false);
  expect(day.torch).toBeLessThanOrEqual(0);
  expect(day.hour).toBeLessThan(12);
  expect(day.film).not.toMatch(/playing-|has-opening/);
  // The place in the night was never written into the save.
  expect(Math.abs(day.saved.x - day.spawn[0])).toBeLessThan(1);
  expect(Math.abs(day.saved.z - day.spawn[2])).toBeLessThan(1);
  await page.reload();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByTestId('load-ms')).toBeAttached({ timeout: 90_000 });
  await expect(page.getByTestId('opening')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Esc stops the film, and the guard only costs a few steps', async ({
  page,
}) => {
  const errors = watch(page);
  await page.goto('/');
  await register(page, 'Male');
  await stage(page, 'sky', 90_000);
  await page.keyboard.press('Escape');
  const go = page.getByRole('button', { name: /Resume|Continue|Go on/ });
  await expect(go).toBeVisible();
  const s = () =>
    page.evaluate(async () => {
      const at = (p: string) => import(/* @vite-ignore */ p);
      return (await at('/src/opening/game.ts')).live.game.t as number;
    });
  const before = await s();
  await page.waitForTimeout(700);
  expect((await s()) - before).toBeLessThan(0.1);
  await go.click();
  await stage(page, 'run');
  await page.evaluate(async () => {
    const at = (p: string) => import(/* @vite-ignore */ p);
    const { guard } = (await at('/src/opening/game.ts')).live.game;
    // He sees the player now, wherever he is on his round.
    guard.update = () => undefined;
    guard.sure = 1;
  });
  await expect(page.getByTestId('opening-line')).toContainText('Kaun hai');
  await expect(page.getByTestId('opening-line')).toContainText('Utho', {
    timeout: 15_000,
  });
  await stage(page, 'run');
  expect(errors).toEqual([]);
});
