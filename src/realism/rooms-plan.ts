import type { Flight, GrandStair } from '../systems/grand-stair';
import { hasDoorLeaf, inRect } from '../systems/interior';
import type {
  FloorLayout,
  InteriorLayout,
  LinkLeg,
  Opening as FloorOpening,
  Rect,
  RoomLayout,
} from '../systems/interior';
import { cellStyleOf, PICTURE_SIZE, ROOM_STYLES } from './rooms-style';
import type {
  CellStyle,
  LightStyle,
  PictureId,
  WindowStyle,
} from './rooms-style';

/**
 * Turns a generated layout into "cells": rooms, corridor pieces, hall and entrance,
 * each with four wall sides and every opening in them. The openings are read from the
 * layout's own collision walls, so what you see is always what you can walk through.
 * Pure maths in the building's local (u, v) frame; no three.js.
 *
 * @example
 * const cells = planFloor(layout, layout.floors[0]!);
 * cells.find((c) => c.kind === 'hall')!.sides.v0.openings;
 */

/** Half a wall: visible faces sit this far from the wall's centre line. */
export const FACE = 0.1;
/** Top of a door including the small window over the leaf. */
export const DOOR_TOP = 2.5;
export const PORTAL_TOP = 2.62;
export const GLAZING = { from: 0.06, to: 2.62 };

export const SIDES = ['u0', 'u1', 'v0', 'v1'] as const;
export type SideName = (typeof SIDES)[number];
export type OpeningKind = 'door' | 'open' | 'window' | 'glazing' | 'entrance';

/** a..b along the wall (absolute u or v), y0..y1 above the floor. */
export interface Opening {
  kind: OpeningKind;
  a: number;
  b: number;
  y0: number;
  y1: number;
  room?: RoomLayout;
  /** A window of its own kind instead of the space's. */
  style?: WindowStyle;
  /** Which glass front (only of kind `glazing`). */
  front?: CellStyle['front'];
  /** What the corner of the room took from each end. */
  cut?: [number, number];
}
export interface Side {
  name: SideName;
  /** Position of the visible face, and its ends along the wall. */
  at: number;
  from: number;
  to: number;
  /** On the outside of the building. */
  exterior: boolean;
  /** No wall at all: the space continues. */
  open: boolean;
  openings: Opening[];
  /** Front wall of the room (opposite the door), where the board hangs. */
  front: boolean;
  /** Windows follow the regular pattern of `windowCentres` (used for sun patches). */
  regular: boolean;
}
/** `link`: a passage to another block, which is seen from there without the rest. */
export type Zone = 'core' | 'rooms' | 'link';
export interface Cell {
  id: string;
  kind: string;
  style: CellStyle;
  window: WindowStyle;
  light: LightStyle;
  room?: RoomLayout;
  zone: Zone;
  level: number;
  /** Visible floor area between wall faces. */
  rect: Rect;
  /** The whole space this cell is part of: open rooms share it with the hall. */
  box: Rect;
  y0: number;
  y1: number;
  sides: Record<SideName, Side>;
  floorHoles: FloorOpening[];
  ceilingHoles: FloorOpening[];
}

const near = (a: number, b: number) => Math.abs(a - b) < 0.01;
const alongU = (side: SideName) => side === 'v0' || side === 'v1';

/** Parts of [from, to] on the line u = at (or v = at) without a full-height wall. */
export function wallGaps(
  layout: InteriorLayout,
  base: number,
  side: SideName,
  at: number,
  from: number,
  to: number,
): [number, number][] {
  const fixed = alongU(side) ? 1 : 0,
    run = 1 - fixed;
  const solid = layout.walls
    .filter(
      (w) =>
        near(w.y0, base) &&
        w.y1 - w.y0 > 1.5 &&
        near(w.a[fixed]!, at) &&
        near(w.b[fixed]!, at),
    )
    .map((w): [number, number] => [
      Math.min(w.a[run]!, w.b[run]!),
      Math.max(w.a[run]!, w.b[run]!),
    ])
    .sort((p, q) => p[0] - q[0]);
  const gaps: [number, number][] = [];
  let cursor = from;
  for (const [a, b] of solid) {
    if (b <= cursor) continue;
    if (a >= to) break;
    if (a > cursor + 0.2) gaps.push([cursor, a]);
    cursor = Math.max(cursor, b);
  }
  if (to > cursor + 0.2) gaps.push([cursor, to]);
  return gaps;
}

/**
 * Window centres along a wall of length L, mirrored about its middle, leaving `clear`
 * metres free in the centre. The floor shader repeats exactly this rule for sun patches.
 */
export function windowCentres(
  L: number,
  clear: number,
  w: WindowStyle,
): number[] {
  const zone = (L - clear) / 2;
  if (windowWidth(L, clear, w) <= 0) return [];
  const n = Math.max(1, Math.floor(zone / w.pitch)),
    seg = zone / n;
  const half = Array.from({ length: n }, (_, i) => (i + 0.5) * seg);
  return [...half, ...half.map((c) => L - c).reverse()];
}

/** Windows get narrower where the wall beside the board is short; 0 = no room for one. */
export function windowWidth(L: number, clear: number, w: WindowStyle): number {
  const width = Math.min(w.width, (L - clear) / 2 - 0.4);
  return width < 0.6 ? 0 : width;
}
/** Wall kept free for the board, less in narrow rooms. */
export const boardClear = (L: number, board: number): number =>
  Math.max(0, Math.min(board, L - 2.6));

/** Centres of the ceiling lights along one axis of length L (same rule as the shader). */
export function lightCentres(
  L: number,
  pitch: number,
  half: number,
  offset: number,
): number[] {
  const out: number[] = [];
  const k0 = Math.ceil((-L / 2 - offset) / pitch),
    k1 = Math.floor((L / 2 - offset) / pitch);
  for (let k = k0; k <= k1; k += 1) {
    const c = offset + k * pitch;
    if (Math.abs(c) + half < L / 2 - 0.2) out.push(c + L / 2);
  }
  return out;
}

const spread = (
  from: number,
  to: number,
  centres: number[],
  w: WindowStyle,
  width: number,
): Opening[] =>
  centres
    .map((c) => ({
      kind: 'window' as const,
      a: from + c - width / 2,
      b: from + c + width / 2,
      y0: w.sill,
      y1: w.head,
    }))
    .filter((o) => o.a > from + 0.1 && o.b < to - 0.1);

/** Glass fronts beside a door: panes between plastered piers. */
export function glazingSpans(
  from: number,
  to: number,
  door: [number, number],
): [number, number][] {
  const out: [number, number][] = [];
  for (const [a, b] of [
    [from + 0.5, door[0] - 0.12],
    [door[1] + 0.12, to - 0.5],
  ] as const) {
    const L = b - a;
    if (L < 1.5) continue;
    const n = Math.max(1, Math.round(L / 6.4)),
      seg = L / n;
    for (let i = 0; i < n; i += 1)
      out.push([
        a + i * seg + (i ? 0.3 : 0),
        a + (i + 1) * seg - (i < n - 1 ? 0.3 : 0),
      ]);
  }
  return out;
}

/** The side a side looks at. */
export const FACING: Record<SideName, SideName> = {
  u0: 'u1',
  u1: 'u0',
  v0: 'v1',
  v1: 'v0',
};

export function planFloor(layout: InteriorLayout, floor: FloorLayout): Cell[] {
  const { interior, hall, shaft } = layout;
  const stairs = layout.ramps.length > 0,
    structure = ROOM_STYLES.structures[layout.buildingId];
  const index = layout.floors.indexOf(floor);
  const above = layout.floors[index + 1];
  const open = !floor.corridors;
  const cells: Cell[] = [];

  const add = (
    id: string,
    kind: string,
    area: Rect,
    zone: Zone,
    extra: {
      room?: RoomLayout;
      box?: Rect;
      rise?: number;
      windows?: LinkLeg['windows'];
    },
  ): Cell => {
    // A hall with columns has its lamps between the beams, the open room its own rows.
    const hallLights =
      kind === 'vestibule' ||
      extra.room?.closed ||
      !structure?.floors.includes(floor.floorId)
        ? undefined
        : kind === 'hall'
          ? (structure.hallLight ?? structure.light)
          : structure.light;
    const own = cellStyleOf(
        layout.buildingId,
        kind,
        floor.floorId,
        extra.room?.spaceId,
      ),
      style = hallLights ? { ...own, light: hallLights } : own;
    const below = floor.level < 0;
    const row = extra.windows;
    const window =
      ROOM_STYLES.windows[below ? 'none' : (row?.style ?? style.window)]!;
    const doorSide = extra.room && doorSideOf(extra.room);
    const sides = {} as Record<SideName, Side>;
    for (const name of SIDES) {
      const line = area[name];
      const [from, to] = alongU(name) ? [area.u0, area.u1] : [area.v0, area.v1];
      const gaps = wallGaps(layout, floor.base, name, line, from, to);
      const isOpen =
        gaps.length === 1 && gaps[0]![1] - gaps[0]![0] > to - from - 0.25;
      sides[name] = {
        name,
        at: line,
        from,
        to,
        exterior: near(line, interior[name]),
        open: isOpen,
        openings: [],
        regular: false,
        front: Boolean(doorSide && name === FACING[doorSide]),
      };
      if (isOpen) continue;
      sides[name].at += (name === 'u0' || name === 'v0' ? 1 : -1) * FACE;
      for (const [a, b] of gaps) {
        // The landing of a hall stair is lower than a portal under it.
        const under = kind === 'hall' && underLanding(layout, name, a, b);
        const door = floor.rooms.find(
          (r) =>
            near(alongU(name) ? r.door.v : r.door.u, line) &&
            (alongU(name) ? r.door.u : r.door.v) > a &&
            (alongU(name) ? r.door.u : r.door.v) < b,
        );
        const leaf = door && hasDoorLeaf(door);
        sides[name].openings.push({
          kind: leaf ? 'door' : 'open',
          a,
          b,
          y0: 0,
          y1: leaf ? DOOR_TOP : under || PORTAL_TOP,
          ...(door ? { room: door } : {}),
        });
      }
    }
    // Ends of each side follow the faces of the walls they meet.
    const rect: Rect = {
      u0: sides.u0.at,
      u1: sides.u1.at,
      v0: sides.v0.at,
      v1: sides.v1.at,
    };
    for (const name of SIDES)
      [sides[name].from, sides[name].to] = alongU(name)
        ? [rect.u0, rect.u1]
        : [rect.v0, rect.v1];
    // An opening in a corner ends where the wall beside it stands, or one looks out past its frame.
    for (const name of SIDES)
      for (const o of sides[name].openings) {
        if (o.kind !== 'open') continue;
        const { from, to } = sides[name];
        if (o.a >= from && o.b <= to) continue;
        o.cut = [Math.max(0, from - o.a), Math.max(0, o.b - to)];
        o.a += o.cut[0];
        o.b -= o.cut[1];
      }
    // Glass fronts towards the corridor, seen from both sides.
    for (const name of SIDES)
      for (const o of [...sides[name].openings]) {
        if (o.kind !== 'door' || !o.room) continue;
        const { front } = cellStyleOf(layout.buildingId, o.room.kind);
        if (front === 'wall') continue;
        const span = alongU(name)
          ? [o.room.rect.u0, o.room.rect.u1]
          : [o.room.rect.v0, o.room.rect.v1];
        for (const [a, b] of glazingSpans(span[0]!, span[1]!, [o.a, o.b]))
          sides[name].openings.push({
            kind: 'glazing',
            a,
            b,
            y0: GLAZING.from,
            y1: GLAZING.to,
            front,
          });
      }
    // Windows on outside walls.
    for (const name of SIDES) {
      const s = sides[name];
      if (row?.side === name) {
        s.exterior = true;
        s.openings.push(
          ...spread(
            row.from,
            row.to,
            windowCentres(row.to - row.from, 0, window),
            window,
            windowWidth(row.to - row.from, 0, window),
          ),
        );
        continue;
      }
      if (!s.exterior || s.open || window.width <= 0 || kind === 'vestibule')
        continue;
      const L = s.to - s.from,
        // An outside door takes the place of the windows it meets.
        doors = [...s.openings],
        beside = (o: Opening) =>
          doors.every((d) => o.b < d.a - 0.2 || o.a > d.b + 0.2);
      if (kind === 'corridor') {
        if (alongU(name)) continue;
        s.openings.push(
          // One window at the end of a corridor, a row where one runs along the wall.
          ...spread(
            s.from,
            s.to,
            L > 6 ? windowCentres(L, 0, window) : [L / 2],
            window,
            L > 6 ? windowWidth(L, 0, window) : Math.min(window.width, L - 0.7),
          ).filter(beside),
        );
      } else if (kind === 'hall') {
        // Between the entrance and the corners; the stair wall stays closed.
        const blocked = s.openings.map((o): [number, number] => [
          o.a - 0.3,
          o.b + 0.3,
        ]);
        if (stairs && alongU(name) && near(shaft[name], interior[name]))
          blocked.push([shaft.u0 - 0.2, shaft.u1 + 0.2]);
        if (layout.grand?.side === name)
          blocked.push(belowFlights(layout.grand, floor.base + window.head));
        for (const [a, b] of freeSpans(s.from, s.to, blocked)) {
          const all = windowCentres(b - a, 0, window);
          const single = b - a > window.width + 0.8 ? [(b - a) / 2] : [];
          s.openings.push(
            ...spread(
              a,
              b,
              all.length ? all : single,
              window,
              all.length ? windowWidth(b - a, 0, window) : window.width,
            ),
          );
        }
      } else {
        // With the boards on the door's wall, the wall across from it is all windows.
        const clear =
          s.front && extra.room?.seating !== 'long_desks'
            ? boardClear(L, style.board)
            : 0;
        s.openings.push(
          ...spread(
            s.from,
            s.to,
            windowCentres(L, clear, window),
            window,
            windowWidth(L, clear, window),
          ).filter(beside),
        );
        s.regular = true;
      }
      s.openings.sort((p, q) => p.a - q.a);
    }
    for (const name of SIDES) sides[name].openings.sort((p, q) => p.a - q.a);
    const cell: Cell = {
      id,
      kind,
      style,
      window,
      light: ROOM_STYLES.lights[style.light]!,
      zone,
      level: floor.level,
      rect,
      box: extra.box ?? rect,
      y0: floor.base + (extra.rise ?? 0),
      y1: floor.base + (extra.rise ?? 0) + style.height,
      sides,
      floorHoles: [],
      ceilingHoles: [],
      ...(extra.room ? { room: extra.room } : {}),
    };
    cells.push(cell);
    return cell;
  };
  // A big hall stair rises through the floor above, which has no hall of its own there.
  const overHall = Boolean(layout.grand) && index > 0;

  // Open floors: the hall takes whatever the open room leaves over.
  const hallArea: Rect = { ...hall };
  if (open) {
    const right = floor.rooms.some((r) => r.rect.u0 >= hall.u1 - 0.01);
    const left = floor.rooms.some((r) => r.rect.u1 <= hall.u0 + 0.01);
    if (!left) hallArea.u0 = interior.u0;
    if (!right) hallArea.u1 = interior.u1;
  } else {
    if (hall.u0 - interior.u0 < 3) hallArea.u0 = interior.u0;
    if (interior.u1 - hall.u1 < 3) hallArea.u1 = interior.u1;
  }
  const mains = floor.rooms.filter((r) => !r.closed);
  const back = floor.rooms.find((r) => r.closed)?.rect;
  const shared =
    open && mains.length === 1
      ? {
          u0: (back && back.u1 < hall.u0 ? back.u1 : interior.u0) + FACE,
          u1: (back && back.u0 > hall.u1 ? back.u0 : interior.u1) - FACE,
          v0: interior.v0 + FACE,
          v1: interior.v1 - FACE,
        }
      : undefined;
  const own = floor.rooms.filter(
    (r) => !(r.rect.u0 < hall.u1 - 0.1 && r.rect.u1 > hall.u0 + 0.1),
  );
  for (const room of own)
    add(
      room.spaceId,
      room.kind,
      room.rect,
      open && !room.closed ? 'core' : 'rooms',
      {
        room,
        ...(shared && !room.closed ? { box: shared } : {}),
      },
    );

  if (!overHall) {
    const h = add(
      `${floor.floorId}:hall`,
      'hall',
      hallArea,
      'core',
      shared ? { box: shared } : {},
    );
    h.floorHoles = [
      ...(index > 0 ? [shaft] : []),
      ...openingsIn(layout, floor, h.rect),
    ];
    if (above && layout.grand) galleryWays(layout, above, h);
    else if (above)
      h.ceilingHoles = [shaft, ...openingsIn(layout, above, h.rect)];
  }

  if (floor.corridors && floor.corridors.length > 1)
    floor.corridors.forEach((rect, i) =>
      add(`${floor.floorId}:corridor${i}`, 'corridor', rect, 'core', {}),
    );
  else if (floor.corridors) {
    const { v0, v1 } = floor.corridors[0]!;
    if (hallArea.u0 > interior.u0 + 0.1)
      add(
        `${floor.floorId}:corridor0`,
        'corridor',
        { u0: interior.u0, u1: hallArea.u0, v0, v1 },
        'core',
        {},
      );
    if (hallArea.u1 < interior.u1 - 0.1)
      add(
        `${floor.floorId}:corridor1`,
        'corridor',
        { u0: hallArea.u1, u1: interior.u1, v0, v1 },
        'core',
        {},
      );
  }
  // Openings in the middle of a wide corridor or of an open bay.
  for (const c of cells)
    if (c.kind === 'corridor' || (c.room?.open && floor.corridors)) {
      c.floorHoles.push(...openingsIn(layout, floor, c.rect));
      if (above) c.ceilingHoles.push(...openingsIn(layout, above, c.rect));
    }
  floor.ways?.forEach((rect, i) =>
    add(`${floor.floorId}:way${i}`, 'corridor', rect, 'core', {}),
  );
  // The second staircase comes up from the end of one corridor to the floor above it.
  const { exit } = layout;
  if (exit)
    for (const c of cells) {
      const { u0, u1, v0, v1 } = exit.rect,
        [u, v] = [(u0 + u1) / 2, (v0 + v1) / 2];
      if (u < c.rect.u0 || u > c.rect.u1 || v < c.rect.v0 || v > c.rect.v1)
        continue;
      // Between the faces of the walls below.
      const hole = { u0, u1, v0: v0 + FACE, v1: v1 - FACE };
      if (floor.floorId === exit.fromFloor) c.ceilingHoles.push(hole);
      if (floor.floorId === exit.toFloor) c.floorHoles.push(hole);
    }
  // Passages to other blocks: between the rooms, then between the two walls.
  for (const l of layout.links) {
    if (l.floorId !== floor.floorId) continue;
    if (l.way) add(`${l.id}:way`, 'corridor', l.way, 'link', {});
    l.legs?.forEach(
      ({ rect, rise, windows, door }, i) =>
        door ||
        add(`${l.id}:leg${i}`, 'corridor', rect, 'link', {
          rise,
          ...(windows ? { windows } : {}),
        }),
    );
  }
  if (floor.level === 0)
    for (const door of layout.doors) {
      const c = add(
        `entrance:${door.id}`,
        'vestibule',
        door.vestibule,
        'core',
        {},
      );
      for (const name of SIDES) {
        const s = c.sides[name];
        s.exterior = false;
        // The street end has no wall of its own: it is the facade opening.
        const inner = door.through ? floor.corridors?.[0] : interior;
        if (s.open && !near(door.vestibule[name], inner![FACING[name]]))
          s.openings.push({
            kind: 'entrance',
            a: s.from,
            b: s.to,
            y0: 0,
            y1: door.height,
          });
      }
    }
  // The passage out to a terrace has its door at the far end too.
  for (const t of layout.terraces) {
    if (t.floorId !== floor.floorId) continue;
    const s = add(`terrace:${t.floorId}`, 'vestibule', t.passage, 'core', {})
      .sides.u1;
    s.exterior = false;
    s.openings.push({
      kind: 'entrance',
      a: s.from,
      b: s.to,
      y0: 0,
      y1: layout.doors[0]!.height,
    });
  }
  return cells;
}

/** Railed openings of a floor whose middle lies in `area`. */
const openingsIn = (layout: InteriorLayout, floor: FloorLayout, area: Rect) =>
  layout.voids
    .filter(
      ({ floorId, rect: r }) =>
        floorId === floor.floorId &&
        (r.u0 + r.u1) / 2 > area.u0 &&
        (r.u0 + r.u1) / 2 < area.u1 &&
        (r.v0 + r.v1) / 2 > area.v0 &&
        (r.v0 + r.v1) / 2 < area.v1,
    )
    .map((v) => v.rect);

/** The room, hall or corridor at a place of the block's own frame. */
export const cellAt = (
  cells: readonly Cell[],
  u: number,
  v: number,
): Cell | undefined =>
  cells.find(({ box: r }) => u >= r.u0 && u <= r.u1 && v >= r.v0 && v <= r.v1);

/** Ways from the gallery of a two-storey hall into the corridor of the floor beside it. */
function galleryWays(
  layout: InteriorLayout,
  above: FloorLayout,
  hall: Cell,
): void {
  const way = above.corridors?.[0];
  if (!way) return;
  const y0 = above.base - hall.y0;
  for (const name of ['u0', 'u1'] as const) {
    const s = hall.sides[name];
    for (const [a, b] of wallGaps(
      layout,
      above.base,
      name,
      layout.hall[name],
      way.v0,
      way.v1,
    ))
      s.openings.push({ kind: 'open', a, b, y0, y1: y0 + PORTAL_TOP });
  }
}

/** Height of the way through below the landing of a hall stair, 0 where there is none. */
export function underLanding(
  layout: InteriorLayout,
  side: SideName,
  a: number,
  b: number,
): number {
  const { grand } = layout;
  if (grand?.side !== side) return 0;
  const { rect, top, thickness } = grand.landing;
  return rect.u0 < b && rect.u1 > a ? top - thickness - grand.flights[0].y0 : 0;
}

/** Part of the landing wall where the side flights pass lower than `head`. */
function belowFlights(grand: GrandStair, head: number): [number, number] {
  const [, low, high] = grand.flights;
  const at = (f: Flight) => {
    const free = head + 0.1 + grand.thickness * 1.15,
      t = Math.min(1, Math.max(0, (free - f.y0) / (f.y1 - f.y0)));
    return f.from[0] + (f.to[0] - f.from[0]) * t;
  };
  return [at(low), at(high)];
}

function doorSideOf(room: RoomLayout): SideName {
  if (room.doorFacing.u) return room.doorFacing.u > 0 ? 'u1' : 'u0';
  return room.doorFacing.v > 0 ? 'v1' : 'v0';
}

/** [from, to] without the blocked parts. */
export function freeSpans(
  from: number,
  to: number,
  blocked: [number, number][],
): [number, number][] {
  const out: [number, number][] = [];
  let cursor = from;
  for (const [a, b] of [...blocked].sort((p, q) => p[0] - q[0])) {
    if (a > cursor + 0.05) out.push([cursor, Math.min(a, to)]);
    cursor = Math.max(cursor, b);
  }
  if (to > cursor + 0.05) out.push([cursor, to]);
  return out;
}

/** Low rails (balustrades) of one floor, from the collision walls. */
export const railsOf = (layout: InteriorLayout, floor: FloorLayout) =>
  layout.walls.filter(
    (w) =>
      near(w.y0, floor.base) &&
      w.y1 - w.y0 < 1.5 &&
      // The rails of a hall stair and its gallery are drawn with the hall.
      !(
        layout.grand &&
        floor !== layout.floors[0] &&
        inRect(layout.hall, (w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2, 0.1)
      ),
  );

export const clipTo = (r: Rect, to: Rect): Rect => ({
  u0: Math.max(r.u0, to.u0),
  u1: Math.min(r.u1, to.u1),
  v0: Math.max(r.v0, to.v0),
  v1: Math.min(r.v1, to.v1),
});
/** `r` without the holes, as rectangles. */
export function cut(r: Rect, holes: readonly Rect[]): Rect[] {
  let parts = [r];
  for (const hole of holes)
    parts = parts.flatMap((p) => {
      const h = clipTo(hole, p);
      if (h.u1 - h.u0 < 0.002 || h.v1 - h.v0 < 0.002) return [p];
      return [
        { ...p, u1: h.u0 },
        { ...p, u0: h.u1 },
        { u0: h.u0, u1: h.u1, v0: p.v0, v1: h.v0 },
        { u0: h.u0, u1: h.u1, v0: h.v1, v1: p.v1 },
      ].filter((x) => x.u1 - x.u0 > 0.002 && x.v1 - x.v0 > 0.002);
    });
  return parts;
}

export interface WallPicture {
  show: PictureId;
  /** Middle, ends along the wall, bottom and top above the floor, all with the frame (m). */
  s: number;
  a: number;
  b: number;
  h: number;
  y0: number;
  y1: number;
}
/** Width of a picture's frame (m). */
export const PICTURE_FRAME = 0.045;

/** Free wall that a row of prints leaves beside a way through (door plates and posters hang there) and beside glass (m). */
const PRINT_GAP = { way: 1.25, glass: 0.2 };

/**
 * Framed pictures and plaques on one wall: single ones (`pictures`) and rows of prints
 * (`prints` in data/details/interiors.json), which only fill the wall between the openings.
 */
export function picturesOn(
  buildingId: string,
  floorId: string,
  cell: Pick<Cell, 'kind' | 'sides' | 'ceilingHoles'>,
  name: SideName,
): WallPicture[] {
  const { from, to, at, open, openings } = cell.sides[name];
  const hang = (show: PictureId, s: number, h: number): WallPicture => {
    const [w, t] = PICTURE_SIZE[show],
      half = w / 2 + PICTURE_FRAME,
      up = t / 2 + PICTURE_FRAME;
    return { show, s, a: s - half, b: s + half, h, y0: h - up, y1: h + up };
  };
  const single = (ROOM_STYLES.pictures[buildingId] ?? [])
    .filter((p) => p.floor === floorId && p.room === cell.kind)
    .filter((p) => p.side === name)
    .flatMap((p) => p.at.map((s) => hang(p.show, s, p.height)))
    .filter((p) => p.a > from && p.b < to);
  const row = ROOM_STYLES.prints[buildingId];
  if (
    !row ||
    open ||
    !row.floors.includes(floorId) ||
    !(cell.kind === 'lab'
      ? row.labs && !alongU(name)
      : row.room === cell.kind && row.sides.includes(name))
  )
    return single;
  const wide = Math.max(
    ...row.shows.map((show) => PICTURE_SIZE[show][0] + PICTURE_FRAME * 2),
  );
  const blocked = openings.map((o): [number, number] => {
    const gap =
      o.kind === 'window' || o.kind === 'glazing'
        ? PRINT_GAP.glass
        : PRINT_GAP.way;
    return [o.a - gap, o.b + gap];
  });
  if (row.until !== undefined && alongU(name))
    blocked.push([row.until, Math.max(row.until, to)]);
  // Nothing hangs behind the steps that rise at the end of a corridor.
  if (alongU(name))
    for (const h of cell.ceilingHoles)
      // An opening in the middle of a wide corridor is clear of the walls.
      if (Math.abs(h[name] - at) < 0.5) blocked.push([h.u0 - 0.1, to]);
  const spots = freeSpans(from + 0.2, to - 0.2, blocked).flatMap(([a, b]) => {
    const n = Math.max(0, Math.floor((b - a - wide) / row.every) + 1),
      first = (a + b) / 2 - ((n - 1) * row.every) / 2;
    return Array.from({ length: n }, (_, i) => first + i * row.every);
  });
  return [
    ...single,
    ...spots.map((s, i) =>
      hang(row.shows[i % row.shows.length]!, s, row.height),
    ),
  ];
}
