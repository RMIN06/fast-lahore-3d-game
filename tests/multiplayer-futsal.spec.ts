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

const SHOTS = process.env.SHOTS ?? '.superpowers/shots';

declare global {
  interface Window {
    __futsal?: {
      game: () => SharedFutsal | undefined;
      /** Every picture of the last seconds, to compare two computers afterwards. */
      past: Moment[];
      /** What this page has sent for the game. */
      sent: { count: number; bytes: number; most: number };
      /** A pass of the guest has reached somebody moved by the computer. */
      passed?: boolean;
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
      // Kept until somebody asks: he may have it for a moment only.
      if (g.feet && !g.feet.you && g.feet.team !== g['you'].team)
        window.__futsal!.passed = true;
      past.push({
        t: Date.now(),
        men: g.men.map((m) => [m.who.at.x, m.who.at.z]),
        phase: `${g.match.phase} ${g.match.restart?.kind ?? ''}`.trim(),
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
      window.__futsal!.passed = false;
      const { stage, pitch, men, match } = g;
      const mine = g['you'];
      const team = leader ? (mine.team === 0 ? 1 : 0) : mine.team;
      const s = g['dir'](team);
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
          stage.p(a, b, 0, mine.who.at);
          return;
        }
        stage.p(-s * 9, -6, 0, mine.who.at);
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
      text: `${g.hud().status} ${g['goalTime'] > 0 ? `GOAL ${g['goalWord']}` : ''}`,
      words: g['words'].length,
      men: g.men.map((m) => m.id.name),
      /** A man of the other team, moved by the computer, has it. */
      passed:
        window.__futsal!.passed === true ||
        (g.feet !== undefined && !g.feet.you && g.feet.team !== g['you'].team),
    };
  });

const tap = async (side: Side, key: string) => {
  await side.keyboard.down(key);
  await side.waitForTimeout(60);
  await side.keyboard.up(key);
};

/** On the board of a page, or what a plain friend would read there. */
const says = (side: Side, text: RegExp) =>
  expect
    .poll(async () => (await seen(side))?.text, { timeout: 15_000 })
    .toMatch(text);

/**
 * The whole match of two: `host` leads, `guest` does the playing. Five a side:
 * in '3v3' only friends play, so a guest would have nobody but his keeper to pass to.
 */
async function play(host: Side, guest: Side) {
  const sides = [host, guest];
  for (const page of sides)
    await expect
      .poll(
        async () => {
          // Who plays has just pressed a key; without one the browser keeps the mouse.
          if ('getByTestId' in page) await page.keyboard.press('Shift');
          return (await seen(page))?.started;
        },
        { timeout: 60_000 },
      )
      .toBe(true);
  await shoot(
    'screenshot' in host ? host : guest,
    `walk-in-${'screenshot' in host ? 'host' : 'guest'}`,
  );
  for (const page of sides)
    await expect
      .poll(async () => (await seen(page))?.phase, { timeout: 30_000 })
      .toMatch(/play|restart/);
  // The mouse aims from the start. If the game took more than 5 s to come, the browser
  // refuses it, and the first keys of the player ask again (futsal-mouse.ts).
  for (const page of sides)
    if ('getByTestId' in page)
      await expect
        .poll(
          async () => {
            const has = () =>
              page.evaluate(() => document.pointerLockElement?.tagName);
            if (!(await has())) await tap(page, 'KeyW');
            return has();
          },
          { timeout: 5_000 },
        )
        .toBe('CANVAS');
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
  const gaps: string[] = [];
  let k = 0;
  let shown = 0;
  for (const m of theirs!) {
    // After a pause of the guest's page (a screenshot) this may still be the
    // picture from before it, with the time of now.
    const pause = m.t - shown;
    shown = m.t;
    // Before that everybody walked in by himself.
    if (m.t < before[0]!.t) continue;
    while (k + 1 < ours!.length && ours![k + 1]!.t <= m.t) k += 1;
    // Where ours stood at this very moment, between two pictures: with 16
    // pictures a second a runner is 40 cm further from one to the next.
    const from = ours![k]!,
      to = ours![k + 1];
    if (!to || from.t > m.t || to.t - from.t > 120) continue;
    const old = pause > 120 || (m.behind ?? 0) > 60;
    const part = (m.t - from.t) / (to.t - from.t || 1);
    m.men.forEach(([x, z], i) => {
      const [ax, az] = from.men[i]!,
        [bx, bz] = to.men[i]!;
      const gap = Math.hypot(
        x - ax - (bx - ax) * part,
        z - az - (bz - az) * part,
      );
      if (gap > 1.2)
        gaps.push(
          `${((m.t - before[0]!.t) / 1000).toFixed(2)} s, man ${i}: ${gap.toFixed(2)} m, host ${ax.toFixed(1)} ${az.toFixed(1)} (${from.phase ?? '?'}), guest ${x.toFixed(1)} ${z.toFixed(1)} (${m.phase ?? '?'}), pause ${pause.toFixed(0)} ms${old ? ', old picture' : ''} ${m.line ?? ''}`,
        );
      if (old) return;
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
  if (gaps.length)
    console.log(
      `${gaps.length} gaps over 1.2 m:\n${gaps
        .filter((_, i) => i < 24 || i % 8 === 0)
        .slice(0, 90)
        .join('\n')}`,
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
  // One man alone does not show in the number for all of them.
  men.forEach((m, i) => expect(m, `man ${i}`).toBeLessThan(1));
  for (const r of rates) {
    expect(r.messages).toBeLessThan(20);
    expect(r.most).toBeLessThan(1600);
  }

  // V is the other camera, for this player alone; play goes on for both.
  const page = ('screenshot' in host ? host : guest) as Page;
  const name = page === host ? 'host' : 'guest';
  const from = () =>
    page.evaluate(() => {
      const g = window.__futsal!.game()!;
      const { x, z } = g['ctx'].camera.position;
      return { side: g.side, b: g.stage.b(x, z) };
    });
  // The camera of both teams stands at the side line without trees.
  expect((await from()).side).toBe(true);
  expect((await from()).b).toBeLessThan(-12);
  await page.keyboard.press('KeyV');
  await page.waitForTimeout(900);
  expect((await from()).side).toBe(false);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(500);
  await shoot(page, `${name}-behind`);
  await page.keyboard.up('KeyW');
  await page.keyboard.press('KeyV');
  await page.waitForTimeout(500);
  expect((await from()).side).toBe(true);

  const [one, two] = await Promise.all(sides.map(seen));
  expect(Math.abs(one!.clock - two!.clock)).toBeLessThan(1);

  // A pass of the guest reaches the man he looks at.
  await Promise.all([lay(host, 'pass', true), lay(guest, 'pass', false)]);
  await guest.waitForTimeout(2200);
  await shoot(guest, 'guest-pass');
  // The second team plays to the left. Without a direction the safest man gets it.
  await guest.keyboard.down('KeyA');
  await guest.waitForTimeout(100);
  await tap(guest, 'KeyJ');
  await guest.keyboard.up('KeyA');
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
  await guest.keyboard.down('KeyK');
  await guest.waitForTimeout(500);
  await guest.keyboard.up('KeyK');
  await says(guest, /GOAL You scored!/);
  await says(host, /GOAL Friend \d/);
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
  await says(host, /Kick-in for them/);
  await says(guest, /Kick-in: (kick it|hold)/);
  await shoot(guest, 'guest-kickin');
  await shoot(host, 'host-kickin');
  await tap(guest, 'KeyJ');
  for (const page of sides)
    await expect
      .poll(async () => (await seen(page))!.kickin, { timeout: 3000 })
      .toBe(false);
  expect((await seen(host))!.late).toBe(0);

  // The host leaves with Esc; the match goes on where it was.
  const { clock, score: left } = (await seen(host))!;
  await host.keyboard.press('Escape');
  await expect
    .poll(async () => (await seen(guest))?.leading, { timeout: 10_000 })
    .toBe(true);
  await guest.waitForTimeout(4000);
  const alone = (await seen(guest))!;
  // No goal is lost; in these seconds one more may fall.
  const goals = (score: string) => score.split('-').map(Number);
  const more = goals(alone.score).map((n, i) => n - goals(left)[i]!);
  expect(Math.min(...more)).toBeGreaterThanOrEqual(0);
  expect(more[0]! + more[1]!).toBeLessThanOrEqual(1);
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
      // After 8 silent seconds the page asks whether the server is still there
      // (net/line.ts); its 404 is the answer yes.
      if (m.location().url === `${ROOMS.replace(/^ws/, 'http')}/`) return;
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
    // As a friend does it: Y opens the start screen, a click says ready.
    await page.keyboard.press('KeyY');
    await page.getByTestId('lobby-go').click();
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

test('somebody who watches sees the match of a friend against the computer', async ({
  browser,
}) => {
  test.setTimeout(400_000);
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
  plain.solo();
  const says = setInterval(() => plain.watched(), 2000);
  // He is already playing when the other one comes.
  await expect
    .poll(async () => (await seen(plain))?.phase, { timeout: 40_000 })
    .toBe('play');
  await page.evaluate(async (whom) => {
    const at = '/src/multiplayer/side.ts';
    const { useSideStore } = await import(/* @vite-ignore */ at);
    const wait = setInterval(() => {
      if (!useSideStore.getState().solos[whom]) return;
      clearInterval(wait);
      useSideStore.getState().watch(whom);
    }, 200);
  }, plain.you);
  await expect
    .poll(async () => (await seen(page))?.started, { timeout: 90_000 })
    .toBe(true);
  for (const key of ['KeyW', 'KeyD', 'KeyJ'] as const) {
    await plain.keyboard.down(key);
    await page.waitForTimeout(1500);
    await plain.keyboard.up(key);
  }
  await shoot(page, 'watching');
  const [his, ours] = await Promise.all([seen(plain), seen(page)]);
  expect(Math.abs(his!.clock - ours!.clock)).toBeLessThan(2);
  expect(ours!.score).toBe(his!.score);
  expect(ours!.men).not.toContain('You');
  await page.keyboard.press('KeyV');
  await page.waitForTimeout(1500);
  await shoot(page, 'watching-near');
  clearInterval(says);
  expect(errors).toEqual([]);
  plain.close();
  await friends.close();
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
