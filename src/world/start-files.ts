import { PARTS } from '../realism/parts';

// In which order the campus arrives, and what the first look around needs. On a slow
// line (4 to 5 Mbit/s) this decides how long a player waits.

/** Where play may begin (m). */
export interface StartPlace {
  x: number;
  z: number;
}

/**
 * Ground rectangle of the blocks that have a light model for far away (m: x and z from,
 * x and z to), measured from their files; start-files.test.ts compares them.
 */
export const BLOCK_BOX: Readonly<
  Record<string, readonly [number, number, number, number]>
> = {
  'block-A': [-20, 49, 65, 100],
  'block-B': [49, -34, 95, 50],
  'block-C': [-28, 96, 14, 157],
  'block-D': [6, 100, 77, 147],
  'block-E': [75, 44, 111, 95],
  'block-F': [91, 144, 155, 229],
};

/** Closer than this a block must stand in full before play; farther ones may follow. */
const CLOSE = 50;

/** Metres from a place on the ground to the nearest wall of a block. */
const away = (part: string, { x, z }: StartPlace): number => {
  const [x0, z0, x1, z1] = BLOCK_BOX[part]!;
  return Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
};

/** Parts that must be there in full before play begins at one of these places. */
export const partsAtStart = (places: readonly StartPlace[]): Set<string> =>
  new Set(
    PARTS.filter(
      (part) => !BLOCK_BOX[part] || places.some((p) => away(part, p) < CLOSE),
    ),
  );

/** The first turn that play does not wait for. */
export const LATER = 4;

/**
 * The turn of a file, the lowest first. Below `LATER` it is needed before play.
 * @example rankOf('world/courtyard.glb', new Set(['courtyard'])); // 1
 */
export function rankOf(file: string, parts: ReadonlySet<string>): number {
  if (/^draco\/|^world\/[\w-]+\.json$/.test(file)) return 0;
  if (/^world\/(tex\/small\/|block-.-far\.|courtyard\.|gate-)/.test(file))
    return 1;
  const part = /^world\/([\w-]+)\.glb$/.exec(file)?.[1] ?? '';
  if (parts.has(part)) return 2;
  // Doors, and what is seen through them: play begins in front of one.
  if (/^world\/(furniture|vehicles)\./.test(file)) return 3;
  if (file.startsWith('navmesh/')) return 4;
  if (BLOCK_BOX[part]) return 5;
  if (/^world\/cat\.|^audio\//.test(file)) return 6;
  if (file.startsWith('world/people/')) return 7;
  return /-[nm]\.webp$/.test(file) ? 9 : 8; // sharper colours, then bumps and gloss
}
