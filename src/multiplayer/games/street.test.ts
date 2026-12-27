import { afterEach, describe, expect, test } from 'vitest';
import { placeOf } from '../../minigames/places';
import { rng } from '../../systems/npc';
import { hiddenFriends } from '../scene/hidden';
import { friendsRoom } from './friends-room';
import type { Friend } from './friends-room';
import {
  SharedStreet,
  callOf,
  letterOf,
  standing,
  startStreet,
} from './street';

const venue = placeOf('lane');

describe('the count', () => {
  test('every call has a letter and comes back with its words', () => {
    for (const c of '01234bwoch') expect(letterOf(callOf(c))).toBe(c);
    expect(callOf('4').label).toMatch(/4/);
  });
  test('innings end by balls, chances or the target', () => {
    expect(standing('44444444', 2).now).toBe(1);
    expect(standing('4bwc', 2)).toMatchObject({
      now: 1,
      innings: [
        { runs: 4, balls: 4, outs: 3 },
        { runs: 0, balls: 0, outs: 0 },
      ],
    });
    expect(standing('4bwc4', 2).now).toBe(1);
    expect(standing('4bwc41', 2).now).toBe(2);
    // Four players: four chances, so that everybody bats.
    expect(standing('bbb', 4).now).toBe(0);
    expect(standing('bbbb', 4).now).toBe(1);
  });
});

function lane(n: number, line: { lag?: number; loss?: number } = {}) {
  const r = friendsRoom<SharedStreet>(
    n,
    { id: 'streetcricket', mode: 'three' },
    (ctx) => {
      Object.assign(ctx, { venue });
      return startStreet(ctx) as SharedStreet;
    },
    line,
  );
  const random = rng(n * 3);
  const idle = new Set<string>();
  const last = new Map<string, number>();
  const bowled = new Set<string>(),
    batted = new Set<string>();
  const play = (f: Friend<SharedStreet>) => {
    const { input } = f.ctx;
    const { game } = f;
    const now = r.now();
    input.up('Mouse0', now * 1000);
    input.up('Digit2', now * 1000);
    if (!idle.has(f.id)) {
      if (game['choosing'] && random() < 0.05) {
        input.down('Digit2', now * 1000);
        bowled.add(f.id);
      }
      const { batter } = game['roles'](game.turn);
      const { contact, t, swing, error } = game.state;
      if (
        game.turns.isYou(batter) &&
        game.phase === 'flight' &&
        error === undefined &&
        t > contact - swing - 0.09 + random() * 0.05
      ) {
        game.aim = (random() - 0.5) * 1.1;
        input.down('Mouse0', now * 1000);
        batted.add(f.id);
      }
    }
    input.frame(now * 1000, now - (last.get(f.id) ?? 0), { yaw: 0, pitch: 0 });
    last.set(f.id, now);
  };
  return { ...r, play, idle, bowled, batted };
}

let last: ReturnType<typeof lane> | undefined;
const open = (...a: Parameters<typeof lane>) => (last = lane(...a));
afterEach(() => {
  last?.list.forEach((f) => f.game.dispose());
  last = undefined;
  expect(hiddenFriends.size).toBe(0);
});

function same(r: ReturnType<typeof lane>) {
  const here = r.here();
  const { log } = here[0]!.game.turns;
  const end = here[0]!.game.result()!;
  for (const { game } of here) {
    expect(game.turns.log).toBe(log);
    expect(game.result()?.score).toEqual(end.score);
  }
  expect(standing(log, here[0]!.game.size).now).toBe(2);
  return { log, ...end };
}

describe('a match together', () => {
  for (const n of [2, 3, 4])
    test(`${n} friends: the same calls and the same end`, () => {
      const r = open(n, { loss: n === 3 ? 0.1 : 0 });
      /** Calls on the screens, ball by ball. */
      const calls = new Map<number, Set<string>>();
      let hits = 0,
        stood = 0;
      /** The time of the ball, and since when it has not moved. */
      const was = new Map<string, [t: number, since: number]>();
      r.run(900, r.play, () => {
        for (const { id, game } of r.list) {
          if (game.phase === 'hit') hits += 1;
          if (game.phase === 'flight') {
            const before = was.get(id);
            if (before?.[0] === game.state.t)
              stood = Math.max(stood, r.now() - before[1]);
            else was.set(id, [game.state.t, r.now()]);
          }
          if (game.phase !== 'called') continue;
          const seen = calls.get(game.turn) ?? new Set();
          calls.set(game.turn, seen.add(game.state.call!.label));
        }
        return false;
      });
      const { log, score } = same(r);
      expect(hits).toBeGreaterThan(100);
      expect(score.a! + score.b!).toBeGreaterThan(3);
      for (const [p, seen] of calls)
        expect([...seen]).toEqual([callOf(log[p]!).label]);
      expect(calls.size).toBe(log.length);
      expect(r.batted.size).toBe(n);
      expect(r.bowled.size).toBe(n);
      // Without loss his word is there before the ball.
      if (n !== 3) expect(stood).toBeLessThan(0.25);
    }, 120_000);

  test('a slow line: the ball waits at the bat for the word', () => {
    const r = open(2, { lag: 0.6 });
    r.run(900, r.play);
    same(r);
  }, 120_000);
});

describe('nobody waits for ever', () => {
  test('a friend who does nothing', () => {
    const r = open(2);
    r.idle.add('p2');
    r.run(900, r.play);
    same(r);
  }, 120_000);

  test('the host leaves, the ball in the air', () => {
    for (const n of [2, 4]) {
      const r = open(n);
      r.run(200, r.play, () => {
        const { game } = r.list[0]!;
        return game.turn === 2 && game.phase === 'flight';
      });
      r.leave('p1');
      r.run(900, r.play);
      same(r);
      r.list.forEach((f) => f.game.dispose());
    }
  }, 120_000);

  test('a page that sleeps, and a line that is cut', () => {
    const r = open(4);
    r.run(200, r.play, () => r.list[0]!.game.turn === 2);
    r.list[0]!.asleep = true;
    r.run(40, r.play);
    r.list[0]!.asleep = false;
    r.run(5, r.play);
    r.list[1]!.cut = true;
    r.run(20, r.play);
    r.list[1]!.cut = false;
    r.run(900, r.play);
    same(r);
  }, 120_000);
});
