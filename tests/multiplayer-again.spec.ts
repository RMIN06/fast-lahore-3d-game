import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { SharedCricket } from '../src/multiplayer/games/cricket';
import type { SharedFutsal } from '../src/multiplayer/games/futsal';
import { openFriends, startRooms } from './multiplayer-helpers';

// A friend who watches comes into the match, and the score goes on; both see the
// replay of the next goal together; after the end all want one more, without a menu.
const SHOTS = process.env.SHOTS ?? '.superpowers/shots';

let stop: (() => Promise<void>) | undefined;
test.beforeAll(async () => {
  test.setTimeout(120_000);
  stop = await startRooms();
});
test.afterAll(() => stop?.());

declare global {
  interface Window {
    __match?: () => SharedFutsal & SharedCricket;
  }
}

async function prepare(page: Page) {
  await page.addStyleTag({ content: '.dev-overlay{display:none}' });
  await page.evaluate(async () => {
    const at = (path: string) => import(/* @vite-ignore */ path);
    const { useFriendsStore } = await at('/src/multiplayer/open.ts');
    await useFriendsStore.getState().open();
    useFriendsStore.getState().close();
    const { sessionRef } = await at('/src/state/minigame-store.ts');
    window.__match = () => sessionRef.current?.inner;
  });
}
const matchId = (page: Page) =>
  page.evaluate(() => window.__room!.store.getState().match?.id);
const teams = (page: Page) =>
  page.evaluate(() =>
    window
      .__room!.store.getState()
      .match?.teams.map((t) => t.filter((m) => 'id' in m).length),
  );

/** The first one plays alone in the room, the other one watches. */
async function alone(a: Page, b: Page, game: 'futsal' | 'cricket') {
  await a.evaluate(
    (game) =>
      window
        .__room!.store.getState()
        .offerGame(
          game,
          game === 'futsal' ? '5v5' : 'match',
          'two',
          game === 'futsal' ? 5 : 4,
        ),
    game,
  );
  await b.waitForFunction(() => window.__room!.store.getState().offer);
  await b.evaluate(() => window.__room!.store.getState().answer(false));
  await a.waitForFunction(
    () => window.__room!.store.getState().offer!.declined.length === 1,
  );
  await a.evaluate(() => window.__room!.store.getState().begin());
  await b.waitForFunction(() => window.__room!.store.getState().match);
  await b.evaluate(async () => {
    const at = '/src/multiplayer/side.ts';
    const { useSideStore } = await import(/* @vite-ignore */ at);
    useSideStore.getState().watch('room');
  });
  for (const page of [a, b])
    await page.waitForFunction(
      () => window.__match?.()?.men ?? window.__match?.()?.rules,
      null,
      { timeout: 90_000 },
    );
  await expect(b.getByTestId('friends-comein')).toBeVisible({
    timeout: 30_000,
  });
}

test('futsal: comes in with the score, one replay for both, once more', async ({
  browser,
}) => {
  test.setTimeout(500_000);
  const friends = await openFriends(browser, 2, {
    games: [{ graphics: 'low' }, { graphics: 'low', roll: '23L-4321' }],
  });
  const [a, b] = friends.pages as [Page, Page];
  const errors: string[] = [];
  for (const page of [a, b]) {
    await prepare(page);
    page.on('pageerror', (e) => errors.push(e.message));
  }
  await alone(a, b, 'futsal');
  await expect
    .poll(() => a.evaluate(() => window.__match!().match.phase), {
      timeout: 90_000,
    })
    .toMatch(/play|restart/);
  await a.evaluate(() => void (window.__match!().match.score = [2, 1]));
  const first = await matchId(a);
  await b.keyboard.press('KeyE');
  await expect(b.getByTestId('friends-comein')).toContainText('next break');
  await b.screenshot({ path: `${SHOTS}/again-waits.png` });
  // At the latest after 25 seconds, without a menu in between.
  for (const page of [a, b])
    await expect
      .poll(() => matchId(page), { timeout: 60_000 })
      .toBeGreaterThan(first!);
  expect(await teams(b)).toEqual([1, 1]);
  await expect(a.getByTestId('friends-lobby')).toHaveCount(0);
  for (const page of [a, b])
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const g = window.__match?.();
            // A goal of the computer may fall while B is waiting.
            return g?.men && g['started']
              ? g.match.score[0] >= 2 && g.match.score[1] >= 1
              : undefined;
          }),
        { timeout: 90_000 },
      )
      .toBe(true);
  await a.waitForTimeout(3000);
  await b.screenshot({ path: `${SHOTS}/again-came-in.png` });

  // A goal: both see the replay, and one key alone does not end it.
  await a.evaluate(() => {
    const g = window.__match!();
    const s = g['dir'](0);
    const put = setInterval(() => {
      if (g['party']) return clearInterval(put);
      g.match.phase = 'play';
      g.match.restart = undefined;
      g['owner'] = g['holder'] = g['taker'] = undefined;
      g['carried'] = g['homing'] = false;
      g.drop(s * (g.pitch.half + 0.4), 0);
    }, 900);
  });
  const shows = (page: Page) =>
    page.evaluate(() => window.__match!()['repeat']?.shows ?? false);
  await Promise.all(
    [a, b].map((page) =>
      expect
        .poll(() => shows(page), { timeout: 40_000, intervals: [100] })
        .toBe(true),
    ),
  );
  await b.screenshot({ path: `${SHOTS}/again-replay.png` });
  await a.keyboard.press('Space');
  await a.waitForTimeout(300);
  expect(await shows(a)).toBe(true);
  await b.keyboard.press('Space');
  await Promise.all(
    [a, b].map((page) =>
      expect.poll(() => shows(page), { timeout: 3000 }).toBe(false),
    ),
  );

  // The end, and once more with R.
  const second = await matchId(a);
  await a.evaluate(() => {
    const g = window.__match!();
    const end = setInterval(() => {
      if (g.match.phase === 'over') return clearInterval(end);
      if (g.match.phase !== 'play' && g.match.phase !== 'restart') return;
      g.match.half = 2;
      g.match.score = [4, 1];
      g.match.clock = 0.2;
    }, 200);
  });
  for (const page of [a, b])
    await expect(page.getByTestId('friends-more')).toBeVisible({
      timeout: 90_000,
    });
  await a.screenshot({ path: `${SHOTS}/again-more.png` });
  await a.keyboard.press('KeyR');
  await expect(b.getByTestId('friends-more')).toContainText('1 of 2');
  await b.keyboard.press('KeyR');
  for (const page of [a, b])
    await expect
      .poll(() => matchId(page), { timeout: 30_000 })
      .toBeGreaterThan(second!);
  await expect
    .poll(() => b.evaluate(() => window.__match?.()?.match?.score.join('-')), {
      timeout: 60_000,
    })
    .toBe('0-0');
  expect(errors).toEqual([]);
  await friends.close();
});

test('cricket: comes in between two balls, the balls so far count', async ({
  browser,
}) => {
  test.setTimeout(400_000);
  const friends = await openFriends(browser, 2, {
    games: [{ graphics: 'low' }, { graphics: 'low', roll: '23L-4321' }],
  });
  const [a, b] = friends.pages as [Page, Page];
  const errors: string[] = [];
  for (const page of [a, b]) {
    await prepare(page);
    page.on('pageerror', (e) => errors.push(e.message));
  }
  await alone(a, b, 'cricket');
  // Nobody clicks: the balls are bowled all the same.
  await expect
    .poll(() => a.evaluate(() => window.__match!().log.length), {
      timeout: 150_000,
    })
    .toBeGreaterThan(0);
  const first = await matchId(a);
  const log = await a.evaluate(() => window.__match!().log);
  await b.keyboard.press('KeyE');
  for (const page of [a, b])
    await expect
      .poll(() => matchId(page), { timeout: 60_000 })
      .toBeGreaterThan(first!);
  for (const page of [a, b])
    await expect
      .poll(
        () =>
          page.evaluate((log) => window.__match?.()?.log?.startsWith(log), log),
        { timeout: 90_000 },
      )
      .toBe(true);
  expect(await teams(b)).toEqual([1, 1]);
  await b.waitForTimeout(3000);
  await b.screenshot({ path: `${SHOTS}/again-cricket.png` });
  expect(errors).toEqual([]);
  await friends.close();
});
