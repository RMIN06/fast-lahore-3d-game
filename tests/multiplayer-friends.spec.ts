import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { OUTFIT_COLORS, SKIN_TONES } from '../src/systems/save';
import { enterRoom, openFriends, startRooms } from './multiplayer-helpers';
import type { Friends } from './multiplayer-helpers';

type Vec3 = [number, number, number];

// Two players in one room of the real server on this computer, on a Sunday
// morning: daylight, and no students on the chairs that the test uses.
const SHOTS = '.superpowers/shots';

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

/** The part of the game that is fetched when the player opens it. */
const openScene = (page: Page) =>
  page.evaluate(async () => {
    const clock = '/src/state/clock-store.ts',
      door = '/src/multiplayer/open.ts';
    const { gameClock } = await import(/* @vite-ignore */ clock);
    const since = Date.now();
    gameClock.now = () => Date.UTC(2026, 2, 15, 5) + Date.now() - since;
    const { useFriendsStore } = await import(/* @vite-ignore */ door);
    await useFriendsStore.getState().open();
    useFriendsStore.getState().close();
  });

const put = (page: Page, position: Vec3, yaw: number) =>
  page.evaluate(
    async ([at, to]) => {
      const store = '/src/state/player-store.ts';
      const { usePlayerStore } = await import(/* @vite-ignore */ store);
      usePlayerStore.getState().requestTeleport({ position: at, yaw: to });
    },
    [position, yaw] as const,
  );

const own = (page: Page) =>
  page.evaluate(async () => {
    const player = '/src/state/player-store.ts',
      task = '/src/state/task-store.ts';
    const { usePlayerStore } = await import(/* @vite-ignore */ player);
    const { useTaskStore } = await import(/* @vite-ignore */ task);
    const { position, yaw } = usePlayerStore.getState();
    const { focus, seated } = useTaskStore.getState();
    return {
      position: position as Vec3,
      yaw: yaw as number,
      focus: focus?.id as string | undefined,
      seated: seated?.id as string | undefined,
    };
  });

const seen = async (page: Page) =>
  (await page.evaluate(() => window.__friends?.() ?? []))[0];

const apart = (a: readonly number[], b: readonly number[]) =>
  Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

/** Draw calls of a picture, as the dev overlay measures them. */
const calls = (page: Page) =>
  page.evaluate(async () => {
    const metrics = '/src/dev/metrics-store.ts';
    const { useMetricsStore } = await import(/* @vite-ignore */ metrics);
    return useMetricsStore.getState().calls as number;
  });

/** Two neighbouring chairs of one table in the cafe, and where to stand behind them. */
const chairs = (page: Page) =>
  page.evaluate(async () => {
    const task = '/src/state/task-store.ts',
      use = '/src/systems/interaction.ts';
    const { taskData } = await import(/* @vite-ignore */ task);
    const { approach } = await import(/* @vite-ignore */ use);
    interface Chair {
      id: string;
      position: Vec3;
      yaw: number;
    }
    const all: Chair[] = taskData().fixtures.filter(
      (f: { kind: string; label: string }) =>
        f.kind === 'seat' && f.label === 'Cafe table',
    );
    // Tables stand close: behind some chairs is already the next one.
    const free = all.filter((c) => {
      const [x, , z] = approach({ ...c, kind: 'seat' }, 0.9).position as Vec3;
      return all.every(
        (o) =>
          o === c || Math.hypot(o.position[0] - x, o.position[2] - z) > 1.3,
      );
    });
    for (const a of free)
      for (const b of free) {
        const d = Math.hypot(
          a.position[0] - b.position[0],
          a.position[2] - b.position[2],
        );
        // Four chairs stand round a table, neighbours at a right angle.
        if (a === b || d > 1.1) continue;
        if (Math.abs(a.position[1] - b.position[1]) > 0.1) continue;
        return [a, b].map((c) => ({
          id: c.id,
          position: c.position,
          yaw: c.yaw,
          behind: approach({ ...c, kind: 'seat' }, 0.9) as {
            position: Vec3;
            yaw: number;
          },
        }));
      }
    throw new Error('no two neighbouring chairs');
  });

test('friends see each other walk, turn, sit and leave', async ({
  browser,
}) => {
  test.setTimeout(400_000);
  friends = await openFriends(browser, 2, {
    games: [
      { name: 'Ali', body: 'Male' },
      { name: 'Sara', body: 'Female' },
    ],
  });
  const [a, b] = friends.pages as [Page, Page];
  const [idA] = friends.ids as [string, string];
  await openScene(a);
  await openScene(b);

  // Both began at the same door, and do not stand in each other.
  await expect
    .poll(async () => apart((await own(a)).position, (await own(b)).position))
    .toBeGreaterThan(0.7);

  // B sees A, with the name over the head.
  const start = await own(b);
  const ahead = (d: number): Vec3 => [
    start.position[0] - Math.sin(start.yaw) * d,
    start.position[1],
    start.position[2] - Math.cos(start.yaw) * d,
  ];
  // From a little above: there may be steps before B.
  const [x, y, z] = ahead(3);
  await put(a, [x, y + 0.8, z], start.yaw + 2.6);
  await expect
    .poll(async () => (await seen(b))?.visible, { timeout: 30_000 })
    .toBe(true);
  await expect.poll(async () => (await seen(b))?.state).toBe('idle');
  expect(await seen(b)).toMatchObject({
    id: idA,
    state: 'idle',
    sign: { name: 'Friend 1', away: false },
  });

  // Both have the time of Lahore, which is a Sunday here.
  for (const page of [a, b])
    expect(
      await page.evaluate(async () => {
        const clock = '/src/state/clock-store.ts';
        const { gameClock } = await import(/* @vite-ignore */ clock);
        return [gameClock.live, gameClock.day];
      }),
    ).toEqual([true, 6]);

  await a.evaluate(() => window.__room!.store.getState().say('salam'));
  await expect
    .poll(async () => (await seen(b))?.sign?.phrase)
    .toBe('Assalam o Alaikum');
  await b.waitForTimeout(700);
  await b.screenshot({ path: `${SHOTS}/friends-meet.png` });

  // A walks: legs move on B's screen, and a second later the place is the same.
  const before = await own(a);
  await a.keyboard.down('KeyW');
  await expect.poll(async () => (await seen(b))?.state).toBe('walk');
  await a.waitForTimeout(900);
  await a.keyboard.up('KeyW');
  await a.waitForTimeout(1000);
  const walked = await own(a);
  expect(apart(walked.position, before.position)).toBeGreaterThan(1);
  const there = (await seen(b))!;
  expect(apart(there.position, walked.position)).toBeLessThan(0.6);
  expect(there.state).toBe('idle');
  expect(Math.cos(there.yaw - walked.yaw)).toBeGreaterThan(0.98);

  // A turns round on the spot.
  await put(a, walked.position, walked.yaw + 1.5);
  await expect
    .poll(async () => Math.cos((await seen(b))!.yaw - walked.yaw - 1.5))
    .toBeGreaterThan(0.98);

  // Two chairs next to each other at one table of the cafe.
  const [left, right] = (await chairs(b)) as [
    Awaited<ReturnType<typeof chairs>>[number],
    Awaited<ReturnType<typeof chairs>>[number],
  ];
  await put(a, left.behind.position, left.behind.yaw);
  await expect
    .poll(async () => (await own(a)).focus, { timeout: 15_000 })
    .toBe(left.id);
  // Before A sits there, the chair is free for B as well.
  await put(b, left.behind.position, left.behind.yaw);
  await expect
    .poll(async () => (await own(b)).focus, { timeout: 15_000 })
    .toBe(left.id);
  await a.keyboard.press('KeyE');
  await expect.poll(async () => (await own(a)).seated).toBe(left.id);
  await expect
    .poll(async () => (await seen(b))?.state, { timeout: 10_000 })
    .toBe('sit');
  const sitting = (await seen(b))!;
  expect(apart(sitting.position, left.position)).toBeLessThan(0.05);
  expect(Math.cos(sitting.yaw - left.yaw)).toBeGreaterThan(0.99);
  // Now it is taken.
  await expect.poll(async () => (await own(b)).focus).not.toBe(left.id);

  await put(b, right.behind.position, right.behind.yaw);
  await expect
    .poll(async () => (await own(b)).focus, { timeout: 15_000 })
    .toBe(right.id);
  await b.keyboard.press('KeyE');
  await expect.poll(async () => (await own(b)).seated).toBe(right.id);
  await b.keyboard.press('KeyV');
  await b.waitForTimeout(1500);
  await b.screenshot({ path: `${SHOTS}/friends-cafe.png` });
  await b.keyboard.press('KeyV');

  // A leaves: the body goes, and the chair is free again.
  await a.evaluate(() => window.__room!.store.getState().leave());
  await expect.poll(async () => seen(b)).toBeUndefined();
  expect(await a.evaluate(() => window.__friends)).toBeUndefined();
  expect(
    await b.evaluate(async (chair) => {
      const crowd = '/src/state/npc-store.ts';
      const { npcFeet } = await import(/* @vite-ignore */ crowd);
      return (npcFeet as Vec3[]).some(
        (f) => Math.hypot(f[0] - chair[0], f[2] - chair[2]) < 0.45,
      );
    }, left.position),
  ).toBe(false);

  // Seven friends close by stay within the budget: invented ones, only here.
  await put(b, start.position, start.yaw);
  await b.waitForTimeout(4000);
  const alone = await calls(b);
  await b.evaluate(
    ({ position: [x, y, z], yaw, skin, cloth }) => {
      const peers = Array.from({ length: 7 }, (_, i) => {
        const side = yaw + (i - 3) * 0.16,
          far = 4 + (i % 2);
        return {
          id: `p${900 + i}`,
          name: `Friend ${i + 3}`,
          look: {
            body: i % 2 ? 'female' : 'male',
            skinTone: skin,
            hair: 'short',
            outfitColor: cloth,
          },
          away: i === 6,
          last: [
            1,
            x - Math.sin(side) * far,
            y,
            z - Math.cos(side) * far,
            side + Math.PI > Math.PI ? side - Math.PI : side + Math.PI,
            0,
          ],
        };
      });
      window.__room!.store.setState({ peers: peers as never });
    },
    {
      position: start.position,
      yaw: start.yaw,
      skin: SKIN_TONES[1],
      cloth: OUTFIT_COLORS[0],
    },
  );
  await expect
    .poll(
      () =>
        b.evaluate(
          () => window.__friends!().filter((f) => f.visible && f.sign).length,
        ),
      { timeout: 30_000 },
    )
    .toBe(7);
  await b.waitForTimeout(3000);
  const together = await calls(b);
  console.log(`draw calls: ${alone} alone, ${together} with seven friends`);
  await b.screenshot({ path: `${SHOTS}/friends-seven.png` });
  expect(together - alone).toBeLessThanOrEqual(60);
  await b.evaluate(() => window.__room!.store.getState().leave());
  await expect
    .poll(() => b.evaluate(() => typeof window.__friends))
    .toBe('undefined');
});

/** The line of this page to the rooms: up to 30 ms more or less, 3 % lost and sent again. */
const makeRough = (page: Page) =>
  page.evaluate(() => {
    const Plain = window.WebSocket;
    const way = () => {
      let free = 0;
      return (work: () => void) => {
        const now = performance.now();
        const lost = Math.random() < 0.015 ? 450 : 0;
        // As on the real line nothing overtakes: what comes after waits as well.
        free = Math.max(free, now + 75 + Math.random() * 30 + lost);
        setTimeout(work, free - now);
      };
    };
    window.WebSocket = class extends Plain {
      private readonly there = way();
      private readonly back = way();
      override send(data: Parameters<WebSocket['send']>[0]) {
        this.there(() => super.send(data));
      }
      override set onmessage(hear: WebSocket['onmessage']) {
        super.onmessage = (e) =>
          this.back(() => hear?.call(this as unknown as WebSocket, e));
      }
    };
  });

interface Moment {
  at: number;
  x: number;
  z: number;
  state: string;
}

test('a friend looks smooth over a bad line, and a lost line comes back', async ({
  browser,
}) => {
  test.setTimeout(400_000);
  await friends?.close();
  friends = await openFriends(browser, 2);
  const [a, b] = friends.pages as [Page, Page];
  await openScene(a);
  await openScene(b);
  // Two such lines one after the other: a word is on the way for 150 to 210 ms.
  let code: string | 5 = 5;
  for (const page of [a, b]) {
    await makeRough(page);
    await page.evaluate(() => window.__room!.store.getState().leave());
    await enterRoom(page, page === a ? 'Friend 1' : 'Friend 2', code);
    code = (await page.evaluate(() => window.__room!.store.getState().code))!;
  }
  await expect
    .poll(async () => (await seen(b))?.visible, { timeout: 30_000 })
    .toBe(true);

  // Both pages write down every picture: where A is, and where B sees him.
  const record = (page: Page, own: boolean) =>
    page.evaluate(async (mine) => {
      const physics = '/src/state/minigame-store.ts',
        player = '/src/state/player-store.ts';
      const { physicsRef } = await import(/* @vite-ignore */ physics);
      const { usePlayerStore } = await import(/* @vite-ignore */ player);
      const list: Moment[] = [];
      Object.assign(window, { list });
      const look = () => {
        const f = mine ? undefined : window.__friends?.()[0];
        const at = mine ? physicsRef.current?.player.feet() : f?.position;
        if (at)
          list.push({
            at: Date.now(),
            x: at[0],
            z: at[2],
            state: mine ? usePlayerStore.getState().animation : f!.state,
          });
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    }, own);
  await record(a, true);
  await record(b, false);
  const hold = async (keys: string[], ms: number) => {
    for (const k of keys) await a.keyboard.down(k);
    await a.waitForTimeout(ms);
    for (const k of keys) await a.keyboard.up(k);
  };
  await a.waitForTimeout(500);
  await hold(['KeyW'], 2000);
  await hold(['KeyD'], 1200);
  await a.waitForTimeout(500);
  await hold(['ShiftLeft', 'KeyS'], 1500);
  await hold(['ShiftLeft', 'KeyA'], 1200);
  await a.keyboard.press('Space');
  await a.waitForTimeout(1200);
  await hold(['ShiftLeft', 'KeyW', 'KeyD'], 1500);
  await a.waitForTimeout(2000);
  const listOf = (page: Page) =>
    page.evaluate(() => (window as unknown as { list: Moment[] }).list);
  const truth = await listOf(a);
  const drawn = await listOf(b);
  const far = (p: Moment, q: Moment) => Math.hypot(p.x - q.x, p.z - q.z);
  /** On average off the place where A was `lag` ms before (m). */
  const off = (lag: number) => {
    let i = 1,
      sum = 0,
      n = 0;
    for (const m of drawn) {
      const at = m.at - lag;
      if (at < truth[0]!.at) continue;
      while (i < truth.length - 1 && truth[i]!.at < at) i += 1;
      const p = truth[i - 1]!,
        q = truth[i]!;
      const f = Math.min(1, Math.max(0, (at - p.at) / (q.at - p.at || 1)));
      sum += Math.hypot(
        m.x - p.x - (q.x - p.x) * f,
        m.z - p.z - (q.z - p.z) * f,
      );
      n += 1;
    }
    return sum / n;
  };
  let lag = 0;
  for (let l = 0; l < 1000; l += 10) if (off(l) < off(lag)) lag = l;
  // Over 60 ms and more: on a busy computer single pictures come unevenly.
  const fastest = Math.max(
    ...drawn.map((m, i) => {
      const before = drawn
        .slice(0, i)
        .filter((p) => m.at - p.at >= 60)
        .at(-1);
      return before ? (far(m, before) * 1000) / (m.at - before.at) : 0;
    }),
  );
  const way = truth.slice(1).reduce((s, m, i) => s + far(m, truth[i]!), 0);
  console.log('over a bad line', {
    lag,
    off: off(lag),
    fastest,
    way,
    pictures: [truth.length, drawn.length],
    seconds: (truth.at(-1)!.at - truth[0]!.at) / 1000,
  });
  expect(way).toBeGreaterThan(8);
  expect(off(lag)).toBeLessThan(0.3);
  expect(lag).toBeLessThan(700);
  expect(drawn.some((m) => m.state === 'jump')).toBe(true);
  // He runs 4.8 m/s; put elsewhere in one picture he would be ten times as fast.
  expect(fastest).toBeLessThan(9);

  // For the eye: he runs past, stops, and says salam.
  const [x, y, z] = (await own(b)).position;
  const { yaw } = await own(b);
  await put(a, [x - Math.sin(yaw) * 4, y + 0.3, z - Math.cos(yaw) * 4], yaw);
  await b.waitForTimeout(1500);
  for (const key of ['ShiftLeft', 'KeyD']) await a.keyboard.down(key);
  await b.waitForTimeout(600);
  await b.screenshot({ path: `${SHOTS}/friends-rough-runs.png` });
  for (const key of ['ShiftLeft', 'KeyD']) await a.keyboard.up(key);
  await hold(['ShiftLeft', 'KeyA'], 600);
  await b.waitForTimeout(700);
  await a.evaluate(() => window.__room!.store.getState().say('salam'));
  await b.waitForTimeout(1100);
  await b.screenshot({ path: `${SHOTS}/friends-rough-salam.png` });

  // The line of A is gone for 20 s: then the same place in the same room.
  const room = () =>
    a.evaluate(() => {
      const { status, you } = window.__room!.store.getState();
      return { status, you };
    });
  const { you } = await room();
  await a.context().setOffline(true);
  await expect.poll(async () => (await room()).status).toBe('lost');
  await a.waitForTimeout(20_000);
  await a.context().setOffline(false);
  const since = Date.now();
  await expect
    .poll(async () => (await room()).status, { timeout: 15_000 })
    .toBe('in');
  console.log(`back after ${Date.now() - since} ms`);
  expect((await room()).you).toBe(you);
  await hold(['KeyW'], 1000);
  await b.waitForTimeout(1500);
  expect(
    apart((await seen(b))!.position, (await own(a)).position),
  ).toBeLessThan(0.4);
});
