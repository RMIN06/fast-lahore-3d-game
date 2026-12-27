import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { Contact } from '../src/driving/motion';
import type { Drive } from '../src/driving/drive';
import { startNewGame } from './helpers';

// M23: a hedge gives way under a car and lies flat; a wall stops it.

test.use({ viewport: { width: 960, height: 540 } });
type Handle = Window & {
  __drive?: Pick<Drive, 'now' | 'look' | 'place'> & {
    around: import('../src/driving/around').Around;
    fleet: import('../src/driving/fleet').Fleet;
  };
};

/** The car before a hedge that has a wall behind it, by the data of the campus. */
async function beforeAHedge(page: Page) {
  await page.waitForFunction(
    () => ((window as Handle).__drive?.fleet.parked.length ?? 0) > 0,
    undefined,
    { timeout: 60_000 },
  );
  return page.evaluate(async () => {
    const load = <T>(path: string) =>
      import(/* @vite-ignore */ path) as Promise<T>;
    const { driver } = await load<typeof import('../src/driving/hook')>(
      '/src/driving/hook.ts',
    );
    const { soft } = await load<typeof import('../src/driving/soft')>(
      '/src/driving/soft.ts',
    );
    const { Motion } = await load<typeof import('../src/driving/motion')>(
      '/src/driving/motion.ts',
    );
    const { SPECS } = await load<typeof import('../src/driving/specs')>(
      '/src/driving/specs.ts',
    );
    const drive = (window as Handle).__drive!;
    const list = Array.from({ length: 8 }, (): Contact => ({
      nx: 0,
      nz: 0,
      depth: 0,
      px: 0,
      pz: 0,
      what: '',
    }));
    for (const c of driver.rig!.colliders.values()) {
      if (!soft.isHedge(c.handle)) continue;
      const { x: hx } = c.halfExtents() as { x: number };
      if (hx < 5) continue;
      const at = c.translation(),
        q = c.rotation(),
        turn = 2 * Math.atan2(q.y, q.w),
        cos = Math.cos(turn),
        sin = Math.sin(turn);
      for (const along of [0, 0.3, -0.3, 0.6, -0.6])
        for (const side of [1, -1]) {
          const place = (far: number) => ({
            x: at.x + cos * hx * along + sin * far * side,
            z: at.z - sin * hx * along + cos * far * side,
          });
          const yaw = Math.atan2(-cos * side, sin * side);
          const m = new Motion(SPECS.sedan);
          let free = true,
            wall = 0;
          for (let far = -8; far < 16 && !wall && free; far += 0.4) {
            if (Math.abs(far) < 2.9) continue;
            m.put({ ...place(far), y: 0.2, yaw }, drive.around);
            const n = drive.around.contacts(m, list);
            if (n && far > 7 && !list[0]!.what && !list[0]!.kind) wall = far;
            else free = n === 0 && Math.abs(m.y) < 0.3;
          }
          if (!wall || !free) continue;
          const start = place(-7.5);
          const car = drive.place(
            'sedan',
            [start.x, 0.2, start.z],
            yaw,
            0xb0b4b8,
          );
          car.enter(true);
          return { start, wall, hedge: place(0) };
        }
    }
    throw new Error('no hedge with a wall behind it');
  });
}
const now = (page: Page) =>
  page.evaluate(() => {
    const v = (window as Handle).__drive!.now()!;
    return { x: v.position[0], z: v.position[2], speed: v.speed };
  });
const lying = (page: Page) =>
  page.evaluate(async () => {
    const path = '/src/state/flat.ts';
    const { flat } = (await import(
      /* @vite-ignore */ path
    )) as typeof import('../src/state/flat');
    return flat.lying;
  });

test('a car goes through a hedge, which lies flat behind it, and stops at the wall', async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = (name: string) =>
    page.screenshot({ path: info.outputPath(`${name}.png`) });
  await startNewGame(page);
  const { start, wall, hedge } = await beforeAHedge(page);
  const gone = async () => {
    const at = await now(page);
    return Math.hypot(at.x - start.x, at.z - start.z);
  };
  await expect
    .poll(
      () =>
        page.evaluate(() => (window as Handle).__drive!.look().vehicle?.model),
      { timeout: 30_000 },
    )
    .toBe(true);
  await page.waitForTimeout(1200);
  await shot('before');
  expect(await lying(page)).toBe(0);
  await page.keyboard.down('w');
  await expect
    .poll(gone, { timeout: 30_000, intervals: [50] })
    .toBeGreaterThan(6);
  await shot('in');
  // Nothing ends the way before the wall does.
  await page.waitForTimeout(4000);
  const end = await now(page);
  expect(end.speed).toBeLessThan(0.5);
  expect(await lying(page)).toBeGreaterThan(0);
  const way = await gone();
  expect(way).toBeGreaterThan(10);
  expect(way).toBeLessThan(7.5 + wall + 1.5);
  // On the far side of the hedge.
  expect(Math.hypot(end.x - hedge.x, end.z - hedge.z)).toBeGreaterThan(3);
  await page.keyboard.up('w');
  // The camera looks along the car; from the side one sees the gap behind it.
  await page.waitForTimeout(500);
  await shot('behind');
  expect(errors).toEqual([]);
});
