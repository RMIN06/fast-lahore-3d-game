import {
  CURVE_DECK,
  CURVE_RAIL,
  curveAt,
  curveHeight,
  curveSide,
  curveStep,
} from '../systems/curved-stair';
import { closedPart } from '../systems/corridor-wells';
import { WIDE_STEPS } from '../systems/grand-stair';
import type { Flight, GrandStair, Rail } from '../systems/grand-stair';
import { RAIL_HEIGHT } from '../systems/interior';
import type { InteriorLayout, Rect } from '../systems/interior';
import type { Builder } from './rooms-build';
import type { RoomLight } from './rooms-light';
import { lightIndex, wallIndex } from './rooms-materials';
import { ballOf, barOf, boxOf, finish, PATTERN, tubeOf } from './rooms-mesh';
import type { Finish, LightSource, V3, V4 } from './rooms-mesh';
import { cellAt } from './rooms-plan';
import type { Cell, Side } from './rooms-plan';
import { ROOM_STYLES } from './rooms-style';
import { shade } from './rooms-structure';

/**
 * Handrails, and the stair of a two-storey entrance hall: pale steps, landing, the gallery
 * round the hall and the dark balustrade along all of it. Every size comes from
 * `layout.grand`, which also makes the colliders. Main thread only.
 *
 * @example
 * if (cell.kind === 'hall' && b.layout.grand) stairHallOf(b, cell);
 */
const WHITE_SIDE = finish('#ece8de', 0.08);
const STONE = finish('#cfc6b4', 0.55, PATTERN.stone),
  TREAD = finish('#dccdb2', 0.6, PATTERN.stone),
  RISER = finish('#c3b396', 0.4, PATTERN.stone),
  NOSING = finish('#8d7c66', 0.45, PATTERN.stone),
  PEACH = finish('#c99f78', 0.12),
  SPOT = finish('#fff1da', 0, PATTERN.glow),
  STEEL = finish('#b9bcbf', 1, PATTERN.metal);
/** Kerb under the balustrade of the gallery, and how far its front hangs down. */
const KERB = 0.1,
  APRON = 0.5;
/** Rail over the kerb of the gallery and over the steps. */
const LEVEL_RAIL = 0.96,
  SLOPE_RAIL = 0.95;
const POSTS = 0.157;

/** Square end post with a cap. */
export function newel(
  b: Builder,
  u: number,
  v: number,
  y: number,
  h: number,
  light: LightSource,
): void {
  const m = b.mesh('core', 'trim'),
    w = 0.055;
  boxOf(m, u - w, u + w, y, y + h, v - w, v + w, b.wood, light, 'y');
  boxOf(
    m,
    u - w - 0.018,
    u + w + 0.018,
    y + h,
    y + h + 0.03,
    v - w - 0.018,
    v + w + 0.018,
    b.wood,
    light,
  );
  boxOf(
    m,
    u - w * 0.8,
    u + w * 0.8,
    y + h + 0.03,
    y + h + 0.09,
    v - w * 0.8,
    v + w * 0.8,
    b.wood,
    light,
    'y',
  );
}

/** Level balustrade between two points. */
export function balustrade(
  b: Builder,
  a: [number, number],
  z: [number, number],
  y: number,
  light: RoomLight,
  height = RAIL_HEIGHT,
): void {
  const L = Math.hypot(z[0] - a[0], z[1] - a[1]);
  if (L < 0.3) return;
  const m = b.mesh('core', 'trim'),
    at = (t: number, h: number): V3 => [
      a[0] + (z[0] - a[0]) * t,
      y + h,
      a[1] + (z[1] - a[1]) * t,
    ];
  barOf(
    m,
    at(0, height - 0.03),
    at(1, height - 0.03),
    0.085,
    0.06,
    b.wood,
    light,
  );
  barOf(m, at(0, 0.11), at(1, 0.11), 0.06, 0.05, b.wood, light);
  barOf(m, at(0, 0.03), at(1, 0.03), 0.16, 0.06, STONE, light);
  // Short pieces make a round end: no end posts between them.
  const posts = Math.max(1, Math.round(L / 3.2));
  for (let i = 0; i <= posts && L > 0.8; i += 1) {
    const p = at(i / posts, 0);
    newel(b, p[0], p[2], y, height + 0.02, light);
  }
  const n = Math.round(L / POSTS);
  for (let i = 1; i < n; i += 1) {
    if (
      L > 0.8 &&
      (Math.abs(((i / n) * posts) % 1) * (L / posts) < 0.1 ||
        (1 - (((i / n) * posts) % 1)) * (L / posts) < 0.1)
    )
      continue;
    const p = at(i / n, 0.13);
    b.baluster(p[0], p[1], p[2], height - 0.19, light);
  }
}

/**
 * Stainless steel rail: a round hand rail and four thin bars between round posts with ball
 * tops. `a` and `z` lie on the floor or on the foot line of the steps.
 */
export function steelRail(
  b: Builder,
  a: V3,
  z: V3,
  light: RoomLight,
  height = RAIL_HEIGHT,
): void {
  const L = Math.hypot(z[0] - a[0], z[2] - a[2]);
  if (L < 0.3) return;
  const m = b.mesh('core', 'trim'),
    at = (t: number, h: number): V3 => [
      a[0] + (z[0] - a[0]) * t,
      a[1] + (z[1] - a[1]) * t + h,
      a[2] + (z[2] - a[2]) * t,
    ];
  tubeOf(m, at(0, height), at(1, height), 0.025, STEEL, light);
  for (const q of [0.2, 0.4, 0.6, 0.8])
    tubeOf(m, at(0, q * height), at(1, q * height), 0.008, STEEL, light, 5);
  const posts = Math.max(1, Math.round(L / 1.2));
  for (let i = 0; i <= posts; i += 1) {
    const end = i === 0 || i === posts;
    // Posts reach a little into the step or floor below them.
    tubeOf(
      m,
      at(i / posts, -0.1),
      at(i / posts, height + (end ? 0.05 : 0)),
      0.02,
      STEEL,
      light,
    );
    if (end) ballOf(m, at(i / posts, height + 0.075), 0.036, STEEL, light);
  }
}

/**
 * Steel hand rail between `a` and `z`, on brackets from the wall `gap` metres beside it.
 * Both ends turn back into the wall, and everything that meets the wall has a plate there.
 */
export function steelWallRail(
  b: Builder,
  a: V3,
  z: V3,
  gap: number,
  light: RoomLight,
): void {
  const m = b.mesh('core', 'trim'),
    n = Math.max(1, Math.round(Math.abs(z[0] - a[0]) / 1.1)),
    // Stops just before the wall face, so nothing shows on the wall's other side.
    wall = a[2] + gap - Math.sign(gap) * 0.003,
    front = wall - Math.sign(gap) * 0.008;
  const plate = (x: number, y: number, half: number) =>
    boxOf(
      m,
      x - half,
      x + half,
      y - half,
      y + half,
      Math.min(wall, front),
      Math.max(wall, front),
      STEEL,
      light,
    );
  tubeOf(m, a, z, 0.022, STEEL, light);
  for (const end of [a, z]) {
    ballOf(m, end, 0.022, STEEL, light);
    tubeOf(m, end, [end[0], end[1], wall], 0.022, STEEL, light);
    plate(end[0], end[1], 0.038);
  }
  for (let i = 1; i < n; i += 1) {
    const x = a[0] + ((z[0] - a[0]) * i) / n,
      y = a[1] + ((z[1] - a[1]) * i) / n,
      foot = y - 0.075;
    tubeOf(m, [x, y - 0.01, a[2]], [x, foot, a[2]], 0.009, STEEL, light, 6);
    tubeOf(m, [x, foot, a[2]], [x, foot, wall], 0.009, STEEL, light, 6);
    plate(x, foot, 0.032);
  }
}

/** Polished black treads and risers (owner's photos of 1 January). */
const BLACK_STONE = finish('#17181a', 0.75);

/** Curved stair with black steps, turned wooden posts on both sides (`layout.curve`). */
export function curvedStairOf(b: Builder, light: RoomLight): void {
  const c = b.layout.curve!,
    m = b.mesh('core', 'trim'),
    half = c.spec.width / 2,
    { tread, risers } = c.spec,
    rise = (c.y1 - c.y0) / risers,
    { marble } = c.spec,
    plaster = marble ? WHITE_SIDE : PEACH,
    edge = marble ? WHITE_SIDE : b.wood;
  const at = (s: number, w: number, y: number): V3 => {
    const [u, v] = curveAt(c, s, w);
    return [u, y, v];
  };
  /** Backwards along the stair, towards who comes up, at `s`. */
  const back = (s: number): V3 => {
    const [x, z] = curveSide(c, s);
    return [-z, 0, x];
  };
  const under = CURVE_DECK * Math.hypot(1, (c.y1 - c.y0) / c.length);
  for (let i = 1; i <= risers; i += 1) {
    const a = (i - 0.5) * tread,
      z = i === risers ? c.length : a + tread,
      nose = a - 0.025,
      y = c.y0 + i * rise,
      face = back(a);
    const strip = (w0: number, w1: number, lift: number) => {
      plate(
        m,
        [
          at(nose, w0, y + lift),
          at(nose, w1, y + lift),
          at(z, w1, y + lift),
          at(z, w0, y + lift),
        ],
        [0, 1, 0],
        marble ? TREAD : BLACK_STONE,
        light,
      );
      plate(
        m,
        [
          at(nose - lift, w0, y - rise),
          at(nose - lift, w1, y - rise),
          at(nose - lift, w1, y + lift),
          at(nose - lift, w0, y + lift),
        ],
        face,
        marble ? RISER : BLACK_STONE,
        light,
      );
    };
    strip(-half, half, 0);
  }
  // Side boards, the walls under the low part and the plaster under the rest.
  const n = Math.round(c.length / (tread / 2)),
    /** The walls end at a cut, so that they meet the plaster without a gap. */
    closed = (Math.round((c.closed / c.length) * n) * c.length) / n;
  const cuts = Array.from({ length: n + 1 }, (_, i) => (c.length * i) / n);
  const top = (s: number) => curveHeight(c, s) + rise * 0.5 + 0.05,
    low = (s: number) => curveHeight(c, s) - under;
  for (let i = 0; i < n; i += 1) {
    const a = cuts[i]!,
      z = cuts[i + 1]!,
      mid = (a + z) / 2,
      [x, k] = curveSide(c, mid),
      walled = mid < closed;
    for (const s of [-1, 1] as const) {
      const w = s * (half + 0.012),
        out: V3 = [x * s, 0, k * s];
      const face = (
        y0: (s: number) => number,
        y1: (s: number) => number,
        f: Finish,
        across = w,
        normal = out,
      ) =>
        plate(
          m,
          [
            at(a, across, y0(a)),
            at(z, across, y0(z)),
            at(z, across, y1(z)),
            at(a, across, y1(a)),
          ],
          normal,
          f,
          light,
        );
      const board = (q: number) => Math.max(c.y0, low(q));
      face(board, top, edge);
      face(curveHeight.bind(undefined, c), top, edge, w - s * 0.05, [
        -out[0],
        0,
        -out[2],
      ]);
      plate(
        m,
        [
          at(a, w, top(a)),
          at(z, w, top(z)),
          at(z, w - s * 0.05, top(z)),
          at(a, w - s * 0.05, top(a)),
        ],
        [0, 1, 0],
        edge,
        light,
      );
      // It goes a little up behind the board.
      if (walled && low(z) > c.y0)
        face(
          () => c.y0,
          (q) => board(q) + 0.03,
          plaster,
          s * half,
        );
    }
    if (!walled)
      plate(
        m,
        [
          at(a, -half - 0.012, low(a)),
          at(a, half + 0.012, low(a)),
          at(z, half + 0.012, low(z)),
          at(z, -half - 0.012, low(z)),
        ],
        [0, -1, 0],
        plaster,
        light,
      );
  }
  if (closed < c.length) {
    const to = back(closed);
    plate(
      m,
      [
        at(closed, -half, c.y0),
        at(closed, half, c.y0),
        at(closed, half, low(closed) + 0.03),
        at(closed, -half, low(closed) + 0.03),
      ],
      [-to[0], 0, -to[2]],
      plaster,
      light,
    );
  }
  // Hand rails on turned posts.
  const h = CURVE_RAIL - 0.08;
  for (const w of [-half + 0.05, half - 0.05]) {
    const rail = (s: number) => at(s, w, curveHeight(c, s) + h);
    const from = 0.12,
      to = c.length - 0.06;
    for (let i = 0; i < n; i += 1)
      barOf(
        m,
        rail(from + ((to - from) * i) / n),
        rail(from + ((to - from) * (i + 1)) / n),
        0.085,
        0.065,
        b.wood,
        light,
      );
    for (const s of [from, to]) {
      const foot = curveStep(c, s),
        p = at(s, w, foot);
      newel(b, p[0], p[2], foot, curveHeight(c, s) + h + 0.08 - foot, light);
    }
    // As many posts as the outer side needs.
    const posts = Math.round(c.length / POSTS);
    for (let i = 1; i < posts; i += 1) {
      const s = from + ((to - from) * i) / posts,
        foot = curveStep(c, s),
        p = at(s, w, foot);
      b.baluster(p[0], foot, p[2], curveHeight(c, s) + h - 0.03 - foot, light);
    }
  }
}

/** Distance from the wall behind the stairs to the front of the gallery over them. */
export function clockSpot(layout: InteriorLayout, side: Side): number {
  const { grand } = layout;
  if (!grand || grand.side !== side.name)
    throw new Error(
      `data/details/interiors.json: the clock of block ${layout.buildingId} needs the gallery over its stair`,
    );
  return Math.abs(edgeOf(grand) - side.at) + 0.012;
}
/** Front edge (v) of the gallery over the stair. */
const edgeOf = (g: GrandStair) => g.openings[0][g.side];

/** Points of one flight: `x` along its foot line, `w` to the side, `y` height. */
class Run {
  readonly length: number;
  readonly slope: number;
  readonly tread: number;
  readonly rise: number;
  readonly e: readonly [number, number];
  readonly half: number;
  constructor(readonly f: Flight) {
    const du = f.to[0] - f.from[0],
      dv = f.to[1] - f.from[1];
    this.length = Math.hypot(du, dv);
    this.e = [du / this.length, dv / this.length];
    this.slope = (f.y1 - f.y0) / this.length;
    this.tread = this.length / f.risers;
    this.rise = (f.y1 - f.y0) / f.risers;
    this.half = f.width / 2;
  }
  at(x: number, w: number, y: number): V3 {
    const [a, b] = this.e;
    return [this.f.from[0] + a * x - b * w, y, this.f.from[1] + b * x + a * w];
  }
  /** Direction with `x` along the flight and `w` to the side. */
  dir(x: number, w: number, y = 0): V3 {
    const [a, b] = this.e;
    return [a * x - b * w, y, b * x + a * w];
  }
  /** Walking height over the slope. */
  y(x: number): number {
    return this.f.y0 + this.slope * x;
  }
  /** Top of the step under `x`; a step's middle lies on the slope. */
  step(x: number): number {
    const i = Math.floor(x / this.tread + 0.5);
    return this.f.y0 + Math.min(this.f.risers, Math.max(0, i)) * this.rise;
  }
}
type Mesh = ReturnType<Builder['mesh']>;

/** A flat four-cornered piece of plain material. */
function plate(
  m: Mesh,
  corners: readonly [V3, V3, V3, V3],
  n: V3,
  f: Finish,
  light: LightSource,
): void {
  const flat = Math.abs(n[1]) > 0.7;
  const uv = (p: V3): V4 =>
    flat
      ? [p[0], p[2], f.gloss, f.pattern]
      : [p[0] + p[2], p[1], f.gloss, f.pattern];
  const [a, b, c, d] = corners;
  m.quad([a, b, c, d], n, [uv(a), uv(b), uv(c), uv(d)], [...f.color, 0], light);
}
/** The same split into pieces, so the light can change across it. */
function sheet(
  m: Mesh,
  o: V3,
  ea: V3,
  eb: V3,
  n: V3,
  f: Finish,
  light: LightSource,
): void {
  m.grid(
    o,
    ea,
    eb,
    n,
    0.9,
    (a, b) => [
      a * Math.hypot(...ea),
      b * Math.hypot(...eb),
      f.gloss,
      f.pattern,
    ],
    [...f.color, 0],
    [0, 0, 0, 0],
    light,
  );
}

/** Steps `first`..top of a flight with their sides, and the plaster under them. */
function flightOf(
  b: Builder,
  r: Run,
  thickness: number,
  sides: readonly (1 | -1)[],
  first: number,
  closed: number,
  white: Finish,
  light: RoomLight,
): void {
  const m = b.mesh('core', 'trim'),
    { half: w, tread: t, rise, f } = r;
  const drop = thickness * Math.hypot(1, r.slope);
  /** Lower edge of the flight; walled down to the floor for the first `closed` metres. */
  const low = (x: number) => (x < closed ? f.y0 : r.y(x) - drop);
  for (let i = first; i <= f.risers; i += 1) {
    const x0 = (i - 0.5) * t,
      x1 = i === f.risers ? r.length : x0 + t,
      y = f.y0 + i * rise;
    plate(
      m,
      [
        r.at(x0, -w, y - rise),
        r.at(x0, w, y - rise),
        r.at(x0, w, y),
        r.at(x0, -w, y),
      ],
      r.dir(-1, 0),
      RISER,
      light,
    );
    plate(
      m,
      [
        r.at(x0 - 0.025, -w, y),
        r.at(x0 - 0.025, w, y),
        r.at(x1, w, y),
        r.at(x1, -w, y),
      ],
      [0, 1, 0],
      TREAD,
      light,
    );
    // Rounded front edge, a little darker than the step.
    plate(
      m,
      [
        r.at(x0 - 0.025, -w, y - 0.03),
        r.at(x0 - 0.025, w, y - 0.03),
        r.at(x0 - 0.025, w, y),
        r.at(x0 - 0.025, -w, y),
      ],
      r.dir(-1, 0),
      NOSING,
      light,
    );
    for (const s of sides) {
      // A step that crosses the end of the walled part is split there.
      const cuts = [x0, ...(closed > x0 && closed < x1 ? [closed] : []), x1];
      for (let k = 0; k + 1 < cuts.length; k += 1) {
        const a = cuts[k]!,
          z = cuts[k + 1]!,
          walled = (a + z) / 2 < closed;
        plate(
          m,
          [
            r.at(a, s * w, walled ? f.y0 : low(a + 1e-4)),
            r.at(z, s * w, walled ? f.y0 : low(z + 1e-4)),
            r.at(z, s * w, y),
            r.at(a, s * w, y),
          ],
          r.dir(0, s),
          white,
          light,
        );
      }
    }
  }
  const run = r.length - closed;
  if (run > 0.05)
    sheet(
      m,
      r.at(closed, -w, r.y(closed) - drop),
      [r.e[0] * run, r.slope * run, r.e[1] * run],
      r.dir(0, 2 * w),
      [r.e[0] * 0.48, -0.88, r.e[1] * 0.48],
      white,
      light,
    );
}

/** The two bottom steps: wider than the flight, with round ends. */
function wideSteps(b: Builder, r: Run, light: RoomLight): void {
  const m = b.mesh('core', 'trim');
  WIDE_STEPS.forEach((extra, i) => {
    const y0 = r.f.y0,
      y1 = y0 + (i + 1) * r.rise,
      x0 = (i + 0.5) * r.tread,
      x1 = 2.6 * r.tread,
      w = r.half + extra;
    const round = Math.min(0.3, extra + 0.08),
      N = 6;
    const rim: [number, number][] = [[x1, -w]];
    for (const s of [-1, 1])
      for (let k = 0; k <= N; k += 1) {
        const a = ((s < 0 ? k : N - k) / N) * (Math.PI / 2);
        rim.push([
          x0 + round * (1 - Math.sin(a)),
          s * (w - round * (1 - Math.cos(a))),
        ]);
      }
    rim.push([x1, w]);
    const mid = r.at((x0 + x1) / 2, 0, y1),
      info: V4 = [...TREAD.color, 0];
    const top = (p: V3) =>
      m.vertex(
        p,
        [0, 1, 0],
        [p[0], p[2], TREAD.gloss, TREAD.pattern],
        info,
        [0, 0, 0, 0],
        light,
      );
    const hub = top(mid);
    for (let k = 0; k + 1 < rim.length; k += 1) {
      const [xa, wa] = rim[k]!,
        [xb, wb] = rim[k + 1]!;
      const a = r.at(xa, wa, y1),
        z = r.at(xb, wb, y1);
      const ea = [a[0] - mid[0], a[2] - mid[2]],
        eb = [z[0] - mid[0], z[2] - mid[2]];
      m.triangle(hub, top(a), top(z), ea[1]! * eb[0]! - ea[0]! * eb[1]! < 0);
      const n = r.dir(-(wb - wa), xb - xa),
        L = Math.hypot(n[0], n[2]) || 1,
        out: V3 = [n[0] / L, 0, n[2] / L];
      for (const [lo, hi, f] of [
        [i ? y1 - r.rise : y0, y1 - 0.03, RISER],
        [y1 - 0.03, y1, NOSING],
      ] as const)
        plate(
          m,
          [
            r.at(xa, wa, lo),
            r.at(xb, wb, lo),
            r.at(xb, wb, hi),
            r.at(xa, wa, hi),
          ],
          out,
          f,
          light,
        );
    }
  });
}

/** Sloping rail with a pale top on turned posts, along one side of a flight. */
function slopeRail(b: Builder, r: Run, rail: Rail, light: RoomLight): void {
  const m = b.mesh('core', 'trim');
  const along = (p: readonly [number, number]) =>
    (p[0] - r.f.from[0]) * r.e[0] + (p[1] - r.f.from[1]) * r.e[1];
  const across =
    -(rail.from[0] - r.f.from[0]) * r.e[1] +
    (rail.from[1] - r.f.from[1]) * r.e[0];
  const x0 = along(rail.from) + 0.12,
    x1 = along(rail.to) - 0.02;
  const at = (x: number, h: number) => r.at(x, across, r.y(x) + h);
  barOf(m, at(x0, SLOPE_RAIL), at(x1, SLOPE_RAIL), 0.085, 0.065, b.wood, light);
  barOf(
    m,
    at(x0, SLOPE_RAIL + 0.038),
    at(x1, SLOPE_RAIL + 0.038),
    0.06,
    0.012,
    STONE,
    light,
  );
  for (const x of [x0, x1]) {
    const foot = r.step(x),
      p = r.at(x, across, foot);
    newel(b, p[0], p[2], foot, r.y(x) + SLOPE_RAIL + 0.08 - foot, light);
  }
  const n = Math.round((x1 - x0) / (r.tread / 2));
  for (let i = 1; i < n; i += 1) {
    const x = x0 + ((x1 - x0) * i) / n,
      foot = r.step(x),
      p = r.at(x, across, foot);
    b.baluster(p[0], foot, p[2], r.y(x) + SLOPE_RAIL - 0.03 - foot, light);
  }
}

/** Flights in the middle of a wide corridor, drawn with the floor they start from. */
export function middleStairsOf(b: Builder): void {
  const white = finish('#e9e4d8', 0.08);
  for (const f of b.layout.middle ?? []) {
    if (Math.abs(f.y0 - b.floor.base) > 0.01) continue;
    const u = (f.from[0] + f.to[0]) / 2,
      cell = cellAt(b.cells, u, f.from[1])!,
      light = b.lights.get(cell)!,
      r = new Run(f),
      closed = closedPart(f);
    flightOf(b, r, 0.2, [-1, 1], 1, closed, white, light);
    // The walled part ends in a wall across.
    const m = b.mesh('core', 'trim');
    plate(
      m,
      [
        r.at(closed, -r.half, f.y0),
        r.at(closed, r.half, f.y0),
        r.at(closed, r.half, r.y(closed) - 0.2),
        r.at(closed, -r.half, r.y(closed) - 0.2),
      ],
      r.dir(1, 0),
      white,
      light,
    );
    for (const s of [-1, 1]) {
      const v = f.from[1] + s * (r.half - 0.05);
      slopeRail(
        b,
        r,
        { from: [f.from[0], v], to: [f.to[0], v], y0: f.y0, y1: f.y1 },
        light,
      );
    }
  }
}

/** The whole stair, gallery and balustrade of a two-storey hall. */
export function stairHallOf(b: Builder, c: Cell): void {
  const g = b.layout.grand!,
    light = b.lights.get(c)!,
    m = b.mesh('core', 'trim'),
    r = c.rect;
  const white = finish(ROOM_STYLES.walls[c.style.wall]!.upper, 0.08);
  const inside = (q: Rect): Rect => ({
    u0: Math.max(q.u0, r.u0),
    u1: Math.min(q.u1, r.u1),
    v0: Math.max(q.v0, r.v0),
    v1: Math.min(q.v1, r.v1),
  });
  deckOf(b, c, g, g.decks.map(inside), white, light);

  // Flights: the straight one is walled up as far as nobody can walk under it.
  const runs = g.flights.map((f) => new Run(f)),
    main = runs[0]!;
  const closed = Math.abs(g.closedTo - g.flights[0].from[1]);
  flightOf(b, main, g.thickness, [-1, 1], 3, closed, white, light);
  wideSteps(b, main, light);
  runs.slice(1).forEach((run) => {
    // Only the side towards the hall is free; the other one touches the wall.
    const free = run.e[0] * g.inward > 0 ? 1 : -1;
    flightOf(b, run, g.thickness, [free], 1, 0, white, light);
  });

  // Landing: pale stone, a plain front edge and a peach wall behind it.
  const q = inside(g.landing.rect),
    y = g.landing.top;
  sheet(
    m,
    [q.u0, y, q.v0],
    [q.u1 - q.u0, 0, 0],
    [0, 0, q.v1 - q.v0],
    [0, 1, 0],
    TREAD,
    light,
  );
  boxOf(
    m,
    q.u0,
    q.u1,
    y - g.thickness,
    y - 0.001,
    q.v0,
    q.v1,
    white,
    light,
    'Y',
  );
  const wall = r[g.side],
    [p0, p1] = [wall, wall + g.inward * 0.012].sort((a, z) => a - z);
  const band =
    y +
    ROOM_STYLES.windows[
      ROOM_STYLES.stairs[b.layout.buildingId]!.windows.landing
    ]!.sill -
    0.05;
  boxOf(m, q.u0, q.u1, y, band, p0!, p1!, PEACH, light, 'y');
  boxOf(
    m,
    q.u0,
    q.u1,
    y,
    y + 0.1,
    p0!,
    p1! + (g.inward > 0 ? 0.006 : 0),
    b.doorWood,
    light,
    'y',
  );

  passage(b, c, g, main, closed, white, light);

  // Dark balustrade: level on the gallery and landing, sloping beside the steps.
  for (const rail of g.rails) {
    if (rail.y0 === rail.y1) {
      const up = rail.y0 === g.top ? KERB : 0;
      balustrade(b, rail.from, rail.to, rail.y0 + up, light, LEVEL_RAIL);
      continue;
    }
    const steps = runs.find(
      (x) =>
        Math.abs(x.f.y1 - rail.y1) < 0.01 &&
        (x === main ||
          Math.sign(x.e[0]) === Math.sign(rail.to[0] - rail.from[0])),
    )!;
    slopeRail(b, steps, rail, light);
  }
  // Soft dark rim on the floor round the foot of the stair.
  const foot = g.flights[0];
  shade(
    b,
    {
      u0: foot.from[0] - main.half,
      u1: foot.from[0] + main.half,
      v0: Math.min(g.closedTo, foot.from[1]),
      v1: Math.max(g.closedTo, foot.from[1]),
    },
    c.y0,
    0.5,
  );
}

/** Gallery floors, their undersides with small lamps, and the edges round both openings. */
function deckOf(
  b: Builder,
  c: Cell,
  g: GrandStair,
  decks: Rect[],
  white: Finish,
  light: RoomLight,
): void {
  const m = b.mesh('core', 'trim'),
    floor = b.mesh('core', `floor:${b.lobbyFloor}`),
    under = g.top - g.thickness;
  const more: V4 = [c.y1 - g.top, 0, 0, 0];
  // The strips lie along the walls of the hall, so they take its place in the floor shader.
  const W = c.rect.u1 - c.rect.u0,
    D = c.rect.v1 - c.rect.v0;
  const info: V4 = [0, 0, lightIndex(c.style.light), wallIndex(c.style.wall)],
    tile = (p: V3): V4 => [p[0] - c.rect.u0, p[2] - c.rect.v0, W, D];
  for (const q of decks) {
    const du = q.u1 - q.u0,
      dv = q.v1 - q.v0;
    floor.grid(
      [q.u0, g.top, q.v0],
      [du, 0, 0],
      [0, 0, dv],
      [0, 1, 0],
      1.1,
      (x, z) => tile([q.u0 + du * x, 0, q.v0 + dv * z]),
      info,
      more,
      light,
    );
    sheet(
      m,
      [q.u0, under, q.v0],
      [du, 0, 0],
      [0, 0, dv],
      [0, -1, 0],
      white,
      light,
    );
    // Small round lamps along the middle of every strip.
    const long = du > dv,
      n = Math.max(1, Math.round((long ? du : dv) / 2.1));
    for (let i = 0; i < n; i += 1) {
      const t = (i + 0.5) / n,
        u = long ? q.u0 + du * t : (q.u0 + q.u1) / 2,
        v = long ? (q.v0 + q.v1) / 2 : q.v0 + dv * t;
      boxOf(
        m,
        u - 0.07,
        u + 0.07,
        under - 0.006,
        under,
        v - 0.07,
        v + 0.07,
        SPOT,
        light,
        'Y',
      );
    }
  }
  // Triangles in the cut corners.
  const o = g.openings[0],
    [cu, cv] = [(o.u0 + o.u1) / 2, (o.v0 + o.v1) / 2],
    P = g.outline,
    N = P.length;
  for (let i = 1; i < N; i += 2) {
    const a = P[i]!,
      z = P[(i + 1) % N]!,
      k: [number, number] = [
        a[0] + z[0] > 2 * cu ? o.u1 : o.u0,
        a[1] + z[1] > 2 * cv ? o.v1 : o.v0,
      ],
      mid: [number, number] = [(a[0] + z[0]) / 2, (a[1] + z[1]) / 2];
    const at = (y: number) =>
      [a, k, z, mid].map(([u, v]): V3 => [u, y, v]) as [V3, V3, V3, V3];
    const top = at(g.top);
    floor.quad(
      top,
      [0, 1, 0],
      top.map(tile) as [V4, V4, V4, V4],
      info,
      light,
      more,
    );
    plate(m, at(under), [0, -1, 0], white, light);
  }
  // Tall plain edge round the big opening, with a small moulding below the rail.
  const edge = (
    a: readonly [number, number],
    z: readonly [number, number],
    low: number,
  ) => {
    const L = Math.hypot(z[0] - a[0], z[1] - a[1]),
      e = [((z[0] - a[0]) / L) * 0.03, ((z[1] - a[1]) / L) * 0.03];
    const bar = (y0: number, y1: number, width: number) =>
      barOf(
        m,
        [a[0] - e[0]!, (y0 + y1) / 2, a[1] - e[1]!],
        [z[0] + e[0]!, (y0 + y1) / 2, z[1] + e[1]!],
        width,
        y1 - y0,
        white,
        light,
      );
    bar(g.top - low, g.top + KERB, 0.13);
    bar(g.top - 0.03, g.top + KERB + 0.015, 0.2);
  };
  for (const rail of g.rails.filter((x) => x.y0 === g.top && x.y1 === g.top)) {
    const round = inRound(o, rail);
    edge(rail.from, rail.to, round ? APRON : g.thickness + 0.04);
  }
}
/** Whether a rail belongs to the big opening (not to the stairwell). */
const inRound = (o: Rect, r: Rail) =>
  [r.from, r.to].every(([, v]) => v > o.v0 - 0.2 && v < o.v1 + 0.2);

/** Below the landing: the panelled end of the stair and two lamps over the way through. */
function passage(
  b: Builder,
  c: Cell,
  g: GrandStair,
  main: Run,
  closed: number,
  white: Finish,
  light: RoomLight,
): void {
  const m = b.mesh('core', 'trim'),
    w = main.half,
    y0 = c.y0,
    H = main.y(closed) - g.thickness * Math.hypot(1, main.slope) - y0;
  sheet(
    m,
    main.at(closed, -w, y0),
    main.dir(0, 2 * w),
    [0, H, 0],
    main.dir(1, 0),
    white,
    light,
  );
  // Carved wooden panelling: frame, then raised fields.
  const dark = finish('#33130d', 0.5, PATTERN.wood);
  const box = (
    s0: number,
    s1: number,
    h0: number,
    h1: number,
    d: number,
    f: Finish,
  ) => {
    const a = main.at(closed, s0, 0),
      z = main.at(closed + d, s1, 0);
    boxOf(
      m,
      Math.min(a[0], z[0]),
      Math.max(a[0], z[0]),
      y0 + h0,
      y0 + h1,
      Math.min(a[2], z[2]),
      Math.max(a[2], z[2]),
      f,
      light,
    );
  };
  box(-w, w, 0, H - 0.02, 0.03, dark);
  const n = 4,
    each = (2 * w) / n;
  for (let i = 0; i < n; i += 1)
    for (const [h0, h1] of [
      [0.18, 0.92],
      [1.04, H - 0.14],
    ] as const) {
      const s = -w + i * each;
      box(s + 0.06, s + each - 0.06, h0, h1, 0.045, b.doorWood);
      box(s + 0.12, s + each - 0.12, h0 + 0.06, h1 - 0.06, 0.058, dark);
      box(s + 0.16, s + each - 0.16, h0 + 0.1, h1 - 0.1, 0.07, b.doorWood);
    }
  const q = g.landing.rect,
    under = g.landing.top - g.thickness,
    v = (c.rect[g.side] + g.closedTo) / 2;
  for (const u of [q.u0 + 0.7, q.u1 - 0.7])
    boxOf(
      m,
      u - 0.08,
      u + 0.08,
      under - 0.006,
      under,
      v - 0.08,
      v + 0.08,
      SPOT,
      light,
      'Y',
    );
}
