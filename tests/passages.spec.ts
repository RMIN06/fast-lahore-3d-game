import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startNewGame } from './helpers';

// Walks through every passage between two blocks in the running game, both ways, at 20
// and at 60 pictures a second. Unit tests do the same with the physics alone.

test.use({ viewport: { width: 1280, height: 720 } });

/** Holds the page down to this many pictures a second. */
const slowDown = (page: Page, fps: number) =>
  page.addInitScript((every) => {
    const next = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (call) => {
      const due = Math.floor(performance.now() / every) + 1;
      const wait = (t: number): number =>
        performance.now() / every >= due ? (call(t), 0) : next(wait);
      return next(wait);
    };
  }, 1000 / fps);

const routesOf = (page: Page) =>
  page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const [{ passageRoutes }, { interiorLayouts }, { loadedCampus }] =
      (await Promise.all(
        [
          '/src/dev/passage-route.ts',
          '/src/world/interiors.ts',
          '/src/world/campus.ts',
        ].map(load),
      )) as [
        typeof import('../src/dev/passage-route'),
        typeof import('../src/world/interiors'),
        typeof import('../src/world/campus'),
      ];
    return passageRoutes(interiorLayouts(loadedCampus.campus));
  });

/** Holds the forward key and turns at every corner; the position comes from the game. */
async function walk(page: Page, points: [number, number, number][]) {
  const place = (from: number) =>
    page.evaluate(
      async ([route, i]) => {
        const path = '/src/state/player-store.ts';
        const { usePlayerStore } = (await import(
          /* @vite-ignore */ path
        )) as typeof import('../src/state/player-store');
        const { position, requestTeleport } = usePlayerStore.getState();
        const at = i ? position : route[0]!,
          to = route[i + 1]!;
        requestTeleport({
          position: [at[0], at[1] + (i ? 0 : 0.05), at[2]],
          yaw: Math.atan2(at[0] - to[0], at[2] - to[2]),
        });
      },
      [points, from] as const,
    );
  await place(0);
  await page.waitForTimeout(2500);
  const seen = {
    low: Infinity,
    high: -Infinity,
    calls: 0,
    triangles: 0,
    fps: 999,
    at: '',
  };
  await page.keyboard.down('KeyW');
  for (let i = 1; i < points.length; i += 1) {
    const leg = await page.evaluate(
      async ([[x, , z], last]) => {
        const path = '/src/state/player-store.ts';
        const { usePlayerStore } = (await import(
          /* @vite-ignore */ path
        )) as typeof import('../src/state/player-store');
        const read = (id: string) =>
          Number(document.querySelector(`[data-testid="${id}"]`)?.textContent);
        const out = {
          low: Infinity,
          high: -Infinity,
          calls: 0,
          triangles: 0,
          fps: 999,
          at: '',
          there: false,
        };
        const end = performance.now() + 40_000;
        let near = Infinity;
        while (performance.now() < end) {
          const [px, py, pz] = usePlayerStore.getState().position;
          out.low = Math.min(out.low, py);
          out.high = Math.max(out.high, py);
          if (read('draw-calls') > out.calls) {
            out.calls = read('draw-calls');
            out.at = `${px.toFixed(1)},${py.toFixed(1)},${pz.toFixed(1)}, ${read('npc-rendered')} people`;
          }
          out.triangles = Math.max(out.triangles, read('triangles'));
          out.fps = Math.min(out.fps, read('fps'));
          const d = Math.hypot(px - x, pz - z);
          // At a corner, or just past it.
          if (d < (last ? 0.6 : 0.3) || (near < 0.8 && d > near + 0.05)) {
            out.there = true;
            break;
          }
          near = Math.min(near, d);
          await new Promise((r) => setTimeout(r, 30));
        }
        return out;
      },
      [points[i]!, i === points.length - 1] as const,
    );
    expect(leg.there, `reaches corner ${i}`).toBe(true);
    seen.low = Math.min(seen.low, leg.low);
    seen.high = Math.max(seen.high, leg.high);
    if (leg.calls > seen.calls)
      Object.assign(seen, { calls: leg.calls, at: leg.at });
    seen.triangles = Math.max(seen.triangles, leg.triangles);
    seen.fps = Math.min(seen.fps, leg.fps);
    if (i < points.length - 1) await place(i);
  }
  await page.keyboard.up('KeyW');
  return seen;
}

for (const fps of [20, 60])
  test(`every passage between the blocks can be walked both ways at ${fps} pictures a second`, async ({
    page,
  }) => {
    test.setTimeout(600_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    if (fps < 60) await slowDown(page, fps);
    await startNewGame(page, { graphics: 'medium' });
    const routes = await routesOf(page);
    expect(routes.length).toBeGreaterThan(2);
    for (const { id, points } of routes)
      for (const way of [points, [...points].reverse()]) {
        const r = await walk(page, way);
        console.log(
          id,
          way === points ? 'there' : 'back',
          fps,
          JSON.stringify(r),
        );
        const floors = points.map((p) => p[1]);
        expect(r.low, id).toBeGreaterThan(Math.min(...floors) - 0.06);
        expect(r.high, id).toBeLessThan(Math.max(...floors) + 0.15);
        expect.soft(r.calls, id).toBeLessThanOrEqual(250);
        expect.soft(r.triangles, id).toBeLessThanOrEqual(800_000);
      }
    expect(errors).toEqual([]);
  });
