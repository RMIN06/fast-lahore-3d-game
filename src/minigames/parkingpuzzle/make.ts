import { rng } from '../../systems/npc';
import { makeLevel, readPuzzle, solve } from './rules';

// How the yards of data/details/parking-levels.json were made. Run
// MAKE_YARDS=1 npx vitest run src/minigames/parkingpuzzle to write them again.

/** Moves wanted, other bikes, carts. */
const WANTED: readonly (readonly [number, number, number])[] = [
  [3, 4, 1],
  [4, 5, 1],
  [5, 5, 1],
  [6, 6, 1],
  [7, 6, 1],
  [8, 6, 2],
  [9, 7, 1],
  [10, 7, 2],
  [11, 7, 2],
  [12, 7, 2],
  [13, 7, 3],
  [14, 8, 2],
  [15, 8, 2],
  [16, 8, 2],
  [17, 7, 3],
  [18, 8, 3],
  [19, 8, 3],
  [20, 8, 3],
  [21, 8, 3],
  [22, 8, 3],
  [23, 9, 2],
  [24, 8, 3],
  [25, 9, 2],
  [26, 9, 3],
  [27, 9, 3],
  [28, 9, 3],
  [29, 9, 3],
  [30, 9, 3],
  [32, 9, 3],
  [34, 9, 3],
];

export function makeYards(seed = 1963) {
  const random = rng(seed);
  const levels = WANTED.map(([moves, bikes, carts]) => {
    const made = makeLevel(random, moves, bikes, carts, 900);
    if (!made) throw new Error(`No yard for ${moves} moves`);
    return { yard: made.yard, moves: solve(readPuzzle(made.yard))!.length };
  });
  return levels.sort((a, b) => a.moves - b.moves);
}
