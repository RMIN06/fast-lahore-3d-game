import type { Vec2 } from '../types/campus';
import { edgeOutward } from './campus-geometry';
import type { StaticCollider } from './campus-geometry';

/**
 * Open, covered terraces on the upper floors of a block: a recess in the facade with a
 * balcony before it. People come out of the hall through a short passage. The picture of
 * it belongs to the block model (`balcony_centre` in art/blocks.py), which reads the same
 * settings: `terraces` in data/details/interiors.json. Pure maths, no rendering.
 *
 * Distances: x along the facade from the first point of `edge`, y from the facade line
 * into the building (metres).
 */
export interface TerraceSpec {
  floors: readonly string[];
  /** From one of these floors to the next, for the block model. */
  storey: number;
  /** The facade it lies in, world [x, z]. */
  edge: readonly [Vec2, Vec2];
  /** The recess: its ends along the facade, how deep it goes, and its free height. */
  recess: readonly [number, number];
  back: number;
  height: number;
  /** Ends of the balcony on each floor of `floors`, and how far it stands out. */
  balcony: readonly (readonly [number, number])[];
  out: number;
  /** Height of low wall and rail together. */
  parapet: number;
  /** Middle of the way in, along the facade, and its width. */
  door: number;
  width: number;
  /** Middles of the columns before the back wall, side and depth. */
  columns: readonly number[];
  column: readonly [number, number];
  /** Flower pots, x and y on every floor. */
  pots: readonly (readonly [number, number])[];
}

export interface Terrace {
  floorId: string;
  base: number;
  /** Middle of the way in at the back wall, world. */
  position: Vec2;
  /** Unit direction out of the building. */
  outward: Vec2;
  /** Hole it needs in the facade of the block. */
  opening: {
    edge: number;
    center: Vec2;
    width: number;
    height: number;
    bottom: number;
  };
  spec: TerraceSpec;
  /** Ends of the balcony of this floor. */
  balcony: readonly [number, number];
}

/** Facade wall before the footprint line, thickness of walls and floors. */
const FACADE = 0.3,
  WALL = 0.2,
  PARAPET = 0.16;

const axis = ({ edge: [a, b] }: TerraceSpec): Vec2 => {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
};

/** World place of a point given in facade distances. */
export function onFacade(
  t: Pick<Terrace, 'spec' | 'outward'>,
  x: number,
  y: number,
): Vec2 {
  const [a] = t.spec.edge,
    d = axis(t.spec);
  return [
    a[0] + d[0] * x - t.outward[0] * y,
    a[1] + d[1] * x - t.outward[1] * y,
  ];
}

/** The terrace of one floor. `footprint` is the outline of its block. */
export function terraceOf(
  spec: TerraceSpec,
  footprint: Vec2[],
  floorId: string,
  base: number,
): Terrace {
  const [a, b] = spec.edge,
    mid: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const away = (i: number) => {
    const p = footprint[i]!,
      q = footprint[(i + 1) % footprint.length]!;
    return Math.hypot((p[0] + q[0]) / 2 - mid[0], (p[1] + q[1]) / 2 - mid[1]);
  };
  const edge = footprint.reduce((n, _, i) => (away(i) < away(n) ? i : n), 0);
  if (away(edge) > 0.5)
    throw new Error(
      'data/details/interiors.json: terraces name no edge of the block',
    );
  const outward = edgeOutward(footprint, edge),
    [x0, x1] = spec.recess,
    at = { spec, outward };
  return {
    floorId,
    base,
    position: onFacade(at, spec.door, spec.back),
    outward,
    opening: {
      edge,
      center: onFacade(at, (x0 + x1) / 2, 0),
      width: x1 - x0,
      height: spec.height,
      bottom: base,
    },
    spec,
    balcony: spec.balcony[spec.floors.indexOf(floorId)]!,
  };
}

/** Whether a point (feet or eyes) is out on this terrace, or up to `margin` beside it. */
export function onTerrace(
  t: Terrace,
  x: number,
  y: number,
  z: number,
  margin = 0,
) {
  if (y < t.base - 0.5 || y > t.base + t.spec.height + 0.2) return false;
  const [a] = t.spec.edge,
    d = axis(t.spec),
    dx = x - a[0],
    dz = z - a[1];
  const along = dx * d[0] + dz * d[1],
    into = -(dx * t.outward[0] + dz * t.outward[1]);
  const [x0, x1] = into > 0 ? t.spec.recess : t.balcony;
  return (
    into > -t.spec.out - margin &&
    into < t.spec.back &&
    along > x0 - margin &&
    along < x1 + margin
  );
}

/** Whether a point of the block model belongs to this terrace, seen from its door. */
export function ofTerrace(t: Terrace, x: number, y: number, z: number) {
  if (y < t.base - 0.45 || y > t.base + t.spec.height + 0.02) return false;
  const [a] = t.spec.edge,
    d = axis(t.spec),
    dx = x - a[0],
    dz = z - a[1];
  const along = dx * d[0] + dz * d[1],
    into = -(dx * t.outward[0] + dz * t.outward[1]);
  return (
    into > -t.spec.out - 0.1 &&
    into < t.spec.back + 0.02 &&
    along > t.balcony[0] - 0.1 &&
    along < t.balcony[1] + 0.1
  );
}

/** Floor, low walls, columns and back wall that people walk on and against. */
export function terraceColliders(
  t: Terrace,
  building: string,
): StaticCollider[] {
  const { spec, base, balcony } = t,
    d = axis(spec),
    [a, b] = spec.recess,
    [p, q] = balcony,
    { back, out } = spec,
    top = spec.height,
    half = spec.width / 2;
  const boxes: [number, number, number, number, number, number][] = [
    // Floor of the balcony and of the recess, up to the passage.
    [p, q, -out, 0, -0.3, 0],
    [a - WALL, b + WALL, 0, back + 0.4, -0.3, 0],
    // What covers it.
    [p, q, -out, 0, top, top + WALL],
    [a - WALL, b + WALL, 0, back + WALL, top, top + WALL],
    // Facade beside the recess, its two sides and its back wall with the way in.
    [p - 0.4, a, -FACADE, 0.1, 0, top],
    [b, q + 0.4, -FACADE, 0.1, 0, top],
    [a - WALL, a, 0, back, 0, top],
    [b, b + WALL, 0, back, 0, top],
    [a - WALL, spec.door - half, back, back + WALL, 0, top],
    [spec.door + half, b + WALL, back, back + WALL, 0, top],
    // Low wall and rail.
    [p, p + PARAPET, -out, -FACADE, 0, spec.parapet],
    [q - PARAPET, q, -out, -FACADE, 0, spec.parapet],
    [p, q, -out, -out + PARAPET, 0, spec.parapet],
    ...spec.columns.map(
      (x): [number, number, number, number, number, number] => [
        x - spec.column[0] / 2,
        x + spec.column[0] / 2,
        back - spec.column[1],
        back,
        0,
        top,
      ],
    ),
    ...spec.pots.map(
      ([x, y]): [number, number, number, number, number, number] => [
        x - 0.2,
        x + 0.2,
        y - 0.2,
        y + 0.2,
        0,
        1,
      ],
    ),
  ];
  return boxes.map(([x0, x1, y0, y1, h0, h1], i) => {
    const c = onFacade(t, (x0 + x1) / 2, (y0 + y1) / 2);
    return {
      kind: 'box',
      id: `interior:${building}:terrace:${t.floorId}:${i}`,
      center: [c[0], base + (h0 + h1) / 2, c[1]],
      halfExtents: [(x1 - x0) / 2, (h1 - h0) / 2, (y1 - y0) / 2],
      rotationY: Math.atan2(-d[1], d[0]),
    };
  });
}
