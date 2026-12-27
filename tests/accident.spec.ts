import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { Around } from '../src/driving/around';
import type { Fleet, Vehicle } from '../src/driving/fleet';
import { playerPosition, startNewGame } from './helpers';

// M23: health at 0. The accident has a WASTED of its own: one wakes up at the
// Medical Centre and keeps everything.

test.use({ viewport: { width: 1280, height: 720 } });

type Health = typeof import('../src/state/health-store');
type Conduct = typeof import('../src/state/conduct-store');
type Events = typeof import('../src/driving/events');
type Wake = typeof import('../src/systems/wake-spot');
type World = typeof import('../src/world/campus');
type Handle = Window & {
  __drive?: {
    fleet: Fleet;
    around: Around;
    vehicle?: Vehicle;
    look(): { phase: string };
  };
};

const paths = {
  health: '/src/state/health-store.ts',
  conduct: '/src/state/conduct-store.ts',
  events: '/src/driving/events.ts',
  wake: '/src/systems/wake-spot.ts',
  campus: '/src/world/campus.ts',
};

const progress = (page: Page) =>
  page.evaluate(async (path) => {
    const { useConductStore } = (await import(
      /* @vite-ignore */ path
    )) as Conduct;
    const { progress, notices, confidence } = useConductStore.getState();
    return { progress, notices, confidence };
  }, paths.conduct);

const place = (page: Page) =>
  page.evaluate(async ({ wake, campus }) => {
    const { wakeSpot } = (await import(/* @vite-ignore */ wake)) as Wake;
    const { loadedCampus } = (await import(/* @vite-ignore */ campus)) as World;
    return wakeSpot(loadedCampus.campus, 'cs').position;
  }, paths);

const awake = async (page: Page) => {
  await expect(page.getByTestId('accident-line')).toHaveText(
    'You woke up at the Medical Centre.',
    { timeout: 20_000 },
  );
  await expect(page.getByTestId('accident')).toHaveCount(0);
  await expect(page.getByTestId('health')).toHaveAttribute(
    'aria-valuenow',
    '100',
  );
  const [wx, , wz] = await place(page);
  await expect
    .poll(
      async () => {
        const [x, , z] = await playerPosition(page);
        return Math.hypot(x! - wx, z! - wz);
      },
      { timeout: 20_000 },
    )
    .toBeLessThan(2.5);
};

test('an accident: WASTED in soot, awake at the Medical Centre, nothing lost', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // The start of the CS department is the place where one wakes up.
  await startNewGame(page, { department: 'civil' });
  await expect(page.getByTestId('health')).toBeAttached({ timeout: 30_000 });
  await page.evaluate(async (path) => {
    const { reward } = (await import(/* @vite-ignore */ path)) as Conduct;
    reward({ mission: 'test-mission', points: 3, bombs: 1, text: 'Test' });
  }, paths.conduct);
  const before = await progress(page);
  expect(before.progress.points).toBeGreaterThanOrEqual(3);

  // One hard hit first: the bar goes down and the edge lights up.
  await page.evaluate(async (path) => {
    const { useHealthStore } = (await import(
      /* @vite-ignore */ path
    )) as Health;
    useHealthStore.getState().hurt({ amount: 80, by: 'fall' });
  }, paths.health);
  await expect(page.getByTestId('health')).toHaveAttribute('data-state', 'bad');
  await page.evaluate(async (path) => {
    const { useHealthStore } = (await import(
      /* @vite-ignore */ path
    )) as Health;
    useHealthStore.getState().hurt({ amount: 100, by: 'blast' });
  }, paths.health);
  await expect(page.getByTestId('accident')).toContainText(
    'You keep your missions and points.',
  );
  // Esc and other keys do not open a menu in the middle of it.
  await page.keyboard.press('Escape');
  await page.keyboard.press('p');
  await awake(page);
  expect(await progress(page)).toEqual(before);
  await expect(page.getByTestId('wasted')).toHaveCount(0);
  await expect(page.getByTestId('dc-notice')).toHaveCount(0);

  // The game goes on: one can walk.
  const from = await playerPosition(page);
  await page.keyboard.down('w');
  await page.waitForTimeout(1500);
  await page.keyboard.up('w');
  const to = await playerPosition(page);
  expect(Math.hypot(to[0]! - from[0]!, to[2]! - from[2]!)).toBeGreaterThan(0.5);
  expect(errors).toEqual([]);
});

test('a blast at the wheel: awake at the Medical Centre, the car is home again', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await startNewGame(page);
  await page.waitForFunction(
    () => ((window as Handle).__drive?.fleet.parked.length ?? 0) > 0,
    undefined,
    { timeout: 60_000 },
  );
  await expect(page.getByTestId('health')).toBeAttached({ timeout: 30_000 });
  await page.evaluate(async () => {
    const path = '/src/state/player-store.ts';
    const { usePlayerStore } = (await import(
      /* @vite-ignore */ path
    )) as typeof import('../src/state/player-store');
    const { fleet, around } = (window as Handle).__drive!;
    for (const p of fleet.parked) {
      if (p.kind !== 'sedan' || p.gone || p.y < -1) continue;
      for (const r of [1.4, 1.7, 2, 2.4])
        for (let k = 0; k < 16; k += 1) {
          const x = p.x + Math.cos((k * Math.PI) / 8) * r,
            z = p.z + Math.sin((k * Math.PI) / 8) * r;
          if (!around.free(x, p.y, z)) continue;
          usePlayerStore.getState().requestTeleport({
            position: [x, p.y, z],
            yaw: Math.atan2(x - p.x, z - p.z),
          });
          return;
        }
    }
    throw new Error('no car with a free place beside it');
  });
  await expect(page.getByTestId('interact-prompt')).toContainText('Drive', {
    timeout: 20_000,
  });
  await page.keyboard.press('e');
  await expect
    .poll(() => page.evaluate(() => (window as Handle).__drive!.look().phase), {
      timeout: 30_000,
    })
    .toBe('drive');
  const taken = await page.evaluate(() => {
    const v = (window as Handle).__drive!.vehicle!;
    return v.home ?? v.id;
  });
  await page.evaluate(
    async ([path, vehicle]) => {
      const { driveEvents } = (await import(
        /* @vite-ignore */ path!
      )) as Events;
      const p = (window as Handle).__drive!.vehicle!.motion;
      driveEvents.blast({
        x: p.x,
        y: p.y,
        z: p.z,
        radius: 9,
        vehicle: vehicle!,
      });
    },
    [paths.events, taken],
  );
  await expect(page.getByTestId('accident')).toBeVisible({ timeout: 10_000 });
  await awake(page);
  await expect(page.getByTestId('drive-hud')).toHaveCount(0);
  const home = await page.evaluate(
    (id) =>
      (window as Handle).__drive!.fleet.parked.some(
        (p) => p.id === id && !p.gone,
      ),
    taken,
  );
  expect(home).toBe(true);
});
