import type { StaticCollider } from './campus-geometry';
import type { Rect, Slab, Wall } from './interior';

/**
 * The stair of a two-storey entrance hall: one straight flight to a landing at the
 * back wall, two flights left and right along that wall, and a railed gallery round
 * the hall. Pure maths, no rendering; the drawing (src/realism/rooms-stairs.ts) and the
 * colliders both come from here, so what people see is what they walk on.
 * Settings: `stairs` in data/details/interiors.json.
 */
export interface GrandStairSpec {
  /** Floor it stands on. */
  floor: string;
  /** Hall wall with the landing. Distances below are measured from it. */
  side: 'v0' | 'v1';
  /** Width of the straight flight, and depth of every tread (m). */
  width: number;
  tread: number;
  /** Steps up to the landing, and from there up to the gallery. */
  risers: readonly [number, number];
  /** Landing: along the wall, and out from it. */
  landing: readonly [number, number];
  /** Length of each side flight on plan. */
  sideRun: number;
  /** Gallery strip over the straight flight: near and far edge. */
  bridge: readonly [number, number];
  /** Depth of the gallery along the opposite wall. */
  front: number;
  /** Cut corners of the big opening. */
  corner: number;
  /** Walking height of the gallery and height of the hall ceiling above the floor. */
  gallery: number;
  ceiling: number;
}

type Point = [number, number];
/** A straight run of steps; `from` and `to` are the middles of its lower and upper end. */
export interface Flight {
  from: Point;
  to: Point;
  y0: number;
  y1: number;
  width: number;
  risers: number;
}
/** Handrail between two points; `y0` and `y1` are the walking heights below its ends. */
export interface Rail {
  from: Point;
  to: Point;
  y0: number;
  y1: number;
}
export interface GrandStair {
  floorId: string;
  side: 'v0' | 'v1';
  /** Unit step along v from the landing wall into the hall. */
  inward: 1 | -1;
  /** Straight flight first, then the two side flights. */
  flights: [Flight, Flight, Flight];
  landing: Slab;
  /** The straight flight is walled up below as far as this v; behind it people pass. */
  closedTo: number;
  /** Level parts of the gallery, its walking height and thickness. */
  decks: Rect[];
  top: number;
  thickness: number;
  /** Big opening over the hall floor and the stairwell at the landing wall. */
  openings: [Rect, Rect];
  /** Size of the cut corners of the big opening, and its outline. */
  corner: number;
  outline: Point[];
  rails: Rail[];
  /** Height of the hall ceiling (world). */
  ceiling: number;
}

/** Thickness of landing, flights and gallery. */
const DECK = 0.22;
/** Rails stand this far in from the edge. */
const INSET = 0.06;
const RAIL = 1.1;
/** Free height under the straight flight where people may walk below it. */
const HEADROOM = 2.05;
/** Lintel over the hall's doorways: from here up the hall walls are closed all round. */
const LINTEL = 2.7;

const slopeOf = (f: Flight) =>
  (f.y1 - f.y0) / Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1]);

/** Stair and gallery of one hall; `base` is the height of its floor. */
export function grandStair(
  spec: GrandStairSpec,
  hall: Rect,
  base: number,
): GrandStair {
  const inward = spec.side === 'v0' ? 1 : -1,
    wall = hall[spec.side],
    middle = (hall.u0 + hall.u1) / 2;
  const depth = hall.v1 - hall.v0,
    half = (hall.u1 - hall.u0) / 2;
  /** `d` metres from the landing wall, `w` metres from the hall's middle line. */
  const at = (d: number, w: number): Point => [middle + w, wall + inward * d];
  const rect = (d0: number, d1: number, w0: number, w1: number): Rect => ({
    u0: middle + w0,
    u1: middle + w1,
    v0: Math.min(wall + inward * d0, wall + inward * d1),
    v1: Math.max(wall + inward * d0, wall + inward * d1),
  });
  const [up, side] = spec.risers,
    rise = spec.gallery / (up + side);
  const [along, out] = spec.landing;
  const top = base + spec.gallery,
    level = base + up * rise;
  const toe = out + up * spec.tread,
    inner = along / 2 + spec.sideRun;
  const [near, far] = spec.bridge,
    front = depth - spec.front;
  const flights: GrandStair['flights'] = [
    {
      from: at(toe, 0),
      to: at(out, 0),
      y0: base,
      y1: level,
      width: spec.width,
      risers: up,
    },
    ...([-1, 1] as const).map((s): Flight => ({
      from: at(out / 2, (s * along) / 2),
      to: at(out / 2, s * inner),
      y0: level,
      y1: top,
      width: out,
      risers: side,
    })),
  ] as GrandStair['flights'];
  const slope = slopeOf(flights[0]);
  const name = 'data/details/interiors.json: stairs';
  if (inner > half - 1 || front - far < 2 * spec.corner + 1)
    throw new Error(`${name} do not fit into the hall`);
  if (spec.gallery - DECK - (toe - near) * slope < 2)
    throw new Error(`${name} leave no headroom under the gallery`);

  // Big opening as an octagon; `grow` moves its edge outwards, onto the gallery.
  const octagon = (grow: number): Point[] => {
    const c = spec.corner + (2 - Math.SQRT2) * grow,
      w = inner + grow,
      d0 = far - grow,
      d1 = front + grow;
    return [
      at(d0, -w + c),
      at(d0, w - c),
      at(d0 + c, w),
      at(d1 - c, w),
      at(d1, w - c),
      at(d1, -w + c),
      at(d1 - c, -w),
      at(d0 + c, -w),
    ];
  };
  const flat = (from: Point, to: Point, y: number): Rail => ({
    from,
    to,
    y0: y,
    y1: y,
  });
  const edge = octagon(INSET),
    x = out - INSET,
    beside = spec.width / 2 - INSET;
  const rails: Rail[] = [
    ...edge.map((p, i) => flat(p, edge[(i + 1) % edge.length]!, top)),
    // Round the stairwell, open where the side flights arrive.
    flat(
      at(near + INSET, -inner - INSET),
      at(near + INSET, inner + INSET),
      top,
    ),
  ];
  for (const s of [-1, 1]) {
    rails.push(
      flat(
        at(x, s * (inner + INSET)),
        at(near + INSET, s * (inner + INSET)),
        top,
      ),
      flat(at(x, s * beside), at(x, (s * along) / 2), level),
      {
        from: at(x, (s * along) / 2),
        to: at(x, s * inner),
        y0: level,
        y1: top,
      },
      {
        from: at(toe - 1.5 * spec.tread, s * beside),
        to: at(out, s * beside),
        y0: base + 1.5 * rise,
        y1: level,
      },
    );
  }
  return {
    floorId: spec.floor,
    side: spec.side,
    inward,
    flights,
    landing: {
      rect: rect(0, out, -along / 2, along / 2),
      top: level,
      thickness: DECK,
    },
    closedTo: at(toe - (HEADROOM + DECK * Math.hypot(1, slope)) / slope, 0)[1],
    decks: [
      rect(0, depth, -half, -inner),
      rect(0, depth, inner, half),
      rect(near, far, -inner, inner),
      rect(front, depth, -inner, inner),
    ],
    top,
    thickness: DECK,
    openings: [rect(far, front, -inner, inner), rect(0, near, -inner, inner)],
    corner: spec.corner,
    outline: octagon(0),
    rails,
    ceiling: base + spec.ceiling,
  };
}

/** The bottom steps are wider than the flight: extra width per side of the first two. */
export const WIDE_STEPS = [0.34, 0.17] as const;

/**
 * Floors and walls of the stair and gallery that stand level. `corridor` is the way
 * from the gallery to rooms on both sides of the hall, where the block has them.
 */
export function grandStairParts(
  g: GrandStair,
  hall: Rect,
  base: number,
  corridor?: Pick<Rect, 'v0' | 'v1'>,
): { slabs: Slab[]; walls: Wall[] } {
  const wall = (
    a: Point,
    b: Point,
    y0: number,
    y1: number,
    thickness = 0.2,
  ) => ({
    a,
    b,
    y0,
    y1,
    thickness,
  });
  const main = g.flights[0],
    slope = slopeOf(main),
    toe = main.from[1],
    mid = main.from[0];
  const run = Math.abs(main.to[1] - toe),
    tread = run / main.risers,
    rise = (main.y1 - main.y0) / main.risers;
  /** Part of the straight flight between two distances from its foot. */
  const across = (d0: number, d1: number, half: number): Rect => ({
    u0: mid - half,
    u1: mid + half,
    v0: Math.min(toe - g.inward * d0, toe - g.inward * d1),
    v1: Math.max(toe - g.inward * d0, toe - g.inward * d1),
  });
  const slabs: Slab[] = [
    ...g.decks.map((rect) => ({ rect, top: g.top, thickness: g.thickness })),
    g.landing,
    { rect: hall, top: g.ceiling + 0.2, thickness: 0.2 }, // roof of the hall
    ...WIDE_STEPS.map((extra, i): Slab => {
      const top = (i + 1) * rise;
      return {
        rect: across((i + 0.5) * tread, 2.6 * tread, main.width / 2 + extra),
        top: base + top,
        thickness: top,
      };
    }),
  ];
  // Solid below the straight flight, in blocks that stay under its slope.
  const closed = Math.abs(g.closedTo - toe),
    blocks = Math.ceil(closed / 0.6);
  for (let i = 1; i < blocks; i += 1) {
    const from = (closed * i) / blocks,
      height = from * slope;
    slabs.push({
      rect: across(from, (closed * (i + 1)) / blocks, main.width / 2),
      top: base + height,
      thickness: height,
    });
  }
  // The hall is closed all round above its doorways, up to its own roof.
  const lintel = base + LINTEL;
  const walls: Wall[] = [
    wall([hall.u0, hall.v0], [hall.u1, hall.v0], lintel, g.ceiling),
    wall([hall.u0, hall.v1], [hall.u1, hall.v1], lintel, g.ceiling),
  ];
  for (const u of [hall.u0, hall.u1])
    if (corridor) {
      const { v0, v1 } = corridor,
        under = g.top - g.thickness;
      walls.push(
        wall([u, hall.v0], [u, v0], lintel, g.ceiling),
        wall([u, v0], [u, v1], lintel, under),
        wall([u, v0], [u, v1], g.top + LINTEL, g.ceiling),
        wall([u, v1], [u, hall.v1], lintel, g.ceiling),
      );
    } else walls.push(wall([u, hall.v0], [u, hall.v1], lintel, g.ceiling));
  const under = g.landing.top - g.landing.thickness;
  if (under < lintel)
    walls.push(
      wall(
        [g.landing.rect.u0, hall[g.side]],
        [g.landing.rect.u1, hall[g.side]],
        under,
        lintel,
      ),
    );
  // Cut corners: a plate over each corner, its outer edge on the outline.
  const o = g.openings[0],
    cu = (o.u0 + o.u1) / 2,
    cv = (o.v0 + o.v1) / 2,
    deep = g.corner / Math.SQRT2;
  for (let i = 1; i < g.outline.length; i += 2) {
    const a = g.outline[i]!,
      b = g.outline[(i + 1) % g.outline.length]!;
    const su = (Math.sign(a[0] + b[0] - 2 * cu) * deep) / 2 / Math.SQRT2,
      sv = (Math.sign(a[1] + b[1] - 2 * cv) * deep) / 2 / Math.SQRT2;
    walls.push(
      wall(
        [a[0] + su, a[1] + sv],
        [b[0] + su, b[1] + sv],
        g.top - g.thickness,
        g.top,
        deep,
      ),
    );
  }
  for (const r of g.rails)
    if (r.y0 === r.y1) walls.push(wall(r.from, r.to, r.y0, r.y0 + RAIL, 0.12));
  return { slabs, walls };
}

/** A sloping box: its line runs from `from` to `to`, `low` and `high` metres reach below and above it. */
export interface Slope {
  from: Point;
  to: Point;
  y0: number;
  y1: number;
  width: number;
  low: number;
  high: number;
}
/** Flights and the rails beside them. */
export const grandStairSlopes = (g: GrandStair): Slope[] => [
  ...g.flights.map((f) => ({ ...f, low: g.thickness, high: 0 })),
  ...g.rails
    .filter((r) => r.y0 !== r.y1)
    .map((r) => ({ ...r, width: 0.12, low: 0.1, high: RAIL })),
];

/** Collider of a sloping box in a building's frame. */
export function slopeBox(
  s: Slope,
  id: string,
  toWorld: (u: number, v: number) => readonly [number, number],
): Extract<StaticCollider, { kind: 'box' }> {
  const a = toWorld(s.from[0], s.from[1]),
    b = toWorld(s.to[0], s.to[1]);
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    run = Math.hypot(dx, dz),
    rise = s.y1 - s.y0;
  const tilt = Math.atan2(rise, run),
    off = (s.high - s.low) / 2,
    back = (Math.sin(tilt) * off) / run;
  return {
    kind: 'box',
    id,
    center: [
      (a[0] + b[0]) / 2 - dx * back,
      (s.y0 + s.y1) / 2 + Math.cos(tilt) * off,
      (a[1] + b[1]) / 2 - dz * back,
    ],
    halfExtents: [Math.hypot(run, rise) / 2, (s.high + s.low) / 2, s.width / 2],
    rotationY: Math.atan2(-dz, dx),
    tiltZ: tilt,
  };
}

/** Whether feet at local (u, v) and height y stand on the steps or the landing. */
export function onGrandStair(
  g: GrandStair,
  u: number,
  v: number,
  y: number,
): boolean {
  const { rect, top } = g.landing;
  if (u >= rect.u0 && u <= rect.u1 && v >= rect.v0 && v <= rect.v1)
    return Math.abs(y - top) < 0.5;
  return g.flights.some((f) => {
    const du = f.to[0] - f.from[0],
      dv = f.to[1] - f.from[1],
      run = Math.hypot(du, dv);
    const x = ((u - f.from[0]) * du + (v - f.from[1]) * dv) / run,
      w = ((v - f.from[1]) * du - (u - f.from[0]) * dv) / run;
    if (x < 0 || x > run || Math.abs(w) > f.width / 2) return false;
    return Math.abs(y - f.y0 - ((f.y1 - f.y0) * x) / run) < 0.5;
  });
}
