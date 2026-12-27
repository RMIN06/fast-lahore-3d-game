import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { createServer } from 'vite';
import type { ViteDevServer } from 'vite';
import type { SharedFutsal } from '../src/multiplayer/games/futsal';
import type { Moment, Plain, Side } from './multiplayer-futsal-friend';
import {
  ROOMS,
  openFriends,
  startRooms,
  startTeams,
} from './multiplayer-helpers';

// Futsal with friends in a room of the real server on this computer. Two
// campuses at once need too much memory: so one page plays with a friend who
// runs the same game without a picture, once for each of them as the host, and
// two pages only with TWO_CAMPUSES=1.

const SHOTS = '.superpowers/shots';

declare global {
  interface Window {
    __futsal?: {
      game: () => SharedFutsal | undefined;
      /** Every picture of the last seconds, to compare two computers afterwards. */
      past: Moment[];
      /** What this page has sent for the game. */
      sent: { count: number; bytes: number; most: number };
    };
  }
}

let stop: (() => Promise<void>) | undefined;
let vite: ViteDevServer | undefined;
test.beforeAll(async () => {
  test.setTimeout(120_000);
  stop = await startRooms();
  // The game imports data files as Vite does: Playwright alone cannot read it.
  vite = await createServer({
    configFile: false,
    appType: 'custom',
    logLevel: 'error',
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
});
test.afterAll(async () => {
  await vite?.close();
  await stop?.();
});

/** The parts for friends, by day, and a look into the match. */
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
    const past: Moment[] = [];
    const sent = { count: 0, bytes: 0, most: 0 };
    const game = () => sessionRef.current?.inner as SharedFutsal | undefined;
    window.__futsal = { game, past, sent };
    const { send } = WebSocket.prototype;
    WebSocket.prototype.send = function (data) {
      if (typeof data === 'string' && data.startsWith('{"t":"play"')) {
        sent.count += 1;
        sent.bytes += data.length;
        sent.most = Math.max(sent.most, data.length);
      }
      send.call(this, data);
    };
    const tick = () => {
      requestAnimationFrame(tick);
      const g = game();
      if (!g?.men || !/play|restart/.test(g.match.phase)) return;
      past.push({
        t: Date.now(),
        men: g.men.map((m) => [m.who.at.x, m.who.at.z]),
      });
      if (past.length > 2000) past.shift();
    };
    tick();
  });
}

/** A picture of the play; one without a campus is small (all white). */
async function shoot(side: Side, name: string) {
  if (!('screenshot' in side)) return;
  const file = await (side as Page).screenshot({
    path: `${SHOTS}/futsal-${name}.png`,
  });
  expect(file.length, `${name}: the picture is empty`).toBeGreaterThan(200_000);
}

/**
 * Puts the leader's match and both players in a place, for a moment: the guest
 * before the open goal, beside a free friend, or at the side line.
 */
const lay = (page: Side, what: 'shot' | 'pass' | 'kickin', leads: boolean) =>
  page.evaluate(
    ([kind, leader]) => {
      const g = window.__futsal!.game()!;
      const { stage, pitch, men, match } = g;
      const mine = g['you'];
      const team = leader ? (mine.team === 0 ? 1 : 0) : mine.team;
      const s = g['dir'](team);
      const { player } = g['room'];
      const side = pitch.lines.side;
      const [a, b] =
        kind === 'shot'
          ? [s * (pitch.half - 5), 0]
          : kind === 'pass'
            ? [0, 0]
            : [2, side - 1];
      const mate = men.findIndex((m) => m.team === team && !m.keeper && !m.you);
      const until = Date.now() + (kind === 'kickin' ? 600 : 2100);
      let first = true;
      const put = () => {
        if (Date.now() > until) return;
        requestAnimationFrame(put);
        if (!leader) {
          player.teleport(stage.v3(a, b));
          player.setYaw(
            kind === 'shot'
              ? stage.yawTo(a, b, s * pitch.half, 0)
              : kind === 'pass'
                ? stage.yawTo(a, b, 6 * s, 4)
                : stage.yawTo(a, b, 0, 0),
          );
          return;
        }
        player.teleport(stage.v3(-s * 9, -6));
        if (kind === 'kickin') {
          if (!first) return;
          first = false;
          if (match.phase !== 'play') match.phase = 'play';
          g['award']('kickin', team, 2, side);
          return;
        }
        // Whatever is going on: play.
        match.phase = 'play';
        match.restart = undefined;
        g['owner'] = g['holder'] = g['taker'] = undefined;
        g['carried'] = g['homing'] = false;
        for (const m of men) {
          if (m.you) continue;
          if (kind === 'pass' && m.n === mate) stage.p(6 * s, 4, 0, m.who.at);
          else stage.p(-s * (pitch.half - 1 - m.n), 7, 0, m.who.at);
          m.goal.copy(m.who.at);
          m.cool = m.n === mate ? 0 : 3;
        }
        g.drop(a + s * 0.6, b);
      };
      put();
    },
    [what, leads] as const,
  );

const seen = (page: Side) =>
  page.evaluate(() => {
    const g = window.__futsal?.game();
    if (!g?.men) return undefined;
    const { score, clock, phase } = g.match;
    return {
      score: score.join('-'),
      clock,
      phase,
      started: g['started'],
      leading: g['leading'],
      you: g.men.indexOf(g['you']),
      kickin: g.match.restart?.kind === 'kickin',
      late: g.tally.late,
      colors: g.hud().match!.colors,
      text: g.hud().match!.text,
      /** A man of the other team, moved by the computer, has it. */
      passed:
        g.feet !== undefined && !g.feet.you && g.feet.team !== g['you'].team,
    };
  });

/** On the board of a page, or what a plain friend would read there. */
const says = (side: Side, text: RegExp) =>
  expect
    .poll(
      async () =>
        'getByTestId' in side
          ? (side as Page).getByTestId('match-call').textContent()
          : (await seen(side))?.text,
      { timeout: 15_000 },
    )
    .toMatch(text);

/**
 * The whole match of two: `host` leads, `guest` does the playing. Five a side:
 * in '3v3' only friends play, so a guest would have nobody but his keeper to pass to.
 */
async function play(host: Side, guest: Side) {
  const sides = [host, guest];
  for (const page of sides)
    await expect
      .poll(async () => (await seen(page))?.started, { timeout: 60_000 })
      .toBe(true);
  // The mouse aims from the start: the first click already plays.
  for (const page of sides)
    if ('getByTestId' in page)
      expect(
        await page.evaluate(() => document.pointerLockElement?.tagName),
      ).toBe('CANVAS');
  expect((await seen(host))!.leading).toBe(true);
  expect((await seen(guest))!.leading).toBe(false);
  expect((await seen(host))!.you).not.toBe((await seen(guest))!.you);

  // Both run about, and every man is at the same place on both screens.
  const before = await Promise.all(
    sides.map((p) =>
      p.evaluate(() => ({ ...window.__futsal!.sent, t: Date.now() })),
    ),
  );
  for (const keys of [
    ['KeyW', 'KeyD'],
    ['KeyA', 'KeyW'],
    ['KeyS', 'KeyA'],
    ['KeyD', 'KeyS'],
  ] as const) {
    await host.keyboard.down(keys[0]);
    await guest.keyboard.down(keys[1]);
    await host.waitForTimeout(1500);
    await host.keyboard.up(keys[0]);
    await guest.keyboard.up(keys[1]);
  }
  await shoot(host, 'host');
  await shoot(guest, 'guest');
  const after = await Promise.all(
    sides.map((p) =>
      p.evaluate(() => ({ ...window.__futsal!.sent, t: Date.now() })),
    ),
  );
  const rates = after.map((a, i) => {
    const b = before[i]!;
    const s = (a.t - b.t) / 1000;
    return {
      messages: (a.count - b.count) / s,
      bytes: Math.round((a.bytes - b.bytes) / s),
      most: a.most,
    };
  });
  const [ours, theirs] = await Promise.all(
    sides.map((p) => p.evaluate(() => window.__futsal!.past)),
  );
  const far: number[] = [];
  const each: number[][] = [];
  let k = 0;
  for (const m of theirs!) {
    while (k + 1 < ours!.length && ours![k + 1]!.t <= m.t) k += 1;
    // Where ours stood at this very moment, between two pictures: with 16
    // pictures a second a runner is 40 cm further from one to the next.
    const from = ours![k]!,
      to = ours![k + 1];
    if (!to || from.t > m.t || to.t - from.t > 120) continue;
    const part = (m.t - from.t) / (to.t - from.t || 1);
    m.men.forEach(([x, z], i) => {
      const [ax, az] = from.men[i]!,
        [bx, bz] = to.men[i]!;
      const gap = Math.hypot(
        x - ax - (bx - ax) * part,
        z - az - (bz - az) * part,
      );
      far.push(gap);
      (each[i] ??= []).push(gap);
    });
  }
  far.sort((a, b) => a - b);
  const at = (share: number) => far[Math.floor(far.length * share)]!;
  const men = each.map(
    (l) => l.sort((a, b) => a - b)[Math.floor(l.length * 0.95)]!,
  );
  console.log(
    `each man, 95% under: ${men.map((m) => m.toFixed(2)).join(' ')}; host is ${(await seen(host))!.you}, guest ${(await seen(guest))!.you}`,
  );
  const fps = [ours!, theirs!].map((l) =>
    Math.round((1000 * l.length) / (l.at(-1)!.t - l[0]!.t)),
  );
  console.log(
    `men apart: half under ${at(0.5).toFixed(2)} m, 95% under ${at(0.95).toFixed(2)} m, most ${far.at(-1)!.toFixed(2)} m; pictures a second ${fps}; host and guest send`,
    rates,
  );
  expect(far.length).toBeGreaterThan(100);
  expect(at(0.95)).toBeLessThan(0.7);
  for (const r of rates) {
    expect(r.messages).toBeLessThan(20);
    expect(r.most).toBeLessThan(1024);
  }

  // The board shows the same clock to both, and each his own side first.
  for (const page of sides)
    if ('getByTestId' in page)
      await expect((page as Page).getByTestId('match-board')).toBeVisible();
  const [one, two] = await Promise.all(sides.map(seen));
  expect(Math.abs(one!.clock - two!.clock)).toBeLessThan(1);
  expect(one!.colors).toEqual([...two!.colors].reverse());

  // A pass of the guest reaches the man he looks at.
  await Promise.all([lay(host, 'pass', true), lay(guest, 'pass', false)]);
  await guest.waitForTimeout(2200);
  await shoot(guest, 'guest-pass');
  await guest.mouse.click(480, 270, { button: 'right' });
  await expect
    .poll(async () => (await seen(host))!.passed, {
      timeout: 5000,
      intervals: [50],
    })
    .toBe(true);

  // The ball lies in front of the open goal, and the guest shoots.
  const scoreBefore = (await seen(host))!.score;
  await Promise.all([lay(host, 'shot', true), lay(guest, 'shot', false)]);
  await guest.waitForTimeout(1700);
  await guest.mouse.down();
  await guest.waitForTimeout(700);
  await shoot(guest, 'guest-aims');
  await guest.mouse.up();
  await says(guest, /^GOAL! You scored$/);
  await says(host, /^Goal for them by Friend \d$/);
  await shoot(guest, 'guest-goal');
  await shoot(host, 'host-goal');
  for (const page of sides)
    await expect
      .poll(async () => (await seen(page))!.score, { timeout: 10_000 })
      .not.toBe(scoreBefore);
  const { score } = (await seen(host))!;
  expect((await seen(guest))!.score).toBe(score);

  // A kick-in for the guest: he goes there and kicks, and play goes on.
  await Promise.all([lay(host, 'kickin', true), lay(guest, 'kickin', false)]);
  await says(host, /^Kick-in for them$/);
  await says(guest, /^Kick-in: kick it/);
  await shoot(guest, 'guest-kickin');
  await shoot(host, 'host-kickin');
  await guest.mouse.click(480, 270, { button: 'right' });
  for (const page of sides)
    await expect
      .poll(async () => (await seen(page))!.kickin, { timeout: 3000 })
      .toBe(false);
  expect((await seen(host))!.late).toBe(0);

  // The host leaves with Esc; the match goes on where it was.
  const { clock } = (await seen(host))!;
  await host.keyboard.press('Escape');
  await expect
    .poll(async () => (await seen(guest))?.leading, { timeout: 10_000 })
    .toBe(true);
  await guest.waitForTimeout(4000);
  const alone = (await seen(guest))!;
  expect(alone.score).toBe(score);
  expect(alone.clock).toBeLessThan(clock);
  expect(alone.clock).toBeGreaterThan(clock - 20);
  await shoot(guest, 'guest-alone');
}

/** The page errors, also what the graphics chip says. */
function complaints(pages: Page[]) {
  const errors: string[] = [];
  for (const page of pages) {
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' || /OUT_OF_MEMORY|CONTEXT_LOST/.test(m.text()))
        errors.push(m.text());
    });
  }
  return errors;
}

async function against(browser: Browser, leads: 'page' | 'friend') {
  const friends = await openFriends(browser, 1, {
    games: [{ graphics: 'low' }],
  });
  const page = friends.pages[0]!;
  const errors = complaints([page]);
  await prepare(page);
  const { Plain: Friend } = (await vite!.ssrLoadModule(
    '/tests/multiplayer-futsal-friend.ts',
  )) as { Plain: new (rooms: string, code: string) => Plain };
  const plain = new Friend(ROOMS, friends.code);
  await page.waitForFunction(
    () => window.__room!.store.getState().peers.length === 1,
  );
  if (leads === 'page') {
    await page.evaluate(() =>
      window.__room!.store.getState().offerGame('futsal', '5v5', 'two', 5),
    );
    await startTeams(page, 2);
    await play(page, plain);
  } else {
    await page.evaluate(() => {
      const { lead, peers } = window.__room!.store.getState();
      lead(peers[0]!.id);
    });
    await expect.poll(() => plain.leader).toBe(plain.you);
    plain.send({
      t: 'offer',
      game: 'futsal',
      mode: '5v5',
      sides: 'two',
      most: 5,
    });
    await page.waitForFunction(() => window.__room!.store.getState().offer);
    await page.evaluate(() => window.__room!.store.getState().answer(true));
    await play(plain, page);
  }
  expect(errors).toEqual([]);
  plain.close();
  await friends.close();
}

for (const leads of ['page', 'friend'] as const)
  test(`the ${leads} is the host: same men, same ball, same goals, and it goes on without him`, async ({
    browser,
  }) => {
    test.setTimeout(400_000);
    await against(browser, leads);
  });

test('two pages on one pitch', async ({ browser }) => {
  test.skip(
    !process.env.TWO_CAMPUSES,
    'needs more than 2 GB for the second campus',
  );
  test.setTimeout(400_000);
  const friends = await openFriends(browser, 2, {
    games: [
      { body: 'Male', graphics: 'low' },
      { body: 'Female', roll: '23L-4321', graphics: 'low' },
    ],
  });
  const [host, guest] = friends.pages as [Page, Page];
  const errors = complaints(friends.pages);
  for (const page of friends.pages) await prepare(page);
  await host.evaluate(() =>
    window.__room!.store.getState().offerGame('futsal', '5v5', 'two', 5),
  );
  await guest.waitForFunction(() => window.__room!.store.getState().offer);
  await guest.evaluate(() => window.__room!.store.getState().answer(true));
  await startTeams(host, 2);
  await play(host, guest);
  expect(errors).toEqual([]);
  await friends.close();
});
