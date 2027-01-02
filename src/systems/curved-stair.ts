import type { Slope } from './grand-stair';
import type { Rect } from './interior';

/**
 * A stair that starts free in a hall, turns along an arc and then runs straight beside
 * the outer wall up to the gallery of the next floor. The drawing
 * (src/realism/rooms-stairs.ts) and the colliders both come from here.
 * Settings: `curves` in data/details/interiors.json. Pure maths, no rendering.
 *
 * Every place is given by `s`, metres along the middle line from the foot, and `w`,
 * metres to the side of it (more than 0 = outer side of the turn).
 */
export interface CurvedStairSpec {
  /** Floor it stands on; it leads into the opening of the floor above. */
  floor: string;
  width: number;
  risers: number;
  /** Depth of a step on the middle line. */
  tread: number;
  /** Middle line: radius of the arc, and length of the straight part at the top. */
  radius: number;
  straight: number;
  /** Free room between the stair and the outer wall. */
  gap: number;
  /** A quarter turn further: it runs beside the side u0 and arrives at v1, so an entrance in v0 stays free. */
  turned?: boolean | undefined;
  /** Pale marble steps and white sides; without it the steps are black. */
  marble?: boolean | undefined;
}

export interface CurvedStair {
  floorId: string;
  /** The floor it leads to. */
  toFloor: string;
  spec: CurvedStairSpec;
  /** Height of its foot, and of the gallery. */
  y0: number;
  y1: number;
  length: number;
  /** Length of the arc; the straight part follows it. */
  bend: number;
  /** Middle of the arc, before the quarter turn of `turned`. */
  center: readonly [number, number];
  /** Walled down to the floor up to here; beyond it one can stand below. */
  closed: number;
  /** The rail of the gallery starts at this v (`turned`: u), beside the top step. */
  arrive: number;
  /** Everything it covers on plan. */
  rect: Rect;
}

/** Thickness of the flight, height of its rails, headroom below it. */
export const CURVE_DECK = 0.22,
  CURVE_RAIL = 1.05;
const HEADROOM = 2.1,
  /** Colliders turn by at most this much each (radians). */
  SECTOR = 0.14;

/**
 * The stair in the corner u0/v0 of `opening`, a hole in the floor `toFloor` beside the
 * outer wall v0; `turned` puts it in the corner u0/v1.
 */
export function curvedStair(
  spec: CurvedStairSpec,
  opening: Rect,
  toFloor: string,
  y0: number,
  y1: number,
): CurvedStair {
  const length = spec.risers * spec.tread,
    bend = length - spec.straight,
    { radius } = spec;
  // Turned, (u, v) of the opening are (-v, u) of the stair.
  const [x0, z0] = spec.turned
    ? [-opening.v1, opening.u0]
    : [opening.u0, opening.v0];
  const line = z0 + spec.gap + spec.width / 2,
    center = [x0 + spec.straight, line + radius] as const;
  const slope = (y1 - y0) / length;
  const stair: CurvedStair = {
    floorId: spec.floor,
    toFloor,
    spec,
    y0,
    y1,
    length,
    bend,
    center,
    arrive: line + spec.width / 2,
    closed: Math.min(length, (HEADROOM + CURVE_DECK) / slope),
    rect: { u0: 0, u1: 0, v0: 0, v1: 0 },
  };
  const rim: (readonly [number, number])[] = [];
  for (let i = 0; i <= 24; i += 1)
    for (const w of [-0.5, 0.5])
      rim.push(curveAt(stair, (length * i) / 24, w * spec.width));
  stair.rect = {
    u0: Math.min(...rim.map((p) => p[0])),
    u1: Math.max(...rim.map((p) => p[0])),
    v0: Math.min(...rim.map((p) => p[1])),
    v1: Math.max(...rim.map((p) => p[1])),
  };
  return stair;
}

/** Direction from the middle of the arc through the point `s`. */
const turnAt = (c: CurvedStair, s: number) =>
  -Math.PI / 2 + Math.max(0, c.bend - s) / c.spec.radius;

const placed = (c: CurvedStair, x: number, z: number): [number, number] =>
  c.spec.turned ? [z, -x] : [x, z];

/** Unit direction to the outer side at `s`. */
export function curveSide(c: CurvedStair, s: number): [number, number] {
  const a = turnAt(c, s);
  return placed(c, Math.cos(a), Math.sin(a));
}

/** Local place (u, v) of a point of the stair. */
export function curveAt(
  c: CurvedStair,
  s: number,
  w: number,
): [number, number] {
  const a = turnAt(c, s),
    r = c.spec.radius + w;
  return placed(
    c,
    c.center[0] + Math.cos(a) * r - Math.max(0, s - c.bend),
    c.center[1] + Math.sin(a) * r,
  );
}

/** Walking height over the slope; every step has its middle on it. */
export const curveHeight = (c: CurvedStair, s: number) =>
  c.y0 + ((c.y1 - c.y0) * s) / c.length;

/** Top of the step at `s`. */
export const curveStep = (c: CurvedStair, s: number) =>
  c.y0 +
  ((c.y1 - c.y0) *
    Math.min(c.spec.risers, Math.max(0, Math.floor(s / c.spec.tread + 0.5)))) /
    c.spec.risers;

/** `s` of the ends of the straight pieces that stand for the stair in physics. */
export function curveCuts(c: CurvedStair): number[] {
  const n = Math.ceil(c.bend / c.spec.radius / SECTOR);
  const cuts = Array.from({ length: n + 1 }, (_, i) => (c.bend * i) / n);
  if (c.closed > c.bend + 0.05 && c.closed < c.length - 0.05)
    cuts.push(c.closed);
  cuts.push(c.length);
  return cuts;
}

/** Steps, rails and the walls below the low part, as sloping boxes. */
export function curveSlopes(c: CurvedStair): Slope[] {
  const out: Slope[] = [],
    cuts = curveCuts(c),
    half = c.spec.width / 2;
  for (let i = 0; i + 1 < cuts.length; i += 1) {
    const a = cuts[i]!,
      b = cuts[i + 1]!,
      heights = { y0: curveHeight(c, a), y1: curveHeight(c, b) };
    // A piece of the arc reaches a little over its ends, so the outer side has no gaps.
    const [p, q] = [curveAt(c, a, 0), curveAt(c, b, 0)];
    const more = a < c.bend - 0.01 ? half / c.spec.radius : 0;
    const stretch = (from: number, to: number, k: number) =>
      from + (from - to) * k;
    out.push({
      from: [stretch(p[0], q[0], more / 2), stretch(p[1], q[1], more / 2)],
      to: [stretch(q[0], p[0], more / 2), stretch(q[1], p[1], more / 2)],
      y0: stretch(heights.y0, heights.y1, more / 2),
      y1: stretch(heights.y1, heights.y0, more / 2),
      width: c.spec.width,
      low: CURVE_DECK,
      high: 0,
    });
    for (const w of [-half + 0.05, half - 0.05])
      out.push({
        from: curveAt(c, a, w),
        to: curveAt(c, b, w),
        ...heights,
        width: 0.1,
        // Under the low part nobody can creep in.
        low: b <= c.closed + 0.01 ? heights.y1 - c.y0 : CURVE_DECK,
        high: CURVE_RAIL,
      });
  }
  return out;
}

/** Whether feet at local (u, v) and height y stand on its steps. */
export function onCurve(
  c: CurvedStair,
  u: number,
  v: number,
  y: number,
): boolean {
  const [x, z] = c.spec.turned ? [-v, u] : [u, v];
  const du = x - c.center[0],
    dv = z - c.center[1],
    half = c.spec.width / 2;
  let s: number, w: number;
  if (du < 0 && dv < 0) {
    s = c.bend - du;
    w = -dv - c.spec.radius;
  } else {
    let a = Math.atan2(dv, du) + Math.PI / 2;
    if (a < 0) a += Math.PI * 2;
    s = c.bend - a * c.spec.radius;
    w = Math.hypot(du, dv) - c.spec.radius;
  }
  return (
    s >= 0 &&
    s <= c.length &&
    Math.abs(w) <= half &&
    Math.abs(y - curveHeight(c, s)) < 0.5
  );
}
