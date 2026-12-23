import { describe, expect, test } from 'vitest';
import { hash, rng } from '../../systems/npc';
import {
  HOME,
  LAST_RING,
  RING_CELLS,
  SAFE,
  YARD,
  cellOf,
  chooseToken,
  homeSpot,
  isOver,
  legalMoves,
  newLudo,
  placeOf,
  playMove,
  ringOf,
  rollDie,
  takeRoll,
  yardSpot,
} from './rules';
import type { Ludo, Seat } from './rules';

const set = (g: Ludo, seat: Seat, ...tokens: number[]) =>
  (g.tokens[seat] = tokens);

describe('board', () => {
  test('the ring is one closed loop of 52 different cells', () => {
    expect(RING_CELLS).toHaveLength(52);
    expect(new Set(RING_CELLS.map(String)).size).toBe(52);
    RING_CELLS.forEach(([c, r], i) => {
      const [d, s] = RING_CELLS[(i + 1) % 52]!;
      // Neighbours touch; at the inner corners of the cross they touch diagonally.
      expect(Math.max(Math.abs(c - d), Math.abs(r - s)), `cell ${i}`).toBe(1);
    });
  });
  test('start squares, columns and home are where the printed board has them', () => {
    expect(cellOf(0, 0)).toEqual([6, 13]);
    expect(cellOf(1, 0)).toEqual([1, 6]);
    expect(cellOf(2, 0)).toEqual([8, 1]);
    expect(cellOf(3, 0)).toEqual([13, 8]);
    expect(cellOf(0, LAST_RING)).toEqual([7, 14]);
    expect(cellOf(0, 51)).toEqual([7, 13]);
    expect(cellOf(0, 55)).toEqual([7, 9]);
    expect(cellOf(2, 55)).toEqual([7, 5]);
    for (const seat of [0, 1, 2, 3] as const)
      for (let t = 0; t < 4; t += 1) {
        const [c, r] = homeSpot(seat, t);
        expect(Math.max(Math.abs(c - 7), Math.abs(r - 7))).toBeLessThan(1.5);
        const [x, y] = yardSpot(seat, t);
        expect(Math.min(Math.abs(x - 7), Math.abs(y - 7))).toBeGreaterThan(2.5);
      }
  });
  test('eight safe squares: four starts and four stars', () => {
    expect(SAFE).toHaveLength(8);
    for (const seat of [0, 1, 2, 3] as const) {
      expect(SAFE).toContain(ringOf(seat, 0));
      expect(SAFE).toContain(ringOf(seat, 8));
    }
  });
});

describe('rules', () => {
  test('only a six brings a token out, and it gives another roll', () => {
    const g = newLudo(2);
    expect(takeRoll(g, 5)).toBe('no move');
    expect(g.turn).toBe(2);
    expect(takeRoll(g, 6)).toBe('move');
    expect(legalMoves(g)).toHaveLength(4);
    expect(playMove(g, 1)).toEqual({
      again: true,
      why: 'six',
      finished: false,
    });
    expect(g.tokens[2]).toEqual([YARD, 0, YARD, YARD]);
    expect(g.turn).toBe(2);
    takeRoll(g, 3);
    expect(playMove(g, 1)).toEqual({ again: false, finished: false });
    expect(g.turn).toBe(0);
  });
  test('a third six in a row is not played', () => {
    const g = newLudo(2);
    set(g, 0, 10, YARD, YARD, YARD);
    for (let i = 0; i < 2; i += 1) {
      expect(takeRoll(g, 6)).toBe('move');
      playMove(g, 0);
    }
    expect(takeRoll(g, 6)).toBe('three sixes');
    expect(g.tokens[0]![0]).toBe(22);
    expect(g.turn).toBe(2);
    expect(g.sixes).toBe(0);
  });
  test('captures send a single token back and give another roll', () => {
    const g = newLudo(2);
    set(g, 0, 20, YARD, YARD, YARD);
    set(g, 2, 49, YARD, YARD, YARD); // ring 26 + 49 = 23
    expect(ringOf(2, 49)).toBe(23);
    takeRoll(g, 3);
    expect(legalMoves(g)[0]!.captures).toEqual({ seat: 2, token: 0 });
    expect(playMove(g, 0)).toEqual({
      again: true,
      why: 'capture',
      finished: false,
    });
    expect(g.tokens[2]).toEqual([YARD, YARD, YARD, YARD]);
  });
  test('no capture on safe squares or against a pair', () => {
    const g = newLudo(2);
    set(g, 0, 20, YARD, YARD, YARD);
    set(g, 2, 47, YARD, YARD, YARD); // ring 21, a star
    takeRoll(g, 1);
    expect(legalMoves(g)[0]!.captures).toBeUndefined();
    playMove(g, 0);
    expect(g.tokens[2]![0]).toBe(47);
    const h = newLudo(2);
    set(h, 0, 20, YARD, YARD, YARD);
    set(h, 2, 49, 49, YARD, YARD);
    takeRoll(h, 3);
    expect(playMove(h, 0).again).toBe(false);
    expect(h.tokens[2]).toEqual([49, 49, YARD, YARD]);
  });
  test('home needs the exact number', () => {
    const g = newLudo(2);
    set(g, 0, 53, HOME, HOME, HOME);
    expect(takeRoll(g, 4)).toBe('no move');
    g.turn = 0;
    expect(takeRoll(g, 3)).toBe('move');
    expect(playMove(g, 0)).toEqual({
      again: false,
      why: 'home',
      finished: true,
    });
    expect(g.finished).toEqual([0]);
    expect(isOver(g)).toBe(true);
    expect(placeOf(g, 0)).toBe(1);
    expect(placeOf(g, 2)).toBe(2);
  });
  test('a token turns into its own column and never walks the ring twice', () => {
    const g = newLudo(4);
    set(g, 0, 49, YARD, YARD, YARD);
    takeRoll(g, 4);
    playMove(g, 0);
    expect(g.tokens[0]![0]).toBe(53);
    expect(ringOf(0, 53)).toBeUndefined();
  });
  test('players who are home are skipped', () => {
    const g = newLudo(3);
    set(g, 1, HOME, HOME, HOME, HOME);
    g.finished.push(1);
    takeRoll(g, 2);
    expect(g.turn).toBe(2);
  });
});

describe('dice and computer players', () => {
  test('the die is fair and repeatable', () => {
    const count = [0, 0, 0, 0, 0, 0];
    const random = rng(hash('ludo-fair'));
    const n = 60_000;
    for (let i = 0; i < n; i += 1) count[rollDie(random) - 1]! += 1;
    // Chi-squared with 5 degrees of freedom: 20.5 is passed once in a thousand.
    const chi = count.reduce((s, c) => s + (c - n / 6) ** 2 / (n / 6), 0);
    expect(chi).toBeLessThan(20.5);
    const again = rng(hash('x')),
      same = rng(hash('x'));
    for (let i = 0; i < 20; i += 1) expect(rollDie(again)).toBe(rollDie(same));
  });
  const playOut = (
    players: number,
    seed: string,
    pick: (g: Ludo, random: () => number) => number,
  ) => {
    const random = rng(hash(seed));
    const g = newLudo(players, Math.floor(random() * players));
    while (!isOver(g) && g.rolls < 5000) {
      if (takeRoll(g, rollDie(random)) !== 'move') continue;
      playMove(g, pick(g, random));
      for (const seat of g.seats)
        for (const s of g.tokens[seat]!)
          if (s < YARD || s > HOME) throw new Error(`token at ${s}`);
    }
    return g;
  };
  test('computer games with 2, 3 and 4 players reach an end', () => {
    for (const players of [2, 3, 4])
      for (let i = 0; i < 10; i += 1) {
        const g = playOut(players, `${players}:${i}`, chooseToken);
        expect(isOver(g)).toBe(true);
        expect(new Set(g.seats.map((s) => placeOf(g, s))).size).toBe(players);
      }
  });
  test('it plays better than moving any token', () => {
    let wins = 0;
    const games = 200;
    for (let i = 0; i < games; i += 1) {
      const g = playOut(2, `skill:${i}`, (x, random) => {
        if (x.turn === 2) return chooseToken(x, random);
        const moves = legalMoves(x);
        return moves[Math.floor(random() * moves.length)]!.token;
      });
      if (g.finished[0] === 2) wins += 1;
    }
    expect(wins / games).toBeGreaterThan(0.65);
  });
  test('it prefers a capture and getting home', () => {
    const g = newLudo(2);
    set(g, 0, 20, 5, YARD, YARD);
    set(g, 2, 49, YARD, YARD, YARD);
    takeRoll(g, 3);
    expect(chooseToken(g, () => 0)).toBe(0);
    const h = newLudo(2);
    set(h, 0, 53, 30, YARD, YARD);
    takeRoll(h, 3);
    expect(chooseToken(h, () => 0)).toBe(0);
  });
});
