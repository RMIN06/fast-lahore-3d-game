import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { SharedRally } from '../src/multiplayer/games/rally';
import { hitter, rallyOf, striker } from '../src/multiplayer/games/rally-rules';
import { PROTOCOL, serverMessage } from '../src/multiplayer/protocol';
import type { ClientMessage, Match } from '../src/multiplayer/protocol';
import { BADMINTON, TABLE_TENNIS } from '../src/minigames/rally';
import { OUTFIT_COLORS, SKIN_TONES } from '../src/systems/save';
import {
  ROOMS,
  openFriends,
  startRooms,
  startTeams,
} from './multiplayer-helpers';

// Badminton and table tennis with friends: two real pages against each other,
// in a room of the real server on this computer. Two campuses at once need more
// than 2 GB: where Windows has less left, the pictures turn white. So one page
// plays against a friend without a campus, and two only with TWO_CAMPUSES=1.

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
        rally.scores[g.at] = g.hud().score.replace(' (you)', '');
        const { memory } = g.room.renderer!.info;
        rally.memory.push(memory.geometries + memory.textures);
      }
      const { t, meet } = {
        t: g['t'],
        meet: g['meet'],
      };
      const ready =
        g.phase === 'serve-you'
          ? t > 1 && g['placed']
          : g.phase === 'to-you' &&
            meet &&
            t > meet.time - g.sport.ahead + wish;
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

/** Until everybody has seen the end; the match never stands still. */
async function playOn(pages: Page[]) {
  let last = '',
    moved = Date.now();
  for (;;) {
    const now = JSON.stringify(await Promise.all(pages.map(stateOf)));
    if (/^\[null(,null)*\]$/.test(now)) return;
    if (now !== last) [last, moved] = [now, Date.now()];
    expect(Date.now() - moved, `stands still: ${now}`).toBeLessThan(20_000);
    await pages[0]!.waitForTimeout(500);
  }
}

/** Also what the graphics chip says. */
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

const GAMES = {
  badminton: { rules: { ...BADMINTON, target: 7 }, answer: 0.9 },
  tabletennis: { rules: { ...TABLE_TENNIS, target: 5 }, answer: 0.45 },
};
type Game = keyof typeof GAMES;

/** A friend without a campus, who speaks the same words on the same line. */
class Plain {
  /** What he would see on his sign after every point. */
  readonly scores: Record<number, string> = {};
  private log = '';
  private match: Match | undefined;
  private you = '';
  private readonly socket: WebSocket;
  private readonly timer: NodeJS.Timeout;

  constructor(
    code: string,
    private readonly game: Game,
  ) {
    this.socket = new WebSocket(`${ROOMS}/room/${code}`);
    this.socket.onopen = () =>
      this.send({
        t: 'join',
        v: PROTOCOL,
        code,
        name: 'Friend 2',
        look: {
          body: 'male',
          skinTone: SKIN_TONES[1],
          hair: 'short',
          outfitColor: OUTFIT_COLORS[1],
        },
      });
    this.socket.onmessage = (e: MessageEvent<unknown>) => {
      if (typeof e.data === 'string')
        this.hear(serverMessage.parse(JSON.parse(e.data)));
    };
    this.timer = setInterval(
      () =>
        // `up`: here everybody stands ready for the next serve at once.
        this.say({ k: 'here', log: this.log, up: this.log.length }),
      2000,
    );
  }
  close() {
    clearInterval(this.timer);
    this.socket.close();
  }
  private send(m: ClientMessage) {
    this.socket.send(JSON.stringify(m));
  }
  private say(e: unknown) {
    if (this.match) this.send({ t: 'play', match: this.match.id, e });
  }
  private hear(m: ReturnType<typeof serverMessage.parse>) {
    if (m.t === 'welcome') this.you = m.you;
    else if (m.t === 'offer' && m.offer && !m.offer.joined.includes(this.you))
      this.send({ t: 'answer', offer: m.offer.id, yes: true });
    else if (m.t === 'match') {
      const first = !this.match;
      this.match = m.match;
      if (first) this.next(0, 12000);
    } else if (m.t === 'play') {
      const e = m.e as { k: string; p: number; n: number; kind?: string };
      if (/here|back/.test(e.k) || e.p !== this.log.length) return;
      if (e.kind === 'good' || e.kind === 'loose')
        this.next(e.n + 1, GAMES[this.game].answer * 1000);
      else this.lost(e.n, e.kind === 'cord');
    }
  }
  private get rally() {
    return rallyOf(this.log, GAMES[this.game].rules);
  }
  /** Stroke `n` of this point was a bad one. */
  private lost(n: number, wins = false) {
    const team = striker(this.rally.server, n);
    this.log += wins ? team : team ? 0 : 1;
    const { score, over } = this.rally;
    this.scores[this.log.length - 1] = `A ${score[0]} – ${score[1]} B`;
    if (over) return;
    this.next(0, 9000);
  }
  private next(n: number, wait: number) {
    const p = this.log.length;
    if (!this.match) return;
    const how = this.game === 'badminton' ? 'halves' : 'turns';
    const m = hitter(this.match.teams, how, this.rally, p, n);
    if (!('id' in m && m.id === this.you)) return;
    setTimeout(() => {
      if (p !== this.log.length) return;
      const about = { p, n, seen: n ? GAMES[this.game].answer : 0 };
      if (n > 2 && Math.random() < 0.5) {
        this.say({ k: 'miss', ...about });
        this.lost(n);
      } else
        this.say({
          ...{ k: 'hit', ...about, kind: 'good', c: 'left', off: 0, q: 0.7 },
          b: Math.random() - 0.5,
        });
    }, wait);
  }
}

for (const id of ['badminton', 'tabletennis'] as const)
  test(`${id}: to the end against a friend far away, with the same score after every point`, async ({
    browser,
  }) => {
    test.setTimeout(500_000);
    const friends = await openFriends(browser, 1, {
      games: [{ graphics: 'low' }],
    });
    const page = friends.pages[0]!;
    const errors = complaints([page]);
    await prepare(page);
    const plain = new Plain(friends.code, id);
    await page.waitForFunction(
      () => window.__room!.store.getState().peers.length === 1,
    );
    await page.evaluate(
      (game) =>
        window.__room!.store.getState().offerGame(game, 'quick', 'two', 2),
      id,
    );
    await startTeams(page, 2);
    await expect.poll(() => stateOf(page), { timeout: 60_000 }).toBeTruthy();
    const { team } = (await stateOf(page))!;
    await page.waitForFunction(
      () => {
        const g = window.__rally!.game();
        return g && g.stroke > 1 && g.phase === 'to-you' && g['t'] > 0.3;
      },
      undefined,
      { timeout: 90_000 },
    );
    await shoot(page, `${id}-team-${team ? 'b' : 'a'}`);
    await playOn([page]);
    const { scores, strokes, stood, memory } = await page.evaluate(() => {
      const { scores, strokes, stood, memory } = window.__rally!;
      return { scores, strokes, stood, memory: [memory[0]!, memory.at(-1)!] };
    });
    console.log(id, 'team', team, plain.scores, { strokes, stood, memory });
    const all = Object.keys(plain.scores).length;
    expect(Object.keys(scores).length).toBe(all);
    expect(plain.scores).toMatchObject(scores);
    expect(stood).toBeLessThan(0.5);
    // A long match does not fill the graphics memory.
    expect(memory[1]! - memory[0]!).toBeLessThan(20);
    const [, a, b] = /^A (\d+) – (\d+) B$/.exec(plain.scores[all - 1]!)!;
    await expect(page.getByTestId('mg-result')).toContainText(
      Number(a) > Number(b) ? `Team A won ${a}–${b}` : `Team B won ${b}–${a}`,
    );
    // The campus is still there some time after the game.
    await page.waitForTimeout(5000);
    await shoot(page, `${id}-far-result`);
    expect(errors).toEqual([]);
    plain.close();
    await friends.close();
  });

// One place for each pair of pages: two in a row fill the graphics memory.
for (const [id, target] of [
  ['badminton', 7],
  ['tabletennis', 5],
] as const)
  test(`${id}: two friends play to the end, with the same score after every point`, async ({
    browser,
  }) => {
    test.skip(
      !process.env.TWO_CAMPUSES,
      'needs more than 2 GB for the second campus',
    );
    test.setTimeout(600_000);
    const friends = await openFriends(browser, 2, {
      games: [
        { body: 'Male', graphics: 'low' },
        { body: 'Female', roll: '23L-4321', graphics: 'low' },
      ],
    });
    const [host, guest] = friends.pages as [Page, Page];
    const errors = complaints(friends.pages);
    for (const page of friends.pages) await prepare(page);
    await host.evaluate(
      (game) =>
        window.__room!.store.getState().offerGame(game, 'quick', 'two', 2),
      id,
    );
    await guest.waitForFunction(() => window.__room!.store.getState().offer);
    await guest.evaluate(() => window.__room!.store.getState().answer(true));
    await startTeams(host, 2);
    for (const page of friends.pages)
      await expect.poll(() => stateOf(page), { timeout: 60_000 }).toBeTruthy();
    expect((await stateOf(host))!.team).not.toBe((await stateOf(guest))!.team);
    await expect(host.getByTestId('mg-score')).toHaveText(
      /^A( \(you\))? \d+ – \d+ B( \(you\))?$/,
    );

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
    await playOn(friends.pages);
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
    expect(Object.keys(a!.scores).length).toBeGreaterThanOrEqual(target);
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
