import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { InstancedMesh, Object3D } from 'three';
import { startNewGame } from './helpers';

// M23: a crash into a house cracks the pane behind it (6 m/s) or breaks it (12 m/s).
// The crash is told by hand, so no car has to be driven there.

test.use({ viewport: { width: 960, height: 540 } });

interface Shown {
  garage: { root: Object3D };
  home(): void;
}
type Handle = Window & { __drive?: Shown };

/** Tells a crash before the first window of a block and stands the player there. */
const crashAt = (page: Page, block: string, speed: number) =>
  page.evaluate(
    async ([id, v]) => {
      const load = (path: string) => import(/* @vite-ignore */ path);
      const { driveEvents } = (await load(
        '/src/driving/events.ts',
      )) as typeof import('../src/driving/events');
      const { loadedCampus } = (await load(
        '/src/world/campus.ts',
      )) as typeof import('../src/world/campus');
      const { usePlayerStore } = (await load(
        '/src/state/player-store.ts',
      )) as typeof import('../src/state/player-store');
      const drive = (window as Handle).__drive!;
      const panes = drive.garage.root
        .getObjectByName('broken-glass')!
        .children.at(0) as InstancedMesh;
      const next = () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        );
      drive.home();
      await next();
      const p = loadedCampus.campus.buildings.find(
        (b) => b.id === id,
      )!.footprint!;
      const area = p.reduce((s, q, k) => {
        const r = p[(k + 1) % p.length]!;
        return s + q[0] * r[1] - r[0] * q[1];
      }, 0);
      const out = Math.sign(area);
      for (let i = 0; i < p.length; i += 1) {
        const a = p[i]!,
          b = p[(i + 1) % p.length]!,
          l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (let t = 2; t < l - 2; t += 1.5) {
          const x = a[0] + ((b[0] - a[0]) * t) / l,
            z = a[1] + ((b[1] - a[1]) * t) / l,
            nx = (out * (b[1] - a[1])) / l,
            nz = (-out * (b[0] - a[0])) / l;
          driveEvents.crash({
            vehicle: 'test',
            driven: true,
            speed: v,
            x,
            y: 0,
            z,
            nx,
            nz,
            what: 'wall',
          });
          await next();
          if (!panes.count) continue;
          usePlayerStore.getState().requestTeleport({
            position: [x + nx * 4.5, 0.1, z + nz * 4.5],
            yaw: Math.atan2(nx, nz),
          });
          return {
            count: panes.count,
            kind: panes.geometry.getAttribute('look').getX(0),
          };
        }
      }
      return { count: 0, kind: 0 };
    },
    [block, speed] as const,
  );

test('a hard hit cracks the glass of a block, a harder one breaks it, home() mends it', async ({
  page,
}, info) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && /shader|WebGL/i.test(m.text()))
      errors.push(m.text());
  });
  await startNewGame(page);
  await page.waitForFunction(
    () => (window as Handle).__drive !== undefined,
    undefined,
    { timeout: 60_000 },
  );
  for (const block of ['F', 'C'])
    for (const [speed, kind] of [
      [6, 1],
      [12, 2],
    ] as const) {
      expect(await crashAt(page, block, speed)).toEqual({ count: 1, kind });
      await page.waitForTimeout(900);
      await info.attach(`${block}-${speed}`, {
        body: await page.screenshot(),
        contentType: 'image/png',
      });
    }
  // Two meshes and no more: panes and shards.
  const after = await page.evaluate(() => {
    const drive = (window as Handle).__drive!;
    const root = drive.garage.root.getObjectByName('broken-glass')!;
    const before = root.children.length;
    drive.home();
    return { before, left: root.children.filter((c) => c.visible).length };
  });
  expect(after).toEqual({ before: 2, left: 0 });
  expect(errors).toEqual([]);
});
