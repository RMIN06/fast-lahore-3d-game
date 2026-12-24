import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startNewGame, teleport } from './helpers';

// Pictures from the side of the player on every kind of seat, to be looked at:
// hips on the seat, feet on the floor. The measuring is in people-seat.test.ts.

test.use({ viewport: { width: 720, height: 540 } });
const OUT = 'reference/out/seats';
const BARE =
  'main > :not(canvas):not(:first-child), .hud, .dev-overlay { visibility: hidden !important }';

/** Seats by the furniture under them; outdoors by area, height of the seat and how many to pass over. */
const KINDS = [
  'chair_shell',
  'chair_tablet',
  'chair_swivel',
  'chair_bent',
  'chair_cafe',
  'aud_seat',
  'sofa_two',
  'sofa_cream',
  'bench_steel',
  'bench_wood',
  'lawns-central:0.441',
  'lawns-south:0.452',
  'lawns-south:0.489',
  'lawns-central:0.475',
  'new-cafe:0.455:20',
];

/** Everything the page is asked for; the modules are the ones the game uses. */
const load = (page: Page) =>
  page.evaluate(async () => {
    const get = (path: string) => import(/* @vite-ignore */ path);
    const [seats, tasks, player, shot, campus, interiors, fixtures] =
      await Promise.all(
        [
          '/src/state/seats.ts',
          '/src/state/task-store.ts',
          '/src/state/player-store.ts',
          '/src/dev/room-start.ts',
          '/src/world/campus.ts',
          '/src/world/interiors.ts',
          '/src/systems/fixtures.ts',
        ].map(get),
      );
    Object.assign(window, {
      __seats: { seats, tasks, player, shot, campus, interiors, fixtures },
    });
  });

/** Walks up to a seat of this kind that is open to one side; returns its id. */
const goTo = (page: Page, kind: string) =>
  page.evaluate((wanted) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- modules loaded by path have no types here
    const { __seats: m } = window as any;
    const { campus } = m.campus.loadedCampus;
    const items = m.fixtures.campusFurniture(
      campus,
      m.interiors.interiorLayouts(campus),
    ) as { position: number[]; model: string }[];
    const [area, height, skip = 0] = wanted.split(':');
    let left = Number(skip);
    let best,
      least = Infinity;
    for (const f of m.tasks.taskData().fixtures) {
      if (!['seat', 'pc', 'bench'].includes(f.kind)) continue;
      const under = m.seats.seatAt(f.position);
      if (
        height
          ? f.areaId !== area || under?.height !== Number(height)
          : under?.item?.model !== wanted
      )
        continue;
      if (left-- > 0) continue;
      const [x, y, z] = f.position as [number, number, number];
      const near = items.filter(
        (i) =>
          Math.abs(i.position[1]! - y) < 1 &&
          Math.hypot(i.position[0]! - x, i.position[2]! - z) < 4,
      );
      for (const side of [1, -1]) {
        const cx = Math.cos(f.yaw) * side,
          cz = -Math.sin(f.yaw) * side;
        // What stands between the camera and the seat?
        let bad = 0;
        for (let far = 0.7; far < 2.4; far += 0.4)
          bad += near.filter(
            (i) =>
              i !== under.item &&
              Math.hypot(
                i.position[0]! - x - cx * far,
                i.position[2]! - z - cz * far,
              ) < 0.55,
          ).length;
        if (bad < least && !(skip && best && best.f !== f))
          [best, least] = [{ f, cx, cz }, bad];
      }
    }
    if (!best) return undefined;
    const { f, cx, cz } = best;
    const [x, y, z] = f.position;
    m.shot.useRoomShot.setState({
      shot: {
        eye: [x + cx * 2.1, y + 0.95, z + cz * 2.1],
        look: [x - Math.sin(f.yaw) * 0.15, y + 0.6, z - Math.cos(f.yaw) * 0.15],
        fov: 46,
        solo: false,
      },
    });
    m.player.usePlayerStore.getState().setMode('third');
    m.tasks.useTaskStore.getState().setSeated(undefined);
    m.player.usePlayerStore
      .getState()
      .requestTeleport({ position: f.position, yaw: f.yaw });
    return f.id as string;
  }, kind);

const sit = (page: Page, id: string) =>
  page.evaluate((wanted) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- as above
    const { __seats: m } = window as any;
    const f = m.tasks
      .taskData()
      .fixtures.find((x: { id: string }) => x.id === wanted);
    const { usePlayerStore } = m.player;
    usePlayerStore.setState({ teleport: undefined });
    m.tasks.useTaskStore.getState().setFocus({
      type: 'fixture',
      id: f.id,
      label: f.label,
      fixture: f,
    });
  }, id);

for (const body of ['Male', 'Female'] as const)
  test(`${body}: a picture from the side on every kind of seat`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    mkdirSync(OUT, { recursive: true });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await startNewGame(page, { body, graphics: 'medium' });
    await page.getByRole('checkbox', { name: 'Labels' }).uncheck();
    await load(page);
    for (const kind of KINDS) {
      const id = await goTo(page, kind);
      expect(id, `a seat of the kind ${kind}`).toBeDefined();
      await page.waitForTimeout(700);
      // Focus and key in one go: the game looks for the nearest thing by itself 10 times a second.
      await expect(async () => {
        await sit(page, id!);
        await page.keyboard.press('KeyE');
        await page.waitForTimeout(120);
        const seated = await page.evaluate(
          () =>
            // eslint-disable-next-line @typescript-eslint/no-explicit-any -- as above
            (window as any).__seats.tasks.useTaskStore.getState().seated?.id,
        );
        expect(seated).toBe(id);
      }).toPass({ timeout: 15_000 });
      await page.waitForTimeout(2200);
      await page.screenshot({
        path: `${OUT}/${body.toLowerCase()}-${kind.replaceAll(':', '-')}.jpg`,
        quality: 80,
        type: 'jpeg',
        style:
          'main > :not(canvas):not(:first-child), .hud, .dev-overlay { visibility: hidden !important }',
      });
    }
    expect(errors).toEqual([]);
  });

test('people in the cafe sit on chairs that are drawn, also seen from the gallery', async ({
  page,
}) => {
  test.setTimeout(240_000);
  mkdirSync(OUT, { recursive: true });
  await startNewGame(page, { graphics: 'medium' });
  await expect(page.getByTestId('npc-status')).toHaveText('ready', {
    timeout: 60_000,
  });
  await page.getByRole('checkbox', { name: 'Labels' }).uncheck();
  await page.keyboard.press('KeyT');
  const panel = page.getByRole('dialog', { name: 'Time panel' });
  await panel.getByRole('combobox', { name: 'Day' }).selectOption('Mon');
  await panel.getByLabel('Time', { exact: true }).fill('12:55');
  await panel.getByRole('button', { name: 'Set time' }).click();
  await page.keyboard.press('KeyT');
  await teleport(page, 'room:F-G-CAFE');
  await load(page);
  await page.waitForFunction(() => window.__acts?.nearest('sit'), null, {
    timeout: 60_000,
  });
  await page.waitForTimeout(6000);
  const calls = async () =>
    Number(await page.getByTestId('draw-calls').textContent());
  const hall = await calls();
  await page.screenshot({
    path: `${OUT}/cafe.jpg`,
    style: BARE,
    type: 'jpeg',
    quality: 80,
  });
  // On the gallery, looking down through the opening in the floor.
  await page.evaluate(async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- as above
    const { __seats: m } = window as any;
    const path = '/src/systems/interior.ts';
    const { toWorld } = await import(/* @vite-ignore */ path);
    const layout = m.interiors
      .interiorLayouts(m.campus.loadedCampus.campus)
      .find((l: { buildingId: string }) => l.buildingId === 'F');
    const { rect: r } = layout.voids[0];
    const base = layout.floors.find(
      (f: { floorId: string }) => f.floorId === '1',
    ).base;
    const v = (r.v0 + r.v1) / 2;
    const [x, z] = toWorld(layout.frame, r.u0 - 0.7, v);
    const [lx, lz] = toWorld(layout.frame, r.u1, v);
    m.player.usePlayerStore.getState().setMode('first');
    m.player.usePlayerStore.getState().requestTeleport({
      position: [x, base + 0.05, z],
      yaw: Math.atan2(x - lx, z - lz),
    });
    m.shot.useRoomShot.setState({
      shot: {
        eye: [lx + (x - lx) * 0.3, base + 1.7, lz + (z - lz) * 0.3],
        look: [x, base - 3.6, z],
        fov: 70,
        solo: false,
      },
    });
  });
  await page.waitForTimeout(3000);
  const gallery = await calls();
  await page.screenshot({
    path: `${OUT}/gallery.jpg`,
    style: BARE,
    type: 'jpeg',
    quality: 80,
  });
  const below = await page.evaluate(() => {
    const out = { calls: 0, triangles: 0, chairs: 0 };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the scene is only there for tools
    (window as any).roomScene.traverseVisible((o: any) => {
      if (!/^furniture:(chair|table)_cafe:/.test(o.name)) return;
      out.calls += 1;
      out.triangles += (o.geometry.index.count / 3) * o.count;
      if (o.name.includes('chair')) out.chairs = o.count;
    });
    return out;
  });
  expect(below.chairs).toBeGreaterThan(20);
  console.log(
    `draw calls: cafe ${hall}, gallery ${gallery}; of the furniture below ${JSON.stringify(below)}`,
  );
});
