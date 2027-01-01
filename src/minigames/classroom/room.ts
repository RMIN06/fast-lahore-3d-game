import type { FurnitureItem } from '../../systems/fixtures';
import type { Fixture } from '../../systems/fixtures';
import { hash } from '../../systems/npc';
import type { Venue } from '../venue';

// A classroom as the games see it. Everything is in the room's own frame, in
// metres: x to the right of somebody who looks at the board, y up from the
// floor, z from the board's wall towards the back. So people who look at the
// board face −z, like every character of the game. Pure maths, unit tested;
// all of it is read from the furniture plan (systems/fixtures.ts).

export interface Seat {
  id: string;
  x: number;
  z: number;
  /** 0 is the row nearest to the board. */
  row: number;
  /** From the left, within its row. */
  col: number;
}
/** Something solid: turned about its middle by `yaw` in the room's frame. */
export interface Box {
  model: string;
  x: number;
  z: number;
  /** Half sizes along x and z, and top and bottom. */
  hx: number;
  hz: number;
  y0: number;
  y1: number;
}
export interface Spot {
  x: number;
  z: number;
  yaw: number;
}
export interface Classroom {
  spaceId: string;
  label: string;
  /** World place of the frame: middle of the board's wall, at the floor. */
  origin: [number, number, number];
  yaw: number;
  width: number;
  depth: number;
  ceiling: number;
  /** Chairs with a writing arm instead of desks. */
  tablet: boolean;
  /** The computers of a lab: wide places or the narrow ones of the full labs. */
  pc: 'bench' | 'desk' | undefined;
  seats: Seat[];
  rows: number[];
  /** Part of the whiteboard that the projector screen leaves free. */
  board: { x0: number; x1: number; y0: number; y1: number; z: number };
  /** Picture of the projector screen. */
  screen: {
    x: number;
    y: number;
    z: number;
    width: number;
    height: number;
  };
  lectern: Spot;
  desk: Spot | undefined;
  fans: { x: number; z: number; y: number }[];
  /** Middle lines between the blocks of seats where a teacher can walk. */
  aisles: number[];
  boxes: Box[];
}

/** Seen from above: half width, front and back edge (−z first), bottom and top. */
const SHAPES: Record<
  string,
  readonly [half: number, front: number, back: number, y0: number, y1: number]
> = {
  desk_two: [0.62, -0.22, 0.22, 0.72, 0.76],
  desk_closed: [0.6, -0.2, 0.2, 0.1, 0.76],
  desk_teacher: [0.75, -0.375, 0.375, 0, 0.77],
  rostrum: [0.32, -0.24, 0.24, 0, 1.15],
  chair_shell: [0.22, -0.22, 0.22, 0.42, 0.46],
  chair_tablet: [0.22, -0.22, 0.22, 0.42, 0.46],
  chair_office: [0.25, -0.25, 0.25, 0.42, 0.5],
  seat_class: [0.27, -0.2, 0.2, 0.36, 0.46],
};
/** Backs of the chairs: thin boxes behind the seat. */
const BACKS: Record<string, readonly [number, number, number, number, number]> =
  {
    chair_shell: [0.21, 0.2, 0.26, 0.56, 0.85],
    chair_tablet: [0.21, 0.2, 0.26, 0.56, 0.85],
    seat_class: [0.27, 0.17, 0.27, 0.46, 0.88],
  };

const near = (list: number[], v: number, gap: number) =>
  list.findIndex((x) => Math.abs(x - v) < gap);

/** Widest free strips between columns of seats, and along both walls. */
function aislesOf(seats: readonly Seat[], width: number, wide: number) {
  const xs = [...new Set(seats.map((s) => Math.round(s.x * 20) / 20))].sort(
    (a, b) => a - b,
  );
  const out: number[] = [];
  const edge = width / 2;
  const edges = [-edge - 0.2, ...xs, edge + 0.2];
  for (let i = 1; i < edges.length; i += 1) {
    const a = edges[i - 1]!,
      b = edges[i]!;
    // Next to a wall half a person less is enough.
    if (b - a >= wide) out.push((a + b) / 2);
  }
  return out;
}

export function classroomOf(
  venue: Venue,
  fixtures: readonly Fixture[],
  items: readonly FurnitureItem[],
  ceiling = 3.2,
): Classroom | undefined {
  const { spaceId } = venue;
  const mine = items.filter((i) => i.spaceId === spaceId);
  const whiteboard = mine.find((i) => i.model === 'whiteboard');
  const chairs = fixtures.filter(
    (f) => (f.kind === 'seat' || f.kind === 'pc') && f.spaceId === spaceId,
  );
  if (!spaceId || !whiteboard || !chairs.length) return undefined;
  // The board looks at the class, so the class looks the other way.
  const yaw = whiteboard.yaw + Math.PI;
  const right = [Math.cos(yaw), -Math.sin(yaw)] as const,
    back = [Math.sin(yaw), Math.cos(yaw)] as const;
  const along = Math.abs(venue.u[0] * back[0] + venue.u[1] * back[1]) > 0.7;
  const depth = along ? venue.length : venue.width,
    width = along ? venue.width : venue.length;
  const [cx, cz] = venue.center;
  // From the middle of the room to the board's wall.
  const off =
    (whiteboard.position[0] - cx) * back[0] +
    (whiteboard.position[2] - cz) * back[1];
  const origin: [number, number, number] = [
    cx + back[0] * off,
    whiteboard.position[1],
    cz + back[1] * off,
  ];
  const local = (p: readonly number[]) => {
    const dx = p[0]! - origin[0],
      dz = p[2]! - origin[2];
    return {
      x: dx * right[0] + dz * right[1],
      z: dx * back[0] + dz * back[1],
    };
  };
  const turned = (y: number) => {
    const d = (y - yaw) % (Math.PI * 2);
    return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
  };

  const rows: number[] = [];
  const places = chairs.map((f) => ({ id: f.id, ...local(f.position) }));
  for (const { z } of [...places].sort((a, b) => a.z - b.z))
    if (near(rows, z, 0.3) < 0) rows.push(z);
  const seats: Seat[] = places.map((p) => ({
    ...p,
    row: near(rows, p.z, 0.3),
    col: 0,
  }));
  rows.forEach((_, row) =>
    seats
      .filter((s) => s.row === row)
      .sort((a, b) => a.x - b.x)
      .forEach((s, col) => {
        s.col = col;
      }),
  );

  const boxes: Box[] = [];
  const spotOf = (model: string): Spot | undefined => {
    const item = mine.find((i) => i.model === model);
    return item && { ...local(item.position), yaw: turned(item.yaw) };
  };
  for (const item of mine)
    for (const table of [SHAPES, BACKS]) {
      const s = table[item.model];
      if (!s) continue;
      const p = local(item.position),
        t = turned(item.yaw);
      const [half, front, rear, y0, y1] = s;
      const middle = (front + rear) / 2,
        deep = (rear - front) / 2;
      const c = Math.abs(Math.cos(t)),
        n = Math.abs(Math.sin(t));
      boxes.push({
        model: item.model,
        x: p.x + Math.sin(t) * middle,
        z: p.z + Math.cos(t) * middle,
        hx: half * c + deep * n,
        hz: half * n + deep * c,
        y0,
        y1,
      });
    }

  const wb = local(whiteboard.position);
  const pulled = mine.find((i) => i.model === 'screen_pull');
  const sc = pulled ? local(pulled.position) : { x: wb.x - 1.64, z: 0 };
  // The rolled-down screen hangs in front of one end of the board.
  let x0 = wb.x - 1.44,
    x1 = wb.x + 1.44;
  if (pulled) {
    if (sc.x < wb.x) x0 = Math.max(x0, sc.x + 1.17);
    else x1 = Math.min(x1, sc.x - 1.17);
  }
  const lectern = spotOf('rostrum') ?? { x: 2, z: 1.45, yaw: Math.PI };
  const top = pulled ? pulled.position[1] - whiteboard.position[1] : ceiling;
  // The teacher's own chair may have an arm too.
  const tablet =
    mine.some((i) => i.model === 'chair_tablet') &&
    !mine.some((i) => i.model === 'desk_closed');
  return {
    spaceId,
    label: venue.label,
    origin,
    yaw,
    width,
    depth,
    ceiling: top,
    tablet,
    pc: mine.some((i) => i.model === 'lab_bench')
      ? 'bench'
      : mine.some((i) => i.model === 'lab_desk')
        ? 'desk'
        : undefined,
    seats,
    rows,
    board: { x0, x1, y0: 0.96, y1: 2.05, z: wb.z + 0.03 },
    screen: {
      x: sc.x,
      y: top - 0.86,
      z: sc.z + 0.078,
      width: 2.02,
      height: 1.26,
    },
    lectern,
    desk: spotOf('desk_teacher'),
    fans: mine
      .filter((i) => i.model === 'fan_ceiling')
      .map((i) => ({ ...local(i.position), y: top - 0.42 })),
    aisles: aislesOf(
      seats,
      width,
      // Two computers side by side are 1.2 m apart, and there is no way between.
      tablet ? 1.25 : mine.some((i) => i.model === 'lab_bench') ? 1.55 : 1.2,
    ),
    boxes,
  };
}

/** World point of a place in the room. */
export function worldOf(
  room: Classroom,
  x: number,
  y: number,
  z: number,
): [number, number, number] {
  const c = Math.cos(room.yaw),
    s = Math.sin(room.yaw);
  return [
    room.origin[0] + c * x + s * z,
    room.origin[1] + y,
    room.origin[2] - s * x + c * z,
  ];
}

/**
 * Where the player sits: the chair they already sit on, or one in the third or
 * fourth row from which the free part of the board is seen well.
 */
export function pickSeat(room: Classroom, own?: string): Seat {
  const mine = room.seats.find((s) => s.id === own);
  if (mine) return mine;
  const middle = (room.board.x0 + room.board.x1) / 2;
  const row = Math.min(2, room.rows.length - 1);
  return room.seats.reduce((best, s) => {
    const cost = (p: Seat) =>
      Math.abs(p.row - row) * 3 + Math.abs(p.x - middle);
    return cost(s) < cost(best) ? s : best;
  });
}

export interface Neighbours {
  left?: Seat;
  right?: Seat;
  front?: Seat;
  back?: Seat;
}
/** The chairs next to one. */
export function neighbours(room: Classroom, seat: Seat): Neighbours {
  const closest = (list: Seat[]) =>
    list.sort(
      (a, b) =>
        Math.hypot(a.x - seat.x, a.z - seat.z) -
        Math.hypot(b.x - seat.x, b.z - seat.z),
    )[0];
  const row = room.seats.filter((s) => s.row === seat.row);
  const left = closest(row.filter((s) => s.x < seat.x - 0.1)),
    right = closest(row.filter((s) => s.x > seat.x + 0.1)),
    front = closest(room.seats.filter((s) => s.row === seat.row - 1)),
    behind = closest(room.seats.filter((s) => s.row === seat.row + 1));
  return {
    ...(left ? { left } : {}),
    ...(right ? { right } : {}),
    ...(front ? { front } : {}),
    ...(behind ? { back: behind } : {}),
  };
}

/** Does somebody on `s` hide the line from the player to a place at the front? */
const hides = (s: Seat, from: Seat, x: number) => {
  if (s.z >= from.z - 0.3) return false;
  const t = (from.z - s.z) / (from.z - 0.6);
  return Math.abs(from.x + (x - from.x) * t - s.x) < 0.42;
};

/**
 * Chairs for the class: a part of the room is filled, the same way every time
 * for the same `key`; the player's view of the board stays free.
 */
export function fillSeats(
  room: Classroom,
  player: Seat | undefined,
  count: number,
  key: string,
  keep: readonly Seat[] = [],
): Seat[] {
  const { x0, x1 } = room.board;
  const free = room.seats.filter((s) => {
    if (keep.includes(s) || s === player) return false;
    if (!player) return true;
    for (const x of [x0 + 0.2, (x0 + x1) / 2, x1 - 0.2])
      if (hides(s, player, x)) return false;
    return true;
  });
  // Students like the middle rows; nobody is alone in a far corner.
  const middle = player ?? room.seats[Math.floor(room.seats.length / 2)]!;
  const rank = (s: Seat) =>
    Math.hypot(s.x - middle.x, (s.z - middle.z) * 0.8) +
    ((hash(`${key}:${s.id}`) % 1000) / 1000) * 3.4;
  return free
    .map((s) => ({ s, r: rank(s) }))
    .sort((a, b) => a.r - b.r)
    .slice(0, count)
    .map(({ s }) => s);
}
