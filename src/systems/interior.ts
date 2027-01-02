import type { Building, Campus, Confidence, Vec2 } from '../types/campus';
import { edgeOutward, floorStack, pointInPolygon } from './campus-geometry';
import type { StaticCollider } from './campus-geometry';
import {
  onGrandStair,
  grandStair,
  grandStairParts,
  grandStairSlopes,
  slopeBox,
} from './grand-stair';
import type { GrandStair, GrandStairSpec } from './grand-stair';
import { curvedStair, curveSlopes, onCurve } from './curved-stair';
import type { CurvedStair, CurvedStairSpec } from './curved-stair';
import { corridorWells, middleSlopes, onMiddleFlight } from './corridor-wells';
import type { CorridorWellsSpec, MiddleFlight } from './corridor-wells';
import { terraceColliders, terraceOf } from './terrace';
import type { Terrace, TerraceSpec } from './terrace';

// M7 interior generator (ARCHITECTURE §4): per floor, a corridor spine with
// rooms on its sides, an entrance hall with a stair shaft linking all floors,
// and a vestibule from the main entrance. Pure maths, no rendering.
//
// Exact floor plans do not exist (PRD §7), so every generated position is a
// PLACEHOLDER layout. Room identity (code, name, floor) comes from campus data.

/** Building-local frame: world = origin + u·U + v·V (U along the longest edge). */
export interface Frame {
  origin: Vec2;
  u: Vec2;
  v: Vec2;
}
export interface Rect {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}
export interface RoomLayout {
  spaceId: string;
  code?: string;
  name: string;
  kind: string;
  /** Confidence of the room's existence/floor (from data). */
  confidence: Confidence;
  floorId: string;
  level: number;
  rect: Rect;
  /** Door centre on the corridor side (local). */
  door: { u: number; v: number };
  /** Unit vector (local) from the door into the corridor. */
  doorFacing: { u: number; v: number };
  /** Centre of the room at floor level, world [x, y, z]. */
  anchor: [number, number, number];
  polygon: Vec2[];
  /** Places in it, where the data names them. */
  capacity?: number;
  /** Behind walls on an open floor (the open room itself has none). */
  closed?: true;
  /** No wall between this room and the hall, so it is seen from there. */
  open?: true;
  /** Open and without a glass front: there is nothing a door could hang in. */
  doorless?: true;
  /** A corner of an upstairs hall that `boards` close off; also open and without a door. */
  corner?: true;
  /** From the data: what one sits on in a hall, and the words on its real sign. */
  seating?: NonNullable<Space['seating']>;
  plate?: string;
}
/** Wall segment in local coordinates, from y0 to y1. */
export interface Wall {
  a: [number, number];
  b: [number, number];
  y0: number;
  y1: number;
  thickness: number;
}
export interface Slab {
  rect: Rect;
  /** Top surface height. */
  top: number;
  thickness: number;
}
/** Straight ramp in the stair shaft rising from u0 (y0) to u1 (y1). */
export interface Ramp {
  rect: Rect;
  y0: number;
  y1: number;
  fromFloor: string;
  toFloor: string;
}
export interface FloorLayout {
  floorId: string;
  level: number;
  label: string;
  base: number;
  top: number;
  rooms: RoomLayout[];
  /** Missing on open floors. Left, right, the one that joins them and the `wells` on a `corridor_ring` floor. */
  corridors?: Rect[];
  /**
   * Open floor between two middle rooms of a `corridor_ring`, round a railed opening with a
   * grid; also the last of `corridors`.
   */
  wells?: Rect[];
  /** Open floor between two back rooms of an open hall, up to the end wall. */
  ways?: Rect[];
}
/** An opening in a floor. With `corner` it has eight sides: that much is cut off along both edges of each corner (m). */
export interface Opening extends Rect {
  corner?: number;
  /** The cut corners are quarter circles, so a long opening has round ends. */
  round?: true;
  /** A white grid lies in it just below the floor. */
  grid?: true;
}
/** A quarter circle from `from` degrees on, as points. */
const ARC_STEPS = 5;
const arc = (u: number, v: number, r: number, from: number) =>
  Array.from({ length: ARC_STEPS + 1 }, (_, i): [number, number] => {
    const a = ((from + (90 * i) / ARC_STEPS) * Math.PI) / 180;
    return [u + Math.cos(a) * r, v + Math.sin(a) * r];
  });
/** The outline of an opening, once round: four corners, or eight. */
export function outlineOf(o: Opening): [number, number][] {
  const { u0, u1, v0, v1, corner: c = 0 } = o;
  if (o.round)
    return (
      (
        [
          [u1 - c, v0 + c, -90],
          [u1 - c, v1 - c, 0],
          [u0 + c, v1 - c, 90],
          [u0 + c, v0 + c, 180],
        ] as const
      )
        .flatMap(([u, v, from]) => arc(u, v, c, from))
        // The two quarters of a half circle share a point.
        .filter(
          ([u, v], i, all) =>
            !i || Math.hypot(u - all[i - 1]![0], v - all[i - 1]![1]) > 0.001,
        )
    );
  return c
    ? [
        [u0 + c, v0],
        [u1 - c, v0],
        [u1, v0 + c],
        [u1, v1 - c],
        [u1 - c, v1],
        [u0 + c, v1],
        [u0, v1 - c],
        [u0, v0 + c],
      ]
    : [
        [u0, v0],
        [u1, v0],
        [u1, v1],
        [u0, v1],
      ];
}
/** The floor in the four corners of an eight-sided opening, as triangles; the corner itself comes first. */
export function cornersOf(o: Opening): [number, number][][] {
  const { u0, u1, v0, v1, corner: c } = o;
  if (!c) return [];
  if (o.round)
    return (
      [
        [u1, v0, u1 - c, v0 + c, -90],
        [u1, v1, u1 - c, v1 - c, 0],
        [u0, v1, u0 + c, v1 - c, 90],
        [u0, v0, u0 + c, v0 + c, 180],
      ] as const
    ).flatMap(([pu, pv, u, v, from]) => {
      const line = arc(u, v, c, from);
      return line
        .slice(1)
        .map((q, i) => [[pu, pv], line[i]!, q] as [number, number][]);
    });
  return (
    [
      [u0, v0, c, c],
      [u1, v0, -c, c],
      [u1, v1, -c, -c],
      [u0, v1, c, -c],
    ] as const
  ).map(([u, v, du, dv]) => [
    [u, v],
    [u + du, v],
    [u, v + dv],
  ]);
}
/** Strips of floor for one such corner. */
const CORNER_STRIPS = 6;
/** The floor in the cut corners of an opening, as strips that end on its edge. */
function cornerFloor(o: Opening, top: number): Slab[] {
  const { u0, u1, v0, v1, corner: c = 0 } = o,
    w = c / CORNER_STRIPS;
  return [-1, 1].flatMap((su) =>
    [-1, 1].flatMap((sv) =>
      Array.from({ length: CORNER_STRIPS }, (_, i): Slab => {
        const d = (i + 0.5) * w,
          deep = o.round ? c - Math.sqrt(c * c - (c - d) ** 2) : c - d;
        return {
          rect: {
            u0: su < 0 ? u0 + i * w : u1 - (i + 1) * w,
            u1: su < 0 ? u0 + (i + 1) * w : u1 - i * w,
            v0: sv < 0 ? v0 : v1 - deep,
            v1: sv < 0 ? v0 + deep : v1,
          },
          top,
          thickness: SLAB,
        };
      }),
    ),
  );
}
/**
 * A second staircase: the corridor of floor `from` ends in steps as wide as itself that
 * come out on the floor above, before the door at the high end of the block.
 */
export interface ExitStairs {
  from: string;
  /** Level length of the flight (m). */
  run: number;
  /** Level floor between the last step and the end wall (m). */
  landing: number;
}
/** One way in from outside: the facade opening and the passage behind it. */
export interface Entrance {
  /** Entry id in campus data (`main` is always first). */
  id: string;
  /** Centre of the facade opening, world [x, z]. */
  position: Vec2;
  /** Footprint edge it cuts through. */
  edge: number;
  width: number;
  height: number;
  vestibule: Rect;
  /** The passage runs on between the rooms to the corridor instead of opening into the hall. */
  through?: true;
  /** Round the corner from a passage that runs `through`: this door opens into the side of it. */
  aside?: true;
  /** Space id of the big open room it leads into, on an open ground floor. */
  room?: string;
}
/**
 * Columns and a glass front that divide a big open hall. Distances are measured
 * from the middle of the open room, along u and v, so they stay regular and free of
 * the furniture rows whatever the footprint does.
 */
export interface HallStructure {
  /** Floors that get it. */
  floors: readonly string[];
  /** Middle of all of it, from the middle of the room along u (rooms behind the open one push that aside). */
  shift?: number;
  /** Side of a square column (m). */
  size: number;
  /** Grid lines; a column stands on every crossing that is free. */
  u: readonly number[];
  v: readonly number[];
  /** Single columns off the grid. */
  extra?: readonly (readonly [number, number])[];
  /** Glass front between room and hall, open where people pass. */
  front?: {
    /** Middle and width of each opening; the room's own door hangs at 0. */
    openings: readonly (readonly [number, number])[];
    height: number;
  };
}
/** One piece of a passage between two blocks, outside the rooms of the block that builds it. */
export interface LinkLeg {
  rect: Rect;
  /** Height of its floor above the floor of the block (m), one low step at a time. */
  rise: number;
  /** The way behind an outside door: built with the door, the passage only starts from it. */
  door?: true;
  /** A row of windows in one of its walls, where that looks into the open. */
  windows?: {
    side: 'u0' | 'u1' | 'v0' | 'v1';
    style: string;
    from: number;
    to: number;
  };
}
/** What `linkCuts` (links.ts) works out for one end of a passage, in the frame of that block. */
export interface LinkCut {
  id: string;
  floorId: string;
  /** Block and floor at the other end. */
  leads: { buildingId: string; floorId: string };
  words: string;
  /** Outside wall that opens, and the ends of the opening along it. */
  side: 'u0' | 'u1' | 'v0' | 'v1';
  from: number;
  to: number;
  /** The passage itself; only at the end that builds it. */
  legs?: LinkLeg[];
  /** Where the last leg opens into the other block: a line in this frame and its ends. */
  mouth?: {
    side: 'u0' | 'u1' | 'v0' | 'v1';
    at: number;
    from: number;
    to: number;
  };
  /** Height of the step at that end up into the other block (m). */
  up?: number;
}
export interface LinkEnd extends LinkCut {
  /** Middle of the opening on the floor, world [x, y, z]. */
  position: [number, number, number];
  /** The way between the rooms from the corridor to the opening, unless that is the corridor's end. */
  way?: Rect;
}
export interface InteriorLayout {
  buildingId: string;
  /** Height of the indoor ground floor above the site ground (m). */
  ground: number;
  frame: Frame;
  /** Usable interior rectangle (local). */
  interior: Rect;
  /** Passage behind the main door (same as `doors[0].vestibule`). */
  vestibule: Rect;
  hall: Rect;
  /** Stair shaft in the hall; only marks the spot when there is one floor. */
  shaft: Rect;
  /** v of the walking lane beside the shaft. */
  lane: number;
  /** Main door on the facade: world centre, footprint edge index, width, height. */
  door: { position: Vec2; edge: number; width: number; height: number };
  /** Every ground-floor door, the main one first. */
  doors: Entrance[];
  floors: FloorLayout[];
  walls: Wall[];
  slabs: Slab[];
  ramps: Ramp[];
  /** The flight of these that fills the end of a corridor and comes out before a door. */
  exit?: Ramp;
  /** Railed openings in a floor (atriums), beside the stair shaft. */
  voids: { floorId: string; rect: Opening }[];
  /** Square columns, floor to slab. They block walking. */
  columns: (Slab & { floorId: string })[];
  /** Glass fronts between an open room and the hall. They block walking. */
  screens: (Wall & { floorId: string })[];
  /** Rows of plain wooden boards round a `corner` room. They block walking, not the view over them. */
  boards: (Wall & { floorId: string })[];
  /** Stair and gallery of a two-storey entrance hall, if the block has one. */
  grand?: GrandStair;
  /** Curved stair in an opening of the hall, if the block has one. */
  curve?: CurvedStair;
  /** Straight flights in the middle of a wide corridor, each down through an opening of its own. */
  middle?: MiddleFlight[];
  /** Open terraces of the upper floors, each with the passage that leads out to it. */
  terraces: (Terrace & { passage: Rect })[];
  /** Passages to other blocks that begin or end here. */
  links: LinkEnd[];
  /** Outdoor steps up to a raised door (empty when the door is at ground level). */
  steps: Slab[];
  /** Everything here is generated: layout confidence is placeholder. */
  layoutConfidence: 'placeholder';
}

const WALL = 0.2;
const SLAB = 0.2;
export const DOOR_WIDTH = 1.4;
/** Room door leaf height (M10). */
export const DOOR_LEAF_HEIGHT = 2.1;
/** Rooms whose doorway has a door leaf (not parking, open seating or a room without a front wall). */
export const hasDoorLeaf = (room: { kind: string; doorless?: true }) =>
  !room.doorless && !['parking', 'open_seating'].includes(room.kind);
const ENTRY_WIDTH = 3;
const ENTRY_HEIGHT = 2.7;
const SHAFT_WIDTH = 2.4;
const SHAFT_LENGTH = 6.6;
const LANDING = 2;
const MIN_ROOM_DEPTH = 4;
/** Depth of the closed rooms at the end of an open hall. */
const BACK_DEPTH = 7;
/** Without columns behind a door that leads into a big open room. */
const DOOR_CLEAR = 4;
/** Wall left on both sides of a bay that is open to its corridor. */
const BAY_PIER = 0.4;
/** Depth of the rooms at the windows of a floor with two corridors. */
const RING_DEPTH = 9.4;
export const RAIL_HEIGHT = 1.1;
/** Loose boards that close off a corner of a hall: length and height of one, and how many to a side. */
export const BOARD = [1.4, 2] as const;
const CORNER_BOARDS = 5;
/** An atrium keeps this much gallery along the corridor and the stairs. */
const GALLERY = 1.4;
/** Smallest atrium opening worth cutting (m). */
const MIN_VOID = 3;
/** Outdoor entrance steps: highest rise and depth of each tread. */
const STEP_RISE = 0.17;
const STEP_DEPTH = 0.32;

export const toWorld = (f: Frame, u: number, v: number): Vec2 => [
  f.origin[0] + f.u[0] * u + f.v[0] * v,
  f.origin[1] + f.u[1] * u + f.v[1] * v,
];
export const toLocal = (f: Frame, p: Vec2): [number, number] => {
  const dx = p[0] - f.origin[0],
    dz = p[1] - f.origin[1];
  return [dx * f.u[0] + dz * f.u[1], dx * f.v[0] + dz * f.v[1]];
};
export const rectPolygon = (f: Frame, r: Rect): Vec2[] => [
  toWorld(f, r.u0, r.v0),
  toWorld(f, r.u1, r.v0),
  toWorld(f, r.u1, r.v1),
  toWorld(f, r.u0, r.v1),
];
export const inRect = (r: Rect, u: number, v: number, pad = 0) =>
  u >= r.u0 - pad && u <= r.u1 + pad && v >= r.v0 - pad && v <= r.v1 + pad;

/** Frame aligned with the footprint's longest edge. */
export function buildingFrame(footprint: Vec2[]): Frame {
  let best = 0,
    bestLength = 0;
  footprint.forEach((a, i) => {
    const b = footprint[(i + 1) % footprint.length]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l > bestLength) [best, bestLength] = [i, l];
  });
  const a = footprint[best]!,
    b = footprint[(best + 1) % footprint.length]!;
  const u: Vec2 = [(b[0] - a[0]) / bestLength, (b[1] - a[1]) / bestLength];
  return { origin: a, u, v: [-u[1], u[0]] };
}

const segmentDistance = (p: Vec2, a: Vec2, b: Vec2) => {
  const dx = b[0] - a[0],
    dz = b[1] - a[1];
  const t = Math.max(
    0,
    Math.min(
      1,
      ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz),
    ),
  );
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
};
const insideInset = (p: Vec2, polygon: Vec2[], inset: number) =>
  pointInPolygon(p, polygon) &&
  polygon.every(
    (a, i) =>
      segmentDistance(p, a, polygon[(i + 1) % polygon.length]!) >= inset,
  );

/** Largest frame-aligned rectangle inside the footprint (grid + histogram). */
export function largestInnerRect(
  footprint: Vec2[],
  frame: Frame,
  cell = 0.5,
  inset = 0.4,
): Rect {
  const local = footprint.map((p) => toLocal(frame, p));
  const us = local.map((p) => p[0]),
    vs = local.map((p) => p[1]);
  const u0 = Math.min(...us),
    v0 = Math.min(...vs);
  const nu = Math.ceil((Math.max(...us) - u0) / cell),
    nv = Math.ceil((Math.max(...vs) - v0) / cell);
  // ok[i][j]: cell (i along u, j along v) fully inside (all four corners).
  const corner = Array.from({ length: nu + 1 }, (_, i) =>
    Array.from({ length: nv + 1 }, (_, j) =>
      insideInset(
        toWorld(frame, u0 + i * cell, v0 + j * cell),
        footprint,
        inset,
      ),
    ),
  );
  const heights = new Array<number>(nv).fill(0);
  let best = { area: 0, i0: 0, i1: 0, j0: 0, j1: 0 };
  for (let i = 0; i < nu; i += 1) {
    for (let j = 0; j < nv; j += 1) {
      const ok =
        corner[i]![j]! &&
        corner[i + 1]![j]! &&
        corner[i]![j + 1]! &&
        corner[i + 1]![j + 1]!;
      heights[j] = ok ? heights[j]! + 1 : 0;
    }
    // Largest rectangle in histogram `heights` (cells along u ending at row i).
    const stack: number[] = [];
    for (let j = 0; j <= nv; j += 1) {
      const h = j < nv ? heights[j]! : 0;
      while (stack.length && heights[stack.at(-1)!]! >= h) {
        const top = stack.pop()!;
        const height = heights[top]!;
        const left = stack.length ? stack.at(-1)! + 1 : 0;
        const area = height * (j - left);
        if (area > best.area)
          best = { area, i0: i - height + 1, i1: i + 1, j0: left, j1: j };
      }
      stack.push(j);
    }
  }
  if (!best.area) throw new Error('No interior rectangle fits the footprint');
  return {
    u0: u0 + best.i0 * cell,
    u1: u0 + best.i1 * cell,
    v0: v0 + best.j0 * cell,
    v1: v0 + best.j1 * cell,
  };
}

const wallSeg = (
  a: [number, number],
  b: [number, number],
  y0: number,
  y1: number,
  thickness = WALL,
): Wall => ({ a, b, y0, y1, thickness });

/** Wall along u at fixed v from u0 to u1, leaving openings [from, to] along u. */
const wallAlongU = (
  v: number,
  u0: number,
  u1: number,
  y0: number,
  y1: number,
  openings: [number, number][] = [],
): Wall[] => {
  const walls: Wall[] = [];
  let cursor = u0;
  for (const [a, b] of [...openings].sort((x, y) => x[0] - y[0])) {
    if (a > cursor + 0.05) walls.push(wallSeg([cursor, v], [a, v], y0, y1));
    cursor = Math.max(cursor, b);
  }
  if (u1 > cursor + 0.05) walls.push(wallSeg([cursor, v], [u1, v], y0, y1));
  return walls;
};
const wallAlongV = (
  u: number,
  v0: number,
  v1: number,
  y0: number,
  y1: number,
  openings: [number, number][] = [],
): Wall[] =>
  wallAlongU(0, v0, v1, y0, y1, openings).map((w) => ({
    ...w,
    a: [u, w.a[0]],
    b: [u, w.b[0]],
  }));

/** Split rect r minus hole h into up to four rects. */
const subtract = (r: Rect, h: Rect): Rect[] =>
  [
    { u0: r.u0, u1: h.u0, v0: r.v0, v1: r.v1 },
    { u0: h.u1, u1: r.u1, v0: r.v0, v1: r.v1 },
    { u0: h.u0, u1: h.u1, v0: r.v0, v1: h.v0 },
    { u0: h.u0, u1: h.u1, v0: h.v1, v1: r.v1 },
  ].filter((x) => x.u1 - x.u0 > 0.05 && x.v1 - x.v0 > 0.05);

const subtractAll = (r: Rect, holes: Rect[]): Rect[] =>
  holes.reduce<Rect[]>(
    (parts, hole) =>
      parts.flatMap((part) => {
        const h = {
          u0: Math.max(part.u0, hole.u0),
          u1: Math.min(part.u1, hole.u1),
          v0: Math.max(part.v0, hole.v0),
          v1: Math.min(part.v1, hole.v1),
        };
        return h.u1 - h.u0 > 0.001 && h.v1 - h.v0 > 0.001
          ? subtract(part, h)
          : [part];
      }),
    [r],
  );

type Space = Building['floors'][number]['spaces'][number];

/** The one big room of an open floor, without the walled rooms behind it. */
function openSpace(
  floor: Building['floors'][number],
  segments: readonly { u0: number; u1: number }[],
  hall: Rect,
): { spaceId: string; u0: number; u1: number } | undefined {
  const open = floor.spaces.filter((s) => s.side !== 'back');
  const seg = [...segments].sort((a, b) => b.u1 - b.u0 - (a.u1 - a.u0))[0];
  if (!seg || open.length !== 1) return undefined;
  if (floor.layout === 'corridor_spine' && floor.spaces.length > 1)
    return undefined;
  const back = open.length < floor.spaces.length ? BACK_DEPTH : 0,
    low = seg.u0 < hall.u0;
  return {
    spaceId: open[0]!.id,
    u0: seg.u0 + (low ? back : 0),
    u1: seg.u1 - (low ? 0 : back),
  };
}

interface EntrancePlan extends Entrance {
  /** The passage runs along u (else along v). */
  alongU: boolean;
  /** Local direction from the door into the building. */
  inwardLocal: [number, number];
}

/** Passage from the facade nearest `entry` straight into the interior rectangle. */
function entranceAt(
  id: string,
  entry: Vec2,
  footprint: Vec2[],
  frame: Frame,
  interior: Rect,
): EntrancePlan {
  // Door: the facade edge nearest the entrance point.
  let edge = 0,
    edgeDistance = Infinity;
  footprint.forEach((a, i) => {
    const d = segmentDistance(entry, a, footprint[(i + 1) % footprint.length]!);
    if (d < edgeDistance) [edge, edgeDistance] = [i, d];
  });
  const outward = edgeOutward(footprint, edge);
  const inwardLocal = toLocal({ origin: [0, 0], u: frame.u, v: frame.v }, [
    -outward[0],
    -outward[1],
  ]);
  const [eu, ev] = toLocal(frame, entry);
  // Snapped to an axis of the building.
  const alongU = Math.abs(inwardLocal[0]) > Math.abs(inwardLocal[1]);
  const half = ENTRY_WIDTH / 2;
  let vestibule: Rect;
  if (alongU) {
    const v = Math.min(Math.max(ev, interior.v0 + half), interior.v1 - half);
    vestibule =
      inwardLocal[0] > 0
        ? { u0: eu, u1: interior.u0, v0: v - half, v1: v + half }
        : { u0: interior.u1, u1: eu, v0: v - half, v1: v + half };
  } else {
    const u = Math.min(Math.max(eu, interior.u0 + half), interior.u1 - half);
    vestibule =
      inwardLocal[1] > 0
        ? { u0: u - half, u1: u + half, v0: ev, v1: interior.v0 }
        : { u0: u - half, u1: u + half, v0: interior.v1, v1: ev };
  }
  if (vestibule.u1 < vestibule.u0)
    [vestibule.u0, vestibule.u1] = [vestibule.u1, vestibule.u0];
  if (vestibule.v1 < vestibule.v0)
    [vestibule.v0, vestibule.v1] = [vestibule.v1, vestibule.v0];
  return {
    id,
    // Centre of the passage's facade end (aligned with the opening).
    position: alongU
      ? toWorld(
          frame,
          inwardLocal[0] > 0 ? vestibule.u0 : vestibule.u1,
          (vestibule.v0 + vestibule.v1) / 2,
        )
      : toWorld(
          frame,
          (vestibule.u0 + vestibule.u1) / 2,
          inwardLocal[1] > 0 ? vestibule.v0 : vestibule.v1,
        ),
    edge,
    width: ENTRY_WIDTH,
    height: ENTRY_HEIGHT,
    vestibule,
    alongU,
    inwardLocal,
  };
}

/**
 * Steps outside a raised door, so it can be reached where no terrace is
 * modelled; a terrace level with the threshold simply covers them.
 */
function outdoorSteps(entrance: EntrancePlan, ground: number): Slab[] {
  const { vestibule, alongU, inwardLocal } = entrance;
  const risers = Math.ceil(ground / STEP_RISE - 1e-6);
  return Array.from({ length: Math.max(0, risers - 1) }, (_, i): Slab => {
    const near = i * STEP_DEPTH,
      far = near + STEP_DEPTH;
    const top = (ground * (risers - 1 - i)) / risers;
    const rect = alongU
      ? inwardLocal[0] > 0
        ? { ...vestibule, u0: vestibule.u0 - far, u1: vestibule.u0 - near }
        : { ...vestibule, u0: vestibule.u1 + near, u1: vestibule.u1 + far }
      : inwardLocal[1] > 0
        ? { ...vestibule, v0: vestibule.v0 - far, v1: vestibule.v0 - near }
        : { ...vestibule, v0: vestibule.v1 + near, v1: vestibule.v1 + far };
    return { rect, top, thickness: top };
  });
}

/** Divide [a, b] into n slots, equal unless `shares` says otherwise. */
const slots = (a: number, b: number, n: number, shares: number[] = []) => {
  const part = Array.from({ length: n }, (_, i) => shares[i] ?? 1);
  const total = part.reduce((t, s) => t + s, 0);
  const upTo = (i: number) =>
    a + ((b - a) * part.slice(0, i).reduce((t, s) => t + s, 0)) / total;
  return part.map((_, i): [number, number] => [upTo(i), upTo(i + 1)]);
};

/**
 * Interior of one building. `ground` lifts the whole building (basements too)
 * so its ground floor sits that many metres above the site ground. Every
 * ground-floor entry (`main` or `side`) with a position becomes a door; the one
 * with id `main` decides where the hall lies, unless `hallAt` names another place. `atriums` names floors whose hall opens to the floor below (rails all round);
 * `1/stairs` opens floor 1 only on the side of the stairs, `1/octagon` gives its openings
 * eight sides and a gallery all round; with `1/front` the one over the entrance stays
 * rectangular and reaches the front wall.
 * `stair` gives a block a two-storey hall with a stair up to a gallery; a first floor
 * level with that gallery opens onto it with its corridor. `terrace` lets the hall of
 * some upper floors open onto a terrace in the facade. `curve` puts a curved stair into
 * the first opening of the floor above it. `cuts` are passages to other blocks; rooms in
 * their way move together. `exit` adds a second staircase at the high end, `wells` opens
 * the middle of a wide corridor to the floor below.
 *
 * @example
 * const layout = generateInterior(building, campus.meta.defaults, 0.45);
 * layout.floors.find((f) => f.level === 0)!.base; // 0.45
 */
export function generateInterior(
  building: Building,
  defaults: Campus['meta']['defaults'],
  ground = 0,
  atriums: readonly string[] = [],
  structure?: HallStructure,
  stair?: GrandStairSpec,
  terrace?: TerraceSpec,
  curve?: CurvedStairSpec,
  cuts: readonly LinkCut[] = [],
  exit?: ExitStairs,
  wells: readonly CorridorWellsSpec[] = [],
): InteriorLayout {
  const footprint = building.footprint;
  if (!footprint) throw new Error(`${building.id} has no footprint`);
  const entry = building.entries.find((e) => e.id === 'main')?.position;
  if (!entry) throw new Error(`${building.id} has no main entrance position`);
  const frame = buildingFrame(footprint);
  const interior = largestInnerRect(footprint, frame);
  const corridorWidth = building.corridorWidth ?? defaults.corridorWidth;

  const main = entranceAt('main', entry, footprint, frame, interior);
  const { vestibule, alongU, inwardLocal } = building.hallAt
    ? entranceAt('hall', building.hallAt, footprint, frame, interior)
    : main;

  // Entrance hall: a band across the interior at the vestibule, holding the shaft.
  const hallLength = SHAFT_LENGTH + LANDING * 2;
  const centreU = alongU
    ? inwardLocal[0] > 0
      ? interior.u0
      : interior.u1
    : (vestibule.u0 + vestibule.u1) / 2;
  const hu0 = Math.min(
    Math.max(centreU - hallLength / 2, interior.u0),
    interior.u1 - hallLength,
  );
  const hall: Rect = {
    u0: hu0,
    u1: hu0 + hallLength,
    v0: interior.v0,
    v1: interior.v1,
  };
  // Shaft on the side away from a v-side vestibule.
  const shaftOnHighV = alongU || inwardLocal[1] > 0;
  const shaft: Rect = shaftOnHighV
    ? {
        u0: hu0 + LANDING,
        u1: hu0 + LANDING + SHAFT_LENGTH,
        v0: interior.v1 - SHAFT_WIDTH,
        v1: interior.v1,
      }
    : {
        u0: hu0 + LANDING,
        u1: hu0 + LANDING + SHAFT_LENGTH,
        v0: interior.v0,
        v1: interior.v0 + SHAFT_WIDTH,
      };
  const lane = shaftOnHighV ? shaft.v0 - 1.2 : shaft.v1 + 1.2;

  const stack = floorStack(building, defaults).map((s) => ({
    ...s,
    base: s.base + ground,
    top: s.top + ground,
  }));
  const lowest = stack[0]!,
    highest = stack.at(-1)!;
  const walls: Wall[] = [];
  const slabs: Slab[] = [];
  const ramps: Ramp[] = [];
  const floors: FloorLayout[] = [];
  const voids: InteriorLayout['voids'] = [];
  const boards: InteriorLayout['boards'] = [];
  let curved: CurvedStair | undefined;
  let middle: MiddleFlight[] = [];
  const links: LinkEnd[] = [];
  const grand = stair && grandStair(stair, hall, lowest.base);
  const upstairs = stack[1];
  if (
    grand &&
    (stack.length > 2 ||
      lowest.floorId !== stair.floor ||
      (upstairs && Math.abs(upstairs.base - grand.top) > 0.02))
  )
    throw new Error(
      `${building.id}: the hall stair needs floor ${stair.floor} and at most one floor level with its gallery`,
    );
  /** Plain stairs in the shaft; a hall with a big stair needs none. */
  const shafted = stack.length > 1 && !grand;

  const width = interior.v1 - interior.v0;
  const doubleLoaded = width >= corridorWidth + 2 * MIN_ROOM_DEPTH;

  const from = exit ? stack.findIndex((s) => s.floorId === exit.from) : -1,
    way = (interior.v0 + interior.v1) / 2;
  if (exit && (!doubleLoaded || !stack[from + 1] || from < 0))
    throw new Error(
      `${building.id}: the second stairs need a corridor on floor ${exit.from} and a floor above it`,
    );
  const second: Ramp | undefined = exit && {
    rect: {
      u0: interior.u1 - exit.landing - exit.run,
      u1: interior.u1 - exit.landing,
      v0: way - corridorWidth / 2,
      v1: way + corridorWidth / 2,
    },
    y0: stack[from]!.base,
    y1: stack[from + 1]!.base,
    fromFloor: exit.from,
    toFloor: stack[from + 1]!.floorId,
  };

  // Segments of the interior outside the hall, where corridors and rooms go.
  const segments = [
    { u0: interior.u0, u1: hall.u0 },
    { u0: hall.u1, u1: interior.u1 },
  ].filter((s) => s.u1 - s.u0 >= 3);

  // Further ground-floor doors open into the same hall, into the one big room of an
  // open floor, into the end of the corridor, or, at the very end of a row of rooms,
  // into a passage beside them. Anything else would break into a room or the stairs.
  const groundPlan = building.floors.find((f) => f.level === 0);
  const groundFloor = groundPlan?.id;
  const big = groundPlan && openSpace(groundPlan, segments, hall);
  const entrances: EntrancePlan[] = [main];
  for (const e of building.entries) {
    if (e.id === 'main' || !e.position || e.floor !== groundFloor) continue;
    if (e.kind !== 'main' && e.kind !== 'side') continue;
    const other = entranceAt(e.id, e.position, footprint, frame, interior);
    const { vestibule: v } = other;
    const middle = (interior.v0 + interior.v1) / 2;
    const clear = other.alongU
      ? (v.u1 <= hall.u0 + 0.01
          ? hall.u0 - interior.u0
          : interior.u1 - hall.u1) < 3
      : v.u0 >= hall.u0 + 0.2 && v.u1 <= hall.u1 - 0.2;
    const corridorEnd =
      other.alongU && Math.abs((v.v0 + v.v1) / 2 - middle) < corridorWidth / 2;
    const stairs =
      shafted &&
      v.u0 < shaft.u1 &&
      v.u1 > shaft.u0 &&
      (shaftOnHighV ? v.v0 >= interior.v1 - 0.01 : v.v1 <= interior.v0 + 0.01);
    const beside =
      !other.alongU &&
      doubleLoaded &&
      groundPlan?.layout === 'corridor_spine' &&
      (v.u0 <= interior.u0 + 0.01 || v.u1 >= interior.u1 - 0.01);
    if (!clear && beside) {
      if (v.v1 <= interior.v0 + 0.01) v.v1 = middle - corridorWidth / 2;
      else v.v0 = middle + corridorWidth / 2;
      entrances.push({ ...other, through: true });
      continue;
    }
    const aside =
      other.alongU &&
      entrances.some(
        ({ through, vestibule: t }) =>
          through &&
          (Math.abs(t.u0 - v.u1) < 0.01 || Math.abs(t.u1 - v.u0) < 0.01) &&
          v.v0 > t.v0 &&
          v.v1 < t.v1,
      );
    if (!clear && aside) {
      entrances.push({ ...other, aside });
      continue;
    }
    if (big && !other.alongU && v.u0 >= big.u0 + 0.2 && v.u1 <= big.u1 - 0.2) {
      entrances.push({ ...other, room: big.spaceId });
      continue;
    }
    if ((!clear && !corridorEnd) || stairs)
      throw new Error(
        `${building.id}: entry ${e.id} would open into ${stairs ? 'the stairs' : 'a room'}, not the hall`,
      );
    entrances.push(other);
  }

  const terraces = stack
    .filter((s) => terrace?.floors.includes(s.floorId))
    .map((s): InteriorLayout['terraces'][number] => {
      const made = terraceOf(terrace!, footprint, s.floorId, s.base);
      const [u, v] = toLocal(frame, made.position),
        half = ENTRY_WIDTH / 2;
      // Only from the end of the hall that looks at that facade.
      if (u < interior.u1 || hall.u1 < interior.u1 - 0.01)
        throw new Error(
          `${building.id}: the terrace of floor ${s.floorId} does not meet the hall`,
        );
      return {
        ...made,
        passage: { u0: interior.u1, u1: u, v0: v - half, v1: v + half },
      };
    });

  stack.forEach((slab, index) => {
    const floor = building.floors.find((f) => f.id === slab.floorId)!;
    const way = terraces.find((t) => t.floorId === slab.floorId)?.passage;
    const y0 = slab.base,
      y1 = slab.top - SLAB;
    const isLowest = slab === lowest,
      isHighest = slab === highest;
    const rooms: RoomLayout[] = [],
      ways: Rect[] = [];

    // Atrium: the hall on both sides of the corridor opens to the floor below.
    // A gallery stays along the rooms, the corridor (a bridge) and the stairs.
    const openings: Rect[] = [];
    const bySide = atriums.includes(`${slab.floorId}/stairs`),
      eight = atriums.includes(`${slab.floorId}/octagon`),
      // Index of the opening over the entrance that keeps its corners.
      square =
        eight && atriums.includes(`${slab.floorId}/front`)
          ? shaftOnHighV
            ? 0
            : 1
          : -1;
    if (
      !isLowest &&
      (bySide || eight || atriums.includes(slab.floorId)) &&
      doubleLoaded
    ) {
      const mid = (interior.v0 + interior.v1) / 2;
      const roomsLow = hall.u0 - interior.u0 >= interior.u1 - hall.u1;
      // With rooms at both ends of the hall there is a gallery at both.
      const both = segments.length > 1;
      const span = {
        u0: hall.u0 + (both || roomsLow ? GALLERY + 0.4 : 0),
        u1: hall.u1 - (both || !roomsLow ? GALLERY + 0.4 : 0),
      };
      const stairs = shaftOnHighV ? lane - GALLERY : lane + GALLERY;
      // Eight sides stand free of the outside wall as well.
      const free = eight ? GALLERY : 0,
        // The one over the entrance may reach the front wall all the same.
        front = square < 0 ? free : 0;
      const near = mid - corridorWidth / 2 - GALLERY,
        far = mid + corridorWidth / 2 + GALLERY;
      openings.push(
        { ...span, v0: shaftOnHighV ? interior.v0 + front : stairs, v1: near },
        { ...span, v0: far, v1: shaftOnHighV ? stairs : interior.v1 - front },
      );
      if (bySide) openings.splice(shaftOnHighV ? 0 : 1, 1);
    }
    for (const [n, o] of openings.entries()) {
      if (o.u1 - o.u0 < MIN_VOID || o.v1 - o.v0 < MIN_VOID) continue;
      // All sides alike, as far as the shorter pair allows.
      const rect: Opening =
        eight && n !== square
          ? {
              ...o,
              corner: Math.min(o.u1 - o.u0, o.v1 - o.v0) * (1 - Math.SQRT1_2),
            }
          : o;
      voids.push({ floorId: slab.floorId, rect });
      const below = stack[index - 1];
      const mine =
        curve && !curved && below?.floorId === curve.floor
          ? (curved = curvedStair(curve, rect, slab.floorId, below.base, y0))
          : undefined;
      const rail = (a: [number, number], b: [number, number]) =>
        walls.push(wallSeg(a, b, y0, y0 + RAIL_HEIGHT, 0.12));
      if (rect.corner) {
        const line = outlineOf(rect);
        line.forEach((a, i) => rail(a, line[(i + 1) % line.length]!));
        slabs.push(...cornerFloor(rect, slab.base));
        continue;
      }
      const inside = (x: number, low: number, high: number) =>
        x > low + 0.05 && x < high - 0.05;
      for (const u of [rect.u0, rect.u1])
        if (inside(u, interior.u0, interior.u1))
          // The stair arrives through a gap in the rail.
          rail(
            [
              u,
              mine && !curve?.turned && u === rect.u0 ? mine.arrive : rect.v0,
            ],
            [u, rect.v1],
          );
      for (const v of [rect.v0, rect.v1])
        if (inside(v, interior.v0, interior.v1))
          rail(
            [mine && curve?.turned && v === rect.v1 ? mine.arrive : rect.u0, v],
            [rect.u1, v],
          );
    }

    // A wide corridor is open along its middle to the one below.
    for (const spec of wells) {
      if (spec.floor !== slab.floorId) continue;
      const below = stack[index - 1];
      if (!below || !doubleLoaded || corridorWidth < spec.width + 2.4)
        throw new Error(
          `${building.id}: the openings of floor ${slab.floorId} need a wide corridor with a floor below it`,
        );
      const made = corridorWells(
        spec,
        (interior.v0 + interior.v1) / 2,
        below.base,
        y0,
      );
      if (made.flights.length) middle = [...(middle ?? []), ...made.flights];
      for (const o of made.openings) {
        voids.push({ floorId: slab.floorId, rect: o.rect });
        slabs.push(...cornerFloor(o.rect, slab.base));
      }
      for (const [a, b] of made.rails)
        walls.push(wallSeg(a, b, y0, y0 + RAIL_HEIGHT, 0.12));
    }

    // Floor slab: whole interior on the lowest floor, minus the shaft above it.
    const holes = [
      ...(isLowest ? [] : [grand ? hall : shaft]),
      ...voids.filter((o) => o.floorId === slab.floorId).map((o) => o.rect),
      ...(second?.toFloor === slab.floorId ? [second.rect] : []),
    ];
    for (const r of subtractAll(interior, holes))
      slabs.push({ rect: r, top: slab.base, thickness: SLAB });
    // Roof; a two-storey hall stands through it and has its own.
    if (isHighest)
      for (const r of grand ? subtractAll(interior, [hall]) : [interior])
        slabs.push({ rect: r, top: slab.top, thickness: SLAB });
    if (slab.level === 0)
      for (const e of entrances)
        slabs.push({ rect: e.vestibule, top: ground, thickness: SLAB });

    // Perimeter walls (opening into the vestibules on the ground floor).
    const here = cuts.filter((c) => c.floorId === slab.floorId);
    const doorways = (side: 'u0' | 'u1' | 'v0' | 'v1'): [number, number][] => [
      ...here
        .filter((c) => c.side === side)
        .map((c): [number, number] => [c.from, c.to]),
      ...(slab.level !== 0
        ? way && side === 'u1'
          ? [[way.v0, way.v1] as [number, number]]
          : []
        : entrances.flatMap(
            ({ vestibule: v, through, aside }): [number, number][] => {
              if (through)
                return (side === 'v0' && v.v0 < interior.v0) ||
                  (side === 'v1' && v.v1 > interior.v1)
                  ? [[v.u0, v.u1]]
                  : [];
              const at = {
                u0: v.u1 - interior.u0,
                u1: v.u0 - interior.u1,
                v0: v.v1 - interior.v0,
                v1: v.v0 - interior.v1,
              }[side];
              if (Math.abs(at) >= 0.01) return [];
              if (side === 'v0' || side === 'v1') return [[v.u0, v.u1]];
              if (aside) return [[v.v0, v.v1]];
              // At the end of a corridor no wider than the corridor: rooms lie beside it.
              const end =
                side === 'u0' ? hall.u0 - interior.u0 : interior.u1 - hall.u1;
              if (!doubleLoaded || floor.layout !== 'corridor_spine' || end < 3)
                return [[v.v0, v.v1]];
              const mid = (interior.v0 + interior.v1) / 2;
              return [
                [
                  Math.max(v.v0, mid - corridorWidth / 2),
                  Math.min(v.v1, mid + corridorWidth / 2),
                ],
              ];
            },
          )),
    ];
    for (const side of ['v0', 'v1'] as const)
      walls.push(
        ...wallAlongU(
          interior[side],
          interior.u0,
          interior.u1,
          y0,
          y1,
          doorways(side),
        ),
      );
    for (const side of ['u0', 'u1'] as const)
      walls.push(
        ...wallAlongV(
          interior[side],
          interior.v0,
          interior.v1,
          y0,
          y1,
          doorways(side),
        ),
      );
    for (const cut of here) {
      const middle = (cut.from + cut.to) / 2,
        [x, z] = cut.side.startsWith('u')
          ? toWorld(frame, interior[cut.side], middle)
          : toWorld(frame, middle, interior[cut.side]);
      links.push({ ...cut, position: [x, slab.base, z] });
      walls.push(...legWalls(cut, interior, y0, y1));
      for (const leg of cut.legs ?? [])
        if (!leg.door)
          slabs.push({
            rect: leg.rect,
            top: slab.base + leg.rise,
            thickness: SLAB + leg.rise,
          });
    }
    if (slab.level === 0)
      for (const e of entrances) {
        // Vestibule side walls up to the facade.
        const v = e.vestibule;
        const sides: [[number, number], [number, number]][] = e.alongU
          ? [
              [
                [v.u0, v.v0],
                [v.u1, v.v0],
              ],
              [
                [v.u0, v.v1],
                [v.u1, v.v1],
              ],
            ]
          : [
              [
                [v.u0, v.v0],
                [v.u0, v.v1],
              ],
              [
                [v.u1, v.v0],
                [v.u1, v.v1],
              ],
            ];
        // A passage to the next block may leave through one of them.
        const ways = here.flatMap((c) =>
          c.legs?.[0]?.door ? c.legs.slice(1, 2).map((g) => g.rect) : [],
        );
        walls.push(
          ...sides.flatMap(([a, b]) =>
            e.alongU
              ? wallAlongU(
                  a[1],
                  a[0],
                  b[0],
                  ground,
                  y1,
                  ways
                    .filter(
                      (r) =>
                        Math.min(Math.abs(r.v0 - a[1]), Math.abs(r.v1 - a[1])) <
                          0.01 &&
                        r.u0 < b[0] &&
                        r.u1 > a[0],
                    )
                    .map((r) => [r.u0, r.u1]),
                )
              : wallAlongV(
                  a[0],
                  a[1],
                  b[1],
                  ground,
                  y1,
                  entrances
                    .filter(
                      ({ aside, vestibule: d }) =>
                        aside &&
                        Math.min(Math.abs(d.u0 - a[0]), Math.abs(d.u1 - a[0])) <
                          0.01,
                    )
                    .map(({ vestibule: d }) => [d.v0, d.v1]),
                ),
          ),
        );
        slabs.push({
          rect: v,
          top: ground + ENTRY_HEIGHT + SLAB,
          thickness: SLAB,
        });
      }

    if (way) {
      for (const v of [way.v0, way.v1])
        walls.push(wallSeg([way.u0, v], [way.u1, v], y0, y1));
      slabs.push(
        { rect: way, top: slab.base, thickness: SLAB },
        {
          rect: way,
          top: slab.base + ENTRY_HEIGHT + SLAB,
          thickness: SLAB,
        },
      );
    }

    // Shaft rails: along the hall side always; across the near end on the top
    // floor (drop) and across the far end on the lowest floor (low headroom).
    // A single-storey block has no stairs and keeps its hall clear.
    const stairs = shafted;
    const railV = shaftOnHighV ? shaft.v0 : shaft.v1;
    if (stairs)
      walls.push(
        wallSeg(
          [shaft.u0, railV],
          [shaft.u1, railV],
          y0,
          y0 + RAIL_HEIGHT,
          0.12,
        ),
      );
    if (stairs && isHighest)
      walls.push(
        wallSeg(
          [shaft.u0, shaft.v0],
          [shaft.u0, shaft.v1],
          y0,
          y0 + RAIL_HEIGHT,
          0.12,
        ),
      );
    if (stairs && isLowest)
      walls.push(
        wallSeg(
          [shaft.u1, shaft.v0],
          [shaft.u1, shaft.v1],
          y0,
          y0 + RAIL_HEIGHT,
          0.12,
        ),
      );
    const next = stack[index + 1];
    if (next && shafted)
      ramps.push({
        rect: shaft,
        y0: slab.base,
        y1: next.base,
        fromFloor: slab.floorId,
        toFloor: next.floorId,
      });

    // Rooms.
    const spaces = [...floor.spaces];
    const addRoom = (
      space: Space,
      rect: Rect,
      door: { u: number; v: number },
      facing: { u: number; v: number },
    ) => rooms.push(roomOf(space, floor, slab.base, rect, door, facing, frame));
    /** One row of rooms along a corridor; `facing` points into the corridor (along v). */
    const fillStrip = (rect: Rect, facing: 1 | -1, list: Space[]) => {
      const corridorEdge = facing < 0 ? rect.v0 : rect.v1;
      const doors: [number, number][] = [];
      slots(
        rect.u0,
        rect.u1,
        Math.max(list.length, 1),
        list.map((x) => x.share ?? 1),
      ).forEach(([a, b], i) => {
        const space = list[i];
        if (i > 0) walls.push(...wallAlongV(a, rect.v0, rect.v1, y0, y1));
        if (!space) return;
        const mid = a + (b - a) * (space.doorAt ?? 0.5);
        doors.push(
          space.openFront
            ? [a + BAY_PIER, b - BAY_PIER]
            : [mid - DOOR_WIDTH / 2, mid + DOOR_WIDTH / 2],
        );
        addRoom(
          space,
          { ...rect, u0: a, u1: b },
          { u: mid, v: corridorEdge },
          { u: 0, v: facing },
        );
        if (space.openFront) {
          const room = rooms.at(-1)!;
          room.open = room.doorless = true;
        }
        if (space.well) {
          const cu = (a + b) / 2,
            cv = (rect.v0 + rect.v1) / 2,
            half = space.well / 2,
            opening: Opening = {
              u0: cu - half,
              u1: cu + half,
              v0: cv - half,
              v1: cv + half,
              corner: space.well * (1 - Math.SQRT1_2),
            };
          if (isLowest || !space.openFront || half + 0.8 > (b - a) / 2)
            throw new Error(
              `${building.id}: ${space.id} has no room for its opening`,
            );
          voids.push({ floorId: slab.floorId, rect: opening });
          // Who is sent here stands at the rail, not in the opening.
          const [x, z] = toWorld(frame, cu, corridorEdge - facing * 0.45);
          rooms.at(-1)!.anchor = [x, slab.base, z];
          const line = outlineOf(opening);
          line.forEach((p, k) =>
            walls.push(
              wallSeg(
                p,
                line[(k + 1) % line.length]!,
                y0,
                y0 + RAIL_HEIGHT,
                0.12,
              ),
            ),
          );
          slabs.push(
            ...slabs.splice(0).flatMap((s) =>
              s.top === slab.base
                ? subtractAll(s.rect, [opening]).map((r) => ({
                    ...s,
                    rect: r,
                  }))
                : [s],
            ),
            ...cornerFloor(opening, slab.base),
          );
        }
      });
      walls.push(...wallAlongU(corridorEdge, rect.u0, rect.u1, y0, y1, doors));
      // Close the ends against the hall and the outside wall.
      for (const u of [rect.u0, rect.u1])
        walls.push(...wallAlongV(u, rect.v0, rect.v1, y0, y1));
    };
    if (floor.layout === 'corridor_ring') {
      if (slab.level === 0 || grand || width < 2 * (RING_DEPTH + corridorWidth))
        throw new Error(
          `${building.id}: floor ${floor.id} cannot have two corridors`,
        );
      const byOrder = (a: Space, b: Space) => (a.order ?? 99) - (b.order ?? 99);
      const on = (side: Space['side']) =>
        spaces.filter((s) => s.side === side).sort(byOrder);
      const [left, right, middle] = [on('left'), on('right'), on('middle')];
      const corner = on('hall');
      if (
        left.length + right.length + middle.length + corner.length <
        spaces.length
      )
        throw new Error(
          `${building.id}: every room of floor ${floor.id} needs a side`,
        );
      // One end of the building only: the hall closes the other end.
      const seg = [...segments].sort((a, b) => b.u1 - b.u0 - (a.u1 - a.u0))[0]!;
      const atLow = seg.u0 < hall.u0;
      const low = interior.v0 + RING_DEPTH,
        high = interior.v1 - RING_DEPTH;
      const block: Rect = {
        u0: seg.u0 + (atLow ? corridorWidth : 0),
        u1: seg.u1 - (atLow ? 0 : corridorWidth),
        v0: low + corridorWidth,
        v1: high - corridorWidth,
      };
      fillStrip({ ...seg, v0: interior.v0, v1: low }, 1, left);
      fillStrip({ ...seg, v0: high, v1: interior.v1 }, -1, right);
      // A number that is left out keeps its place, so the rooms beside it stay where they are.
      const last = Math.max(-1, ...middle.map((s) => s.order ?? -1));
      const places = [
        ...new Set([
          ...Array.from({ length: last + 1 }, (_, i) => i),
          ...middle.map((s) => s.order),
        ]),
      ].map((order) => middle.filter((s) => s.order === order));
      const wells: Rect[] = [];
      const doors: Record<'v0' | 'v1', [number, number][]> = { v0: [], v1: [] };
      const half = (block.v0 + block.v1) / 2;
      slots(
        block.u0,
        block.u1,
        places.length,
        places.map((p) => p[0]?.share ?? 1),
      ).forEach(([a, b], i) => {
        const [first, second] = places[i]!;
        const mid = (a + b) / 2;
        if (i > 0) walls.push(...wallAlongV(a, block.v0, block.v1, y0, y1));
        if (!first) {
          // The walls of the rooms beside it stay, both corridors open into it.
          wells.push({ ...block, u0: a, u1: b });
          for (const side of ['v0', 'v1'] as const)
            doors[side].push([a + BAY_PIER, b - BAY_PIER]);
          return;
        }
        if (second) walls.push(...wallAlongU(half, a, b, y0, y1));
        const put = (
          space: Space,
          side: 'v0' | 'v1',
          v0: number,
          v1: number,
        ) => {
          doors[side].push([mid - DOOR_WIDTH / 2, mid + DOOR_WIDTH / 2]);
          addRoom(
            space,
            { u0: a, u1: b, v0, v1 },
            { u: mid, v: block[side] },
            { u: 0, v: side === 'v0' ? -1 : 1 },
          );
        };
        put(first, 'v1', second ? half : block.v0, block.v1);
        if (second) put(second, 'v0', block.v0, half);
      });
      for (const side of ['v0', 'v1'] as const)
        walls.push(
          ...wallAlongU(block[side], block.u0, block.u1, y0, y1, doors[side]),
        );
      for (const u of [block.u0, block.u1])
        walls.push(...wallAlongV(u, block.v0, block.v1, y0, y1));
      if (corner.length) {
        // At the two outside walls far from the stairs; people come in along the end wall.
        const side = BOARD[0] * CORNER_BOARDS,
          rect: Rect = {
            u0: atLow ? interior.u1 - side : interior.u0,
            u1: atLow ? interior.u1 : interior.u0 + side,
            v0: shaftOnHighV ? interior.v0 : interior.v1 - side,
            v1: shaftOnHighV ? interior.v0 + side : interior.v1,
          };
        if (
          corner.length > 1 ||
          hall.u1 - hall.u0 < side + corridorWidth ||
          voids.some(
            (o) =>
              o.floorId === slab.floorId &&
              o.rect.u0 < rect.u1 &&
              o.rect.u1 > rect.u0 &&
              o.rect.v0 < rect.v1 &&
              o.rect.v1 > rect.v0,
          )
        )
          throw new Error(
            `${building.id}: the hall of floor ${floor.id} has no free corner for ${corner.map((s) => s.id).join(', ')}`,
          );
        const facing = shaftOnHighV ? 1 : -1,
          front = facing > 0 ? rect.v1 : rect.v0,
          // The boards stand just inside the edge.
          line = front - facing * 0.04,
          end = atLow ? rect.u0 + 0.04 : rect.u1 - 0.04;
        addRoom(
          corner[0]!,
          rect,
          {
            u: atLow ? rect.u1 - BOARD[0] / 2 : rect.u0 + BOARD[0] / 2,
            v: front,
          },
          { u: 0, v: facing },
        );
        const room = rooms.at(-1)!;
        room.open = room.doorless = room.corner = true;
        for (const [a, b] of [
          [
            [atLow ? rect.u0 : rect.u0 + BOARD[0], line],
            [atLow ? rect.u1 - BOARD[0] : rect.u1, line],
          ],
          [
            [end, rect.v0],
            [end, rect.v1],
          ],
        ] as [[number, number], [number, number]][])
          boards.push({
            ...wallSeg(a, b, slab.base, slab.base + BOARD[1], 0.06),
            floorId: floor.id,
          });
      }
      floors.push({
        floorId: floor.id,
        level: floor.level,
        label: floor.label,
        base: slab.base,
        top: slab.top,
        rooms,
        corridors: [
          { ...seg, v0: low, v1: block.v0 },
          { ...seg, v0: block.v1, v1: high },
          // The cross corridor at the far end joins the two.
          {
            u0: atLow ? seg.u0 : block.u1,
            u1: atLow ? block.u0 : seg.u1,
            v0: block.v0,
            v1: block.v1,
          },
          ...wells,
        ],
        ...(wells.length ? { wells } : {}),
      });
      return;
    }
    const open = floor.layout !== 'corridor_spine' || spaces.length === 1;
    if (open) {
      // One open room: the largest segment (the hall stays open floor).
      const seg = [...segments].sort((a, b) => b.u1 - b.u0 - (a.u1 - a.u0))[0];
      const rect: Rect = seg
        ? { u0: seg.u0, u1: seg.u1, v0: interior.v0, v1: interior.v1 }
        : { ...hall };
      const back = seg ? spaces.filter((s) => s.side === 'back') : [];
      const main = spaces.filter((s) => !back.includes(s));
      const strip = { ...rect };
      if (back.length) {
        const atLow = seg!.u0 < hall.u0;
        if (atLow) strip.u1 = rect.u0 += BACK_DEPTH;
        else strip.u0 = rect.u1 -= BACK_DEPTH;
      }
      main.forEach((space, i) => {
        const part = slots(rect.u0, rect.u1, main.length)[i]!;
        const r = { ...rect, u0: part[0], u1: part[1] };
        addRoom(
          space,
          r,
          { u: seg && seg.u0 > hall.u0 ? r.u0 : r.u1, v: (r.v0 + r.v1) / 2 },
          { u: seg && seg.u0 > hall.u0 ? -1 : 1, v: 0 },
        );
        // Only the room next to the hall is open to it; the others have partitions.
        if (i !== (seg && seg.u0 > hall.u0 ? 0 : main.length - 1)) return;
        const room = rooms.at(-1)!;
        room.open = true;
        if (!structure?.front || !structure.floors.includes(floor.id))
          room.doorless = true;
      });
      // Partitions between multiple open rooms with a wide opening.
      for (let i = 1; i < rooms.length; i += 1) {
        const u = rooms[i]!.rect.u0;
        walls.push(
          ...wallAlongV(u, interior.v0, interior.v1, y0, y1, [
            [interior.v0 + 1, interior.v0 + 4],
          ]),
        );
      }
      if (back.length) {
        const facing = seg!.u0 < hall.u0 ? 1 : -1,
          line = facing > 0 ? strip.u1 : strip.u0;
        const doors: [number, number][] = [];
        // Rooms of a given depth stand in the two corners; the way between them stays open.
        const cornered = back.some((r) => r.depth);
        const spans = cornered
          ? back.map((r): [number, number] => {
              const deep = r.depth ?? Infinity;
              return r.half === 'high'
                ? [strip.v1 - deep, strip.v1]
                : [strip.v0, strip.v0 + deep];
            })
          : slots(
              strip.v0,
              strip.v1,
              back.length,
              back.map((r) => r.share ?? 1),
            );
        if (cornered) {
          const low = Math.max(
              strip.v0,
              ...spans
                .filter((_, i) => back[i]!.half !== 'high')
                .map((x) => x[1]),
            ),
            high = Math.min(
              strip.v1,
              ...spans
                .filter((_, i) => back[i]!.half === 'high')
                .map((x) => x[0]),
            );
          if (
            high - low < corridorWidth ||
            new Set(back.map((r) => r.half ?? 'low')).size < back.length
          )
            throw new Error(
              `${building.id}: the back rooms of floor ${floor.id} leave no way between them`,
            );
          ways.push({ ...strip, v0: low, v1: high });
          doors.push([low + BAY_PIER, high - BAY_PIER]);
        }
        spans.forEach(([v0, v1], i) => {
          const v = v0 + (v1 - v0) * (back[i]!.doorAt ?? 0.5);
          if (i > 0 && !cornered)
            walls.push(...wallAlongU(v0, strip.u0, strip.u1, y0, y1));
          if (cornered && back[i]!.doorAt === undefined) {
            // Its door is in the side wall, on the way between the two rooms.
            const high = back[i]!.half === 'high',
              u = (strip.u0 + strip.u1) / 2,
              line = high ? v0 : v1;
            addRoom(
              back[i]!,
              { ...strip, v0, v1 },
              { u, v: line },
              { u: 0, v: high ? -1 : 1 },
            );
            rooms.at(-1)!.closed = true;
            walls.push(
              ...wallAlongU(line, strip.u0, strip.u1, y0, y1, [
                [u - DOOR_WIDTH / 2, u + DOOR_WIDTH / 2],
              ]),
            );
            return;
          }
          doors.push([v - DOOR_WIDTH / 2, v + DOOR_WIDTH / 2]);
          addRoom(
            back[i]!,
            { ...strip, v0, v1 },
            { u: line, v },
            { u: facing, v: 0 },
          );
          rooms.at(-1)!.closed = true;
          if (cornered) {
            const side = back[i]!.half === 'high' ? v0 : v1;
            walls.push(...wallAlongU(side, strip.u0, strip.u1, y0, y1));
          }
        });
        walls.push(...wallAlongV(line, strip.v0, strip.v1, y0, y1, doors));
      }
    } else {
      // Corridor spine through each segment; rooms in strips beside it.
      const corridorV = doubleLoaded
        ? [
            (interior.v0 + interior.v1) / 2 - corridorWidth / 2,
            (interior.v0 + interior.v1) / 2 + corridorWidth / 2,
          ]
        : shaftOnHighV
          ? [interior.v1 - corridorWidth, interior.v1]
          : [interior.v0, interior.v0 + corridorWidth];
      const strips: { side: 'left' | 'right'; rect: Rect }[] = [];
      for (const seg of segments) {
        if (doubleLoaded || !shaftOnHighV)
          strips.push({
            side: 'right',
            rect: {
              u0: seg.u0,
              u1: seg.u1,
              v0: corridorV[1]!,
              v1: interior.v1,
            },
          });
        if (doubleLoaded || shaftOnHighV)
          strips.push({
            side: 'left',
            rect: {
              u0: seg.u0,
              u1: seg.u1,
              v0: interior.v0,
              v1: corridorV[0]!,
            },
          });
      }
      // A passage to a door takes the end of its row of rooms.
      if (slab.level === 0)
        for (const { vestibule: v } of entrances.filter((e) => e.through))
          for (const { side, rect } of strips) {
            if ((side === 'left') !== v.v0 < interior.v0) continue;
            if (Math.abs(rect.u0 - v.u0) < 0.01) rect.u0 = v.u1;
            else if (Math.abs(rect.u1 - v.u1) < 0.01) rect.u1 = v.u0;
          }
      const usable = strips.filter((s) => s.rect.v1 - s.rect.v0 >= 2.5);
      // Order spaces: by declared side preference, then data order.
      const want = (s: Space) =>
        s.side === 'left' ? 'left' : s.side === 'right' ? 'right' : undefined;
      const byOrder = (a: Space, b: Space) => (a.order ?? 99) - (b.order ?? 99);
      const queue: Record<string, Space[]> = { left: [], right: [], any: [] };
      for (const s of spaces.sort(byOrder)) queue[want(s) ?? 'any']!.push(s);
      // Assign to strips proportionally to strip length.
      const total = usable.reduce((t, s) => t + (s.rect.u1 - s.rect.u0), 0);
      const capacity = new Map(
        usable.map((s) => [
          s,
          Math.max(
            1,
            Math.round((spaces.length * (s.rect.u1 - s.rect.u0)) / total),
          ),
        ]),
      );
      const assigned = new Map<(typeof usable)[number], Space[]>(
        usable.map((s) => [s, []]),
      );
      const place = (space: Space, side?: 'left' | 'right') => {
        const candidates = usable.filter(
          (s) =>
            (!side ||
              s.side === side ||
              !usable.some((x) => x.side === side)) &&
            (!space.half || (space.half === 'low') === s.rect.u0 < hall.u0),
        );
        if (!candidates.length)
          throw new Error(
            `${building.id}: no rooms at the ${space.half} end for ${space.id}`,
          );
        const strip =
          candidates.find((s) => assigned.get(s)!.length < capacity.get(s)!) ??
          [...candidates].sort(
            (a, b) =>
              assigned.get(a)!.length / capacity.get(a)! -
              assigned.get(b)!.length / capacity.get(b)!,
          )[0]!;
        assigned.get(strip)!.push(space);
      };
      queue.left!.forEach((s) => place(s, 'left'));
      queue.right!.forEach((s) => place(s, 'right'));
      queue.any!.forEach((s) => place(s));
      for (const [strip, list] of assigned) {
        const facing = strip.side === 'right' ? -1 : 1,
          { rect } = strip;
        // A passage to the next block takes a slice out of the row of rooms.
        const cut = links.find(
          (l) =>
            l.floorId === floor.id &&
            l.side === (facing < 0 ? 'v1' : 'v0') &&
            l.from > rect.u0 - 0.01 &&
            l.to < rect.u1 + 0.01,
        );
        if (!cut) {
          fillStrip(rect, facing, list);
          continue;
        }
        const { from, to } = cut;
        cut.way = { ...rect, u0: from, u1: to };
        const part = (from - rect.u0) / (from - rect.u0 + rect.u1 - to),
          k = nearestSplit(
            list.map((x) => x.share ?? 1),
            part,
          );
        fillStrip({ ...rect, u1: from }, facing, list.slice(0, k));
        fillStrip({ ...rect, u0: to }, facing, list.slice(k));
      }
      for (const l of links)
        if (
          l.floorId === floor.id &&
          !l.way &&
          !opensFreely(l, hall, corridorV, interior)
        )
          throw new Error(
            `${building.id}: passage ${l.id} would open into a room`,
          );
      floors.push({
        floorId: floor.id,
        level: floor.level,
        label: floor.label,
        base: slab.base,
        top: slab.top,
        rooms,
        corridors: [
          {
            u0: interior.u0,
            u1: interior.u1,
            v0: corridorV[0]!,
            v1: corridorV[1]!,
          },
        ],
      });
      return;
    }
    floors.push({
      floorId: floor.id,
      level: floor.level,
      label: floor.label,
      base: slab.base,
      top: slab.top,
      rooms,
      ...(ways.length ? { ways } : {}),
    });
  });

  if (second) {
    ramps.push(second);
    // Rails round the opening, but not where people come up and not along a room.
    const { rect, y1 } = second,
      { rooms } = floors[from + 1]!;
    const rail = (a: [number, number], b: [number, number]) =>
      walls.push(wallSeg(a, b, y1, y1 + RAIL_HEIGHT, 0.12));
    rail([rect.u0, rect.v0], [rect.u0, rect.v1]);
    for (const v of [rect.v0, rect.v1])
      if (
        !rooms.some(
          ({ rect: r }) =>
            r.u0 < rect.u0 + 0.2 &&
            r.u1 > rect.u1 &&
            Math.min(Math.abs(r.v0 - v), Math.abs(r.v1 - v)) < 0.02,
        )
      )
        rail([rect.u0, v], [rect.u1, v]);
  }
  if (grand) {
    const parts = grandStairParts(
      grand,
      hall,
      lowest.base,
      upstairs && floors[1]?.corridors?.[0],
    );
    slabs.push(...parts.slabs);
    walls.push(...parts.walls);
  }
  if (curve && !curved)
    throw new Error(
      `${building.id}: no opening over floor ${curve.floor} for the curved stair`,
    );
  const steps = entrances.flatMap((e) => outdoorSteps(e, ground));
  const { columns, screens } = hallStructure(
    structure,
    floors,
    { interior, hall, shaft, voids, entrances },
    ramps.length > 0,
  );

  return {
    buildingId: building.id,
    ground,
    frame,
    interior,
    vestibule: main.vestibule,
    hall,
    shaft,
    lane,
    door: {
      position: main.position,
      edge: main.edge,
      width: main.width,
      height: main.height,
    },
    doors: entrances.map(
      ({
        id,
        position,
        edge,
        width,
        height,
        vestibule,
        through,
        aside,
        room,
      }) => ({
        id,
        position,
        edge,
        width,
        height,
        vestibule,
        ...(through ? { through } : {}),
        ...(aside ? { aside } : {}),
        ...(room ? { room } : {}),
      }),
    ),
    floors,
    walls,
    slabs,
    ramps,
    ...(second ? { exit: second } : {}),
    voids,
    columns,
    screens,
    boards,
    ...(grand ? { grand } : {}),
    ...(curved ? { curve: curved } : {}),
    ...(middle.length ? { middle } : {}),
    terraces,
    links,
    steps,
    layoutConfidence: 'placeholder',
  };
}

/** How many of the rooms in a row stand before a gap that has `part` of the free length on that side. */
function nearestSplit(shares: readonly number[], part: number): number {
  const total = shares.reduce((t, s) => t + s, 0);
  let best = 0,
    off = part,
    sum = 0;
  shares.forEach((s, i) => {
    sum += s / total;
    if (Math.abs(sum - part) >= off) return;
    off = Math.abs(sum - part);
    best = i + 1;
  });
  return best;
}

/** A passage that opens into the hall or at the end of the corridor needs no way between rooms. */
const opensFreely = (
  { side, from, to }: LinkCut,
  hall: Rect,
  corridor: readonly number[],
  interior: Rect,
) =>
  side.startsWith('u')
    ? (from > corridor[0]! - 0.05 && to < corridor[1]! + 0.05) ||
      Math.abs(hall[side as 'u0' | 'u1'] - interior[side]) < 3
    : from > hall.u0 - 3 && to < hall.u1 + 3;

/** Walls round the legs of a passage, open where two legs meet and at both ends. */
function legWalls(cut: LinkCut, interior: Rect, y0: number, y1: number) {
  const legs = cut.legs ?? [];
  return legs.flatMap(({ rect, door }) =>
    door
      ? []
      : (['u0', 'u1', 'v0', 'v1'] as const).flatMap((side) => {
          const at = rect[side],
            long = side.startsWith('v'),
            [from, to] = long ? [rect.u0, rect.u1] : [rect.v0, rect.v1];
          const open: [number, number][] = legs.flatMap(({ rect: r }) =>
            r !== rect && Math.abs(r[OPPOSITE[side]] - at) < 0.01
              ? [long ? [r.u0, r.u1] : [r.v0, r.v1]]
              : [],
          );
          if (cut.mouth?.side === side && Math.abs(cut.mouth.at - at) < 0.01)
            open.push([cut.mouth.from, cut.mouth.to]);
          if (
            side === OPPOSITE[cut.side] &&
            Math.abs(interior[cut.side] - at) < 0.01
          )
            open.push([cut.from, cut.to]);
          const inside = open
            .map(([a, b]): [number, number] => [
              Math.max(a, from),
              Math.min(b, to),
            ])
            .filter(([a, b]) => b - a > 0.05);
          return long
            ? wallAlongU(at, from, to, y0, y1, inside)
            : wallAlongV(at, from, to, y0, y1, inside);
        }),
  );
}
const OPPOSITE = { u0: 'u1', u1: 'u0', v0: 'v1', v1: 'v0' } as const;

/** Columns and glass front of the open floors named in `spec`. */
function hallStructure(
  spec: HallStructure | undefined,
  floors: FloorLayout[],
  at: Pick<InteriorLayout, 'interior' | 'hall' | 'shaft' | 'voids'> & {
    entrances: EntrancePlan[];
  },
  stairs: boolean,
): Pick<InteriorLayout, 'columns' | 'screens'> {
  const columns: InteriorLayout['columns'] = [],
    screens: InteriorLayout['screens'] = [];
  for (const floorId of spec?.floors ?? []) {
    const index = floors.findIndex((f) => f.floorId === floorId);
    const floor = floors[index],
      room = floor?.rooms[0];
    if (!spec || !floor || !room || floor.corridors)
      throw new Error(`Hall structure: ${floorId} is not an open floor`);
    const cu = (room.rect.u0 + room.rect.u1) / 2 + (spec.shift ?? 0),
      cv = (room.rect.v0 + room.rect.v1) / 2;
    // The stairs, the atrium above and the way in from every door stay free.
    const keep: Rect[] = [
      ...(stairs ? [at.shaft] : []),
      ...at.voids
        .filter((o) => o.floorId === floors[index + 1]?.floorId)
        .map((o) => o.rect),
      ...(floor.level === 0
        ? at.entrances.map(({ vestibule: v, alongU, room: into }) =>
            into
              ? { ...v, v0: v.v0 - DOOR_CLEAR, v1: v.v1 + DOOR_CLEAR }
              : alongU
                ? { ...v, u0: at.interior.u0, u1: at.interior.u1 }
                : { ...v, v0: at.interior.v0, v1: at.interior.v1 },
          )
        : []),
    ];
    const half = spec.size / 2;
    const spots = [
      ...spec.u.flatMap((u) => spec.v.map((v) => [u, v] as const)),
      ...(spec.extra ?? []),
    ];
    for (const [du, dv] of spots) {
      const u = cu + du,
        v = cv + dv;
      if (!inRect(at.interior, u, v, -half - 0.3)) continue;
      if (keep.some((r) => inRect(r, u, v, half + 0.02))) continue;
      if (floor.rooms.some((r) => r.closed && inRect(r.rect, u, v, half + 1)))
        continue;
      columns.push({
        floorId,
        rect: { u0: u - half, u1: u + half, v0: v - half, v1: v + half },
        top: floor.top - SLAB,
        thickness: floor.top - SLAB - floor.base,
      });
    }
    if (!spec.front) continue;
    const { openings, height } = spec.front;
    const line = room.door.u;
    for (const w of wallAlongV(
      line,
      at.interior.v0,
      at.interior.v1,
      floor.base,
      floor.base + height,
      openings.map(([o, width]) => [cv + o - width / 2, cv + o + width / 2]),
    ))
      screens.push({ ...w, thickness: 0.1, floorId });
  }
  return { columns, screens };
}

function roomOf(
  space: Space,
  floor: Building['floors'][number],
  base: number,
  rect: Rect,
  door: { u: number; v: number },
  doorFacing: { u: number; v: number },
  frame: Frame,
): RoomLayout {
  const c = toWorld(frame, (rect.u0 + rect.u1) / 2, (rect.v0 + rect.v1) / 2);
  return {
    spaceId: space.id,
    ...(space.code ? { code: space.code } : {}),
    ...(space.capacity ? { capacity: space.capacity } : {}),
    ...(space.seating ? { seating: space.seating } : {}),
    ...(space.plate ? { plate: space.plate } : {}),
    name: space.name,
    kind: space.kind,
    confidence: space.confidence,
    floorId: floor.id,
    level: floor.level,
    rect,
    door,
    doorFacing,
    anchor: [c[0], base, c[1]],
    polygon: rectPolygon(frame, rect),
  };
}

/** Which room (if any) contains a world point on a given floor. */
export function roomAt(
  layout: InteriorLayout,
  point: Vec2,
  floorId: string,
): RoomLayout | undefined {
  const [u, v] = toLocal(layout.frame, point);
  return layout.floors
    .find((f) => f.floorId === floorId)
    ?.rooms.find((r) => inRect(r.rect, u, v));
}

/** Floor the feet height belongs to inside this building. */
export function floorAt(layout: InteriorLayout, y: number): FloorLayout {
  let current = layout.floors[0]!;
  for (const f of layout.floors) if (y >= f.base - 0.6) current = f;
  return current;
}

/** Whether feet at local (u, v) and height y are on a stair of this building. */
export const onStairs = (
  layout: Pick<InteriorLayout, 'shaft' | 'grand' | 'curve' | 'exit' | 'middle'>,
  u: number,
  v: number,
  y: number,
): boolean =>
  layout.grand
    ? onGrandStair(layout.grand, u, v, y)
    : inRect(layout.shaft, u, v) ||
      Boolean(layout.curve && onCurve(layout.curve, u, v, y)) ||
      Boolean(layout.middle?.some((f) => onMiddleFlight(f, u, v, y))) ||
      // Under the second stairs is nobody, above them they are open.
      Boolean(
        layout.exit &&
        inRect(layout.exit.rect, u, v) &&
        y > layout.exit.y0 - 0.1 &&
        y < layout.exit.y1 + 0.1,
      );

/** True when a world point is inside the interior (or vestibule) of the building. */
export function insideInterior(layout: InteriorLayout, point: Vec2): boolean {
  const [u, v] = toLocal(layout.frame, point);
  return (
    inRect(layout.interior, u, v) ||
    layout.doors.some((d) => inRect(d.vestibule, u, v, 0.05)) ||
    layout.terraces.some((t) => inRect(t.passage, u, v, 0.05)) ||
    layout.links.some((l) => l.legs?.some((leg) => inRect(leg.rect, u, v)))
  );
}

// ---- Colliders (simplified boxes; never from render meshes) ----

const yawOf = (f: Frame) => Math.atan2(-f.u[1], f.u[0]);

/** Box colliders for walls, slabs and stair ramps of one interior. */
export function interiorColliders(layout: InteriorLayout): StaticCollider[] {
  const f = layout.frame;
  const yaw = yawOf(f);
  const out: StaticCollider[] = [];
  [...layout.walls, ...layout.screens, ...layout.boards].forEach((w, i) => {
    const a = toWorld(f, w.a[0], w.a[1]),
      b = toWorld(f, w.b[0], w.b[1]);
    const dx = b[0] - a[0],
      dz = b[1] - a[1];
    out.push({
      kind: 'box',
      id: `interior:${layout.buildingId}:wall:${i}`,
      center: [(a[0] + b[0]) / 2, (w.y0 + w.y1) / 2, (a[1] + b[1]) / 2],
      // Extend by half the thickness so corners close.
      halfExtents: [
        Math.hypot(dx, dz) / 2 + w.thickness / 2,
        (w.y1 - w.y0) / 2,
        w.thickness / 2,
      ],
      rotationY: Math.atan2(-dz, dx),
    });
  });
  const flat = (s: Slab, id: string) => {
    const c = toWorld(
      f,
      (s.rect.u0 + s.rect.u1) / 2,
      (s.rect.v0 + s.rect.v1) / 2,
    );
    out.push({
      kind: 'box',
      id: `interior:${layout.buildingId}:${id}`,
      center: [c[0], s.top - s.thickness / 2, c[1]],
      halfExtents: [
        (s.rect.u1 - s.rect.u0) / 2,
        s.thickness / 2,
        (s.rect.v1 - s.rect.v0) / 2,
      ],
      rotationY: yaw,
    });
  };
  layout.slabs.forEach((s, i) => flat(s, `slab:${i}`));
  layout.steps.forEach((s, i) => flat(s, `step:${i}`));
  layout.columns.forEach((s, i) => flat(s, `column:${i}`));
  // M10 room doors: one leaf per doorway. Physics enables the collider only
  // while the door is shut; the navmesh ignores "door:" colliders.
  for (const floor of layout.floors)
    for (const room of floor.rooms) {
      if (!hasDoorLeaf(room)) continue;
      const c = toWorld(f, room.door.u, room.door.v);
      const along = toWorld(f, -room.doorFacing.v, room.doorFacing.u);
      const dx = along[0] - f.origin[0],
        dz = along[1] - f.origin[1];
      out.push({
        kind: 'box',
        id: `door:${room.spaceId}`,
        center: [c[0], room.anchor[1] + DOOR_LEAF_HEIGHT / 2, c[1]],
        halfExtents: [DOOR_WIDTH / 2, DOOR_LEAF_HEIGHT / 2, 0.06],
        rotationY: Math.atan2(-dz, dx),
      });
    }
  layout.ramps.forEach((r, i) => {
    const t = 0.2;
    const run = r.rect.u1 - r.rect.u0,
      rise = r.y1 - r.y0;
    const angle = Math.atan2(rise, run);
    const uMid = (r.rect.u0 + r.rect.u1) / 2 + Math.sin(angle) * (t / 2);
    const yMid = (r.y0 + r.y1) / 2 - Math.cos(angle) * (t / 2);
    const c = toWorld(f, uMid, (r.rect.v0 + r.rect.v1) / 2);
    out.push({
      kind: 'box',
      id: `interior:${layout.buildingId}:ramp:${i}`,
      center: [c[0], yMid, c[1]],
      halfExtents: [
        Math.hypot(run, rise) / 2,
        t / 2,
        (r.rect.v1 - r.rect.v0) / 2,
      ],
      rotationY: yaw,
      tiltZ: angle,
    });
    if (r === layout.exit) return; // walls on both sides
    // Rail beside the steps. The level one of the floor only reaches to its own height;
    // this one starts where its top end does not stick out in front of the first step.
    const { shaft, interior } = layout,
      v = Math.abs(shaft.v1 - interior.v1) < 0.01 ? shaft.v0 : shaft.v1,
      from = Math.sin(angle) * RAIL_HEIGHT;
    out.push(
      slopeBox(
        {
          from: [r.rect.u0 + from, v],
          to: [r.rect.u1, v],
          y0: r.y0 + (rise * from) / run,
          y1: r.y1,
          width: 0.12,
          low: 0.1,
          high: RAIL_HEIGHT,
        },
        `interior:${layout.buildingId}:rail:${i}`,
        (u, w) => toWorld(f, u, w),
      ),
    );
  });
  if (layout.curve)
    curveSlopes(layout.curve).forEach((s, i) =>
      out.push(
        slopeBox(s, `interior:${layout.buildingId}:curve:${i}`, (u, v) =>
          toWorld(f, u, v),
        ),
      ),
    );
  layout.middle
    ?.flatMap(middleSlopes)
    .forEach((s, i) =>
      out.push(
        slopeBox(s, `interior:${layout.buildingId}:middle:${i}`, (u, v) =>
          toWorld(f, u, v),
        ),
      ),
    );
  for (const t of layout.terraces)
    out.push(...terraceColliders(t, layout.buildingId));
  if (layout.grand)
    grandStairSlopes(layout.grand).forEach((s, i) =>
      out.push(
        slopeBox(s, `interior:${layout.buildingId}:stair:${i}`, (u, v) =>
          toWorld(f, u, v),
        ),
      ),
    );
  return out;
}

/** Part of the way from `a` to `b` (0..1) inside a rectangle, if any. */
function clipLine(
  r: Rect,
  [au, av]: readonly [number, number],
  [bu, bv]: readonly [number, number],
): [number, number] | undefined {
  let t0 = 0,
    t1 = 1;
  for (const [p, d, low, high] of [
    [au, bu - au, r.u0, r.u1],
    [av, bv - av, r.v0, r.v1],
  ] as const) {
    if (Math.abs(d) < 1e-9) {
      if (p < low || p > high) return undefined;
      continue;
    }
    const s = (low - p) / d,
      e = (high - p) / d;
    t0 = Math.max(t0, Math.min(s, e));
    t1 = Math.min(t1, Math.max(s, e));
  }
  return t1 > t0 ? [t0, t1] : undefined;
}

/** Holes that passages between blocks make in the outlines they cross, by building. */
function passageOpenings(campus: Campus, layouts: readonly InteriorLayout[]) {
  type Hole = {
    edge: number;
    center: Vec2;
    width: number;
    height: number;
    bottom: number;
  };
  const out = new Map<string, Hole[]>();
  for (const l of layouts)
    for (const link of l.links)
      for (const { rect, door, rise } of link.legs ?? []) {
        if (door) continue;
        const floor = l.floors.find((f) => f.floorId === link.floorId)!;
        // Nothing of the outline reaches below the ground.
        if (floor.top <= l.ground + 0.01) continue;
        for (const { id, footprint } of campus.buildings)
          footprint?.forEach((a, edge) => {
            const b = footprint[(edge + 1) % footprint.length]!,
              part = clipLine(rect, toLocal(l.frame, a), toLocal(l.frame, b));
            if (!part) return;
            const at = (part[0] + part[1]) / 2,
              width =
                (part[1] - part[0]) * Math.hypot(b[0] - a[0], b[1] - a[1]);
            if (width < 0.05) return;
            const holes = out.get(id) ?? [];
            out.set(id, holes);
            holes.push({
              edge,
              center: [a[0] + (b[0] - a[0]) * at, a[1] + (b[1] - a[1]) * at],
              width,
              // The other block may lie lower: no kerb in its wall.
              bottom: floor.base + Math.min(0, 2 * rise),
              height: floor.top - SLAB - floor.base - Math.min(0, 2 * rise),
            });
          });
      }
  return out;
}

/** Everything the physics world needs for the campus with these interiors. */
export function campusPhysicsInput(
  campus: Campus,
  layouts: InteriorLayout[],
  staticCollidersFn: (
    campus: Campus,
    doors: Record<
      string,
      {
        edge: number;
        center: Vec2;
        width: number;
        height: number;
        bottom?: number;
      }[]
    >,
  ) => StaticCollider[],
) {
  const passages = passageOpenings(campus, layouts);
  const doors = Object.fromEntries(
    layouts.map((l) => [
      l.buildingId,
      [
        ...l.doors.map((d) => ({
          edge: d.edge,
          center: d.position,
          width: d.width,
          height: d.height,
          ...(l.ground ? { bottom: l.ground } : {}),
        })),
        ...l.terraces.map((t) => t.opening),
        ...(passages.get(l.buildingId) ?? []),
      ],
    ]),
  );
  return {
    colliders: [
      ...staticCollidersFn(campus, doors),
      ...layouts.flatMap(interiorColliders),
    ],
    groundHoles: layouts.map((l) => rectPolygon(l.frame, l.interior)),
  };
}
