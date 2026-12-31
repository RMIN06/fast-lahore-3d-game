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
      // Ten in the morning in Lahore: nobody fights while people pray.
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
        for (let i = 0; i < 120 && !drive.vehicle; i += 1) await frame();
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
      const { fleet } = (window as Handle).__drive!;
      // Much bent it is a real one here, and no parked one any more.
      const real = fleet.real.find((v) => v.home === id);
      if (real) return [real.motion.x, real.motion.z, real.motion.down];
      const p = fleet.parked.find((q) => q.id === id)!;
      return [p.x, p.z, p.lean ?? 0];
    }, hit);
  // Over the line go whole centimetres.
  await expect
    .poll(
      async () => {
        const [one, other] = [await bike(a), await bike(b)];
        return Math.max(...one.map((v, i) => Math.abs(v - other[i]!)));
      },
      { timeout: 40_000 },
    )
    .toBeLessThan(0.05);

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
      const c =
        v &&
        (
          parts.find((p) => (p as Partial<Wearing>).ledger) as Wearing
        ).ledger.get(v.home ?? v.id);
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
  const { id: man, seen: how } = await a.evaluate(async () => {
    const player = '/src/state/player-store.ts';
    const { usePlayerStore } = await import(/* @vite-ignore */ player);
    const frames = async (n: number) => {
      for (let i = 0; i < n; i += 1)
        await new Promise((r) => requestAnimationFrame(r));
    };
    const f = (window as Handle).__fight!;
    const until = performance.now() + 90_000;
    const tries: string[] = [];
    const told: string[] = [];
    const store = '/src/state/task-store.ts';
    const { useTaskStore } = await import(/* @vite-ignore */ store);
    useTaskStore.subscribe((t: { notice?: unknown }) =>
      told.push(JSON.stringify(t.notice)),
    );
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
      tries.push(`${one.id} ${one.still}`);
      while (!f.fight.on && (performance.now() < next || n < 5)) {
        n += 1;
        await frames(1);
      }
    }
    clearInterval(fist);
    const { position } = usePlayerStore.getState();
    return {
      id: f.fight.opponent?.id,
      seen: JSON.stringify({
        why: f.why(position),
        men: f.men().length,
        tries: tries.slice(-6),
        n: tries.length,
        told: told.at(-1),
        position,
        spars: f.fight.spars,
        rest: f.fight.rest,
      }),
    };
  });
  expect(man, how).toBeDefined();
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
  // Whoever stands round it for one of them does so for the other one, too.
  const lookers = (page: Page, own: boolean) =>
    page.evaluate(async (mine) => {
      const hook = '/src/fight/hook.ts';
      const { fighting } = await import(/* @vite-ignore */ hook);
      return ((mine && fighting.lookers?.()) || []).map(
        (w: { id: string }) => w.id,
      ) as string[];
    }, own);
  const [one] = await lookers(a, true);
  if (one)
    await expect
      .poll(
        () =>
          b.evaluate(async (id) => {
            const hook = '/src/fight/hook.ts';
            const { fighting } = await import(/* @vite-ignore */ hook);
            return Boolean(fighting.guests?.(id));
          }, one),
        { timeout: 10_000 },
      )
      .toBe(true);
  // Afterwards the man goes back to his day on both pages.
  await expect.poll(() => there(a, false), { timeout: 100_000 }).toBe(false);
  await expect.poll(() => there(b, true), { timeout: 15_000 }).toBe(false);
  expect(errors).toEqual([]);
});

test('two friends fight: the blow hurts, the other one hits back, no notice', async () => {
  test.setTimeout(150_000);
  const [a, b] = two();
  const health = (page: Page) =>
    page.evaluate(async () => {
      const store = '/src/state/health-store.ts';
      const { useHealthStore } = await import(/* @vite-ignore */ store);
      return useHealthStore.getState().health as number;
    });
  const notices = (page: Page) =>
    page.evaluate(async () => {
      const store = '/src/state/conduct-store.ts';
      const { useConductStore } = await import(/* @vite-ignore */ store);
      return useConductStore.getState().notices as number;
    });
  const before = [await notices(a), await notices(b)];
  // B is well again and stands before A, on free ground where one may fight.
  const at = await a.evaluate(async () => {
    const store = '/src/state/health-store.ts',
      player = '/src/state/player-store.ts';
    const { useHealthStore } = await import(/* @vite-ignore */ store);
    const { usePlayerStore } = await import(/* @vite-ignore */ player);
    useHealthStore.getState().wake();
    return usePlayerStore.getState().position as [number, number, number];
  });
  await b.evaluate(async ([x, y, z]) => {
    const store = '/src/state/health-store.ts',
      player = '/src/state/player-store.ts';
    const { useHealthStore } = await import(/* @vite-ignore */ store);
    const { usePlayerStore } = await import(/* @vite-ignore */ player);
    useHealthStore.getState().wake();
    usePlayerStore
      .getState()
      .requestTeleport({ position: [x, y + 0.05, z - 0.8], yaw: Math.PI });
  }, at);
  await a.evaluate(async () => {
    const player = '/src/state/player-store.ts';
    const { usePlayerStore } = await import(/* @vite-ignore */ player);
    const { position } = usePlayerStore.getState();
    usePlayerStore.getState().requestTeleport({ position, yaw: 0 });
  });
  await a.waitForTimeout(1500);
  /** Presses R until a friend is hit, in every picture anew. */
  const punch = (page: Page) =>
    page.evaluate(async () => {
      const { fight } = (window as Handle).__fight!;
      const until = performance.now() + 20_000;
      const press = setInterval(
        () =>
          window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR' })),
        40,
      );
      while (!fight.spars && performance.now() < until)
        await new Promise((r) => requestAnimationFrame(r));
      // Who was hit first is in the fight already, before his own fist flies.
      while (!fight.swings && performance.now() < until)
        await new Promise((r) => requestAnimationFrame(r));
      for (let i = 0; i < 20; i += 1)
        await new Promise((r) => requestAnimationFrame(r));
      clearInterval(press);
      return fight.spars;
    });
  expect(await punch(a)).toBe(friends!.ids[1]);
  await expect.poll(() => health(b), { timeout: 10_000 }).toBeLessThan(100);
  // Nobody warns of a notice that does not come.
  await expect(b.getByTestId('fight-hud')).toBeVisible();
  await expect(b.getByTestId('notices')).not.toHaveAttribute('data-hunt', /./);
  await b.screenshot({ path: `${SHOTS}/seen-duel.png` });
  // The blow has pushed him back: he steps up again and gets over it first.
  await b.evaluate(async ([x, y, z]) => {
    const player = '/src/state/player-store.ts';
    const { usePlayerStore } = await import(/* @vite-ignore */ player);
    usePlayerStore
      .getState()
      .requestTeleport({ position: [x, y + 0.05, z - 0.8], yaw: Math.PI });
  }, at);
  await b.waitForTimeout(1000);
  await punch(b);
  await expect.poll(() => health(a), { timeout: 10_000 }).toBeLessThan(100);
  await a.screenshot({ path: `${SHOTS}/seen-duel-a.png` });
  expect([await notices(a), await notices(b)]).toEqual(before);
  expect(errors).toEqual([]);
});
