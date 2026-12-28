import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { SharedArm } from '../src/multiplayer/games/armwrestling';
import type { SharedRally } from '../src/multiplayer/games/rally';
import { openFriends, startRooms, startTeams } from './multiplayer-helpers';

// What two friends see of each other in arm wrestling, badminton and table
// tennis, and what a friend sees who only watches. Two campuses at once need
// more than 2 GB of free memory: only with TWO_CAMPUSES=1. The pictures of both
// screens go to SHOTS.

const SHOTS = process.env.SHOTS ?? '.superpowers/shots';

let stop: (() => Promise<void>) | undefined;
test.beforeAll(async () => {
  test.setTimeout(120_000);
  stop = await startRooms();
});
test.afterAll(async () => stop?.());

/** By day, with the parts for friends, and a hand that clicks at the right moment. */
async function prepare(page: Page) {
  await page.evaluate(async () => {
    const at = (path: string) => import(/* @vite-ignore */ path);
    const { gameClock } = await at('/src/state/clock-store.ts');
    const since = Date.now();
    gameClock.now = () => Date.UTC(2026, 2, 15, 5) + Date.now() - since;
    const { useFriendsStore } = await at('/src/multiplayer/open.ts');
    await useFriendsStore.getState().open();
    useFriendsStore.getState().close();
    const { sessionRef } = await at('/src/state/minigame-store.ts');
    const { useSideStore } = await at('/src/multiplayer/side.ts');
    const press = (type: string) =>
      window.dispatchEvent(new MouseEvent(type, { button: 0 }));
    let done = '',
      held = false;
    const w = window as unknown as Record<string, unknown>;
    w.__duel = () => sessionRef.current?.inner;
    w.__side = useSideStore;
    const tick = () => {
      requestAnimationFrame(tick);
      const g = sessionRef.current?.inner as
        SharedRally | SharedArm | undefined;
      if (!g || g.room?.watching) return;
      if ('flight' in g) {
        const key = `${g.at}:${g.stroke}`;
        const meet = g['meet'];
        const ready =
          g.phase === 'serve-you'
            ? g['t'] > 1 && g['placed']
            : g.phase === 'to-you' &&
              meet &&
              g['t'] > meet.time - g.sport.ahead - 0.02;
        if (!ready || done === key) return;
        done = key;
        press('mousedown');
        press('mouseup');
      } else if (g.round) {
        const { beat } = g.round;
        const holds = beat.kind === 'hold' && beat.t > 0.3;
        if (holds !== held) press(holds ? 'mousedown' : 'mouseup');
        held = holds;
        const key = `${g.nth}:${beat.at}:${beat.kind}`;
        if (beat.kind !== 'push' || beat.t < beat.at || done === key) return;
        done = key;
        press('mousedown');
        press('mouseup');
      }
    };
    tick();
  });
}

/** What the game on this page shows, in a few words. */
const stateOf = (page: Page) =>
  page.evaluate(() => {
    const g = (window as unknown as { __duel: () => unknown }).__duel() as
      SharedRally | SharedArm | undefined;
    if (!g) return '';
    return 'flight' in g
      ? `${g.phase} ${g.at}:${g.stroke}`
      : `${g.phase} ${g.round.beat.kind}`;
  });

/** Pictures of both screens, side by side in time. */
async function film(pages: Page[], name: string, n: number, gap: number) {
  for (let i = 0; i < n; i += 1) {
    const all = await Promise.all(
      pages.map(async (page, k) => {
        await page.screenshot({
          path: `${SHOTS}/${name}-${i}-${k ? 'two' : 'one'}.jpg`,
          type: 'jpeg',
          quality: 75,
        });
        return stateOf(page);
      }),
    );
    console.log(name, i, all.join(' | '));
    await pages[0]!.waitForTimeout(gap);
  }
}

const GAMES = [
  ['armwrestling', 'medium', 5, 500],
  ['badminton', 'quick', 7, 250],
  ['tabletennis', 'quick', 7, 250],
] as const;

for (const [id, mode, n, gap] of GAMES)
  test(`${id}: both see each other play, and a friend watches`, async ({
    browser,
  }) => {
    test.skip(
      !process.env.TWO_CAMPUSES,
      'needs more than 2 GB for the second campus',
    );
    test.setTimeout(235_000);
    const friends = await openFriends(browser, 2, {
      games: [
        { body: 'Male', graphics: 'low' },
        { body: 'Male', roll: '23L-4321', graphics: 'low' },
      ],
    });
    const [host, guest] = friends.pages as [Page, Page];
    const errors: string[] = [];
    for (const page of friends.pages) {
      page.on('pageerror', (e) => errors.push(e.message));
      await prepare(page);
    }
    await host.evaluate(
      ([game, mode]) =>
        window.__room!.store.getState().offerGame(game, mode, 'two', 2),
      [id, mode] as const,
    );
    await guest.waitForFunction(() => window.__room!.store.getState().offer);
    await guest.evaluate(() => window.__room!.store.getState().answer(true));
    await startTeams(host, 2);
    const playing = id === 'armwrestling' ? /push|hold/ : /:[2-9]/;
    for (const page of friends.pages)
      await expect
        .poll(() => stateOf(page), { timeout: 60_000 })
        .toMatch(playing);
    await film(friends.pages, `${id}-friends`, n, gap);

    // The match is given up; then one plays alone and the other one watches.
    await host.evaluate(() => window.__room!.store.getState().endMatch());
    for (const page of friends.pages)
      await expect.poll(() => stateOf(page), { timeout: 20_000 }).toBe('');
    type Side = {
      __side: typeof import('../src/multiplayer/side').useSideStore;
    };
    await host.evaluate(
      ([game, mode]) =>
        (window as unknown as Side).__side.getState().playSolo(game, mode),
      [id, mode] as const,
    );
    await guest.waitForFunction(
      (whom) =>
        (window as unknown as Side).__side.getState().solos[whom] !== undefined,
      friends.ids[0]!,
    );
    await guest.evaluate(
      (whom) => (window as unknown as Side).__side.getState().watch(whom),
      friends.ids[0]!,
    );
    for (const page of friends.pages)
      await expect
        .poll(() => stateOf(page), { timeout: 60_000 })
        .toMatch(playing);
    await film(friends.pages, `${id}-watch`, n, gap);
    expect(errors).toEqual([]);
    await friends.close();
  });
