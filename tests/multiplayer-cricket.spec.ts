import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { z } from 'zod';
import type {
  SharedCricket,
  cricketEvent,
} from '../src/multiplayer/games/cricket';
import { now, overs, scoreOf } from '../src/minigames/cricket/match';
import {
  isOver,
  merge,
  rolesOf,
  scoreAfter,
} from '../src/multiplayer/games/cricket-rules';
import { PROTOCOL, serverMessage } from '../src/multiplayer/protocol';
import type { ClientMessage, Match } from '../src/multiplayer/protocol';
import { OUTFIT_COLORS, SKIN_TONES } from '../src/systems/save';
import {
  ROOMS,
  openFriends,
  startRooms,
  startTeams,
} from './multiplayer-helpers';

// Cricket with friends: a real page, the real room server on this computer. The
// page plays by itself with mouse and keys, as a person would. Two campuses at
// once need more memory than a small laptop has left: so the friends of the page
// have none, and two real pages play only with TWO_CAMPUSES=1.

/** Five men, in degrees and metres as the batter sees them. */
const FIELD: [number, number][] = [
  [25, 30],
  [60, 22],
  [100, 20],
  [-40, 25],
  [-80, 24],
];
const SHOTS = '.superpowers/shots';

declare global {
  interface Window {
    __cricket?: {
      game: () => SharedCricket | undefined;
      /** What the board on the screen says after every ball. */
      scores: Record<number, string>;
      /** Longest time a flying ball stood still on this screen (s). */
      stood: number;
    };
  }
}

let stop: (() => Promise<void>) | undefined;
/** Complaints of the graphics chip. */
let memory: string[] = [];
test.beforeEach(() => void (memory = []));
test.beforeAll(async () => {
  test.setTimeout(120_000);
  stop = await startRooms();
});
test.afterAll(async () => stop?.());

/** The parts for friends, by day, with somebody who plays. */
async function prepare(page: Page) {
  page.on('console', (m) => {
    if (/OUT_OF_MEMORY|context lost/i.test(m.text())) memory.push(m.text());
  });
  await page.evaluate(async () => {
    const at = (path: string) => import(/* @vite-ignore */ path);
    const { gameClock } = await at('/src/state/clock-store.ts');
    const since = Date.now();
    gameClock.now = () => Date.UTC(2026, 2, 15, 5) + Date.now() - since;
    const { useFriendsStore } = await at('/src/multiplayer/open.ts');
    await useFriendsStore.getState().open();
    useFriendsStore.getState().close();

    const count = await at('/src/minigames/cricket/match.ts');
    const { sessionRef } = await at('/src/state/minigame-store.ts');
    const game = () => {
      const g = sessionRef.current?.inner as SharedCricket | undefined;
      return g?.play && g.match ? g : undefined;
    };
    const mine: NonNullable<typeof window.__cricket> = {
      game,
      scores: {},
      stood: 0,
    };
    window.__cricket = mine;
    const canvas = document.querySelector('canvas')!;
    const mouse = (type: string) =>
      canvas.dispatchEvent(new MouseEvent(type, { button: 0, bubbles: true }));
    const key = (type: string, code: string) =>
      window.dispatchEvent(new KeyboardEvent(type, { code }));
    let held = false,
      clicked = -1,
      called = 0,
      wish = 0,
      stands = 0,
      step = 0,
      last = performance.now();
    const tick = () => {
      requestAnimationFrame(tick);
      const now = performance.now(),
        dt = (now - last) / 1000;
      last = now;
      const g = game();
      if (!g) return;
      const { phase, play, clock, at: ball } = g;
      const i = g.match?.innings.at(-1);
      if (phase === 'result' && i)
        mine.scores[ball] =
          `${i.side === 'you' ? 'You' : 'They'} ${count.scoreOf(i)} · ${count.overs(i.balls)}`;
      stands = phase === 'play' && play.steps === step ? stands + dt : 0;
      step = play.steps;
      mine.stood = Math.max(mine.stood, stands);
      if (!g.batting) {
        if (phase === 'ready' && g['wait'] < 0 && !held) {
          held = true;
          mouse('mousedown');
        } else if (held && (phase !== 'runup' || clock > -0.02)) {
          if (phase === 'ready') return;
          held = false;
          mouse('mouseup');
        }
        return;
      }
      if (!g['yours'] || phase !== 'play') return;
      if (clicked !== ball && clock > play.moment + wish) {
        clicked = ball;
        wish = (Math.random() - 0.5) * 0.12;
        mouse('mousedown');
        mouse('mouseup');
      }
      if (play.phase === 'live' && play.spare() > 0.4 && now - called > 400) {
        called = now;
        key('keydown', 'KeyW');
        key('keyup', 'KeyW');
      }
    };
    tick();
  });
}

const seen = (page: Page) =>
  page.evaluate(() => {
    const g = window.__cricket?.game();
    return g
      ? {
          at: g.at,
          log: g.log,
          phase: g.phase as string,
          role: g['yours'] ? 'bat' : g.batting ? 'watch' : 'bowl',
        }
      : undefined;
  });
const matchOf = (page: Page) =>
  page.evaluate(() => window.__room!.store.getState().match);
const scoresOf = (page: Page) =>
  page.evaluate(() => ({ ...window.__cricket!.scores }));
/** Waits for a moment of the game on this page. */
const until = (
  page: Page,
  want: { at?: number; role?: string; phase?: string; live?: boolean },
) =>
  page.waitForFunction(
    (w) => {
      const g = window.__cricket?.game();
      if (!g || g.at < (w.at ?? 0)) return false;
      const role = g['yours'] ? 'bat' : g.batting ? 'watch' : 'bowl';
      return (
        (!w.role || role === w.role) &&
        (!w.phase || g.phase === w.phase) &&
        (w.live === undefined || (g.play.phase === 'live') === w.live)
      );
    },
    want,
    { timeout: 300_000 },
  );

/** The leader offers, the others say yes, everybody stands on the ground. */
async function begin(pages: Page[], players = pages.length) {
  const [leader, ...others] = pages;
  await leader!.evaluate(() =>
    window.__room!.store.getState().offerGame('cricket', 'match', 'two', 8),
  );
  for (const page of others) {
    await page.waitForFunction(() => window.__room!.store.getState().offer);
    await page.evaluate(() => window.__room!.store.getState().answer(true));
  }
  // Alone there are no teams to make: the room starts by itself.
  if (players > 1) await startTeams(leader!, players);
  for (const page of pages) await until(page, {});
}

/** "You" here are "they" for the other team. */
const swap = (s: string) =>
  s.replace(/^(You|They)/, (w) => (w === 'You' ? 'They' : 'You'));
const feet = (page: Page) =>
  page.evaluate(async () => {
    const path = '/src/state/player-store.ts';
    const { usePlayerStore } = (await import(
      /* @vite-ignore */ path
    )) as typeof import('../src/state/player-store');
    return usePlayerStore.getState().position;
  });
/** Balls that both have on the screen, with the same score. */
function compare(
  a: Record<number, string>,
  b: Record<number, string>,
  against: boolean,
) {
  const both = Object.keys(a).filter((k) => k in b);
  for (const k of both)
    expect(`${k}: ${against ? swap(b[+k]!) : b[+k]}`).toBe(`${k}: ${a[+k]}`);
  return both.length;
}

/** A picture of the play; one without a campus is small (all white). */
async function shoot(page: Page, name: string) {
  const file = await page.screenshot({ path: `${SHOTS}/cricket-${name}.png` });
  expect(file.length, `${name}: the picture is empty`).toBeGreaterThan(250_000);
  expect(memory).toEqual([]);
}

/**
 * A friend without a campus. Speaks the same words on the same line, and takes
 * his time as a person. As the host he plays for the computer's players, too.
 */
class Plain {
  log = '';
  match: Match | undefined;
  you = '';
  private leader = '';
  /** So many have to say yes to his offer. */
  private wanted = 2;
  private busy = '';
  private set = -1;
  /** Seconds from the hand of the bowler to the bat. */
  private flight = 0.74;
  private readonly socket: WebSocket;
  private readonly timer: NodeJS.Timeout;

  constructor(code: string, name: string) {
    this.socket = new WebSocket(`${ROOMS}/room/${code}`);
    this.socket.onopen = () =>
      this.send({
        t: 'join',
        v: PROTOCOL,
        code,
        name,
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
      () => this.play({ k: 'here', log: this.log }),
      2000,
    );
  }
  close() {
    clearInterval(this.timer);
    this.socket.close();
  }
  get leads() {
    return this.leader !== '' && this.leader === this.you;
  }
  offer(wanted: number) {
    this.wanted = wanted;
    this.send({
      t: 'offer',
      game: 'cricket',
      mode: 'match',
      sides: 'two',
      most: 8,
    });
  }
  /** Goes out of the room for good. */
  leave() {
    this.send({ t: 'leave' });
  }
  quit() {
    if (this.match) this.send({ t: 'quit', match: this.match.id });
  }
  private send(m: ClientMessage) {
    this.socket.send(JSON.stringify(m));
  }
  /** Typed: the page drops words that are not exactly those of the game. */
  private play(e: z.input<typeof cricketEvent>) {
    if (this.match) this.send({ t: 'play', match: this.match.id, e });
  }
  private hear(m: ReturnType<typeof serverMessage.parse>) {
    if (m.t === 'welcome') {
      this.you = m.you;
      this.leader = m.leader;
    } else if (m.t === 'leader') this.leader = m.id;
    else if (m.t === 'offer' && m.offer && !m.offer.joined.includes(this.you))
      this.send({ t: 'answer', offer: m.offer.id, yes: true });
    else if (m.t === 'offer' && m.offer && this.leads) {
      if (m.offer.joined.length >= this.wanted)
        this.send({ t: 'begin', offer: m.offer.id });
    } else if (m.t === 'match') {
      if (m.match && m.match.id !== this.match?.id) this.log = '';
      this.match = m.match;
      this.act('');
    } else if (m.t === 'play') {
      const e = m.e as {
        k: string;
        b: number;
        code: string;
        log: string;
        time: number;
      };
      if (e.k === 'bowl') this.flight = e.time;
      if (e.k === 'ball' && e.b === this.log.length) this.log += e.code;
      else if (e.k === 'here' && m.from === this.match?.host)
        this.log = merge(this.log, e.log);
      this.act(e.k);
    }
  }
  private later(ms: number, what: () => unknown) {
    const b = this.log.length;
    setTimeout(() => this.log.length === b && what(), ms);
  }
  private act(heard: string) {
    const { match, you } = this;
    if (!match || isOver(this.log)) return;
    if (!match.teams.some((t) => t.some((m) => 'id' in m && m.id === you)))
      return;
    const b = this.log.length;
    const { batter, bowler } = rolesOf(match, this.log);
    const mine = (m: typeof batter) =>
      'id' in m ? m.id === you : match.host === you;
    const once = (what: string) =>
      this.busy !== what + b && Boolean((this.busy = what + b));
    if (
      mine(bowler) &&
      (mine(batter) || 'bot' in batter || heard === 'set') &&
      once('bowl')
    ) {
      this.play({ k: 'up', b });
      this.later(1500, () =>
        this.play({ k: 'run', b, on: true, field: FIELD, keep: null }),
      );
      this.later(3400, () => {
        this.play({
          k: 'bowl',
          b,
          field: FIELD,
          kind: 'fast',
          x: 4,
          z: -0.15,
          time: 0.74,
          swing: 0,
          turn: 0,
          noball: false,
          hits: [],
          own: [],
          keep: null,
          slip: 0,
        });
        this.act('bowl');
      });
    }
    if (!mine(batter)) return;
    if (heard === 'bowl') {
      if (this.busy === `bat${b}`) return;
      this.busy = `bat${b}`;
      // One run every time; the others follow that, whatever they have seen.
      const swing = {
        at: this.flight,
        do: 'swing',
        aim: 0.4,
        how: 'ground',
      } as const;
      const hit = Math.ceil(this.flight * 10);
      for (let k = 1; k <= 30; k += 1)
        this.later(200 + k * 100, () =>
          this.play({
            k: 'bat',
            b,
            t: k / 10,
            list: k === hit ? [swing] : [],
          }),
        );
      this.later(3300, () => {
        this.play({ k: 'ball', b, code: '1' });
        this.log += '1';
        this.act('');
      });
    } else if (this.set !== b) {
      this.set = b;
      this.later(1300, () => this.play({ k: 'set', b }));
    }
  }
}

/** The board of the page says after every ball what the friend has counted. */
function agree(scores: Record<number, string>, log: string, first: string) {
  const plain = {
    first: 'you',
    names: NAMES,
    size: { you: 1, them: 1 },
  } as const;
  const balls = Object.keys(scores).map(Number);
  for (const b of balls.filter((n) => n < log.length)) {
    const m = scoreAfter(log.slice(0, b + 1), plain);
    const i = now(m);
    const who = i.side === 'you' ? first : first === 'You' ? 'They' : 'You';
    expect(`${b}: ${scores[b]}`).toContain(
      `${b}: ${who} ${scoreOf(i)} · ${overs(i.balls)}`,
    );
  }
  return balls.length;
}
const four = ['', '', '', ''];
const NAMES = { you: four, them: four };
/** Who bats first, in the words of the page. */
const firstOnPage = (page: Page) =>
  page.evaluate(() =>
    window.__cricket!.game()!.match!.first === 'you' ? 'You' : 'They',
  );
const peers = (page: Page, n: number) =>
  expect
    .poll(() =>
      page.evaluate(() => window.__room!.store.getState().peers.length),
    )
    .toBe(n);

test('a page and a friend play a whole match: the same score after every ball', async ({
  browser,
}) => {
  test.setTimeout(900_000);
  const friends = await openFriends(browser, 1);
  const page = friends.pages[0]!;
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await prepare(page);
  const friend = new Plain(friends.code, 'Friend 2');
  await peers(page, 1);
  await begin([page], 2);
  const first = await firstOnPage(page);
  // The seed says which comes first.
  await Promise.all([
    until(page, { role: 'bat', phase: 'runup' }).then(() =>
      shoot(page, 'batter'),
    ),
    until(page, { role: 'bowl', phase: 'play', live: true }).then(() =>
      shoot(page, 'bowler'),
    ),
  ]);
  const spot = await feet(page);
  const card = page.getByTestId('mg-result');
  await expect(card).toBeVisible({ timeout: 700_000 });
  await shoot(page, 'result');
  await expect(card).toContainText(/ win|A tie/);
  const scores = await scoresOf(page);
  expect(isOver(friend.log)).toBe(true);
  expect(agree(scores, friend.log, first)).toBe(friend.log.length);
  console.info(
    friend.log,
    await card.innerText(),
    await page.evaluate(() => window.__cricket!.stood),
  );
  // No ball hangs in the air while the words of the friend are on their way.
  expect(await page.evaluate(() => window.__cricket!.stood)).toBeLessThan(0.5);
  // The page is the host and ends it for the room; it has stepped aside.
  await expect
    .poll(async () => (await matchOf(page)) === undefined, { timeout: 15_000 })
    .toBe(true);
  await expect
    .poll(async () => {
      const p = await feet(page);
      return Math.hypot(p[0] - spot[0], p[2] - spot[2]);
    })
    .toBeGreaterThan(1);
  friend.close();
  expect(errors).toEqual([]);
  await friends.close();
});

test('three friends and a computer player: the host leaves, the others play on', async ({
  browser,
}) => {
  test.setTimeout(900_000);
  const friends = await openFriends(browser, 1);
  const page = friends.pages[0]!;
  await prepare(page);
  const host = new Plain(friends.code, 'Friend 2');
  await peers(page, 1);
  const third = new Plain(friends.code, 'Friend 3');
  await peers(page, 2);
  await page.evaluate(
    (id) => window.__room!.store.getState().lead(id),
    host.you,
  );
  await expect.poll(() => host.leads).toBe(true);
  // Everybody has to be in: who misses the offer would only watch.
  host.offer(3);
  await page.waitForFunction(() => window.__room!.store.getState().offer);
  await page.evaluate(() => window.__room!.store.getState().answer(true));
  await until(page, {});
  const first = await firstOnPage(page);
  const match = (await matchOf(page))!;
  expect(match.teams.map((t) => t.length)).toEqual([2, 2]);
  expect(match.teams.flat().filter((m) => 'bot' in m)).toHaveLength(1);
  expect(match.host).toBe(host.you);
  await until(page, { role: 'watch', phase: 'play', live: true });
  await shoot(page, 'watcher');

  // In the middle of a ball, whoever bats or bowls it.
  host.quit();
  await expect.poll(async () => (await matchOf(page))?.host).not.toBe(host.you);
  // Past the next change of players, which comes every six balls.
  const from = (await seen(page))!.at;
  await until(page, { at: from + 6, phase: 'ready' });
  const { log } = (await seen(page))!;
  expect(third.log.slice(0, log.length)).toBe(log);
  const scores = await scoresOf(page);
  expect(
    agree(scores, third.log, first),
    `balls ${Object.keys(scores).join()} of ${log.length}, the host left at ${from}`,
  ).toBeGreaterThan(from + 4);
  host.close();
  third.close();
  await friends.close();
});

test('two real pages play a whole match: the same score after every ball', async ({
  browser,
}) => {
  test.skip(
    !process.env.TWO_CAMPUSES,
    'two campuses need more memory than a small laptop has left',
  );
  test.setTimeout(900_000);
  const friends = await openFriends(browser, 2, {
    games: [{ body: 'Male' }, { body: 'Female', roll: '23L-4321' }],
  });
  const { pages } = friends;
  const errors: string[] = [];
  for (const page of pages) {
    page.on('pageerror', (e) => errors.push(e.message));
    await prepare(page);
  }
  await begin(pages);
  const roles = await Promise.all(
    pages.map(async (p) => (await seen(p))!.role),
  );
  expect([...roles].sort()).toEqual(['bat', 'bowl']);
  const bowler = pages[roles.indexOf('bowl')]!,
    batter = pages[roles.indexOf('bat')]!;
  await until(bowler, { at: 1, phase: 'ready' });
  await shoot(bowler, 'two-bowler-aims');
  await until(batter, { at: 2, phase: 'runup' });
  await shoot(batter, 'two-batter');
  await until(bowler, { at: 2, phase: 'play', live: true });
  await shoot(bowler, 'two-bowler-after');

  const results = await Promise.all(
    pages.map(async (page, i) => {
      const card = page.getByTestId('mg-result');
      await expect(card).toBeVisible({ timeout: 700_000 });
      const text = await card.innerText();
      await shoot(page, `result-${i}`);
      return text;
    }),
  );
  console.info(results.join('\n---\n'));
  // The teams have names, or are "You" and "They" on each side.
  const said = results.map(
    (s) => /(\S+) win|A tie/.exec(s.replaceAll(' (you)', ''))![0],
  );
  const other = said[1]!.replace(/^(You|They)/, swap);
  expect(other).toBe(said[0]);
  const [a, b] = await Promise.all(pages.map(scoresOf));
  console.info(
    a,
    await Promise.all(
      pages.map((p) => p.evaluate(() => window.__cricket!.stood)),
    ),
  );
  expect(Object.keys(b!)).toEqual(Object.keys(a!));
  expect(compare(a!, b!, true)).toBeGreaterThan(5);
  // The host ends it for the room, and nobody stands in his friend.
  for (const page of pages)
    await expect
      .poll(async () => (await matchOf(page)) === undefined, {
        timeout: 15_000,
      })
      .toBe(true);
  await expect
    .poll(async () => {
      const [p, q] = await Promise.all(pages.map(feet));
      return Math.hypot(p![0] - q![0], p![2] - q![2]);
    })
    .toBeGreaterThan(1);
  expect(errors).toEqual([]);
  await friends.close();
});

test('alone against the computer: batting and bowling, and a second match', async ({
  browser,
}) => {
  test.setTimeout(900_000);
  const friends = await openFriends(browser, 1);
  const page = friends.pages[0]!;
  await prepare(page);
  // The panel offers games as soon as a friend is in the room.
  const friend = new Plain(friends.code, 'Friend 2');
  await peers(page, 1);
  // From the panel, where the mouse is free: the game takes it by itself.
  const panel = page.getByTestId('friends-panel');
  const row = panel.getByTestId('shared-cricket');
  const locked = () =>
    page.evaluate(() => Boolean(document.pointerLockElement));
  await page.keyboard.press('o');
  await panel.locator('summary').click();
  const start = row.getByRole('button', { name: 'Start with friends' });
  await expect(start).toBeEnabled();
  expect(await locked()).toBe(false);
  await start.click();
  // The start screen stands there, and the friend is ready.
  await expect(page.getByTestId('cricket-lobby')).toBeVisible();
  await expect(page.getByTestId('lobby-go')).toHaveText('Start');
  await expect(page.getByTestId('lobby-note')).toContainText(
    'Everybody is ready',
  );
  expect(await locked()).toBe(false);
  // He goes home before the start: the room begins by itself, and the computer
  // plays for him.
  friend.leave();
  await peers(page, 0);
  await until(page, {});
  await expect(page.getByTestId('friends-lobby')).toHaveCount(0);
  await expect(panel).toHaveCount(0);
  expect((await matchOf(page))!.teams.flat()).toContainEqual({ bot: 1 });
  await expect.poll(locked).toBe(true);
  await Promise.all(
    ['bat', 'bowl'].map((role) =>
      until(page, { role, phase: 'play', live: true }).then(() =>
        shoot(page, `you-${role}`),
      ),
    ),
  );
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('mg-result')).toContainText(
    'You left the game.',
  );
  await expect(page.getByTestId('cricket-screen')).toHaveCount(0);
  await expect.poll(async () => await matchOf(page)).toBeUndefined();
  await begin([page]);
  await until(page, { at: 1 });
  await expect(page.getByTestId('cricket-screen')).toHaveCount(1);
  await friends.close();
});
