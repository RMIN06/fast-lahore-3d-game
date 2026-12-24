import { loadedCampus } from '../world/campus';
import { placeName } from '../world/places';
import { signLetter } from '../world/signs';
import { BOXES, CLUES } from './data';
import { detail, resolveAt } from './places';
import type { Spot } from './places';
import type { At, Clue } from './schema';

// Places of clues and boxes on this campus, worked out once when asked for.

const known = new Map<At, Spot>();
export function spotAt(at: At): Spot {
  let spot = known.get(at);
  if (!spot) known.set(at, (spot = resolveAt(loadedCampus.campus, at)));
  return spot;
}

const at = new Map<string, At>(
  [...CLUES, ...BOXES].map((p) => [p.id, p.at] as const),
);
/** Clue or box by id. */
export function spotOf(id: string): Spot {
  const found = at.get(id);
  if (!found) throw new Error(`No mystery place "${id}"`);
  return spotAt(found);
}
export const positionOf = (id: string) => spotOf(id).position;

/** The number a counting clue asks for, read from the world's own data. */
export function countOf(clue: Clue): number | undefined {
  if (!clue.count) return undefined;
  const value = detail(clue.count.plan, clue.count.path);
  return Array.isArray(value) ? value.length : Number(value);
}

const FLOOR_WORDS: Record<string, string> = {
  B: 'basement',
  G: 'ground floor',
  '1': 'first floor',
  '2': 'second floor',
  '3': 'third floor',
};
/** "Love Garden" or "Block D, first floor": where to go, in a few words. */
export function whereIsAt(at: At): string {
  const { position, buildingId, floorId } = spotAt(at);
  if (!buildingId) return placeName(position[0], position[2]);
  const floor = FLOOR_WORDS[floorId ?? 'G'] ?? 'upstairs';
  return `Block ${signLetter(buildingId)}, ${floor}`;
}

/**
 * Height above the floor at which one looks at a thing to use it. A bench is one
 * solid block up to its backrest, so what lies on it is looked at from above.
 */
export const lookHeight = (spot: Spot): number => {
  const up = spot.position[1] - spot.floor;
  return up > 0.3 ? up + 0.4 : Math.max(0.15, up + 0.12);
};
