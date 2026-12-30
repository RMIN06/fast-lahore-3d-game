import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { Around } from '../src/driving/around';
import type { Drive } from '../src/driving/drive';
import type { Wearing } from '../src/driving/damage';
import type { Fleet, Vehicle } from '../src/driving/fleet';
import type { Fight } from '../src/fight/fight';
import type { Person } from '../src/fight/rules';
import { openFriends, startRooms } from './multiplayer-helpers';
import type { Friends } from './multiplayer-helpers';

// What one friend does, the other one sees: his dot on the round map, the bent car
// and the motorbike he ran over, that he is hurt, and his fight with a man of the campus.
const SHOTS = '.superpowers/shots';
type Handle = Window & {
  __drive?: Pick<Drive, 'place'> & {
    fleet: Fleet;
    vehicle?: Vehicle;
    around: Around;
    parts: unknown[];
  };
  __fight?: {
    fight: Fight;
    men(): Person[];
    why(at: [number, number, number]): string | undefined;
  };
};

let stop: (() => Promise<void>) | undefined;
let friends: Friends | undefined;
const errors: string[] = [];
test.describe.configure({ mode: 'serial' });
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
    await page.evaluate(async () => {
      const door = '/src/multiplayer/open.ts';
      const { useFriendsStore } = await import(/* @vite-ignore */ door);
      await useFriendsStore.getState().open();
      useFriendsStore.getState().close();
    });
    await page.waitForFunction(
      () =>
        ((window as Handle).__drive?.fleet.parked.length ?? 0) > 0 &&
        Boolean((window as Handle).__fight),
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

const seen = (page: Page) =>
  page.evaluate(() => {
    const f = window.__friends!()[0]!;
    return { act: f.act, health: f.sign?.health, drives: f.drives };
  });
/** Beside the friend, looking at him. */
const besideHim = (page: Page) =>
  page.evaluate(async () => {
    const player = '/src/state/player-store.ts';
    const { usePlayerStore } = await import(/* @vite-ignore */ player);
    const [x, y, z] = window.__friends!()[0]!.position as [
      number,
      number,
      number,
    ];
    usePlayerStore
      .getState()
      .requestTeleport({ position: [x, y + 0.2, z + 5], yaw: 0 });
  });

test('the friend is on the round map', async () => {
  const [a, b] = two();
  for (const page of [a, b]) {
    const dot = page.locator('.mini-map__friend');
    await expect(dot).toHaveCount(1);
    await expect(dot).toBeVisible();
  }
});

test('a motorbike he runs over lies there for both, and his car is bent for both', async () => {
  test.setTimeout(150_000);
  const [a, b] = two();
  const hit = await a.evaluate(async () => {
    const drive = (window as Handle).__drive!;
    const { fleet, around } = drive;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const file = '/src/driving/api.ts';
    const { leave } = await import(/* @vite-ignore */ file);
    const bikes = fleet.parked.filter(
      (p) => p.kind === 'bike' && p.id.startsWith('yard:') && !p.gone,
    );
    for (const p of bikes)
      for (let k = 0; k < 8; k += 1) {
        const yaw = (k * Math.PI) / 4,
          far = 5;
        const x = p.x - Math.cos(yaw) * far,
          z = p.z + Math.sin(yaw) * far;
        const y = around.floor(x, z, p.y);
        if (y === undefined || Math.abs(y - p.y) > 0.2) continue;
        let free = true;
        for (let s = -3; s <= 2.5 && free; s += 0.5)
          for (const side of [-1, 0, 1])
            free &&= around.free(
              x + Math.cos(yaw) * s + Math.sin(yaw) * side,
              y,
              z - Math.sin(yaw) * s + Math.cos(yaw) * side,
            );
        if (!free) continue;
        const was = bikes.map((q) => [q.x, q.z] as const);
        const v = drive.place('sedan', [x, y, z], yaw, 0x9c1a1c);
        v.enter(true);
        await frame();
        const car = drive.vehicle!;
        car.motion.vx = Math.cos(yaw) * 9;
        car.motion.vz = -Math.sin(yaw) * 9;
        for (let i = 0; i < 90; i += 1) await frame();
        const i = bikes.findIndex(
          (q, n) => Math.hypot(q.x - was[n]![0], q.z - was[n]![1]) > 0.15,
        );
        if (i >= 0) return bikes[i]!.id;
        leave(true);
        await frame();
      }
    return undefined;
  });
  expect(hit).toBeDefined();
  const bike = (page: Page) =>
    page.evaluate((id) => {
      const p = (window as Handle).__drive!.fleet.parked.find(
        (q) => q.id === id,
      )!;
      return [p.x, p.z, p.lean ?? 0].map((v) => Math.round(v * 10) / 10);
    }, hit);
  await expect
    .poll(async () => (await bike(a)).join() === (await bike(b)).join(), {
      timeout: 40_000,
    })
    .toBe(true);

  // Against a wall, as the driving itself tells it.
  await a.evaluate(async () => {
    const file = '/src/driving/events.ts';
    const { driveEvents } = await import(/* @vite-ignore */ file);
    const v = (window as Handle).__drive!.vehicle!;
    const { x, y, z, yaw } = v.motion;
    driveEvents.crash({
      vehicle: v.home ?? v.id,
      driven: true,
      speed: 13,
      x: x + Math.cos(yaw) * 2.3,
      y,
      z: z - Math.sin(yaw) * 2.3,
      nx: -Math.cos(yaw),
      nz: Math.sin(yaw),
      what: 'wall',
    });
  });
  const harm = (page: Page, friend: boolean) =>
    page.evaluate((other) => {
      const { parts, fleet, vehicle } = (window as Handle).__drive!;
      const v = other ? fleet.friends[0] : vehicle;
      const c = v && (parts[3] as Wearing).ledger.get(v.home ?? v.id);
      return c && [Math.round(c.damage), c.dents.length];
    }, friend);
  const own = await harm(a, false);
  expect(own![0]).toBeGreaterThan(20);
  await expect.poll(() => harm(b, true), { timeout: 20_000 }).toEqual(own);
  await besideHim(b);
  await b.waitForTimeout(1500);
  await b.screenshot({ path: `${SHOTS}/seen-car.png` });
  await a.evaluate(async () => {
    const file = '/src/driving/api.ts';
    const { leave } = await import(/* @vite-ignore */ file);
    leave(true);
  });
  await expect
    .poll(async () => (await seen(b)).drives, { timeout: 20_000 })
    .toBeFalsy();
});

test('he sees the blows and the man, and that somebody is hurt', async () => {
  test.setTimeout(200_000);
  const [a, b] = two();
  const man = await a.evaluate(async () => {
    const player = '/src/state/player-store.ts';
    const { usePlayerStore } = await import(/* @vite-ignore */ player);
    const frames = async (n: number) => {
      for (let i = 0; i < n; i += 1)
        await new Promise((r) => requestAnimationFrame(r));
    };
    const f = (window as Handle).__fight!;
    const until = performance.now() + 90_000;
    // Two games on one computer are slow: a press is forgotten after 220 ms.
    const fist = setInterval(
      () =>
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR' })),
      40,
    );
    while (!f.fight.on && performance.now() < until) {
      const men = f
        .men()
        .filter((p) => !p.sits && f.why([...p.at]) === undefined);
      const one = men.find((p) => p.still) ?? men[0];
      if (!one) {
        await frames(5);
        continue;
      }
      const [x, y, z] = one.at;
      usePlayerStore.getState().requestTeleport({
        position: [
          x - Math.sin(one.yaw) * 0.85,
          y,
          z - Math.cos(one.yaw) * 0.85,
        ],
        yaw: one.yaw + Math.PI,
      });
      const next = performance.now() + 700;
      let n = 0;
      while (!f.fight.on && (performance.now() < next || n < 5)) {
        n += 1;
        await frames(1);
      }
    }
    clearInterval(fist);
    return f.fight.opponent?.id;
  });
  expect(man).toBeDefined();
  await expect
    .poll(async () => (await seen(b)).act ?? '', { timeout: 15_000 })
    .toContain('fight.');
  await besideHim(b);
  const there = (page: Page, guest: boolean) =>
    page.evaluate(
      async ([id, other]) => {
        const hook = '/src/fight/hook.ts';
        const { fighting } = await import(/* @vite-ignore */ hook);
        const at = other ? fighting.guests?.(id) : fighting.person?.(id);
        return Boolean(at);
      },
      [man!, guest] as const,
    );
  await expect.poll(() => there(b, true), { timeout: 15_000 }).toBe(true);
  await b.waitForTimeout(700);
  await b.screenshot({ path: `${SHOTS}/seen-fight.png` });

  // Hurt: the bar under the name; down: he lies on the ground.
  await a.evaluate(async () => {
    const store = '/src/state/health-store.ts';
    const { useHealthStore } = await import(/* @vite-ignore */ store);
    useHealthStore.setState({ health: 40 });
  });
  await expect
    .poll(async () => (await seen(b)).health ?? 100, { timeout: 10_000 })
    .toBeLessThan(60);
  await b.screenshot({ path: `${SHOTS}/seen-hurt.png` });
  // Afterwards the man goes back to his day on both pages.
  await expect.poll(() => there(a, false), { timeout: 100_000 }).toBe(false);
  await expect.poll(() => there(b, true), { timeout: 15_000 }).toBe(false);
  expect(errors).toEqual([]);
});
