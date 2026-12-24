import { describe, expect, it } from 'vitest';
import { rng } from '../../systems/npc';
import { BOARD, makeDisc, resting, settle } from './physics';
import type { Disc, Hit } from './physics';
import { decide, launch, speedOf } from './player';
import {
  addPoints,
  BASE,
  baseZ,
  COINS,
  judge,
  kindOf,
  leftOf,
  newBoard,
  onBase,
  placeBack,
  QUEEN,
  setUp,
  STRIKER,
} from './rules';
import type { Board } from './rules';

const momentum = (d: Disc[]) =>
  d.reduce((s, x) => [s[0]! + x.m * x.vx, s[1]! + x.m * x.vz], [0, 0]);
const energy = (d: Disc[]) =>
  d.reduce(
    (s, x) =>
      s +
      0.5 * x.m * (x.vx ** 2 + x.vz ** 2) +
      0.25 * x.m * (x.r * x.spin) ** 2,
    0,
  );

describe('carrom physics', () => {
  it('slows down evenly and stops', () => {
    const d = makeDisc(2, 0, 0.3);
    d.vz = -1;
    settle([d]);
    // v² / 2a with a = 0.834 m/s².
    expect(0.3 - d.z).toBeCloseTo(1 / (2 * 0.834), 1);
    expect(d.x).toBe(0);
  });
  it('a full hit passes the push on, and never makes energy', () => {
    const a = makeDisc(0, 0, 0.1, true),
      b = makeDisc(2, 0.004, 0);
    a.vz = -2;
    let seen = 0;
    let before = 0;
    settle([a, b], (h: Hit) => {
      if (h.kind !== 'coin' || seen++) return;
      expect(energy([a, b])).toBeLessThan(0.5 * a.m * 4);
      before = momentum([a, b])[1]!;
      expect(b.vz).toBeLessThan(a.vz);
    });
    expect(seen).toBeGreaterThan(0);
    expect(before).toBeLessThan(0);
  });
  it('comes back from the frame slower, and a glancing bounce makes it turn', () => {
    const d = makeDisc(2, 0.2, 0);
    d.vx = 2;
    d.vz = 0.8;
    let after: [number, number, number] | undefined;
    settle([d], (h) => {
      after ??= h.kind === 'cushion' ? [d.vx, d.vz, d.spin] : undefined;
    });
    expect(after![0]).toBeLessThan(-1);
    expect(after![0]).toBeGreaterThan(-1.6);
    expect(after![1]).toBeLessThan(0.8);
    expect(Math.abs(after![2])).toBeGreaterThan(5);
  });
  it('coins fall into the corners, and nothing leaves the board', () => {
    const d = makeDisc(2, 0.2, 0.2);
    d.vx = d.vz = 1;
    const hits: Hit[] = [];
    settle([d], (h) => hits.push(h));
    expect(d.out).toBe(true);
    expect(hits.at(-1)!.kind).toBe('pocket');
    const random = rng(4);
    for (let i = 0; i < 25; i += 1) {
      const discs = setUp();
      const s = discs[STRIKER]!;
      s.out = false;
      s.x = onBase(random() - 0.5);
      [s.vx, s.vz] = launch(0, {
        x: 0,
        angle: (random() - 0.5) * 2.6,
        power: 0.4 + 0.6 * random(),
      });
      settle(discs);
      expect(resting(discs)).toBe(true);
      for (const a of discs) {
        if (a.out) continue;
        expect(Math.abs(a.x)).toBeLessThanOrEqual(BOARD.half - a.r + 1e-6);
        expect(Math.abs(a.z)).toBeLessThanOrEqual(BOARD.half - a.r + 1e-6);
        for (const b of discs)
          if (b.id > a.id && !b.out)
            expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(
              a.r + b.r - 0.0006,
            );
      }
    }
  });
  it('the hardest flick crosses the board about three times', () => {
    const v = speedOf(1);
    expect(v).toBeGreaterThan(4.5);
    expect(v).toBeLessThan(6);
  });
});

const stroke = (fell: number[], striker = false) => ({
  fell,
  striker,
  touched: true,
});
const W = [2, 3, 4, 5, 6, 7, 8, 9, 10],
  B = [11, 12, 13, 14, 15, 16, 17, 18, 19];
const running = (more: Partial<Board> = {}): Board => ({
  ...newBoard(0),
  breaking: 0,
  ...more,
});

describe('carrom rules', () => {
  it('sets up 19 coins that touch but do not overlap, white in a Y', () => {
    const d = setUp();
    expect(d).toHaveLength(20);
    expect(COINS.filter((c) => kindOf(c) === 'white')).toHaveLength(9);
    expect(COINS.filter((c) => kindOf(c) === 'black')).toHaveLength(9);
    for (const a of d.slice(1))
      for (const b of d.slice(1))
        if (a.id < b.id)
          expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(
            BOARD.coin * 2,
          );
  });
  it('the striker covers an end circle whole or not at all', () => {
    expect(onBase(0.1)).toBe(0.1);
    expect(onBase(0.5)).toBeCloseTo(BASE.circle);
    const x = onBase(0.195);
    expect(Math.abs(x - 0.1826) < 0.001 || Math.abs(x - 0.2144) < 0.001).toBe(
      true,
    );
    expect(onBase(-0.21)).toBeCloseTo(-onBase(0.21));
  });
  it('own coin: play on; other coin or nothing: the turn passes', () => {
    const b = running();
    expect(judge(b, stroke([2])).again).toBe(true);
    expect(judge(b, stroke([])).again).toBe(false);
    expect(b.turn).toBe(1);
    expect(judge(b, stroke([3])).again).toBe(false); // white fell for black's player
    expect(leftOf(b, 0)).toBe(7);
    expect(b.turn).toBe(0);
  });
  it('the striker in a pocket costs what fell and one more, or is owed', () => {
    const b = running({ down: [[2, 3], []] });
    const o = judge(b, stroke([4], true));
    expect(o).toMatchObject({ foul: 'striker', again: false });
    expect(o.back.sort()).toEqual([3, 4]);
    expect(leftOf(b, 0)).toBe(8);
    const c = running();
    expect(judge(c, stroke([], true)).back).toEqual([]);
    expect(c.due[0]).toBe(1);
    c.turn = 0;
    const paid = judge(c, stroke([2]));
    expect(paid.back).toEqual([2]);
    expect(c.due[0]).toBe(0);
  });
  it('the queen needs a coin before and a cover after', () => {
    const early = running();
    expect(judge(early, stroke([QUEEN]))).toMatchObject({
      queen: 'returned',
      back: [QUEEN],
      again: false,
    });
    const b = running({ down: [[2], []] });
    expect(judge(b, stroke([QUEEN]))).toMatchObject({
      queen: 'taken',
      again: true,
    });
    expect(judge(b, stroke([3])).queen).toBe('covered');
    expect(b.queen).toEqual({ state: 'covered', by: 0 });
    const missed = running({ down: [[2], []] });
    judge(missed, stroke([QUEEN]));
    expect(judge(missed, stroke([]))).toMatchObject({
      queen: 'returned',
      again: false,
      back: [QUEEN],
    });
    expect(judge(running(), stroke([QUEEN, 2])).queen).toBe('covered');
  });
  it('clearing the colour wins; doing it before the queen loses', () => {
    const b = running({
      down: [W.slice(0, 8), [11, 12]],
      queen: { state: 'covered', by: 0 },
    });
    judge(b, stroke([10]));
    expect(b.over).toEqual({ winner: 0, points: 10, why: 'cleared' });
    const e = running({ down: [W.slice(0, 8), B.slice(0, 4)] });
    judge(e, stroke([10]));
    expect(e.over).toEqual({ winner: 1, points: 8, why: 'early' });
    // The queen's points stop counting from 22 on.
    expect(addPoints([22, 4], b)).toEqual([25, 4]);
    expect(addPoints([10, 4], b)).toEqual([20, 4]);
  });
  it('three tries to break', () => {
    const b = newBoard(0);
    const miss = { fell: [], striker: false, touched: false };
    expect(judge(b, miss).retry).toBe(true);
    expect(judge(b, miss).retry).toBe(true);
    expect(judge(b, miss).again).toBe(false);
    expect(b.turn).toBe(1);
  });
  it('coins that come back find a free place near the middle', () => {
    const d = setUp();
    const [x, z] = placeBack(d);
    expect(Math.hypot(x, z)).toBeLessThan(0.12);
    for (const c of d.slice(1))
      expect(Math.hypot(c.x - x, c.z - z)).toBeGreaterThan(BOARD.coin * 2);
    expect(placeBack([])).toEqual([0, 0]);
  });
});

/** A whole board, computer against computer. */
function match(a: 'easy' | 'medium' | 'hard', b: typeof a, seed: number) {
  const random = rng(seed);
  const discs = setUp(),
    board = newBoard((seed % 2) as 0 | 1);
  let strokes = 0;
  for (; !board.over && strokes < 400; strokes += 1) {
    const s = decide(board, discs, board.turn === 0 ? a : b, random);
    const striker = discs[STRIKER]!;
    Object.assign(striker, {
      out: false,
      x: s.x,
      z: baseZ(board.turn),
      spin: 0,
    });
    [striker.vx, striker.vz] = launch(board.turn, s);
    const fell: number[] = [];
    let down = false,
      touched = false;
    settle(discs, (h) => {
      if (h.kind === 'coin') touched = true;
      if (h.kind === 'pocket') {
        if (h.a === STRIKER) down = true;
        else fell.push(h.a);
      }
    });
    const out = judge(board, { fell, striker: down, touched });
    striker.out = true;
    for (const id of out.back) {
      const [x, z] = placeBack(discs);
      Object.assign(
        discs.find((d) => d.id === id)!,
        { out: false, x, z },
      );
    }
    const inPlay = discs.filter((d) => !d.out).length;
    expect(inPlay).toBe(
      leftOf(board, 0) +
        leftOf(board, 1) +
        (board.queen.state === 'board' ? 1 : 0),
    );
  }
  return { board, strokes };
}

describe('the computer player', () => {
  it('finishes whole boards, and the stronger one wins more', () => {
    let hard = 0;
    const counts: number[] = [];
    for (let seed = 1; seed <= 5; seed += 1) {
      const { board, strokes } = match('hard', 'easy', seed);
      expect(board.over).toBeDefined();
      counts.push(strokes);
      if (board.over!.winner === 0) hard += 1;
    }
    // A board takes a sensible number of strokes.
    expect(Math.max(...counts)).toBeLessThan(250);
    expect(hard).toBeGreaterThanOrEqual(4);
  }, 60_000);
});
