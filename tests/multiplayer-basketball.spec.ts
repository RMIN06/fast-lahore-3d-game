import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import type { SharedDuel } from '../src/multiplayer/games/basketball-duel';
import type { SharedShooting } from '../src/multiplayer/games/basketball';
import { openFriends, startRooms, startTeams } from './multiplayer-helpers';

// Basketball with friends in two real pages: one against one with the start
// screen, then free throws, then one plays alone and the other one watches.
// Pictures of both screens are kept, to be looked at.
// Two campuses need more than 2 GB, so it runs only with TWO_CAMPUSES=1.

const SHOTS = process.env.BASKETBALL_SHOTS ?? '.superpowers/shots';

type Game = SharedDuel | SharedShooting;
declare global {
  interface Window {
    __hoop?: {
      game: () => Game | undefined;
      duel: () => SharedDuel;
      /** The longest way of the friend's body in one picture, as a speed (m/s). */
      fastest: number;
      /** Farthest that the ball was from the one who has it (m). */
      away: number;
      /** Pictures drawn, and motions of the friend that were seen. */
      frames: number;
      motions: number;
    };
  }
}

let stop: (() => Promise<void>) | undefined;
test.beforeAll(async () => {
  test.setTimeout(120_000);
  stop = await startRooms();
});
test.afterAll(async () => stop?.());

/** By day, with somebody at the keys, and an eye on the friend. */
async function prepare(page: Page) {
  await page.evaluate(async () => {
    const at = (path: string) => import(/* @vite-ignore */ path);
    const { gameClock } = await at('/src/state/clock-store.ts');
    const since = Date.now();
    gameClock.now = () => Date.UTC(2026, 2, 15, 5) + Date.now() - since;
    const { useFriendsStore } = await at('/src/multiplayer/open.ts');
    await useFriendsStore.getState().open();
    useFriendsStore.getState().close();
    const { useSideStore } = await at('/src/multiplayer/side.ts');
    Object.assign(window, { __side: useSideStore });
    const { sessionRef } = await at('/src/state/minigame-store.ts');
    const game = () => {
      let g = sessionRef.current;
      while (g?.inner) g = g.inner;
      return g as Game | undefined;
    };
    const hoop = {
      game,
      duel: () => game() as SharedDuel,
      fastest: 0,
      away: 0,
      frames: 0,
      motions: 0,
    };
    window.__hoop = hoop;
    const held = new Set<string>();
    const hold = (code: string, on: boolean) => {
      if (on === held.has(code)) return;
      held[on ? 'add' : 'delete'](code);
      window.dispatchEvent(
        code === 'Mouse0'
          ? new MouseEvent(on ? 'mousedown' : 'mouseup', { button: 0 })
          : new KeyboardEvent(on ? 'keydown' : 'keyup', { code }),
      );
    };
    let was: { n: number; x: number; z: number } | undefined;
    let motion: unknown;
    let last = performance.now();
    let trick = 0;
    let blocked = 0;
    let grab = 0;
    const duel = (g: SharedDuel, dt: number, now: number) => {
      const { you, them, f, hoop: ring, stage } = g;
      if (g.phase !== 'live') {
        was = undefined;
        for (const k of [...held]) hold(k, false);
        return;
      }
      const { x, z } = them.at;
      if (was?.n === g.n) {
        const v = Math.hypot(x - was.x, z - was.z) / Math.max(dt, 0.016);
        hoop.fastest = Math.max(hoop.fastest, v);
      }
      was = { n: g.n, x, z };
      if (them.who.motion && them.who.motion !== motion) hoop.motions += 1;
      motion = them.who.motion;
      if (g.owner && g['glue'] <= 0) {
        const o = g.owner.at;
        hoop.away = Math.max(hoop.away, Math.hypot(f.x - o.x, f.z - o.z));
      }
      if (!g.active) return;
      const a = stage.a(you.at.x, you.at.z),
        b = stage.b(you.at.x, you.at.z);
      const go = (ta: number, tb: number) => {
        hold('KeyW', ta - a > 0.25);
        hold('KeyS', ta - a < -0.25);
        hold('KeyD', tb - b > 0.25);
        hold('KeyA', tb - b < -0.25);
      };
      if (g.owner !== you || !g.cleared) blocked = now;
      hold('KeyF', now < grab + 60);
      if (g.owner === you) {
        if (you.shot) {
          if (you.shot.t / you.bar > 0.78) hold('Mouse0', false);
          return;
        }
        if (!g.cleared) go(ring.a - 7.6, b);
        else go(ring.a - 0.5, Math.sin(now / 700) * 2);
        hold('Space', now > trick && now < trick + 60);
        if (now > trick + 1100) trick = now;
        // Whoever does not get past shoots from where he is.
        const d = Math.hypot(ring.a - a, b);
        if (g.cleared && (d < 4 || (d < 7 && now - blocked > 4000)))
          hold('Mouse0', true);
      } else if (g.owner === them) {
        go(stage.a(x, z) + 0.9, stage.b(x, z) * 0.85);
        const near = Math.hypot(f.x - you.at.x, f.z - you.at.z) < 1.2;
        const tries = near && !them.shot && !them.h.inHand;
        if (tries && now > grab + 2500) grab = now;
      } else go(stage.a(f.x, f.z), stage.b(f.x, f.z));
    };
    const shooting = (g: SharedShooting) => {
      const mine =
        g['turns'].isYou(g['memberAt'](g['turn'])) &&
        g['turns'].log.length === g['turn'];
      if (!mine) hold('Mouse0', false);
      else if (held.has('Mouse0')) {
        if (g['charger'].value > 0.62) hold('Mouse0', false);
      } else if (g['balls'].some((x) => x.place === 'you'))
        hold('Mouse0', true);
    };
    const tick = () => {
      requestAnimationFrame(tick);
      const now = performance.now(),
        dt = (now - last) / 1000;
      last = now;
      const g = game();
      hoop.frames += 1;
      if (!g) {
        for (const k of [...held]) hold(k, false);
        return;
      }
      if ('owner' in g) duel(g, dt, now);
      else if (g['turns'] && !g['room'].watching) shooting(g);
    };
    tick();
  });
}

const until = (page: Page, what: string, timeout = 60_000) =>
  page.waitForFunction(
    (what) => {
      const game = window.__hoop?.game();
      return game && (new Function('g', `return ${what}`)(game) as boolean);
    },
    what,
    { timeout },
  );

async function begin(
  [a, b]: [Page, Page],
  mode: string,
  rows: Record<string, number>,
) {
  await a.evaluate(
    (m) => window.__room!.store.getState().offerGame('basketball', m, 'two', 8),
    mode,
  );
  await a.evaluate((rows) => {
    const side = (
      window as unknown as {
        __side: { getState(): { choose(r: string, n: number): void } };
      }
    ).__side.getState();
    for (const [row, n] of Object.entries(rows)) side.choose(row, n);
  }, rows);
  await b.waitForFunction(() => window.__room!.store.getState().offer);
  await b.evaluate(() => window.__room!.store.getState().answer(true));
  await startTeams(a, 2);
}

/** Two friends in one room, ready to play, and pictures of both screens. */
async function openTwo(browser: Browser) {
  const { pages, close } = await openFriends(browser, 2, {
    games: [
      { body: 'Male', graphics: 'low' },
      { body: 'Male', roll: '23L-4321', graphics: 'low' },
    ],
  });
  const [a, b] = pages as [Page, Page];
  const errors: string[] = [];
  for (const page of [a, b]) {
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 300));
    });
    await prepare(page);
    // It covers a third of the picture.
    await page.addStyleTag({ content: '.dev-overlay { display: none }' });
  }
  const shoot = async (name: string) => {
    await Promise.all(
      [a, b].map((p, i) =>
        p.screenshot({ path: `${SHOTS}/${name}-${i ? 'b' : 'a'}.png` }),
      ),
    );
  };
  return { a, b, errors, shoot, close };
}

test('basketball: one against one is the same on both screens', async ({
  browser,
}) => {
  test.skip(
    !process.env.TWO_CAMPUSES,
    'needs more than 2 GB for the second campus',
  );
  test.setTimeout(600_000);
  const { a, b, errors, shoot, close } = await openTwo(browser);
  await test.step('one against one', async () => {
    await begin([a, b], 'duel', { level: 2, points: 0 });
    await Promise.all([a, b].map((p) => until(p, "g.phase === 'live'")));
    expect(
      await b.evaluate(() => window.__hoop!.duel().match.to),
      'the choice of the leader',
    ).toBe(7);
    for (let i = 0; i < 5; i += 1) {
      await a.waitForTimeout(1800);
      await shoot(`duel-${i}`);
    }
    await until(a, 'g.log.length > 1');
    const logs = await Promise.all(
      [a, b].map((p) => p.evaluate(() => window.__hoop!.duel().log)),
    );
    expect(logs[0]!.startsWith(logs[1]!) || logs[1]!.startsWith(logs[0]!)).toBe(
      true,
    );
    for (const p of [a, b]) {
      const seen = await p.evaluate(() => {
        const { fastest, away, frames, motions } = window.__hoop!;
        return { fastest, away, frames, motions };
      });
      console.log(seen);
      expect(seen.motions).toBeGreaterThan(2);
      expect(seen.away).toBeLessThan(1.2);
    }
    await expect(a.getByTestId('mg-score')).toHaveText(
      /^Team A \(you\) \d+ – \d+ Team B$/,
    );
  });
  expect(errors).toEqual([]);
  await close();
});

test('basketball: a friend sees the free throws, and can watch who plays alone', async ({
  browser,
}) => {
  test.skip(
    !process.env.TWO_CAMPUSES,
    'needs more than 2 GB for the second campus',
  );
  test.setTimeout(600_000);
  const { a, b, errors, shoot, close } = await openTwo(browser);
  await test.step('free throws', async () => {
    await begin([a, b], 'freethrows', { level: 1, balls: 0 });
    await Promise.all([a, b].map((p) => until(p, "g['turns']?.started")));
    for (let i = 0; i < 3; i += 1) {
      await a.waitForTimeout(2600);
      await shoot(`throws-${i}`);
    }
    await until(b, "g['turn'] > 2");
  });
  await test.step('one plays alone, the other one watches', async () => {
    for (const p of [b, a])
      await p.evaluate(() => window.__room!.store.getState().quitMatch());
    await b.waitForFunction(() => !window.__hoop!.game());
    await a.waitForFunction(() => !window.__hoop!.game());
    await a.waitForFunction(() => !window.__room!.store.getState().match);
    type Side = {
      getState(): {
        playSolo(g: string, m: string): void;
        watch(id: string): void;
        solos: Record<string, unknown>;
      };
    };
    await a.evaluate(() =>
      (window as unknown as { __side: Side }).__side
        .getState()
        .playSolo('basketball', 'duel'),
    );
    await b.waitForFunction(
      () =>
        Object.keys(
          (window as unknown as { __side: Side }).__side.getState().solos,
        ).length > 0,
    );
    await until(a, "g.phase === 'live'");
    await b.evaluate(() => {
      const side = (window as unknown as { __side: Side }).__side.getState();
      side.watch(Object.keys(side.solos)[0]!);
    });
    await until(b, "g.phase === 'live'");
    for (let i = 0; i < 3; i += 1) {
      await a.waitForTimeout(2200);
      await shoot(`watch-${i}`);
    }
    expect(await b.getByTestId('mg-score').innerText()).toMatch(/\d+ – \d+/);
  });
  expect(errors).toEqual([]);
  await close();
});
