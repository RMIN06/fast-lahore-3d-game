import { expect, test } from 'vitest';
import { LEVELS, chooseMove, evaluate } from './engine';
import type { Level } from './engine';
import { ChessGame, START, WHITE, coordinates } from './rules';

// Real games between the levels, with small node limits so they stay quick.

/** 1 if White wins (or is clearly ahead when the game is cut short), -1 if Black does. */
function match(white: Level, black: Level, seed: number): number {
  const g = new ChessGame();
  while (!g.end && g.moves.length < 110) {
    const reply = chooseMove(
      {
        fen: START,
        moves: g.moves.map((m) => coordinates(m.move)),
        level: g.turn === WHITE ? white : black,
        seed: seed + g.moves.length,
      },
      { nodes: 4000 },
    )!;
    g.playNamed(reply.move);
  }
  if (g.end)
    return g.end.winner === undefined ? 0 : g.end.winner === WHITE ? 1 : -1;
  const lead = evaluate(g.position) * (g.turn === WHITE ? 1 : -1);
  return Math.abs(lead) > 300 ? Math.sign(lead) : 0;
}

test('there are three levels and stronger ones beat weaker ones', () => {
  expect(Object.keys(LEVELS)).toEqual(['easy', 'medium', 'hard']);
  expect(match('hard', 'easy', 1000) - match('easy', 'medium', 777)).toBe(2);
}, 120_000);
test('the strongest level also wins as Black', () => {
  expect(match('easy', 'hard', 2000)).toBe(-1);
}, 120_000);
