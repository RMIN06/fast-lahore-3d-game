import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { openFriends, startRooms } from './multiplayer-helpers';

// Who watches stands beside the ground, on every screen: also when he stood in the
// middle of it before the game began, and afterwards too.
const SHOTS = '.superpowers/shots';
const GAMES = (process.env.GAMES ?? 'futsal quick,cricket match').split(',');

/** Middle of the ground, and who stands on it here: yourself and the friend. */
const onGround = (page: Page, game: string) =>
  page.evaluate(async (id) => {
    const at = (file: string) => import(/* @vite-ignore */ file);
    const { ground } = (await at(
      '/src/multiplayer/games/beside.ts',
    )) as typeof import('../src/multiplayer/games/beside');
    const { usePlayerStore } = (await at(
      '/src/state/player-store.ts',
    )) as typeof import('../src/state/player-store');
    const g = ground(id as 'cricket')!;
    const friend = window.__friends!()[0]!;
    const own = usePlayerStore.getState().position as [number, number, number];
    return {
      middle: g.middle,
      own: g.on(own),
      friend: g.on(friend.position as [number, number, number]),
      seen: friend.visible,
      places: [own, friend.position].map((p) =>
        p.map((v) => v.toFixed(1)).join(' '),
      ),
      far: Math.hypot(own[0] - g.middle[0], own[2] - g.middle[2]),
    };
  }, game);

test('who watches stands beside the ground, on both screens', async ({
  browser,
}) => {
  test.setTimeout(400_000);
  const stop = await startRooms();
  try {
    const { pages, close } = await openFriends(browser, 2);
    const [a, b] = pages as [Page, Page];
    for (const page of pages) {
      await page.addStyleTag({ content: '.dev-overlay{display:none}' });
      await page.evaluate(async () => {
        const open = '/src/multiplayer/open.ts';
        const { useFriendsStore } = (await import(
          /* @vite-ignore */ open
        )) as typeof import('../src/multiplayer/open');
        await useFriendsStore.getState().open();
        useFriendsStore.getState().close();
      });
    }
    for (const entry of GAMES) {
      const [game, mode] = entry.split(' ') as [string, string];
      await expect
        .poll(() => a.evaluate(() => Boolean(window.__friends?.()[0])))
        .toBe(true);
      const { middle } = await onGround(a, game);
      await a.evaluate(async (at) => {
        const player = '/src/state/player-store.ts';
        const { usePlayerStore } = (await import(
          /* @vite-ignore */ player
        )) as typeof import('../src/state/player-store');
        usePlayerStore.getState().requestTeleport({
          position: [at[0], at[1] + 0.3, at[2]],
          yaw: 0,
        });
      }, middle);
      await expect
        .poll(async () => (await onGround(a, game)).own, { timeout: 20_000 })
        .toBe(true);
      // The friend plays there, and A has not pressed anything yet.
      await b.evaluate(
        async ([game, mode]) => {
          const store = '/src/state/minigame-store.ts';
          const { friendsFirst } = (await import(
            /* @vite-ignore */ store
          )) as typeof import('../src/state/minigame-store');
          friendsFirst.current!(game as 'cricket', mode);
        },
        [game, mode] as const,
      );
      await b.keyboard.press('2');
      await expect(b.getByTestId('friends-lobby')).toBeVisible();
      await b.keyboard.press('Enter');
      await expect(b.getByTestId('minigame-hud')).toBeVisible({
        timeout: 60_000,
      });
      const beside = async (what: string) => {
        let last = '';
        await expect
          .poll(
            async () => {
              const [mine, his] = [
                await onGround(a, game),
                await onGround(b, game),
              ];
              last = JSON.stringify([mine, his]);
              return [mine.own, his.friend];
            },
            { timeout: 60_000, message: `${game}: ${what}` },
          )
          .toEqual([false, false])
          .finally(() => console.log(`${game} ${what}: ${last}`));
        expect((await onGround(a, game)).far).toBeLessThan(110);
      };
      await beside('waits');
      await a.screenshot({ path: `${SHOTS}/watch-${game}-waits.png` });
      await a.keyboard.press('j');
      await expect(a.getByTestId('minigame-hud')).toBeVisible({
        timeout: 60_000,
      });
      await a.waitForTimeout(5000);
      await beside('watches');
      for (const [who, page] of Object.entries({ a, b }))
        await page.screenshot({ path: `${SHOTS}/watch-${game}-${who}.png` });
      await a.keyboard.press('Escape');
      await expect(a.getByTestId('friends-watching')).toHaveCount(0);
      await a.waitForTimeout(2000);
      await beside('has watched');
      await a.screenshot({ path: `${SHOTS}/watch-${game}-after.png` });
      await b.evaluate(async () => {
        const store = '/src/state/minigame-store.ts';
        const { useMiniGameStore } = (await import(
          /* @vite-ignore */ store
        )) as typeof import('../src/state/minigame-store');
        useMiniGameStore.getState().exit();
      });
      await expect(b.getByTestId('minigame-hud')).toHaveCount(0);
      await expect(a.getByTestId('friends-watch')).toHaveCount(0, {
        timeout: 20_000,
      });
    }
    await close();
  } finally {
    await stop();
  }
});
