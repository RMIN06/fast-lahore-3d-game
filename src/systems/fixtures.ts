import details from '../../data/details/furniture.json';
import outdoor from '../../data/details/outdoor.json';
import drawn from '../../data/details/seats.json';
import { freeSpans, picturesOn, planFloor } from '../realism/rooms-plan';
import type { SideName } from '../realism/rooms-plan';
import { cellStyleOf, ROOM_STYLES } from '../realism/rooms-style';
import type { Campus, Vec2 } from '../types/campus';
import { groundHeightAt } from '../world/outdoor';
import type { OutdoorData } from '../world/outdoor';
import { pointInPolygon } from './campus-geometry';
import { centroid } from './geometry-utils';
import type { FloorLayout, InteriorLayout, Rect, RoomLayout } from './interior';
import { BOARD, hasDoorLeaf, inRect, toLocal, toWorld } from './interior';
import { curveAt } from './curved-stair';
import { HALLS, hallPieces } from './halls';
import { hash, rng } from './npc';

// M10 fixtures: the things the player can use (seats, PCs, shelves, counters,
// benches, lecterns, prayer spots, parking, doors). Their positions are
// GENERATED from room and area geometry, like the M7 interiors, so they are
// placeholders (real furniture plans do not exist). Tasks refer to them by
// kind and place, never by coordinates.
//
// The same pass also returns what is DRAWN: every fixture's furniture plus
// things that are only looked at (boards, plants, tables, bins…). Models are
// named in art/furniture.py; colours and block styles are in
// data/details/furniture.json.

export type FixtureKind =
  | 'seat'
  | 'pc'
  | 'lectern'
  | 'shelf'
  | 'counter'
  | 'desk'
  | 'bench'
  | 'prayer'
  | 'bay'
  | 'rack'
  | 'door';

/** Kinds you sit on (E sits, E or a movement key stands). */
export const SEATING: readonly FixtureKind[] = [
  'seat',
  'pc',
  'bench',
  'prayer',
];

export type Vec3 = [number, number, number];

export interface Fixture {
  id: string;
  kind: FixtureKind;
  /** Floor point to stand or sit at (feet), world metres. */
  position: Vec3;
  /** Facing (three.js yaw: 0 faces -Z) when using it. */
  yaw: number;
  /** Where it is: a room (space) in a building, or an outdoor area. */
  spaceId?: string;
  buildingId?: string;
  floorId?: string;
  areaId?: string;
  /** Shelf code (library) and other short labels for the prompt. */
  code?: string;
  label: string;
}

/** Models in public/world/furniture.glb (see art/furniture.py). */
export const FURNITURE = [
  'chair_shell',
  'chair_tablet',
  'desk_two',
  'desk_teacher',
  'rostrum',
  'whiteboard',
  'screen_pull',
  'projector',
  'fan_ceiling',
  'lab_bench',
  'lab_desk',
  'chair_swivel',
  'chair_office',
  'table_library',
  'chair_bent',
  'carrel',
  'bookshelf',
  'sofa_two',
  'sofa_one',
  'sofa_cream',
  'table_coffee',
  'counter_library',
  'reception',
  'counter_office',
  'counter_cafe',
  'counter_food',
  'counter_books',
  'desk_fastfood',
  'freezer_ice',
  'copier',
  'fridge',
  'table_cafe',
  'chair_cafe',
  'aud_seat',
  'seat_class',
  'desk_closed',
  'platform_class',
  'floor_well',
  'column_park',
  'beam_park',
  'stool_lab',
  'table_lab',
  'bench_lab',
  'press_lab',
  'shaker_lab',
  'flume_lab',
  'table_round',
  'table_reading',
  'table_stage',
  'bench_steel',
  'notice_board',
  'water_cooler',
  'extinguisher',
  'bin_blue',
  'bin_small',
  'plant_palm_pot',
  'plant_pothos_pot',
  'plant_palm_drum',
  'plant_pothos_drum',
  'plant_palm_box',
  'plant_bamboo_box',
  'plant_monstera_box',
  'cupboard_red',
  'basin',
  'mirror',
  'cubicle',
  'stall_wood',
  'screen_wood',
  'shoes',
  'desk_office',
  'panel_office',
  'cabinet_file',
  'bed_medical',
  'cabinet_medical',
  'table_tennis',
  'table_games',
  'stool_low',
  'wall_clock',
  'door_leaf',
  'bench_park',
  'bench_wood',
  'mat_prayer',
  'bay_lines',
  'rack_bike',
  // Parked in the basements: the models of vehicles.glb.
  'car_hatch',
  'car_sedan',
  'car_van',
  'car_suv',
  'bike',
] as const;
export type FurnitureKind = (typeof FURNITURE)[number];

/** One piece of furniture to draw. Not interactive by itself. */
export interface FurnitureItem {
  /** Only on things others look up: `games_table:<space>:<n>`. */
  id?: string;
  model: FurnitureKind;
  /** Floor point (or wall foot, or ceiling point for hanging things), world metres. */
  position: Vec3;
  yaw: number;
  /** Colour of the cloth or plastic parts, '#rrggbb'. */
  tint?: string;
  buildingId?: string;
  floorId?: string;
  /** Missing in corridors and halls. */
  spaceId?: string;
  /** In a room without a wall towards the hall, or behind a shop window, so it is seen from there. */
  open?: true;
  /** One of many in close rows: people walk past its front, so only its back blocks them. */
  row?: true;
}

const TINTS = details.tints as Record<string, string[] | undefined>;
const STYLES = details.styles as Record<string, { class: string } | undefined>;

const yawOf = (dx: number, dz: number) => Math.atan2(-dx, -dz);

/** Library shelves: codes A1..F6 in reading order. */
export const SHELF_LETTERS = 'ABCDEF';

/** Direction something looks, seen from the doorway: front = away from the door. */
type Face = 'front' | 'back' | 'left' | 'right';
/** A model placed relative to its fixture: metres ahead, to the right, loose turn (rad) and slide (m). */
type Part = [
  model: FurnitureKind,
  ahead?: number,
  right?: number,
  turn?: number,
  slide?: number,
];

interface Ctx {
  layout: InteriorLayout;
  room: RoomLayout;
  footprint?: Vec2[];
  out: Fixture[];
  items: FurnitureItem[];
  random: () => number;
  /** Ceiling height above the floor. */
  ceiling: number;
  /** The whole plan turned by 180 degrees: its front wall is the one with the door. */
  turned?: true;
}

/** Inner face of a wall, from the room rectangle (walls are 0.2 m thick). */
const WALL_FACE = 0.105;
/** From the middle of a sofa for two to the middle of a cushion (m). */
const CUSHION = 0.36;

/** Room-local helpers: d = depth from the door wall inward, w = across. */
function roomAxes(room: RoomLayout) {
  const into = { u: -room.doorFacing.u, v: -room.doorFacing.v };
  const across = { u: -into.v, v: into.u };
  const r = room.rect;
  const depth = Math.abs(into.u) > 0.5 ? r.u1 - r.u0 : r.v1 - r.v0;
  const width = Math.abs(into.u) > 0.5 ? r.v1 - r.v0 : r.u1 - r.u0;
  // Door-wall centre line (local), then step inward.
  const cu = (r.u0 + r.u1) / 2,
    cv = (r.v0 + r.v1) / 2;
  const wallU = Math.abs(into.u) > 0.5 ? (into.u > 0 ? r.u0 : r.u1) : cu;
  const wallV = Math.abs(into.v) > 0.5 ? (into.v > 0 ? r.v0 : r.v1) : cv;
  return { into, across, depth, width, wallU, wallV };
}

/** World yaw of a local direction. */
function worldYaw(layout: InteriorLayout, u: number, v: number) {
  const f = layout.frame;
  return yawOf(f.u[0] * u + f.v[0] * v, f.u[1] * u + f.v[1] * v);
}

function spot(ctx: Ctx, d: number, w: number, face: Face) {
  const { layout, room, footprint } = ctx;
  const a = roomAxes(room);
  if (ctx.turned) {
    d = a.depth - d;
    w = -w;
  }
  const [x, z] = toWorld(
    layout.frame,
    a.wallU + a.into.u * d + a.across.u * w,
    a.wallV + a.into.v * d + a.across.v * w,
  );
  // Generated room rectangles can run past an irregular footprint.
  if (footprint && !pointInPolygon([x, z], footprint)) return undefined;
  const along = face === 'front' || face === 'back' ? a.into : a.across;
  const sign = (face === 'front' || face === 'right') === !ctx.turned ? 1 : -1;
  return { x, z, yaw: worldYaw(layout, along.u * sign, along.v * sign) };
}

const pickTint = (model: FurnitureKind, random: () => number) => {
  const list = TINTS[model];
  return list?.[Math.floor(random() * list.length)];
};

function draw(
  ctx: Ctx,
  part: Part,
  p: { x: number; z: number; yaw: number },
  y = 0,
  tint?: string,
) {
  const [model, ahead = 0, right = 0, turn = 0, slide = 0] = part;
  const { random } = ctx;
  const loose = (k: number) => (random() * 2 - 1) * k;
  const fx = -Math.sin(p.yaw),
    fz = -Math.cos(p.yaw);
  const f = ahead + loose(slide),
    s = right + loose(slide);
  const color = tint ?? pickTint(model, random);
  ctx.items.push({
    model,
    position: [
      p.x + fx * f - fz * s,
      ctx.room.anchor[1] + y,
      p.z + fz * f + fx * s,
    ],
    yaw: p.yaw + loose(turn),
    ...(color ? { tint: color } : {}),
    buildingId: ctx.layout.buildingId,
    floorId: ctx.room.floorId,
    spaceId: ctx.room.spaceId,
  });
}

/** Furniture that is only looked at. */
function put(
  ctx: Ctx,
  model: FurnitureKind,
  d: number,
  w: number,
  face: Face,
  {
    y = 0,
    turn = 0,
    slide = 0,
    tint,
  }: { y?: number; turn?: number; slide?: number; tint?: string } = {},
) {
  const p = spot(ctx, d, w, face);
  if (p) draw(ctx, [model, 0, 0, turn, slide], p, y, tint);
}

/** A usable fixture and the furniture that shows it. */
function place(
  ctx: Ctx,
  kind: FixtureKind,
  d: number,
  w: number,
  face: Face,
  index: number,
  parts: Part[],
  extra: Partial<Fixture> = {},
  tint?: string,
) {
  const { layout, room, out } = ctx;
  const p = spot(ctx, d, w, face);
  if (!p) return;
  out.push({
    id: `${kind}:${room.spaceId}:${index}`,
    kind,
    position: [p.x, room.anchor[1], p.z],
    yaw: p.yaw,
    spaceId: room.spaceId,
    buildingId: layout.buildingId,
    floorId: room.floorId,
    label: room.code ?? room.name,
    ...extra,
  });
  for (const part of parts) draw(ctx, part, p, 0, tint);
}

const range = (n: number) =>
  Array.from({ length: Math.max(0, n) }, (_, i) => i);

/**
 * Seat positions across a room: blocks of `block` seats with side aisles
 * between them, and a wide middle aisle in line with the door.
 */
export function seatColumns(
  width: number,
  pitch: number,
  block: number,
  { aisle = 1.4, side = 0.6, between = 1.05, max = 12 } = {},
): number[] {
  const half: number[] = [];
  let x = aisle / 2;
  while (x + pitch <= width / 2 - side && half.length < max) {
    half.push(x + pitch / 2);
    x += pitch + (half.length % block === 0 ? between : 0);
  }
  return [...half.map((w) => -w).reverse(), ...half];
}

/** Rows from the door side to the front, pushed towards the front wall. */
export function seatRows(
  depth: number,
  pitch: number,
  first: number,
  front: number,
  max: number,
): number[] {
  const rows = Math.max(
    1,
    Math.min(max, Math.floor((depth - front - first) / pitch) + 1),
  );
  const start = Math.max(first, depth - front - (rows - 1) * pitch);
  return range(rows).map((r) => start + r * pitch);
}

/** One centred block with aisles on both sides, for rooms too narrow for a middle aisle. */
const centreBlock = (width: number, pitch: number, side: number) => {
  const n = Math.max(1, Math.floor((width - side * 2) / pitch));
  return range(n).map((i) => (i - (n - 1) / 2) * pitch);
};

/** Board, screen, projector, teacher's desk and lectern at the front wall. */
function teachingWall(
  ctx: Ctx,
  lecternAt: { d: number; w: number },
  desk = true,
) {
  const { depth, width } = roomAxes(ctx.room);
  const wall = depth - WALL_FACE;
  put(ctx, 'whiteboard', wall, 0.62, 'back');
  put(ctx, 'screen_pull', wall, -1.02, 'back', { y: ctx.ceiling });
  put(ctx, 'projector', depth - 3.3, -1.02, 'front', { y: ctx.ceiling });
  place(ctx, 'lectern', lecternAt.d, lecternAt.w, 'back', 0, [['rostrum']]);
  if (desk && width > 6.5) {
    const w = -Math.min(2.5, width / 2 - 1.2);
    put(ctx, 'desk_teacher', depth - 1.75, w, 'back', { turn: 0.03 });
    put(ctx, 'chair_office', depth - 1.05, w + 0.1, 'back', {
      turn: 0.5,
      slide: 0.05,
    });
  }
}

/** Things every teaching room has at its back wall and ceiling. */
function backWall(ctx: Ctx, fans: boolean) {
  const { depth, width } = roomAxes(ctx.room);
  const side = Math.min(width / 2 - 1, 2.7);
  put(ctx, 'notice_board', WALL_FACE, side, 'front');
  put(ctx, 'wall_clock', WALL_FACE, -side, 'front');
  put(ctx, 'bin_small', 0.35, -(width / 2 - 0.4), 'front', { turn: 3 });
  if (!fans) return;
  const nd = Math.max(1, Math.round((depth - 3) / 3.6)),
    nw = Math.max(1, Math.round(width / 4.2));
  for (const i of range(nd))
    for (const j of range(nw))
      put(
        ctx,
        'fan_ceiling',
        1.2 + ((depth - 4.2) * (i + 0.5)) / nd,
        ((j + 0.5) / nw - 0.5) * width,
        'front',
        {
          y: ctx.ceiling,
          turn: 1,
        },
      );
}

/**
 * A classroom like F-203 on the owner's photos: a middle block of six seats and two at
 * each side, closed desks before every row, and at the door's wall two boards over a
 * platform with blue carpet. Distances are judged by eye.
 */
function deskHall(room: Ctx) {
  const ctx: Ctx = { ...room, turned: true };
  const { depth, width } = roomAxes(ctx.room);
  const pitch = 0.6,
    side = 3 * pitch + 0.95,
    wall = depth - WALL_FACE;
  // Middle of each desk for two.
  const desks = [-side - pitch, -2 * pitch, 0, 2 * pitch, side + pitch];
  let n = 0;
  for (const d of seatRows(depth, 1, 0.65, 3.75, 7))
    for (const w of desks) {
      for (const s of [-pitch / 2, pitch / 2])
        place(ctx, 'seat', d, w + s, 'front', n++, [['seat_class']]);
      put(ctx, 'desk_closed', d + 0.5, w, 'front');
    }
  put(ctx, 'platform_class', depth - 1.15, -0.85, 'back');
  // The projector's screen hangs before the board beside the door; the games write on the other.
  put(ctx, 'whiteboard', wall, -2.25, 'back');
  put(ctx, 'whiteboard', wall, 0.82, 'back');
  put(ctx, 'screen_pull', wall, 0.82, 'back', { y: ctx.ceiling });
  put(ctx, 'projector', depth - 3.3, 0.82, 'front', { y: ctx.ceiling });
  place(ctx, 'lectern', depth - 1.6, -2.95, 'back', 0, [['rostrum']]);
  put(ctx, 'desk_teacher', depth - 1.55, -0.3, 'back');
  put(ctx, 'chair_tablet', depth - 0.95, -1.5, 'back', {
    turn: 0.3,
    tint: '#3b2f7d',
  });
  put(ctx, 'wall_clock', wall, -(width / 2 - 0.45), 'back');
  put(ctx, 'bin_small', 0.35, -(width / 2 - 0.4), 'front', { turn: 3 });
}

function classroom(ctx: Ctx) {
  if (ctx.room.seating === 'long_desks') return deskHall(ctx);
  const { depth, width } = roomAxes(ctx.room);
  const tablet = STYLES[ctx.layout.buildingId]?.class === 'tablet';
  const chair: FurnitureKind = tablet ? 'chair_tablet' : 'chair_shell';
  // A room was furnished in one go: one colour throughout.
  const tint = pickTint(chair, rng(hash(`chairs:${ctx.room.spaceId}`)));
  let n = 0;
  if (tablet) {
    const narrow = width < 7.6;
    const cols = narrow
      ? centreBlock(width, 0.78, 1.05)
      : seatColumns(width, 0.78, 5);
    for (const d of seatRows(depth, 1.05, narrow ? 2.5 : 1.7, 3.1, 11))
      for (const w of cols)
        place(
          ctx,
          'seat',
          d,
          w,
          'front',
          n++,
          [[chair, 0, 0, 0.09, 0.035]],
          {},
          tint,
        );
  } else {
    const desks = seatColumns(width, 1.32, 2, {
      side: 0.4,
      between: 0.9,
      max: 6,
    });
    for (const d of seatRows(depth, 1.34, 1.75, 3.35, 8))
      for (const w of desks) {
        for (const s of [-0.3, 0.3])
          place(
            ctx,
            'seat',
            d,
            w + s,
            'front',
            n++,
            [[chair, -0.04, 0, 0.1, 0.035]],
            {},
            tint,
          );
        put(ctx, 'desk_two', d + 0.53, w, 'front', {
          turn: 0.012,
          slide: 0.012,
        });
      }
  }
  teachingWall(ctx, { d: depth - 1.45, w: Math.min(2.75, width / 2 - 1) });
  backWall(ctx, true);
}

/** Width of one place, from row to row, and half of the walkway in a full lab (m). */
const PLACE = 0.78,
  LAB_ROW = 1.4,
  HALF_WALK = 0.6;

/**
 * A lab with its whole number of places: half of them left and half right of a
 * walkway that leads from the door to the board. Full rows in front, the rest at the door.
 */
function fullLab(ctx: Ctx, places: number) {
  const { depth, width } = roomAxes(ctx.room);
  const half = Math.ceil(places / 2),
    fit = Math.floor((width / 2 - WALL_FACE - HALF_WALK) / PLACE),
    rows = Math.ceil(half / fit),
    // Chairs of the last row just clear the open door.
    first = 1.2;
  let n = 0;
  for (const row of range(rows)) {
    const inRow = row ? fit : half - (rows - 1) * fit;
    for (const i of range(inRow * 2)) {
      const side = i < inRow ? -1 : 1,
        w = side * (HALF_WALK + ((i % inRow) + 0.5) * PLACE);
      place(
        ctx,
        'pc',
        first + row * LAB_ROW,
        w,
        'front',
        n++,
        [['lab_desk'], ['chair_swivel', -0.06, 0, 0.25, 0.02]],
        {},
        // Dark red, as on the owner's photos of lab 13.
        '#7a1426',
      );
    }
    // The cupboard stands beside a short row.
    if (!row && inRow < fit)
      put(ctx, 'cabinet_file', 0.42, width / 2 - 0.45, 'front');
  }
  teachingWall(ctx, { d: depth - 0.85, w: width / 2 - 0.65 }, false);
  backWall(ctx, false);
}

/** Civil engineering lab: tables with stools in the middle, machines on both sides, benches along the wall. */
function machineLab(ctx: Ctx) {
  const { depth, width } = roomAxes(ctx.room);
  const wall = depth - WALL_FACE,
    side = width / 4 + 2;
  let n = 0;
  for (const w of [-3.35, -1.65, 1.65, 3.35]) n = labTable(ctx, 3.6, w, n);
  put(ctx, 'whiteboard', wall, 0, 'back');
  place(ctx, 'lectern', depth - 1.5, 2.4, 'back', 0, [['rostrum']]);
  for (const s of [-1, 1])
    for (const w of [side - 1.5, side + 1.5])
      if (w + 1.5 < width / 2) put(ctx, 'bench_lab', wall, s * w, 'front');
  put(ctx, 'press_lab', depth / 2 - 0.4, side, 'front');
  put(ctx, 'shaker_lab', depth / 2 + 0.6, -side + 0.6, 'front');
  put(ctx, 'bench_lab', depth / 2 - 1, -width / 2 + WALL_FACE, 'left');
  backWall(ctx, false);
}

/** A lab table with two stools before it; returns the number of the next seat. */
function labTable(ctx: Ctx, d: number, w: number, n: number): number {
  for (const s of [-0.37, 0.37])
    place(ctx, 'seat', d, w + s, 'front', n++, [
      ['stool_lab', 0, 0, 0.5, 0.03],
    ]);
  put(ctx, 'table_lab', d + 0.62, w, 'front');
  return n;
}

/** Fluid mechanics lab: the water bench and a work bench along the far wall, the desks of the staff near the door. */
function waterLab(ctx: Ctx) {
  const { depth, width } = roomAxes(ctx.room);
  const wall = depth - WALL_FACE,
    edge = width / 2;
  put(ctx, 'flume_lab', wall, -edge + 1.9, 'front');
  put(ctx, 'bench_lab', wall, edge - 1.75, 'front');
  let n = labTable(ctx, depth - 4.2, -edge + 1.5, 0);
  n = labTable(ctx, depth - 3.3, edge - 1.5, n);
  for (const [i, d] of [1.5, 3].entries()) {
    put(ctx, 'desk_office', d, edge - 1.3, 'back');
    place(ctx, 'seat', d + 0.75, edge - 1.3, 'back', n + i, [['chair_office']]);
  }
  put(ctx, 'whiteboard', depth / 2, -edge + WALL_FACE, 'right');
  place(ctx, 'lectern', 1.9, -edge + 0.9, 'right', 0, [['rostrum']]);
  backWall(ctx, false);
}

/** Lab with three long tables in a row, stools before them and a red cupboard behind. */
function longTableLab(ctx: Ctx) {
  const { depth, width } = roomAxes(ctx.room);
  const edge = width / 2;
  let n = 0;
  for (const w of [-1.53, 0, 1.53]) n = labTable(ctx, depth - 3, w, n);
  put(ctx, 'table_lab', depth - 0.9, -edge + 1, 'front');
  put(ctx, 'cupboard_red', depth - WALL_FACE, -0.6, 'front');
  put(ctx, 'whiteboard', depth / 2, -edge + WALL_FACE, 'right');
  put(ctx, 'cabinet_file', depth / 2 - 0.6, edge - 0.45, 'right');
  put(ctx, 'cabinet_file', depth / 2 - 0.1, edge - 0.45, 'right');
  place(ctx, 'lectern', 2.2, -edge + 0.9, 'right', 0, [['rostrum']]);
  backWall(ctx, false);
}

/** Computers along two walls and round tables in the middle. */
function roundTableLab(ctx: Ctx) {
  const { depth, width } = roomAxes(ctx.room);
  const at = { d: depth - WALL_FACE - 0.98, w: width / 2 - WALL_FACE - 0.98 };
  const pc = (d: number, w: number, face: Face) =>
    place(ctx, 'pc', d, w, face, n++, [
      ['lab_bench'],
      ['chair_swivel', -0.08, 0, 0.45, 0.05],
    ]);
  let n = 0,
    seats = 0;
  for (const i of range(Math.floor((width - 2.6) / 1.2)))
    pc(at.d, -width / 2 + 0.75 + i * 1.2, 'front');
  for (const i of range(Math.floor((depth - 4.2) / 1.2)))
    pc(2 + i * 1.2, at.w, 'right');
  for (const d of [Math.min(3.1, depth - 6), Math.min(6.2, depth - 3.35)])
    for (const w of [-2.9, 1.3]) {
      put(ctx, 'table_round', d, w, 'front');
      for (const [dd, dw, face] of [
        [-0.85, 0, 'front'],
        [0.85, 0, 'back'],
        [0, -0.85, 'right'],
        [0, 0.85, 'left'],
      ] as const)
        place(ctx, 'seat', d + dd, w + dw, face, seats++, [
          ['chair_swivel', -0.05, 0, 0.3, 0.03],
        ]);
    }
  put(ctx, 'whiteboard', depth / 2, -width / 2 + WALL_FACE, 'right');
  place(ctx, 'lectern', depth / 2 + 2.1, -width / 2 + 0.9, 'right', 0, [
    ['rostrum'],
  ]);
  backWall(ctx, false);
}

function lab(ctx: Ctx) {
  if (ctx.room.seating === 'machines') return machineLab(ctx);
  if (ctx.room.seating === 'water_benches') return waterLab(ctx);
  if (ctx.room.seating === 'long_tables') return longTableLab(ctx);
  if (ctx.room.seating === 'round_tables') return roundTableLab(ctx);
  if (ctx.room.capacity) return fullLab(ctx, ctx.room.capacity);
  const { depth, width } = roomAxes(ctx.room);
  const shallow = depth < 6.5,
    narrow = width < 8.5;
  // A small lab has its first row right behind the door, so the middle stays free there too.
  // The smallest still gets two seats on each side: a slimmer aisle, rows closer together.
  const tiny = shallow && width < 7.2,
    aisle = shallow && (tiny || (!narrow && width < 9.2)) ? 1 : 1.4;
  const cols =
    narrow && !shallow
      ? centreBlock(width, 1.2, 1)
      : seatColumns(width, 1.2, 4, {
          aisle,
          side: tiny ? 0.35 : shallow && !narrow ? 1.3 : 0.5,
        });
  let n = 0;
  for (const d of seatRows(
    depth,
    tiny ? 1.5 : 1.55,
    shallow ? 1.45 : narrow ? 2.6 : 1.75,
    tiny ? 2.1 : shallow ? 1.95 : 3.35,
    9,
  ))
    for (const w of cols)
      place(ctx, 'pc', d, w, 'front', n++, [
        ['lab_bench'],
        ['chair_swivel', -0.08, 0, 0.45, 0.05],
      ]);
  teachingWall(
    ctx,
    shallow
      ? {
          d: depth - (tiny ? 0.92 : 1),
          w: width / 2 - (narrow ? 0.5 : 0.75),
        }
      : { d: depth - 1.45, w: Math.min(2.75, width / 2 - 1) },
    !shallow,
  );
  backWall(ctx, false);
  if (!shallow) put(ctx, 'cabinet_file', 0.42, width / 2 - 0.45, 'front');
}

/** Rows of padded folding seats behind long closed desks, with a middle aisle; two people to a desk. */
function deskRows(ctx: Ctx) {
  const { depth, width } = roomAxes(ctx.room);
  const desks = seatColumns(width, 1.2, 99, { aisle: 1.3, side: 0.3 });
  let left = ctx.room.capacity ?? Infinity,
    n = 0;
  // Filled from the front, but counted from the back row on like the theatre seats.
  const rows: { d: number; seats: number[] }[] = [];
  for (const d of seatRows(depth, 1.04, 0.75, 2.85, 14).reverse()) {
    if (left <= 0) break;
    // The last row fills up from the aisle.
    const seats = [...desks]
      .sort((a, b) => Math.abs(a) - Math.abs(b) || a - b)
      .flatMap((w) => [w - 0.3, w + 0.3])
      .slice(0, left);
    left -= seats.length;
    rows.unshift({ d, seats: seats.sort((a, b) => a - b) });
  }
  for (const { d, seats } of rows) {
    for (const w of seats)
      place(ctx, 'seat', d, w, 'front', n++, [['aud_seat']], {}, '#27304a');
    for (const w of desks)
      if (seats.some((s) => Math.abs(s - w) < 0.4))
        put(ctx, 'desk_closed', d + 0.55, w, 'front');
  }
}

/** A few rows of old wooden chairs, a little out of line. */
function chairRows(ctx: Ctx) {
  const { depth, width } = roomAxes(ctx.room);
  const cols = seatColumns(width, 0.62, 99, { aisle: 1.2, side: 0.5 });
  let n = 0;
  // A hall that is wider than deep keeps less free floor before the table.
  for (const d of seatRows(depth, 1.05, 1.75, depth < 8 ? 2.6 : 3.3, 9))
    for (const w of cols)
      place(
        ctx,
        'seat',
        d,
        w,
        'front',
        n++,
        [['chair_bent', 0, 0, 0.07, 0.03]],
        {},
        '#6b4426',
      );
}

function theatreSeats(ctx: Ctx) {
  const { depth, width } = roomAxes(ctx.room);
  const [beige, blue] = TINTS.aud_seat!;
  const cols = seatColumns(width, 0.585, 99, {
    aisle: 1.3,
    side: 0.45,
    max: 14,
  });
  let n = 0;
  seatRows(depth, 0.96, 1.65, 3.7, 14).forEach((d, r, rows) => {
    for (const w of cols)
      place(
        ctx,
        'seat',
        d,
        w,
        'front',
        n++,
        [['aud_seat']],
        {},
        r < rows.length / 2 ? beige : blue,
      );
  });
}

function hallSeats(ctx: Ctx) {
  const { depth, width } = roomAxes(ctx.room);
  if (ctx.room.seating === 'seminar_desks') deskRows(ctx);
  else if (ctx.room.seating === 'wooden_chairs') chairRows(ctx);
  else theatreSeats(ctx);
  // The long desks leave less room: two tables, closer to the board.
  const close = ctx.room.seating === 'seminar_desks',
    at = close ? 1.58 : 1.75,
    tables = close ? 2 : Math.max(1, Math.floor((width - 3.6) / 2.1));
  for (const i of range(tables)) {
    const w = (i - (tables - 1) / 2) * 2.1 - 0.3;
    put(ctx, 'table_stage', depth - at, w, 'back');
    for (const s of [-0.46, 0.46])
      put(ctx, 'chair_swivel', depth - at + 0.91, w + s, 'back', {
        turn: 0.35,
        slide: 0.03,
      });
  }
  put(ctx, 'screen_pull', depth - WALL_FACE, 0, 'back', { y: ctx.ceiling });
  put(ctx, 'projector', depth - 3.6, 0, 'front', { y: ctx.ceiling });
  place(ctx, 'lectern', depth - 1.6, width / 2 - 0.95, 'back', 0, [
    ['rostrum'],
  ]);
  put(ctx, 'plant_palm_pot', depth - 0.65, -(width / 2 - 0.6), 'back', {
    turn: 3,
  });
  put(ctx, 'extinguisher', WALL_FACE, 1.4, 'front');
}

/** Which way (in depth) people queue at a counter in the room's middle: along the frame's +u. */
const queueSide = (room: RoomLayout) => (roomAxes(room).into.u >= 0 ? 1 : -1);

/** A reading table with chairs on both long sides; `along` = the table runs away from the door. */
function readingTable(
  ctx: Ctx,
  d: number,
  w: number,
  along: boolean,
  seat: () => number,
) {
  put(ctx, 'table_library', d, w, along ? 'left' : 'front', { slide: 0.01 });
  for (const s of [-1, 1])
    for (const k of [-0.58, 0, 0.58]) {
      const dd = along ? d + k : d + s * 0.8,
        ww = along ? w + s * 0.8 : w + k;
      const face: Face = along
        ? s < 0
          ? 'right'
          : 'left'
        : s < 0
          ? 'front'
          : 'back';
      place(
        ctx,
        'seat',
        dd,
        ww,
        face,
        seat(),
        [['chair_bent', 0, 0, 0.08, 0.02]],
        { label: 'Study desk' },
      );
    }
}

function library(ctx: Ctx) {
  const { depth, width } = roomAxes(ctx.room);
  const mid = depth / 2,
    q = queueSide(ctx.room);
  place(
    ctx,
    'counter',
    mid,
    0,
    q > 0 ? 'front' : 'back',
    0,
    [['counter_library'], ['chair_office', -0.95, -0.5, 0.4]],
    {
      label: 'Issue desk',
    },
  );
  // Six lettered rows, back to back in pairs, with a middle aisle.
  const gap = q > 0 ? 1.45 : 1;
  // Pairs move closer in a short room, so the last row can still be reached.
  const pitch = Math.min(2.6, (depth - WALL_FACE - 1.75 - (mid + 2.9)) / 2);
  range(SHELF_LETTERS.length).forEach((r) => {
    const pair = Math.floor(r / 2),
      odd = r % 2;
    range(6).forEach((c) => {
      const side = c < 3 ? -1 : 1,
        k = c < 3 ? 2 - c : c - 3;
      const code = `${SHELF_LETTERS[r]}${c + 1}`;
      place(
        ctx,
        'shelf',
        mid + 2.9 + pair * pitch + (odd ? 0.2 : -0.2),
        side * (gap + 1.1 + k * 2.21),
        odd ? 'front' : 'back',
        r * 6 + c,
        [['bookshelf']],
        { code, label: `Shelf ${code}` },
      );
    });
  });
  let n = 0;
  const seat = () => n++;
  const edge = width / 2 - WALL_FACE;
  // Reading hall: long table lines on both sides of the way in.
  for (const w of [-4.7, 3.9])
    // The last one ends well before the first shelves: people stand there.
    for (const i of range(4)) readingTable(ctx, 3.45 + i * 1.82, w, true, seat);
  // Carrels under the windows on the left; sofas on the right.
  for (const i of range(8)) {
    put(ctx, 'carrel', 3.6 + i * 1.03, -(edge - 0.86), 'left');
    put(ctx, 'chair_swivel', 3.6 + i * 1.03, -(edge - 1.0), 'left', {
      turn: 0.9,
      slide: 0.1,
    });
  }
  for (const [i, d] of [3.7, 5.5, 8.3, 10.1].entries()) {
    put(ctx, 'sofa_two', d, edge - 0.5, 'left');
    if (i % 2)
      put(ctx, 'plant_pothos_drum', d + 1.4, edge - 0.45, 'left', { turn: 3 });
    else put(ctx, 'table_coffee', d + 0.9, edge - 1.65, 'left', { turn: 0.05 });
  }
  // Quiet end behind the shelves.
  const end = depth - WALL_FACE - 0.86;
  if (end - mid > 12) {
    for (const w of [-5.6, -3.7, 3.7, 5.6])
      readingTable(ctx, end - 2.75, w, false, seat);
    for (const i of range(14)) {
      const w = (i - 6.5) * 1.03;
      put(ctx, 'carrel', end, w, 'front');
      put(ctx, 'chair_swivel', end - 0.12, w, 'front', {
        turn: 0.9,
        slide: 0.1,
      });
    }
  }
  for (const s of [-1, 1])
    put(ctx, 'plant_palm_drum', 0.75, s * 1.9, 'front', { turn: 3 });
  put(ctx, 'notice_board', WALL_FACE, 3.6, 'front');
  put(ctx, 'notice_board', WALL_FACE, -3.6, 'front');
  put(ctx, 'wall_clock', WALL_FACE, 5.4, 'front');
  put(ctx, 'water_cooler', 0.42, -5.6, 'front');
  put(ctx, 'bin_blue', 0.5, -6.4, 'front');
  put(ctx, 'extinguisher', WALL_FACE, 6.2, 'front');
}

function cafe(ctx: Ctx) {
  const { depth, width } = roomAxes(ctx.room);
  const shift = ROOM_STYLES.structures[ctx.layout.buildingId]?.shift ?? 0;
  // Along the way in, so against u where the door is at the high end.
  const mid = depth / 2 - shift * ctx.room.doorFacing.u,
    q = queueSide(ctx.room);
  const customers: Face = q > 0 ? 'front' : 'back',
    kitchen: Face = q > 0 ? 'back' : 'front';
  place(ctx, 'counter', mid, 0, customers, 0, [['counter_food']], {
    label: 'Cafe counter',
  });
  for (const s of [-1, 1]) put(ctx, 'counter_food', mid, s * 3.6, customers);
  // Drinks fridges behind the counter, and a second row for the other half.
  for (const i of range(8)) {
    put(ctx, 'fridge', mid - q * 2.0, (i - 3.5) * 0.7, customers);
    if (i !== 3 && i !== 4)
      put(ctx, 'fridge', mid - q * 2.68, (i - 3.5) * 0.7, kitchen);
  }
  for (const s of [-1, 1]) {
    put(ctx, 'cabinet_file', mid - q * 2.0, s * 3.2, customers);
    put(ctx, 'bin_blue', mid + q * 0.2, s * 6.2, customers);
    put(ctx, 'plant_palm_box', mid - q * 2.3, s * 4.8, customers, { turn: 3 });
  }
  // Four-seat tables on both sides, clear of the queue and the way in.
  const columns = Math.min(5, Math.floor((width / 2 - 3.4) / 2.5));
  let n = 0;
  const field = (from: number, to: number) => {
    const rows = Math.min(6, Math.floor(Math.abs(to - from) / 2.6) + 1);
    for (const r of range(rows))
      for (const c of range(columns * 2)) {
        if (ctx.random() < 0.08) continue;
        const side = c < columns ? -1 : 1;
        const d =
            from + Math.sign(to - from) * r * 2.6 + (ctx.random() - 0.5) * 0.25,
          w = side * (3.5 + (c % columns) * 2.5) + (ctx.random() - 0.5) * 0.25;
        put(ctx, 'table_cafe', d, w, 'front', { turn: 0.05 });
        const tint = pickTint('chair_cafe', ctx.random);
        const chairs: [number, number, Face][] = [
          [-0.72, 0, 'front'],
          [0.72, 0, 'back'],
          [0, -0.72, 'right'],
          [0, 0.72, 'left'],
        ];
        for (const [dd, dw, face] of chairs)
          place(
            ctx,
            'seat',
            d + dd,
            w + dw,
            face,
            n++,
            // Not further out of line, or people sit beside their chair.
            [['chair_cafe', 0, 0, 0.2, 0.04]],
            { label: 'Cafe table' },
            tint,
          );
      }
  };
  field(mid + 5.2, depth - 3);
  field(mid - 5.2, 3.5);
  const edge = width / 2 - WALL_FACE;
  // At the far wall beside the book shop: ice cream freezer, then the fast food desk.
  put(ctx, 'freezer_ice', depth - 0.5, 10.05 - width / 2, 'back');
  put(ctx, 'desk_fastfood', depth - 1.25, 12.4 - width / 2, 'back');
  for (const s of [-1, 1])
    for (const d of [4, depth * 0.33, depth * 0.66, depth - 4]) {
      put(
        ctx,
        'plant_pothos_pot',
        d,
        s * (edge - 0.5),
        s < 0 ? 'right' : 'left',
        { turn: 3 },
      );
      put(ctx, 'bin_blue', d + 1, s * (edge - 0.35), s < 0 ? 'right' : 'left');
      put(ctx, 'extinguisher', d + 2, s * edge, s < 0 ? 'right' : 'left');
    }
}

/** Waiting area along the door wall of an office or clinic. */
function waiting(ctx: Ctx, benches: number[], extras = true) {
  for (const w of benches) put(ctx, 'bench_steel', 0.55, w, 'front');
  if (!extras) return;
  put(ctx, 'notice_board', WALL_FACE, 1.95, 'front');
  put(ctx, 'plant_palm_drum', 0.65, -1.7, 'front', { turn: 3 });
}

/** One room for one or two people: desk facing the door, visitors' chairs, files, a sofa. */
function smallOffice(ctx: Ctx) {
  const { depth, width } = roomAxes(ctx.room);
  const edge = width / 2 - WALL_FACE,
    back = depth - WALL_FACE;
  if (ctx.room.spaceId.endsWith('MEETING')) {
    // One long table with chairs all round.
    for (const w of [-0.905, 0.905])
      put(ctx, 'table_library', depth / 2 + 0.4, w, 'front');
    for (const w of [-1.8, -0.6, 0.6, 1.8])
      for (const [s, face] of [
        [-1, 'front'],
        [1, 'back'],
      ] as const)
        put(ctx, 'chair_office', depth / 2 + 0.4 + s * 1.05, w, face, {
          turn: 0.2,
          slide: 0.05,
        });
    put(ctx, 'whiteboard', depth / 2, edge, 'left');
    put(ctx, 'plant_palm_pot', back - 0.6, -(edge - 0.65), 'back', { turn: 3 });
    put(ctx, 'water_cooler', 0.42, edge - 0.6, 'front');
    put(ctx, 'wall_clock', WALL_FACE, -2, 'front');
    return;
  }
  // In a narrow room the desk and the files leave the corner to the plant.
  const desks = width > 9 ? [-width / 4, width / 4] : [Math.min(0.6, edge - 2)];
  desks.forEach((w, i) => {
    const parts: Part[] = [
      ['desk_office'],
      ['chair_office', -0.72, 0, 0.25, 0.04],
    ];
    place(ctx, 'desk', back - 1.83, w, 'back', i, parts, {
      label: `${ctx.room.name} desk`,
    });
    for (const s of [-0.45, 0.45])
      put(ctx, 'chair_shell', back - 2.85, w + s, 'front', { turn: 0.12 });
    for (const k of [-1, 0, 1])
      put(ctx, 'cabinet_file', back - 0.31, w + k * 0.96, 'back');
  });
  // One sits on one of the two cushions, not on the gap between them.
  place(
    ctx,
    'bench',
    2.1 + CUSHION,
    -(edge - 0.5),
    'right',
    0,
    [['sofa_two', 0, CUSHION]],
    { label: `Sofa (${ctx.room.name})` },
  );
  put(ctx, 'plant_palm_pot', 0.7, -(edge - 0.65), 'front', { turn: 3 });
  put(ctx, 'plant_pothos_pot', back - 0.4, edge - 0.4, 'back', { turn: 3 });
  put(ctx, 'water_cooler', 0.42, edge - 0.6, 'front');
  if (edge > 2.6) put(ctx, 'notice_board', WALL_FACE, 1.9, 'front');
  put(ctx, 'wall_clock', back, -Math.min(1.8, edge - 0.4), 'back');
  put(ctx, 'bin_small', back - 1.4, edge - 0.3, 'back');
}

/** Long mats by the row; dark, because mats are lit like the ones outdoors. */
const PRAYER_MATS = {
  F: ['#6e4a3d', '#4a1019'],
  B: ['#23511c', '#8a7a22'],
} as Record<string, string[]>;

/** Room the last board of a row leaves for the wall (half its thickness) or for the other row. */
const BOARD_GAP = 0.1;

/** A corner of the hall behind plain boards: mats towards the qibla, shoes off just inside the way in. */
function boardedCorner(ctx: Ctx) {
  const { layout, room } = ctx,
    { depth, width } = roomAxes(room);
  // The boards of the layout, one model beside the next; they look the same from both sides.
  // They stand between the wall and the next row, so they lap over each other by a finger.
  for (const { a, b, floorId } of layout.boards) {
    if (floorId !== room.floorId) continue;
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]),
      n = Math.round(long / BOARD[0]),
      yaw = worldYaw(layout, a[1] - b[1], b[0] - a[0]);
    const end = BOARD[0] / 2 + BOARD_GAP;
    for (const i of range(n)) {
      const t = (end + (i * (long - 2 * end)) / (n - 1)) / long;
      const [x, z] = toWorld(
        layout.frame,
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
      );
      draw(ctx, ['screen_wood'], { x, z, yaw });
    }
  }
  const across = Math.floor((width - 0.9) / 0.76),
    tints = PRAYER_MATS[layout.buildingId] ?? PRAYER_MATS.F!;
  for (const r of range(3))
    for (const i of range(across))
      place(
        ctx,
        'prayer',
        depth - 1.22 - r * 1.34,
        (i - (across - 1) / 2) * 0.76,
        'front',
        r * across + i,
        [['mat_prayer', 0, 0, 0.012]],
        { label: 'Prayer space' },
        tints[r % tints.length]!,
      );
  for (const w of [-0.3, -0.1, 0.14])
    put(ctx, 'shoes', 0.75, w * width, 'front', { turn: 0.25, slide: 0.05 });
}

/** Rows of mats towards the qibla, with a strip to take shoes off and the way in left free. */
function prayerRoom(ctx: Ctx) {
  const { depth, width } = roomAxes(ctx.room);
  const edge = width / 2 - WALL_FACE,
    tints = PRAYER_MATS[ctx.layout.buildingId] ?? PRAYER_MATS.F!;
  // Qibla from Lahore is roughly west; west is -x (map geo.rotationDeg 0).
  const west = (face: Face) => Math.sin(spot(ctx, 1, 0, face)?.yaw ?? 0);
  const [qibla] = (['front', 'back', 'left', 'right'] as Face[]).sort(
    (a, b) => west(b) - west(a),
  );
  const first = 2.6;
  let n = 0;
  const mat = (d: number, w: number, row: number) =>
    place(
      ctx,
      'prayer',
      d,
      w,
      qibla!,
      n++,
      [['mat_prayer', 0, 0, 0.012]],
      { label: 'Prayer space' },
      tints[row % tints.length]!,
    );
  if (qibla === 'front' || qibla === 'back') {
    const across = Math.min(18, Math.floor((width - 1.6) / 0.76)),
      rows = Math.min(4, Math.floor((depth - first - 0.9) / 1.34));
    for (const r of range(rows))
      for (const i of range(across))
        mat(
          qibla === 'front'
            ? depth - 1.22 - r * 1.34
            : first + 0.7 + (rows - 1 - r) * 1.34,
          (i - (across - 1) / 2) * 0.76,
          r,
        );
    const behind = qibla === 'front' ? depth - 0.75 - rows * 1.34 : first;
    for (const w of [-across * 0.3, -across * 0.2, across * 0.24])
      put(ctx, 'shoes', behind, w, 'front', { turn: 0.25, slide: 0.05 });
  } else {
    const ahead = qibla === 'right' ? 1 : -1,
      across = Math.floor((depth - first) / 0.76),
      rows = Math.min(8, Math.floor((width - 3.4) / 1.34));
    for (const r of range(rows))
      for (const i of range(across))
        mat(depth - 0.52 - i * 0.76, ahead * (edge - 1.3 - r * 1.34), r);
  }
  put(ctx, 'bench_wood', 0.42, -2.6, 'front');
  put(ctx, 'notice_board', WALL_FACE, 2.6, 'front');
  put(ctx, 'wall_clock', WALL_FACE, 4.2, 'front');
  put(ctx, 'water_cooler', 0.42, -(edge - 0.6), 'front');
}

/** Mats in a hall upstairs, on the side away from the stairs: `row` of them towards the qibla. */
const LANDING_PRAYER = {
  B: { floorId: '1', name: 'Boys Prayer Area 1', row: 12, rows: 2 },
} as Record<
  string,
  { floorId: string; name: string; row: number; rows: number } | undefined
>;

/** The part of a hall that mats take up, clear of the corridor. */
function landingMats(layout: InteriorLayout, floor: FloorLayout) {
  const plan = LANDING_PRAYER[layout.buildingId];
  if (!plan || plan.floorId !== floor.floorId) return undefined;
  const { hall, shaft } = layout,
    // Mats lie along the hall's outside wall, the one opposite the stairs.
    low = shaft.v0 > (hall.v0 + hall.v1) / 2,
    deep = 0.6 + plan.rows * 1.34;
  const middle = (hall.u0 + hall.u1) / 2,
    half = (plan.row * 0.76) / 2;
  const rect: Rect = {
    u0: middle - half,
    u1: middle + half,
    v0: low ? hall.v0 : hall.v1 - deep,
    v1: low ? hall.v0 + deep : hall.v1,
  };
  return { plan, rect, low };
}

function landingPrayer(
  layout: InteriorLayout,
  floor: FloorLayout,
  out: Fixture[],
  items: FurnitureItem[],
) {
  const at = landingMats(layout, floor);
  if (!at) return;
  const { plan, rect, low } = at,
    tints = PRAYER_MATS[layout.buildingId]!,
    yaw = worldYaw(layout, 0, low ? -1 : 1);
  const where = { buildingId: layout.buildingId, floorId: floor.floorId };
  const add = (u: number, v: number): Vec3 => {
    const [x, z] = toWorld(layout.frame, u, v);
    return [x, floor.base, z];
  };
  for (const r of range(plan.rows))
    for (const i of range(plan.row)) {
      const position = add(
        rect.u0 + (i + 0.5) * 0.76,
        low ? rect.v0 + 1.25 + r * 1.34 : rect.v1 - 1.25 - r * 1.34,
      );
      out.push({
        id: `prayer:${layout.buildingId}:${floor.floorId}:${r * plan.row + i}`,
        kind: 'prayer',
        position,
        yaw,
        label: plan.name,
        ...where,
      });
      items.push({
        model: 'mat_prayer',
        position,
        yaw,
        tint: tints[r % tints.length]!,
        ...where,
      });
    }
  for (const u of [rect.u0 + 0.9, rect.u0 + 2.2, rect.u1 - 1.4])
    items.push({
      model: 'shoes',
      position: add(u, low ? rect.v1 + 0.35 : rect.v0 - 0.35),
      yaw,
      ...where,
    });
}

function office(ctx: Ctx) {
  const { room } = ctx;
  const { depth, width } = roomAxes(room);
  const faculty = room.spaceId.startsWith('F-1-FACULTY');
  if (depth < 8 || (width < 8 && !faculty)) return smallOffice(ctx);
  const edge = width / 2 - WALL_FACE,
    narrow = width < 12;
  // Only the first of the faculty rooms has a counter; the others are desks from the door on.
  const front = !faculty || room.spaceId === 'F-1-FACULTYOFFICES';
  const staff: Part[] = [
    ['counter_office'],
    ['chair_office', -0.85, -0.4, 0.4],
  ];
  if (front) {
    place(ctx, 'counter', 3.6, 0, 'back', 0, staff, {
      label: `${room.name} counter`,
    });
    for (const s of [-1, 1]) put(ctx, 'counter_office', 3.6, s * 2.47, 'back');
    waiting(
      ctx,
      (narrow ? [2.9, -2.9] : [3.7, 5.6, -3.7, -5.6]).filter(
        (w) => Math.abs(w) + 0.85 < edge,
      ),
    );
  }
  put(ctx, 'water_cooler', 0.42, Math.min(7.2, edge - 0.4), 'front');
  // By the side wall next to the first desks: behind the glass front a bin is all one sees of the room.
  put(ctx, 'bin_small', front ? 7.1 : 3.1, -(edge - 0.2), 'front');
  put(ctx, 'extinguisher', WALL_FACE, -Math.min(7.9, edge - 1), 'front');
  // Rows of screened desks. The faculty desks nearest the door are the usable ones.
  const pitch = 2.92,
    each = Math.floor((width / 2 - 1.6) / pitch);
  const first = front ? 7.1 : 3.1,
    rows = Math.max(1, Math.floor((depth - first - 1.7) / 3.1) + 1);
  let n = 0;
  for (const r of range(rows)) {
    const d = first + r * 3.1;
    for (const k of range(each))
      for (const s of [-1, 1]) {
        const w = s * (1.1 + pitch * (k + 0.5));
        const parts: Part[] = [
          ['desk_office'],
          ['chair_office', -0.72, -0.2, 0.7, 0.05],
        ];
        if (faculty && r === 0 && k < 2)
          place(ctx, 'desk', d, w, 'back', n++, parts, {
            label: 'Faculty desk',
          });
        else
          for (const [
            model,
            ahead = 0,
            right = 0,
            turn = 0,
            slide = 0,
          ] of parts)
            put(ctx, model, d - ahead, w - right, 'back', { turn, slide });
        // Screens behind and beside each place.
        for (const e of [-0.73, 0.73])
          put(ctx, 'panel_office', d + 1.55, w + e, 'back');
        // Open towards the door, where visitors and staff walk along the row.
        put(ctx, 'panel_office', d + 0.8, w + (s * pitch) / 2, 'left');
        if (ctx.random() < 0.3 && !narrow)
          put(ctx, 'cabinet_file', d + 1.2, w + s * 0.85, 'back');
        if (ctx.random() < 0.55)
          put(ctx, 'chair_shell', d - 1.05, w + 0.35, 'front', {
            turn: 0.4,
            slide: 0.08,
          });
      }
  }
  const back = depth - WALL_FACE - 0.31;
  // No room for cabinets behind the last row in the shallow offices.
  if (back - 0.33 < first + (rows - 1) * 3.1 + 1.55) return;
  for (const i of range(Math.min(22, Math.floor((width - 4) / 0.96)))) {
    const w = (i % 2 ? 1 : -1) * (0.6 + Math.floor(i / 2) * 0.96);
    put(ctx, i % 6 < 4 ? 'cabinet_file' : 'plant_pothos_pot', back, w, 'back');
  }
}

function medical(ctx: Ctx) {
  const { depth, width } = roomAxes(ctx.room);
  const edge = width / 2 - WALL_FACE;
  place(
    ctx,
    'counter',
    3,
    -(edge - 1.4),
    'back',
    0,
    [['counter_office'], ['chair_office', -0.85, -0.4, 0.4]],
    { label: 'Reception' },
  );
  put(ctx, 'bench_steel', 2.1, edge - 0.5, 'left');
  put(ctx, 'bench_steel', 0.55, -(edge - 1.3), 'front');
  put(ctx, 'plant_pothos_drum', 0.55, edge - 0.5, 'front', { turn: 3 });
  put(ctx, 'notice_board', WALL_FACE, 1.9, 'front');
  for (const [i, d] of [5.3, 6.9].entries())
    for (const s of [-1, 1]) {
      put(ctx, 'bed_medical', d, s * (edge - 1.05), s < 0 ? 'left' : 'right');
      if (!i)
        put(ctx, 'stool_low', d + 0.75, s * (edge - 1.7), 'front', {
          slide: 0.1,
        });
    }
  put(ctx, 'cabinet_medical', 3.75, edge - 0.24, 'left');
  const pitch = Math.min(1.8, (width - 0.8) / 4);
  for (const c of range(4)) {
    const w = (c - 1.5) * pitch;
    place(
      ctx,
      'desk',
      depth - 1.45,
      w,
      'back',
      c,
      [['desk_office'], ['chair_office', -0.72, -0.2, 0.5, 0.03]],
      { label: 'Doctor' },
    );
    put(ctx, 'chair_shell', depth - 2.35, w + 0.4, 'front', {
      turn: 0.3,
      slide: 0.05,
    });
  }
  put(ctx, 'bin_small', depth - 0.4, edge - 0.3, 'back');
  put(ctx, 'wall_clock', depth - WALL_FACE, 0, 'back');
}

/** Size of the `table_games` model (m), and how far its seats stand from the middle. */
const GAMES_TABLE = { top: 0.729, size: 0.78, seat: 0.68 };

/**
 * An empty table for board games with 2 or 4 stools. The chess and carrom
 * mini-games bring their own boards and pieces (see gamesTables).
 */
function gamesTable(ctx: Ctx, d: number, w: number, seats: 2 | 4) {
  const p = spot(ctx, d, w, 'front');
  if (!p) return;
  p.yaw += (ctx.random() - 0.5) * 0.12;
  draw(ctx, ['table_games'], p);
  const n = ctx.items.filter((i) => i.id && i.spaceId === ctx.room.spaceId);
  ctx.items.at(-1)!.id = `games_table:${ctx.room.spaceId}:${n.length}`;
  for (const k of range(seats)) {
    // Seats 0 and 1 face each other; 2 and 3 sit at the sides.
    const turned = p.yaw + [0, Math.PI, Math.PI / 2, -Math.PI / 2][k]!;
    const yaw = Math.atan2(Math.sin(turned), Math.cos(turned));
    draw(ctx, ['stool_low', -GAMES_TABLE.seat], { ...p, yaw });
  }
}

function lounge(ctx: Ctx) {
  const { depth, width } = roomAxes(ctx.room);
  const edge = width / 2 - WALL_FACE;
  const label = { label: `Bench (${ctx.room.name})` };
  if (depth < 6.5) {
    // Shallow room: sofas along the far wall, games by the door.
    const back = depth - WALL_FACE - 0.5;
    for (const c of range(4)) {
      const w = (c - 1.5) * Math.min(3, (width - 0.7) / 4);
      place(ctx, 'bench', back, w, 'back', c, [['sofa_cream']], label);
      put(ctx, 'table_coffee', back - 1.25, w, 'back', { turn: 0.05 });
    }
    gamesTable(ctx, 1.5, 3.4, 2);
    gamesTable(ctx, 1.5, -3.4, 4);
  } else {
    // Two facing pairs of sofas, game tables at the far end with room to stand behind a stool.
    // Girls' room: the boards of the prayer corner come right behind the far sofas.
    const girls = /girls/i.test(ctx.room.name);
    const near = depth >= 9 ? 3 : girls ? 2.1 : 2.6;
    const games = Math.max(depth - 2.2, Math.min(7.15, depth - 1.3));
    range(4).forEach((c) => {
      const w = (c < 2 ? -1 : 1) * Math.min(3.9, width / 4 + 0.5),
        far = c % 2 === 1;
      place(
        ctx,
        'bench',
        far ? near + 2.6 : near,
        w,
        far ? 'back' : 'front',
        c,
        [['sofa_cream']],
        label,
      );
      if (!far)
        put(ctx, 'table_coffee', near + 1.3, w, 'front', { turn: 0.05 });
    });
    gamesTable(ctx, games, -(edge - 2), 4);
    gamesTable(ctx, games, 0, 2);
    if (girls) prayerCorner(ctx, depth, edge);
    else gamesTable(ctx, games, edge - 2, 2);
    put(ctx, 'mirror', depth / 2, -edge, 'right');
    for (const d of [2.4, 4.3, 6.2])
      put(ctx, 'sofa_one', d, edge - 0.5, 'left', { turn: 0.06 });
  }
  put(ctx, 'notice_board', WALL_FACE, 2.1, 'front');
  put(ctx, 'plant_palm_pot', 0.7, -(edge - 0.7), 'front', { turn: 3 });
  put(ctx, 'plant_pothos_pot', 0.6, edge - 0.5, 'front', { turn: 3 });
  put(ctx, 'water_cooler', 0.42, -1.9, 'front');
  put(ctx, 'bin_blue', 0.5, -2.7, 'front');
  // The carrom table (data/minigames.json). It comes last, so that everything
  // else in the room stands where it stood before.
  if (depth < 6.5 && width > 14) gamesTable(ctx, 1.5, 6.1, 2);
}

/** Girls prayer area 1: two short rows of mats behind boards in a corner of their common room. */
function prayerCorner(ctx: Ctx, depth: number, edge: number) {
  const west = (face: Face) => Math.sin(spot(ctx, 1, 0, face)?.yaw ?? 0);
  const qibla: Face = west('back') > west('front') ? 'back' : 'front';
  for (const r of range(2))
    for (const i of range(4))
      place(
        ctx,
        'prayer',
        depth - 0.62 - r * 1.34,
        edge - 0.45 - i * 0.76,
        qibla,
        r * 4 + i,
        [['mat_prayer', 0, 0, 0.012]],
        { label: 'Prayer space' },
        PRAYER_MATS.B![r]!,
      );
  for (const i of range(2))
    put(ctx, 'screen_wood', depth - 3.25, edge - 0.72 - i * 1.4, 'front');
  put(ctx, 'shoes', depth - 1.6, edge - 3.6, 'left', { turn: 0.2 });
}

function openSeating(ctx: Ctx) {
  const { depth, width } = roomAxes(ctx.room);
  // A small lobby is only walked through.
  if (width < 7) return;
  const label = { label: `Bench (${ctx.room.name})` };
  let n = 0;
  // Facing pairs of benches with a planter at each end, both sides of the way through.
  const across = Math.max(1, Math.floor((width / 2 - 3) / 4.2)),
    deep = Math.max(1, Math.floor((depth - 6) / 6));
  const groups = range(deep).flatMap((i) =>
    range(across).flatMap((k) => [-1, 1].map((s) => [i, k, s] as const)),
  );
  // Nearest the middle first, so bench 0 stays where people look for it.
  const at = ([i, k, s]: readonly [number, number, number]) =>
    [4 + i * 6 + 1, s * (4 + k * 4.2)] as const;
  groups.sort(
    (a, b) =>
      Math.hypot(at(a)[0] - depth / 2, at(a)[1]) -
      Math.hypot(at(b)[0] - depth / 2, at(b)[1]),
  );
  for (const g of groups) {
    const [d, w] = at(g);
    const model: FurnitureKind =
      (g[0] + g[1]) % 2 ? 'bench_wood' : 'bench_steel';
    place(
      ctx,
      'bench',
      d - 0.95,
      w,
      'front',
      n++,
      [[model, 0, 0, 0.03]],
      label,
    );
    place(ctx, 'bench', d + 0.95, w, 'back', n++, [[model, 0, 0, 0.03]], label);
    put(
      ctx,
      g[1] % 2 ? 'plant_pothos_drum' : 'plant_palm_box',
      d,
      w + g[2] * 1.45,
      'front',
      { turn: 3 },
    );
  }
  const edge = width / 2 - WALL_FACE;
  for (const s of [-1, 1])
    for (const [i, d] of [3, 13, 23, 33]
      .filter((x) => x < depth - 2)
      .entries()) {
      const face: Face = s < 0 ? 'right' : 'left';
      put(ctx, 'notice_board', d, s * edge, face);
      put(
        ctx,
        i % 2 ? 'bin_blue' : 'plant_palm_pot',
        d + 1.8,
        s * (edge - 0.6),
        face,
      );
      if (i === 1) put(ctx, 'water_cooler', d + 3, s * (edge - 0.35), face);
      if (i === 2) put(ctx, 'extinguisher', d + 3, s * edge, face);
    }
}

function recreation(ctx: Ctx) {
  const { depth, width } = roomAxes(ctx.room);
  const edge = width / 2 - WALL_FACE;
  // The mini-game plays on the room's centre line, along the longer side.
  const along = depth >= width;
  put(ctx, 'table_tennis', depth / 2, 0, along ? 'front' : 'right');
  for (const s of [-1, 1])
    for (const d of [depth / 2 - 1.1, depth / 2 + 1.1])
      put(ctx, 'bench_wood', d, s * (edge - 0.5), s < 0 ? 'right' : 'left');
  if (depth > 9) {
    gamesTable(ctx, depth - 1.4, -(edge - 1.3), 2);
    gamesTable(ctx, depth - 1.4, edge - 1.3, 4);
  }
  if (ctx.room.open) {
    // No front wall in an open bay: these stand at the side wall.
    put(ctx, 'water_cooler', 1.6, edge - 0.32, 'left');
    put(ctx, 'bin_blue', 1.2, -(edge - 0.35), 'right');
  } else {
    put(ctx, 'notice_board', WALL_FACE, 2.1, 'front');
    put(ctx, 'water_cooler', 0.42, -1.9, 'front');
    put(ctx, 'bin_blue', 0.5, -2.7, 'front');
  }
  put(ctx, 'wall_clock', depth - WALL_FACE, 0, 'back');
}

/** Blocks whose toilets have tiled fronts and wooden doors, as in the owner's photo of F. */
const WOODEN_STALLS: readonly string[] = ['F'];

function washroom(ctx: Ctx) {
  const stall = WOODEN_STALLS.includes(ctx.layout.buildingId)
    ? 'stall_wood'
    : 'cubicle';
  const { depth, width } = roomAxes(ctx.room);
  const edge = width / 2 - WALL_FACE,
    back = depth - WALL_FACE;
  const shallow = depth < 6.5,
    first = shallow ? 0.95 : 2;
  if (stall === 'stall_wood') {
    // One long counter with mirrors that face the wooden doors (owner's photo).
    const row = Math.min(5, Math.floor((edge - 1.5) / 0.9));
    for (const i of range(row))
      for (const model of ['basin', 'mirror'] as const)
        put(ctx, model, WALL_FACE, -(1.75 + 0.45 + i * 0.9), 'front');
  } else {
    const basins = shallow ? 3 : Math.min(8, Math.floor((depth - 4.2) / 0.9));
    for (const i of range(basins)) {
      put(ctx, 'basin', first + i * 0.9, -edge, 'right');
      put(ctx, 'mirror', first + i * 0.9, -edge, 'right');
    }
  }
  const stalls = Math.min(14, Math.floor((width - 1) / 1));
  for (const i of range(stalls))
    put(ctx, stall, back, (i - (stalls - 1) / 2) * 1, 'back');
  if (width > 14)
    for (const i of range(Math.min(5, Math.floor((depth - 5) / 1))))
      put(ctx, stall, 2.2 + i, edge, 'left');
  put(ctx, 'bin_small', shallow ? 0.35 : 1.2, -(edge - 0.3), 'front');
  put(ctx, 'bin_blue', 0.5, Math.min(2, edge - 0.35), 'front');
}

/** Cold store along the back, two work benches in the middle, dry goods beside them. */
function kitchen(ctx: Ctx) {
  const { depth, width } = roomAxes(ctx.room);
  const edge = width / 2 - WALL_FACE,
    back = depth - WALL_FACE;
  for (const i of range(6))
    put(ctx, 'fridge', back - 0.38, (i - 2.5) * 0.72, 'back');
  for (const s of [-1, 1]) {
    put(
      ctx,
      'counter_cafe',
      depth / 2 + 0.2,
      s * Math.min(3.6, edge - 2.46),
      'back',
    );
    for (const i of range(3))
      put(ctx, 'cabinet_file', back - 0.31, s * (3 + i * 0.5), 'back');
    put(ctx, 'bin_blue', 0.5, s * 2.4, 'front');
  }
  put(ctx, 'basin', 2.2, edge, 'left');
  put(ctx, 'basin', 3.1, edge, 'left');
  put(ctx, 'extinguisher', WALL_FACE, 1.7, 'front');
}

/** Book and photocopy shop: glass counters behind the window, copier at their end, shelves round the walls. */
function bookshop(ctx: Ctx) {
  const { depth, width } = roomAxes(ctx.room);
  const edge = width / 2 - WALL_FACE,
    back = depth - WALL_FACE,
    // Counters from the copier to the way through at the door's end.
    middle = edge - 3.4;
  place(ctx, 'counter', 2.6, middle, 'back', 0, [['counter_books']], {
    label: `${ctx.room.name} counter`,
  });
  for (const s of [-1, 1])
    put(ctx, 'counter_books', 2.6, middle + s * 1.7, 'back');
  put(ctx, 'copier', 1.35, edge - 0.34, 'left');
  put(ctx, 'bin_small', 0.6, edge - 0.3, 'left');
  for (const d of [back - 3.4, back - 1.15])
    put(ctx, 'bookshelf', d, -edge + 0.22, 'right');
  put(ctx, 'bookshelf', back - 1.15, edge - 0.22, 'left');
  // Printing: two computers and a second copier under the windows.
  for (const i of [0, 1]) {
    const w = edge - 1.6 - i * 1.5;
    put(ctx, 'desk_office', back - 1.1, w, 'front');
    put(ctx, 'chair_office', back - 1.75, w, 'front', { turn: 0.3 });
  }
  put(ctx, 'copier', back - 0.36, edge - 4.2, 'back');
  put(ctx, 'cabinet_file', back - 0.31, edge - 4.9, 'back');
  put(ctx, 'cabinet_file', back - 0.31, edge - 5.4, 'back');
}

const CARS: readonly FurnitureKind[] = [
  'car_hatch',
  'car_hatch',
  'car_sedan',
  'car_sedan',
  'car_suv',
  'car_van',
];

/** A parked car, or three motorbikes side by side, in one bay; some bays stay empty. */
function parkInBay(ctx: Ctx, d: number, w: number, face: Face) {
  const { random } = ctx;
  const use = details.parking as {
    cars: number;
    bikes: Record<string, number>;
  };
  const pick = random(),
    bikes = use.bikes[ctx.room.spaceId] ?? 0;
  // A few back in, nose to the driving lane.
  const p = spot(ctx, d, w, face);
  if (!p) return;
  if (pick < bikes) {
    for (const right of [-0.82, 0, 0.82])
      if (random() < 0.85) draw(ctx, ['bike', 0.9, right, 0.1, 0.08], p);
  } else if (pick < bikes + use.cars) {
    if (random() < 0.3) p.yaw += Math.PI;
    draw(ctx, [CARS[Math.floor(random() * CARS.length)]!, 0, 0, 0.035, 0.1], p);
  }
}

function parking(ctx: Ctx) {
  const { depth, width } = roomAxes(ctx.room);
  const each = Math.floor((width - 4) / 2.6);
  const row = (d: number, face: Face, usable: boolean) => {
    for (const i of range(each)) {
      const w = (i - (each - 1) / 2) * 2.6;
      const c = i - Math.floor(each / 2 - 2);
      if (usable && c >= 0 && c < 4)
        place(ctx, 'bay', d, w, face, c, [['bay_lines']], {
          label: `${ctx.room.name} bay ${c + 1}`,
        });
      else {
        put(ctx, 'bay_lines', d, w, face);
        parkInBay(ctx, d, w, face);
      }
    }
  };
  // Rows head to head, with 6 m driving lanes between the pairs.
  for (let d = depth / 2, k = 0; k < 3; k += 1)
    for (const s of k ? [-1, 1] : [1]) {
      const at = d + s * k * 16;
      if (at > 5 && at < depth - 8) {
        row(at, 'front', k === 0);
        row(at + 4.9, 'back', false);
        // Columns where four bays meet, after the owner's photos; how many there are is a guess.
        for (let i = 2; i < each; i += 3) {
          const w = (i - each / 2) * 2.6,
            line = at + 2.45;
          put(ctx, 'column_park', line, w, 'front');
          if (i + 3 < each) put(ctx, 'beam_park', line, w + 3.9, 'front');
          // On to the next pair of rows.
          if (at + 16 < depth - 8)
            for (const on of [4.1, 11.9])
              put(ctx, 'beam_park', line + on, w, 'left');
        }
      }
    }
  const edge = width / 2 - WALL_FACE;
  for (const s of [-1, 1])
    for (const d of [8, depth / 2, depth - 8])
      put(ctx, 'extinguisher', d, s * edge, s < 0 ? 'right' : 'left');
}

function roomFixtures(ctx: Ctx) {
  const { room } = ctx;
  switch (room.kind) {
    case 'classroom':
      classroom(ctx);
      break;
    case 'lab':
      lab(ctx);
      break;
    case 'auditorium':
    case 'seminar_hall':
      hallSeats(ctx);
      break;
    case 'library':
      library(ctx);
      break;
    case 'cafe':
      cafe(ctx);
      break;
    case 'office':
      office(ctx);
      break;
    case 'medical':
      medical(ctx);
      break;
    case 'common_room':
    case 'student_centre':
      lounge(ctx);
      break;
    case 'open_seating':
      openSeating(ctx);
      break;
    case 'recreation':
      recreation(ctx);
      break;
    case 'prayer_room':
      if (room.corner) boardedCorner(ctx);
      else prayerRoom(ctx);
      break;
    case 'washroom':
      washroom(ctx);
      break;
    case 'parking':
      parking(ctx);
      break;
    case 'shop':
      bookshop(ctx);
      break;
    default:
      if (room.spaceId.endsWith('KITCHEN')) kitchen(ctx);
      break;
  }
  // Every room with a doorway gets a door leaf (open by default).
  if (hasDoorLeaf(room)) {
    const [x, z] = toWorld(ctx.layout.frame, room.door.u, room.door.v);
    ctx.out.push({
      id: `door:${room.spaceId}`,
      kind: 'door',
      position: [x, room.anchor[1], z],
      yaw: worldYaw(ctx.layout, room.doorFacing.u, room.doorFacing.v),
      spaceId: room.spaceId,
      buildingId: ctx.layout.buildingId,
      floorId: room.floorId,
      label: `Door · ${room.code ?? room.name}`,
    });
  }
}

/** Along-wall half length and distance from the wall of things in halls and corridors. */
const WALL_THINGS: [model: FurnitureKind, half: number, off: number][] = [
  ['plant_palm_pot', 0.65, 0.6],
  ['bench_steel', 0.95, 0.52],
  ['notice_board', 0.85, 0],
  ['plant_pothos_drum', 0.35, 0.4],
  ['water_cooler', 0.45, 0.34],
  ['bin_blue', 0.35, 0.36],
  ['bench_steel', 0.95, 0.52],
  ['plant_palm_drum', 0.5, 0.6],
  ['extinguisher', 0.2, 0],
];

/** Hall A has steel planters and a small grey bin (owner's video of 23 December). */
const HALL_SWAPS: Record<
  string,
  Partial<Record<FurnitureKind, FurnitureKind>> | undefined
> = { A: { plant_palm_pot: 'plant_palm_drum', bin_blue: 'bin_small' } };

/** Whether a thing would stand in or right before a curved stair of this floor. */
function onCurveWay(
  { curve: c }: InteriorLayout,
  floor: FloorLayout,
  u: number,
  v: number,
  pad: number,
): boolean {
  if (!c) return false;
  if (floor.floorId === c.floorId) {
    const [fu, fv] = curveAt(c, 0, 0);
    return inRect(c.rect, u, v, pad) || Math.hypot(u - fu, v - fv) < pad + 1.8;
  }
  const [tu, tv] = curveAt(c, c.length, 0);
  return floor.floorId === c.toFloor && Math.hypot(u - tu, v - tv) < pad + 1.5;
}

/** Halls and corridors: benches, plants and boards flat against the walls. */
function passages(
  layout: InteriorLayout,
  floor: FloorLayout,
  items: FurnitureItem[],
) {
  // Beside the opening of a hall stair there is only the gallery: keep it clear.
  const overHall = Boolean(layout.grand) && floor !== layout.floors[0];
  const { hall, shaft, doors } = layout;
  const random = rng(hash(`passages:${layout.buildingId}:${floor.floorId}`));
  const add = (
    model: FurnitureKind,
    u: number,
    v: number,
    nu: number,
    nv: number,
    turn = 0,
  ) => {
    const [x, z] = toWorld(layout.frame, u, v);
    const tint = pickTint(model, random);
    items.push({
      model,
      position: [x, floor.base, z],
      yaw: worldYaw(layout, nu, nv) + turn,
      ...(tint ? { tint } : {}),
      buildingId: layout.buildingId,
      floorId: floor.floorId,
    });
  };
  for (const w of floor.wells ?? [])
    add('floor_well', (w.u0 + w.u1) / 2, (w.v0 + w.v1) / 2, 0, 1);
  const mats = landingMats(layout, floor)?.rect,
    corner = floor.rooms.find((r) => r.corner)?.rect;
  const blocked = (u: number, v: number, pad: number) =>
    inRect(shaft, u, v, pad + 0.6) ||
    (mats && inRect(mats, u, v, pad)) ||
    (corner && inRect(corner, u, v, pad + 1)) ||
    (floor.level === 0 &&
      doors.some((d) => inRect(d.vestibule, u, v, pad + 0.5))) ||
    onCurveWay(layout, floor, u, v, pad) ||
    layout.terraces.some(
      (t) => t.floorId === floor.floorId && inRect(t.passage, u, v, pad + 0.5),
    ) ||
    layout.voids.some(
      (o) => o.floorId === floor.floorId && inRect(o.rect, u, v, pad + 0.1),
    );
  const near = (a: number, b: number) => Math.abs(a - b) < 0.02;
  /** Things already standing here: u, v, half size. Keeps corners from filling twice. */
  const placed: [number, number, number][] = [];
  const crowded = (u: number, v: number, half: number) =>
    placed.some(([a, b, h]) => Math.hypot(a - u, b - v) < h + half);
  // A hall with a panelled reception front in its wall has no second desk.
  const front = ROOM_STYLES.receptions[layout.buildingId],
    panelled = front?.floor === floor.floorId;
  /** Corridors that have their one bin. */
  const binned = new Set<Rect>();
  let step = Math.floor(random() * WALL_THINGS.length),
    desk = floor.level !== 0;
  const walls = layout.walls
    .filter(
      (w) => near(w.y0, floor.base) && w.y1 - w.y0 > 2 && w.thickness > 0.15,
    )
    .sort(
      (p, q) =>
        Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]) -
        Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]),
    );
  for (const wall of walls) {
    const alongU = near(wall.a[1], wall.b[1]);
    const line = alongU ? wall.a[1] : wall.a[0];
    const lo = Math.min(
      alongU ? wall.a[0] : wall.a[1],
      alongU ? wall.b[0] : wall.b[1],
    );
    let hi = Math.max(
      alongU ? wall.a[0] : wall.a[1],
      alongU ? wall.b[0] : wall.b[1],
    );
    // Where the corridor ends in stairs its walls stay bare.
    if (alongU && layout.exit?.fromFloor === floor.floorId)
      hi = Math.min(hi, layout.exit.rect.u0);
    const point = (t: number, off: number, n: number): [number, number] =>
      alongU ? [t, line + n * off] : [line + n * off, t];
    // Hall walls: a loose sequence of things to sit on, read or drink from.
    const [h0, h1, a, b]: [number, number, number, number] = alongU
      ? [hall.v0, hall.v1, Math.max(lo, hall.u0), Math.min(hi, hall.u1)]
      : [hall.u0, hall.u1, Math.max(lo, hall.v0), Math.min(hi, hall.v1)];
    if (!overHall && (near(line, h0) || near(line, h1)) && b - a > 1.6) {
      const n = near(line, h0) ? 1 : -1;
      let t = a + 0.5;
      if (!desk && b - a > 5) {
        const c = a + Math.min(3, (b - a) / 2);
        const [u, v] = point(c, 1.35, n);
        if (!blocked(u, v, 1.2)) {
          desk = true;
          placed.push([u, v, 1.6]);
          t = c + 1.6;
          if (!panelled) {
            add('reception', u, v, alongU ? 0 : n, alongU ? n : 0);
            const [cu, cv] = point(c - 0.3, 0.55, n);
            add('chair_office', cu, cv, alongU ? 0 : n, alongU ? n : 0, 0.3);
          } else {
            // The place stays free, and everything after it stands where it did.
            pickTint('reception', random);
            pickTint('chair_office', random);
          }
        }
      }
      while (t < b - 0.4) {
        const [thing, half, off] = WALL_THINGS[step % WALL_THINGS.length]!;
        // Nothing stands before a service window.
        if (
          front &&
          panelled &&
          !front.boarded &&
          near(line, hall[front.side])
        ) {
          const from = (alongU ? hall.u0 : hall.v0) + front.panel[0] - 0.2,
            to = from + front.panel[1] + 0.4;
          if (t + half * 2 > from && t < to) {
            t = to;
            continue;
          }
        }
        const model = HALL_SWAPS[layout.buildingId]?.[thing] ?? thing;
        if (t + half * 2 > b - 0.3) break;
        const [u, v] = point(t + half, off + WALL_FACE, n);
        if (blocked(u, v, half) || crowded(u, v, half)) {
          t += 0.6;
          continue;
        }
        step += 1;
        if (model === 'water_cooler' && front && panelled) {
          // Beside the reception front, not before a window.
          const byU = front.side[0] === 'u',
            into = front.side[1] === '0' ? 1 : -1,
            gap = hall[front.side] + into * (off + WALL_FACE),
            along = hall[byU ? 'v0' : 'u0'] + WALL_FACE + front.cooler;
          const [cu, cv] = byU ? [gap, along] : [along, gap];
          placed.push([cu, cv, half]);
          add(model, cu, cv, byU ? into : 0, byU ? 0 : into);
          t += half * 2 + 0.35 + random() * 1.6;
          continue;
        }
        placed.push([u, v, half]);
        add(
          model,
          u,
          v,
          alongU ? 0 : n,
          alongU ? n : 0,
          model.startsWith('plant') ? random() * 6 : 0,
        );
        t += half * 2 + 0.35 + random() * 1.6;
      }
    }
    // Corridor walls: only flat things, so the way stays clear.
    const corridor =
      alongU &&
      floor.corridors?.find((r) => near(line, r.v0) || near(line, r.v1));
    const behind =
      corridor &&
      ROOM_STYLES.lockers[layout.buildingId]?.some(
        (row) =>
          row.floor === floor.floorId &&
          near(line, corridor[row.side]) &&
          row.at[0] < hi &&
          row.at[0] + row.at[1] > lo,
      );
    if (corridor && !behind && hi - lo > 2.6) {
      const n = near(line, corridor.v0) ? 1 : -1;
      const c = (lo + hi) / 2;
      if (c > hall.u0 && c < hall.u1) continue;
      const [u, v] = point(c, WALL_FACE, n);
      const kind = random();
      // The way in at an end of the block stays clear.
      if (
        floor.level === 0 &&
        doors.some((d) => inRect(d.vestibule, u, v, 0.3))
      )
        continue;
      if (kind < 0.55) add('notice_board', u, v, 0, n);
      else if (kind < 0.8) {
        if (crowded(u, v, 0.15)) continue;
        placed.push([u, v, 0.15]);
        add('extinguisher', u, v, 0, n);
      } else if (!binned.has(corridor)) {
        binned.add(corridor);
        const [bu, bv] = point(c, WALL_FACE + 0.3, n);
        add('bin_blue', bu, bv, 0, n);
      }
    }
  }
  // A cluster of slatted planters in the open middle of a big ground-floor hall;
  // under an atrium the floor stays clear for the star in it.
  const above = layout.floors[layout.floors.indexOf(floor) + 1];
  const atrium = layout.voids.some((o) => o.floorId === above?.floorId);
  // Halls with furniture of their own (halls.json) have people walking there instead.
  const furnished = HALLS.some(
    (h) => h.building === layout.buildingId && h.floor === floor.floorId,
  );
  if (floor.level === 0 && !atrium && !furnished) {
    const low = shaft.v0 > (hall.v0 + hall.v1) / 2;
    const band = floor.corridors?.[0] ?? {
      v0: (hall.v0 + hall.v1) / 2 - 1.2,
      v1: (hall.v0 + hall.v1) / 2 + 1.2,
    };
    const room: Rect = low
      ? { ...hall, v1: band.v0 }
      : { ...hall, v0: band.v1 };
    const u = (room.u0 + room.u1) / 2,
      v = (room.v0 + room.v1) / 2;
    if (room.v1 - room.v0 > 7 && !blocked(u, v, 1.6))
      for (const [du, dv, model] of [
        [-0.75, 0, 'plant_palm_box'],
        [0, 0.12, 'plant_pothos_pot'],
        [0.75, -0.05, 'plant_palm_box'],
      ] as [number, number, FurnitureKind][])
        add(
          model,
          u + du,
          v + dv,
          0,
          1,
          model === 'plant_palm_box' ? 0 : random() * 6,
        );
  }
}

/** What data/details/halls.json puts into the halls that are empty otherwise. */
function halls(
  layout: InteriorLayout,
  floor: FloorLayout,
  out: Fixture[],
  items: FurnitureItem[],
) {
  const { buildingId } = layout,
    { floorId, base } = floor;
  const random = rng(hash(`halls:${buildingId}:${floorId}`));
  const loose = (by: number) => (random() * 2 - 1) * by;
  hallPieces(buildingId, floorId, FURNITURE).forEach((p, i) => {
    const [x, z] = toWorld(layout.frame, p.u, p.v);
    const yaw = worldYaw(layout, p.du, p.dv),
      tint = p.tint ?? pickTint(p.model, random);
    const where = {
      buildingId,
      floorId,
      ...(p.room ? { spaceId: p.room } : {}),
    };
    if (p.sit) {
      const kind = p.loose ? 'seat' : 'bench';
      // On a cushion of a sofa, not on the gap between the two.
      const side = p.model === 'sofa_two' ? CUSHION : 0;
      const [sx, sz] = toWorld(
        layout.frame,
        p.u - p.dv * side,
        p.v + p.du * side,
      );
      out.push({
        id: `${kind}:hall-${buildingId}-${floorId}:${i}`,
        kind,
        position: [sx, base, sz],
        yaw,
        label: p.sit,
        ...where,
      });
    }
    items.push({
      model: p.model,
      position: [
        x + (p.loose ? loose(0.02) : 0),
        base,
        z + (p.loose ? loose(0.02) : 0),
      ],
      yaw:
        yaw +
        (p.loose
          ? loose(0.08)
          : p.model.startsWith('plant') && !p.model.endsWith('_box')
            ? random() * 6
            : 0),
      ...(tint ? { tint } : {}),
      ...where,
    });
  });
}

/** Room for a bench: away from walls, planters, lamps and trees of the outdoor models. */
const clearOutside = (x: number, z: number) =>
  outdoor.solids.every(([sx, sz, , w, d, , turn]) => {
    const dx = x - sx!,
      dz = z - sz!,
      c = Math.cos(turn!),
      s = Math.sin(turn!);
    return (
      Math.abs(dx * c - dz * s) > w! / 2 + 0.9 ||
      Math.abs(dx * s + dz * c) > d! / 2 + 0.9
    );
  }) &&
  outdoor.trunks.every(
    ([tx, tz, r]) => Math.hypot(x - tx!, z - tz!) > r! + 0.9,
  );

/** Points on a grid around an area's centroid that stay inside it (margin). */
function areaPoints(
  polygon: Vec2[],
  count: number,
  spacing: number,
  margin = 1.2,
) {
  const [cx, cz] = centroid(polygon);
  const inside = (x: number, z: number) =>
    clearOutside(x, z) &&
    [
      [0, 0],
      [margin, 0],
      [-margin, 0],
      [0, margin],
      [0, -margin],
    ].every(([dx, dz]) => pointInPolygon([x + dx!, z + dz!], polygon));
  const out: Vec2[] = [];
  for (let ring = 0; out.length < count && ring < 12; ring += 1)
    for (let i = -ring; i <= ring && out.length < count; i += 1)
      for (let j = -ring; j <= ring && out.length < count; j += 1) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
        const x = cx + i * spacing,
          z = cz + j * spacing;
        if (inside(x, z)) out.push([x, z]);
      }
  return out;
}

/** Height people stand at outdoors: lawns, terraces and steps lie above the paving. */
const groundAt = (p: Vec2) =>
  groundHeightAt(outdoor as unknown as OutdoorData, ...p);

/** Benches, chairs, prayer mats and counters the outdoor models already show (art/seats.py), nearest to the middle of their area first. */
interface DrawnSpot {
  kind: string;
  area: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
}
const DRAWN_NAMES: Partial<Record<FixtureKind, string>> = {
  bench: 'Bench',
  seat: 'Chair',
  prayer: 'Prayer space',
};

/** Fixtures exactly on those models; nothing extra is drawn. Returns how many were made. */
function drawnFixtures(area: Campus['areas'][number], out: Fixture[]) {
  const mine = (drawn.spots as DrawnSpot[]).filter((s) => s.area === area.id);
  const next = new Map<string, number>();
  for (const s of mine) {
    const i = next.get(s.kind) ?? 0,
      kind = s.kind as FixtureKind,
      name = DRAWN_NAMES[kind];
    next.set(s.kind, i + 1);
    out.push({
      id: `${kind}:${area.id}:${i}`,
      kind,
      position: [s.x, s.y, s.z],
      yaw: s.yaw,
      areaId: area.id,
      label: name ? `${name} (${area.label})` : `${area.label} counter`,
    });
  }
  return mine.length;
}

const OUTDOOR_MODELS: Partial<Record<FixtureKind, FurnitureKind>> = {
  bench: 'bench_park',
  counter: 'counter_cafe',
  bay: 'bay_lines',
  rack: 'rack_bike',
};

function areaFixtures(campus: Campus, out: Fixture[], items: FurnitureItem[]) {
  for (const area of campus.areas) {
    if (!area.polygon) continue;
    const real = drawnFixtures(area, out);
    const [cx, cz] = centroid(area.polygon);
    const add = (
      kind: FixtureKind,
      p: Vec2,
      i: number,
      label: string,
      face?: Vec2,
    ) => {
      const position: Vec3 = [p[0], groundAt(p), p[1]];
      const yaw = face ? yawOf(face[0] - p[0], face[1] - p[1]) : 0;
      out.push({
        id: `${kind}:${area.id}:${i}`,
        kind,
        position,
        yaw,
        areaId: area.id,
        label,
      });
      const model = OUTDOOR_MODELS[kind];
      const tint =
        model && pickTint(model, rng(hash(`${kind}:${area.id}:${i}`)));
      if (model)
        items.push({ model, position, yaw, ...(tint ? { tint } : {}) });
    };
    const centre: Vec2 = [cx, cz];
    switch (area.kind) {
      case 'lawn':
        if (real) break;
        areaPoints(area.polygon, 6, 4).forEach((p, i) =>
          add('bench', p, i, `Bench (${area.label})`, centre),
        );
        break;
      case 'cafe':
      case 'shop': {
        if (real) break;
        // Counter at the centre; seating around it.
        add('counter', centre, 0, `${area.label} counter`);
        areaPoints(area.polygon, 40, 1.8, 0.6)
          .filter(([x, z]) => Math.abs(x - cx) > 2.8 || Math.abs(z - cz) > 1.5)
          .slice(0, 4)
          .forEach((p, i) =>
            add('bench', p, i, `Bench (${area.label})`, centre),
          );
        break;
      }
      case 'masjid':
        areaPoints(area.polygon, 9, 1.4).forEach((p, i) =>
          // Qibla from Lahore is roughly west (bearing ~263°); placeholder.
          add('prayer', p, i, 'Prayer space', [cx - 50, cz]),
        );
        break;
      case 'parking':
        areaPoints(area.polygon, 4, 2.5, 0.8).forEach((p, i) =>
          add(
            area.id.includes('bike') ? 'rack' : 'bay',
            p,
            i,
            `${area.label} ${i + 1}`,
          ),
        );
        break;
      default:
        break;
    }
  }
}

/** Things that need free wall: half width, bottom and top above the floor (m). */
const HUNG: Partial<Record<FurnitureKind, [number, number, number]>> = {
  notice_board: [0.8, 1.04, 2.06],
  mirror: [0.44, 1.07, 1.97],
  wall_clock: [0.18, 2.35, 2.65],
  extinguisher: [0.16, 0.6, 1.55],
};
/** Wall beside a doorway that switches (in rooms) or plates and posters (outside) use (m). */
const SWITCHES = 0.55,
  SIGNS = 1.2;
/** Furthest a hung thing may slide to find free wall before it is left out (m). */
const SLIDE = 3.5;

/**
 * Slides hung things off windows, doors, door signs and each other, using the
 * walls exactly as they are drawn (rooms-plan.ts). What finds no place is left out.
 */
function clearWalls(
  layout: InteriorLayout,
  floor: FloorLayout,
  items: FurnitureItem[],
): FurnitureItem[] {
  const cells = planFloor(layout, floor);
  const taken = new Map<object, [number, number][]>();
  const coolers = items
    .filter((i) => i.model === 'water_cooler')
    .map((i) => toLocal(layout.frame, [i.position[0], i.position[2]]));
  return items.filter((item) => {
    const size = HUNG[item.model];
    if (!size) return true;
    const [half, low, high] = size;
    const { u: fu, v: fv } = layout.frame;
    const [u, v] = toLocal(layout.frame, [item.position[0], item.position[2]]);
    const fx = -Math.sin(item.yaw),
      fz = -Math.cos(item.yaw);
    const alongU = Math.abs(fx * fu[0] + fz * fu[1]) < 0.5;
    const into = alongU ? fx * fv[0] + fz * fv[1] : fx * fu[0] + fz * fu[1];
    const at = alongU ? v : u,
      t = alongU ? u : v;
    const name: SideName = `${alongU ? 'v' : 'u'}${into > 0 ? 0 : 1}`;
    const cell = cells.find(({ sides }) => {
      const s = sides[name];
      return !s.open && Math.abs(s.at - at) < 0.2 && t > s.from && t < s.to;
    });
    // Mirrors over washbasins belong where the basins are.
    if (!cell)
      // Nothing hangs in the air where a room is open to the hall.
      return !cells.some(({ sides }) => {
        const s = sides[name];
        return s.open && Math.abs(s.at - at) < 0.3 && t > s.from && t < s.to;
      });
    if (cell.kind === 'washroom') return true;
    const side = cell.sides[name];
    const beside = item.spaceId ? SWITCHES : SIGNS;
    const own = taken.get(side) ?? [];
    const blocked = side.openings
      .filter((o) => o.y0 < high && o.y1 > low)
      .map((o): [number, number] => {
        const pad = o.kind === 'window' ? 0.12 : beside;
        return [o.a - pad, o.b + pad];
      });
    // Nobody can stand below a board that hangs over an atrium or the stairs.
    const drops = cell.floorHoles
      .filter((h) =>
        alongU
          ? at > h.v0 - 0.3 && at < h.v1 + 0.3
          : at > h.u0 - 0.3 && at < h.u1 + 0.3,
      )
      .map((h): [number, number] => (alongU ? [h.u0, h.u1] : [h.v0, h.v1]));
    // Nor on the steps that rise at the end of a corridor.
    if (alongU && cell.kind === 'corridor')
      for (const h of cell.ceilingHoles) drops.push([h.u0 - 0.1, side.to]);
    const pictures = picturesOn(layout.buildingId, floor.floorId, cell, name)
      .filter((p) => p.y0 < high && p.y1 > low)
      .map((p): [number, number] => [p.a - 0.1, p.b + 0.1]);
    const places = freeSpans(side.from + 0.1, side.to - 0.1, [
      ...blocked,
      ...pictures,
      ...drops,
      ...own,
      // Not behind a water cooler.
      ...coolers
        .filter(([a, b]) => Math.abs((alongU ? b : a) - at) < 0.6)
        .map(([a, b]): [number, number] => {
          const c = alongU ? a : b;
          return [c - 0.35, c + 0.35];
        }),
    ])
      .filter(([a, b]) => b - a > half * 2)
      .map(([a, b]) => Math.min(b - half, Math.max(a + half, t)))
      .sort((a, b) => Math.abs(a - t) - Math.abs(b - t));
    const to = places[0];
    if (to === undefined || Math.abs(to - t) > SLIDE) return false;
    taken.set(side, [...own, [to - half - 0.1, to + half + 0.1]]);
    const [x, z] = toWorld(layout.frame, alongU ? to : u, alongU ? v : to);
    item.position = [x, item.position[1], z];
    return true;
  });
}

interface Furnishing {
  fixtures: Fixture[];
  items: FurnitureItem[];
}
const cache = new WeakMap<Campus, Furnishing>();

function furnish(campus: Campus, layouts: InteriorLayout[]): Furnishing {
  let all = cache.get(campus);
  if (all) return all;
  all = { fixtures: [], items: [] };
  for (const layout of layouts) {
    const footprint =
      campus.buildings.find((b) => b.id === layout.buildingId)?.footprint ??
      undefined;
    for (const floor of layout.floors) {
      const items: FurnitureItem[] = [];
      for (const room of floor.rooms) {
        const first = items.length;
        roomFixtures({
          layout,
          room,
          ...(footprint ? { footprint } : {}),
          out: all.fixtures,
          items,
          random: rng(hash(`room:${room.spaceId}`)),
          ceiling: Math.min(
            cellStyleOf(
              layout.buildingId,
              room.kind,
              room.floorId,
              room.spaceId,
            ).height,
            floor.top - floor.base - 0.2,
          ),
        });
        if (room.open || room.kind === 'shop')
          for (const item of items.slice(first)) item.open = true;
      }
      landingPrayer(layout, floor, all.fixtures, items);
      passages(layout, floor, items);
      halls(layout, floor, all.fixtures, items);
      all.items.push(...clearWalls(layout, floor, items));
    }
  }
  areaFixtures(campus, all.fixtures, all.items);
  cache.set(campus, all);
  return all;
}

/** Every fixture on campus (deterministic; cached per campus). */
export const campusFixtures = (
  campus: Campus,
  layouts: InteriorLayout[],
): Fixture[] => furnish(campus, layouts).fixtures;

/**
 * Everything to draw, usable or not (deterministic; cached per campus).
 * @example campusFurniture(campus, layouts).filter((i) => i.spaceId === 'C-1-CS1')
 */
export const campusFurniture = (
  campus: Campus,
  layouts: InteriorLayout[],
): FurnitureItem[] => furnish(campus, layouts).items;

export interface GamesTable {
  id: string;
  spaceId: string;
  /** Middle of the table on the floor. */
  position: Vec3;
  yaw: number;
  /** Table top above the floor, and its side length (m). */
  top: number;
  size: number;
  /** Where people sit, looking at the table. Seats 0 and 1 are opposite. */
  seats: { position: Vec3; yaw: number }[];
}

/** The empty tables that board games are played on. */
export function gamesTables(
  campus: Campus,
  layouts: InteriorLayout[],
): GamesTable[] {
  const items = campusFurniture(campus, layouts);
  return items.flatMap((table, i) => {
    if (table.model !== 'table_games') return [];
    const seats: GamesTable['seats'] = [];
    // Stools are generated right after their table.
    for (let k = i + 1; items[k]?.model === 'stool_low'; k += 1)
      seats.push({ position: items[k]!.position, yaw: items[k]!.yaw });
    const { id, spaceId, position, yaw } = table;
    const { top, size } = GAMES_TABLE;
    return [{ id: id!, spaceId: spaceId!, position, yaw, top, size, seats }];
  });
}
