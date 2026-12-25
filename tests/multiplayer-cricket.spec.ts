import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { BALLS, overs } from '../src/minigames/cricket/rules';
import {
  TEAM,
  add,
  inningsOf,
  merge,
  nextBall,
  rolesOf,
} from '../src/multiplayer/games/cricket-rules';
import type { Log } from '../src/multiplayer/games/cricket-rules';
import { PROTOCOL, serverMessage } from '../src/multiplayer/protocol';
import type { ClientMessage, Match } from '../src/multiplayer/protocol';
import { OUTFIT_COLORS, SKIN_TONES } from '../src/systems/save';
import { ROOMS, openFriends, startRooms } from './multiplayer-helpers';

// Cricket with friends: real pages, the real room server on this computer.
// Every page plays by itself with the mouse, as a person would.

const SHOTS = '.superpowers/shots';

interface Seen {
  phase: string;
  at: number;
  role: 'bat' | 'bowl' | 'watch';
  aiming: boolean;
  bodies: number;
}
declare global {
  interface Window {
    __cricket?: () => Seen | undefined;
    /** Score on the screen after every ball: "Team A over 0.3" to "A 7/0 – B 0/0". */
    __scores?: Record<string, string>;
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

/** The parts for friends, by day, with somebody who clicks. */
async function prepare(page: Page) {
  // Several campuses at once need much graphics memory.
  await page.setViewportSize({ width: 960, height: 540 });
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

    const { sessionRef } = await at('/src/state/minigame-store.ts');
    const press = (type: string) =>
      window.dispatchEvent(new MouseEvent(type, { button: 0 }));
    const scores: Record<string, string> = (window.__scores = {});
    let clicked = -1,
      wish = 0.8;
    const game = () => sessionRef.current?.inner;
    window.__cricket = () => {
      const g = game();
      return (
        g && {
          phase: g.batting.phase,
          at: g.at,
          role: g.isYou(g.roles.batter)
            ? 'bat'
            : g.isYou(g.roles.bowler)
              ? 'bowl'
              : 'watch',
          aiming: g.aiming,
          bodies: g.batting.stage.athletes.length,
        }
      );
    };
    const tick = () => {
      requestAnimationFrame(tick);
      const status = document.querySelector(
        '[data-testid="mg-status"]',
      )?.textContent;
      const over = /^(Team .) bats, (over \d\.\d)/.exec(status ?? '');
      const score = document.querySelector('[data-testid="mg-score"]');
      if (over && score) scores[`${over[1]} ${over[2]}`] = score.textContent!;
      const g = game();
      if (!g?.batting) return;
      if (g.aiming) {
        // Holds until the bar is nearly full.
        if (g.held === undefined) {
          press('mouseup');
          press('mousedown');
        } else if (g.held > 0.92) press('mouseup');
      } else if (
        g.isYou(g.roles.batter) &&
        g.batting.phase === 'delivery' &&
        clicked !== g.at &&
        g.batting.t > wish
      ) {
        clicked = g.at;
        wish = 0.68 + Math.random() * 0.22;
        press('mouseup');
        press('mousedown');
        press('mouseup');
      }
    };
    tick();
  });
}

const seen = (page: Page) => page.evaluate(() => window.__cricket?.());
const matchOf = (page: Page) =>
  page.evaluate(() => window.__room!.store.getState().match);
const scoresOf = (page: Page) => page.evaluate(() => ({ ...window.__scores! }));

/** The leader offers, the others say yes, everybody stands on the ground. */
async function begin(pages: Page[]) {
  const [leader, ...others] = pages;
  await leader!.evaluate(() =>
    window.__room!.store.getState().offerGame('cricket', 'batting', 'two'),
  );
  for (const page of others) {
    await page.waitForFunction(() => window.__room!.store.getState().offer);
    await page.evaluate(() => window.__room!.store.getState().answer(true));
  }
  for (const page of pages)
    await expect
      .poll(async () => (await seen(page))?.bodies ?? 0, { timeout: 60_000 })
      .toBeGreaterThan(6);
}

/** Balls that both have on the screen, with the same score. */
function compare(a: Record<string, string>, b: Record<string, string>) {
  const both = Object.keys(a).filter((k) => k in b);
  for (const k of both) expect(`${k}: ${b[k]}`).toBe(`${k}: ${a[k]}`);
  return both.length;
}

/** A picture of the play; one without a campus is small (all white). */
async function shoot(page: Page, name: string) {
  const file = await page.screenshot({ path: `${SHOTS}/cricket-${name}.png` });
  expect(file.length, `${name}: the picture is empty`).toBeGreaterThan(250_000);
  expect(memory).toEqual([]);
}

/**
 * A friend without a campus: three of them do not fit into the memory of a
 * laptop. Speaks the same words on the same line, and times his balls like the game.
 */
class Plain {
  log: Log = ['', ''];
  match: Match | undefined;
  readonly scores: Record<string, string> = {};
  private you = '';
  private busy = -1;
  private readonly socket: WebSocket;
  private readonly timer: NodeJS.Timeout;

  constructor(code: string) {
    this.socket = new WebSocket(`${ROOMS}/room/${code}`);
    this.socket.onopen = () =>
      this.send({
        t: 'join',
        v: PROTOCOL,
        code,
        name: 'Friend 3',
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
  private send(m: ClientMessage) {
    this.socket.send(JSON.stringify(m));
  }
  private play(e: unknown) {
    if (this.match) this.send({ t: 'play', match: this.match.id, e });
  }
  private hear(m: ReturnType<typeof serverMessage.parse>) {
    if (m.t === 'welcome') this.you = m.you;
    else if (m.t === 'offer' && m.offer && !m.offer.joined.includes(this.you))
      this.send({ t: 'answer', offer: m.offer.id, yes: true });
    else if (m.t === 'match') {
      this.match = m.match;
      this.bowl();
    } else if (m.t === 'play') {
      const e = m.e as { k: string; b: number; code: '0'; log: Log };
      if (e.k === 'ball' && e.b === nextBall(this.log))
        this.know(add(this.log, e.code));
      else if (e.k === 'here' && m.from === this.match?.host)
        this.know(merge(this.log, e.log));
      else if (e.k === 'bowl' && this.turn('batter')) this.bat();
    }
  }
  private turn(role: 'batter' | 'bowler') {
    const ball = nextBall(this.log);
    if (!this.match || ball === undefined) return false;
    const m = rolesOf(this.match.teams, ball)[role];
    return 'id' in m && m.id === this.you;
  }
  private know(log: Log) {
    this.log = log;
    const [a, b] = log.map(inningsOf);
    const side = log[1] ? 1 : 0;
    this.scores[`${TEAM[side]} over ${overs(log[side].length % (BALLS + 1))}`] =
      `A ${a!.runs}/${a!.wickets} – B ${b!.runs}/${b!.wickets}`;
    this.bowl();
  }
  private bowl() {
    const b = nextBall(this.log)!;
    if (!this.turn('bowler') || this.busy === b) return;
    this.busy = b;
    setTimeout(
      () => this.play({ k: 'bowl', b, line: -0.2, length: 5.2, rate: 1 }),
      6000,
    );
  }
  /** One run every time; the others follow that, whatever they have seen. */
  private bat() {
    const b = nextBall(this.log)!;
    setTimeout(() => this.play({ k: 'swing', b, at: 0.8 }), 2950);
    setTimeout(() => {
      this.play({ k: 'ball', b, code: '1' });
      this.know(add(this.log, '1'));
    }, 3150);
  }
}

test('three friends and a computer player: the host leaves, the others play on', async ({
  browser,
}) => {
  test.setTimeout(600_000);
  const friends = await openFriends(browser, 2);
  const { pages, ids } = friends;
  for (const page of pages) await prepare(page);
  const third = new Plain(friends.code);
  await expect
    .poll(() =>
      pages[0]!.evaluate(() => window.__room!.store.getState().peers.length),
    )
    .toBe(2);
  await begin(pages);
  const { teams, host } = (await matchOf(pages[0]!))!;
  expect(teams.map((t) => t.length)).toEqual([2, 2]);
  expect(teams.flat().filter((m) => 'bot' in m)).toHaveLength(1);
  expect(host).toBe(ids[0]);

  const reach = (page: Page, ball: number) =>
    page.waitForFunction((n) => (window.__cricket?.()?.at ?? 0) >= n, ball, {
      timeout: 200_000,
    });
  for (const page of pages) await reach(page, 3);
  await shoot(pages[0]!, 'three');
  const [a, b] = await Promise.all(pages.map(scoresOf));
  expect(compare(a!, b!)).toBeGreaterThan(2);
  expect(compare(a!, third.scores)).toBeGreaterThan(1);

  await pages[0]!.keyboard.press('Escape');
  await expect(pages[0]!.getByTestId('mg-result')).toContainText(
    'You left the game.',
  );
  await expect
    .poll(async () => (await matchOf(pages[1]!))?.host)
    .not.toBe(ids[0]);
  // Past the next change of players: everybody has had a turn.
  const from = (await seen(pages[1]!))!.at;
  await reach(pages[1]!, from + 4);
  expect(
    compare(await scoresOf(pages[1]!), third.scores),
  ).toBeGreaterThanOrEqual(from + 3);
  third.close();
  await friends.close();
});

test('alone against the computer: how batting and bowling look', async ({
  browser,
}) => {
  test.setTimeout(600_000);
  const friends = await openFriends(browser, 1);
  const page = friends.pages[0]!;
  await prepare(page);
  await begin([page]);
  const see = (role: string, phase: string, aiming = false) =>
    page.waitForFunction(
      ([r, p, a]) => {
        const s = window.__cricket?.();
        // The bodies have come by the second ball.
        return (
          s && s.at % 12 > 0 && s.role === r && s.phase === p && s.aiming === a
        );
      },
      [role, phase, aiming] as const,
      { timeout: 300_000 },
    );
  await see('bat', 'delivery');
  await shoot(page, 'you-bat');
  await see('bat', 'result');
  await shoot(page, 'you-bat-result');
  await see('bowl', 'runup', true);
  await shoot(page, 'you-aim');
  await see('bowl', 'delivery');
  await shoot(page, 'you-bowl');
  await see('bowl', 'result');
  await shoot(page, 'you-watch');
  await friends.close();
});

test('two friends play a whole match: the same score after every ball', async ({
  browser,
}) => {
  test.setTimeout(600_000);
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
  const bowler = pages[roles.indexOf('bowl')]!,
    batter = pages[roles.indexOf('bat')]!;
  await bowler.waitForFunction(() => window.__cricket?.()?.aiming);
  await shoot(bowler, 'bowler-aims');
  // The bodies have come by the third ball.
  await batter.waitForFunction(
    () => {
      const s = window.__cricket?.();
      return s && s.at >= 2 && s.phase === 'delivery';
    },
    undefined,
    { timeout: 90_000 },
  );
  await shoot(batter, 'batter');
  await bowler.waitForFunction(
    () => window.__cricket?.()?.phase === 'result',
    undefined,
    { timeout: 30_000 },
  );
  await shoot(bowler, 'watcher');

  const results = await Promise.all(
    pages.map(async (page, i) => {
      const card = page.getByTestId('mg-result');
      await expect(card).toBeVisible({ timeout: 420_000 });
      const text = await card.innerText();
      await shoot(page, `result-${i}`);
      return text;
    }),
  );
  expect(results[1]).toBe(results[0]);
  expect(results[0]).toMatch(/Team [AB] won by \d+ (run|wicket)s?|It is a tie/);
  const [a, b] = await Promise.all(pages.map(scoresOf));
  console.log(results[0], a);
  expect(compare(a!, b!)).toBeGreaterThan(5);
  // The host ends it for the room.
  for (const page of pages)
    await expect
      .poll(async () => (await matchOf(page)) === undefined, {
        timeout: 15_000,
      })
      .toBe(true);
  expect(errors).toEqual([]);
  await friends.close();
});
