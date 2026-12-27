import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { OUTFIT_COLORS, SKIN_TONES } from '../src/systems/save';
import { openFriends, startRooms } from './multiplayer-helpers';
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
