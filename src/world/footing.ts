import groundJson from '../../data/details/ground.json';
import outdoorJson from '../../data/details/outdoor.json';
import { pointInPolygon } from '../systems/campus-geometry';
import { insideInterior } from '../systems/interior';
import type { InteriorLayout } from '../systems/interior';
import type { Vec3 } from '../systems/npc';
import type { Vec2 } from '../types/campus';
import { loadedCampus } from './campus';
import { HARD, type GroundMap } from './ground-map';
import { interiorLayouts, outdoorBaseAt } from './interiors';
import type { OutdoorData } from './outdoor';

// People walk on the walking map, which lies some centimetres above the ground and
// goes over steps like a loose carpet. Outdoors they are drawn on the ground itself:
// the walkable tops of outdoor.json, which physics uses too, and the bare ground.
// Everything is looked up in a table; no rays.

const { walk } = outdoorJson as unknown as OutdoorData;
/** Physics has bare ground at one height; the paving on it is drawn 5 to 9 cm higher (8 to 10 in the lower garden), soil 0 to 5. */
const PAVING = 0.07,
  GARDEN_PAVING = 0.085,
  SOIL = 0.04;
/** Side of a square of the table (m). */
const CELL = 3;

let table: Map<number, OutdoorData['walk']> | undefined;
const key = (i: number, j: number) => (i + 500) * 1000 + j + 500;
function tops(): Map<number, OutdoorData['walk']> {
  if (table) return table;
  table = new Map();
  for (const top of walk) {
    const [i0, i1, j0, j1] = [0, 0, 1, 1].map((axis, k) =>
      Math.floor(
        Math[k % 2 ? 'max' : 'min'](...top.polygon.map((p) => p[axis]!)) / CELL,
      ),
    ) as [number, number, number, number];
    for (let i = i0; i <= i1; i += 1)
      for (let j = j0; j <= j1; j += 1) {
        const list = table.get(key(i, j));
        if (list) list.push(top);
        else table.set(key(i, j), [top]);
      }
  }
  return table;
}

const map = groundJson as GroundMap;
let squares: Uint8Array | undefined;
/** 1 for every square of paving; the run lengths of the file are unpacked once. */
function unpack(): Uint8Array {
  const out = new Uint8Array(map.width * map.rows.length).fill(1);
  map.rows.forEach((row, r) => {
    let at = r * map.width;
    row.forEach((n, i) => {
      if (i % 3 !== HARD) out.fill(0, at, at + n);
      at += n;
    });
  });
  return out;
}
function hard(x: number, z: number): boolean {
  const c = Math.floor((x - map.origin[0]) / map.cell),
    r = Math.floor((z - map.origin[1]) / map.cell);
  if (c < 0 || r < 0 || c >= map.width || r >= map.rows.length) return true;
  return (squares ??= unpack())[r * map.width + c] === 1;
}
/** The map of paving has squares of 30 cm: its edge may lie half a square farther out. */
const paved = (x: number, z: number) =>
  hard(x, z) ||
  hard(x - 0.15, z) ||
  hard(x + 0.15, z) ||
  hard(x, z - 0.15) ||
  hard(x, z + 0.15);

/** Height of the ground outdoors as it is drawn: step, terrace, lawn, ramp, paving or soil. */
export function drawnGroundAt(x: number, z: number): number {
  const at: Vec2 = [x, z];
  const base = outdoorBaseAt(x, z);
  let y = base + (!paved(x, z) ? SOIL : base < 0 ? GARDEN_PAVING : PAVING);
  for (const top of tops().get(
    key(Math.floor(x / CELL), Math.floor(z / CELL)),
  ) ?? [])
    if (top.y > y && pointInPolygon(at, top.polygon)) y = top.y;
  return y;
}

/** People use the same ways all day: heights are kept by squares of 3 cm. */
const FINE = 0.03,
  KEPT = 60_000;
const kept = new Map<number, number>();
function keptGroundAt(x: number, z: number): number {
  const i = Math.round(x / FINE),
    j = Math.round(z / FINE),
    k = (i + 50_000) * 100_000 + j + 50_000;
  let y = kept.get(k);
  if (y === undefined) {
    if (kept.size >= KEPT) kept.clear();
    kept.set(k, (y = drawnGroundAt(i * FINE, j * FINE)));
  }
  return y;
}

/** Half the length of a foot and the step it takes (m): over an edge the height changes along this way. */
export const REACH = 0.15;
const SAMPLES = 7;
const heights = new Float64Array(SAMPLES + 2);
/** Nobody treads into a gap a centimetre wide between two steps. */
const closed = (i: number) =>
  Math.max(heights[i]!, Math.min(heights[i - 1]!, heights[i + 1]!));
/** Ground farther than this from the walking map is another level (m). */
const SAME = 0.5;
/** More than a step beside the feet is the edge of a terrace or a wall (m). */
const STEP = 0.3;

/** Height of the feet outdoors for somebody at a point of the walking map; undefined indoors and where no ground is near. */
export function footingAt(
  [x, y, z]: Readonly<Vec3>,
  yaw: number,
): number | undefined {
  const at: Vec2 = [x, z];
  if (interiorLayouts(loadedCampus.campus).some((l) => insideInterior(l, at)))
    return undefined;
  const dx = -Math.sin(yaw),
    dz = -Math.cos(yaw);
  // One more at each end, for the narrow gaps.
  for (let i = -1; i <= SAMPLES; i += 1) {
    const along = REACH * ((2 * i) / (SAMPLES - 1) - 1);
    heights[i + 1] = keptGroundAt(x + dx * along, z + dz * along);
  }
  const middle = closed((SAMPLES + 1) / 2);
  if (Math.abs(middle - y) > SAME) return undefined;
  let sum = 0,
    count = 0;
  for (let i = 1; i <= SAMPLES; i += 1) {
    const h = closed(i);
    if (Math.abs(h - middle) > STEP) continue;
    sum += h;
    count += 1;
  }
  return sum / count;
}

/** Steps of the straight stairs are about this high; the walking ramp goes through their middle. */
const RISER = 0.165;
interface Round {
  layout: InteriorLayout;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
let rounds: Round[] | undefined;
/** Blocks with rooms and a box around each: most places are in none of them. */
function blocks(): Round[] {
  return (rounds ??= interiorLayouts(loadedCampus.campus).map((layout) => {
    const { frame } = layout,
      box: Round = { layout, x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };
    // Doors and passages stick out of the walls.
    const { u0, u1, v0, v1 } = layout.interior;
    for (const u of [u0 - 6, u1 + 6])
      for (const v of [v0 - 6, v1 + 6]) {
        const x = frame.origin[0] + u * frame.u[0] + v * frame.v[0],
          z = frame.origin[1] + u * frame.u[1] + v * frame.v[1];
        box.x0 = Math.min(box.x0, x);
        box.x1 = Math.max(box.x1, x);
        box.z0 = Math.min(box.z0, z);
        box.z1 = Math.max(box.z1, z);
      }
    return box;
  }));
}
const spot: Vec2 = [0, 0];

/**
 * Where one foot of somebody at height `y` stands: outdoors the drawn ground,
 * indoors the steps of the straight stairs. Undefined: as high as the person.
 */
export function soleAt(x: number, z: number, y: number): number | undefined {
  for (const b of blocks()) {
    if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
    const { frame, ramps } = b.layout;
    const dx = x - frame.origin[0],
      dz = z - frame.origin[1];
    const u = dx * frame.u[0] + dz * frame.u[1],
      v = dx * frame.v[0] + dz * frame.v[1];
    // Flights lie over one another: the one at the height of the person.
    let best: number | undefined;
    for (const { rect, y0, y1 } of ramps) {
      if (v < rect.v0 || v > rect.v1 || u < rect.u0 || u > rect.u1) continue;
      const n = Math.round((y1 - y0) / RISER);
      const i = Math.floor(((u - rect.u0) / (rect.u1 - rect.u0)) * n + 0.5);
      const top = y0 + (Math.min(i, n) / n) * (y1 - y0);
      if (Math.abs(top - y) < Math.abs((best ?? y + SAME) - y)) best = top;
    }
    if (best !== undefined) return best;
    spot[0] = x;
    spot[1] = z;
    if (insideInterior(b.layout, spot)) return undefined;
  }
  const ground = keptGroundAt(x, z);
  return Math.abs(ground - y) > STEP ? undefined : ground;
}

/** From the walking map to the ground and back, at a door or a seat (s). */
const CHANGE = 0.3;

/** How far one person is drawn below (or above) the walking map. */
export class Footing {
  private at: Readonly<Vec3> | undefined;
  private yaw = 0;
  private outside = false;
  private offset = 0;
  private share: number | undefined;

  /** `free`: not on a seat, which has a height of its own. */
  update(at: Readonly<Vec3>, yaw: number, free: boolean, dt: number): number {
    const last = this.at;
    // Whoever stands still costs nothing.
    if (
      !last ||
      last[0] !== at[0] ||
      last[1] !== at[1] ||
      last[2] !== at[2] ||
      Math.abs(yaw - this.yaw) > 0.02
    ) {
      const ground = footingAt(at, yaw);
      this.outside = ground !== undefined;
      if (ground !== undefined) this.offset = ground - at[1];
      this.at = at;
      this.yaw = yaw;
    }
    const goal = free && this.outside ? 1 : 0;
    this.share ??= goal;
    const step = dt / CHANGE;
    this.share += Math.min(step, Math.max(-step, goal - this.share));
    return this.offset * this.share;
  }
}
