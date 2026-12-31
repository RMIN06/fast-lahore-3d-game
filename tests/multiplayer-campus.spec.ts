import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { Around } from '../src/driving/around';
import type { Drive } from '../src/driving/drive';
import type { Wearing } from '../src/driving/damage';
import type { Fleet, Vehicle } from '../src/driving/fleet';
import { openFriends, startRooms } from './multiplayer-helpers';
import type { Friends } from './multiplayer-helpers';

// What one friend does to the campus, the other one sees, with a picture of each:
// a pole that leans, a hedge that lies, a car that burns; and he stands in the photo.
const SHOTS = process.env.SHOTS ?? '.superpowers/shots';
interface Post {
  stage: number;
  lean: number;
}
type Handle = Window & {
  __drive?: Pick<Drive, 'place'> & {
    fleet: Fleet;
    vehicle?: Vehicle;
    around: Around;
    parts: unknown[];
  };
};
type Spot = { x: number; y: number; z: number };

let stop: (() => Promise<void>) | undefined;
let friends: Friends | undefined;
const errors: string[] = [];
test.beforeAll(async ({ browser }) => {
  test.setTimeout(300_000);
  stop = await startRooms();
  friends = await openFriends(browser, 2, {
    games: [
      { name: 'Ali', body: 'Male' },
      { name: 'Bilal', body: 'Male' },
    ],
  });
  for (const page of friends.pages) {
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addStyleTag({ content: '.dev-overlay{display:none}' });
    await page.evaluate(async () => {
      // Ten in the morning in Lahore, a Monday.
      const time = '/src/state/clock-store.ts';
      const { gameClock } = await import(/* @vite-ignore */ time);
      const since = Date.now();
      gameClock.now = () => Date.UTC(2026, 2, 16, 5) + Date.now() - since;
      const door = '/src/multiplayer/open.ts';
      const { useFriendsStore } = await import(/* @vite-ignore */ door);
      await useFriendsStore.getState().open();
      useFriendsStore.getState().close();
    });
    await page.waitForFunction(
      () => ((window as Handle).__drive?.fleet.parked.length ?? 0) > 0,
      undefined,
      { timeout: 90_000 },
    );
  }
});
test.afterAll(async () => {
  await friends?.close();
  await stop?.();
});
const two = () => friends!.pages as [Page, Page];

/** Stands `far` metres from there and looks at it. */
const lookAt = async (page: Page, at: Spot, far: number) => {
  const found = await page.evaluate(
    async ([{ x, y, z }, most]) => {
      const { around } = (window as Handle).__drive!;
      const file = '/src/state/player-store.ts';
      const { usePlayerStore } = await import(/* @vite-ignore */ file);
      for (let k = 0; k < 96; k += 1) {
        const yaw = (k * Math.PI) / 8;
        const r = most - Math.floor(k / 16) * 1.5;
        if (r < 3) break;
        const px = x + Math.sin(yaw) * r,
          pz = z + Math.cos(yaw) * r;
        const floor = around.floor(px, pz, y);
        if (floor === undefined || Math.abs(floor - y) > 0.4) continue;
        let free = true;
        for (let s = 3; s <= r && free; s += 0.5)
          free = around.free(x + Math.sin(yaw) * s, y, z + Math.cos(yaw) * s);
        if (!free) continue;
        usePlayerStore
          .getState()
          .requestTeleport({ position: [px, floor + 0.2, pz], yaw });
        return true;
      }
      return false;
    },
    [at, far] as const,
  );
  expect(found).toBe(true);
};

/** Drives at one after the other until one gives way; tells which. */
const ram = (page: Page, what: 'pole' | 'hedge') =>
  page.evaluate(async (kind) => {
    const drive = (window as Handle).__drive!;
    const { around, parts } = drive;
    const store = '/src/state/flat.ts';
    const { flat } = await import(/* @vite-ignore */ store);
    const file = '/src/driving/api.ts';
    const { leave } = await import(/* @vite-ignore */ file);
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const poles = (
      parts.find((p) => (p as { poles?: unknown }).poles) as {
        poles: { at: Spot[]; posts: Post[] }[];
      }
    ).poles;
    const goals: { i: number; at: Spot; done: () => boolean }[] =
      kind === 'pole'
        ? poles.map((p, i) => ({
            i,
            at: p.at[0]!,
            done: () => p.posts[0]!.stage > 0,
          }))
        : (flat.plants as (Spot & { kind: string })[]).flatMap((p, i) =>
            p.kind === 'hedge'
              ? [{ i, at: { ...p, y: p.y ?? 0 }, done: () => flat.isFlat(i) }]
              : [],
          );
    const step = kind === 'hedge' ? Math.ceil(goals.length / 300) : 1;
    let tries = 0;
    for (let g = 0; g < goals.length && tries < 14; g += step) {
      const { i, at, done } = goals[g]!;
      for (let k = 0; k < 8; k += 1) {
        const yaw = (k * Math.PI) / 4;
        const cos = Math.cos(yaw),
          sin = Math.sin(yaw);
        const x = at.x - cos * 7,
          z = at.z + sin * 7;
        const y = around.floor(x, z, at.y);
        if (y === undefined || Math.abs(y - at.y) > 0.4) continue;
        let free = true;
        for (let s = -3; s <= 5.5 && free; s += 0.5)
          for (const side of [-1, 0, 1])
            free &&= around.free(
              x + cos * s + sin * side,
              y,
              z - sin * s + cos * side,
            );
        if (!free) continue;
        tries += 1;
        drive.place('sedan', [x, y, z], yaw, 0x9c1a1c).enter(true);
        await frame();
        const car = drive.vehicle!;
        car.motion.vx = cos * 10;
        car.motion.vz = -sin * 10;
        const until = performance.now() + 2500;
        while (!done() && performance.now() < until) await frame();
        if (done()) return { i, at: { x: at.x, y, z: at.z } };
        leave(true);
        await frame();
        break;
      }
    }
    return undefined;
  }, what);
const getOut = (page: Page) =>
  page.evaluate(async () => {
    const file = '/src/driving/api.ts';
    const { leave } = await import(/* @vite-ignore */ file);
    leave(true);
  });

test('a pole he drives against leans for both', async () => {
  test.setTimeout(150_000);
  const [a, b] = two();
  const hit = await ram(a, 'pole');
  expect(hit).toBeDefined();
  const lean = (page: Page) =>
    page.evaluate((i) => {
      const part = (window as Handle).__drive!.parts.find(
        (p) => (p as { poles?: unknown }).poles,
      ) as { poles: { posts: Post[] }[] };
      return part.poles[i]!.posts[0]!.stage;
    }, hit!.i);
  await expect
    .poll(async () => (await lean(b)) === (await lean(a)), { timeout: 15_000 })
    .toBe(true);
  expect(await lean(b)).toBeGreaterThan(0);
  await lookAt(b, hit!.at, 7);
  await b.waitForTimeout(2500);
  await b.screenshot({ path: `${SHOTS}/campus-pole.png` });
  await getOut(a);
});

test('a hedge he drives through lies for both', async () => {
  test.setTimeout(150_000);
  const [a, b] = two();
  const hit = await ram(a, 'hedge');
  expect(hit).toBeDefined();
  await expect
    .poll(
      () =>
        b.evaluate(async (i) => {
          const store = '/src/state/flat.ts';
          const { flat } = await import(/* @vite-ignore */ store);
          return flat.isFlat(i) as boolean;
        }, hit!.i),
      { timeout: 15_000 },
    )
    .toBe(true);
  await getOut(a);
  await lookAt(b, hit!.at, 6);
  await b.waitForTimeout(2000);
  await b.screenshot({ path: `${SHOTS}/campus-hedge.png` });
});

test('his burning car burns for both, and is burnt out for both', async () => {
  test.setTimeout(150_000);
  const [a, b] = two();
  const at = await a.evaluate(async () => {
    const drive = (window as Handle).__drive!;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const ledger = (
      drive.parts.find((p) => (p as Partial<Wearing>).ledger) as Wearing
    ).ledger;
    const specs = '/src/driving/specs.ts';
    const { SPECS } = (await import(
      /* @vite-ignore */ specs
    )) as typeof import('../src/driving/specs');
    // One of the cars on the yard that may burn: not beside a place of prayer.
    const store = '/src/state/player-store.ts';
    const { usePlayerStore } = await import(/* @vite-ignore */ store);
    for (const p of drive.fleet.parked) {
      if (!p.id.startsWith('yard:') || p.kind === 'bike' || p.gone) continue;
      usePlayerStore
        .getState()
        .requestTeleport({ position: [p.x, p.y + 0.2, p.z + 4], yaw: 0 });
      for (let i = 0; i < 20; i += 1) await frame();
      const c = ledger.of(p.id, SPECS[p.kind]);
      c.damage = 100;
      const until = performance.now() + 2500;
      const fire = '/src/driving/burn.ts';
      const { fireNow } = await import(/* @vite-ignore */ fire);
      while (!fireNow.at && !c.dead && performance.now() < until) await frame();
      if (fireNow.at) return { id: p.id, x: p.x, y: p.y, z: p.z };
    }
    return undefined;
  });
  expect(at).toBeDefined();
  await lookAt(b, at!, 12);
  await expect
    .poll(
      () =>
        b.evaluate(async () => {
          const fire = '/src/driving/burn.ts';
          const { fireNow } = await import(/* @vite-ignore */ fire);
          return Boolean(fireNow.at);
        }),
      { timeout: 10_000 },
    )
    .toBe(true);
  await b.waitForTimeout(800);
  await b.screenshot({ path: `${SHOTS}/campus-fire.png` });
  const state = (page: Page) =>
    page.evaluate((id) => {
      const c = (
        (window as Handle).__drive!.parts.find(
          (p) => (p as Partial<Wearing>).ledger,
        ) as Wearing
      ).ledger.get(id);
      return `${c?.dead} ${c?.burnt}`;
    }, at!.id);
  await expect.poll(() => state(a), { timeout: 40_000 }).toBe('true true');
  await expect
    .poll(async () => (await state(b)) === (await state(a)), {
      timeout: 15_000,
    })
    .toBe(true);
  await b.waitForTimeout(1500);
  await b.screenshot({ path: `${SHOTS}/campus-burnt.png` });
  expect(errors).toEqual([]);
});

test('he stands in the row of the group photo', async () => {
  test.setTimeout(150_000);
  const [a, b] = two();
  for (const page of [a, b])
    await page.evaluate(async () => {
      const file = '/src/group-photo/place.ts';
      const { photoLandmark } = await import(/* @vite-ignore */ file);
      const store = '/src/state/player-store.ts';
      const { usePlayerStore } = await import(/* @vite-ignore */ store);
      const [x, z] = photoLandmark();
      usePlayerStore
        .getState()
        .requestTeleport({ position: [x + 6, 0.5, z + 6], yaw: 0 });
    });
  for (const page of [a, b])
    await page.waitForFunction(
      () => window.__groupPhoto?.report().every((p) => p.ready),
      undefined,
      { timeout: 60_000 },
    );
  await b.evaluate(() => window.__groupPhoto!.visit(4));
  await b.waitForTimeout(1500);
  await a.evaluate(() => window.__groupPhoto!.visit());
  await expect(a.locator('.interact-prompt')).toContainText('Take their photo');
  await a.keyboard.press('KeyE');
  await expect(a.getByTestId('group-photo')).toHaveAttribute(
    'data-phase',
    'ready',
    { timeout: 40_000 },
  );
  const names = () =>
    a.evaluate(() => window.__groupPhoto!.report().map((p) => p.name));
  expect(await names()).toContain('Friend 2');
  const drawn = () => a.evaluate(() => window.__friends!()[0]!.visible);
  expect(await drawn()).toBe(false);
  await a.waitForTimeout(1000);
  await a.screenshot({ path: `${SHOTS}/campus-photo.png` });
  await a.keyboard.press('Enter');
  await expect(a.getByTestId('group-photo')).toHaveAttribute(
    'data-phase',
    'after',
    { timeout: 20_000 },
  );
  await a.keyboard.press('KeyE');
  await expect.poll(names, { timeout: 40_000 }).not.toContain('Friend 2');
  await expect.poll(drawn, { timeout: 5_000 }).toBe(true);
  expect(errors).toEqual([]);
});
