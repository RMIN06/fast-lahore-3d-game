import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { Drive } from '../src/driving/drive';
import { openFriends, startRooms } from './multiplayer-helpers';
import type { Friends } from './multiplayer-helpers';

// Two friends in one car: E sits down beside the driver, both see both, the car
// takes both along, and E gets out beside it.
const SHOTS = '.superpowers/shots';
type Handle = {
  __drive?: Pick<Drive, 'now' | 'place'> & {
    fleet: { parked: unknown[] };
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

test('a friend rides along', async ({ browser }) => {
  test.setTimeout(400_000);
  friends = await openFriends(browser, 2, {
    games: [
      { name: 'Ali', body: 'Male' },
      { name: 'Bilal', body: 'Male' },
    ],
  });
  const [a, b] = friends.pages as [Page, Page];
  const [idA] = friends.ids as [string, string];
  for (const page of [a, b]) {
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
  // A car of his own on the free ground before him.
  const start = await place(a);
  const car = await a.evaluate(async () => {
    const player = '/src/state/player-store.ts';
    const { usePlayerStore } = await import(/* @vite-ignore */ player);
    const { position, yaw } = usePlayerStore.getState();
    const at: [number, number, number] = [
      position[0] - Math.sin(yaw) * 5,
      position[1],
      position[2] - Math.cos(yaw) * 5,
    ];
    const v = (window as Handle).__drive!.place(
      'sedan',
      at,
      yaw + Math.PI / 2,
      0x9c1a1c,
    );
    v.enter(true);
    return { at, yaw: yaw as number };
  });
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
