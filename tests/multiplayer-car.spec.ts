import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import type { Around } from '../src/driving/around';
import type { Drive } from '../src/driving/drive';
import { openFriends, startRooms } from './multiplayer-helpers';
import type { Friends } from './multiplayer-helpers';

// Two friends in one car: E sits down beside the driver, both see both, the car
// takes both along, and E gets out beside it.
const SHOTS = '.superpowers/shots';
type Handle = {
  __drive?: Pick<Drive, 'now' | 'place'> & {
    around: Around;
    fleet: { parked: { x: number; y: number; z: number }[] };
    vehicle?: { model?: { body: { children: unknown[] } } };
  };
};

let stop: (() => Promise<void>) | undefined;
let friends: Friends | undefined;
test.beforeAll(async () => {
  test.setTimeout(120_000);
  stop = await startRooms();
});
test.afterAll(async () => {
  await friends?.close();
  await stop?.();
});

const place = (page: Page) =>
  page.evaluate(async () => {
    const player = '/src/state/player-store.ts',
      hook = '/src/driving/hook.ts',
      task = '/src/state/task-store.ts';
    const { usePlayerStore } = await import(/* @vite-ignore */ player);
    const { driver } = await import(/* @vite-ignore */ hook);
    const { useTaskStore } = await import(/* @vite-ignore */ task);
    const { position, mode } = usePlayerStore.getState();
    return {
      at: position as [number, number, number],
      mode: mode as string,
      rides: Boolean(driver.seat),
      focus: useTaskStore.getState().focus?.id as string | undefined,
    };
  });

/** Two in one room, with cars that can be driven. */
async function two(browser: Browser): Promise<Friends> {
  if (friends) return friends;
  friends = await openFriends(browser, 2, {
    games: [
      { name: 'Ali', body: 'Male' },
      { name: 'Bilal', body: 'Male' },
    ],
  });
  for (const page of friends.pages) {
    await page.evaluate(async () => {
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
  return friends;
}

/** Free road near the parked cars, outdoors. */
const freeRoad = (page: Page) =>
  page.evaluate(async () => {
    const at = (file: string) => import(/* @vite-ignore */ file);
    const drive = (window as Handle).__drive!;
    const { leave } = await at('/src/driving/api.ts');
    leave(true);
    const { fleet, around } = drive;
    const { loadedCampus } = await at('/src/world/campus.ts');
    const { pointInPolygon } = await at('/src/systems/campus-geometry.ts');
    // The furniture of a block is there only while somebody is inside: a hall
    // looks free from far away, and then the car stands in a table.
    const indoors = (x: number, z: number) =>
      (
        loadedCampus.campus.buildings as { footprint?: [number, number][] }[]
      ).some((b) => b.footprint && pointInPolygon([x, z], b.footprint));
    // Seven metres of free road round the car, near the parked ones.
    const roomy = (x: number, y: number, z: number) => {
      for (let dx = -7; dx <= 7; dx += 0.5)
        for (let dz = -7; dz <= 7; dz += 0.5) {
          const floor = around.floor(x + dx, z + dz, y);
          if (
            floor === undefined ||
            Math.abs(floor - y) > 0.1 ||
            indoors(x + dx, z + dz) ||
            !around.free(x + dx, floor, z + dz)
          )
            return false;
        }
      return true;
    };
    let mid: [number, number, number] | undefined;
    for (const p of fleet.parked)
      for (let k = 0; k < 24 && !mid; k += 1) {
        const far = 9 + 5 * Math.floor(k / 8);
        const x = p.x + Math.cos((k * Math.PI) / 4) * far,
          z = p.z + Math.sin((k * Math.PI) / 4) * far;
        const y = around.floor(x, z, p.y);
        if (y !== undefined && roomy(x, y, z)) mid = [x, y, z];
      }
    if (!mid) throw new Error('no free road for the car');
    return mid;
  });

test('a friend rides along', async ({ browser }) => {
  test.setTimeout(400_000);
  const { pages, ids } = await two(browser);
  const [a, b] = pages as [Page, Page];
  const [idA] = ids as [string, string];
  // A car of his own on free road, away from the doors of the blocks.
  const start = await place(a);
  const road = await freeRoad(a);
  const car = await a.evaluate((at) => {
    const yaw = 0.4;
    const v = (window as Handle).__drive!.place(
      'sedan',
      at,
      yaw + Math.PI / 2,
      0x9c1a1c,
    );
    v.enter(true);
    return { at, yaw };
  }, road);
  expect(start.rides).toBe(false);
  await expect
    .poll(() => b.evaluate(() => window.__friends?.()[0]?.drives ?? false), {
      timeout: 60_000,
    })
    .toBe(true);

  // B stands at the left side and looks at the car.
  await b.evaluate(
    async ([at, yaw]) => {
      const player = '/src/state/player-store.ts';
      const { usePlayerStore } = await import(/* @vite-ignore */ player);
      const [x, y, z] = at;
      usePlayerStore.getState().requestTeleport({
        position: [x - Math.cos(yaw) * 2, y + 0.3, z + Math.sin(yaw) * 2],
        yaw: yaw - Math.PI / 2,
      });
    },
    [car.at, car.yaw] as const,
  );
  await expect
    .poll(async () => (await place(b)).focus, { timeout: 20_000 })
    .toBe(`ride:${idA}`);
  await b.keyboard.press('KeyE');
  await expect.poll(async () => (await place(b)).rides).toBe(true);

  // On the page of the driver he sits in the car, and is not drawn beside it.
  await expect
    .poll(() =>
      a.evaluate(() => {
        const f = window.__friends!()[0]!;
        return [f.state, f.visible];
      }),
    )
    .toEqual(['sit', false]);
  await a.waitForTimeout(600);
  await a.screenshot({ path: `${SHOTS}/car-driver.png` });
  await b.screenshot({ path: `${SHOTS}/car-along.png` });

  // They drive off together.
  await a.keyboard.down('KeyW');
  await a.waitForTimeout(2500);
  await a.keyboard.up('KeyW');
  await a.keyboard.down('Space');
  await a.waitForTimeout(3500);
  await a.keyboard.up('Space');
  const now = await a.evaluate(
    () => (window as Handle).__drive!.now()!.position,
  );
  const far = (p: readonly number[], q: readonly number[]) =>
    Math.hypot(p[0]! - q[0]!, p[2]! - q[2]!);
  expect(far(now, car.at)).toBeGreaterThan(3);
  await expect
    .poll(async () => far((await place(b)).at, now), { timeout: 15_000 })
    .toBeLessThan(0.5);
  await b.keyboard.press('KeyV');
  await b.waitForTimeout(700);
  expect((await place(b)).mode).toBe('first');
  await b.screenshot({ path: `${SHOTS}/car-inside.png` });

  // Out beside it, on foot again, and on the page of the driver as well.
  await b.keyboard.press('KeyE');
  await expect.poll(async () => (await place(b)).rides).toBe(false);
  await b.waitForTimeout(800);
  const out = far((await place(b)).at, now);
  expect(out).toBeGreaterThan(0.9);
  expect(out).toBeLessThan(6);
  await expect
    .poll(() => a.evaluate(() => window.__friends!()[0]!.visible))
    .toBe(true);
});

/** One picture of a page: the own body and that of the friend. */
interface Look {
  /** Seconds that this picture and the one before took. */
  took: number;
  own: number[];
  animation: string;
  walks: boolean | undefined;
  friend: number[];
  clip: string | undefined;
  visible: boolean;
  boards: number | undefined;
}
declare global {
  interface Window {
    __looks?: { list: Look[]; stop: () => void };
  }
}
/** Notes every picture until `stopLooking`. */
const look = (page: Page) =>
  page.evaluate(async () => {
    const at = (file: string) => import(/* @vite-ignore */ file);
    const { usePlayerStore } = await at('/src/state/player-store.ts');
    const { driver } = await at('/src/driving/hook.ts');
    const { physicsRef } = await at('/src/state/minigame-store.ts');
    const list: Look[] = [];
    let on = true;
    const times = [performance.now(), performance.now()];
    const note = () => {
      if (!on) return;
      const f = window.__friends!()[0]!;
      const now = performance.now();
      times.push(now);
      list.push({
        took: (now - times.shift()!) / 1000,
        own: physicsRef.current.player.feet(),
        animation: usePlayerStore.getState().animation,
        walks: driver.seat?.walks,
        friend: f.position,
        clip: f.clip,
        visible: f.visible,
        boards: f.boards,
      });
      requestAnimationFrame(note);
    };
    note();
    window.__looks = { list, stop: () => (on = false) };
  });
const looked = (page: Page) =>
  page.evaluate(() => {
    window.__looks!.stop();
    return window.__looks!.list;
  });
/** In the frame of the car: is this inside its body? */
const inCar = (
  [x, , z]: readonly number[],
  car: { at: readonly number[]; yaw: number },
) => {
  const dx = x! - car.at[0]!,
    dz = z! - car.at[2]!;
  const yaw = car.yaw + Math.PI / 2;
  return (
    Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) < 2.2 &&
    Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw)) < 0.8
  );
};
/** On the ground with moving legs, never by a jump and never through the car. */
function walked(
  way: { took: number; at: readonly number[] }[],
  car: { at: readonly number[]; yaw: number },
  ground: number,
) {
  expect(way.length).toBeGreaterThan(5);
  for (const [i, { took, at }] of way.entries()) {
    expect(Math.abs(at[1]! - ground)).toBeLessThan(0.15);
    expect(
      inCar(at, car),
      `picture ${i} of ${way.length}: at ${at.join()}, the car at ${car.at.join()}`,
    ).toBe(false);
    if (!i) continue;
    const was = way[i - 1]!.at;
    const step = Math.hypot(at[0]! - was[0]!, at[2]! - was[2]!);
    expect(step).toBeLessThan(0.2 + took * 5);
  }
}

test('everybody walks round the car to the door, and out on foot', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const [a, b] = (await two(browser)).pages as [Page, Page];
  // A new car on free ground; A stands at its left side, the door is on the right.
  const road = await freeRoad(a);
  const car = await a.evaluate(async (mid) => {
    const at = (file: string) => import(/* @vite-ignore */ file);
    const { usePlayerStore } = await at('/src/state/player-store.ts');
    const drive = (window as Handle).__drive!;
    const yaw = 0.4;
    const [x, y, z] = mid;
    const spot = (ahead: number, right: number) => [
      x - Math.sin(yaw) * ahead + Math.cos(yaw) * right,
      y,
      z - Math.cos(yaw) * ahead - Math.sin(yaw) * right,
    ];
    const v = drive.place('sedan', mid, yaw + Math.PI / 2, 0x2a4a8c);
    const feet = spot(0.5, -2);
    usePlayerStore
      .getState()
      .requestTeleport({ position: feet, yaw: yaw - Math.PI / 2 });
    (window as { __car?: unknown }).__car = v;
    return { at: mid, yaw, eye: spot(-4.5, 4), side: spot(-0.6, 2) };
  }, road);
  const see = (page: Page, eye: number[], at: readonly number[]) =>
    page.evaluate(
      async ([from, to]) => {
        const store = '/src/state/player-store.ts';
        const { usePlayerStore } = await import(/* @vite-ignore */ store);
        usePlayerStore.getState().requestTeleport({
          position: from,
          yaw: Math.atan2(from[0]! - to[0]!, from[2]! - to[2]!),
        });
      },
      [eye, at] as const,
    );
  await see(b, car.eye, car.at);
  await a.waitForTimeout(1500);
  const ground = (await place(a)).at[1];

  const boarded = (page: Page) =>
    page.evaluate(() => window.__friends!()[0]!.boards);
  /** Pictures of both pages until it is over; a slow computer needs longer. */
  const film = async (
    name: string,
    act: () => Promise<unknown>,
    over: () => Promise<boolean>,
  ) => {
    await Promise.all([look(a), look(b)]);
    await act();
    const end = Date.now() + 25_000;
    for (let i = 0; Date.now() < end && !(await over()); i += 1) {
      const n = String(i).padStart(2, '0');
      await Promise.all([
        a.screenshot({
          path: `${SHOTS}/${name}-a-${n}.jpg`,
          quality: 60,
          type: 'jpeg',
        }),
        b.screenshot({
          path: `${SHOTS}/${name}-b-${n}.jpg`,
          quality: 60,
          type: 'jpeg',
        }),
      ]);
    }
    return Promise.all([looked(a), looked(b)]);
  };
  const boards = (seen: Look[], way: 'in' | 'out') => {
    const k = seen.flatMap((l) => (l.boards === undefined ? [] : [l.boards]));
    expect(
      k.some((v) => v > 0.1 && v < 0.9),
      `slowly ${way}`,
    ).toBe(true);
  };

  // The driver.
  const [own, seen] = await film(
    'get-in',
    () =>
      a.evaluate(() =>
        (window as unknown as { __car: { enter(): void } }).__car.enter(),
      ),
    async () => (await boarded(b)) === 1 && (await place(a)).rides,
  );
  const toDoor = own.filter((l) => l.walks);
  walked(
    toDoor.map((l) => ({ took: l.took, at: l.own })),
    car,
    ground,
  );
  expect(toDoor.map((l) => l.animation)).not.toContain('jump');
  expect(toDoor.map((l) => l.animation).join()).toMatch(/walk|run/);
  walked(
    seen
      .filter((l) => l.boards === undefined)
      .map((l) => ({ took: l.took, at: l.friend })),
    car,
    ground,
  );
  expect(seen.map((l) => l.clip).join()).toMatch(/walk|jog|run/i);
  boards(seen, 'in');
  expect((await place(a)).rides).toBe(true);

  // It has not moved: nothing pushed it away.
  const stands = await a.evaluate(() => (window as Handle).__drive!.now()!);
  expect(
    Math.hypot(stands.position[0] - car.at[0], stands.position[2] - car.at[2]),
  ).toBeLessThan(0.05);

  // The friend beside him: he stands at the side of the driver, his door is on the other one.
  await see(b, car.side, car.at);
  await expect
    .poll(async () => (await place(b)).focus, { timeout: 20_000 })
    .toBe(`ride:${friends!.ids[0]}`);
  const [seenB, ownB] = await film(
    'along',
    () => b.keyboard.press('KeyE'),
    async () => (await boarded(a)) === 1 && (await place(b)).rides,
  );
  const toSeat = ownB.filter((l) => l.walks);
  walked(
    toSeat.map((l) => ({ took: l.took, at: l.own })),
    car,
    ground,
  );
  expect(toSeat.map((l) => l.animation)).not.toContain('jump');
  boards(seenB, 'in');
  await expect.poll(async () => (await place(b)).rides).toBe(true);

  // Out: first the friend, then the driver.
  const [outSeen, outOwn] = await film(
    'out-friend',
    () => b.keyboard.press('KeyE'),
    async () => !(await boarded(a)) && !(await place(b)).rides,
  );
  boards(outSeen, 'out');
  expect(outOwn.map((l) => l.animation)).not.toContain('jump');
  await expect.poll(async () => (await place(b)).rides).toBe(false);
  await see(b, car.eye, car.at);
  await b.waitForTimeout(1500);
  const [, outDriver] = await film(
    'out-driver',
    () => a.keyboard.press('KeyE'),
    async () => !(await boarded(b)) && !(await place(a)).rides,
  );
  boards(outDriver, 'out');
  await expect.poll(async () => (await place(a)).rides).toBe(false);
  expect(inCar((await place(a)).at, car)).toBe(false);
});

test('a friend before the car is thrown up a little and walks on', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const [a, b] = (await two(browser)).pages as [Page, Page];
  const road = await freeRoad(a);
  // A at the wheel at one end of the free road, B on foot at the other.
  const car = await a.evaluate((mid) => {
    const yaw = 0.4;
    const v = (window as Handle).__drive!.place(
      'sedan',
      [mid[0] - Math.cos(yaw) * 5, mid[1], mid[2] + Math.sin(yaw) * 5],
      yaw,
      0x9c1a1c,
    );
    v.enter(true);
    return { yaw, x: Math.cos(yaw), z: -Math.sin(yaw) };
  }, road);
  await b.evaluate(
    async ([mid, x, z]) => {
      const player = '/src/state/player-store.ts';
      const { usePlayerStore } = await import(/* @vite-ignore */ player);
      usePlayerStore.getState().setMode('third');
      usePlayerStore.getState().requestTeleport({
        position: [mid[0] + x * 3, mid[1] + 0.3, mid[2] + z * 3],
        yaw: 0,
      });
    },
    [road, car.x, car.z] as const,
  );
  const spot = [road[0] + car.x * 3, road[2] + car.z * 3] as const;
  await expect
    .poll(
      () =>
        a.evaluate(([x, z]) => {
          const [fx, , fz] = window.__friends!()[0]!.position;
          return Math.hypot(fx! - x, fz! - z);
        }, spot),
      { timeout: 30_000 },
    )
    .toBeLessThan(0.3);
  await a.waitForTimeout(1500);
  for (const page of [a, b]) {
    await page.addStyleTag({ content: '.dev-overlay{display:none}' });
  }
  for (const page of [a, b])
    await page.evaluate(() => {
      const list: number[][] = [];
      const note = () => {
        const f = window.__friends!()[0]!;
        list.push([...f.position, f.head, performance.now()]);
        if (list.length < 3000) requestAnimationFrame(note);
      };
      note();
      (window as unknown as { __flight: number[][] }).__flight = list;
    });
  await a.keyboard.down('KeyW');
  const gone = () =>
    a.evaluate(([x, z]) => {
      const [fx, , fz] = window.__friends!()[0]!.position;
      return Math.hypot(fx! - x, fz! - z);
    }, spot);
  await expect
    .poll(gone, { timeout: 20_000, intervals: [30] })
    .toBeGreaterThan(0.15);
  for (let i = 0; i < 4; i += 1) {
    await Promise.all([
      a.screenshot({ path: `${SHOTS}/toss-driver-${i}.png` }),
      b.screenshot({ path: `${SHOTS}/toss-friend-${i}.png` }),
    ]);
  }
  await a.keyboard.up('KeyW');
  await a.keyboard.down('Space');
  await b.waitForTimeout(5000);
  await a.keyboard.up('Space');
  const flight = await a.evaluate(
    () => (window as unknown as { __flight: number[][] }).__flight,
  );
  const heads = flight.map((p) => p[3]!);
  console.log(
    `head ${Math.min(...heads).toFixed(2)} to ${Math.max(...heads).toFixed(2)} m, moved ${(await gone()).toFixed(2)} m`,
  );
  // Up into the air, along with the car, and both pages agree about the end.
  expect(Math.max(...heads)).toBeGreaterThan(heads[0]! + 0.12);
  expect(await gone()).toBeGreaterThan(0.6);
  const own = (await place(b)).at;
  const seen = await a.evaluate(() => window.__friends!()[0]!.position);
  expect(Math.hypot(own[0] - seen[0]!, own[2] - seen[2]!)).toBeLessThan(0.3);
  // He walks on, and nothing has happened to him.
  await b.keyboard.down('KeyW');
  await b.waitForTimeout(1500);
  await b.keyboard.up('KeyW');
  const later = (await place(b)).at;
  expect(Math.hypot(own[0] - later[0], own[2] - later[2])).toBeGreaterThan(0.5);
});
