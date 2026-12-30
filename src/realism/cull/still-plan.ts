/**
 * When the picture of the still shadows (still-shadows.ts) has to be drawn anew, and in how many parts.
 * Pure numbers: no drawing here.
 */

/** Middle of the shadow box on the ground and the direction to the light. */
export interface Aim {
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
}

/** The light may turn this far (about a tenth of a degree, less than a texel under a wall 20 m high). */
const TURN = 0.0018;
/** Seconds after which it is drawn anew in any case: games take away nets, swings and doors. */
export const FRESH = 1.5;
/** Pictures over which a new one is spread while the player walks. */
export const PARTS = 5;

/** Pictures that the next part waits for shadows that are drawn anyway: weak chips and moonlight have them rarely. */
const PATIENCE = 4;

/**
 * Must the next part be drawn now, also when no shadows are due in this picture? Each part on its own
 * costs a copy of the whole shadow picture: walking had shadows in nearly every picture that way.
 */
export const hurry = (
  usable: boolean,
  parts: number,
  waited: number,
): boolean => !usable || parts < PARTS || waited >= PATIENCE;

/** How far the wanted box lies from the drawn one (m). */
export const moved = (a: Aim, b: Aim): number =>
  Math.hypot(a.x - b.x, a.z - b.z);

export const turned = (a: Aim, b: Aim): number =>
  Math.hypot(a.dx - b.dx, a.dy - b.dy, a.dz - b.dz);

/** Is it time for a new picture? */
export const due = (
  drawn: Aim,
  wanted: Aim,
  /** Age of the drawn one (s). */
  age: number,
  /** Something still has been moved, taken away or has just arrived. */
  stirred: boolean,
): boolean =>
  stirred ||
  age > FRESH ||
  moved(drawn, wanted) > 0.01 ||
  turned(drawn, wanted) > TURN;

/**
 * Pictures that a new one may take. A step is spread out; whoever turns round quickly or stands
 * somewhere else at once must not see ground without shadows.
 */
export function partsFor(drawn: Aim, wanted: Aim): number {
  const far = moved(drawn, wanted);
  if (far > 30 || turned(drawn, wanted) > 0.06) return 1;
  if (far > 14) return 2;
  return far > 9 ? 3 : PARTS;
}

/**
 * Splits a list into `parts` runs of about the same weight. Writes into `ends` where each run
 * stops; every index is in exactly one run.
 */
export function share(
  weights: ArrayLike<number>,
  count: number,
  parts: number,
  ends: number[],
): void {
  let all = 0;
  for (let i = 0; i < count; i += 1) all += weights[i]!;
  ends.length = 0;
  let sum = 0;
  for (let i = 0; i < count; i += 1) {
    const before = sum;
    sum += weights[i]!;
    // The border goes to whichever side of this thing lies nearer to an equal share.
    while (
      ends.length < parts - 1 &&
      sum + before >= (2 * all * (ends.length + 1)) / parts
    )
      ends.push(before > 0 || i > 0 ? i : 0);
  }
  while (ends.length < parts) ends.push(count);
}
