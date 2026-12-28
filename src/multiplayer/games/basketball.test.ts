import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { campus, layouts } from '../../minigames/classroom/testing';
import { venueOf } from '../../minigames/venue';
import { rng } from '../../systems/npc';
import { hiddenFriends } from '../scene/hidden';
import { SharedShooting, startBasketball } from './basketball';
import { friendsRoom } from './friends-room';
import type { Friend } from './friends-room';
import { fair, named } from './turns';

// Whole matches between computers that are only simulated.

const venue = venueOf(campus, layouts, { area: 'area:basketball' })!;
type Mode = 'freethrows' | 'shootout';

function court(
  n: number,
  mode: Mode,
  line: { lag?: number; loss?: number } = {},
) {
  const looks = new Map<string, number>();
  const r = friendsRoom<SharedShooting>(
    n,
    { id: 'basketball', mode },
    (ctx) => {
      const { you } = ctx;
      Object.assign(ctx, {
        venue,
        player: {
          ...ctx.player,
          yaw: () => looks.get(you) ?? 0,
          setYaw: (yaw: number) => looks.set(you, yaw),
        },
      });
      return startBasketball(ctx) as SharedShooting;
    },
    line,
  );
  const random = rng(n * 7);
  const hands = new Map<string, { last: number; from: number; hold: number }>();
  const idle = new Set<string>();
  /** Holds the button about long enough when the ball is there. */
  const play = (f: Friend<SharedShooting>) => {
    const { input } = f.ctx;
    const now = r.now();
    let hand = hands.get(f.id);
    if (!hand) hands.set(f.id, (hand = { last: 0, from: -1, hold: 0 }));
    const yours = f.game.hud().status.startsWith('Your turn');
    if (hand.from < 0 && yours && f.game['ball']('you') && !idle.has(f.id)) {
      hand.from = now;
      // Near the green, a little beside it now and then.
      const [low, high] = f.game['zone'].green;
      hand.hold = ((low + high) / 2 + (random() - 0.5) * 0.5) * 1.1;
      input.down('Mouse0', now * 1000);
    } else if (hand.from >= 0 && now - hand.from > hand.hold) {
      input.up('Mouse0', now * 1000);
      hand.from = -1;
    }
    input.frame(now * 1000, now - hand.last, {
      yaw: looks.get(f.id) ?? 0,
      pitch: 0,
    });
    hand.last = now;
  };
  return { ...r, play, idle };
}

/** The same end on every screen that is still there. */
function same(r: ReturnType<typeof court>) {
  const here = r.here();
  const { log } = here[0]!.game.turns;
  const { score } = here[0]!.game.result()!;
  for (const f of here) {
    expect(f.game.turns.log).toBe(log);
    expect(log).toHaveLength(f.game.total);
    const end = f.game.result()!;
    expect(end.score).toEqual(score);
    const [us, them] = f.game.turns.team
      ? [score.b!, score.a!]
      : [score.a!, score.b!];
    expect(end.summary).toContain(
      us > them ? ' won ' : us < them ? ' lost ' : 'a draw',
    );
    expect(end.summary).toContain(`${us}–${them}`);
  }
  return { log, score };
}

let last: ReturnType<typeof court> | undefined;
const open = (...a: Parameters<typeof court>) => (last = court(...a));

beforeAll(() => {
  vi.stubGlobal('window', {});
});
afterEach(() => {
  last?.list.forEach((f) => f.game.dispose());
  last = undefined;
  expect(hiddenFriends.size).toBe(0);
});

test('everybody throws equally often', () => {
  expect([1, 2, 3, 4].map((n) => fair(n, 10))).toEqual([10, 10, 9, 12]);
  expect(named(['You', 'Sara', 'Ali'])).toBe('You, Sara and Ali');
});

describe('free throws', () => {
  for (const n of [2, 3, 4])
    test(`${n} friends: the same shots and the same end`, () => {
      const r = open(n, 'freethrows', { loss: 0.1 });
      /** Shots that all others have seen fly. */
      const flown = new Map<string, Set<number>>();
      let wrong = 0,
        checked = 0;
      r.run(900, r.play, () => {
        for (const f of r.list) {
          const { game } = f;
          if (!game['ball']('shot')) continue;
          const seen = flown.get(f.id) ?? new Set();
          flown.set(f.id, seen.add(game.turn));
          if (game['decided'] && game.turns.log[game.turn]) {
            checked += 1;
            wrong += Number(
              game['state'].points !==
                game.turns.log.charCodeAt(game.turn) - 48,
            );
          }
        }
        return false;
      });
      const { log, score } = same(r);
      expect(score.a! + score.b!).toBeGreaterThan(2);
      expect(log).toContain('0');
      expect(checked).toBeGreaterThan(5);
      expect(wrong).toBe(0);
      for (const seen of flown.values())
        expect(seen.size).toBeGreaterThan(log.length * 0.75);
    }, 120_000);

  test('nobody waits for a friend who does nothing', () => {
    const r = open(2, 'freethrows');
    r.idle.add('p2');
    r.run(900, r.play);
    same(r);
  }, 120_000);

  test('the host leaves, and then another one', () => {
    const r = open(4, 'freethrows');
    r.run(200, r.play, () => r.list[1]!.game.turn === 3);
    r.leave('p1');
    r.run(200, r.play, () => r.list[1]!.game.turn === 8);
    r.leave('p3');
    r.run(900, r.play);
    same(r);
  }, 120_000);

  test('a page that sleeps and a line that is cut', () => {
    const r = open(3, 'freethrows');
    r.run(200, r.play, () => r.list[0]!.game.turn === 2);
    r.list[0]!.asleep = true;
    r.run(40, r.play);
    expect(r.list[1]!.game.turn).toBeGreaterThan(3);
    r.list[0]!.asleep = false;
    r.run(5, r.play);
    r.list[1]!.cut = true;
    // Back before the end: after it the room has closed the match for all.
    r.run(12, r.play);
    r.list[1]!.cut = false;
    r.run(900, r.play);
    same(r);
  }, 120_000);
});

describe('shootout', () => {
  for (const n of [2, 4])
    test(`${n} friends: points of every turn are the same`, () => {
      const r = open(n, 'shootout', { loss: 0.05 });
      r.run(900, r.play);
      const { score } = same(r);
      expect(score.a! + score.b!).toBeGreaterThan(5);
    }, 120_000);
});

test('words out of turn or without sense change nothing', () => {
  const r = open(4, 'freethrows');
  r.run(3, () => {});
  const f = r.list[1]!;
  const owner = r.match().teams[0][0]!;
  const foreign = r.list.find(
    (o) => o.id !== 'p1' && o !== f && !('id' in owner && owner.id === o.id),
  )!.id;
  const w = { n: 0, power: 0.6, yaw: 0, up: 0.3, points: 0 };
  const shots = f.game['shots'];
  r.tell(foreign, 'p2', { k: 'do', p: 0, w });
  r.tell('p1', 'p2', { k: 'do', p: 0, w: { ...w, power: 7 } });
  r.tell('p9', 'p2', { k: 'do', p: 0, w });
  r.tell(foreign, 'p2', { k: 'here', log: '~~' });
  r.tell('p1', 'p2', 'hello');
  expect(shots.size).toBe(0);
  expect(f.game.turns.log).toBe('');
  r.tell('p1', 'p2', { k: 'do', p: 0, w });
  expect(shots.size).toBe(1);
});
