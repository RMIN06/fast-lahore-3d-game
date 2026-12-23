import { DOOR_LEAF_HEIGHT, DOOR_WIDTH } from '../systems/interior';
import type { Rect } from '../systems/interior';
import type { Builder } from './rooms-build';
import type { RoomLight } from './rooms-light';
import { FRIEZE, wallIndex } from './rooms-materials';
import { barOf, boxOf, finish, PATTERN } from './rooms-mesh';
import type { Finish, V3, V4 } from './rooms-mesh';
import { cut } from './rooms-plan';
import type { Cell } from './rooms-plan';
import { ROOM_STYLES } from './rooms-style';
import type { HallLook } from './rooms-style';

/**
 * What divides a big open hall: columns, the beams between them, a glass front, floor
 * zones under the tables, a canopy with menu boards over the counter and the carved
 * balcony on the atrium rail. Positions come from the layout (which also makes them
 * solid) and from `structures` in data/details/interiors.json. Main thread only.
 *
 * @example
 * const look = hallLook(b); // undefined on floors without a structure
 * if (look) structureOf(b, look);
 */
export const hallLook = (
  b: Pick<Builder, 'layout' | 'floor'>,
): HallLook | undefined => {
  const look = ROOM_STYLES.structures[b.layout.buildingId];
  return look?.floors.includes(b.floor.floorId) ? look : undefined;
};

const BLACK = finish('#17181a', 0.55),
  WHITE = finish('#eceae4', 0.08),
  CHAIN = finish('#6b665c', 0.6, PATTERN.metal);
const LINE = finish('#131417', 0.75),
  STRIP = finish('#7d4531', 0.75, PATTERN.stone),
  LAMP = finish('#ffeccb', 0, PATTERN.glow, 0.9);

/** The four mirrored copies of a zone around the middle of its room. */
export function zoneRects(
  look: HallLook,
  room: Rect,
): { rect: Rect; floor: string }[] {
  const cu = (room.u0 + room.u1) / 2 + look.shift,
    cv = (room.v0 + room.v1) / 2;
  return look.zones.flatMap((z) =>
    [-1, 1].flatMap((a) =>
      [-1, 1].map((c) => {
        const u = [cu + a * z.u[0], cu + a * z.u[1]].sort((p, q) => p - q),
          v = [cv + c * z.v[0], cv + c * z.v[1]].sort((p, q) => p - q);
        return {
          rect: { u0: u[0]!, u1: u[1]!, v0: v[0]!, v1: v[1]! },
          floor: z.floor,
        };
      }),
    ),
  );
}

export function structureOf(b: Builder, look: HallLook): void {
  const room = b.floor.rooms[0]!.rect;
  const hall = b.cells.find((c) => c.kind === 'hall')!,
    // Rooms behind walls (washrooms, kitchen) keep their own plain ceiling.
    open = b.cells.filter(
      (c) => c.kind === 'hall' || (c.room && !c.room.closed),
    );
  const light = b.lights.get(hall)!;
  columnsOf(b, hall, room, open.find((c) => c.room) ?? hall, light);
  medallionOf(b, room, light);
  for (const c of open) beamsOf(b, c, look);
  frontOf(b, light);
  for (const z of zoneRects(look, room)) inlayOf(b, z.rect, light);
  if (look.canopy)
    canopyOf(b, look.canopy, (room.u0 + room.u1) / 2 + look.shift, room, light);
}

const mine = <T extends { floorId: string }>(b: Builder, list: readonly T[]) =>
  list.filter((x) => x.floorId === b.floor.floorId);

/** Soft dark rim on the floor round something that stands on it. */
export function shade(b: Builder, r: Rect, y: number, reach = 0.55): void {
  const m = b.mesh('core', 'shade'),
    u0 = r.u0 - reach,
    u1 = r.u1 + reach,
    v0 = r.v0 - reach,
    v1 = r.v1 + reach;
  const size: V4 = [(r.u1 - r.u0) / 2, (r.v1 - r.v0) / 2, reach, 0],
    w = (u1 - u0) / 2,
    d = (v1 - v0) / 2;
  m.quad(
    [
      [u0, y + 0.002, v0],
      [u1, y + 0.002, v0],
      [u1, y + 0.002, v1],
      [u0, y + 0.002, v1],
    ],
    [0, 1, 0],
    [
      [-w, -d, 0, 0],
      [w, -d, 0, 0],
      [w, d, 0, 0],
      [-w, d, 0, 0],
    ],
    size,
    [0, 0],
  );
}

/** Plastered square columns, painted like the walls of the hall or of the open room they stand in. */
function columnsOf(
  b: Builder,
  hall: Cell,
  area: Rect,
  room: Cell,
  light: RoomLight,
): void {
  const wall = b.mesh('core', 'wall'),
    trim = b.mesh('core', 'trim');
  const y = hall.y0,
    H = hall.y1 - y;
  for (const { rect: r } of mine(b, b.layout.columns)) {
    const inside = r.u0 > area.u0 && r.u1 < area.u1,
      paint = (inside ? room : hall).style.wall,
      row = wallIndex(paint),
      base = finish(ROOM_STYLES.walls[paint]!.skirting, 0.4);
    const info: V4 = [row, r.u0 * 1.3 + r.v0, 0, 0],
      more: V4 = [1, 0, 0, 0];
    // Far from any corner in the wall shader: outer corners do not darken.
    const box =
      (w: number) =>
      (a: number, h: number): V4 => [9 + a * w, h * H, 20, H];
    const du = r.u1 - r.u0,
      dv = r.v1 - r.v0;
    wall.grid(
      [r.u0, y, r.v0],
      [0, 0, dv],
      [0, H, 0],
      [-1, 0, 0],
      1,
      box(dv),
      info,
      more,
      light,
    );
    wall.grid(
      [r.u1, y, r.v0],
      [0, 0, dv],
      [0, H, 0],
      [1, 0, 0],
      1,
      box(dv),
      info,
      more,
      light,
    );
    wall.grid(
      [r.u0, y, r.v0],
      [du, 0, 0],
      [0, H, 0],
      [0, 0, -1],
      1,
      box(du),
      info,
      more,
      light,
    );
    wall.grid(
      [r.u0, y, r.v1],
      [du, 0, 0],
      [0, H, 0],
      [0, 0, 1],
      1,
      box(du),
      info,
      more,
      light,
    );
    boxOf(
      trim,
      r.u0 - 0.014,
      r.u1 + 0.014,
      y,
      y + 0.12,
      r.v0 - 0.014,
      r.v1 + 0.014,
      base,
      light,
      'y',
    );
    shade(b, r, y);
  }
}

/** Column lines, each value once. */
const lines = (values: number[]) =>
  [...new Set(values.map((v) => Math.round(v * 100) / 100))].sort(
    (a, b) => a - b,
  );
export const beamLines = (columns: readonly { rect: Rect }[]) => ({
  u: lines(columns.map(({ rect: r }) => (r.u0 + r.u1) / 2)),
  v: lines(columns.map(({ rect: r }) => (r.v0 + r.v1) / 2)),
});

/** Beams on the column lines with two stepped mouldings: the ceiling becomes a row of trays. */
function beamsOf(b: Builder, c: Cell, look: HallLook): void {
  const m = b.mesh('core', 'trim'),
    light = b.lights.get(c)!,
    y = c.y1,
    r = c.rect;
  const [width, drop] = look.beam,
    white = finish(c.style.ceilingColor, 0.06);
  const all = beamLines(mine(b, b.layout.columns)),
    room = b.floor.rooms[0]!.rect,
    middle = (room.u0 + room.u1) / 2 + look.shift;
  // No beam across the counter: its canopy hangs there.
  const at = { u: all.u.filter((u) => Math.abs(u - middle) > 1), v: all.v };
  for (const [half, h] of [
    [width / 2, drop],
    [width / 2 + 0.13, drop * 0.5],
    [width / 2 + 0.24, drop * 0.2],
  ] as const) {
    const across = at.u.map((u): Rect => ({
      u0: u - half,
      u1: u + half,
      v0: r.v0,
      v1: r.v1,
    }));
    const along = at.v.map((v): Rect => ({
      u0: r.u0,
      u1: r.u1,
      v0: v - half,
      v1: v + half,
    }));
    const pieces = [
      ...across.flatMap((q) =>
        cut(
          q,
          at.v.map((v) => ({ ...q, v0: v - 0.001, v1: v + 0.001 })),
        ),
      ),
      ...along.flatMap((q) => cut(q, across)),
    ];
    // A little short of the openings, so beam ends never share a plane with their edge.
    const holes = c.ceilingHoles.map((o) => ({
      u0: o.u0 - 0.02,
      u1: o.u1 + 0.02,
      v0: o.v0 - 0.02,
      v1: o.v1 + 0.02,
    }));
    for (const p of pieces.flatMap((q) => cut(q, holes))) {
      const q = {
        u0: Math.max(p.u0, r.u0),
        u1: Math.min(p.u1, r.u1),
        v0: Math.max(p.v0, r.v0),
        v1: Math.min(p.v1, r.v1),
      };
      if (q.u1 - q.u0 > 0.03 && q.v1 - q.v0 > 0.03)
        boxOf(m, q.u0, q.u1, y - h, y, q.v0, q.v1, white, light, 'Y');
    }
  }
}

/** Black aluminium glass wall with a frosted band, open where people walk through. */
function frontOf(b: Builder, light: RoomLight): void {
  const m = b.mesh('core', 'trim'),
    glass = b.mesh('core', 'glass');
  for (const w of mine(b, b.layout.screens)) {
    const u = w.a[0],
      v0 = Math.min(w.a[1], w.b[1]),
      v1 = Math.max(w.a[1], w.b[1]),
      y = w.y0,
      top = w.y1,
      L = v1 - v0;
    const t = 0.06,
      d = 0.05;
    const bar = (a: number, z: number, lo: number, hi: number, deep = d) =>
      boxOf(m, u - deep, u + deep, y + lo, y + hi, a, z, BLACK, light);
    bar(v0, v1, 0, 0.12);
    bar(v0, v1, 2.1, 2.1 + t);
    bar(v0, v1, top - y - t, top - y);
    const n = Math.max(1, Math.round(L / 1.2)),
      seg = (L - t) / n;
    for (let i = 0; i <= n; i += 1)
      bar(
        v0 + i * seg,
        v0 + i * seg + t,
        0.12,
        top - y - t,
        i % 3 && i < n ? d : d + 0.02,
      );
    const h = top - y;
    glass.quad(
      [
        [u, y + 0.12, v0],
        [u, y + 0.12, v1],
        [u, top, v1],
        [u, top, v0],
      ],
      [1, 0, 0],
      [
        [0, 0.12, L, h],
        [L, 0.12, L, h],
        [L, h, L, h],
        [0, h, L, h],
      ],
      [3, 0, 0, 0],
      light,
    );
    shade(b, { u0: u - d, u1: u + d, v0, v1 }, y, 0.3);
  }
  // The room's own door: black head over the leaves with a fanlight above.
  const door = b.floor.rooms[0]!.door,
    a = door.v - DOOR_WIDTH / 2,
    z = door.v + DOOR_WIDTH / 2,
    first = mine(b, b.layout.screens)[0];
  if (!first) return;
  boxOf(
    m,
    door.u - 0.05,
    door.u + 0.05,
    first.y0 + DOOR_LEAF_HEIGHT + 0.005,
    first.y0 + DOOR_LEAF_HEIGHT + 0.07,
    a,
    z,
    BLACK,
    light,
  );
  boxOf(
    m,
    door.u - 0.05,
    door.u + 0.05,
    first.y1 - 0.06,
    first.y1,
    a,
    z,
    BLACK,
    light,
  );
  const lo = DOOR_LEAF_HEIGHT + 0.07,
    hi = first.y1 - first.y0 - 0.06,
    w = z - a;
  glass.quad(
    [
      [door.u, first.y0 + lo, a],
      [door.u, first.y0 + lo, z],
      [door.u, first.y0 + hi, z],
      [door.u, first.y0 + hi, a],
    ],
    [1, 0, 0],
    [
      [0, lo, w, hi],
      [w, lo, w, hi],
      [w, hi, w, hi],
      [0, hi, w, hi],
    ],
    [2, 0, 0, 0],
    light,
  );
}

/** Frame of a floor zone: a brown strip between two pairs of thin black lines. */
function inlayOf(b: Builder, r: Rect, light: RoomLight): void {
  const m = b.mesh('core', 'inlay'),
    y = b.floor.base + 0.0015;
  for (const [off, w, f] of [
    [0, 0.24, STRIP],
    [0.33, 0.05, LINE],
    [0.46, 0.05, LINE],
  ] as const) {
    const o = {
      u0: r.u0 - off - w,
      u1: r.u1 + off + w,
      v0: r.v0 - off - w,
      v1: r.v1 + off + w,
    };
    for (const p of cut(o, [
      { u0: r.u0 - off, u1: r.u1 + off, v0: r.v0 - off, v1: r.v1 + off },
    ]))
      m.grid(
        [p.u0, y, p.v0],
        [p.u1 - p.u0, 0, 0],
        [0, 0, p.v1 - p.v0],
        [0, 1, 0],
        2,
        (a, c) => [
          p.u0 + a * (p.u1 - p.u0),
          p.v0 + c * (p.v1 - p.v0),
          f.gloss,
          f.pattern,
        ],
        [...f.color, 0],
        [0, 0, 0, 0],
        light,
      );
  }
}

/** Square stone picture in the floor under the atrium: thin frames, corner frets and a black star of eight petals. */
function medallionOf(b: Builder, room: Rect, light: RoomLight): void {
  const above = b.layout.floors[b.layout.floors.indexOf(b.floor) + 1],
    half = 1.35;
  const spot = b.layout.voids
    .filter((v) => v.floorId === above?.floorId)
    .map((v) => v.rect)
    .filter(
      (r) =>
        Math.min(r.u1 - r.u0, r.v1 - r.v0) > half * 2 &&
        ((r.u0 + r.u1) / 2 + half < room.u0 ||
          (r.u0 + r.u1) / 2 - half > room.u1),
    )
    .sort(
      (p, q) => (q.u1 - q.u0) * (q.v1 - q.v0) - (p.u1 - p.u0) * (p.v1 - p.v0),
    )[0];
  if (!spot) return;
  const m = b.mesh('core', 'inlay'),
    base = b.floor.base + 0.002,
    cu = (spot.u0 + spot.u1) / 2,
    cv = (spot.v0 + spot.v1) / 2;
  type P = [number, number];
  let y0 = 0;
  const tile = (f: Finish, p: P, q: P, r: P, s: P) => {
    const at = ([a, c]: P): V3 => [cu + a, base + y0, cv + c],
      uv = ([a, c]: P): V4 => [a, c, f.gloss, f.pattern];
    m.quad(
      [at(p), at(q), at(r), at(s)],
      [0, 1, 0],
      [uv(p), uv(q), uv(r), uv(s)],
      [...f.color, 0],
      light,
    );
  };
  const frame = (f: Finish, a: number, c: number, r: number, w: number) => {
    const i = r - w;
    tile(f, [a - r, c - r], [a + r, c - r], [a + r, c - i], [a - r, c - i]);
    tile(f, [a - r, c + i], [a + r, c + i], [a + r, c + r], [a - r, c + r]);
    tile(f, [a - r, c - i], [a - i, c - i], [a - i, c + i], [a - r, c + i]);
    tile(f, [a + i, c - i], [a + r, c - i], [a + r, c + i], [a + i, c + i]);
  };
  frame(LINE, 0, 0, half, 0.05);
  frame(STRIP, 0, 0, half - 0.07, 0.05);
  for (const s of [-1, 1])
    for (const t of [-1, 1]) {
      frame(STRIP, s * (half - 0.29), t * (half - 0.29), 0.15, 0.035);
      frame(LINE, s * (half - 0.4), t * (half - 0.4), 0.13, 0.03);
    }
  for (let i = 0; i < 8; i += 1) {
    const a = (i * Math.PI) / 4,
      at = (r: number, d: number): P => [
        Math.cos(a + d) * r,
        Math.sin(a + d) * r,
      ];
    const petal = (f: Finish, r0: number, r1: number, w: number) =>
      tile(
        f,
        at(r0, 0),
        at((r0 + r1) * 0.56, -w),
        at(r1, 0),
        at((r0 + r1) * 0.56, w),
      );
    petal(STRIP, 0.03, 0.74, 0.39);
    y0 = 0.001;
    petal(LINE, 0.09, 0.68, 0.33);
    y0 = 0;
  }
}

/** Timber-clad canopy over the counter; menu boards on both long faces. */
function canopyOf(
  b: Builder,
  canopy: NonNullable<HallLook['canopy']>,
  cu: number,
  room: Rect,
  light: RoomLight,
): void {
  const m = b.mesh('core', 'trim'),
    sign = b.mesh('core', 'sign'),
    hall = b.cells.find((c) => c.kind === 'hall')!;
  const cv = (room.v0 + room.v1) / 2,
    [du, dv] = canopy.size.map((s) => s / 2) as [number, number];
  const low = b.floor.base + canopy.height,
    top = hall.y1,
    wood = finish('#6b3d22', 0.3, PATTERN.wood),
    dark = finish('#2a1a12', 0.25, PATTERN.wood);
  const u0 = cu - du,
    u1 = cu + du,
    v0 = cv - dv,
    v1 = cv + dv;
  boxOf(m, u0, u1, low, top, v0, v1, dark, light, 'Y');
  boxOf(
    m,
    u0 - 0.05,
    u1 + 0.05,
    low - 0.05,
    low + 0.04,
    v0 - 0.05,
    v1 + 0.05,
    BLACK,
    light,
  );
  // Upright slats all round.
  const slats = (from: number, to: number, put: (s: number) => void) => {
    const n = Math.round((to - from) / 0.16);
    for (let i = 0; i <= n; i += 1) put(from + ((to - from) * i) / n);
  };
  slats(v0 + 0.05, v1 - 0.05, (v) => {
    boxOf(
      m,
      u0 - 0.03,
      u0,
      low + 0.04,
      top,
      v - 0.045,
      v + 0.045,
      wood,
      light,
      'XyY',
    );
    boxOf(
      m,
      u1,
      u1 + 0.03,
      low + 0.04,
      top,
      v - 0.045,
      v + 0.045,
      wood,
      light,
      'xyY',
    );
  });
  slats(u0 + 0.05, u1 - 0.05, (u) => {
    boxOf(
      m,
      u - 0.045,
      u + 0.045,
      low + 0.04,
      top,
      v0 - 0.03,
      v0,
      wood,
      light,
      'ZyY',
    );
    boxOf(
      m,
      u - 0.045,
      u + 0.045,
      low + 0.04,
      top,
      v1,
      v1 + 0.03,
      wood,
      light,
      'zyY',
    );
  });
  // Underside: boards of the same timber between the black edges, seen from behind the counter.
  const boards = Math.round((u1 - u0) / 0.2),
    wide = (u1 - u0) / boards;
  for (let i = 0; i < boards; i += 1)
    boxOf(
      m,
      u0 + i * wide + 0.004,
      u0 + (i + 1) * wide - 0.004,
      low - 0.062,
      low - 0.05,
      v0,
      v1,
      wood,
      light,
      'Y',
    );
  // A row of small round lamps along each counter front; they only shine, they are no real lights.
  const disc = (u: number, v: number, radius: number, y: number, f: Finish) => {
    const N = 14,
      down: V3 = [0, -1, 0],
      box: V4 = [0, 0, f.gloss, f.pattern],
      info: V4 = [...f.color, 0],
      none: V4 = [0, 0, 0, 0];
    const mid = m.vertex([u, y, v], down, box, info, none, light),
      rim = Array.from({ length: N + 1 }, (_, k) => {
        const a = (k / N) * Math.PI * 2;
        const at: V3 = [u + Math.cos(a) * radius, y, v + Math.sin(a) * radius];
        return m.vertex(at, down, box, info, none, light);
      });
    for (let k = 0; k < N; k += 1) m.triangle(mid, rim[k]!, rim[k + 1]!, false);
  };
  const lamps = Math.floor((v1 - v0 - 0.8) / 0.85);
  for (let i = 0; i <= lamps; i += 1)
    for (const u of [u0 + 0.4, u1 - 0.4]) {
      const v = cv + (i - lamps / 2) * 0.85;
      disc(u, v, 0.085, low - 0.064, WHITE);
      disc(u, v, 0.066, low - 0.067, LAMP);
    }
  // Four boards and the name on each side; readable from where people queue.
  const board = (dir: 1 | -1, v: number, w: number, h: number, id: string) => {
    const p = b.sheet.places.get(id);
    if (!p) return;
    const u = dir > 0 ? u1 + 0.075 : u0 - 0.075,
      mid = (low + top) / 2 + 0.01;
    boxOf(
      m,
      Math.min(u, u - dir * 0.05),
      Math.max(u, u - dir * 0.05),
      mid - h / 2 - 0.02,
      mid + h / 2 + 0.02,
      v - w / 2 - 0.02,
      v + w / 2 + 0.02,
      BLACK,
      light,
    );
    // Left to right for somebody facing the board.
    const l = v + (dir * w) / 2,
      r = v - (dir * w) / 2,
      x = u + dir * 0.004;
    sign.quad(
      [
        [x, mid - h / 2, l],
        [x, mid - h / 2, r],
        [x, mid + h / 2, r],
        [x, mid + h / 2, l],
      ],
      [dir, 0, 0],
      [
        [p.u0, p.v0, 0, 0],
        [p.u1, p.v0, 0, 0],
        [p.u1, p.v1, 0, 0],
        [p.u0, p.v1, 0, 0],
      ],
      [1, 0, 0, 0],
      light,
    );
  };
  for (const dir of [1, -1] as const) {
    board(dir, cv, 2.9, 0.5, 'menu:name');
    [-4.6, -2.65, 2.65, 4.6].forEach((o, i) =>
      board(dir, cv + o, 1.7, 0.56, `menu:${i}`),
    );
  }
}

/** Round plaster rosette with a chain, over the middle of each atrium opening. */
export function rosettesOf(b: Builder): void {
  const m = b.mesh('core', 'trim'),
    hall = b.cells.find((c) => c.kind === 'hall')!,
    light = b.lights.get(hall)!,
    y = hall.y1;
  for (const { rect: r } of mine(b, b.layout.voids)) {
    const cu = (r.u0 + r.u1) / 2,
      cv = (r.v0 + r.v1) / 2,
      N = 40;
    const p = (i: number, rad: number, h: number): V3 => [
      cu + Math.cos((i / N) * Math.PI * 2) * rad,
      y - h,
      cv + Math.sin((i / N) * Math.PI * 2) * rad,
    ];
    const info: V4 = [...WHITE.color, 0],
      box: V4 = [0, 0, 0.06, 0];
    for (let i = 0; i < N; i += 1) {
      const a = ((i + 0.5) / N) * Math.PI * 2,
        out: V3 = [Math.cos(a), 0, Math.sin(a)],
        inn: V3 = [-out[0], 0, -out[2]];
      for (const [r0, r1, h] of [
        [0.72, 0.95, 0.09],
        [0.42, 0.52, 0.05],
      ] as const) {
        m.quad(
          [p(i, r0, h), p(i + 1, r0, h), p(i + 1, r1, h), p(i, r1, h)],
          [0, -1, 0],
          [box, box, box, box],
          info,
          light,
        );
        m.quad(
          [p(i, r1, h), p(i + 1, r1, h), p(i + 1, r1, 0), p(i, r1, 0)],
          out,
          [box, box, box, box],
          info,
          light,
        );
        m.quad(
          [p(i, r0, h), p(i + 1, r0, h), p(i + 1, r0, 0), p(i, r0, 0)],
          inn,
          [box, box, box, box],
          info,
          light,
        );
      }
    }
    barOf(
      m,
      [cu, y, cv],
      [cu + 0.001, y - 2.1, cv + 0.001],
      0.02,
      0.02,
      CHAIN,
      light,
    );
    boxOf(
      m,
      cu - 0.05,
      cu + 0.05,
      y - 2.2,
      y - 2.1,
      cv - 0.05,
      cv + 0.05,
      CHAIN,
      light,
    );
  }
}

/** Half height of an arch between two posts: q = 0 at the post, 1 in the middle. */
const ogee = (q: number) => 0.7 * Math.sqrt(1 - (1 - q) ** 2) + 0.3 * q ** 3;

/** Carved wooden balcony with arches (jharokha) that stands out into the biggest atrium opening. */
export function balconyOf(b: Builder): void {
  const list = mine(b, b.layout.voids)
    .map((v) => v.rect)
    .sort(
      (p, q) => (q.v1 - q.v0) * (q.u1 - q.u0) - (p.v1 - p.v0) * (p.u1 - p.u0),
    );
  const r = list[0],
    hall = b.cells.find((c) => c.kind === 'hall')!;
  if (!r) return;
  const light = b.lights.get(hall)!,
    m = b.mesh('core', 'trim'),
    wall = b.mesh('core', 'wall'),
    y = b.floor.base,
    wood = finish('#3b1c10', 0.5, PATTERN.wood);
  // On the gallery side, which faces into the hall.
  const { interior } = b.layout,
    dir = r.u0 - interior.u0 > interior.u1 - r.u1 ? 1 : -1,
    u = dir > 0 ? r.u0 : r.u1,
    cv = (r.v0 + r.v1) / 2,
    half = 2.7,
    bay = 1.75,
    out = 0.95;
  const plan: [number, number][] = [
    [u, cv - half],
    [u + dir * out, cv - bay],
    [u + dir * out, cv + bay],
    [u, cv + half],
  ];
  // White floor tray with a slanted underside and the blue tile band.
  const inset = 0.42,
    lowPlan: [number, number][] = [
      [u, cv - half + inset],
      [u + dir * (out - inset), cv - bay + inset * 0.4],
      [u + dir * (out - inset), cv + bay - inset * 0.4],
      [u, cv + half - inset],
    ];
  const plaster: V4 = [...WHITE.color, 0],
    flat: V4 = [0, 0, 0.08, 0];
  const n3 = (p: [number, number], q: [number, number], down: number): V3 => {
    const dx = q[1] - p[1],
      dz = -(q[0] - p[0]),
      L = Math.hypot(dx, dz) || 1,
      s = dx * dir >= 0 ? 1 : -1;
    const v: V3 = [(dx / L) * s, -down, (dz / L) * s],
      k = Math.hypot(...v);
    return [v[0] / k, v[1] / k, v[2] / k];
  };
  for (let i = 0; i < 3; i += 1) {
    const p = plan[i]!,
      q = plan[i + 1]!,
      a = lowPlan[i]!,
      c = lowPlan[i + 1]!,
      L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    m.quad(
      [
        [p[0], y - 0.12, p[1]],
        [q[0], y - 0.12, q[1]],
        [q[0], y + 0.06, q[1]],
        [p[0], y + 0.06, p[1]],
      ],
      n3(p, q, 0),
      [flat, flat, flat, flat],
      plaster,
      light,
    );
    m.quad(
      [
        [a[0], y - 0.42, a[1]],
        [c[0], y - 0.42, c[1]],
        [q[0], y - 0.12, q[1]],
        [p[0], y - 0.12, p[1]],
      ],
      n3(p, q, 0.9),
      [flat, flat, flat, flat],
      plaster,
      light,
    );
    wall.quad(
      [
        [p[0] + dir * 0.012, y - 0.1, p[1]],
        [q[0] + dir * 0.012, y - 0.1, q[1]],
        [q[0] + dir * 0.012, y + 0.04, q[1]],
        [p[0] + dir * 0.012, y + 0.04, p[1]],
      ],
      n3(p, q, 0),
      [
        [0, 0, L, 0.14],
        [L, 0, L, 0.14],
        [L, 0.14, L, 0.14],
        [0, 0.14, L, 0.14],
      ],
      [FRIEZE, 0, 0, 0],
      light,
      [1, 0, 0, 0],
    );
  }
  m.quad(
    [
      [lowPlan[0]![0], y - 0.42, lowPlan[0]![1]],
      [lowPlan[1]![0], y - 0.42, lowPlan[1]![1]],
      [lowPlan[2]![0], y - 0.42, lowPlan[2]![1]],
      [lowPlan[3]![0], y - 0.42, lowPlan[3]![1]],
    ],
    [0, -1, 0],
    [flat, flat, flat, flat],
    plaster,
    light,
  );
  m.quad(
    [
      [plan[0]![0], y + 0.06, plan[0]![1]],
      [plan[1]![0], y + 0.06, plan[1]![1]],
      [plan[2]![0], y + 0.06, plan[2]![1]],
      [plan[3]![0], y + 0.06, plan[3]![1]],
    ],
    [0, 1, 0],
    [flat, flat, flat, flat],
    [...wood.color, 0],
    light,
  );

  // Posts at the corners and between the three front arches.
  const posts: [number, number][] = [
    plan[0]!,
    plan[1]!,
    [plan[1]![0], cv - bay / 3],
    [plan[1]![0], cv + bay / 3],
    plan[2]!,
    plan[3]!,
  ];
  const foot = y + 0.06,
    rail = foot + 0.95,
    spring = foot + 1.72,
    crown = 0.42,
    head = foot + 2.24;
  const face = (p: V3, q: V3, s: V3, t: V3, n: V3) => {
    const uv = (c: V3): V4 => [c[1], c[0] + c[2], 0.45, PATTERN.wood];
    m.quad(
      [p, q, s, t],
      n,
      [uv(p), uv(q), uv(s), uv(t)],
      [...wood.color, 0],
      light,
    );
    m.quad(
      [p, q, s, t],
      [-n[0], 0, -n[2]],
      [uv(p), uv(q), uv(s), uv(t)],
      [...wood.color, 0],
      light,
    );
  };
  posts.forEach(([pu, pv]) => {
    boxOf(
      m,
      pu - 0.05,
      pu + 0.05,
      foot,
      rail + 0.06,
      pv - 0.05,
      pv + 0.05,
      wood,
      light,
      'y',
    );
    boxOf(
      m,
      pu - 0.032,
      pu + 0.032,
      rail,
      spring,
      pv - 0.032,
      pv + 0.032,
      wood,
      light,
      'yY',
    );
    boxOf(
      m,
      pu - 0.055,
      pu + 0.055,
      spring - 0.1,
      spring,
      pv - 0.055,
      pv + 0.055,
      wood,
      light,
    );
    // Small finial over each post.
    boxOf(
      m,
      pu - 0.045,
      pu + 0.045,
      head,
      head + 0.16,
      pv - 0.045,
      pv + 0.045,
      wood,
      light,
      'y',
    );
    boxOf(
      m,
      pu - 0.022,
      pu + 0.022,
      head + 0.16,
      head + 0.27,
      pv - 0.022,
      pv + 0.022,
      wood,
      light,
      'y',
    );
  });
  for (let i = 0; i + 1 < posts.length; i += 1) {
    const p = posts[i]!,
      q = posts[i + 1]!,
      L = Math.hypot(q[0] - p[0], q[1] - p[1]),
      n = n3(p, q, 0);
    const at = (t: number, h: number): V3 => [
      p[0] + (q[0] - p[0]) * t,
      h,
      p[1] + (q[1] - p[1]) * t,
    ];
    barOf(m, at(0, rail), at(1, rail), 0.09, 0.06, wood, light);
    barOf(m, at(0, foot + 0.34), at(1, foot + 0.34), 0.05, 0.05, wood, light);
    barOf(m, at(0, head), at(1, head), 0.12, 0.07, wood, light);
    // Solid carved panel below, turned posts above it.
    face(at(0, foot), at(1, foot), at(1, foot + 0.33), at(0, foot + 0.33), n);
    const posts2 = Math.max(2, Math.round(L / 0.13));
    for (let k = 1; k < posts2; k += 1) {
      const c = at(k / posts2, foot + 0.36);
      b.baluster(c[0], c[1], c[2], rail - foot - 0.38, light);
    }
    // Arch: wood between the curve and the head rail, then a pointed crest.
    const N = 12,
      edge = 0.04 / L;
    const curve = (t: number) => spring + crown * ogee(1 - Math.abs(2 * t - 1));
    const crest = (t: number) =>
      head +
      0.03 +
      0.3 * Math.max(0, 1 - Math.abs(2 * t - 1) * 1.25) ** 1.5 +
      0.035 * Math.abs(Math.sin(t * Math.PI * 6));
    for (let k = 0; k < N; k += 1) {
      const t0 = edge + ((1 - 2 * edge) * k) / N,
        t1 = edge + ((1 - 2 * edge) * (k + 1)) / N;
      face(at(t0, curve(t0)), at(t1, curve(t1)), at(t1, head), at(t0, head), n);
      face(at(t0, head), at(t1, head), at(t1, crest(t1)), at(t0, crest(t0)), n);
    }
  }
}
