import { describe, expect, test } from 'vitest';
import {
  count,
  ending,
  inningsOver,
  matchOver,
  newMatch,
  nextInnings,
  now,
  overs,
  thisOver,
  toGo,
  verdict,
} from './match';
import type { Match } from './match';

const names = {
  you: ['A', 'B', 'C', 'D', 'E', 'F'],
  them: ['K', 'L', 'M', 'N', 'O', 'P'],
};
const game = (o = 2, given?: number): Match =>
  newMatch({ overs: o, wickets: 3 }, 'you', names, given);

describe('cricket match rules', () => {
  test('odd runs and the end of an over change the ends', () => {
    const m = game();
    count(m, { runs: 1 });
    expect(now(m).striker).toBe(1);
    count(m, { runs: 2 });
    count(m, { runs: 4, boundary: 4 });
    count(m, { runs: 0 });
    count(m, { runs: 0 });
    expect(now(m).striker).toBe(1);
    count(m, { runs: 0 });
    expect(now(m)).toMatchObject({ striker: 0, balls: 6, runs: 7 });
    expect(overs(7)).toBe('1.1');
  });

  test('the strip says what is needed, and nothing more once it is over', () => {
    const m = game(1);
    expect(toGo(m)).toEqual(['6', 'balls left']);
    for (let i = 0; i < 5; i += 1) count(m, { runs: 1 });
    expect(toGo(m)).toEqual(['1', 'ball left']);
    count(m, { runs: 1 });
    expect(toGo(m)).toEqual(['Break', 'innings over']);
    nextInnings(m);
    expect(toGo(m)).toEqual(['Need 7', 'from 6 balls']);
    for (let i = 0; i < 6; i += 1) count(m, { runs: 0 });
    expect(toGo(m)).toEqual(['Result', 'match over']);
  });

  test('wide and no-ball: a run, no ball, and a free hit', () => {
    const m = game();
    count(m, { runs: 0, extra: 'wide' });
    count(m, { runs: 0, extra: 'noball' });
    expect(now(m)).toMatchObject({ runs: 2, balls: 0, freeHit: true });
    count(m, { runs: 0, out: 'bowled' });
    expect(now(m)).toMatchObject({ wickets: 0, freeHit: false, balls: 1 });
    count(m, { runs: 0, extra: 'noball', out: 'runout' });
    expect(now(m).wickets).toBe(1);
    expect(thisOver(now(m))).toEqual(['wd', 'nb', '•', 'nbW']);
  });

  test('run out: the right one of the two goes', () => {
    // The partner, on the first run: the names have not changed ends yet.
    const m = game();
    count(m, { runs: 0, out: 'runout', partner: true });
    expect(now(m).batters[1]!.out).toBe('runout');
    expect(now(m)).toMatchObject({ striker: 0, other: 2 });
    // The striker, on the second run: he had gone to the other end.
    const n = game();
    count(n, { runs: 1, out: 'runout', partner: false });
    expect(now(n).batters[0]!.out).toBe('runout');
  });

  test('two innings, a target and every ending', () => {
    const play = (mine: number, theirs: number) => {
      const m = game(1);
      for (let i = 0; i < 6; i += 1) count(m, { runs: i ? 0 : mine });
      expect(inningsOver(m)).toBe(true);
      expect(matchOver(m)).toBe(false);
      nextInnings(m);
      for (let i = 0; i < 6 && !matchOver(m); i += 1)
        count(m, { runs: i === 5 ? theirs : 0 });
      expect(matchOver(m)).toBe(true);
      return m;
    };
    expect(ending(play(4, 2))).toEqual({
      winner: 'you',
      by: 'runs',
      margin: 2,
    });
    expect(ending(play(3, 4))).toMatchObject({ winner: 'them', by: 'wickets' });
    expect(ending(play(3, 3))).toEqual({ by: 'tie', margin: 0 });
    expect(verdict(play(4, 3))).toBe('You win by 1 run');
  });

  test('a given target: one innings decides', () => {
    const m = game(2, 5);
    count(m, { runs: 4, boundary: 4 });
    expect(matchOver(m)).toBe(false);
    count(m, { runs: 1 });
    expect(ending(m)?.winner).toBe('you');
    const n = game(2, 5);
    for (let i = 0; i < 3; i += 1) count(n, { runs: 0, out: 'bowled' });
    expect(ending(n)).toMatchObject({ winner: 'them', margin: 4 });
  });
});
