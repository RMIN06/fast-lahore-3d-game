import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { Wearing } from '../src/driving/damage';
import type { Fleet, Vehicle } from '../src/driving/fleet';
import { startNewGame } from './helpers';

// M23: a car with dents, one that smokes, one that burns: get out in time.

test.use({ viewport: { width: 960, height: 540 } });

interface Shown {
  fleet: Fleet;
  vehicle?: Vehicle;
  parts: readonly unknown[];
  look(): { phase: string };
  place(
    kind: 'sedan',
    at: [number, number, number],
    yaw: number,
    colour: number,
  ): { id: string; enter(atOnce?: boolean): boolean };
}
type Handle = Window & { __drive?: Shown };

const phase = (page: Page) =>
  page.evaluate(() => (window as Handle).__drive!.look().phase);

/** How the driven vehicle is. */
const state = (page: Page) =>
  page.evaluate(() => {
    const d = (window as Handle).__drive!;
    const wear = d.parts.find((p) => 'ledger' in (p as object)) as Wearing;
    const v = d.fleet.real[0]!;
    const c = wear.ledger.get(v.home ?? v.id);
    return {
      damage: c?.damage ?? 0,
      burnt: c?.burnt ?? false,
      dead: c?.dead ?? false,
    };
  });
const damage = (page: Page, to: number) =>
  page.evaluate((n) => {
    const d = (window as Handle).__drive!;
    const wear = d.parts.find((p) => 'ledger' in (p as object)) as Wearing;
    const v = d.fleet.real[0]!;
    wear.set(v.home ?? v.id, n);
  }, to);

/** Takes a parked car in the open, far from people who sit and from prayer places. */
async function atTheWheel(page: Page) {
  await page.waitForFunction(
    () => ((window as Handle).__drive?.fleet.parked.length ?? 0) > 0,
    undefined,
    { timeout: 60_000 },
  );
  await page.evaluate(async () => {
    const load = <T>(path: string) =>
      import(/* @vite-ignore */ path) as Promise<T>;
    const { usePlayerStore } = await load<
      typeof import('../src/state/player-store')
    >('/src/state/player-store.ts');
    const { mayBurn, quietPlaces } = await load<
      typeof import('../src/driving/burn')
    >('/src/driving/burn.ts');
    const { loadedCampus } = await load<typeof import('../src/world/campus')>(
      '/src/world/campus.ts',
    );
    const { interiorLayouts } = await load<
      typeof import('../src/world/interiors')
    >('/src/world/interiors.ts');
    const { crowd } = await load<typeof import('../src/state/salam-store')>(
      '/src/state/salam-store.ts',
    );
    // The people come after the campus: without them every place looks free.
    while (crowd.people.size === 0)
      await new Promise((r) => setTimeout(r, 100));
    const { campus } = loadedCampus;
    const quiet = quietPlaces(campus, interiorLayouts(campus));
    const still = [...crowd.people.values()].map(({ npc }) => ({
      x: npc.position[0],
      y: npc.position[1],
      z: npc.position[2],
    }));
    const { fleet } = (window as Handle).__drive! as Shown & {
      begin(v: Vehicle, atOnce: boolean): void;
    };
    // Farthest from anybody who sits: the car park is full to the walls of the blocks.
    const room = (q: { x: number; z: number }) =>
      Math.min(...still.map((s) => Math.hypot(s.x - q.x, s.z - q.z)));
    const p = fleet.parked
      .filter((q) => q.kind === 'sedan' && !q.gone && mayBurn(q, quiet, still))
      .sort((a, b) => room(b) - room(a))[0];
    if (!p) throw new Error('no car where a fire may be');
    usePlayerStore.getState().requestTeleport({
      position: [p.x, p.y, p.z + 2.6],
      yaw: 0,
    });
    await new Promise((r) => setTimeout(r, 1500));
    (
      (window as Handle).__drive! as unknown as {
        begin(v: Vehicle, atOnce: boolean): void;
      }
    ).begin(fleet.take(p), true);
  });
  await expect.poll(() => phase(page), { timeout: 30_000 }).toBe('drive');
  await page.waitForFunction(
    () => Boolean((window as Handle).__drive!.vehicle?.model),
    undefined,
    { timeout: 30_000 },
  );
}

test('dents, smoke, fire: out in time, and the wreck stands there black', async ({
  page,
}, info) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && /shader|program|WebGL/i.test(m.text()))
      errors.push(m.text());
  });
  await startNewGame(page);
  await atTheWheel(page);
  const shot = (name: string) =>
    page.screenshot({ path: info.outputPath(`${name}.png`) });

  await damage(page, 20);
  await page.waitForTimeout(700);
  await shot('damage-20');
  await damage(page, 65);
  await page.waitForTimeout(3000);
  await shot('damage-65');
  expect((await state(page)).dead).toBe(false);

  await damage(page, 100);
  const sign = page.getByTestId('drive-fire');
  await expect(sign).toContainText('Get out');
  await page.waitForTimeout(1200);
  await shot('damage-100');
  // Out of it: quickly, on any free side.
  await page.keyboard.press('e');
  await expect.poll(() => phase(page), { timeout: 10_000 }).toBe('on foot');
  expect((await state(page)).burnt).toBe(false);
  await page.keyboard.down('Shift');
  await page.keyboard.down('s');
  await page.waitForTimeout(3500);
  await page.keyboard.up('s');
  await page.keyboard.up('Shift');

  // It ends by itself: a blast, or the fire goes out when somebody stays near.
  await expect
    .poll(async () => (await state(page)).burnt, { timeout: 60_000 })
    .toBe(true);
  await page.waitForTimeout(1500);
  await shot('wreck');
  await expect(sign).toHaveCount(0);
  expect(errors).toEqual([]);
});
