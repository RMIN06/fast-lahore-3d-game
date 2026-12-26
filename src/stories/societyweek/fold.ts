// Folding a sheet of paper: a list of flat pieces that lie on one another. The
// player drags a point of the sheet to another place, and the crease is where
// real paper would bend: the line half-way between both. Centimetres; x to the
// right, y away from the player. No drawing in here.

export type P2 = readonly [x: number, y: number];
export interface Piece {
  /** Corners where they lie now, and where they were on the flat sheet. */
  now: P2[];
  was: P2[];
  /** The printed side looks up. */
  front: boolean;
  /** 0 lies on the table. */
  layer: number;
  /** Was turned over by the last fold. */
  moved?: boolean;
}
export const WIDE = 21,
  LONG = 29.7;
const X = WIDE / 2,
  Y = LONG / 2;

export const sheet = (): Piece[] => {
  const corners: P2[] = [
    [-X, -Y],
    [X, -Y],
    [X, Y],
    [-X, Y],
  ];
  return [{ now: corners, was: [...corners], front: true, layer: 0 }];
};

/** A line through `x, y`; the side that `nx, ny` points to is folded over. */
export interface Crease {
  x: number;
  y: number;
  nx: number;
  ny: number;
}
/** Where paper bends when `from` is laid onto `to`. */
export function creaseOf(from: P2, to: P2): Crease | undefined {
  const dx = from[0] - to[0],
    dy = from[1] - to[1];
  const long = Math.hypot(dx, dy);
  if (long < 0.05) return undefined;
  return {
    x: (from[0] + to[0]) / 2,
    y: (from[1] + to[1]) / 2,
    nx: dx / long,
    ny: dy / long,
  };
}
const side = (c: Crease, p: P2) => (p[0] - c.x) * c.nx + (p[1] - c.y) * c.ny;
const over = (c: Crease, p: P2): P2 => {
  const d = side(c, p) * 2;
  return [p[0] - c.nx * d, p[1] - c.ny * d];
};
const between = (a: P2, b: P2, t: number): P2 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
];
const THIN = 1e-3;

/** The part of a piece on one side of a crease (`sign` 1: the folded side). */
function cut(p: Piece, c: Crease, sign: 1 | -1): Piece | undefined {
  const now: P2[] = [],
    was: P2[] = [];
  const n = p.now.length;
  for (let i = 0; i < n; i += 1) {
    const k = (i + 1) % n;
    const a = side(c, p.now[i]!) * sign,
      b = side(c, p.now[k]!) * sign;
    if (a >= -THIN) {
      now.push(p.now[i]!);
      was.push(p.was[i]!);
    }
    if ((a > THIN && b < -THIN) || (a < -THIN && b > THIN)) {
      const t = a / (a - b);
      now.push(between(p.now[i]!, p.now[k]!, t));
      was.push(between(p.was[i]!, p.was[k]!, t));
    }
  }
  if (now.length < 3) return undefined;
  let area = 0;
  for (let i = 0; i < now.length; i += 1) {
    const [x, y] = now[i]!,
      [u, v] = now[(i + 1) % now.length]!;
    area += x * v - u * y;
  }
  return Math.abs(area) < 0.02 ? undefined : { ...p, now, was };
}

/** The sheet after a fold; the pieces that moved come last. */
export function fold(pieces: readonly Piece[], c: Crease): Piece[] {
  const stay: Piece[] = [],
    move: Piece[] = [];
  for (const p of pieces) {
    const a = cut(p, c, -1),
      b = cut(p, c, 1);
    if (a) stay.push({ ...a, moved: false });
    if (b) move.push(b);
  }
  const top = Math.max(0, ...stay.map((p) => p.layer));
  const high = Math.max(0, ...move.map((p) => p.layer));
  return [
    ...stay,
    ...move
      .map((p) => ({
        ...p,
        now: p.now.map((q) => over(c, q)),
        front: !p.front,
        moved: true,
        layer: top + 1 + (high - p.layer),
      }))
      .sort((a, b) => a.layer - b.layer),
  ];
}

/** Where a point of the flat sheet lies now. */
export function find(pieces: readonly Piece[], was: P2): P2 {
  let best: P2 = was,
    least = Infinity;
  for (const p of pieces) {
    // The nearest corner is enough: only corners are ever asked for.
    p.was.forEach((q, i) => {
      const d = Math.hypot(q[0] - was[0], q[1] - was[1]);
      if (d < least) [best, least] = [p.now[i]!, d];
    });
  }
  return best;
}

export interface Step {
  /** What to take hold of (a point of the flat sheet), and where it belongs. */
  grab: P2;
  to: P2;
  says: string;
  /** Which wing a crooked crease spoils: -1 left, 1 right, 0 both. */
  wing: -1 | 0 | 1;
}
const NOSE: P2 = [0, Y];
const SLANT = X / Math.tan(Math.PI / 8);
/** The dart that everybody can fold. */
export const DART: readonly Step[] = [
  {
    grab: [-X, Y],
    to: [0, Y - X],
    says: 'Drag the left corner to the cross',
    wing: -1,
  },
  { grab: [X, Y], to: [0, Y - X], says: 'Now the right corner', wing: 1 },
  {
    grab: [-X, Y - X],
    to: [0, Y - X * Math.SQRT2],
    says: 'Left side once more: make it pointed',
    wing: -1,
  },
  {
    grab: [X, Y - X],
    to: [0, Y - X * Math.SQRT2],
    says: 'And the right side',
    wing: 1,
  },
  { grab: [X, -Y], to: [-X, -Y], says: 'Close it like a book', wing: 0 },
  {
    grab: [-X, Y - SLANT],
    to: [0, Y - Math.hypot(X, SLANT)],
    says: 'Last one: fold the wing down',
    wing: 0,
  },
];
export { NOSE };

/** Further off than this and the paper springs back (cm). */
export const REACH = 2.3;
/** Nearer than this is a perfect crease (cm). */
export const SHARP = 0.4;

export interface Craft {
  /** 0..1: how clean all creases are. */
  clean: number;
  /** -1..1: pulls to the left or to the right. */
  pull: number;
}
/** What the errors (cm, one for each step) make of the plane. */
export function craftOf(errors: readonly number[]): Craft {
  let sum = 0,
    pull = 0;
  errors.forEach((e, i) => {
    const off = Math.max(0, e - SHARP * 0.5);
    sum += off;
    pull += off * (DART[i]?.wing ?? 0);
  });
  const n = Math.max(1, errors.length);
  return {
    clean: Math.max(0, 1 - sum / n / 1.3),
    pull: Math.max(-1, Math.min(1, pull / 2.6)),
  };
}
