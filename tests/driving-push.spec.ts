import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { Around } from '../src/driving/around';
import type { Fleet, Vehicle } from '../src/driving/fleet';
import { startNewGame } from './helpers';

// M23: full gas into a parked car 8 m ahead: it is pushed away and stays a picture
// in its row, so nothing more is drawn. The same with motorbikes, which fall.

test.use({ viewport: { width: 960, height: 540 } });

interface Shown {
  fleet: Fleet;
  around: Around;
  vehicle?: Vehicle;
  look(): { phase: string };
  home(): void;
  place(
    kind: 'sedan',
    at: [number, number, number],
    yaw: number,
    colour: number,
  ): { id: string; enter(atOnce?: boolean): boolean };
}
type Handle = Window & { __drive?: Shown };

/** At the wheel 8 m before a parked one, with free road in between; its name. */
const before = (page: Page, bike: boolean) =>
  page.evaluate(async (wantsBike) => {
    const path = '/src/state/player-store.ts';
    const { usePlayerStore } = (await import(/* @vite-ignore */ path)) as {
      usePlayerStore: typeof import('../src/state/player-store').usePlayerStore;
    };
    const drive = (window as Handle).__drive!;
    const { fleet, around } = drive;
    const free = (x: number, z: number, y: number) =>
      around.free(x, y, z) && around.floor(x, z, y) !== undefined;
    for (const p of fleet.parked) {
      if ((p.kind === 'bike') !== wantsBike || p.field === undefined) continue;
      for (let k = 0; k < 16; k += 1) {
        const a = (k * Math.PI) / 8,
          ux = Math.cos(a),
          uz = -Math.sin(a);
        let ok = true;
        // From behind the own tail to just before the other one, close enough to see a trunk.
        for (let far = 3; far <= 11.5 && ok; far += 0.5)
          for (let s = -1.2; s < 1.3; s += 0.4)
            ok &&= free(p.x - ux * far - uz * s, p.z - uz * far + ux * s, p.y);
        // Room behind it, to be pushed into.
        for (let far = 3; far <= 5 && ok; far += 0.5)
          ok &&= free(p.x + ux * far, p.z + uz * far, p.y);
        const from = { x: p.x - ux * 8, y: p.y, z: p.z - uz * 8 };
        if (
          !ok ||
          !around.open(from, {
            ...from,
            x: from.x + ux * 5,
            z: from.z + uz * 5,
          })
        )
          continue;
        usePlayerStore.getState().requestTeleport({
          position: [from.x - uz * 1.6, p.y, from.z + ux * 1.6],
          yaw: a - Math.PI / 2,
        });
        await new Promise((r) => setTimeout(r, 2500));
        const car = drive.place('sedan', [from.x, from.y, from.z], a, 0x9c1a1c);
        car.enter(true);
        return { id: p.id, x: p.x, z: p.z };
      }
    }
    throw new Error('no parked one with a free road before it');
  }, bike);

const where = (page: Page, id: string) =>
  page.evaluate((name) => {
    const { fleet } = (window as Handle).__drive!;
    const p = fleet.parked.find((q) => q.id === name)!;
    return {
      x: p.x,
      z: p.z,
      gone: p.gone,
      awake: fleet.awake.length,
      real: fleet.real.length,
      fallen: [...fleet.moved.keys()].filter((q) => Math.abs(q.lean ?? 0) > 0.1)
        .length,
    };
  }, id);

for (const what of ['car', 'motorbike'] as const)
  test(`full gas into a parked ${what}: it is pushed away`, async ({
    page,
  }, info) => {
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await startNewGame(page);
    await page.waitForFunction(
      () => ((window as Handle).__drive?.fleet.parked.length ?? 0) > 0,
      undefined,
      { timeout: 60_000 },
    );
    const at = await before(page, what === 'motorbike');
    await page.waitForFunction(
      () => Boolean((window as Handle).__drive!.vehicle?.model),
      undefined,
      { timeout: 30_000 },
    );
    await page.waitForTimeout(1500);
    await page.screenshot({ path: info.outputPath(`push-${what}-before.png`) });

    await page.keyboard.down('w');
    await expect
      .poll(
        async () => {
          const p = await where(page, at.id);
          return Math.hypot(p.x - at.x, p.z - at.z);
        },
        { timeout: 40_000 },
      )
      .toBeGreaterThan(0.5);
    await page.keyboard.up('w');
    await page.keyboard.down('Space');
    await expect
      .poll(async () => (await where(page, at.id)).awake, { timeout: 40_000 })
      .toBe(0);
    await page.keyboard.up('Space');
    await page.screenshot({ path: info.outputPath(`push-${what}-after.png`) });
    const now = await where(page, at.id);
    // Still an instance: only the car of the test is a model of its own.
    expect(now.gone).toBe(false);
    expect(now.real).toBe(1);
    if (what === 'motorbike') expect(now.fallen).toBeGreaterThan(0);

    // And everything stands at its place again afterwards.
    await page.evaluate(() => (window as Handle).__drive!.home());
    const back = await where(page, at.id);
    expect(Math.hypot(back.x - at.x, back.z - at.z)).toBeLessThan(0.001);
    expect(errors).toEqual([]);
  });
