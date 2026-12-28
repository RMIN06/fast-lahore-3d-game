import { describe, expect, test } from 'vitest';
import { now, verdict } from '../../minigames/cricket/match';
import type { BallResult } from '../../minigames/cricket/match';
import { rng } from '../../systems/npc';
import type { Match, Member } from '../protocol';
import {
  LOG,
  LONGEST,
  RULES,
  clean,
  codeOf,
  isOver,
  keeperOf,
  merge,
  partsOf,
  resultOf,
  rolesOf,
  rulesFor,
  runnerOf,
  scoreAfter,
  scoreBefore,
  viewOf,
  wished,
} from './cricket-rules';
import type { Rules } from './cricket-rules';

const team = (n: number, from: number): Member[] =>
  Array.from({ length: n }, (_, i) => ({ id: `p${from + i}` }));
const matchOf = (n: number, seed = 0): Pick<Match, 'teams' | 'seed'> => ({
  teams: [team(n, 1), team(n, 11)],
  seed,
});
const name = (m: Member) => ('id' in m ? m.id : 'Computer player');
const c = (runs: number, more: Partial<BallResult> = {}) =>
  codeOf({ runs, ...more });
const OUT = c(0, { out: 'bowled' });
const WIDE = c(0, { extra: 'wide' });

describe('cricket of two teams', () => {
  test('every ball has one letter, and the letter says the same ball', () => {
    const letters = '0123456789abcdefghijklmnopqrstuvwxy';
    for (const x of letters) {
      expect(LOG.test(x)).toBe(true);
      expect(codeOf(resultOf(x))).toBe(x);
    }
    expect(LOG.test('z')).toBe(false);
    expect(codeOf({ runs: 1, out: 'runout', partner: undefined })).toBe(
      codeOf({ runs: 1, out: 'runout', partner: false }),
    );
  });

  test('who runs and who keeps wicket: a friend who asks, else the next one', () => {
    const four = team(4, 1);
    const mixed: Member[] = [{ id: 'a' }, { bot: 1 }, { id: 'b' }];
    expect([0, 1, 2, 3].map((b) => runnerOf(four, b))).toEqual([1, 2, 3, 0]);
    expect(runnerOf(four, 0, [null, null, null, 'run'])).toBe(3);
    // He bats himself: the next one runs.
    expect(runnerOf(four, 3, [null, null, null, 'run'])).toBe(0);
    expect(runnerOf(mixed, 0)).toBe(2);
    expect(runnerOf([{ id: 'a' }], 0)).toBeUndefined();
    expect(runnerOf([{ id: 'a' }, { bot: 1 }], 0)).toBeUndefined();
    expect(keeperOf(four, 0)).toBeUndefined();
    expect(keeperOf(four, 0, [null, null, 'keep'])).toBe(2);
    expect(keeperOf(four, 2, [null, null, 'keep'])).toBeUndefined();
    // One pair of gloves: the last one who asks has them.
    expect(wished(wished([], 2, 'keep'), 0, 'keep')).toEqual([
      'keep',
      null,
      null,
    ]);
    expect(partsOf(four, 1, 2, true)).toEqual(['wait', 'bat', 'run', 'wait']);
    expect(partsOf(four, 1, undefined, false)).toEqual([
      'field',
      'bowl',
      'field',
      'field',
    ]);
  });

  test('five or ten overs: the order goes round with every over', () => {
    const five = rulesFor(1, 1),
      ten = rulesFor(2, 0);
    expect([five, ten, rulesFor()]).toEqual([
      { overs: 5, wickets: 5 },
      { overs: 10, wickets: 3 },
      RULES,
    ]);
    const m = matchOf(3);
    const names = (rules: Rules, role: 'batter' | 'bowler') =>
      Array.from({ length: rules.overs * 6 }, (_, k) =>
        name(rolesOf(m, c(1).repeat(k), rules)[role]),
      );
    const bats = names(five, 'batter');
    expect(bats.filter((_, k) => k % 6 === 0)).toEqual([
      'p1',
      'p2',
      'p3',
      'p1',
      'p2',
    ]);
    expect(new Set(bats.slice(0, 6)).size).toBe(1);
    expect(new Set(names(ten, 'bowler')).size).toBe(3);
    const full = c(1).repeat(30);
    expect(rolesOf(m, full, five).side).toBe(1);
    expect(isOver(full + OUT.repeat(4), five)).toBe(false);
    expect(isOver(full + OUT.repeat(5), five)).toBe(true);
    // The score puts the same batter at the bat as the turns.
    const view = viewOf(m, 0, name, () => undefined, five);
    expect(now(scoreBefore(full, view)).batters).toHaveLength(6);
    expect(now(scoreAfter(c(1).repeat(19), view)).striker).toBe(0);
    // The longest match fits on the line.
    let log = '';
    while (!isOver(log, ten)) log += rolesOf(m, log, ten).helped ? c(0) : WIDE;
    expect(LOG.test(log)).toBe(true);
  });

  test('two overs and three wickets, then the others with a target', () => {
    const m = matchOf(1);
    const view = viewOf(m, 0, name);
    const first = c(1).repeat(12);
    expect(rolesOf(m, first.slice(1)).side).toBe(0);
    expect(rolesOf(m, first).side).toBe(1);
    expect(now(scoreAfter(first, view)).side).toBe('you');
    expect(now(scoreBefore(first, view)).side).toBe('them');
    expect(rolesOf(m, OUT.repeat(3)).side).toBe(1);
    const six = c(6, { boundary: 6 });
    const all = first + six.repeat(3);
    expect(isOver(all)).toBe(true);
    expect(clean(all + six)).toBe(all);
    expect(verdict(scoreAfter(all, view))).toMatch(/^They win with 3 wickets/);
    // The same match for the other team.
    expect(verdict(scoreAfter(all, viewOf(m, 1, name)))).toMatch(/^You win/);
    expect(isOver(first + OUT.repeat(3))).toBe(true);
    expect(isOver(first + c(1).repeat(11))).toBe(false);
  });

  test('the captain puts in a bowler and a batter for this very ball', () => {
    const m = matchOf(3, 0);
    const log = c(1) + c(1);
    const picks = [
      { team: 1, role: 'bowl', from: 2, n: 0, who: 2 },
      { team: 0, role: 'bat', from: 2, n: 0, who: 1 },
    ] as const;
    const r = rolesOf({ ...m, picks: [...picks] }, log);
    expect([r.bat, r.bowl]).toEqual([1, 2]);
    const view = viewOf(m, 0, name, () => [...picks]);
    const i = now(scoreAfter(log + c(3), view));
    expect(i.batters.map((b) => b.runs)).toEqual([2, 3, 0, 0]);
  });

  test('everybody bats and bowls the same number of balls, in order', () => {
    for (const size of [1, 2, 3, 4])
      for (const seed of [0, 1]) {
        const m = matchOf(size, seed);
        const bats = new Map<string, number>(),
          bowls = new Map<string, number>();
        let log = '';
        while (!isOver(log)) {
          const r = rolesOf(m, log);
          expect(r.side).toBe(log.length < 12 ? seed : 1 - seed);
          bats.set(name(r.batter), (bats.get(name(r.batter)) ?? 0) + 1);
          bowls.set(name(r.bowler), (bowls.get(name(r.bowler)) ?? 0) + 1);
          log += c(log.length < 12 ? 1 : 0);
        }
        expect([...bats.values()]).toEqual(Array(2 * size).fill(12 / size));
        expect([...bowls.values()]).toEqual(Array(2 * size).fill(12 / size));
      }
  });

  test('runs belong to him who hit them; extras do not end a turn', () => {
    const m = matchOf(2);
    const view = viewOf(m, 0, name);
    const log = c(1) + c(2) + WIDE + c(3) + c(0) + c(0) + c(1);
    expect(rolesOf(m, log.slice(0, -1)).bat).toBe(0);
    expect(rolesOf(m, log).bat).toBe(1);
    const i = now(scoreAfter(log + c(2), view));
    expect(i.batters.map((b) => b.runs)).toEqual([7, 2, 0, 0]);
    expect(i.runs).toBe(10);
  });

  test('two extras in a row: the computer bowls, so a match has an end', () => {
    const m = matchOf(1);
    expect(rolesOf(m, WIDE).helped).toBe(false);
    expect(rolesOf(m, WIDE + WIDE).helped).toBe(true);
    expect(rolesOf(m, WIDE + WIDE + c(0)).helped).toBe(false);
    let log = '';
    while (!isOver(log)) log += rolesOf(m, log).helped ? c(0) : WIDE;
    expect(log.length).toBeLessThanOrEqual(LONGEST);
  });

  test('two that know different things agree when they have told each other', () => {
    const random = rng(5);
    for (let k = 0; k < 200; k += 1) {
      const some = () =>
        clean(
          Array.from({ length: Math.floor(random() * 30) }, () =>
            Math.floor(random() * 35).toString(36),
          ).join(''),
        );
      const his = some(),
        mine = some();
      const mineNow = merge(mine, his);
      expect(mineNow.startsWith(clean(his))).toBe(true);
      expect(merge(his, mineNow)).toBe(mineNow);
    }
  });
});
