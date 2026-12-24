import { describe, expect, test } from 'vitest';
import { battingOutcome } from '../../minigames/cricket/rules';
import { rng } from '../../systems/npc';
import type { Match, Member } from '../protocol';
import {
  GOOD,
  IDEAL,
  LENGTH,
  LINE,
  RATE,
  aim,
  bar,
  bowled,
  chanceOf,
} from './bowling';
import {
  add,
  clean,
  codeOf,
  inningsOf,
  merge,
  nextBall,
  resultOf,
  rolesOf,
  targetOf,
  until,
} from './cricket-rules';
import type { Log } from './cricket-rules';

/** As the server does it: an odd number gets one computer player. */
const teams = (friends: number): Match['teams'] => {
  const all: Member[] = Array.from({ length: friends }, (_, i) => ({
    id: `p${i + 1}`,
  }));
  if (friends % 2) all.push({ bot: 1 });
  return [all.filter((_, i) => i % 2 === 0), all.filter((_, i) => i % 2 === 1)];
};
const name = (m: Member) => ('id' in m ? m.id : `bot${m.bot}`);

describe('turns', () => {
  for (let n = 1; n <= 8; n += 1)
    test(`${n} friends: the balls are shared evenly, in order`, () => {
      const t = teams(n);
      for (const start of [0, 12]) {
        const bat: string[] = [],
          bowl: string[] = [];
        for (let k = 0; k < 12; k += 1) {
          const r = rolesOf(t, start + k);
          expect(r.side).toBe(start ? 1 : 0);
          expect(t[r.side]).toContain(r.batter);
          expect(t[r.side]).not.toContain(r.bowler);
          bat.push(name(r.batter));
          bowl.push(name(r.bowler));
        }
        const size = t[0].length;
        for (const [list, team] of [
          [bat, t[start ? 1 : 0]],
          [bowl, t[start ? 0 : 1]],
        ] as const)
          expect(list).toEqual(
            team.flatMap((m) => Array<string>(12 / size).fill(name(m))),
          );
      }
    });
});

describe('a match', () => {
  const played = (balls: string) =>
    [...balls].reduce<Log>((l, c) => add(l, c as '0'), ['', '']);

  test('twelve balls or three wickets, then the other team', () => {
    expect(nextBall(['', ''])).toBe(0);
    expect(nextBall(played('111111111111'))).toBe(12);
    expect(nextBall(played('4bcb'))).toBe(12);
    expect(targetOf(played('4bcb'))).toBe(5);
    expect(nextBall(played('4bcb1'))).toBe(13);
  });
  test('it ends when the target is passed, not when it is reached', () => {
    expect(nextBall(played('4bcb4'))).toBe(13);
    expect(nextBall(played('4bcb41'))).toBeUndefined();
    expect(add(played('4bcb41'), '6')).toEqual(['4bcb', '41']);
  });
  test('the result in words', () => {
    expect(resultOf(played('6bcb41b0b'))).toBe('Team A won by 1 run');
    expect(resultOf(played('64bbb1bcb'))).toBe('Team A won by 9 runs');
    expect(resultOf(played('4bcbb6'))).toBe('Team B won by 2 wickets');
    expect(resultOf(played('4bcbbb6'))).toBe('Team B won by 1 wicket');
    expect(resultOf(played('4bcb4bbb'))).toBe('It is a tie');
  });
  test('impossible balls fall away, and the word of the first counts', () => {
    expect(clean(['bbb46', '1'])).toEqual(['bbb', '1']);
    expect(clean(['12', '66'])).toEqual(['12', '']);
    expect(clean(['bbb', '1666'])).toEqual(['bbb', '1']);
    expect(merge(['121', ''], ['14', ''])).toEqual(['141', '']);
    expect(merge(['1', ''], ['14bbb', '2'])).toEqual(['14bbb', '2']);
    expect(until(['bbb', '0246'], 14)).toEqual(['bbb', '02']);
  });
});

describe('bowling', () => {
  test('the mark stays on the pitch', () => {
    const m = { ...GOOD };
    aim(m, 9, 9);
    expect(m).toEqual({ line: LINE.max, length: LENGTH.max });
    aim(m, -9, -9);
    expect(m).toEqual({ line: LINE.min, length: LENGTH.min });
  });
  test('letting go at the right moment makes the best ball', () => {
    expect([bar(0), bar(1), bar(2), bar(5)]).toEqual([0, 1, 0, 0]);
    expect(bowled(GOOD, 1).rate).toBeCloseTo(RATE.max);
    expect(bowled(GOOD, 0.2).rate).toBeLessThan(1);
    expect(bowled(GOOD, 1.8).rate).toBeLessThan(1);
    expect(bowled({ line: 0.5, length: 7 }, 1).rate).toBeLessThan(
      bowled(GOOD, 1).rate,
    );
  });

  /** Average runs of an innings; `rate` of every ball, real timing errors. */
  function average(spread: number, rate: (r: () => number) => number) {
    const r = rng(5);
    const bell = () => (r() + r() + r() + r() - 2) * Math.sqrt(3);
    const rounds = 6000;
    let runs = 0;
    for (let i = 0; i < rounds; i += 1) {
      let log: Log = ['', ''];
      while (nextBall(log)! < 12) {
        const speed = rate(bell);
        // One sees the speed, but only half of it reaches the finger.
        const click = IDEAL + 0.5 * (IDEAL / speed - IDEAL) + spread * bell();
        log = add(log, codeOf(battingOutcome(click * speed - IDEAL, r)));
      }
      runs += inningsOf(log[0]).runs;
    }
    return runs / rounds;
  }
  test('an innings is worth about as much as in the game for one', () => {
    const friend = (bell: () => number) =>
      bowled(
        {
          line: Math.min(0.5, Math.max(-0.6, GOOD.line + 0.2 * bell())),
          length: Math.min(7, Math.max(3.6, GOOD.length + 0.7 * bell())),
        },
        1 + 0.25 * bell(),
      ).rate;
    const table = [0.05, 0.08, 0.12].map((spread) => ({
      spread,
      alone: average(spread, () => 1),
      friend: average(spread, friend),
      best: average(spread, () => RATE.max),
      worst: average(spread, () => RATE.min),
    }));
    console.table(table);
    for (const t of table) {
      expect(Math.abs(t.friend / t.alone - 1)).toBeLessThan(0.15);
      expect(t.best).toBeGreaterThan(t.alone * 0.5);
    }
  });
  test('a computer player is neither perfect nor hopeless', () => {
    let runs = 0;
    const rounds = 1500;
    for (let i = 0; i < rounds; i += 1) {
      let log: Log = ['', ''];
      for (let b = 0; nextBall(log) === b && b < 12; b += 1) {
        const c = chanceOf(i, b);
        const error = c.swing === undefined ? undefined : c.swing - IDEAL;
        log = add(log, codeOf(battingOutcome(error, () => c.luck)));
      }
      runs += inningsOf(log[0]).runs;
    }
    console.log('computer player, runs in an innings:', runs / rounds);
    expect(runs / rounds).toBeGreaterThan(12);
    expect(runs / rounds).toBeLessThan(35);
  });
});
