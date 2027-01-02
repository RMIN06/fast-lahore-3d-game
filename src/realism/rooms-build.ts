import * as THREE from 'three';
import { LEAF } from './glass-doors';
import { BOARD, cornersOf, inRect, outlineOf } from '../systems/interior';
import type {
  FloorLayout,
  InteriorLayout,
  Opening as FloorOpening,
  Ramp,
  Rect,
} from '../systems/interior';
import { boxOf, barOf, finish, PATTERN, RoomMesh } from './rooms-mesh';
import type { Finish, LightSource, V3, V4 } from './rooms-mesh';
import { lightAt, lightGroups } from './rooms-light';
import type { RoomLight } from './rooms-light';
import {
  FRIEZE,
  lightIndex,
  SOFFIT,
  wallIndex,
  windowIndex,
} from './rooms-materials';
import {
  boardClear,
  clipTo,
  cut,
  FACE,
  FACING,
  freeSpans,
  planFloor,
  PORTAL_TOP,
  railsOf,
  SIDES,
  underLanding,
  windowCentres,
  windowWidth,
  PICTURE_FRAME,
  cellAt,
  picturesOn,
} from './rooms-plan';
import type { Cell, Opening, Side, SideName } from './rooms-plan';
import { SIGN_SIZE, WORDS } from './rooms-signs';
import type { SignSheet } from './rooms-signs';
import {
  balustrade,
  clockSpot,
  newel,
  curvedStairOf,
  middleStairsOf,
  stairHallOf,
  steelRail,
  steelWallRail,
} from './rooms-stairs';
import {
  balconyOf,
  beamLines,
  hallLook,
  raysOf,
  rosettesOf,
  structureOf,
  zoneRects,
} from './rooms-structure';
import {
  blockStyle,
  cellStyleOf,
  PICTURE_SIZE,
  ROOM_STYLES,
  type Lockers,
} from './rooms-style';

/**
 * Builds the visible shell of one floor: floors, walls with real openings, ceilings,
 * windows, door frames, stairs, balustrades and signs, one mesh per material and part.
 * All shapes come from the layout and data/details/interiors.json. Main thread only.
 *
 * @example
 * const model = atOnce(buildFloor(layout, layout.floors[1]!, signSheet(layout)));
 * model.pieces.filter((p) => p.part === 'core'); // hall, corridors, stairs
 */

/** core = hall, corridors, entrance, open rooms; rooms = behind doors; upper = only seen from inside; link = passages. */
export type Part = 'core' | 'rooms' | 'upper' | 'link';
export interface Piece {
  part: Part;
  material: string;
  geometry: THREE.BufferGeometry;
}
/** x, y, z, height, lamp light, daylight of every baluster. */
export interface FloorModel {
  floorId: string;
  pieces: Piece[];
  balusters: Float32Array;
  triangles: number;
  dispose: () => void;
}

const STEP = 1.1;
const TRAY_DROP = 0.2,
  TRAY_WIDTH = 0.62;
const BLACK = finish('#17181a', 0.55),
  STEEL = finish('#9a9da0', 1, PATTERN.metal),
  WHITE = finish('#e9e8e2', 0.12),
  PLASTIC = finish('#dcdad2', 0.35),
  TILE = finish('#f1f0eb', 0.75),
  JOINT = finish('#b9b7af', 0.1);
const GRILLE = finish('#3a3d40'),
  STONE = finish('#cfc6b4', 0.55, PATTERN.stone),
  NOSING = finish('#3c332b', 0.4);
const COVE = finish('#ffe2b4', 0, PATTERN.glow, 0.42);

/** Height of a pointed arch over its springing line, q = 0 at the side .. 1 in the middle. */
const pointed = (q: number) => 0.62 * Math.sqrt(1 - (1 - q) ** 2) + 0.38 * q;
const area = (r: Rect) => Math.max(0, r.u1 - r.u0) * Math.max(0, r.v1 - r.v0);
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};

export class Builder {
  private readonly meshes = new Map<string, RoomMesh>();
  readonly balusters: number[] = [];
  readonly frieze: boolean;
  readonly wood: Finish;
  readonly doorWood: Finish;
  /** The rails of the flights are steel, not turned wood. */
  readonly steel: boolean;
  readonly stairs: boolean;
  /** Plain floor of the entrance passages. */
  readonly lobbyFloor: string;
  constructor(
    readonly layout: InteriorLayout,
    readonly floor: FloorLayout,
    readonly sheet: SignSheet,
    readonly cells: Cell[],
    readonly lights: Map<Cell, RoomLight>,
  ) {
    const block = blockStyle(layout.buildingId);
    this.frieze = block.frieze;
    this.wood = finish(block.wood, 0.62, PATTERN.wood);
    this.doorWood = finish(block.door, 0.42, PATTERN.wood);
    this.steel = block.stairRail === 'steel';
    this.stairs = layout.ramps.length > 0;
    this.lobbyFloor = cellStyleOf(layout.buildingId, 'vestibule').floor;
  }

  mesh(part: Part, material: string): RoomMesh {
    const key = `${part}|${material}`;
    let m = this.meshes.get(key);
    if (!m) this.meshes.set(key, (m = new RoomMesh()));
    return m;
  }
  /** One turned post; lit by the average from above and all round. */
  baluster(x: number, y: number, z: number, h: number, light: RoomLight): void {
    let lamp = 0,
      day = 0;
    for (const [nx, ny, nz] of AROUND) {
      lightAt(light, x, y + h, z, nx, ny, nz, out);
      lamp += out[0] * 0.23;
      day += out[1] * 0.23;
    }
    this.balusters.push(x, y, z, h, lamp, day);
  }
  *finish(): Generator<undefined, FloorModel> {
    const pieces: Piece[] = [];
    let triangles = 0;
    for (const [key, m] of this.meshes) {
      yield;
      const geometry = m.geometry();
      if (!geometry) continue;
      const [part, material] = key.split('|') as [Part, string];
      triangles += m.triangles;
      pieces.push({ part, material, geometry });
    }
    return {
      floorId: this.floor.floorId,
      pieces,
      balusters: new Float32Array(this.balusters),
      triangles,
      dispose: () => pieces.forEach((p) => p.geometry.dispose()),
    };
  }
}

// ---- One wall side as a flat board: s along it, h above the floor, d into the room ----

class Board {
  readonly u: boolean;
  readonly sign: number;
  readonly normal: V3;
  readonly along: V3;
  constructor(
    readonly cell: Cell,
    readonly side: Side,
  ) {
    this.u = side.name[0] === 'u';
    this.sign = side.name[1] === '0' ? 1 : -1;
    this.normal = this.u ? [this.sign, 0, 0] : [0, 0, this.sign];
    this.along = this.u ? [0, 0, 1] : [1, 0, 0];
  }
  at(s: number, h: number, d = 0): V3 {
    const p = this.side.at + this.sign * d,
      y = this.cell.y0 + h;
    return this.u ? [p, y, s] : [s, y, p];
  }
  box(
    m: RoomMesh,
    s0: number,
    s1: number,
    h0: number,
    h1: number,
    d0: number,
    d1: number,
    f: Finish,
    light: LightSource,
  ): void {
    const a = this.side.at + this.sign * d0,
      b = this.side.at + this.sign * d1,
      y = this.cell.y0;
    // The face against the wall is never seen when the box starts at the wall.
    const back =
      Math.abs(d0) < 0.001
        ? this.u
          ? this.sign > 0
            ? 'x'
            : 'X'
          : this.sign > 0
            ? 'z'
            : 'Z'
        : '';
    const lo = Math.min(a, b),
      hi = Math.max(a, b);
    if (this.u) boxOf(m, lo, hi, y + h0, y + h1, s0, s1, f, light, back);
    else boxOf(m, s0, s1, y + h0, y + h1, lo, hi, f, light, back);
  }
  /** Flat printed sign standing 1 cm off the wall. */
  sign2(
    m: RoomMesh,
    s: number,
    h: number,
    size: readonly [number, number],
    place: Rect,
    light: LightSource,
    glow = 0,
    d = 0.012,
  ): void {
    const [w, t] = size;
    // Reading direction: left to right as seen from inside the room.
    const dir = this.u ? this.sign : -this.sign;
    const l = s - (dir * w) / 2,
      r = s + (dir * w) / 2;
    // Seen from the room the text must not be mirrored.
    const [a, b] = this.readsForward() ? [l, r] : [r, l];
    m.quad(
      [
        this.at(a, h - t / 2, d),
        this.at(b, h - t / 2, d),
        this.at(b, h + t / 2, d),
        this.at(a, h + t / 2, d),
      ],
      this.normal,
      [
        [place.u0, place.v0, 0, 0],
        [place.u1, place.v0, 0, 0],
        [place.u1, place.v1, 0, 0],
        [place.u0, place.v1, 0, 0],
      ],
      [glow, 0, 0, 0],
      light,
    );
  }
  /** Whether going from l to r above is left to right for the viewer. */
  private readsForward(): boolean {
    const dir = this.u ? this.sign : -this.sign;
    // Viewer looks along -normal with y up: right = up x normal.
    const right: V3 = [this.normal[2], 0, -this.normal[0]];
    return (this.along[0] * right[0] + this.along[2] * right[2]) * dir > 0;
  }
}

/** Splits a wall into rectangles around its openings. */
function wallParts(
  from: number,
  to: number,
  y0: number,
  y1: number,
  holes: readonly Opening[],
): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  const cuts = [
    ...new Set([
      from,
      to,
      ...holes.flatMap((o) => [Math.max(from, o.a), Math.min(to, o.b)]),
    ]),
  ].sort((a, b) => a - b);
  let pending: [number, number, number, number] | undefined;
  for (let i = 0; i + 1 < cuts.length; i += 1) {
    const a = cuts[i]!,
      b = cuts[i + 1]!,
      mid = (a + b) / 2;
    if (b - a < 0.001) continue;
    const here = holes
      .filter((o) => o.a < mid && o.b > mid)
      .sort((p, q) => p.y0 - q.y0);
    if (!here.length) {
      if (pending && Math.abs(pending[1] - a) < 0.001) pending[1] = b;
      else {
        if (pending) out.push(pending);
        pending = [a, b, y0, y1];
      }
      continue;
    }
    let y = y0;
    for (const o of here) {
      if (o.y0 > y + 0.001) out.push([a, b, y, Math.min(o.y0, y1)]);
      y = Math.max(y, o.y1);
    }
    if (y1 > y + 0.001) out.push([a, b, y, y1]);
  }
  if (pending) out.push(pending);
  return out;
}

export function* buildFloor(
  layout: InteriorLayout,
  floor: FloorLayout,
  sheet: SignSheet,
): Generator<undefined, FloorModel> {
  const cells = planFloor(layout, floor);
  const b = new Builder(layout, floor, sheet, cells, lightGroups(cells));
  for (const cell of cells) {
    yield;
    floorOf(b, cell);
    if (cell.style.dome) domeCeiling(b, cell);
    else ceilingOf(b, cell);
    for (const name of SIDES) {
      yield;
      sideOf(b, cell, cell.sides[name]);
    }
    yield;
    if (cell.kind === 'hall' && layout.grand) stairHallOf(b, cell);
    if (cell.kind === 'hall' && layout.curve?.floorId === floor.floorId)
      curvedStairOf(b, b.lights.get(cell)!);
    yield;
    if (cell.kind === 'hall') receptionOf(b, cell);
    lockersOf(b, cell);
    for (const name of SIDES) picturesOf(b, cell, name);
    airCon(b, cell);
  }
  yield;
  holesOf(b);
  const look = hallLook(b);
  if (look) structureOf(b, look);
  yield;
  if (layout.voids.some((v) => v.floorId === floor.floorId)) {
    // Glass over the opening, or a plaster rosette with its chain.
    // Nothing hangs where the next floor is open as well.
    const above = layout.floors.find((f) => f.level === floor.level + 1);
    if (
      !skylightsOf(b) &&
      !layout.voids.some((v) => v.floorId === above?.floorId)
    )
      rosettesOf(b);
    if (ROOM_STYLES.structures[layout.buildingId]?.balcony) balconyOf(b);
    raysOf(b);
  }
  yield;
  if (b.stairs) stairsOf(b);
  middleStairsOf(b);
  for (const v of layout.voids)
    if (v.floorId === floor.floorId && v.rect.grid) gridOf(b, v.rect);
  yield;
  railingsOf(b);
  yield;
  cornerSign(b);
  wordSigns(b);
  linksOf(b);
  return yield* b.finish();
}

const openMask = (c: Cell) =>
  SIDES.reduce((m, n, i) => m + (c.sides[n].open ? 2 ** i : 0), 0);
const partOf = (c: Cell): Part => c.zone;
/** Ways off a gallery belong to the upper part of the hall. */
const openPart = (c: Cell, o: Opening): Part =>
  c.style.gallery && o.y0 >= c.style.gallery - 0.1 ? 'upper' : partOf(c);

function floorOf(b: Builder, c: Cell): void {
  const { box } = c,
    W = box.u1 - box.u0,
    D = box.v1 - box.v0;
  const light = b.lights.get(c)!;
  const m = b.mesh(partOf(c), `floor:${c.style.floor}`);
  // Windows that follow the plain rule along the whole side also cast the sun patches.
  let mask = 0,
    front = 0,
    clear = 0;
  SIDES.forEach((n, i) => {
    const s = c.sides[n];
    if (
      s.regular &&
      s.openings.some((o) => o.kind === 'window') &&
      Math.abs(s.to - s.from - (n[0] === 'u' ? D : W)) < 0.02
    )
      mask += 2 ** i;
    if (s.front)
      [front, clear] = [i + 1, boardClear(s.to - s.from, c.style.board)];
  });
  // A glass front is an edge for the inlay lines of the hall behind it.
  const screen = b.layout.screens.find((s) => s.floorId === b.floor.floorId);
  if (c.kind === 'hall' && screen && Math.abs(screen.a[0] - c.rect.u0) < 0.2)
    clear = screen.a[0] - box.u0;
  const info: V4 = [
    mask,
    windowIndex(c.level < 0 ? 'none' : c.style.window),
    lightIndex(c.style.light),
    wallIndex(c.style.wall),
  ];
  const more: V4 = [c.y1 - c.y0, clear, front, openMask(c)];
  // Doorways: the floor runs on to the middle of the wall.
  const look = c.kind === 'vestibule' ? undefined : hallLook(b);
  const zones = look
    ? zoneRects(look, b.floor.rooms[0]!.rect)
        .map((z) => ({ ...z, rect: clipTo(z.rect, c.rect) }))
        .filter((z) => area(z.rect) > 0)
    : [];
  const areas = [
    ...cut(c.rect, [...c.floorHoles, ...zones.map((z) => z.rect)]).map((r) => ({
      r,
      mesh: m,
    })),
    ...zones.map((z) => ({
      r: z.rect,
      mesh: b.mesh(partOf(c), `floor:${z.floor}`),
    })),
  ];
  const { grand } = b.layout;
  if (c.kind === 'hall' && grand) {
    // The inlaid star lies in the open part before the stair, plain marble beside it.
    const foot = grand.flights[0].from[1],
      far = FACING[grand.side];
    const open: Rect = { ...c.rect, [grand.side]: foot },
      beside: Rect = { ...c.rect, [far]: foot };
    marble(b, c, open, c.style.floor, grand.side);
    marble(b, c, beside, b.lobbyFloor, far);
    return;
  }
  for (const { r, mesh } of areas) {
    const du = r.u1 - r.u0,
      dv = r.v1 - r.v0;
    mesh.grid(
      [r.u0, c.y0, r.v0],
      [du, 0, 0],
      [0, 0, dv],
      [0, 1, 0],
      STEP,
      (x, y) => [r.u0 + du * x - box.u0, r.v0 + dv * y - box.v0, W, D],
      info,
      more,
      light,
    );
  }
  cornerPieces(c.floorHoles, (points) =>
    m.patch(
      points.map(([u, v]): V3 => [u, c.y0, v]) as [V3, V3, V3],
      [0, 1, 0],
      STEP,
      ([u, , v]) => [u - box.u0, v - box.v0, W, D],
      info,
      more,
      light,
    ),
  );
}

/** Floor or ceiling is there in the corners of eight-sided openings. */
function cornerPieces(
  holes: readonly FloorOpening[],
  draw: (points: [number, number][]) => void,
): void {
  for (const hole of holes) for (const points of cornersOf(hole)) draw(points);
}

/** Floor of one part of a hall, with its own inlay; `open` is the side where the hall goes on. */
function marble(
  b: Builder,
  c: Cell,
  r: Rect,
  floor: string,
  open: SideName,
): void {
  const du = r.u1 - r.u0,
    dv = r.v1 - r.v0;
  b.mesh(partOf(c), `floor:${floor}`).grid(
    [r.u0, c.y0, r.v0],
    [du, 0, 0],
    [0, 0, dv],
    [0, 1, 0],
    STEP,
    (x, y) => [du * x, dv * y, du, dv],
    [0, 0, lightIndex(c.style.light), wallIndex(c.style.wall)],
    [c.y1 - c.y0, 0, 0, 2 ** SIDES.indexOf(open)],
    b.lights.get(c)!,
  );
}

function ceilingOf(b: Builder, c: Cell): void {
  const { box, rect } = c,
    W = box.u1 - box.u0,
    D = box.v1 - box.v0;
  const light = b.lights.get(c)!,
    m = b.mesh(partOf(c), `ceiling:${c.style.ceilingColor}`);
  const kind = {
    tiles: 0,
    gypsum: 1,
    coffers: 2,
    slab: 3,
    groove: 4,
    beams: 2,
  }[c.style.ceiling];
  const info: V4 = [0, 0, lightIndex(c.style.light), 0],
    more: V4 = [0, 0, kind, openMask(c)];
  const patch = (r: Rect, y: number) => {
    const du = r.u1 - r.u0,
      dv = r.v1 - r.v0;
    m.grid(
      [r.u0, y, r.v0],
      [du, 0, 0],
      [0, 0, dv],
      [0, -1, 0],
      STEP * 1.6,
      (x, z) => [r.u0 + du * x - box.u0, r.v0 + dv * z - box.v0, W, D],
      info,
      more,
      light,
    );
  };
  for (const r of cut(rect, c.ceilingHoles)) patch(r, c.y1);
  cornerPieces(c.ceilingHoles, (points) =>
    m.patch(
      points.map(([u, v]): V3 => [u, c.y1, v]) as [V3, V3, V3],
      [0, -1, 0],
      STEP * 1.6,
      ([u, , v]) => [u - box.u0, v - box.v0, W, D],
      info,
      more,
      light,
    ),
  );
  if (c.style.ceiling === 'beams') crossBeams(b, c, light);
  if (c.style.ceiling !== 'gypsum' || c.y1 - c.y0 < 2.9) return;
  // A lowered band along the walls with hidden light above its edge.
  const trim = b.mesh(partOf(c), 'trim'),
    low = c.y1 - TRAY_DROP;
  const s = c.sides,
    w = TRAY_WIDTH;
  const inner: Rect = {
    u0: s.u0.open ? rect.u0 : rect.u0 + w,
    u1: s.u1.open ? rect.u1 : rect.u1 - w,
    v0: s.v0.open ? rect.v0 : rect.v0 + w,
    v1: s.v1.open ? rect.v1 : rect.v1 - w,
  };
  for (const r of cut(rect, [inner, ...c.ceilingHoles]))
    boxOf(
      trim,
      r.u0,
      r.u1,
      low,
      low + 0.03,
      r.v0,
      r.v1,
      finish(c.style.ceilingColor, 0.05),
      light,
      'Y',
    );
  const holes = c.ceilingHoles;
  const lip = (
    along: 'u' | 'v',
    at: number,
    from: number,
    to: number,
    dir: number,
  ) => {
    const blocked = holes
      .filter((h) =>
        along === 'u' ? h.v0 < at && h.v1 > at : h.u0 < at && h.u1 > at,
      )
      .map((h): [number, number] =>
        along === 'u' ? [h.u0, h.u1] : [h.v0, h.v1],
      );
    for (const [p, q] of freeSpans(from, to, blocked)) {
      // Upstand, then the glowing gap over it.
      const a = Math.min(at, at - dir * 0.03),
        z = Math.max(at, at - dir * 0.03);
      if (along === 'u') {
        boxOf(
          trim,
          p,
          q,
          low,
          low + 0.09,
          a,
          z,
          finish(c.style.ceilingColor, 0.05),
          light,
          'y',
        );
        trim.quad(
          [
            [p, low + 0.09, at - dir * 0.05],
            [q, low + 0.09, at - dir * 0.05],
            [q, c.y1, at - dir * 0.05],
            [p, c.y1, at - dir * 0.05],
          ],
          [0, 0, dir],
          [
            [0, 0, 0, 3],
            [1, 0, 0, 3],
            [1, 1, 0, 3],
            [0, 1, 0, 3],
          ],
          [...COVE.color, 0],
          light,
        );
      } else {
        boxOf(
          trim,
          a,
          z,
          low,
          low + 0.09,
          p,
          q,
          finish(c.style.ceilingColor, 0.05),
          light,
          'y',
        );
        trim.quad(
          [
            [at - dir * 0.05, low + 0.09, p],
            [at - dir * 0.05, low + 0.09, q],
            [at - dir * 0.05, c.y1, q],
            [at - dir * 0.05, c.y1, p],
          ],
          [dir, 0, 0],
          [
            [0, 0, 0, 3],
            [1, 0, 0, 3],
            [1, 1, 0, 3],
            [0, 1, 0, 3],
          ],
          [...COVE.color, 0],
          light,
        );
      }
    }
  };
  if (!s.v0.open) lip('u', inner.v0, inner.u0, inner.u1, 1);
  if (!s.v1.open) lip('u', inner.v1, inner.u0, inner.u1, -1);
  if (!s.u0.open) lip('v', inner.u0, inner.v0, inner.v1, 1);
  if (!s.u1.open) lip('v', inner.u1, inner.v0, inner.v1, -1);
}

/** White beams across the ceiling in both directions, stopping at the openings. */
function crossBeams(b: Builder, c: Cell, light: RoomLight): void {
  const m = b.mesh(partOf(c), 'trim'),
    { rect: r, y1: y } = c,
    white = finish(c.style.ceilingColor, 0.05),
    half = 0.07,
    drop = 0.3;
  for (const along of ['u', 'v'] as const) {
    const [a, z, p, q] =
        along === 'u' ? [r.v0, r.v1, r.u0, r.u1] : [r.u0, r.u1, r.v0, r.v1],
      n = Math.max(1, Math.round((z - a) / 1.5));
    for (let i = 1; i < n; i += 1) {
      const at = a + ((z - a) * i) / n;
      const blocked = c.ceilingHoles
        .map((h) =>
          along === 'u' ? [h.v0, h.v1, h.u0, h.u1] : [h.u0, h.u1, h.v0, h.v1],
        )
        .filter((h) => h[0]! < at + half && h[1]! > at - half)
        .map((h): [number, number] => [h[2]!, h[3]!]);
      for (const [s, t] of freeSpans(p, q, blocked))
        if (along === 'u')
          boxOf(m, s, t, y - drop, y, at - half, at + half, white, light, 'Y');
        else
          boxOf(m, at - half, at + half, y - drop, y, s, t, white, light, 'Y');
    }
  }
}

// ---- Walls, windows, doors ----

function sideOf(b: Builder, c: Cell, side: Side): void {
  const board = new Board(c, side),
    light = b.lights.get(c)!,
    part = partOf(c);
  const H = c.y1 - c.y0,
    L = side.to - side.from;
  const style = ROOM_STYLES.walls[c.style.wall]!;
  const trim = b.mesh(part, 'trim');
  const seed = hash(side.at + side.from * 3.1) * 9;
  const wall = (
    m: RoomMesh,
    s0: number,
    s1: number,
    h0: number,
    h1: number,
    row = wallIndex(c.style.wall),
  ) =>
    m.grid(
      board.at(s0, h0),
      board.u ? [0, 0, s1 - s0] : [s1 - s0, 0, 0],
      [0, h1 - h0, 0],
      board.normal,
      c.style.gallery ? STEP / 2 : STEP,
      (x, y) => [s0 + (s1 - s0) * x - side.from, h0 + (h1 - h0) * y, L, H],
      [row, seed, 0, 0],
      [0, 0, 0, 0],
      light,
    );

  if (side.open) {
    // The next space may be lower: close the strip above it.
    const next = b.cells.filter(
      (x) =>
        x !== c &&
        SIDES.some(
          (n) =>
            x.sides[n].name[0] === side.name[0] &&
            n !== side.name &&
            Math.abs(lineOf(x, n) - lineOf(c, side.name)) < 0.12 &&
            overlap(x, n, side),
        ),
    );
    const sharing = next.filter(
      (x) => Math.abs(area(x.box) - area(c.box)) < 0.01,
    );
    const soffit = sharing.length
      ? Math.min(...sharing.map((x) => x.y1)) - c.y0
      : side.openings.some((o) => o.kind === 'entrance')
        ? H
        : underLanding(b.layout, FACING[side.name], side.from, side.to) ||
          PORTAL_TOP;
    if (H - soffit > 0.01)
      wall(b.mesh(part, 'wall'), side.from, side.to, soffit, H, SOFFIT);
    for (const o of side.openings)
      if (o.kind === 'entrance') entranceDoor(b, c, board, o, light);
    return;
  }

  const shaft = b.layout.shaft;
  const stairWall =
    c.kind === 'hall' &&
    b.stairs &&
    !board.u &&
    Math.abs(shaft[side.name] - b.layout.interior[side.name]) < 0.01;
  const material = stairWall && c.style.feature === 'brick' ? 'brick' : 'wall';
  const gallery = c.style.gallery;
  const openings = [...side.openings];
  if (gallery && side.exterior) openings.push(...upperWindows(b, c, side));
  for (const [s0, s1, h0, h1] of wallParts(
    side.from,
    side.to,
    0,
    H,
    openings,
  )) {
    if (gallery && h1 > gallery) {
      if (h0 < gallery) wall(b.mesh(part, material), s0, s1, h0, gallery);
      wall(b.mesh('upper', material), s0, s1, Math.max(h0, gallery), h1);
    } else wall(b.mesh(part, material), s0, s1, h0, h1);
  }

  // Skirting stops at everything that reaches the floor.
  const low = side.openings
    .filter((o) => o.y0 < 0.1)
    .map((o): [number, number] => [
      o.a - (o.kind === 'door' ? 0.07 : 0),
      o.b + (o.kind === 'door' ? 0.07 : 0),
    ]);
  const skirting = finish(
    style.skirting,
    style.type === 'fabric' ? 0.5 : 0.35,
    style.type === 'fabric' ? PATTERN.wood : PATTERN.plain,
  );
  for (const [s0, s1] of freeSpans(side.from, side.to, low))
    board.box(trim, s0, s1, 0, 0.1, 0, 0.014, skirting, light);

  for (const o of openings) {
    if (o.kind === 'window') windowOf(b, c, board, o, light, seed);
    else if (o.kind === 'door') doorFrame(b, c, board, o, light);
    else if (o.kind === 'glazing')
      FRONTS[o.front ?? 'glazing'](b, c, board, o, light);
    else portal(b, c, board, o, light);
  }
  fittings(b, c, board, light);
}

const lineOf = (c: Cell, n: SideName) => c.sides[n].at;
const overlap = (c: Cell, n: SideName, side: Side) =>
  c.sides[n].from < side.to - 0.05 && c.sides[n].to > side.from + 0.05;

/** Tall pointed windows over a gallery; over a landing a low band and a round fan window. */
function upperWindows(b: Builder, c: Cell, side: Side): Opening[] {
  const g = c.style.gallery,
    L = side.to - side.from,
    w = c.window;
  if (w.width <= 0) return [];
  const all = windowCentres(L, 0, w).map((m): Opening => {
    const half = windowWidth(L, 0, w) / 2;
    return {
      kind: 'window',
      a: side.from + m - half,
      b: side.from + m + half,
      y0: g + 0.95,
      y1: g + 2.95,
    };
  });
  const { grand } = b.layout,
    names = ROOM_STYLES.stairs[b.layout.buildingId]?.windows;
  if (!names || grand?.side !== side.name) return all;
  const { rect, top } = grand.landing,
    mid = (rect.u0 + rect.u1) / 2;
  const own = [
    [names.landing, top - c.y0],
    [names.gallery, g],
  ].map(([name, y]): Opening => {
    const style = ROOM_STYLES.windows[name as string]!;
    return {
      kind: 'window',
      a: mid - style.width / 2,
      b: mid + style.width / 2,
      y0: (y as number) + style.sill,
      y1: (y as number) + style.head,
      style,
    };
  });
  const free = all.filter((o) =>
    own.every((x) => o.b < x.a - 0.2 || o.a > x.b + 0.2),
  );
  return [...free, ...own];
}

function windowOf(
  b: Builder,
  c: Cell,
  board: Board,
  o: Opening,
  light: LightSource,
  seed: number,
): void {
  const w = o.style ?? c.window,
    part: Part =
      c.style.gallery && o.y0 > c.style.gallery ? 'upper' : partOf(c);
  const trim = b.mesh(part, 'trim'),
    frame = finish(w.frame, 0.35);
  const depth = w.depth,
    width = o.b - o.a,
    spring = o.y1 - w.arch;
  const reveal = finish('#e4dfd2', 0.05),
    bright: LightSource = [0.35, 1.05];
  const wood = c.style.wall === 'teal_fabric' ? b.wood : undefined;
  const jamb = (s: number, dir: number) => {
    const n: V3 = board.u ? [0, 0, dir] : [dir, 0, 0];
    trim.quad(
      [
        board.at(s, o.y0, 0),
        board.at(s, o.y0, -depth),
        board.at(s, spring, -depth),
        board.at(s, spring, 0),
      ],
      n,
      [
        [0, 0, 0.05, 0],
        [1, 0, 0.05, 0],
        [1, 1, 0.05, 0],
        [0, 1, 0.05, 0],
      ],
      [...reveal.color, 0],
      bright,
    );
  };
  jamb(o.a, 1);
  jamb(o.b, -1);
  // Sill: a stone board that stands out a little over the wall.
  board.box(
    trim,
    o.a - 0.05,
    o.b + 0.05,
    o.y0 - 0.045,
    o.y0,
    0,
    0.055,
    wood ?? STONE,
    light,
  );
  trim.quad(
    [
      board.at(o.a, o.y0, 0),
      board.at(o.b, o.y0, 0),
      board.at(o.b, o.y0, -depth),
      board.at(o.a, o.y0, -depth),
    ],
    [0, 1, 0],
    [
      [0, 0, 0.5, 2],
      [width, 0, 0.5, 2],
      [width, depth, 0.5, 2],
      [0, depth, 0.5, 2],
    ],
    [...STONE.color, 0],
    [0.3, 1.25],
  );
  const mid = (o.a + o.b) / 2,
    half = width / 2;
  if (w.arch > 0) {
    // Pointed or round top: the wall fills the corners, the soffit follows the curve.
    const N = w.round ? 14 : 7,
      shape = w.round ? round : pointed,
      wallMesh = b.mesh(part, 'wall'),
      L = board.side.to - board.side.from,
      H = c.y1 - c.y0;
    const info: V4 = [wallIndex(c.style.wall), seed, 0, 0];
    const curve = Array.from(
      { length: N + 1 },
      (_, i) => [1 - i / N, spring + w.arch * shape(i / N)] as const,
    );
    for (const dir of [-1, 1]) {
      const s = (i: number) => mid + dir * half * curve[i]![0];
      const v = (x: number, h: number) =>
        wallMesh.vertex(
          board.at(x, h),
          board.normal,
          [x - board.side.from, h, L, H],
          info,
          [0, 0, 0, 0],
          light,
        );
      const corner = v(mid + dir * half, o.y1);
      for (let i = 0; i < N; i += 1) {
        const p = v(s(i), curve[i]![1]),
          q = v(s(i + 1), curve[i + 1]![1]);
        const pa = board.at(s(i), curve[i]![1]),
          qa = board.at(s(i + 1), curve[i + 1]![1]),
          ca = board.at(mid + dir * half, o.y1);
        wallMesh.triangle(
          corner,
          p,
          q,
          RoomMesh.flipped(
            [pa[0] - ca[0], pa[1] - ca[1], pa[2] - ca[2]],
            [qa[0] - ca[0], qa[1] - ca[1], qa[2] - ca[2]],
            board.normal,
          ),
        );
        // Soffit and frame along the curve.
        const ds = s(i + 1) - s(i),
          dh = curve[i + 1]![1] - curve[i]![1],
          len = Math.hypot(ds, dh);
        const inS = (-dir * Math.abs(dh)) / len,
          inH = -Math.abs(ds) / len;
        const n: V3 = board.u ? [0, inH, inS] : [inS, inH, 0];
        trim.quad(
          [
            board.at(s(i), curve[i]![1], 0),
            board.at(s(i + 1), curve[i + 1]![1], 0),
            board.at(s(i + 1), curve[i + 1]![1], -depth),
            board.at(s(i), curve[i]![1], -depth),
          ],
          n,
          [
            [0, 0, 0, 0],
            [1, 0, 0, 0],
            [1, 1, 0, 0],
            [0, 1, 0, 0],
          ],
          [...reveal.color, 0],
          [0.3, 0.8],
        );
        const t = 0.055,
          d = -depth + 0.05;
        trim.quad(
          [
            board.at(s(i), curve[i]![1], d),
            board.at(s(i + 1), curve[i + 1]![1], d),
            board.at(s(i + 1) + inS * t, curve[i + 1]![1] + inH * t, d),
            board.at(s(i) + inS * t, curve[i]![1] + inH * t, d),
          ],
          board.normal,
          [
            [0, 0, 0.3, 0],
            [1, 0, 0.3, 0],
            [1, 1, 0.3, 0],
            [0, 1, 0.3, 0],
          ],
          [...frame.color, 0],
          light,
        );
      }
    }
  } else
    trim.quad(
      [
        board.at(o.a, o.y1, 0),
        board.at(o.b, o.y1, 0),
        board.at(o.b, o.y1, -depth),
        board.at(o.a, o.y1, -depth),
      ],
      [0, -1, 0],
      [
        [0, 0, 0, 0],
        [1, 0, 0, 0],
        [1, 1, 0, 0],
        [0, 1, 0, 0],
      ],
      [...reveal.color, 0],
      [0.3, 0.8],
    );

  if (w.open) return;
  // Frame, sliding panes and glass.
  const t = 0.05,
    f0 = -depth + 0.012,
    f1 = -depth + 0.06;
  board.box(trim, o.a, o.a + t, o.y0, spring, f0, f1, frame, light);
  board.box(trim, o.b - t, o.b, o.y0, spring, f0, f1, frame, light);
  board.box(trim, o.a, o.b, o.y0, o.y0 + t, f0, f1, frame, light);
  if (w.arch > 0)
    board.box(
      trim,
      o.a,
      o.b,
      spring - t / 2,
      spring + t / 2,
      f0,
      f1,
      frame,
      light,
    );
  else board.box(trim, o.a, o.b, o.y1 - t, o.y1, f0, f1, frame, light);
  for (let i = 1; i < w.bars; i += 1) {
    const s = o.a + (width * i) / w.bars;
    board.box(
      trim,
      s - 0.03,
      s + 0.03,
      o.y0,
      w.arch > 0 ? (w.bars % 2 || w.round ? spring : o.y1 - 0.03) : o.y1,
      f0,
      f1 + 0.012,
      frame,
      light,
    );
  }
  if (w.round)
    fanBars(trim, board, mid, spring, half, w.arch, f0 + 0.03, frame);
  if (w.blind) {
    const k = (Math.abs(hash(o.a * 3.1 + seed)) * 7) % 1,
      low = spring - (spring - o.y0) * w.blind * (0.55 + 0.45 * k),
      cloth = finish('#d8c9a8', 0.05),
      d = f1 + 0.05;
    board.box(
      trim,
      o.a + 0.03,
      o.b - 0.03,
      low,
      spring,
      d,
      d + 0.006,
      cloth,
      [0.5, 0.95],
    );
    board.box(
      trim,
      o.a + 0.03,
      o.b - 0.03,
      spring - 0.03,
      spring + 0.03,
      d - 0.02,
      d + 0.045,
      cloth,
      light,
    );
  }
  const pane = b.mesh(part, 'pane'),
    g = -depth + 0.02;
  pane.quad(
    [
      board.at(o.a, o.y0, g),
      board.at(o.b, o.y0, g),
      board.at(o.b, o.y1, g),
      board.at(o.a, o.y1, g),
    ],
    board.normal,
    [
      [0, 0, width, o.y1 - o.y0],
      [width, 0, width, o.y1 - o.y0],
      [width, o.y1 - o.y0, width, o.y1 - o.y0],
      [0, o.y1 - o.y0, width, o.y1 - o.y0],
    ],
    [w.frosted ? 1 : 0, hash(o.a) * 5, 0, 0],
    light,
  );
}

/** Height of a round arch at `t` = 0 (side) to 1 (middle). */
const round = (t: number): number => Math.sqrt(1 - (1 - t) ** 2);

/** Glazing bars of a round window: rays from its middle and an arc across them. */
function fanBars(
  m: RoomMesh,
  board: Board,
  mid: number,
  spring: number,
  half: number,
  arch: number,
  d: number,
  frame: Finish,
): void {
  const at = (angle: number, r: number): V3 =>
    board.at(
      mid + Math.cos(angle) * half * r,
      spring + Math.sin(angle) * arch * r,
      d,
    );
  const rays = 6,
    arc = 12;
  for (let i = 1; i < rays; i += 1) {
    const a = (Math.PI * i) / rays;
    barOf(m, at(a, 0.3), at(a, 0.98), 0.05, 0.05, frame, [0.25, 0.5]);
  }
  for (const r of [0.3, 0.66])
    for (let i = 0; i < arc; i += 1)
      barOf(
        m,
        at((Math.PI * i) / arc, r),
        at((Math.PI * (i + 1)) / arc, r),
        0.045,
        0.045,
        frame,
        [0.25, 0.5],
      );
}

/** Floor under an opening up to the middle of the wall. */
function threshold(
  b: Builder,
  c: Cell,
  board: Board,
  o: Opening,
  light: LightSource,
  f: Finish,
): void {
  const m = b.mesh(openPart(c, o), 'trim'),
    w = o.b - o.a;
  m.quad(
    [
      board.at(o.a, o.y0, 0),
      board.at(o.b, o.y0, 0),
      board.at(o.b, o.y0, -FACE - 0.001),
      board.at(o.a, o.y0, -FACE - 0.001),
    ],
    [0, 1, 0],
    [
      [0, 0, f.gloss, f.pattern],
      [w, 0, f.gloss, f.pattern],
      [w, FACE, f.gloss, f.pattern],
      [0, FACE, f.gloss, f.pattern],
    ],
    [...f.color, 0],
    light,
  );
}

function doorFrame(
  b: Builder,
  c: Cell,
  board: Board,
  o: Opening,
  light: LightSource,
): void {
  const part = partOf(c),
    trim = b.mesh(part, 'trim'),
    front = o.room && cellStyleOf(b.layout.buildingId, o.room.kind).front,
    // In a glass front the frame is black or steel like the front itself.
    f = front === 'counter' ? BLACK : front === 'frosted' ? STEEL : b.doorWood,
    w = 0.07,
    out = 0.016;
  threshold(b, c, board, o, light, STONE);
  const carved = ROOM_STYLES.carvedDoors[b.layout.buildingId];
  if (carved && o.room?.spaceId === carved.space && c.zone !== 'rooms') {
    // Wide carved surround, a cornice over it, and the mat before the door.
    const mid = (o.a + o.b) / 2,
      [wide, deep] = carved.mat,
      dark = finish('#4a2413', 0.4, PATTERN.wood),
      red = finish(carved.color);
    for (const [s0, s1] of [
      [o.a - 0.27, o.a - w],
      [o.b + w, o.b + 0.27],
    ] as const) {
      board.box(trim, s0, s1, 0, o.y1 + w, 0, 0.035, f, light);
      board.box(
        trim,
        s0 + 0.05,
        s1 - 0.05,
        0.2,
        o.y1 - 0.1,
        0.035,
        0.045,
        dark,
        light,
      );
    }
    board.box(
      trim,
      o.a - 0.27,
      o.b + 0.27,
      o.y1 + w,
      o.y1 + 0.24,
      0,
      0.045,
      f,
      light,
    );
    board.box(
      trim,
      o.a - 0.32,
      o.b + 0.32,
      o.y1 + 0.24,
      o.y1 + 0.29,
      0,
      0.08,
      dark,
      light,
    );
    board.box(
      trim,
      mid - wide / 2,
      mid + wide / 2,
      0.001,
      0.012,
      0.12,
      0.12 + deep,
      red,
      light,
    );
  }
  // Architrave on the wall and lining through it, half from each side.
  board.box(trim, o.a - w, o.a, 0, o.y1 + w, 0, out, f, light);
  board.box(trim, o.b, o.b + w, 0, o.y1 + w, 0, out, f, light);
  board.box(trim, o.a, o.b, o.y1, o.y1 + w, 0, out, f, light);
  board.box(trim, o.a - 0.001, o.a + 0.012, 0, o.y1, -FACE, out, f, light);
  board.box(trim, o.b - 0.012, o.b + 0.001, 0, o.y1, -FACE, out, f, light);
  board.box(trim, o.a, o.b, o.y1 - 0.012, o.y1 + 0.001, -FACE, out, f, light);
  // Transom with a small window over the leaf.
  board.box(trim, o.a, o.b, 2.1, 2.165, -FACE, 0.004, f, light);
  board.box(
    trim,
    (o.a + o.b) / 2 - 0.02,
    (o.a + o.b) / 2 + 0.02,
    2.165,
    o.y1,
    -FACE,
    -0.02,
    f,
    light,
  );
  if (c.zone === 'rooms')
    glassPane(b, part, board, o.a, o.b, 2.165, o.y1 - 0.012, -FACE, light, 2);
}

function glassPane(
  b: Builder,
  part: Part,
  board: Board,
  s0: number,
  s1: number,
  h0: number,
  h1: number,
  d: number,
  light: LightSource,
  kind: number,
): void {
  const w = s1 - s0;
  b.mesh(part, 'glass').quad(
    [
      board.at(s0, h0, d),
      board.at(s1, h0, d),
      board.at(s1, h1, d),
      board.at(s0, h1, d),
    ],
    board.normal,
    [
      [0, h0, w, h1],
      [w, h0, w, h1],
      [w, h1, w, h1],
      [0, h1, w, h1],
    ],
    [kind, 0, 0, 0],
    light,
  );
}

/** Black aluminium front with a frosted band, as on the offices of the new block. */
function shopfront(
  b: Builder,
  c: Cell,
  board: Board,
  o: Opening,
  light: LightSource,
): void {
  const part = partOf(c),
    trim = b.mesh(part, 'trim'),
    t = 0.05;
  const bar = (s0: number, s1: number, h0: number, h1: number) =>
    board.box(trim, s0, s1, h0, h1, -FACE, 0.004, BLACK, light);
  board.box(trim, o.a, o.b, 0, o.y0, -FACE, 0.004, BLACK, light);
  bar(o.a, o.b, o.y0, o.y0 + t);
  bar(o.a, o.b, o.y1 - t, o.y1);
  bar(o.a, o.b, 2.1, 2.1 + t);
  const n = Math.max(1, Math.round((o.b - o.a) / 1.15)),
    seg = (o.b - o.a) / n;
  for (let i = 0; i <= n; i += 1) {
    const s = Math.min(Math.max(o.a + i * seg, o.a + t / 2), o.b - t / 2);
    bar(s - t / 2, s + t / 2, o.y0, o.y1);
  }
  if (c.zone === 'rooms')
    glassPane(b, part, board, o.a, o.b, o.y0, o.y1, -FACE, light, 0);
}

/** Window of the book shop: low wall of white tiles, clear panes in black bars above, crossbars at both sides. */
function shopWindow(
  b: Builder,
  c: Cell,
  board: Board,
  o: Opening,
  light: LightSource,
): void {
  const part = partOf(c),
    trim = b.mesh(part, 'trim'),
    sill = 0.86,
    t = 0.05,
    L = o.b - o.a;
  // Tiles stand a few millimetres proud of their joints.
  board.box(trim, o.a, o.b, 0, sill, -FACE, 0.002, JOINT, light);
  const cols = Math.max(1, Math.round(L / 0.6)),
    rows = 3,
    w = L / cols,
    h = sill / rows;
  for (let i = 0; i < cols; i += 1)
    for (let j = 0; j < rows; j += 1)
      board.box(
        trim,
        o.a + i * w + 0.003,
        o.a + (i + 1) * w - 0.003,
        j * h + 0.003,
        (j + 1) * h - 0.003,
        0.002,
        0.007,
        TILE,
        light,
      );
  const bar = (s0: number, s1: number, h0: number, h1: number) =>
    board.box(trim, s0, s1, h0, h1, -FACE, 0.014, BLACK, light);
  bar(o.a, o.b, sill, sill + t);
  bar(o.a, o.b, o.y1 - t, o.y1);
  const posts = [0, 0.25, 0.75, 1].map((q) =>
    Math.min(Math.max(o.a + q * L, o.a + t / 2), o.b - t / 2),
  );
  for (const s of posts) bar(s - t / 2, s + t / 2, sill, o.y1);
  const cross = sill + (o.y1 - sill) * 0.55;
  bar(posts[0]!, posts[1]!, cross, cross + t);
  bar(posts[2]!, posts[3]!, cross, cross + t);
  if (c.zone === 'rooms')
    glassPane(b, part, board, o.a, o.b, sill, o.y1, -FACE, light, 5);
}

/** Green frosted sheets edge to edge between a white plinth and a steel channel, as at the offices of the new block. */
function frostedFront(
  b: Builder,
  c: Cell,
  board: Board,
  o: Opening,
  light: LightSource,
): void {
  const part = partOf(c),
    trim = b.mesh(part, 'trim'),
    plinth = 0.12,
    back = -FACE - 0.001;
  board.box(trim, o.a, o.b, 0, plinth, back, 0.01, WHITE, light);
  board.box(trim, o.a, o.b, o.y1 - 0.035, o.y1, back, 0.004, STEEL, light);
  const n = Math.max(1, Math.round((o.b - o.a) / 1.2)),
    seg = (o.b - o.a) / n;
  for (let i = 0; i <= n; i += 1) {
    const s = Math.min(Math.max(o.a + i * seg, o.a + 0.004), o.b - 0.004);
    board.box(
      trim,
      s - 0.004,
      s + 0.004,
      plinth,
      o.y1,
      back,
      0.002 - FACE,
      GRILLE,
      light,
    );
  }
  if (c.zone === 'rooms')
    glassPane(b, part, board, o.a, o.b, plinth, o.y1, -FACE, light, 6);
}

const FRONTS = {
  wall: shopfront,
  glazing: shopfront,
  counter: shopWindow,
  frosted: frostedFront,
};

/** Opening without a door: plastered edges with a stone sill. */
function portal(
  b: Builder,
  c: Cell,
  board: Board,
  o: Opening,
  light: LightSource,
): void {
  const part = openPart(c, o),
    wall = b.mesh(part, 'wall'),
    H = c.y1 - c.y0;
  threshold(b, c, board, o, light, STONE);
  const row = wallIndex(c.style.wall);
  for (const [s, dir] of [
    [o.a, 1],
    [o.b, -1],
  ] as const) {
    const n: V3 = board.u ? [0, 0, dir] : [dir, 0, 0];
    wall.quad(
      [
        board.at(s, o.y0, 0),
        board.at(s, o.y0, -FACE - 0.001),
        board.at(s, o.y1, -FACE - 0.001),
        board.at(s, o.y1, 0),
      ],
      n,
      [
        [1, o.y0, 2, H],
        [1 + FACE, o.y0, 2, H],
        [1 + FACE, o.y1, 2, H],
        [1, o.y1, 2, H],
      ],
      [row, s, 0, 0],
      light,
      [1, 0, 0, 0],
    );
  }
  wall.quad(
    [
      board.at(o.a, o.y1, 0),
      board.at(o.b, o.y1, 0),
      board.at(o.b, o.y1, -FACE - 0.001),
      board.at(o.a, o.y1, -FACE - 0.001),
    ],
    [0, -1, 0],
    [
      [1, 1.5, 3, H],
      [2, 1.5, 3, H],
      [2, 1.5, 3, H],
      [1, 1.5, 3, H],
    ],
    [SOFFIT, 0, 0, 0],
    light,
  );
  // The passage behind is narrower by the thickness of its walls: close that step.
  const [cutA, cutB] = o.cut ?? [0, 0];
  for (const [s0, s1] of [
    [o.a, o.a + FACE - cutA],
    [o.b - FACE + cutB, o.b],
  ] as const) {
    if (s1 - s0 < 0.001) continue;
    wall.quad(
      [
        board.at(s0, o.y0, -FACE),
        board.at(s1, o.y0, -FACE),
        board.at(s1, o.y1, -FACE),
        board.at(s0, o.y1, -FACE),
      ],
      board.normal,
      [
        [1, o.y0, 3, H],
        [1 + FACE, o.y0, 3, H],
        [1 + FACE, o.y1, 3, H],
        [1, o.y1, 3, H],
      ],
      [row, s0, 0, 0],
      light,
      [1, 0, 0, 0],
    );
  }
  // Main openings carry a dark wooden architrave.
  const trim = b.mesh(part, 'trim'),
    w = 0.09,
    { portals } = blockStyle(b.layout.buildingId);
  // Nothing frames a way as wide as the hall itself.
  if (portals === 'none' || (portals === 'glass' && o.b - o.a < 2.6)) return;
  if (portals === 'glass') return glassPortal(b, c, board, o, light);
  board.box(trim, o.a - w, o.a, o.y0, o.y1 + w, 0, 0.02, b.wood, light);
  board.box(trim, o.b, o.b + w, o.y0, o.y1 + w, 0, 0.02, b.wood, light);
  board.box(trim, o.a, o.b, o.y1, o.y1 + w, 0, 0.02, b.wood, light);
}

/** Black metal frame with a glass light over it; its two leaves stand open against the walls of the corridor. */
function glassPortal(
  b: Builder,
  c: Cell,
  board: Board,
  o: Opening,
  light: LightSource,
): void {
  const m = b.mesh(openPart(c, o), 'trim'),
    w = 0.06,
    bar = 2.12;
  for (const s of [o.a, o.b - w])
    board.box(m, s, s + w, 0, o.y1, -0.05, 0.03, BLACK, light);
  for (const y of [bar, o.y1 - w])
    board.box(m, o.a, o.b, y, y + w, -0.05, 0.03, BLACK, light);
  const mid = (o.a + o.b) / 2;
  board.box(m, mid - w / 2, mid + w / 2, bar, o.y1, -0.05, 0.03, BLACK, light);
  if (c.kind !== 'hall') return;
  glassPane(
    b,
    openPart(c, o),
    board,
    o.a + w,
    o.b - w,
    bar + w,
    o.y1 - w,
    -0.01,
    light,
    0,
  );
  // Leaves: into the corridor, flat along its walls.
  const leaf = 0.95;
  for (const s of [o.a + FACE + 0.02, o.b - FACE - 0.06]) {
    const edge = (d0: number, d1: number, y0: number, y1: number) =>
      board.box(m, s, s + 0.04, y0, y1, -d1, -d0, BLACK, light);
    const near = FACE + 0.02,
      far = near + leaf;
    edge(near, near + 0.07, 0.02, bar);
    edge(far - 0.07, far, 0.02, bar);
    for (const y of [0.02, 0.95, bar - 0.08]) edge(near, far, y, y + 0.08);
  }
}

/** Entrance from outside: black frame, fanlight and two glass leaves folded back. */
function entranceDoor(
  b: Builder,
  c: Cell,
  board: Board,
  o: Opening,
  light: LightSource,
): void {
  const part = partOf(c),
    trim = b.mesh(part, 'trim'),
    t = 0.07,
    d0 = 0.1,
    d1 = 0.17,
    h = Math.min(o.y1, c.y1 - c.y0) - 0.005;
  // Leaves that swing (glass-doors.ts) hang closer together, just inside the opening of the block model.
  const swings = ROOM_STYLES.swingDoors.blocks.includes(b.layout.buildingId),
    post = swings ? (o.b - o.a) / 2 - LEAF.width : t;
  board.box(trim, o.a, o.a + post, 0, h, d0, d1, BLACK, light);
  board.box(trim, o.b - post, o.b, 0, h, d0, d1, BLACK, light);
  board.box(trim, o.a, o.b, h - t, h, d0, d1, BLACK, light);
  board.box(trim, o.a, o.b, 2.18, 2.24, d0, d1, BLACK, light);
  board.box(trim, o.a, o.b, 0, 0.012, 0, d1, NOSING, light);
  glassPane(
    b,
    part,
    board,
    o.a + t,
    o.b - t,
    2.24,
    h - t,
    (d0 + d1) / 2,
    light,
    2,
  );
  if (swings) return;
  // Open leaves stand along the side walls of the passage. In a very short one they
  // would reach into the hall: there the block model has them folded back outside.
  const leaf = 1.12,
    r = c.rect;
  if ((board.u ? r.u1 - r.u0 : r.v1 - r.v0) < leaf) return;
  for (const [s, dir] of [
    [o.a + 0.06, 1],
    [o.b - 0.06, -1],
  ] as const) {
    const s0 = Math.min(s, s + dir * 0.045),
      s1 = Math.max(s, s + dir * 0.045),
      from = d1 + 0.02;
    const bar = (x0: number, x1: number, h0: number, h1: number) =>
      board.box(trim, s0, s1, h0, h1, from + x0, from + x1, BLACK, light);
    bar(0, 0.06, 0.02, 2.14);
    bar(leaf - 0.06, leaf, 0.02, 2.14);
    bar(0, leaf, 0.02, 0.14);
    bar(0, leaf, 2.08, 2.14);
    bar(0, leaf, 0.98, 1.03);
    const n: V3 = board.u ? [0, 0, dir] : [dir, 0, 0],
      g = (s0 + s1) / 2;
    b.mesh(part, 'glass').quad(
      [
        board.at(g, 0.14, from),
        board.at(g, 0.14, from + leaf),
        board.at(g, 2.08, from + leaf),
        board.at(g, 2.08, from),
      ],
      n,
      [
        [0, 0.14, leaf, 2],
        [leaf, 0.14, leaf, 2],
        [leaf, 2.08, leaf, 2],
        [0, 2.08, leaf, 2],
      ],
      [0, 0, 0, 0],
      light,
    );
    // Long steel push handle straight across the leaf.
    board.box(
      trim,
      s1 + (dir > 0 ? 0.02 : -0.085),
      s1 + (dir > 0 ? 0.04 : -0.065),
      1.06,
      1.095,
      from + 0.1,
      from + leaf - 0.1,
      STEEL,
      light,
    );
  }
}

// ---- Small things on walls ----

function fittings(b: Builder, c: Cell, board: Board, light: LightSource): void {
  const { side } = board,
    part = partOf(c),
    trim = b.mesh(part, 'trim'),
    sign = b.mesh(part, 'sign');
  const H = c.y1 - c.y0,
    L = side.to - side.from;
  const free = (s: number, w: number, h0: number, h1: number) =>
    s - w > side.from &&
    s + w < side.to &&
    !side.openings.some(
      (o) => o.a - 0.1 < s + w && o.b + 0.1 > s - w && o.y0 < h1 && o.y1 > h0,
    );
  const switches = (s: number) => {
    if (!free(s, 0.13, 1.1, 1.5)) return;
    board.box(trim, s - 0.11, s + 0.11, 1.24, 1.34, 0, 0.012, PLASTIC, light);
    for (let i = 0; i < 4; i += 1)
      board.box(
        trim,
        s - 0.092 + i * 0.048,
        s - 0.06 + i * 0.048,
        1.262,
        1.318,
        0.012,
        0.018,
        WHITE,
        light,
      );
    // Conduit up to the ceiling.
    board.box(trim, s - 0.012, s + 0.012, 1.34, H, 0, 0.018, PLASTIC, light);
  };
  for (const o of side.openings) {
    if (o.kind !== 'door' && !(o.kind === 'open' && o.room)) continue;
    // Right of the door as seen from inside this cell.
    const right = board.u ? -board.sign : board.sign,
      latch = right > 0 ? o.b : o.a;
    // An open room (the cafe) also shows the doors of the rooms behind it.
    if (c.room && (!o.room || o.room === c.room))
      switches(latch + right * 0.34);
    else if (o.room) {
      const place = b.sheet.places.get(`room:${o.room.spaceId}`);
      // Beside a glass front the plate is screwed to the first post, not to the wall.
      const glass = side.openings.some(
          (g) =>
            g.kind === 'glazing' &&
            Math.abs((right > 0 ? g.a : g.b) - latch) < 0.2,
        ),
        s = latch + right * (glass ? 0.31 : 0.36),
        off = glass ? 0.006 : 0;
      if (place && (glass || free(s, 0.18, 1.4, 1.8))) {
        board.box(
          trim,
          s - 0.18,
          s + 0.18,
          1.585,
          1.735,
          off,
          off + 0.01,
          BLACK,
          light,
        );
        board.sign2(
          sign,
          s,
          1.66,
          SIGN_SIZE.plate,
          place,
          light,
          0,
          off + 0.013,
        );
      }
      // A notice next to some doors.
      const n = hash(o.a * 1.7 + side.at + c.y0),
        p = latch + right * 0.95;
      const poster = b.sheet.places.get(`poster:${Math.floor(n * 97) % 6}`);
      if (n > 0.35 && poster && free(p, 0.24, 1.2, 2))
        board.sign2(sign, p, 1.55, SIGN_SIZE.poster, poster, light, 0, 0.006);
    }
  }
  if (c.kind === 'corridor' && L > 6) {
    // Cable duct and a pipe below the ceiling.
    const h = H - 0.13;
    board.box(trim, side.from, side.to, h, h + 0.06, 0, 0.045, PLASTIC, light);
    if (side.name === 'v0')
      board.box(
        trim,
        side.from,
        side.to,
        h - 0.09,
        h - 0.06,
        0.02,
        0.05,
        finish('#c9beab', 0.2),
        light,
      );
  }
  if (c.room && !side.exterior && L > 3)
    // Double sockets close to the floor.
    for (const f of [0.22, 0.78]) {
      const s = side.from + L * f;
      if (free(s, 0.1, 0.2, 0.5) && c.style.wall !== 'teal_fabric')
        board.box(
          trim,
          s - 0.075,
          s + 0.075,
          0.32,
          0.4,
          0,
          0.012,
          PLASTIC,
          light,
        );
    }
  // A big open room can have a door of its own to the outside.
  if (c.kind === 'hall' || (c.room?.open && side.exterior))
    for (const o of side.openings.filter((x) => x.y0 < 0.1)) {
      const w = o.b - o.a,
        mid = (o.a + o.b) / 2;
      const out =
        b.floor.level === 0 &&
        b.layout.doors.some(
          (d) =>
            Math.abs(
              (board.u
                ? d.vestibule.v0 + d.vestibule.v1
                : d.vestibule.u0 + d.vestibule.u1) /
                2 -
                mid,
            ) < 0.05,
        );
      if (o.kind !== 'open' || w < 1.6) continue;
      if (out) {
        // Over the door; left of it where the landing of a stair is in the way (its arrow points right).
        const low = o.y1 < PORTAL_TOP,
          left =
            (board.u ? -board.sign : board.sign) > 0 ? o.a - 0.45 : o.b + 0.45,
          s = low ? left : mid,
          h = low ? 1.98 : 2.835;
        board.box(
          trim,
          s - 0.23,
          s + 0.23,
          h - 0.09,
          h + 0.09,
          0,
          0.05,
          BLACK,
          light,
        );
        board.sign2(
          sign,
          s,
          h,
          SIGN_SIZE.exit,
          b.sheet.places.get('exit')!,
          light,
          1,
          0.055,
        );
      } else {
        const level = b.sheet.places.get(`level:${b.floor.floorId}`);
        const s =
          (board.u ? -board.sign : board.sign) > 0 ? o.b + 0.5 : o.a - 0.5;
        if (level && free(s, 0.27, 1.8, 2.1))
          board.sign2(sign, s, 1.95, SIGN_SIZE.level, level, light, 0, 0.012);
      }
    }
  if (c.kind === 'library' && side.exterior) {
    const place = b.sheet.places.get('quiet')!,
      s = freeSpans(
        side.from,
        side.to,
        side.openings.map((o): [number, number] => [o.a, o.b]),
      ).filter(([p, q]) => q - p > 0.75)[0];
    if (s)
      board.sign2(
        sign,
        (s[0] + s[1]) / 2,
        1.9,
        SIGN_SIZE.quiet,
        place,
        light,
        0,
        0.012,
      );
  }
}

/** Ceiling cassettes, set on the tile grid between the lights. */
function airCon(b: Builder, c: Cell): void {
  if (!c.style.ac || (c.level < 0 && c.kind === 'parking')) return;
  const { rect: r, box } = c,
    m = b.mesh(partOf(c), 'trim'),
    light = b.lights.get(c)!;
  const W = r.u1 - r.u0,
    D = r.v1 - r.v0,
    n = c.style.ac;
  const cols = Math.max(1, Math.min(n, Math.round(Math.sqrt((n * W) / D)))),
    rows = Math.max(1, Math.ceil(n / cols));
  const snap = (x: number, middle: number, pitch: number, off: number) =>
    middle + off + Math.round((x - middle - off) / pitch) * pitch;
  const cu = (box.u0 + box.u1) / 2,
    cv = (box.v0 + box.v1) / 2,
    p = c.light.pitch,
    tiles = c.style.ceiling === 'tiles';
  // Beams would cut through a cassette; halls with columns get theirs between them.
  const grid =
    c.kind !== 'vestibule' && hallLook(b)
      ? beamLines(b.layout.columns.filter((q) => q.floorId === b.floor.floorId))
      : { u: [], v: [] };
  const beams = [
    ...grid.u.map((q) => [q, true] as const),
    ...grid.v.map((q) => [q, false] as const),
  ];
  for (let i = 0; i < n; i += 1) {
    const x = r.u0 + (W * ((i % cols) + 0.5)) / cols,
      z = r.v0 + (D * (Math.floor(i / cols) + 0.5)) / rows;
    // Half a pitch away from the lamps.
    const u = snap(
        x,
        cu,
        p[0],
        c.light.offset[0] + (tiles ? Math.round(p[0] / 1.2) * 0.6 : p[0] / 2),
      ),
      v = snap(
        z,
        cv,
        p[1],
        c.light.offset[1] + (tiles ? Math.round(p[1] / 1.2) * 0.6 : p[1] / 2),
      );
    const h = 0.42;
    if (beams.some(([q, along]) => Math.abs((along ? u : v) - q) < h + 0.4))
      continue;
    if (
      u - h < r.u0 + 0.1 ||
      u + h > r.u1 - 0.1 ||
      v - h < r.v0 + 0.1 ||
      v + h > r.v1 - 0.1
    )
      continue;
    const y = c.y1;
    boxOf(m, u - h, u + h, y - 0.045, y, v - h, v + h, WHITE, light, 'Y');
    boxOf(
      m,
      u - 0.25,
      u + 0.25,
      y - 0.052,
      y - 0.045,
      v - 0.25,
      v + 0.25,
      GRILLE,
      light,
      'Y',
    );
    for (let k = -3; k <= 3; k += 1)
      boxOf(
        m,
        u - 0.25,
        u + 0.25,
        y - 0.056,
        y - 0.052,
        v + k * 0.066 - 0.012,
        v + k * 0.066 + 0.012,
        PLASTIC,
        light,
        'Y',
      );
    for (const q of [-1, 1]) {
      boxOf(
        m,
        u - 0.27,
        u + 0.27,
        y - 0.048,
        y - 0.045,
        v + q * 0.335 - 0.03,
        v + q * 0.335 + 0.03,
        GRILLE,
        light,
        'Y',
      );
      boxOf(
        m,
        u + q * 0.335 - 0.03,
        u + q * 0.335 + 0.03,
        y - 0.048,
        y - 0.045,
        v - 0.27,
        v + 0.27,
        GRILLE,
        light,
        'Y',
      );
    }
  }
}

/** Name sign on two rods beside the way into a corner of the hall behind boards. */
function cornerSign(b: Builder): void {
  const room = b.floor.rooms.find((r) => r.corner),
    hall = b.cells.find((c) => c.kind === 'hall'),
    place = room && b.sheet.places.get(`room:${room.spaceId}`);
  if (!room || !hall || !place) return;
  // Parallel to the outside wall that the boards face away from.
  const board = new Board(
      hall,
      hall.sides[room.doorFacing.v > 0 ? 'v0' : 'v1'],
    ),
    part = partOf(hall),
    trim = b.mesh(part, 'trim'),
    light = b.lights.get(hall)!;
  const w = SIGN_SIZE.plate[0] * 3.6,
    t = SIGN_SIZE.plate[1] * 3.6,
    d = Math.abs(room.door.v - board.side.at),
    middle = (room.rect.u0 + room.rect.u1) / 2,
    s = room.door.u + (Math.sign(middle - room.door.u) * BOARD[0]) / 2,
    h = BOARD[1] + 0.12 + t / 2;
  board.box(
    trim,
    s - w / 2 - 0.02,
    s + w / 2 + 0.02,
    h - t / 2 - 0.02,
    h + t / 2 + 0.02,
    d - 0.03,
    d,
    BLACK,
    light,
  );
  board.sign2(b.mesh(part, 'sign'), s, h, [w, t], place, light, 0, d + 0.003);
  for (const k of [-1, 1]) {
    const x = s + k * w * 0.4;
    board.box(
      trim,
      x - 0.008,
      x + 0.008,
      h + t / 2,
      hall.y1 - hall.y0,
      d - 0.024,
      d - 0.008,
      BLACK,
      light,
    );
  }
}

/** The signs of `signs` in data/details/interiors.json, each in the room or hall it is in. */
function wordSigns(b: Builder): void {
  for (const s of ROOM_STYLES.signs[b.layout.buildingId] ?? []) {
    if (s.floor !== b.floor.floorId) continue;
    const [u, v] = s.at,
      cell = cellAt(b.cells, u, v),
      place = b.sheet.places.get(`words:${s.text}`);
    if (!cell || !place)
      throw new Error(`${b.layout.buildingId}: no room for the sign ${s.text}`);
    const board = new Board(cell, cell.sides[s.side]),
      light = b.lights.get(cell)!,
      trim = b.mesh(partOf(cell), 'trim'),
      along = board.u ? v : u,
      d = s.hang ? Math.abs((board.u ? u : v) - board.side.at) : 0.03,
      w = s.width,
      t = (w * WORDS[1]) / WORDS[0],
      h = s.height;
    board.box(
      trim,
      along - w / 2 - 0.015,
      along + w / 2 + 0.015,
      h - t / 2 - 0.015,
      h + t / 2 + 0.015,
      d - 0.03,
      d,
      BLACK,
      light,
    );
    board.sign2(
      b.mesh(partOf(cell), 'sign'),
      along,
      h,
      [w, t],
      place,
      light,
      0,
      d + 0.003,
    );
    if (s.hang)
      for (const k of [-0.4, 0.4])
        board.box(
          trim,
          along + k * w - 0.008,
          along + k * w + 0.008,
          h + t / 2,
          cell.y1 - cell.y0,
          d - 0.024,
          d - 0.008,
          BLACK,
          light,
        );
  }
}

/** Passages to other blocks: the low steps in them and a sign under each lintel. */
function linksOf(b: Builder): void {
  for (const l of b.layout.links) {
    if (l.floorId !== b.floor.floorId) continue;
    const { side, way, from, to } = l,
      line = way ? way[FACING[side]] : b.layout.interior[side],
      middle = (from + to) / 2;
    const cell = b.cells.find((c) => {
      const s = c.sides[side];
      return (
        (c.kind === 'corridor' || c.kind === 'hall') &&
        Math.abs(s.at - line) < 0.12 &&
        s.from < middle &&
        s.to > middle
      );
    });
    const place = b.sheet.places.get(`link:${l.words}`);
    if (cell && place) {
      const board = new Board(cell, cell.sides[side]),
        light = b.lights.get(cell)!,
        [w, t] = SIGN_SIZE.link,
        h = PORTAL_TOP - 0.03 - t / 2;
      board.box(
        b.mesh('core', 'trim'),
        middle - w / 2 - 0.02,
        middle + w / 2 + 0.02,
        h - t / 2 - 0.02,
        PORTAL_TOP,
        -0.06,
        -0.02,
        BLACK,
        light,
      );
      board.sign2(
        b.mesh('core', 'sign'),
        middle,
        h,
        SIGN_SIZE.link,
        place,
        light,
        0,
        -0.015,
      );
    }
    // A low step at both ends: stone, with a dark edge.
    const legs = l.legs ?? [],
      { mouth } = l;
    if (!legs.length || !mouth) continue;
    const step = (
      i: number,
      name: SideName,
      a: number,
      z: number,
      h: number,
    ) => {
      if (Math.abs(h) < 0.01) return;
      const c = b.cells.find((x) => x.id === `${l.id}:leg${i}`)!,
        light = b.lights.get(c)!,
        trim = b.mesh('link', 'trim'),
        board = new Board(c, c.sides[name]);
      // `h` is the floor outside this end: higher shows a face to the passage, lower to the outside.
      const deep = h > 0 ? 0.02 : 0.3,
        lip = h > 0 ? [-0.025, 0.024] : [-0.004, 0.045],
        top = Math.max(h, 0.003);
      board.box(
        trim,
        a + 0.1,
        z - 0.1,
        Math.min(h, 0),
        top,
        0,
        deep,
        STONE,
        light,
      );
      board.box(
        trim,
        a + 0.1,
        z - 0.1,
        top - 0.025,
        top + 0.004,
        lip[0]!,
        lip[1]!,
        NOSING,
        light,
      );
    };
    step(0, FACING[side], from, to, -legs[0]!.rise);
    // From the way behind an outside door the passage goes off to the side.
    if (legs[0]!.door)
      step(
        1,
        FACING[mouth.side],
        legs[1]!.rect.u0,
        legs[1]!.rect.u1,
        -legs[1]!.rise,
      );
    step(legs.length - 1, mouth.side, mouth.from, mouth.to, l.up ?? 0);
  }
}

// ---- Stair shaft, atrium and balustrades ----

/** Closes the edge of every hole in the ceiling up to the floor above. */
function holesOf(b: Builder): void {
  for (const c of b.cells) if (c.ceilingHoles.length) holesIn(b, c);
}
function holesIn(b: Builder, hall: Cell): void {
  const above = b.layout.floors[b.layout.floors.indexOf(b.floor) + 1]!;
  const light = b.lights.get(hall)!,
    wall = b.mesh('core', 'wall'),
    trim = b.mesh('core', 'trim');
  const tray = hall.style.ceiling === 'gypsum' ? 0.12 : 0.02,
    y0 = hall.y1 - tray,
    y1 = above.base,
    r = hall.rect;
  hall.ceilingHoles.forEach((h) => {
    const atrium = b.layout.voids.some((v) => v.rect === h);
    const row = atrium && b.frieze ? FRIEZE : SOFFIT;
    if (h.corner) {
      const line = outlineOf(h);
      line.forEach(([u, v], i) => {
        const [p, q] = line[(i + 1) % line.length]!,
          L = Math.hypot(p - u, q - v),
          // Towards the middle of the opening.
          n: V3 = [-(q - v) / L, 0, (p - u) / L];
        wall.grid(
          [u, y0, v],
          [p - u, 0, q - v],
          [0, y1 - y0, 0],
          n,
          STEP,
          (x, y) => [L * x, (y1 - y0) * y, L, y1 - y0],
          [row, 0, 0, 0],
          [1, 0, 0, 0],
          light,
        );
        const back = 0.05,
          mid = (y0 + hall.y1) / 2;
        barOf(
          trim,
          [u - n[0] * back, mid, v - n[2] * back],
          [p - n[0] * back, mid, q - n[2] * back],
          0.1,
          hall.y1 - y0,
          WHITE,
          light,
        );
      });
      return;
    }
    const q = clipTo(h, r);
    // Each side: the visible face looks into the hole.
    for (const name of SIDES) {
      const u = name[0] === 'u',
        dir = name[1] === '0' ? 1 : -1,
        at = q[name];
      const [from, to] = u ? [q.v0, q.v1] : [q.u0, q.u1];
      const edge = Math.abs(at - r[name]) < 0.01;
      const p = (s: number, y: number): V3 => (u ? [at, y, s] : [s, y, at]);
      const L = to - from,
        n: V3 = u ? [dir, 0, 0] : [0, 0, dir];
      wall.grid(
        p(from, y0),
        u ? [0, 0, L] : [L, 0, 0],
        [0, y1 - y0, 0],
        n,
        STEP,
        (x, y) => [L * x, (y1 - y0) * y, L, y1 - y0],
        [row, 0, 0, 0],
        [1, 0, 0, 0],
        light,
      );
      if (edge) continue;
      // Rim standing down from the ceiling.
      const a = Math.min(at, at - dir * 0.1),
        z = Math.max(at, at - dir * 0.1);
      if (u)
        boxOf(
          trim,
          a,
          z,
          y0,
          hall.y1,
          from - 0.1,
          to + 0.1,
          WHITE,
          light,
          dir > 0 ? 'XY' : 'xY',
        );
      else
        boxOf(
          trim,
          from - 0.1,
          to + 0.1,
          y0,
          hall.y1,
          a,
          z,
          WHITE,
          light,
          dir > 0 ? 'ZY' : 'zY',
        );
    }
  });
}

/** White bars across an opening, level with the ceiling below it. */
function gridOf(b: Builder, o: FloorOpening): void {
  const m = b.mesh('core', 'trim'),
    cell = cellAt(b.cells, (o.u0 + o.u1) / 2, o.v0 - 0.3),
    light = b.lights.get(cell ?? b.cells[0]!)!,
    y = b.floor.base - 0.3,
    R = o.corner ?? 0,
    mid = (o.v0 + o.v1) / 2,
    half = (o.v1 - o.v0) / 2;
  const n = Math.round((o.u1 - o.u0) / 0.55);
  for (let i = 1; i < n; i += 1) {
    const u = o.u0 + ((o.u1 - o.u0) * i) / n,
      d = Math.max(0, o.u0 + R - u, u - (o.u1 - R)),
      h = half - R + Math.sqrt(R * R - d * d);
    boxOf(m, u - 0.025, u + 0.025, y, y + 0.06, mid - h, mid + h, WHITE, light);
  }
  for (const k of [-0.5, 0, 0.5]) {
    const v = mid + k * half,
      end = R - Math.sqrt(Math.max(0, R * R - (k * half) ** 2));
    boxOf(
      m,
      o.u0 + end,
      o.u1 - end,
      y + 0.005,
      y + 0.055,
      v - 0.025,
      v + 0.025,
      WHITE,
      light,
    );
  }
}

function stairsOf(b: Builder): void {
  const hall = b.cells.find((c) => c.kind === 'hall')!;
  for (const ramp of b.layout.ramps)
    if (ramp.fromFloor === b.floor.floorId)
      flightOf(
        b,
        ramp,
        ramp === b.layout.exit
          ? b.cells.find((c) => c.kind === 'corridor' && c.ceilingHoles.length)!
          : hall,
      );
}
function flightOf(b: Builder, ramp: Ramp, cell: Cell): void {
  const light = b.lights.get(cell)!,
    /** Between two walls: no open side, a rail on both. */
    walled = ramp === b.layout.exit;
  const m = b.mesh('core', 'trim'),
    wall = b.mesh('core', 'wall');
  const { interior } = b.layout,
    shaft = ramp.rect,
    high = Math.abs(shaft.v1 - interior.v1) < 0.01;
  // The stairs run from the wall face to the open side.
  const v0 = high ? shaft.v0 : shaft.v0 + FACE,
    v1 = high || walled ? shaft.v1 - FACE : shaft.v1;
  const openV = high ? v0 : v1,
    dir = high ? -1 : 1;
  const rise = ramp.y1 - ramp.y0,
    L = shaft.u1 - shaft.u0,
    n = Math.round(rise / 0.165),
    t = L / n,
    r = rise / n;
  const lowest = b.layout.floors[0] === b.floor;
  const soffit = (u: number) => ramp.y0 + ((u - shaft.u0) / L) * rise - 0.3;
  const plaster: V4 = [SOFFIT, 0, 0, 0];
  for (let i = 1; i <= n; i += 1) {
    // Treads sit on the walking ramp at their middle.
    const u0 = shaft.u0 + (i - 0.5) * t,
      u1 = i === n ? shaft.u1 : u0 + t,
      y = ramp.y0 + i * r;
    m.quad(
      [
        [u0, y - r, v0],
        [u0, y - r, v1],
        [u0, y, v1],
        [u0, y, v0],
      ],
      [-1, 0, 0],
      [
        [v0, 0, 0.3, 2],
        [v1, 0, 0.3, 2],
        [v1, r, 0.3, 2],
        [v0, r, 0.3, 2],
      ],
      [...STONE.color.map((c) => c * 0.86), 0] as unknown as V4,
      light,
    );
    m.quad(
      [
        [u0 - 0.02, y, v0],
        [u1, y, v0],
        [u1, y, v1],
        [u0 - 0.02, y, v1],
      ],
      [0, 1, 0],
      [
        [u0, v0, 0.55, 2],
        [u1, v0, 0.55, 2],
        [u1, v1, 0.55, 2],
        [u0, v1, 0.55, 2],
      ],
      [...STONE.color, 0],
      light,
    );
    boxOf(
      m,
      u0 - 0.02,
      u0 + 0.045,
      y - 0.025,
      y + 0.003,
      v0,
      v1,
      NOSING,
      light,
      'y',
    );
    if (walled) continue;
    // Side of the step down to the soffit, or to the ground under the first flight.
    const low0 = lowest ? ramp.y0 : Math.max(soffit(u0), ramp.y0 - 0.2),
      low1 = lowest ? ramp.y0 : Math.max(soffit(u1), ramp.y0 - 0.2);
    wall.quad(
      [
        [u0, low0, openV],
        [u1, low1, openV],
        [u1, y, openV],
        [u0, y, openV],
      ],
      [0, 0, dir],
      [
        [1, 1, 4, 3],
        [1.3, 1, 4, 3],
        [1.3, 1.6, 4, 3],
        [1, 1.6, 4, 3],
      ],
      plaster,
      light,
      [1, 0, 0, 0],
    );
    if (!lowest)
      wall.quad(
        [
          [u0, low0, v0],
          [u1, low1, v0],
          [u1, low1, v1],
          [u0, low0, v1],
        ],
        [t > 0 ? 0.48 : 0, -0.88, 0],
        [
          [1, 1, 4, 3],
          [1.3, 1, 4, 3],
          [1.3, 1.6, 4, 3],
          [1, 1.6, 4, 3],
        ],
        plaster,
        light,
        [1, 0, 0, 0],
      );
  }
  if (lowest && !walled)
    // The space under the first flight is walled up.
    wall.grid(
      [shaft.u1, ramp.y0, v0],
      [0, 0, v1 - v0],
      [0, rise - 0.2, 0],
      [1, 0, 0],
      STEP,
      (x, y) => [x * (v1 - v0), y * rise, v1 - v0, rise],
      plaster,
      [1, 0, 0, 0],
      light,
    );
  // String board, posts and rail on the open side; a second rail on the wall.
  const slope = rise / L,
    y = (u: number) => ramp.y0 + (u - shaft.u0) * slope;
  const inset = openV - dir * 0.05;
  if (walled) {
    const [a, z] = [shaft.u0 + 0.12, shaft.u1 - 0.12];
    for (const [v, off] of [
      [v0 + 0.07, -0.07],
      [v1 - 0.07, 0.07],
    ] as const)
      if (b.steel)
        steelWallRail(b, [a, y(a) + 0.9, v], [z, y(z) + 0.9, v], off, light);
      else
        barOf(
          m,
          [a, y(a) + 0.9, v],
          [z, y(z) + 0.9, v],
          0.05,
          0.05,
          b.wood,
          light,
        );
    return;
  }
  barOf(
    m,
    [shaft.u0, y(shaft.u0) - 0.02, openV + dir * 0.012],
    [shaft.u1, y(shaft.u1) - 0.02, openV + dir * 0.012],
    0.03,
    0.34,
    b.steel ? STONE : b.wood,
    light,
  );
  const from = shaft.u0 + 0.12,
    to = shaft.u1 - 0.12;
  if (b.steel) {
    const back = high ? v1 - 0.07 : v0 + 0.07;
    steelRail(b, [from, y(from), inset], [to, y(to), inset], light, 1);
    steelWallRail(
      b,
      [from, y(from) + 0.9, back],
      [to, y(to) + 0.9, back],
      high ? 0.07 : -0.07,
      light,
    );
    return;
  }
  barOf(
    m,
    [from, y(from) + 1, inset],
    [to, y(to) + 1, inset],
    0.075,
    0.06,
    b.wood,
    light,
  );
  barOf(
    m,
    [from, y(from) + 0.9, high ? v1 - 0.07 : v0 + 0.07],
    [to, y(to) + 0.9, high ? v1 - 0.07 : v0 + 0.07],
    0.05,
    0.05,
    b.wood,
    light,
  );
  for (const u of [from, to]) newel(b, u, inset, y(u) - 0.1, 1.24, light);
  const count = Math.round((to - from) / 0.157);
  for (let i = 1; i < count; i += 1) {
    const u = from + ((to - from) * i) / count,
      foot = ramp.y0 + Math.max(0, Math.floor((u - shaft.u0) / t + 0.5)) * r;
    b.baluster(u, foot, inset, y(u) + 0.97 - foot, light);
  }
}

const out: [number, number] = [0, 0];
const AROUND = [
  [0, 1, 0],
  [1, 0, 0],
  [-1, 0, 0],
  [0, 0, 1],
  [0, 0, -1],
] as const;
function railingsOf(b: Builder): void {
  // A floor above a two-storey hall has none of its own, but may have a bay with an opening.
  const hall =
    b.cells.find((c) => c.kind === 'hall') ??
    b.cells.find((c) => c.floorHoles.length);
  if (!hall) return;
  const light = b.lights.get(hall)!;
  const { shaft } = b.layout,
    lowest = b.layout.floors[0] === b.floor;
  const up = b.layout.ramps.some((r) => r.fromFloor === b.floor.floorId);
  for (const w of railsOf(b.layout, b.floor)) {
    const byShaft =
      b.stairs &&
      w.a[0] >= shaft.u0 - 0.01 &&
      w.b[0] <= shaft.u1 + 0.01 &&
      w.a[1] >= shaft.v0 - 0.01 &&
      w.b[1] <= shaft.v1 + 0.01;
    // Under the first flight the stairs themselves are closed to the floor.
    if (byShaft && lowest) continue;
    const from: [number, number] = [...w.a];
    // Where the next flight still is low, its own rail keeps people in.
    if (byShaft && up && Math.abs(w.a[1] - w.b[1]) < 0.01)
      from[0] += (shaft.u1 - shaft.u0) * 0.3;
    if (byShaft && b.steel)
      steelRail(b, [from[0], w.y0, from[1]], [w.b[0], w.y0, w.b[1]], light);
    else {
      const at = b.cells.find((c) =>
        inRect(c.rect, (w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2),
      );
      balustrade(b, from, w.b, w.y0, (at && b.lights.get(at)) ?? light);
    }
  }
}

/** Frosted skylights over the openings in this floor, as bright as the day; false where a block has none. */
function skylightsOf(b: Builder): boolean {
  const look = ROOM_STYLES.skylights[b.layout.buildingId],
    hall =
      b.cells.find((c) => c.kind === 'hall') ??
      b.cells.find((c) => c.floorHoles.length);
  if (!look || !hall || look.floor !== b.floor.floorId) return false;
  const m = b.mesh('core', 'trim'),
    pane = b.mesh('core', 'pane'),
    light = b.lights.get(hall)!,
    y1 = hall.y1,
    // The glass hides the lamps drawn on the ceiling; frame and bars hang below it.
    y = y1 - 0.03,
    low = y1 - 0.09;
  /** Eight panes' worth of glass in one frame, with a lattice in the shape of a star. */
  const eightSided = (o: FloorOpening) => {
    const line = outlineOf(o),
      c = o.corner!,
      W = o.u1 - o.u0,
      D = o.v1 - o.v0;
    for (const [p, q, from, to] of [
      [o.v0, o.v0 + c, c, 0],
      [o.v0 + c, o.v1 - c, 0, 0],
      [o.v1 - c, o.v1, 0, c],
    ] as const) {
      const at = (u: number, v: number): [V3, V4] => [
        [u, y, v],
        [u - o.u0, v - o.v0, W, D],
      ];
      const four = [
        at(o.u0 + from, p),
        at(o.u1 - from, p),
        at(o.u1 - to, q),
        at(o.u0 + to, q),
      ] as const;
      pane.quad(
        four.map((x) => x[0]) as [V3, V3, V3, V3],
        [0, -1, 0],
        four.map((x) => x[1]) as [V4, V4, V4, V4],
        [1, 0.4, 0, 0],
        light,
      );
    }
    line.forEach(([u, v], i) => {
      const to = (k: number, h: number): V3 => {
        const [p, q] = line[(i + k) % 8]!;
        return [p, h, q];
      };
      barOf(
        m,
        [u, (low + y1) / 2, v],
        to(1, (low + y1) / 2),
        0.09,
        y1 - low,
        WHITE,
        light,
      );
      // The star: every corner joined to the third one from it.
      barOf(
        m,
        [u, low + 0.04, v],
        to(3, low + 0.04),
        0.045,
        0.04,
        WHITE,
        light,
      );
    });
  };
  for (const { rect: r } of b.layout.voids.filter(
    (v) => v.floorId === look.floor,
  )) {
    const u0 = r.u0 + look.inset,
      u1 = r.u1 - look.inset,
      v0 = r.v0 + look.inset,
      v1 = r.v1 - look.inset,
      W = u1 - u0,
      D = v1 - v0;
    if (W < 0.6 || D < 0.6) continue;
    if (r.corner) {
      eightSided({
        u0,
        u1,
        v0,
        v1,
        corner: Math.min(W, D) * (1 - Math.SQRT1_2),
      });
      continue;
    }
    pane.quad(
      [
        [u0, y, v0],
        [u1, y, v0],
        [u1, y, v1],
        [u0, y, v1],
      ],
      [0, -1, 0],
      [
        [0, 0, W, D],
        [W, 0, W, D],
        [W, D, W, D],
        [0, D, W, D],
      ],
      [1, 0.4, 0, 0],
      light,
    );
    const f = 0.07;
    for (const [a, z, p, q] of [
      [u0 - f, u1 + f, v0 - f, v0],
      [u0 - f, u1 + f, v1, v1 + f],
      [u0 - f, u0, v0, v1],
      [u1, u1 + f, v0, v1],
    ] as const)
      boxOf(m, a, z, low, y1, p, q, WHITE, light, 'Y');
    const nu = Math.max(1, Math.round(W / look.bars)),
      nv = Math.max(1, Math.round(D / look.bars));
    for (let i = 1; i < nu; i += 1) {
      const u = u0 + (W * i) / nu;
      boxOf(m, u - 0.02, u + 0.02, low + 0.02, y, v0, v1, WHITE, light, 'YzZ');
    }
    for (let i = 1; i < nv; i += 1) {
      const v = v0 + (D * i) / nv;
      boxOf(m, u0, u1, low + 0.03, y, v - 0.02, v + 0.02, WHITE, light, 'YxX');
    }
  }
  return true;
}

// ---- Dome hall ----

/** Coffered ceiling with a plain dome on a ring of small arched windows. */
function domeCeiling(b: Builder, c: Cell): void {
  const { rect: r } = c,
    light = b.lights.get(c)!,
    y = c.y1,
    R = c.style.dome;
  const plate = b.mesh('upper', `ceiling:${c.style.ceilingColor}`),
    m = b.mesh('upper', 'trim'),
    pane = b.mesh('upper', 'pane');
  // The dome sits over the open part of a hall with a stair, still on the lines of its coffers.
  const { grand } = b.layout,
    axis = (r.v0 + r.v1) / 2,
    step = c.light.pitch[0],
    open = grand && (grand.openings[0].v0 + grand.openings[0].v1) / 2;
  const cu = (r.u0 + r.u1) / 2,
    cv = axis + (open ? Math.round((open - axis) / step) * step : 0),
    W = r.u1 - r.u0,
    D = r.v1 - r.v0;
  const info: V4 = [0, 0, lightIndex(c.style.light), 0],
    more: V4 = [0, 0, 2, 0];
  const pitch = c.light.pitch[0],
    S = Math.ceil(R / pitch - 0.5) * pitch + pitch / 2;
  const bu = Math.min(S, W / 2),
    bv = Math.min(S, D / 2);
  const flat = (q: Rect) => {
    const du = q.u1 - q.u0,
      dv = q.v1 - q.v0;
    plate.grid(
      [q.u0, y, q.v0],
      [du, 0, 0],
      [0, 0, dv],
      [0, -1, 0],
      STEP * 1.5,
      (x, z) => [q.u0 + du * x - r.u0, q.v0 + dv * z - r.v0, W, D],
      info,
      more,
      light,
    );
  };
  for (const q of cut(r, [
    { u0: cu - bu, u1: cu + bu, v0: cv - bv, v1: cv + bv },
  ]))
    flat(q);
  // From the square to the circle.
  const N = 64,
    ring = (i: number, rad: number): [number, number] => [
      cu + Math.cos((i / N) * Math.PI * 2) * rad,
      cv + Math.sin((i / N) * Math.PI * 2) * rad,
    ];
  const square = (i: number): [number, number] => {
    const a = (i / N) * Math.PI * 2,
      x = Math.cos(a),
      z = Math.sin(a),
      k = 1 / Math.max(Math.abs(x) / bu, Math.abs(z) / bv);
    return [cu + x * k, cv + z * k];
  };
  const v = (p: [number, number]) =>
    plate.vertex(
      [p[0], y, p[1]],
      [0, -1, 0],
      [p[0] - r.u0, p[1] - r.v0, W, D],
      info,
      more,
      light,
    );
  for (let i = 0; i < N; i += 1)
    plate.face(
      v(square(i)),
      v(square(i + 1)),
      v(ring(i + 1, R)),
      v(ring(i, R)),
      false,
    );
  // Beams between the coffers with a small step.
  const white = finish(c.style.ceilingColor, 0.05);
  const beam = (
    along: 'u' | 'v',
    at: number,
    half: number,
    drop: number,
    f = white,
  ) => {
    const [from, to, edge, mid, span] =
      along === 'u'
        ? [r.u0, r.u1, bu, cu, Math.abs(at - cv) < bv - 0.1]
        : [r.v0, r.v1, bv, cv, Math.abs(at - cu) < bu - 0.1];
    for (const [p, q] of span
      ? [
          [from, mid - edge],
          [mid + edge, to],
        ]
      : [[from, to]]) {
      if (q! - p! < 0.02) continue;
      if (along === 'u')
        boxOf(m, p!, q!, y - drop, y, at - half, at + half, f, light, 'Y');
      else boxOf(m, at - half, at + half, y - drop, y, p!, q!, f, light, 'Y');
    }
  };
  for (const [along, mid, half] of [
    ['u', axis, D / 2],
    ['v', cu, W / 2],
  ] as const)
    for (let k = pitch / 2; k < half - 0.05; k += pitch)
      for (const s of [-1, 1]) {
        beam(along, mid + s * k, 0.15, 0.28);
        beam(along, mid + s * k, 0.21, 0.1);
      }
  // Cornice where walls and ceiling meet.
  for (const [h, d] of [
    [0.34, 0.09],
    [0.22, 0.17],
    [0.1, 0.26],
  ] as const) {
    boxOf(m, r.u0, r.u1, y - h, y, r.v0, r.v0 + d, white, light, 'Yz');
    boxOf(m, r.u0, r.u1, y - h, y, r.v1 - d, r.v1, white, light, 'YZ');
    boxOf(m, r.u0, r.u0 + d, y - h, y, r.v0, r.v1, white, light, 'Yx');
    boxOf(m, r.u1 - d, r.u1, y - h, y, r.v0, r.v1, white, light, 'YX');
  }
  // Ring, drum with windows, second ring, dome.
  const band = (
    r0: number,
    y0: number,
    r1: number,
    y1: number,
    glow: [number, number],
    f = white,
  ) => {
    const nr = y1 - y0,
      ny = r1 - r0,
      len = Math.hypot(nr, ny) || 1;
    for (let i = 0; i < N; i += 1) {
      const p = (k: number, rad: number, h: number): V3 => {
        const [px, pz] = ring(k, rad);
        return [px, h, pz];
      };
      const a = ((i + 0.5) / N) * Math.PI * 2,
        n: V3 = [
          (-Math.cos(a) * nr) / len,
          ny / len > 0 && nr === 0 ? -1 : (ny / len) * -1,
          (-Math.sin(a) * nr) / len,
        ];
      m.quad(
        [p(i, r0, y0), p(i + 1, r0, y0), p(i + 1, r1, y1), p(i, r1, y1)],
        n,
        [
          [0, 0, 0.05, 0],
          [1, 0, 0.05, 0],
          [1, 1, 0.05, 0],
          [0, 1, 0.05, 0],
        ],
        [...f.color, 0],
        glow,
      );
    }
  };
  const drum = 1.05,
    low = 0.16;
  band(R + 0.16, y - 0.12, R - 0.06, y - 0.12, [0.45, 0.5]);
  band(R - 0.06, y - 0.12, R - 0.06, y + low, [0.5, 0.75]);
  band(R - 0.06, y + low, R, y + low, [0.4, 0.6]);
  band(R, y + low, R, y + drum, [0.5, 0.8]);
  band(R - 0.08, y + drum, R - 0.08, y + drum + 0.14, [0.5, 0.95]);
  band(R, y + drum, R - 0.08, y + drum, [0.4, 0.9]);
  const M = 10,
    rise = R * 0.86,
    top = y + drum + 0.14;
  for (let k = 0; k < M; k += 1) {
    const a = (k / M) * (Math.PI / 2),
      z = ((k + 1) / M) * (Math.PI / 2);
    band(
      Math.cos(a) * (R - 0.02),
      top + Math.sin(a) * rise,
      Math.max(0.001, Math.cos(z) * (R - 0.02)),
      top + Math.sin(z) * rise,
      [0.52 + 0.1 * (1 - k / M), 1.05 - 0.35 * (k / M)],
    );
  }
  // Ring of little arched windows.
  const holes = 24,
    half = 0.2,
    h0 = low + 0.16,
    h1 = drum - 0.36,
    f = finish(c.window.frame, 0.3);
  for (let i = 0; i < holes; i += 1) {
    const a = ((i + 0.5) / holes) * Math.PI * 2,
      x = Math.cos(a),
      z = Math.sin(a),
      n: V3 = [-x, 0, -z];
    const at = (s: number, h: number, d: number): V3 => [
      cu + x * (R - d) - z * s,
      y + h,
      cv + z * (R - d) + x * s,
    ];
    const T = 6,
      arc = Array.from(
        { length: T + 1 },
        (_, k) =>
          [
            -half + (2 * half * k) / T,
            h1 + 0.24 * pointed(1 - Math.abs((2 * k) / T - 1)),
          ] as const,
      );
    const fan = (
      mesh: RoomMesh,
      grow: number,
      d: number,
      inf: V4,
      box: V4,
      glow: LightSource,
    ) => {
      const p = [at(-half - grow, h0 - grow, d), at(half + grow, h0 - grow, d)],
        c0 = mesh.vertex(at(0, h0, d), n, box, inf, [0, 0, 0, 0], glow);
      const rim = [
        ...p.slice(1),
        ...[...arc]
          .reverse()
          .map(([s, h]) => at(s * (1 + grow / half), h + grow, d)),
        p[0]!,
        p[1]!,
      ];
      const ids = rim.map((q) =>
        mesh.vertex(q, n, box, inf, [0, 0, 0, 0], glow),
      );
      for (let k = 0; k + 1 < ids.length; k += 1)
        mesh.triangle(
          c0,
          ids[k]!,
          ids[k + 1]!,
          RoomMesh.flipped(
            sub(rim[k]!, at(0, h0, d)),
            sub(rim[k + 1]!, at(0, h0, d)),
            n,
          ),
        );
    };
    fan(m, 0.045, 0.02, [...f.color, 0], [0, 0, 0.3, 0], [0.4, 0.5]);
    fan(pane, 0, 0.03, [1, i, 0, 0], [0, 0.2, 0.4, 0.5], [0.4, 0.8]);
  }
}
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Framed pictures and plaques; they share the sign sheet, so they cost no extra draw call. */
function picturesOf(b: Builder, c: Cell, name: SideName): void {
  const hung = picturesOn(b.layout.buildingId, b.floor.floorId, c, name);
  if (!hung.length) return;
  const light = b.lights.get(c)!,
    board = new Board(c, c.sides[name]),
    trim = b.mesh('core', 'trim'),
    sign = b.mesh('core', 'sign');
  for (const p of hung) {
    const metal = p.show === 'plaque',
      rim = finish(metal ? '#6d5426' : '#3b2014', metal ? 0.8 : 0.5);
    const { a, b: z, y0, y1 } = p,
      f = PICTURE_FRAME;
    board.box(trim, a, z, y0, y1, 0, 0.018, rim, light);
    for (const [s0, s1, h0, h1] of [
      [a, z, y0, y0 + f],
      [a, z, y1 - f, y1],
      [a, a + f, y0 + f, y1 - f],
      [z - f, z, y0 + f, y1 - f],
    ] as const)
      board.box(trim, s0, s1, h0, h1, 0.018, metal ? 0.024 : 0.036, rim, light);
    const place = b.sheet.places.get(`picture:${p.show}`);
    if (place)
      board.sign2(sign, p.s, p.h, PICTURE_SIZE[p.show], place, light, 0, 0.021);
  }
}

/**
 * Entrance hall details that lie flat, so nobody can bump into them: a panelled reception front
 * with windows, the round clock on the gallery edge and a mat inside every entrance door.
 * Settings: `receptions` in data/details/interiors.json.
 */
function receptionOf(b: Builder, c: Cell): void {
  const look = ROOM_STYLES.receptions[b.layout.buildingId];
  if (!look || look.floor !== b.floor.floorId) return;
  const light = b.lights.get(c)!,
    m = b.mesh('core', 'trim'),
    wood = b.doorWood,
    dark = finish('#33130d', 0.5, PATTERN.wood);
  const side = c.sides[look.side],
    board = new Board(c, side),
    from = side.from + look.panel[0],
    to = from + look.panel[1],
    top = look.height;
  if (to > side.to || side.openings.some((o) => o.b > from && o.a < to))
    throw new Error(
      `data/details/interiors.json: the reception front of block ${b.layout.buildingId} covers a door or window`,
    );
  const sill = 1.12,
    head = top - 0.28,
    holes = look.windows.map(
      ([mid, w]) => [from + mid - w / 2, from + mid + w / 2] as const,
    );
  if (look.boarded) {
    // Boarded front with a plinth, a shelf under the windows and a cornice.
    board.box(m, from, to, 0, sill, 0, 0.05, wood, light);
    board.box(m, from, to, head, top, 0, 0.05, wood, light);
    let s = from;
    for (const [a, z] of [...holes, [to, to] as const]) {
      board.box(m, s, a, sill, head, 0, 0.05, wood, light);
      s = z;
    }
    board.box(m, from, to, 0, 0.12, 0, 0.07, dark, light);
    board.box(m, from - 0.03, to + 0.03, top, top + 0.07, 0, 0.1, dark, light);
    board.box(m, from, to, sill - 0.05, sill, 0, 0.16, dark, light);
    // Raised panels below, a row of small ones above.
    const n = Math.round((to - from) / 0.58),
      step = (to - from) / n;
    for (let k = 0; k < n; k += 1) {
      const a = from + k * step;
      board.box(
        m,
        a + 0.07,
        a + step - 0.07,
        0.2,
        0.98,
        0.05,
        0.065,
        dark,
        light,
      );
      board.box(
        m,
        a + 0.11,
        a + step - 0.11,
        0.25,
        0.93,
        0.05,
        0.078,
        wood,
        light,
      );
      board.box(
        m,
        a + 0.07,
        a + step - 0.07,
        head + 0.08,
        top - 0.05,
        0.05,
        0.065,
        dark,
        light,
      );
    }
  } else
    // A service window in the plain wall: only a shelf under it.
    for (const [a, z] of holes)
      board.box(m, a - 0.12, z + 0.12, sill - 0.05, sill, 0, 0.24, dark, light);
  for (const [a, z] of holes) {
    board.box(m, a, z, sill, head, 0, 0.012, finish('#20262a', 1), light);
    // Frame, slim bars and a lattice of small panes along the top.
    for (const [p, q, h0, h1] of [
      [a, a + 0.05, sill, head],
      [z - 0.05, z, sill, head],
      [a, z, sill, sill + 0.05],
      [a, z, head - 0.05, head],
      [a, z, head - 0.3, head - 0.27],
    ] as const)
      board.box(m, p, q, h0, h1, 0.012, 0.06, dark, light);
    const bars = Math.max(1, Math.round((z - a) / 0.45)),
      small = bars * 2;
    for (let k = 1; k < bars; k += 1)
      board.box(
        m,
        a + ((z - a) * k) / bars - 0.013,
        a + ((z - a) * k) / bars + 0.013,
        sill,
        head,
        0.012,
        0.04,
        dark,
        light,
      );
    for (let k = 1; k < small; k += 2)
      board.box(
        m,
        a + ((z - a) * k) / small - 0.01,
        a + ((z - a) * k) / small + 0.01,
        head - 0.27,
        head,
        0.012,
        0.035,
        dark,
        light,
      );
  }
  // Blue sign on two rods from the gallery, or from the ceiling where there is none.
  const words = b.sheet.places.get('offices');
  if (words) {
    const [w, t] = SIGN_SIZE.offices,
      s = side.from + look.sign,
      h = top + 0.2 + t / 2,
      d = 0.6,
      p = board.at(s, 0, d),
      g = b.layout.grand,
      over = g?.decks.some(
        (q) => p[0] > q.u0 && p[0] < q.u1 && p[2] > q.v0 && p[2] < q.v1,
      )
        ? g.top - g.thickness
        : c.y1;
    board.box(
      m,
      s - w / 2 - 0.02,
      s + w / 2 + 0.02,
      h - t / 2 - 0.02,
      h + t / 2 + 0.02,
      d - 0.03,
      d,
      finish('#1c4f8c', 0.4),
      light,
    );
    board.sign2(
      b.mesh('core', 'sign'),
      s,
      h,
      SIGN_SIZE.offices,
      words,
      light,
      0,
      d + 0.003,
    );
    for (const k of [-1, 1]) {
      const x = s + k * w * 0.4;
      board.box(
        m,
        x - 0.008,
        x + 0.008,
        h + t / 2,
        over - c.y0,
        d - 0.023,
        d - 0.007,
        STEEL,
        light,
      );
    }
  }
  // Wall clock on the gallery edge: rim, face, twelve marks and two hands.
  if (c.style.gallery && b.layout.grand) {
    const over = new Board(c, c.sides[look.clock]),
      mid = (over.side.from + over.side.to) / 2,
      h = c.style.gallery - 0.22,
      d = clockSpot(b.layout, over.side),
      N = 28;
    const disc = (radius: number, out: number, f: Finish) => {
      const at = (k: number): V3 =>
        over.at(
          mid + Math.cos((k / N) * Math.PI * 2) * radius,
          h + Math.sin((k / N) * Math.PI * 2) * radius,
          out,
        );
      const box: V4 = [0, 0, f.gloss, f.pattern],
        info: V4 = [...f.color, 0],
        hub = over.at(mid, h, out);
      const centre = m.vertex(hub, over.normal, box, info, [0, 0, 0, 0], light),
        rim = Array.from({ length: N + 1 }, (_, k) =>
          m.vertex(at(k), over.normal, box, info, [0, 0, 0, 0], light),
        );
      for (let k = 0; k < N; k += 1)
        m.triangle(
          centre,
          rim[k]!,
          rim[k + 1]!,
          RoomMesh.flipped(sub(at(k), hub), sub(at(k + 1), hub), over.normal),
        );
    };
    disc(0.19, d, BLACK);
    disc(0.168, d + 0.004, WHITE);
    for (let k = 0; k < 12; k += 1) {
      const x = mid + Math.sin((k / 12) * Math.PI * 2) * 0.143,
        y = h + Math.cos((k / 12) * Math.PI * 2) * 0.143;
      over.box(
        m,
        x - 0.007,
        x + 0.007,
        y - 0.007,
        y + 0.007,
        d + 0.004,
        d + 0.007,
        BLACK,
        light,
      );
    }
    over.box(
      m,
      mid - 0.006,
      mid + 0.006,
      h,
      h + 0.12,
      d + 0.004,
      d + 0.009,
      BLACK,
      light,
    );
    over.box(
      m,
      mid,
      mid + 0.08,
      h - 0.007,
      h + 0.007,
      d + 0.004,
      d + 0.009,
      BLACK,
      light,
    );
  }
  // Blue mats inside the entrance doors.
  const blue = finish('#1d5c94');
  for (const name of SIDES)
    for (const o of c.sides[name].openings)
      if (o.kind === 'open' && c.sides[name].exterior) {
        const mid = (o.a + o.b) / 2,
          [w, deep] = look.mat;
        new Board(c, c.sides[name]).box(
          m,
          mid - w / 2,
          mid + w / 2,
          0.001,
          0.012,
          0.35,
          0.35 + deep,
          blue,
          light,
        );
      }
}

/** Row of wooden lockers, five doors high, on a corridor wall. */
function lockersOf(b: Builder, c: Cell): void {
  for (const look of ROOM_STYLES.lockers[b.layout.buildingId] ?? [])
    if (look.floor === b.floor.floorId && c.kind === 'corridor')
      lockerRow(b, c, look);
}
function lockerRow(b: Builder, c: Cell, look: Lockers): void {
  const side = c.sides[look.side],
    [from, length] = look.at,
    to = from + length;
  if (from < side.from || to > side.to) return;
  if (side.openings.some((o) => o.b > from - 0.1 && o.a < to + 0.1))
    throw new Error(
      `data/details/interiors.json: the lockers of block ${b.layout.buildingId} cover a door`,
    );
  const board = new Board(c, side),
    m = b.mesh('core', 'trim'),
    light = b.lights.get(c)!,
    body = finish('#5f3319', 0.4, PATTERN.wood),
    leaf = finish('#96592f', 0.5, PATTERN.wood);
  const { depth, height } = look,
    n = Math.max(1, Math.round(length / 0.36)),
    w = length / n,
    h = (height - 0.14) / 5;
  board.box(m, from, to, 0, height, 0, depth, body, light);
  for (let i = 0; i < n; i += 1)
    for (let k = 0; k < 5; k += 1) {
      const a = from + i * w,
        y = 0.1 + k * h;
      board.box(
        m,
        a + 0.015,
        a + w - 0.015,
        y + 0.015,
        y + h - 0.015,
        depth,
        depth + 0.012,
        leaf,
        light,
      );
      board.box(
        m,
        a + w - 0.07,
        a + w - 0.045,
        y + h / 2 - 0.03,
        y + h / 2 + 0.03,
        depth + 0.012,
        depth + 0.022,
        STEEL,
        light,
      );
    }
}

/** Turned wooden baluster, one metre high; scaled to the rail it stands under. */
export function balusterGeometry(hex: string): THREE.BufferGeometry {
  const profile: [number, number][] = [
    [0.02, 0],
    [0.02, 0.12],
    [0.026, 0.14],
    [0.013, 0.17],
    [0.024, 0.3],
    [0.026, 0.38],
    [0.012, 0.58],
    [0.022, 0.62],
    [0.012, 0.66],
    [0.016, 0.8],
    [0.02, 0.86],
    [0.02, 1],
  ];
  const lathe = new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    6,
  );
  const g = new THREE.BufferGeometry();
  const count = lathe.attributes.position!.count,
    f = finish(hex, 0.6, PATTERN.wood);
  g.setAttribute('position', lathe.attributes.position!);
  g.setAttribute('normal', lathe.attributes.normal!);
  const box = new Float32Array(count * 4),
    info = new Float32Array(count * 4);
  for (let i = 0; i < count; i += 1) {
    box.set(
      [lathe.attributes.position!.getY(i), i * 0.01, f.gloss, f.pattern],
      i * 4,
    );
    info.set([...f.color, 0], i * 4);
  }
  g.setAttribute('aBox', new THREE.BufferAttribute(box, 4));
  g.setAttribute('aInfo', new THREE.BufferAttribute(info, 4));
  g.setAttribute(
    'aMore',
    new THREE.BufferAttribute(new Float32Array(count * 4), 4),
  );
  g.setIndex(lathe.index);
  return g;
}
