import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { openFriends, startRooms, startTeams } from './multiplayer-helpers';

// Chess, carrom and kites between two real pages: both see the same, the card at
// the end says who has won, the wheel zooms, and one key each begins it once more.
const SHOTS = process.env.SHOTS ?? '.superpowers/shots';

let stop: (() => Promise<void>) | undefined;
test.beforeAll(async () => {
  test.setTimeout(120_000);
  stop = await startRooms();
});
test.afterAll(() => stop?.());

/** Runs `body` with the game of this page as `g`; undefined while there is none. */
const game = <T>(page: Page, body: string) =>
  page.evaluate(async (code) => {
    const at = (path: string) => import(/* @vite-ignore */ path);
    const { sessionRef } = await at('/src/state/minigame-store.ts');
    let g = sessionRef.current;
    while (g?.inner) g = g.inner;
    return (g ? new Function('g', code)(g) : undefined) as T | undefined;
  }, body);
const matchId = (page: Page) =>
  page.evaluate(() => window.__room!.store.getState().match?.id);

for (const [id, mode] of [
  ['chess', 'medium'],
  ['carrom', 'two'],
  ['kites', 'day'],
] as const)
  test(`${id}: the same on both pages, a true card at the end, once more`, async ({
    browser,
  }) => {
    test.setTimeout(480_000);
    const friends = await openFriends(browser, 2, {
      games: [{ graphics: 'low' }, { graphics: 'low', roll: '23L-4321' }],
    });
    const [a, b] = friends.pages as [Page, Page];
    const both = [a, b];
    const errors: string[] = [];
    for (const page of both) {
      page.on('pageerror', (e) => errors.push(e.message));
      await page.addStyleTag({ content: '.dev-overlay{display:none}' });
      // The parts for friends, as the key O opens them.
      await page.evaluate(async () => {
        const at = (path: string) => import(/* @vite-ignore */ path);
        const { useFriendsStore } = await at('/src/multiplayer/open.ts');
        await useFriendsStore.getState().open();
        useFriendsStore.getState().close();
      });
    }
    await a.evaluate(
      ([id, mode]) =>
        window.__room!.store.getState().offerGame(id, mode, 'two', 8),
      [id, mode] as const,
    );
    await b.waitForFunction(() => window.__room!.store.getState().offer);
    await b.evaluate(() => window.__room!.store.getState().answer(true));
    await startTeams(a, 2);
    for (const page of both)
      await expect
        .poll(() => game<boolean>(page, 'return Boolean(g.crew)'), {
          timeout: 90_000,
        })
        .toBe(true);
    await a.waitForTimeout(4000);
    const first = await matchId(a);

    if (id === 'chess') {
      // Each of them moves when it is his turn.
      await expect
        .poll(
          async () => {
            for (const page of both)
              await game(page, 'if (g.myTurn) g.play(g.game.legal[0]);');
            return game<number>(a, 'return g.game.moves.length');
          },
          { timeout: 60_000, intervals: [800] },
        )
        .toBeGreaterThanOrEqual(2);
      await a.waitForTimeout(2500);
      for (const page of both)
        await expect
          .poll(() => game<number>(page, 'return g.game.moves.length'), {
            timeout: 20_000,
          })
          .toBeGreaterThanOrEqual(2);
      expect(await game<string>(b, 'return g.turns.state')).toBe(
        await game<string>(a, 'return g.turns.state'),
      );
    }
    if (id === 'carrom')
      // A stroke is seen from both sides, with the same coins at the end.
      await expect
        .poll(
          async () => {
            for (const page of both)
              await game(
                page,
                "if (g.phase === 'aim' && g.turns.yours) g.shoot({ x: 0, angle: 0, power: 0.7 });",
              );
            const [x, y] = await Promise.all(
              both.map((page) =>
                game<string>(
                  page,
                  "return g.turns.n + ' ' + JSON.stringify(g.turns.state.rest ?? g.turns.state)",
                ),
              ),
            );
            return x === y && !x!.startsWith('0 ');
          },
          { timeout: 60_000, intervals: [700] },
        )
        .toBe(true);
    if (id === 'kites')
      for (const page of both)
        expect(await game<number>(page, 'return g.flyers.length')).toBe(2);

    // The wheel: nearer.
    if (id !== 'kites') {
      const far = () => game<number>(a, 'return (g.seat ?? g.chair).goal.far');
      const before = (await far())!;
      await a.mouse.move(480, 200);
      await a.mouse.wheel(0, -300);
      await expect.poll(far).toBeLessThan(before);
    }
    for (const [i, page] of both.entries())
      await page.screenshot({ path: `${SHOTS}/tables-${id}-${'ab'[i]}.png` });

    // The end: B gives up, or the last coin is down, or the time is over.
    if (id === 'chess') {
      await expect
        .poll(
          async () => {
            await game(b, "if (g.myTurn) { g.act('resign'); g.choose(0); }");
            await game(
              a,
              "if (g.myTurn && !g.game.end && g.phase === 'play') g.play(g.game.legal[0]);",
            );
            return game<boolean>(b, 'return Boolean(g.game.end)');
          },
          { timeout: 60_000, intervals: [1000] },
        )
        .toBe(true);
    } else if (id === 'carrom')
      await game(
        a,
        "g.turns.commit({ ...g.turns.state, last: undefined, over: { winner: g.crew.team, points: 5, why: 'cleared' } });",
      );
    else
      for (const page of both)
        await game(
          page,
          'g.flyers.find((f) => f.team === 1).by[0] = 2; g.t = g.long - 1;',
        );
    for (const page of both)
      await expect(page.getByTestId('mg-result')).toBeVisible({
        timeout: 60_000,
      });
    await expect(a.getByTestId('mg-result')).toHaveAttribute(
      'data-feel',
      'won',
    );
    await expect(b.getByTestId('mg-result')).toHaveAttribute(
      'data-feel',
      'lost',
    );
    await b.screenshot({ path: `${SHOTS}/tables-${id}-end.png` });
    await a.keyboard.press('KeyR');
    await expect(b.getByTestId('friends-more')).toContainText('1 of 2');
    await b.keyboard.press('KeyR');
    for (const page of both)
      await expect
        .poll(() => matchId(page), { timeout: 30_000 })
        .toBeGreaterThan(first!);
    for (const page of both)
      await expect
        .poll(() => game<boolean>(page, 'return Boolean(g.crew)'), {
          timeout: 60_000,
        })
        .toBe(true);
    await expect(a.getByTestId('friends-lobby')).toHaveCount(0);
    expect(errors).toEqual([]);
    await friends.close();
  });
