import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { Around } from '../src/driving/around';
import type { Fleet, Vehicle } from '../src/driving/fleet';
import { playerPosition, startNewGame } from './helpers';

// M21: a parked car is taken, driven and left again with the real keys.

test.use({ viewport: { width: 960, height: 540 } });

/** What the development build shows of the driving (`window.__drive`). */
interface Shown {
  fleet: Fleet;
  around: Around;
  vehicle?: Vehicle;
  look(): { phase: string };
}
type Handle = Window & { __drive?: Shown };

/** Stand beside the first parked car in the open, eyes on it. */
async function besideACar(page: Page) {
  await page.waitForFunction(
    () => ((window as Handle).__drive?.fleet.parked.length ?? 0) > 0,
    undefined,
    { timeout: 60_000 },
  );
  await page.evaluate(async () => {
    const path = '/src/state/player-store.ts';
    const { usePlayerStore } = (await import(/* @vite-ignore */ path)) as {
      usePlayerStore: typeof import('../src/state/player-store').usePlayerStore;
    };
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
}

const phase = (page: Page) =>
  page.evaluate(() => (window as Handle).__drive!.look().phase);

test('a parked car: E gets in, its keys show, it moves, E gets out again', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startNewGame(page);
  await besideACar(page);
  // Shown for the first seconds of a visit only; never over the keys of a vehicle.
  const walking = page.getByTestId('controls-hint');
  await expect(page.getByTestId('interact-prompt')).toContainText('Drive');

  await page.keyboard.press('e');
  await expect.poll(() => phase(page), { timeout: 30_000 }).toBe('drive');
  await expect(page.getByTestId('drive-hud')).toContainText('handbrake');
  await expect(walking).toHaveCount(0);

  // Out of the parking place: backwards or forwards, whatever is free.
  const before = await page.evaluate(() => {
    const m = (window as Handle).__drive!.vehicle!.motion;
    return [m.x, m.z] as const;
  });
  const moved = () =>
    page.evaluate(([x, z]) => {
      const m = (window as Handle).__drive!.vehicle!.motion;
      return Math.hypot(m.x - x, m.z - z);
    }, before);
  for (const key of ['s', 'w', 's']) {
    if ((await moved()) > 1) break;
    await page.keyboard.down(key);
    await page.waitForTimeout(2500);
    await page.keyboard.up(key);
  }
  expect(await moved()).toBeGreaterThan(1);

  await page.keyboard.press('e');
  await expect.poll(() => phase(page), { timeout: 30_000 }).toBe('on foot');
  await expect(page.getByTestId('drive-hud')).toHaveCount(0);
  const [x, y, z] = await playerPosition(page);
  const car = await page.evaluate(() => {
    const m = (window as Handle).__drive!.fleet.real[0]!.motion;
    return [m.x, m.z] as const;
  });
  // On the ground, beside it and not in it.
  expect(Math.abs(y!)).toBeLessThan(0.6);
  const away = Math.hypot(x! - car[0], z! - car[1]);
  expect(away).toBeGreaterThan(0.7);
  expect(away).toBeLessThan(5);
  expect(errors).toEqual([]);
});
