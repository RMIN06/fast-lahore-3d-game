import type { Dice, Face, P3, Plane } from './solid';
import {
  box,
  cellOf,
  cornersOf,
  cross,
  cut,
  dice,
  dot,
  Look,
  unit,
} from './solid';

// Takes the block apart, in its own coordinates: x along the long side, z across,
// y up. The outside comes from the model of the block, cut along storeys and bays
// and then into shards; walls get a thickness with brick inside. Floors, columns
// and inner walls are made here from the plan of the rooms. Runs in the worker.

/** One material of the outside, in the coordinates of the block. */
export interface Skin {
  name: string;
  position: Float32Array;
  normal: Float32Array;
  uv: Float32Array;
  /** Three numbers for each corner. */
  color?: Float32Array | undefined;
  index: Uint32Array;
}
/** What the pieces must know about the block. */
export interface Plan {
  /** The rooms: x0, x1, z0, z1. */
  room: readonly [number, number, number, number];
  /** Floors from the ground floor up; the last one is the roof. */
  levels: readonly number[];
  /** Holes in the floors: x0, x1, z0, z1. */
  voids: readonly (readonly [number, number, number, number])[];
}

export type Kind = 'skin' | 'slab' | 'column' | 'wall';
/** Pieces that begin as one and break when they hit something. */
export interface Lump {
  kind: Kind;
  /** 0 ground floor, 1 … ; the parapet and the roof have the highest. */
  storey: number;
  leaves: number[];
}
export interface Leaf {
  lump: number;
  kind: Kind;
  center: P3;
  half: P3;
  /** Corners for the falling, where a box would be wrong. */
  hull?: Float32Array;
}
export interface Batch {
  name: string;
  position: Float32Array;
  /** Four numbers each, 1 = 127. */
  normal: Int8Array;
  uv?: Float32Array | undefined;
  color?: Float32Array | undefined;
  /** Colour (square root of it) and `Look` x 40 of each corner, for broken faces. */
  paint?: Uint8Array | undefined;
  /** Which leaf a corner belongs to. */
  leaf: Float32Array;
  index: Uint32Array;
}
export interface Pieces {
  /** Number 0 never moves: plinth, steps and what stands before the walls. */
  leaves: Leaf[];
  lumps: Lump[];
  batches: Batch[];
  /** Middles of the glass, for shards. */
  panes: Float32Array;
}

/** Wall thickness (m). */
const THICK = 0.24;
/** Skins that are walls and get a back. */
const WALLS = new Set(['wall_f', 'brick_f']);
const GLASS = new Set(['glass_green', 'window', 'glass_lit', 'door']);
/** Dark boxes behind doors: not needed any more. */
const DROPPED = /^doorway/;
/** Bays (m), about. */
const BAY = 6;
/** Lower than this nothing breaks: the plinth. */
const HAIR = 0.012;

const PAINTS: readonly P3[] = [
  [0.7, 0.66, 0.55],
  [0.62, 0.68, 0.6],
  [0.72, 0.7, 0.66],
  [0.55, 0.63, 0.66],
  [0.72, 0.62, 0.48],
];
const CONCRETE: P3 = [0.42, 0.4, 0.37];
const BRICK: P3 = [0.42, 0.17, 0.1];
const FLOOR: P3 = [0.5, 0.47, 0.42];
const RUST: P3 = [0.2, 0.1, 0.06];

/** Along the axes, the diagonals of the faces and of the box. */
const DIRECTIONS: readonly P3[] = [-1, 0, 1].flatMap((x) =>
  [-1, 0, 1].flatMap((y) =>
    [-1, 0, 1].flatMap((z): P3[] => (x || y || z ? [[x, y, z]] : [])),
  ),
);
/** A finger's width smaller, or neighbours push each other away. */
const smaller = (points: readonly P3[], center: P3, half: P3): Float32Array =>
  new Float32Array(
    points.flatMap((p) =>
      p.map((v, a) => (v - center[a]!) * (1 - 0.05 / Math.max(0.1, half[a]!))),
    ),
  );

/** A growing batch. */
class Pen {
  readonly p: number[] = [];
  readonly n: number[] = [];
  readonly t: number[] = [];
  readonly c: number[] = [];
  readonly l: number[] = [];
  readonly k: number[] = [];
  readonly i: number[] = [];
  constructor(
    readonly name: string,
    readonly rubble: boolean,
    readonly colored: boolean,
  ) {}
  face(points: readonly P3[], n: P3, look: Look, c: P3, leaf: number) {
    const from = this.k.length;
    for (const p of points) {
      this.p.push(...p);
      this.n.push(...n);
      this.c.push(...c);
      this.l.push(look);
      this.k.push(leaf);
    }
    for (let i = 2; i < points.length; i += 1)
      this.i.push(from, from + i - 1, from + i);
  }
  /** A cut triangle of the outside: rows of place, normal, picture, colour. */
  skin(points: readonly Row[], leaf: number) {
    const from = this.k.length;
    for (const r of points) {
      this.p.push(r[0]!, r[1]!, r[2]!);
      this.n.push(r[3]!, r[4]!, r[5]!);
      this.t.push(r[6]!, r[7]!);
      if (this.colored) this.c.push(r[8]!, r[9]!, r[10]!);
      this.k.push(leaf);
    }
    for (let i = 2; i < points.length; i += 1)
      this.i.push(from, from + i - 1, from + i);
  }
  batch(): Batch {
    const n = this.k.length,
      normal = new Int8Array(n * 4),
      paint = this.rubble ? new Uint8Array(n * 4) : undefined;
    for (let i = 0; i < n; i += 1) {
      for (let a = 0; a < 3; a += 1) {
        normal[i * 4 + a] = Math.round(this.n[i * 3 + a]! * 127);
        if (paint)
          paint[i * 4 + a] = Math.round(Math.sqrt(this.c[i * 3 + a]!) * 255);
      }
      if (paint) paint[i * 4 + 3] = this.l[i]! * 40;
    }
    return {
      name: this.name,
      position: new Float32Array(this.p),
      normal,
      ...(paint ? { paint } : { uv: new Float32Array(this.t) }),
      ...(this.colored && !this.rubble
        ? { color: new Float32Array(this.c) }
        : {}),
      leaf: new Float32Array(this.k),
      index: new Uint32Array(this.i),
    };
  }
}

type Row = readonly number[];
/** Keeps the part of a polygon where n · p <= d. */
function clip(poly: readonly Row[], n: P3, d: number): Row[] {
  const out: Row[] = [];
  let before = poly[poly.length - 1]!,
    db = before[0]! * n[0] + before[1]! * n[1] + before[2]! * n[2] - d;
  for (const row of poly) {
    const da = row[0]! * n[0] + row[1]! * n[1] + row[2]! * n[2] - d;
    if (da <= 0 !== db <= 0) {
      const t = db / (db - da);
      out.push(row.map((v, i) => before[i]! + (v - before[i]!) * t));
    }
    if (da <= 0) out.push(row);
    before = row;
    db = da;
  }
  return out;
}
const at = (r: Row): P3 => [r[0]!, r[1]!, r[2]!];

/** A piece of glass: its plane, and the planes along its edges. */
interface Hole {
  n: P3;
  d: number;
  edges: Plane[];
  low: P3;
  high: P3;
}
/** How deep behind the glass the model closes the wall (m). */
const BEHIND = 1.1;
/** All glass; the model has a plain wall behind it, and there the wall must be open. */
function holesOf(skins: readonly Skin[]): Hole[] {
  const out: Hole[] = [];
  for (const s of skins) {
    if (!GLASS.has(s.name)) continue;
    for (let t = 0; t < s.index.length; t += 3) {
      const p = [0, 1, 2].map((k): P3 => {
        const i = s.index[t + k]! * 3;
        return [s.position[i]!, s.position[i + 1]!, s.position[i + 2]!];
      });
      const [a, b, c] = p as [P3, P3, P3];
      const n = unit(
        cross(
          [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
          [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
        ),
      );
      if (!Number.isFinite(n[0])) continue;
      const edges = p.map((q, k): Plane => {
        const e = p[(k + 1) % 3]!,
          side = unit(cross([e[0] - q[0], e[1] - q[1], e[2] - q[2]], n));
        return { n: side, d: dot(side, q) + 0.02 };
      });
      const low = [0, 1, 2].map(
          (k) =>
            Math.min(...p.map((q) => q[k]!)) - BEHIND * Math.abs(n[k]!) - 0.02,
        ) as [number, number, number],
        high = [0, 1, 2].map(
          (k) =>
            Math.max(...p.map((q) => q[k]!)) + BEHIND * Math.abs(n[k]!) + 0.02,
        ) as [number, number, number];
      out.push({ n, d: dot(n, a), edges, low, high });
    }
  }
  return out;
}
/** A triangle of the wall without the parts that lie behind glass. */
function open(tri: Row[], n: P3, holes: readonly Hole[]): Row[][] {
  let parts = [tri];
  const low = [0, 1, 2].map((a) => Math.min(...tri.map((p) => p[a]!))),
    high = [0, 1, 2].map((a) => Math.max(...tri.map((p) => p[a]!)));
  for (const h of holes) {
    if (dot(h.n, n) < 0.97) continue;
    if ([0, 1, 2].some((a) => h.low[a]! > high[a]! || h.high[a]! < low[a]!))
      continue;
    const deep = h.d - dot(h.n, at(tri[0]!));
    if (deep < 0.01 || deep > BEHIND) continue;
    const left: Row[][] = [];
    for (const part of parts) {
      let rest: Row[] = part;
      const outside: Row[][] = [];
      for (const e of h.edges) {
        const off = clip(rest, [-e.n[0], -e.n[1], -e.n[2]], -e.d);
        rest = clip(rest, e.n, e.d);
        if (off.length > 2) outside.push(off);
        if (rest.length < 3) break;
      }
      // Not touched at all: it stays in one piece.
      if (rest.length < 3) left.push(part);
      else left.push(...outside);
    }
    parts = left;
  }
  return parts;
}

interface Cell {
  lump: number;
  leaves: { id: number; planes: Plane[] }[];
}

export function takeApart(skins: readonly Skin[], plan: Plan): Pieces {
  const r = dice(90125);
  const leaves: Leaf[] = [
    { lump: -1, kind: 'skin', center: [0, 0, 0], half: [0, 0, 0] },
  ];
  const lumps: Lump[] = [];
  const pens = new Map<string, Pen>();
  const rubble = new Pen('rubble', true, true);
  const panes: number[] = [];
  const [x0, x1, z0, z1] = plan.room;
  const nx = Math.round((x1 - x0) / BAY),
    nz = Math.round((z1 - z0) / BAY),
    dx = (x1 - x0) / nx,
    dz = (z1 - z0) / nz;
  const base = plan.levels[0]!,
    top = plan.levels.length - 1;
  // Lines of the cuts. The outermost cells reach as far as anything is built.
  const cutsX = Array.from({ length: nx + 1 }, (_, i) =>
    i === 0 ? -99 : i === nx ? 199 : x0 + i * dx,
  );
  const cutsZ = Array.from({ length: nz + 1 }, (_, i) =>
    i === 0 ? -199 : i === nz ? 99 : z0 + i * dz,
  );
  const cutsY = [...plan.levels.map((y, i) => (i ? y - 0.15 : y)), 99];

  // ---- the outside
  const cells = new Map<string, Cell>();
  const cellAt = (i: number, s: number, k: number): Cell => {
    const key = `${i},${s},${k}`,
      old = cells.get(key);
    if (old) return old;
    const lump = lumps.length;
    lumps.push({ kind: 'skin', storey: s, leaves: [] });
    // Seeds near the walls the cell has, so that each gets its own shards.
    const ax = x0 + i * dx,
      az = z0 + k * dz,
      y = cutsY[s]!,
      h = s === top ? 4 : cutsY[s + 1]! - y;
    const seeds: P3[] = [];
    const sides = [i === 0, i === nx - 1, k === 0, k === nz - 1];
    const n = sides.filter(Boolean).length;
    const many = s === top ? 3 : n > 1 ? 4 : 5;
    sides.forEach((on, side) => {
      if (!on) return;
      for (let q = 0; q < many; q += 1) {
        // Spread along the wall and up, not in heaps.
        const along = (q + 0.15 + 0.7 * r()) / many,
          up = ((q * 2 + 1) % many) / many + (r() * 0.9) / many;
        seeds.push(
          side < 2
            ? [side ? ax + dx : ax, y + up * h, az + along * dz]
            : [ax + along * dx, y + up * h, side === 3 ? az + dz : az],
        );
      }
    });
    if (!seeds.length)
      for (let q = 0; q < 2; q += 1)
        seeds.push([ax + r() * dx, y + r() * h, az + r() * dz]);
    const cell: Cell = {
      lump,
      leaves: seeds.map((_, q) => {
        const id = leaves.length;
        leaves.push({ lump, kind: 'skin', center: [0, 0, 0], half: [0, 0, 0] });
        lumps[lump]!.leaves.push(id);
        return { id, planes: cellOf(seeds, q) };
      }),
    };
    cells.set(key, cell);
    return cell;
  };
  const bounds = new Map<number, number[]>();
  /** Farthest points of every outside shard, for its hull. */
  const reach = new Map<number, { far: number[]; at: P3[] }>();
  const grow = (id: number, p: readonly number[]) => {
    let b = bounds.get(id);
    if (!b) bounds.set(id, (b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]));
    for (let a = 0; a < 3; a += 1) {
      b[a] = Math.min(b[a]!, p[a]!);
      b[a + 3] = Math.max(b[a + 3]!, p[a]!);
    }
    if (leaves[id]?.kind !== 'skin') return;
    let h = reach.get(id);
    if (!h) reach.set(id, (h = { far: DIRECTIONS.map(() => -1e9), at: [] }));
    for (let q = 0; q < DIRECTIONS.length; q += 1) {
      const n = DIRECTIONS[q]!,
        v = n[0] * p[0]! + n[1] * p[1]! + n[2] * p[2]!;
      if (v > h.far[q]!) {
        h.far[q] = v;
        h.at[q] = [p[0]!, p[1]!, p[2]!];
      }
    }
  };
  /** Outlines of the walls in each leaf, to give them a back. */
  const walls = new Map<number, { points: P3[]; n: P3 }[]>();
  const slot = (cuts: readonly number[], v: number) => {
    let i = 0;
    while (i < cuts.length - 2 && v > cuts[i + 1]!) i += 1;
    return i;
  };
  const holes = holesOf(skins);
  for (const s of skins) {
    if (DROPPED.test(s.name)) continue;
    const pen = new Pen(s.name, false, Boolean(s.color));
    pens.set(s.name, pen);
    const row = (i: number): Row => [
      s.position[i * 3]!,
      s.position[i * 3 + 1]!,
      s.position[i * 3 + 2]!,
      s.normal[i * 3]!,
      s.normal[i * 3 + 1]!,
      s.normal[i * 3 + 2]!,
      s.uv[i * 2]!,
      s.uv[i * 2 + 1]!,
      ...(s.color
        ? [s.color[i * 3]!, s.color[i * 3 + 1]!, s.color[i * 3 + 2]!]
        : []),
    ];
    for (let t = 0; t < s.index.length; t += 3) {
      const whole = [0, 1, 2].map((k) => row(s.index[t + k]!));
      const flat = unit(
        cross(
          [
            whole[1]![0]! - whole[0]![0]!,
            whole[1]![1]! - whole[0]![1]!,
            whole[1]![2]! - whole[0]![2]!,
          ],
          [
            whole[2]![0]! - whole[0]![0]!,
            whole[2]![1]! - whole[0]![1]!,
            whole[2]![2]! - whole[0]![2]!,
          ],
        ),
      );
      for (const tri of WALLS.has(s.name) && Number.isFinite(flat[0])
        ? open(whole, flat, holes)
        : [whole]) {
        const least = (a: number) => Math.min(...tri.map((p) => p[a]!)),
          most = (a: number) => Math.max(...tri.map((p) => p[a]!));
        const outside =
          most(0) < x0 - 2.2 ||
          least(0) > x1 + 3.2 ||
          most(2) < z0 - 3 ||
          least(2) > z1 + 2.2;
        // Plinth, steps, ramps and their rails stay where they are.
        if (
          s.name === 'marble' ||
          most(1) <= base + 0.02 ||
          (outside && most(1) < base + 1.6)
        ) {
          pen.skin(tri, 0);
          continue;
        }
        if (!Number.isFinite(flat[0])) continue;
        const lows = clip(tri, [0, 1, 0], base);
        if (lows.length > 2) pen.skin(lows, 0);
        for (
          let ky = slot(cutsY, Math.max(base, least(1)));
          ky <= slot(cutsY, most(1));
          ky += 1
        ) {
          let a =
            least(1) < cutsY[ky]! ? clip(tri, [0, -1, 0], -cutsY[ky]!) : tri;
          if (a.length > 2 && most(1) > cutsY[ky + 1]!)
            a = clip(a, [0, 1, 0], cutsY[ky + 1]!);
          if (a.length < 3) continue;
          for (
            let kx = slot(cutsX, least(0));
            kx <= slot(cutsX, most(0));
            kx += 1
          ) {
            let b =
              least(0) < cutsX[kx]! ? clip(a, [-1, 0, 0], -cutsX[kx]!) : a;
            if (b.length > 2 && most(0) > cutsX[kx + 1]!)
              b = clip(b, [1, 0, 0], cutsX[kx + 1]!);
            if (b.length < 3) continue;
            for (
              let kz = slot(cutsZ, least(2));
              kz <= slot(cutsZ, most(2));
              kz += 1
            ) {
              let c =
                least(2) < cutsZ[kz]! ? clip(b, [0, 0, -1], -cutsZ[kz]!) : b;
              if (c.length > 2 && most(2) > cutsZ[kz + 1]!)
                c = clip(c, [0, 0, 1], cutsZ[kz + 1]!);
              if (c.length < 3) continue;
              for (const leaf of cellAt(kx, ky, kz).leaves) {
                let d: Row[] = c as Row[];
                for (const { n, d: far } of leaf.planes) {
                  d = clip(d, n, far);
                  if (d.length < 3) break;
                }
                if (d.length < 3) continue;
                const points = d.map(at);
                // Slivers are only work.
                const size = points.reduce<P3>(
                  (sum, p, q) => {
                    const m = cross(
                      [
                        p[0] - points[0]![0],
                        p[1] - points[0]![1],
                        p[2] - points[0]![2],
                      ],
                      [
                        (points[q + 1] ?? p)[0] - points[0]![0],
                        (points[q + 1] ?? p)[1] - points[0]![1],
                        (points[q + 1] ?? p)[2] - points[0]![2],
                      ],
                    );
                    return [sum[0] + m[0], sum[1] + m[1], sum[2] + m[2]];
                  },
                  [0, 0, 0],
                );
                if (Math.hypot(...size) < 0.0016) continue;
                pen.skin(d, leaf.id);
                if (WALLS.has(s.name) || GLASS.has(s.name))
                  points.forEach((p) => grow(leaf.id, p));
                if (WALLS.has(s.name)) {
                  // Mouldings a hand wide need no back.
                  if (Math.hypot(...size) > 0.12) {
                    const list = walls.get(leaf.id) ?? [];
                    list.push({ points, n: flat });
                    walls.set(leaf.id, list);
                  }
                }
                if (GLASS.has(s.name) && s.name !== 'door') {
                  const m = points.reduce<number[]>(
                    (sum, p) => sum.map((v, q) => v + p[q]! / points.length),
                    [0, 0, 0],
                  );
                  panes.push(...m, leaf.id, Math.hypot(...size) / 2, ...flat);
                }
              }
            }
          }
        }
      }
    }
  }
  // Backs and broken edges of the walls.
  for (const [id, polys] of walls) {
    const paint = PAINTS[(id * 7) % PAINTS.length]!;
    const edges = new Map<string, { a: P3; b: P3; n: P3; count: number }>();
    const key = (p: P3) => p.map((v) => Math.round(v / HAIR)).join();
    for (const { points, n } of polys) {
      const back = points
        .map((p): P3 => [
          p[0] - n[0] * THICK,
          p[1] - n[1] * THICK,
          p[2] - n[2] * THICK,
        ])
        .reverse();
      back.forEach((p) => grow(id, p));
      rubble.face(back, [-n[0], -n[1], -n[2]], Look.Plaster, paint, id);
      points.forEach((a, i) => {
        const b = points[(i + 1) % points.length]!,
          ka = key(a),
          kb = key(b);
        if (
          ka === kb ||
          Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) < 0.07
        )
          return;
        const k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`,
          old = edges.get(k);
        if (old && dot(old.n, n) > 0.5) old.count += 1;
        else if (!old) edges.set(k, { a, b, n, count: 1 });
      });
    }
    for (const { a, b, n, count } of edges.values()) {
      if (count > 1) continue;
      const side = unit(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], n));
      const a2: P3 = [
          a[0] - n[0] * THICK,
          a[1] - n[1] * THICK,
          a[2] - n[2] * THICK,
        ],
        b2: P3 = [
          b[0] - n[0] * THICK,
          b[1] - n[1] * THICK,
          b[2] - n[2] * THICK,
        ];
      rubble.face([b, a, a2, b2], side, Look.Brick, BRICK, id);
    }
  }
  for (const [id, b] of bounds) {
    const leaf = leaves[id]!;
    leaf.center = [
      (b[0]! + b[3]!) / 2,
      (b[1]! + b[4]!) / 2,
      (b[2]! + b[5]!) / 2,
    ];
    leaf.half = [(b[3]! - b[0]!) / 2, (b[4]! - b[1]!) / 2, (b[5]! - b[2]!) / 2];
    leaf.hull = smaller(reach.get(id)!.at, leaf.center, leaf.half);
  }

  // ---- floors, columns and inner walls
  // The ground floor stays, and nobody looks down into the garage.
  for (const f of box(
    [x0 - 0.55, base - 1.4, z0 - 0.55],
    [x1 + 0.55, base - 0.01, z1 + 0.55],
    [Look.Floor, FLOOR],
    [Look.Raw, CONCRETE],
    [Look.Raw, CONCRETE],
  ))
    rubble.face(f.points, f.n, f.look, f.color, 0);
  const inVoid = (x: number, z: number) =>
    plan.voids.some(([a, b, c, d]) => x > a && x < b && z > c && z < d);
  const solid = (
    kind: Kind,
    storey: number,
    body: Face[],
    seeds: P3[],
    raw: readonly [Look, P3],
    steel: number,
  ) => {
    const lump: Lump = { kind, storey, leaves: [] };
    const number = lumps.length;
    seeds.forEach((_, q) => {
      let part = body;
      for (const plane of cellOf(seeds, q)) {
        part = cut(part, plane, raw[0], raw[1]);
        if (!part.length) return;
      }
      const corners = cornersOf(part);
      if (corners.length < 4) return;
      const id = leaves.length;
      for (const f of part) {
        rubble.face(f.points, f.n, f.look, f.color, id);
        if (f.look === Look.Raw && steel > 0) bars(f, id, steel, r, rubble);
      }
      corners.forEach((p) => grow(id, p));
      const b = bounds.get(id)!;
      const center: P3 = [
        (b[0]! + b[3]!) / 2,
        (b[1]! + b[4]!) / 2,
        (b[2]! + b[5]!) / 2,
      ];
      leaves.push({
        lump: number,
        kind,
        center,
        half: [(b[3]! - b[0]!) / 2, (b[4]! - b[1]!) / 2, (b[5]! - b[2]!) / 2],
        hull: smaller(corners, center, [
          (b[3]! - b[0]!) / 2,
          (b[4]! - b[1]!) / 2,
          (b[5]! - b[2]!) / 2,
        ]),
      });
      lump.leaves.push(id);
    });
    if (lump.leaves.length) lumps.push(lump);
  };
  const spread = (a: P3, b: P3, n: number): P3[] =>
    Array.from({ length: n }, (_, q) => {
      const long = b[0] - a[0] > b[2] - a[2];
      const s = (q + 0.2 + 0.6 * r()) / n,
        w = 0.15 + 0.7 * r();
      return [
        a[0] + (b[0] - a[0]) * (long ? s : w),
        (a[1] + b[1]) / 2 + (r() - 0.5) * 0.25,
        a[2] + (b[2] - a[2]) * (long ? w : s),
      ];
    });
  const g = 0.03;
  for (let s = 1; s < plan.levels.length; s += 1) {
    const y = plan.levels[s]!;
    for (let i = 0; i < nx; i += 1)
      for (let k = 0; k < nz; k += 1) {
        const ax = x0 + i * dx,
          az = z0 + k * dz;
        if (s < top && inVoid(ax + dx / 2, az + dz / 2)) continue;
        const a: P3 = [ax + g, y - 0.3, az + g],
          b: P3 = [ax + dx - g, y, az + dz - g];
        const raw = [Look.Raw, CONCRETE] as const;
        solid(
          'slab',
          s,
          box(
            a,
            b,
            s === top ? [Look.Raw, [0.5, 0.48, 0.44]] : [Look.Floor, FLOOR],
            [Look.Plaster, [0.72, 0.71, 0.68]],
            raw,
          ),
          spread(a, b, r() < 0.4 ? 3 : 2),
          raw,
          2,
        );
      }
  }
  for (let s = 0; s < top; s += 1) {
    const y = plan.levels[s]!,
      high = plan.levels[s + 1]! - 0.36;
    for (let i = 0; i <= nx; i += 1)
      for (let k = 0; k <= nz; k += 1) {
        const edgeX = i === 0 || i === nx,
          edgeZ = k === 0 || k === nz;
        const cx = x0 + i * dx + (i === 0 ? 0.6 : i === nx ? -0.6 : 0),
          cz = z0 + k * dz + (k === 0 ? 0.6 : k === nz ? -0.6 : 0);
        if (s && inVoid(cx, cz)) continue;
        const w = 0.27;
        const raw = [Look.Raw, CONCRETE] as const,
          paint = [Look.Plaster, [0.7, 0.68, 0.62]] as const;
        const mid = (y + high) / 2;
        solid(
          'column',
          s,
          box(
            [cx - w, y + 0.03, cz - w],
            [cx + w, high, cz + w],
            raw,
            raw,
            paint,
          ),
          [
            [cx + (r() - 0.5) * 0.4, mid - 0.7 - r() * 0.5, cz],
            [cx, mid + 0.7 + r() * 0.5, cz + (r() - 0.5) * 0.4],
          ],
          raw,
          edgeX && edgeZ ? 4 : 3,
        );
      }
    if (!s) continue;
    // Inner walls along some of the lines.
    for (let i = 0; i < nx; i += 1)
      for (let k = 1; k < nz; k += 1) {
        if (r() > 0.42) continue;
        const ax = x0 + i * dx + 0.4,
          bx = x0 + (i + 1) * dx - 0.4,
          cz = z0 + k * dz;
        if (inVoid((ax + bx) / 2, cz)) continue;
        const paint = PAINTS[Math.floor(r() * PAINTS.length)]!;
        const raw = [Look.Brick, BRICK] as const;
        const a: P3 = [ax, y + 0.04, cz - 0.09],
          b: P3 = [bx, high - 0.04, cz + 0.09];
        solid(
          'wall',
          s,
          box(a, b, raw, raw, [Look.Plaster, paint]),
          [
            [a[0] + 1, a[1] + 0.8 + r(), cz],
            [b[0] - 1 - r(), a[1] + 1.2 + r(), cz],
            [(a[0] + b[0]) / 2 + r(), b[1] - 0.4 * r(), cz],
          ],
          raw,
          0,
        );
      }
  }
  return {
    leaves,
    lumps,
    batches: [...pens.values(), rubble]
      .filter((p) => p.i.length)
      .map((p) => p.batch()),
    panes: new Float32Array(panes),
  };
}

/** Bent reinforcement that sticks out of a broken face. */
function bars(face: Face, id: number, most: number, r: Dice, pen: Pen): void {
  const { points, n } = face;
  const n0 = Math.floor(r() * (most + 0.99));
  for (let q = 0; q < n0; q += 1) {
    const a = points[Math.floor(r() * points.length)]!,
      b = points[Math.floor(r() * points.length)]!,
      c = points[Math.floor(r() * points.length)]!;
    const s = r(),
      t = r() * (1 - s);
    const from: P3 = [
      a[0] + (b[0] - a[0]) * s + (c[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * s + (c[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * s + (c[2] - a[2]) * t,
    ];
    let way = unit([
      n[0] + (r() - 0.5) * 0.5,
      n[1] + (r() - 0.5) * 0.5,
      n[2] + (r() - 0.5) * 0.5,
    ]);
    let p = from;
    const w = 0.014;
    for (let k = 0; k < 2; k += 1) {
      const long = 0.18 + r() * 0.4;
      const e: P3 = [
        p[0] + way[0] * long,
        p[1] + way[1] * long,
        p[2] + way[2] * long,
      ];
      const u = unit(
          cross(way, Math.abs(way[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]),
        ),
        v = cross(way, u);
      const ring = [0, 1, 2].map((m): P3 => {
        const x = Math.cos((m * TAU) / 3) * w,
          y = Math.sin((m * TAU) / 3) * w;
        return [u[0] * x + v[0] * y, u[1] * x + v[1] * y, u[2] * x + v[2] * y];
      });
      for (let m = 0; m < 3; m += 1) {
        const f = ring[m]!,
          h = ring[(m + 1) % 3]!;
        const add = (o: P3, d: P3): P3 => [
          o[0] + d[0],
          o[1] + d[1],
          o[2] + d[2],
        ];
        pen.face(
          [add(p, f), add(p, h), add(e, h), add(e, f)],
          unit([f[0] + h[0], f[1] + h[1], f[2] + h[2]]),
          Look.Steel,
          RUST,
          id,
        );
      }
      p = e;
      way = unit([
        way[0] + (r() - 0.5) * 1.2,
        way[1] + (r() - 0.7) * 1,
        way[2] + (r() - 0.5) * 1.2,
      ]);
    }
  }
}
const TAU = Math.PI * 2;
