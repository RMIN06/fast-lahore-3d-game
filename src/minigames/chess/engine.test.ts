import { describe, expect, test } from 'vitest';
import {
  INLINE_MS,
  MATE,
  Searcher,
  acceptsDraw,
  chooseMove,
  evaluate,
} from './engine';
import { ChessGame, Position, START, WHITE, coordinates } from './rules';

describe('computer player', () => {
  const think = (fen: string, depth: number) =>
    new Searcher().think(new Position(fen), { depth, nodes: 1e6, ms: 5000 })!;
  test('the evaluation is the same for both sides', () => {
    expect(
      evaluate(new Position('4k3/pp3ppp/2n5/8/8/5B2/PPP2PP1/2R1K3 w - - 0 1')),
    ).toBe(
      evaluate(new Position('2r1k3/ppp2pp1/5b2/8/8/2N5/PP3PPP/4K3 b - - 0 1')),
    );
  });
  test('finds mates and wins material', () => {
    const one = think('6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', 3);
    expect(coordinates(one.move)).toBe('a1a8');
    expect(one.score).toBe(MATE - 1);
    // Mate in two: rook lift behind a boxed-in king.
    expect(think('kbK5/pp6/1P6/8/8/8/8/R7 w - - 0 1', 6).score).toBe(MATE - 3);
    expect(
      coordinates(think('4k3/8/8/3q4/8/2N5/8/4K3 w - - 0 1', 3).move),
    ).toBe('c3d5');
  });
  test('mates a bare king with a rook', () => {
    const g = new ChessGame('8/8/8/4k3/8/8/8/R3K3 w - - 0 1');
    const engine = new Searcher();
    while (!g.end)
      g.play(
        engine.think(g.position, { depth: 8, nodes: 60_000, ms: 2000 })!.move,
      );
    expect(g.end).toEqual({ winner: WHITE, reason: 'checkmate' });
  }, 60_000);
  test('leaves the position untouched when time runs out', () => {
    const p = new Position(
      'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
    );
    const before = p.fen();
    for (const nodes of [1, 50, 777, 5000]) {
      new Searcher().think(p, { depth: 20, nodes, ms: 1e6 });
      new Searcher().rank(p, { depth: 5, nodes, ms: 1e6 });
      expect(p.fen()).toBe(before);
    }
  });
  test('every level answers with a legal move, also with the short limit used without a worker', () => {
    for (const level of ['easy', 'medium', 'hard'] as const)
      for (const moves of [[], ['e2e4'], ['e2e4', 'e7e5', 'a2a3']]) {
        const q = { fen: START, moves, level, seed: 42 };
        const g = new ChessGame();
        for (const m of moves) g.playNamed(m);
        for (const cap of [{ nodes: 2000 }, { ms: INLINE_MS }])
          expect(g.legal.map(coordinates)).toContain(chooseMove(q, cap)!.move);
      }
  });
  test('easy overlooks what can be taken back, medium and hard do not', () => {
    // The queen can take a pawn that another pawn guards.
    const fen = '4k3/8/2p5/3p4/8/8/8/3QK3 w - - 0 1';
    const baited = (level: 'easy' | 'medium' | 'hard') => {
      let n = 0;
      for (let seed = 1; seed <= 60; seed += 1)
        if (
          chooseMove({ fen, moves: [], level, seed }, { nodes: 4000 })!.move ===
          'd1d5'
        )
          n += 1;
      return n;
    };
    expect(baited('easy')).toBeGreaterThan(5);
    expect(baited('easy')).toBeLessThan(30);
    expect(baited('medium')).toBe(0);
    expect(baited('hard')).toBe(0);
  }, 60_000);
  test('refuses a draw early on', () => {
    expect(
      acceptsDraw({ fen: START, moves: ['e2e4'], level: 'hard', seed: 1 }),
    ).toBe(false);
  });
});
