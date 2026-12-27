import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startNewGame } from './helpers';

// Rain dash: an umbrella that turned over comes back by itself in a block and
// under a roof, and nowhere else. The rules for every roof of the campus are in
// src/minigames/world/rain/roofs.test.ts; here the running game is asked.

test.use({ viewport: { width: 960, height: 540 } });

/** Work inside the running game: `game`, `player`, `ground(x, z)` and `layout(id)`. */
const inside = <T>(page: Page, work: string): Promise<T> =>
  page.evaluate(async (code) => {
    const at = (p: string) => import(/* @vite-ignore */ p);
    const store = await at('/src/state/minigame-store.ts');
    const { walkMap } = await at('/src/state/npc-store.ts');
    const routes = await at('/src/minigames/world/routes.ts');
    const { interiorLayouts } = await at('/src/world/interiors.ts');
    const { loadedCampus } = await at('/src/world/campus.ts');
    return new Function('game', 'player', 'ground', 'layout', code)(
      store.sessionRef.current?.inner,
      store.physicsRef.current.player,
      (x: number, z: number) => routes.ground(walkMap.query, [x, 0, z], 0.6),
      (id: string) =>
        interiorLayouts(loadedCampus.campus).find(
          (l: { buildingId: string }) => l.buildingId === id,
        ),
    );
  }, work) as Promise<T>;

const CALM =
  'Object.assign(game.storm, { nextGust: 99, gustLeft: 0, nextBurst: 99, burst: 0 });';
const over = (page: Page) => inside<boolean>(page, 'return game.dash.over');
const hall = (id: string) => `(() => {
  const l = layout('${id}'), { origin, u, v } = l.frame,
    a = (l.hall.u0 + l.hall.u1) / 2, b = l.lane;
  return [origin[0] + u[0] * a + v[0] * b, l.ground, origin[1] + u[1] * a + v[1] * b];
})()`;

/** A gust turns it over in the open; then one stands at `spot`. Rain-dash seconds until it is whole. */
async function standAt(page: Page, spot: string, limit: number) {
  await inside(
    page,
    `Object.assign(game.dash, { time: 0, wet: 0, worst: 0, lost: 0, pages: 5, grace: 0 });
     player.teleport([...game.from]); ${CALM}`,
  );
  await page.waitForTimeout(700);
  await inside(page, 'game.storm.nextGust = 0.05');
  await expect.poll(() => over(page), { timeout: 30_000 }).toBe(true);
  return inside<number | null>(
    page,
    `${CALM}
     const p = ${spot};
     if (!p) throw new Error('no place to stand');
     const t0 = game.dash.time;
     // The jump there counts as a very fast run: nobody shall slip from it.
     game.dash.sinceSlip = -99;
     player.teleport([p[0], p[1] + 0.05, p[2]]);
     return new Promise((done) => {
       const look = () => {
         const t = game.dash.time - t0;
         if (!game.dash.over) done(t);
         else if (t > ${limit}) done(null);
         else requestAnimationFrame(look);
       };
       look();
     });`,
  );
}

test('a roof brings the umbrella back, a tree does not', async ({ page }) => {
  test.setTimeout(240_000);
  await page.routeWebSocket(/.*/, () => {});
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startNewGame(page);
  await page.evaluate(async () => {
    const at = (p: string) => import(/* @vite-ignore */ p);
    (await at('/src/state/minigame-store.ts')).useMiniGameStore
      .getState()
      .start('raindash', 'gate-library');
  });
  await page.getByTestId('card-start').click({ timeout: 60_000 });
  await expect
    .poll(
      () =>
        inside<boolean>(
          page,
          'return game?.dash?.time > 0 && game.roofs.ready',
        ),
      { timeout: 60_000 },
    )
    .toBe(true);
  // Friend and office do not matter here.
  await inside(page, 'game.away = () => 99');

  const roofs: [string, string][] = [
    ['hall of A', hall('A')],
    ['hall of F', hall('F')],
    ['covered way of D', 'ground(57, 117)'],
    ['roof at gate 5', 'ground(10, -2)'],
    ['porch below trees', 'ground(54, 54)'],
    ['porch at the door of F', 'ground(120.5, 152.7)'],
  ];
  for (const [name, spot] of roofs) {
    const t = await standAt(page, spot, 4);
    expect(t, name).not.toBeNull();
    expect(t!, name).toBeGreaterThan(1.15);
    expect(t!, name).toBeLessThan(2.3);
  }
  const open: [string, string][] = [
    ['tree', 'game.trees.find((p) => game.roofs.over(p) === 0)'],
    ['the start', '[...game.from]'],
  ];
  for (const [name, spot] of open)
    expect(await standAt(page, spot, 4), name).toBeNull();
  await expect(page.getByTestId('minigame-hud')).toContainText(
    'get under a roof',
  );
  expect(errors).toEqual([]);
});
