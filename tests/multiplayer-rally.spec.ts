import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { SharedRally } from '../src/multiplayer/games/rally';
import { openFriends, startRooms } from './multiplayer-helpers';

// Badminton and table tennis with friends: two real pages against each other,
// in a room of the real server on this computer.

const SHOTS = '.superpowers/shots';

declare global {
  interface Window {
    __rally?: {
      game: () => SharedRally | undefined;
      /** What the sign has shown after every point. */
      scores: Record<number, string>;
      /** Strokes that were seen, and the longest time a ball stood still (s). */
      strokes: number;
      /** Things on the graphics chip, after every point. */
      memory: number[];
      stood: number;
    };
  }
}

let stop: (() => Promise<void>) | undefined;
test.beforeAll(async () => {
  test.setTimeout(120_000);
  stop = await startRooms();
});
test.afterAll(async () => stop?.());

/** The parts for friends, by day, and somebody who clicks like a person. */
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
    const game = () => {
      const g = sessionRef.current?.inner as SharedRally | undefined;
      return g?.flight ? g : undefined;
    };
    const rally = {
      game,
      scores: {},
      strokes: 0,
      stood: 0,
      memory: [],
    } as NonNullable<typeof window.__rally>;
    window.__rally = rally;
    const press = (type: string) =>
      window.dispatchEvent(new MouseEvent(type, { button: 0 }));
    document.querySelector('canvas')!.addEventListener(
      'webglcontextlost',
      (e) => {
        const g = game();
        console.error(
          `context lost: ${(e as WebGLContextEvent).statusMessage} in point ${g?.at}, ${g?.phase}`,
        );
      },
      true,
    );
    let ball = '',
      wish = 0,
      clicked = false,
      stands = 0,
      last = performance.now();
    const tick = () => {
      requestAnimationFrame(tick);
      const now = performance.now(),
        dt = (now - last) / 1000;
      last = now;
      const g = game();
      if (!g) return;
      const key = `${g.at}:${g.stroke}`;
      if (key !== ball) {
        ball = key;
        clicked = false;
        wish = (Math.random() + Math.random() - 1) * 1.4 * g.sport.window;
        if (g.stroke) rally.strokes += 1;
      }
      stands = g['rate'] < 0.1 ? stands + dt : 0;
      rally.stood = Math.max(rally.stood, stands);
      if (g.phase === 'point') {
        rally.scores[g.at] = g.hud().score;
        const { memory } = g.room.renderer!.info;
        rally.memory.push(memory.geometries + memory.textures);
      }
      const { t, meet } = {
        t: g['t'],
        meet: g['meet'],
      };
      const ready =
        g.phase === 'serve-you'
          ? t > 1
          : g.phase === 'to-you' && meet && t > meet.time + wish;
      if (!ready || clicked) return;
      clicked = true;
      press('mouseup');
      press('mousedown');
      press('mouseup');
    };
    tick();
  });
}

const stateOf = (page: Page) =>
  page.evaluate(() => {
    const g = window.__rally?.game();
    return g
      ? { at: g.at, phase: g.phase, stroke: g.stroke, team: g.team, log: g.log }
      : null;
  });

/** A picture of the play; one without a campus is small (all white). */
async function shoot(page: Page, name: string) {
  const file = await page.screenshot({ path: `${SHOTS}/rally-${name}.png` });
  expect(file.length, `${name}: the picture is empty`).toBeGreaterThan(200_000);
}

// One place for each pair of pages: two in a row fill the graphics memory.
for (const [id, target] of [
  ['badminton', 7],
  ['tabletennis', 5],
] as const)
  test(`${id}: two friends play to the end, with the same score after every point`, async ({
    browser,
  }) => {
    test.setTimeout(600_000);
    const friends = await openFriends(browser, 2, {
      games: [
        { body: 'Male', graphics: 'low' },
        { body: 'Female', roll: '23L-4321', graphics: 'low' },
      ],
    });
    const [host, guest] = friends.pages as [Page, Page];
    const errors: string[] = [];
    for (const page of friends.pages) {
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => {
        if (
          m.type() === 'error' ||
          /OUT_OF_MEMORY|context.lost/i.test(m.text())
        )
          errors.push(m.text());
      });
      await prepare(page);
    }
    await host.evaluate(
      (game) => window.__room!.store.getState().offerGame(game, 'quick', 'two'),
      id,
    );
    await guest.waitForFunction(() => window.__room!.store.getState().offer);
    await guest.evaluate(() => window.__room!.store.getState().answer(true));
    for (const page of friends.pages)
      await expect.poll(() => stateOf(page), { timeout: 60_000 }).toBeTruthy();
    expect((await stateOf(host))!.team).not.toBe((await stateOf(guest))!.team);
    await expect(host.getByTestId('mg-score')).toHaveText(/^A \d+ – \d+ B$/);

    // Both sides in the middle of a rally.
    for (const [page, name] of [
      [host, 'host'],
      [guest, 'guest'],
    ] as const) {
      await page.waitForFunction(
        () => {
          const g = window.__rally!.game();
          return g && g.stroke > 1 && g.phase === 'to-you' && g['t'] > 0.3;
        },
        undefined,
        { timeout: 90_000 },
      );
      await shoot(page, `${id}-${name}`);
    }
    // The match goes on until both have seen its end; it never stands still.
    let last = '',
      moved = Date.now();
    for (;;) {
      const now = JSON.stringify(await Promise.all(friends.pages.map(stateOf)));
      if (now === '[null,null]') break;
      if (now !== last) [last, moved] = [now, Date.now()];
      expect(Date.now() - moved, `stands still: ${now}`).toBeLessThan(20_000);
      await host.waitForTimeout(500);
    }
    for (const page of friends.pages)
      await expect(page.getByTestId('mg-last')).toHaveText(`${id}:finished`);
    const [a, b] = await Promise.all(
      friends.pages.map((p) =>
        p.evaluate(() => {
          const { scores, strokes, stood, memory } = window.__rally!;
          return {
            scores,
            strokes,
            stood,
            memory: [memory[0]!, memory.at(-1)!],
          };
        }),
      ),
    );
    console.log(id, a, b);
    // The last point ends the game in the same picture.
    expect(Object.keys(a!.scores).length).toBeGreaterThanOrEqual(target - 1);
    expect(b!.scores).toEqual(a!.scores);
    for (const r of [a!, b!]) {
      expect(r.stood).toBeLessThan(0.5);
      // A long match does not fill the graphics memory.
      expect(r.memory[1]! - r.memory[0]!).toBeLessThan(20);
    }
    const result = await host.getByTestId('mg-result').textContent();
    expect(result).toMatch(/Team [AB] won \d+–\d+/);
    await expect(guest.getByTestId('mg-result')).toContainText(
      /Team [AB] won \d+–\d+/.exec(result!)![0],
    );
    // Everything of the game has left the page again.
    for (const page of friends.pages)
      await expect(page.locator('html')).not.toHaveClass(/playing-/);
    await shoot(guest, `${id}-result`);
    expect(errors).toEqual([]);
    await friends.close();
  });
