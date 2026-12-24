import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { SharedFutsal } from '../src/multiplayer/games/futsal';
import { openFriends, startRooms } from './multiplayer-helpers';

// Futsal with friends: two real pages on one pitch, in a room of the real
// server on this computer.

const SHOTS = '.superpowers/shots';
const SCENE = 'src/multiplayer/MultiplayerScene.tsx';

interface Moment {
  t: number;
  men: [number, number][];
}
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
test.beforeAll(async () => {
  test.setTimeout(120_000);
  stop = await startRooms();
});
test.afterAll(async () => stop?.());

/** The parts for friends, by day, and a look into the match. */
async function prepare(page: Page) {
  // Until the scene for friends brings the host of the shared games itself.
  if (!readFileSync(SCENE, 'utf8').includes('SharedGameHost'))
    await page.route(
      (url) => url.pathname === `/${SCENE}` && !url.search.includes('own'),
      (route) =>
        route.fulfill({
          contentType: 'text/javascript',
          body: `import Scene from '/${SCENE}?own';
            import { SharedGameHost } from '/src/multiplayer/games/SharedGameHost.tsx';
            export default () => [Scene({}), SharedGameHost({})];`,
        }),
    );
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
      if (!g?.men || g.match.phase !== 'play') return;
      past.push({
        t: Date.now(),
        men: g.men.map((m) => [m.who.at.x, m.who.at.z]),
      });
      if (past.length > 2000) past.shift();
    };
    tick();
  });
}

const seen = (page: Page) =>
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
      ball: g.ball.speed,
    };
  });

test('two friends on one pitch: same men, same ball, same goals, and it goes on without the host', async ({
  browser,
}) => {
  test.setTimeout(400_000);
  const friends = await openFriends(browser, 2, {
    games: [{ body: 'Male' }, { body: 'Female', roll: '23L-4321' }],
  });
  const [host, guest] = friends.pages as [Page, Page];
  const errors: string[] = [];
  for (const page of friends.pages) {
    page.on('pageerror', (e) => errors.push(e.message));
    await prepare(page);
  }
  await host.evaluate(() =>
    window.__room!.store.getState().offerGame('futsal', '3v3', 'two'),
  );
  await guest.waitForFunction(() => window.__room!.store.getState().offer);
  await guest.evaluate(() => window.__room!.store.getState().answer(true));
  for (const page of friends.pages)
    await expect
      .poll(async () => (await seen(page))?.started, { timeout: 60_000 })
      .toBe(true);
  expect((await seen(host))!.leading).toBe(true);
  expect((await seen(guest))!.leading).toBe(false);
  expect((await seen(host))!.you).not.toBe((await seen(guest))!.you);

  // Both run about, and every man is at the same place on both screens.
  const before = await Promise.all(
    friends.pages.map((p) =>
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
  await host.screenshot({ path: `${SHOTS}/futsal-host.png` });
  await guest.screenshot({ path: `${SHOTS}/futsal-guest.png` });
  const after = await Promise.all(
    friends.pages.map((p) =>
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
    friends.pages.map((p) => p.evaluate(() => window.__futsal!.past)),
  );
  const far: number[] = [];
  let k = 0;
  for (const m of theirs!) {
    while (k + 1 < ours!.length && ours![k + 1]!.t <= m.t) k += 1;
    if (Math.abs(ours![k]!.t - m.t) > 60) continue;
    m.men.forEach(([x, z], i) => {
      const [ox, oz] = ours![k]!.men[i]!;
      far.push(Math.hypot(x - ox, z - oz));
    });
  }
  far.sort((a, b) => a - b);
  const at = (share: number) => far[Math.floor(far.length * share)]!;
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

  // The ball lies in front of the open goal, and the guest stands behind it.
  const scoreBefore = (await seen(host))!.score;
  await expect
    .poll(async () => (await seen(host))?.phase, { timeout: 30_000 })
    .toBe('play');
  const lay = (page: Page, leads: boolean) =>
    page.evaluate((leader) => {
      const g = window.__futsal!.game()!;
      const { stage, pitch, men } = g;
      const mine = g['you'];
      const guestTeam = leader ? 1 - mine.team : mine.team;
      const s = guestTeam === 0 ? 1 : -1;
      const until = Date.now() + 2500;
      const put = () => {
        if (Date.now() > until) return;
        requestAnimationFrame(put);
        const { player } = g['room'];
        if (!leader) {
          player.teleport(stage.v3(s * (pitch.half - 5), 0));
          player.setYaw(stage.yaw + (s > 0 ? 0 : Math.PI));
          return;
        }
        player.teleport(stage.v3(-s * 5, 5));
        men.forEach((m) => {
          if (m.you) return;
          stage.p(-s * (pitch.half - 1), 0, 0, m.who.at);
          m.goal.copy(m.who.at);
        });
        g['holder'] = undefined;
        const spot = stage.p(s * (pitch.half - 4.4), 0, 0.1);
        g.ball.place(spot.x, spot.y, spot.z);
      };
      put();
    }, leads);
  await Promise.all([lay(host, true), lay(guest, false)]);
  await guest.waitForTimeout(1700);
  await guest.mouse.move(640, 360);
  await guest.mouse.down();
  await guest.waitForTimeout(900);
  await guest.screenshot({ path: `${SHOTS}/futsal-guest-aims.png` });
  await guest.mouse.up();
  for (const page of friends.pages)
    await page.waitForFunction(
      () => window.__futsal!.game()!.ball.speed > 4,
      undefined,
      { timeout: 5000 },
    );
  for (const page of friends.pages)
    await expect
      .poll(async () => (await seen(page))!.score, { timeout: 10_000 })
      .not.toBe(scoreBefore);
  await expect(guest.getByTestId('mg-status')).toHaveText('GOAL! You scored');
  await guest.screenshot({ path: `${SHOTS}/futsal-guest-goal.png` });
  await host.screenshot({ path: `${SHOTS}/futsal-host-goal.png` });
  const { score } = (await seen(host))!;
  expect((await seen(guest))!.score).toBe(score);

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
  await guest.screenshot({ path: `${SHOTS}/futsal-guest-alone.png` });
  expect(errors).toEqual([]);
  await friends.close();
});
