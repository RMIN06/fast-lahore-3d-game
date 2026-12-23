/** Pure helpers for the plant field: random numbers, level-of-detail choice, view culling, atlas packing. */

/** Small repeatable random generator (0..1). */
export function seeded(seed: number): () => number {
  let s = (seed * 2654435761) % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

export const NEAR = 0,
  MID = 1,
  FAR = 2,
  GONE = 3;

/**
 * Level for a plant `d` metres away. A plant changes level only after passing the
 * border by 8 %, so nothing flickers when the player stands on a border.
 * `mid <= near` means the plant has no middle level.
 */
export function lodOf(
  d: number,
  prev: number,
  near: number,
  mid: number,
  gone: number,
): number {
  const edge = (limit: number, level: number) =>
    limit * (prev <= level ? 1.08 : 0.92);
  if (d < edge(near, NEAR)) return NEAR;
  if (mid > near && d < edge(mid, MID)) return MID;
  return d < edge(gone, FAR) ? FAR : GONE;
}

/** Detail 0.35..1 to a factor on all distances. */
export const reach = (detail: number): number =>
  0.5 + 0.6 * Math.min(1, Math.max(0.2, detail));

/** Share of leaf cards drawn close up. */
export const fullness = (detail: number): number =>
  Math.min(1, 0.45 + 0.6 * Math.max(0, detail));

/**
 * Is a circle (dx, dz from the eye, radius r) inside the horizontal view wedge?
 * `fx, fz` is the unit view direction on the ground, `half` half the wedge angle.
 * Heights are ignored on purpose, so pool reflections keep their trees.
 */
export function inWedge(
  dx: number,
  dz: number,
  r: number,
  fx: number,
  fz: number,
  half: number,
): boolean {
  const d = Math.hypot(dx, dz);
  if (d <= r + 1 || half >= Math.PI) return true;
  const angle = Math.acos(Math.min(1, Math.max(-1, (dx * fx + dz * fz) / d)));
  return angle < half + Math.asin(Math.min(1, r / d));
}

/** Half wedge angle for a camera: its own width plus a margin, everything when it looks steeply up or down. */
export function wedge(
  fovDeg: number,
  aspect: number,
  pitchSin: number,
): number {
  if (Math.abs(pitchSin) > 0.75) return Math.PI;
  const half = Math.atan(Math.tan((fovDeg * Math.PI) / 360) * aspect);
  // Looking up or down widens the wedge on the ground.
  return Math.min(Math.PI, half / Math.sqrt(1 - pitchSin * pitchSin) + 0.26);
}

export interface Shelf {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Packs boxes into rows of `width`, tallest first. Returns places in input order and the height used. */
export function packShelves(
  boxes: readonly { w: number; h: number }[],
  width: number,
): { places: Shelf[]; height: number } {
  const order = boxes
    .map((_, i) => i)
    .sort((a, b) => boxes[b]!.h - boxes[a]!.h);
  const places: Shelf[] = new Array(boxes.length);
  let x = 0,
    y = 0,
    row = 0;
  for (const i of order) {
    const { w, h } = boxes[i]!;
    if (x + w > width) {
      x = 0;
      y += row;
      row = 0;
    }
    places[i] = { x, y, w, h };
    x += w;
    row = Math.max(row, h);
  }
  return { places, height: y + row };
}
