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

/** A plant that lies flat keeps this share of its height ... */
const LOW = 0.2,
  /** ... and its top goes this far along the way, as a share of the height. */
  LAID = 0.6;
export const lowered = (down: number): number => 1 - (1 - LOW) * down;

/**
 * Writes the matrix number `i` of `from` into `out`, pressed down (0 ... 1) and laid
 * along `yaw`. The foot stays where it is.
 */
export function bend(
  from: ArrayLike<number>,
  i: number,
  down: number,
  yaw: number,
  out: Float32Array,
): Float32Array {
  const at = i * 16,
    high = lowered(down),
    x = Math.cos(yaw) * LAID * down,
    z = -Math.sin(yaw) * LAID * down;
  for (let k = 0; k < 16; k += 4) {
    const y = from[at + k + 1]!,
      foot = k === 12;
    out[k] = from[at + k]! + (foot ? 0 : x * y);
    out[k + 1] = foot ? y : y * high;
    out[k + 2] = from[at + k + 2]! + (foot ? 0 : z * y);
    out[k + 3] = from[at + k + 3]!;
  }
  return out;
}

/** Writes the matrix number `i` of `from` into `out`, moved by the matrix `by`. */
export function moveBy(
  by: ArrayLike<number>,
  from: ArrayLike<number>,
  i: number,
  out: Float32Array,
): Float32Array {
  const at = i * 16;
  for (let c = 0; c < 16; c += 4)
    for (let r = 0; r < 4; r += 1)
      out[c + r] =
        by[r]! * from[at + c]! +
        by[r + 4]! * from[at + c + 1]! +
        by[r + 8]! * from[at + c + 2]! +
        by[r + 12]! * from[at + c + 3]!;
  return out;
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

/** A crown is kept in this many orders for an eye around it, and in one more for an eye below it. */
export const SIDES = 6;

/** Which of these orders suits an eye at `x, z` from the trunk, in the model's own axes. */
export const orderFor = (x: number, z: number, radius: number): number =>
  Math.hypot(x, z) < radius * 0.6
    ? SIDES
    : (Math.round((Math.atan2(x, z) / (2 * Math.PI)) * SIDES) + SIDES) % SIDES;

const SHELVES = 256,
  /** Corners of two triangles. */
  LEAF = 6,
  /** How much deeper than wide the way of the eye looks up into a crown. */
  TILT = 0.35,
  EYE = 1.6;

/**
 * Writes the first `count` corners of `index` into `out` once for each order, nearest leaf
 * first: leaves in front then hide those behind them before their light is worked out.
 * Two triangles stay together: they are one leaf and share corners.
 */
export function sortForSides(
  index: ArrayLike<number>,
  position: ArrayLike<number>,
  count: number,
  out: Uint16Array | Uint32Array,
): void {
  const n = Math.floor(count / LEAF),
    depth = new Float32Array(n),
    shelf = new Uint32Array(SHELVES + 1);
  for (let side = 0; side <= SIDES; side++) {
    const angle = (side / SIDES) * 2 * Math.PI,
      sin = Math.sin(angle),
      cos = Math.cos(angle);
    let low = Infinity,
      high = -Infinity;
    for (let t = 0; t < n; t++) {
      let x = 0,
        y = 0,
        z = 0;
      for (let k = 0; k < LEAF; k++) {
        const v = index[t * LEAF + k]! * 3;
        x += position[v]! / LEAF;
        y += position[v + 1]! / LEAF;
        z += position[v + 2]! / LEAF;
      }
      depth[t] =
        side === SIDES
          ? Math.hypot(x, y - EYE, z)
          : TILT * y - x * sin - z * cos;
      // Read back: the list holds shorter numbers.
      low = Math.min(low, depth[t]!);
      high = Math.max(high, depth[t]!);
    }
    const scale = (SHELVES - 1) / Math.max(1e-6, high - low),
      on = (t: number) => Math.floor((depth[t]! - low) * scale);
    shelf.fill(0);
    for (let t = 0; t < n; t++) shelf[on(t) + 1]!++;
    for (let i = 1; i <= SHELVES; i++) shelf[i]! += shelf[i - 1]!;
    for (let t = 0; t < n; t++) {
      const to = (side * n + shelf[on(t)]!++) * LEAF;
      for (let k = 0; k < LEAF; k++) out[to + k] = index[t * LEAF + k]!;
    }
  }
}
