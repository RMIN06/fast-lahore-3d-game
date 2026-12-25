// Plain geometry for taking a building apart: convex bodies as lists of faces,
// cut by planes. No three.js, so it runs in the worker and in tests.

export type P3 = readonly [number, number, number];
/** All points with n · p <= d are kept. */
export interface Plane {
  n: P3;
  d: number;
}
/** What a face of rubble looks like (the shader of `ruin.ts` knows the numbers). */
export const enum Look {
  /** Broken concrete, stones in it. */
  Raw = 0,
  /** Broken brickwork: courses of red brick. */
  Brick = 1,
  /** Painted plaster. */
  Plaster = 2,
  /** Terrazzo floor. */
  Floor = 3,
  /** Rusty steel. */
  Steel = 4,
}
export interface Face {
  points: P3[];
  n: P3;
  look: Look;
  color: P3;
}

export const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const sub = (a: P3, b: P3): P3 => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];
export const cross = (a: P3, b: P3): P3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: P3): P3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const between = (a: P3, b: P3, t: number): P3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

export type Dice = () => number;
export function dice(seed: number): Dice {
  let h = seed | 0;
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The planes around the part of space that is nearer to seed `i` than to the others. */
export const cellOf = (seeds: readonly P3[], i: number): Plane[] =>
  seeds.flatMap((s, j) => {
    if (j === i) return [];
    const a = seeds[i]!,
      n = unit(sub(s, a));
    const mid: P3 = [(a[0] + s[0]) / 2, (a[1] + s[1]) / 2, (a[2] + s[2]) / 2];
    return [{ n, d: dot(n, mid) }];
  });

/** A box with a look for its top, its bottom and its sides. */
export function box(
  [x0, y0, z0]: P3,
  [x1, y1, z1]: P3,
  top: readonly [Look, P3],
  bottom: readonly [Look, P3],
  side: readonly [Look, P3],
): Face[] {
  const f = (
    points: P3[],
    n: P3,
    [look, color]: readonly [Look, P3],
  ): Face => ({
    points,
    n,
    look,
    color,
  });
  return [
    f(
      [
        [x0, y1, z0],
        [x0, y1, z1],
        [x1, y1, z1],
        [x1, y1, z0],
      ],
      [0, 1, 0],
      top,
    ),
    f(
      [
        [x0, y0, z0],
        [x1, y0, z0],
        [x1, y0, z1],
        [x0, y0, z1],
      ],
      [0, -1, 0],
      bottom,
    ),
    f(
      [
        [x1, y0, z0],
        [x1, y1, z0],
        [x1, y1, z1],
        [x1, y0, z1],
      ],
      [1, 0, 0],
      side,
    ),
    f(
      [
        [x0, y0, z0],
        [x0, y0, z1],
        [x0, y1, z1],
        [x0, y1, z0],
      ],
      [-1, 0, 0],
      side,
    ),
    f(
      [
        [x0, y0, z1],
        [x1, y0, z1],
        [x1, y1, z1],
        [x0, y1, z1],
      ],
      [0, 0, 1],
      side,
    ),
    f(
      [
        [x0, y0, z0],
        [x0, y1, z0],
        [x1, y1, z0],
        [x1, y0, z0],
      ],
      [0, 0, -1],
      side,
    ),
  ];
}

/** Cuts a convex body; the cut is closed with a face of `look`. Empty: nothing is left. */
export function cut(
  body: readonly Face[],
  { n, d }: Plane,
  look: Look,
  color: P3,
): Face[] {
  const out: Face[] = [],
    rim: P3[] = [];
  let touched = false;
  for (const face of body) {
    const { points } = face,
      kept: P3[] = [];
    for (let i = 0; i < points.length; i += 1) {
      const a = points[i]!,
        b = points[(i + 1) % points.length]!;
      const da = dot(n, a) - d,
        db = dot(n, b) - d;
      if (da <= 0) kept.push(a);
      if (da < 0 !== db < 0 && da !== db) {
        const p = between(a, b, da / (da - db));
        if (da !== 0 && db !== 0) kept.push(p);
        rim.push(p);
      }
      if (da > 0) touched = true;
    }
    if (kept.length > 2) out.push({ ...face, points: kept });
  }
  if (!touched) return [...body];
  if (!out.length || rim.length < 3) return out;
  // The rim in its order around the plane.
  const c = rim.reduce<[number, number, number]>(
    (s, p) => [
      s[0] + p[0] / rim.length,
      s[1] + p[1] / rim.length,
      s[2] + p[2] / rim.length,
    ],
    [0, 0, 0],
  );
  const e = unit(
      Math.abs(n[1]) < 0.9 ? cross([0, 1, 0], n) : cross([1, 0, 0], n),
    ),
    g = cross(n, e);
  const round = rim
    .map((p) => {
      const q = sub(p, c);
      return { p, a: Math.atan2(dot(q, g), dot(q, e)) };
    })
    .sort((x, y) => x.a - y.a)
    .filter(
      ({ p }, i, all) =>
        i === 0 || Math.hypot(...sub(p, all[i - 1]!.p)) > 0.004,
    )
    .map(({ p }) => p);
  if (round.length > 2) out.push({ points: round, n, look, color });
  return out;
}

/** The corners of a body, each once. */
export function cornersOf(body: readonly Face[]): P3[] {
  const seen = new Map<string, P3>();
  for (const f of body)
    for (const p of f.points)
      seen.set(p.map((v) => Math.round(v * 200)).join(), p);
  return [...seen.values()];
}
