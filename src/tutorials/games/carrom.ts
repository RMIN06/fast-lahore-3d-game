import {
  at,
  between,
  box,
  camera,
  change,
  circle,
  clamp,
  clear,
  confetti,
  countDots,
  during,
  ink,
  label,
  lerp,
  line,
  mouse,
  oval,
  person,
  pointer,
  pop,
  pressed,
  ring,
  room,
  shade,
  shape,
  shoutOut,
  sparkle,
  stamp,
  stand,
  through,
} from '../kit';
import type { C, Camera, Look, Mood, Point } from '../kit';
import { aimLine } from '../../minigames/carrom/aim';
import {
  BOARD,
  makeDisc,
  POCKETS,
  resting,
  Slide,
} from '../../minigames/carrom/physics';
import type { Disc } from '../../minigames/carrom/physics';
import { launch } from '../../minigames/carrom/player';
import type { Shot } from '../../minigames/carrom/player';
import {
  BASE,
  blocked,
  judge,
  kindOf,
  newBoard,
  placeBack,
  QUEEN,
  STRIKER,
} from '../../minigames/carrom/rules';
import type { Board, Outcome } from '../../minigames/carrom/rules';
import type { Tutorial } from '../types';

// Carrom: clear your colour, put the striker on the line, aim, hold for power,
// no foul, the queen and her cover. The discs run with the game's own physics
// and its own rules decide what comes back, so every stroke is a real one, only
// slower. Metres as in the game; you sit at the lower side and play white.

// ---- two places to look from

type View = Camera;
const S = 10; // the camera counts in tenths of a metre
/** The whole table with the one across. */
const WIDE: View = camera([0.4, 12.4, 9.4], [0.4, 0, -0.3], 60, [480, 306]);
/** Bent over the board: the striker, the coins and the far corners. */
const NEAR: View = camera([0.5, 12.6, 6], [0.5, 0, -0.1], 56, [480, 236]);
const put = (v: View, x: number, z: number, y = 0): Point =>
  v.at(x * S, y * S, z * S);
const px = (v: View, x: number, z: number) => v.px(x * S, 0, z * S) * S;
/** How flat a circle on the board looks. */
const flat = (v: View) => (v === WIDE ? 0.8 : 0.9);

const PLY = '#e6c48c',
  WOOD = '#6e3a20',
  INK = '#2a211d',
  RED = '#b9262c',
  /** The guide line and the way of the coin (src/minigames/carrom/set.ts). */
  LINE = '#0d7d83',
  WAY = '#e0561a';

function plate(
  c: C,
  v: View,
  half: number,
  y: number,
  fill: string,
  dx = 0,
  dz = 0,
) {
  v.fill(
    c,
    [
      [(dx - half) * S, y * S, (dz - half) * S],
      [(dx + half) * S, y * S, (dz - half) * S],
      [(dx + half) * S, y * S, (dz + half) * S],
      [(dx - half) * S, y * S, (dz + half) * S],
    ],
    fill,
  );
}
function round(
  c: C,
  v: View,
  x: number,
  z: number,
  r: number,
  fill?: string,
  edge?: string,
  width = 2,
) {
  const [a, b] = put(v, x, z),
    s = px(v, x, z);
  oval(c, a, b, r * s, r * s * flat(v), fill, edge, width);
}
function stripe(
  c: C,
  v: View,
  a: Point,
  b: Point,
  wide: number,
  color: string,
  y = 0,
) {
  v.stripe(
    c,
    [a[0] * S, y * S, a[1] * S],
    [b[0] * S, y * S, b[1] * S],
    color,
    wide * S,
  );
}
const turned = (x: number, z: number, a: number): Point => [
  x * Math.cos(a) - z * Math.sin(a),
  x * Math.sin(a) + z * Math.cos(a),
];

/** Height of the rail over the playing surface. */
const RAIL = 0.019;
function drawBoard(c: C, v: View) {
  const far = v === WIDE ? 5.5 : 9;
  // The table of the Student Centre under it.
  v.fill(
    c,
    [
      [-16, -0.6, -far],
      [16, -0.6, -far],
      [16, -0.6, 9],
      [-16, -0.6, 9],
    ],
    '#a7714a',
  );
  for (let i = 0; i < 16; i += 1)
    v.stripe(
      c,
      [-16, -0.6, 0.5 - far + i * 1.15],
      [16, -0.6, 0.6 - far + i * 1.15],
      i % 2 ? '#9a6540' : '#b27c53',
      0.1,
    );
  v.stripe(c, [-16, -0.6, -far], [16, -0.6, -far], '#6d4327', 0.2);
  plate(c, v, 0.436, -0.055, 'rgba(24,12,20,.32)', 0.008, 0.018);
  // Frame: its front, its top, its inner walls.
  v.fill(
    c,
    [
      [-4.2, RAIL * S, 4.2],
      [4.2, RAIL * S, 4.2],
      [4.2, -0.5, 4.2],
      [-4.2, -0.5, 4.2],
    ],
    '#43200f',
  );
  plate(c, v, 0.42, RAIL, WOOD);
  plate(c, v, 0.414, RAIL, '#86492a');
  for (const [x, z] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const)
    line(
      c,
      ...put(v, x * 0.372, z * 0.372, RAIL),
      ...put(v, x * 0.418, z * 0.418, RAIL),
      '#54290f',
      2,
    );
  plate(c, v, 0.374, RAIL, '#54290f');
  plate(c, v, BOARD.half, 0, '#c79e64');
  plate(c, v, BOARD.half - 0.004, 0, PLY, 0, 0.003);
  for (let i = 0; i < 15; i += 1)
    stripe(
      c,
      v,
      [-0.36 + i * 0.05, -0.36],
      [-0.355 + i * 0.05, 0.36],
      0.012,
      clear(i % 2 ? '#d8b277' : '#f0d3a0', 0.4),
    );
  // Print: the green line, the star, the base lines, the arrows.
  const g = 0.352;
  for (const [a, b] of [
    [
      [-g, -g],
      [g, -g],
    ],
    [
      [g, -g],
      [g, g],
    ],
    [
      [g, g],
      [-g, g],
    ],
    [
      [-g, g],
      [-g, -g],
    ],
  ] as const)
    stripe(c, v, a, b, 0.0022, '#2d6b50');
  round(c, v, 0, 0, 0.085, undefined, INK, 2.2);
  for (let i = 0; i < 8; i += 1) {
    const a = (i * Math.PI) / 4,
      leaf: Point[] = [];
    for (const s of [1, -1])
      for (let k = 0; k <= 8; k += 1) {
        const q = s > 0 ? k / 8 : 1 - k / 8,
          r = lerp(0.018, 0.079, q);
        const [x, z] = turned(s * 0.0085 * Math.sin(q * Math.PI), -r, a);
        leaf.push(put(v, x, z));
      }
    shape(c, leaf, i % 2 ? INK : RED);
  }
  round(c, v, 0, 0, BOARD.coin, RED, INK, 1.2);
  for (let side = 0; side < 4; side += 1) {
    const a = (side * Math.PI) / 2,
      p = (x: number, z: number) => turned(x, z, a);
    const { z, circle: e, ring: r } = BASE;
    stripe(c, v, p(-e, z + r), p(e, z + r), 0.0048, INK);
    stripe(c, v, p(-e, z - r), p(e, z - r), 0.002, INK);
    for (const s of [-1, 1]) {
      round(c, v, ...p(s * e, z), r, PLY, INK, 1.8);
      round(c, v, ...p(s * e, z), r - 0.0038, RED);
    }
    const b = a + Math.PI / 4;
    stripe(c, v, turned(0, 0.27, b), turned(0, 0.43, b), 0.0018, INK);
    const tip = [
      turned(0, 0.446, b),
      turned(-0.007, 0.428, b),
      turned(0.007, 0.428, b),
    ].map(([x, q]) => put(v, x, q));
    shape(c, tip, INK);
  }
  // The pockets, with their nets.
  for (const [x, z] of POCKETS) {
    round(c, v, x, z, BOARD.pocket + 0.0022, '#8a5f36');
    round(c, v, x, z, BOARD.pocket, '#1a110c');
    const [a, b] = put(v, x, z),
      s = px(v, x, z) * BOARD.pocket;
    for (let i = -1; i <= 1; i += 1) {
      line(
        c,
        a + i * s * 0.5 - s * 0.2,
        b - s * 0.5,
        a + i * s * 0.4 + s * 0.2,
        b + s * 0.5,
        'rgba(190,165,125,.3)',
        1.4,
      );
      line(
        c,
        a + i * s * 0.5 + s * 0.2,
        b - s * 0.5,
        a + i * s * 0.4 - s * 0.2,
        b + s * 0.5,
        'rgba(190,165,125,.3)',
        1.4,
      );
    }
  }
}

// ---- coins and striker

const COLOR = {
  white: ['#f4e2bb', '#a88652'],
  black: ['#3a332f', '#110d0c'],
  queen: ['#d3303a', '#6d1019'],
  striker: ['#f6efdc', '#a99670'],
} as const;
function disc(
  c: C,
  v: View,
  id: number,
  x: number,
  z: number,
  how: { high?: number; glow?: number; size?: number; rail?: boolean } = {},
) {
  const { high = 0, glow = 0, size = 1, rail } = how;
  if (size <= 0) return;
  const kind = id === STRIKER ? 'striker' : kindOf(id),
    [face, side] = COLOR[kind];
  const s = px(v, x, z) * size,
    r = (id === STRIKER ? BOARD.striker : BOARD.coin) * s,
    f = flat(v),
    ground = rail ? RAIL : 0;
  const [a, b] = put(v, x, z, ground),
    y = b - high * s,
    thick = 0.0082 * s * 0.72;
  oval(
    c,
    a + r * 0.16 + high * s * 0.2,
    b + r * 0.14,
    r * 1.1,
    r * 1.1 * f,
    'rgba(40,20,14,.34)',
  );
  if (glow > 0)
    oval(
      c,
      a,
      y - thick * 0.5,
      r + 5,
      (r + 5) * f,
      clear('#ff9d2e', 0.75 * glow),
    );
  oval(c, a, y, r, r * f, side, side, 1.6);
  c.fillStyle = side;
  c.fillRect(a - r - 0.8, y - thick, r * 2 + 1.6, thick);
  oval(c, a, y - thick, r, r * f, face, side, 1.8);
  const inner = (k: number, color: string, w = 1.6) =>
    oval(c, a, y - thick, r * k, r * k * f, undefined, color, w);
  if (kind === 'striker') {
    inner(0.8, '#b3323a', 2);
    for (let i = 0; i < 6; i += 1) {
      const q = (i * Math.PI) / 3;
      circle(
        c,
        a + Math.cos(q) * r * 0.42,
        y - thick + Math.sin(q) * r * 0.42 * f,
        r * 0.13,
        '#27507c',
      );
    }
    oval(c, a, y - thick, r * 0.16, r * 0.16 * f, '#27507c');
  } else {
    inner(0.72, clear(side, 0.75));
    inner(0.34, clear(side, 0.75));
  }
  oval(
    c,
    a - r * 0.3,
    y - thick - r * 0.42 * f,
    r * 0.4,
    r * 0.14 * f,
    clear('#ffffff', kind === 'black' ? 0.22 : 0.5),
  );
}

// ---- strokes as films

interface Stroke extends Shot {
  /** The striker leaves at this moment of the film. */
  t: number;
}
/** Where all discs are after a stroke began, one picture each 1/60 s of the game. */
interface Take {
  shot: Stroke;
  pictures: Float32Array[];
  /** Disc and second of the film in which it falls. */
  fell: { id: number; t: number; x: number; z: number }[];
  /** All discs lie still. */
  still: number;
  outcome: Outcome;
  /** Where the discs lie before the stroke, and what is carried after it. */
  before: Disc[];
  carried: { id: number; from: Point; to: Point; rail: boolean; t: number }[];
  /** On the rail before the stroke. */
  rails: number[];
}
/** The film shows the strokes at a little under half their speed. */
const RATE = 0.45,
  CARRY = 0.5;
type Lie = readonly (readonly [id: number, x: number, z: number])[];

const railAt = (id: number, board: Board): Point => {
  if (id === QUEEN) return [0.3955, 0.335 - 9.4 * 0.0335];
  const mine = board.down[0].indexOf(id);
  return mine >= 0
    ? [0.3955, 0.335 - mine * 0.0335]
    : [-0.3955, -0.335 + board.down[1].indexOf(id) * 0.0335];
};
/** Plays strokes one after the other with the physics and rules of the game. */
function film(
  lie: Lie,
  down: readonly [number[], number[]],
  strokes: readonly Stroke[],
): Take[] {
  const board: Board = {
    ...newBoard(0),
    breaking: 0,
    down: [[...down[0]], [...down[1]]],
  };
  const discs = [
    makeDisc(STRIKER, 0, BASE.z, true),
    ...lie.map(([id, x, z]) => makeDisc(id, x, z)),
  ];
  return strokes.map((shot) => {
    board.turn = 0;
    const striker = discs[0]!;
    Object.assign(striker, { x: shot.x, z: BASE.z, out: false, spin: 0 });
    const before = discs.map((d) => ({ ...d })),
      rails = [...board.down[0], ...board.down[1]];
    [striker.vx, striker.vz] = launch(0, shot);
    const slide = new Slide(discs),
      pictures: Float32Array[] = [],
      fell: Take['fell'] = [];
    let touched = false;
    const shoot = () =>
      pictures.push(new Float32Array(discs.flatMap((d) => [d.x, d.z])));
    shoot();
    while (!resting(discs) && pictures.length < 400) {
      slide.update(1 / 60, (h) => {
        if (h.kind === 'coin') touched = true;
        if (h.kind === 'pocket')
          fell.push({
            id: h.a,
            t: shot.t + pictures.length / 60 / RATE,
            x: h.x,
            z: h.z,
          });
      });
      shoot();
    }
    const still = shot.t + pictures.length / 60 / RATE;
    const outcome = judge(board, {
      fell: fell.map((f) => f.id).filter((id) => id !== STRIKER),
      striker: fell.some((f) => f.id === STRIKER),
      touched,
    });
    striker.out = true;
    // Hands lay down what stays, and bring back what is owed.
    const carried: Take['carried'] = [];
    let when = still + 0.12;
    const carry = (id: number, a: Point, b: Point, rail: boolean) => {
      carried.push({ id, from: a, to: b, rail, t: when });
      when += 0.22;
    };
    for (const id of outcome.back) {
      const hole = fell.find((f) => f.id === id),
        d = discs.find((q) => q.id === id) ?? makeDisc(id, 0, 0);
      const place = placeBack(discs.filter((q) => q !== d));
      if (!discs.includes(d)) discs.push(d);
      Object.assign(d, {
        x: place[0],
        z: place[1],
        vx: 0,
        vz: 0,
        spin: 0,
        out: false,
      });
      carry(
        id,
        hole
          ? [hole.x, hole.z]
          : [0.3955, 0.335 - board.down[0].length * 0.0335],
        place,
        false,
      );
    }
    for (const f of fell)
      if (f.id !== STRIKER && !outcome.back.includes(f.id))
        carry(f.id, [f.x, f.z], railAt(f.id, board), true);
    return { shot, pictures, fell, still, outcome, before, carried, rails };
  });
}

const WIDTH = 0.0026;
/** The guide of the game: the striker's way, where it stops, the coin's way. */
function guide(
  c: C,
  v: View,
  discs: readonly Disc[],
  x: number,
  angle: number,
  more = 0,
) {
  const bad = blocked(discs, x, BASE.z);
  round(
    c,
    v,
    x,
    BASE.z,
    BOARD.striker + 0.005,
    undefined,
    bad ? '#e0301e' : LINE,
    4,
  );
  if (bad) return;
  const found = aimLine(discs, x, BASE.z, Math.sin(angle), -Math.cos(angle));
  for (let i = 0; i + 1 < found.points.length; i += 1)
    stripe(
      c,
      v,
      found.points[i]!,
      found.points[i + 1]!,
      i ? WIDTH * 0.7 : WIDTH,
      clear(LINE, 0.85),
    );
  const end = found.points.at(-1)!;
  round(c, v, end[0], end[1], BOARD.striker, clear(LINE, 0.12), LINE, 2.5);
  const { coin } = found;
  if (!coin) return;
  const from: Point = [
    coin.x + coin.dx * BOARD.coin,
    coin.z + coin.dz * BOARD.coin,
  ];
  // As long as in the game; `more` lets it grow on for the film.
  stripe(
    c,
    v,
    from,
    [from[0] + coin.dx * 0.07, from[1] + coin.dz * 0.07],
    WIDTH * 1.5,
    WAY,
  );
  if (more > 0) {
    let far = 0;
    const limit = BOARD.half - BOARD.coin;
    while (
      far < 0.6 &&
      Math.abs(coin.x + coin.dx * far) < limit &&
      Math.abs(coin.z + coin.dz * far) < limit
    )
      far += 0.004;
    for (let q = 0.1; q < 0.1 + (far - 0.1) * more; q += 0.024) {
      const [a, b] = put(v, coin.x + coin.dx * q, coin.z + coin.dz * q);
      circle(c, a, b, 3.2, WAY);
    }
  }
}
const lit = (discs: readonly Disc[], x: number, angle: number) =>
  blocked(discs, x, BASE.z)
    ? undefined
    : aimLine(discs, x, BASE.z, Math.sin(angle), -Math.cos(angle)).coin?.id;

/** The bar of the game, on the rail before you: green is soft, red is hard. */
function power(c: C, v: View, k: number) {
  const z = 0.3945;
  stripe(c, v, [-0.153, z], [0.153, z], 0.019, '#17100c', RAIL);
  stripe(
    c,
    v,
    [-0.15, z],
    [-0.15 + 0.3 * clamp(k, 0.02), z],
    0.0125,
    `hsl(${Math.round(119 - 119 * k)} 85% 50%)`,
    RAIL,
  );
}

interface Shown {
  /** The stroke that is prepared: guide, bar. */
  aim?: { x: number; angle: number; power: number; more?: number } | undefined;
  /** Under the discs. */
  under?: () => void;
  /** Rings under the coins of one colour. */
  mine?: number;
}
/** The board at a moment of a film. */
function play(
  c: C,
  v: View,
  takes: readonly Take[],
  t: number,
  how: Shown = {},
) {
  drawBoard(c, v);
  // The last stroke that has begun, or the first one that is prepared.
  const now = takes.filter((s) => t >= s.shot.t).at(-1),
    next = takes.find((s) => t < s.shot.t);
  const laid = now && next && t > next.shot.t - 0.9 ? undefined : now;
  how.under?.();
  power(c, v, how.aim?.power ?? 0);
  const onRail = (laid ?? next ?? now)!.rails;
  const railBoard = (id: number, list: readonly number[]): Point => {
    if (id === QUEEN) return [0.3955, 0.335 - 9.4 * 0.0335];
    const mine = kindOf(id) === 'white',
      i = list.filter((q) => (kindOf(q) === 'white') === mine).indexOf(id);
    return mine ? [0.3955, 0.335 - i * 0.0335] : [-0.3955, -0.335 + i * 0.0335];
  };
  const draws: { z: number; draw: () => void }[] = [];
  for (const id of onRail) {
    const away = laid?.carried.find((k) => k.id === id);
    if (away && t >= away.t) continue;
    const [x, z] = railBoard(id, onRail);
    draws.push({ z, draw: () => disc(c, v, id, x, z, { rail: true }) });
  }
  if (!laid) {
    const discs = next!.before,
      aim = how.aim,
      glows = aim && lit(discs, aim.x, aim.angle);
    if (aim) guide(c, v, discs, aim.x, aim.angle, aim.more);
    for (const d of discs)
      if (!d.out)
        draws.push({
          z: d.z,
          draw: () =>
            disc(c, v, d.id, d.id === STRIKER ? (aim?.x ?? d.x) : d.x, d.z, {
              glow:
                d.id === glows
                  ? 1
                  : how.mine && d.id !== STRIKER && kindOf(d.id) === 'white'
                    ? how.mine
                    : 0,
            }),
        });
  } else {
    const at_ = clamp(
        (t - laid.shot.t) * RATE * 60,
        0,
        laid.pictures.length - 1,
      ),
      i = Math.floor(at_),
      p = laid.pictures[i]!,
      q = laid.pictures[Math.min(i + 1, laid.pictures.length - 1)]!;
    laid.before.forEach((d, n) => {
      if (d.out) return;
      const hole = laid.fell.find((f) => f.id === d.id);
      if (d.id === STRIKER && !hole && t > laid.still + 0.12) return;
      if (hole && t >= hole.t) {
        const k = between(t, hole.t, hole.t + 0.22);
        const [x, z] = [
          lerp(p[n * 2]!, hole.x, k),
          lerp(p[n * 2 + 1]!, hole.z, k),
        ];
        if (k < 1)
          draws.push({
            z,
            draw: () =>
              disc(c, v, d.id, x, z, { size: 1 - 0.35 * k, high: -0.012 * k }),
          });
        return;
      }
      const x = lerp(p[n * 2]!, q[n * 2]!, at_ - i),
        z = lerp(p[n * 2 + 1]!, q[n * 2 + 1]!, at_ - i);
      draws.push({ z, draw: () => disc(c, v, d.id, x, z) });
    });
    for (const k of laid.carried) {
      if (t < k.t) continue;
      const w = between(t, k.t, k.t + CARRY);
      const x = lerp(k.from[0], k.to[0], w),
        z = lerp(k.from[1], k.to[1], w);
      draws.push({
        z: z + (w < 1 ? 1 : 0),
        draw: () =>
          disc(c, v, k.id, x, z, {
            high: Math.sin(w * Math.PI) * 0.06,
            rail: k.rail && w > 0.5,
          }),
      });
    }
  }
  draws.sort((a, b) => a.z - b.z).forEach((d) => d.draw());
}

/** Seconds for the bar from empty to full, as in the game. */
const FULL = 1.15;
/** How long the button is held for this power. */
const holdFor = (k: number) => k * FULL;

// ---- the people and the mouse

/** Hamza, who sits across on the level "Easy". */
const HAMZA: Look = {
  wear: 'shirt',
  top: '#b5563c',
  bottom: '#39435e',
  skin: '#d39a6c',
};
function rival(c: C, t: number, mood: Mood = 'plain') {
  room(c, { floor: 210, wall: '#e6d9bf', tiles: '#b9b3a4', window: true });
  box(c, 96, 62, 250, 120, 16, '#7d8f6a', shade('#7d8f6a', -0.4), 3);
  line(c, 221, 68, 221, 150, shade('#7d8f6a', -0.3), 3);
  box(c, 84, 112, 274, 70, 12, '#6f8160', shade('#6f8160', -0.4), 3);
  person(c, {
    x: 480,
    y: 560,
    hip: [462, 280],
    h: 540,
    look: HAMZA,
    turn: 90,
    mood,
    t,
    noShadow: true,
    pose: change(stand, {
      head: 14,
      armR: [34, 16, 40],
      armL: [34, 16, 40],
      legR: [80, 8, 80],
      legL: [80, 8, 80],
    }),
  });
}
/** The arrow of the mouse; `down` 0..1 is the button. */
function cursor(c: C, [x, y]: Point, down = 0, show = 1) {
  if (show <= 0) return;
  c.save();
  c.globalAlpha *= show;
  if (down > 0)
    circle(c, x, y, 10 + 14 * down, undefined, clear('#ffffff', down), 4);
  at(c, x, y, { size: 1.5 - 0.18 * down }, () =>
    shape(
      c,
      [
        [0, 0],
        [0, 25],
        [6, 19.5],
        [10.4, 29],
        [15, 27],
        [10.8, 17.8],
        [18.6, 17],
      ],
      ink.white,
      ink.dark,
      2.4,
    ),
  );
  c.restore();
}
function says(
  c: C,
  t: number,
  words: string,
  a: number,
  b: number,
  color: string,
  y = 34,
  x = y > 400 ? 454 : 330,
) {
  label(c, words, x, y, {
    size: 25,
    back: color,
    show: pop(t, a) * (1 - between(t, b - 0.2, b)),
  });
}
const GOOD = '#1b7f78',
  BAD = '#b93a22';
const RIGHT = POCKETS[1]!,
  LEFT = POCKETS[0]!;

// ---- 1 the aim of the game

/** White 2, 3, 4 are yours; five are down already. */
const LIE: Lie = [
  [1, 0, 0],
  [2, 0.16, -0.12],
  [3, -0.2, -0.17],
  [4, -0.17, 0.09],
  [11, -0.2, 0.0],
  [12, 0.02, -0.2],
  [13, 0.2, 0.03],
  [14, 0.09, 0.14],
];
const DOWN: readonly [number[], number[]] = [
  [5, 6, 7, 8, 9, 10],
  [15, 16, 17, 18, 19],
];
const GOAL = film(LIE, DOWN, [
  { t: 2.5, x: -0.06, angle: 0.519, power: 0.5 },
  { t: 5.7, x: 0.09, angle: -0.594, power: 0.5 },
]);
/** The next stroke gets ready: guide up to its moment, the bar fills at the end. */
const prepare = (
  takes: readonly Take[],
  t: number,
  from: number,
  i: number,
) => {
  const { shot } = takes[i]!;
  if (t < from || t >= shot.t) return undefined;
  return {
    x: shot.x,
    angle: shot.angle,
    power: clamp((t - (shot.t - holdFor(shot.power))) / FULL),
  };
};
function goal(c: C, t: number) {
  rival(c, t, t > 3.4 && t < 4.4 ? 'oh' : 'plain');
  const [a, b] = GOAL.map((g) => g.fell[0]!.t);
  play(c, WIDE, GOAL, t, {
    aim: prepare(GOAL, t, 1.6, 0) ?? prepare(GOAL, t, 4.9, 1),
    mine: during(t, 0.4, 1.7) * (0.75 + 0.25 * Math.sin(t * 8)),
    under: () => {
      for (const [x, z] of POCKETS) {
        const [u, w] = put(WIDE, x, z);
        ring(c, u, w, 27, t, { flat: 0.8, show: during(t, 1.1, 2.7) });
      }
    },
  });
  if (t < 1.7) {
    const [x, y] = put(WIDE, 0.16, -0.12);
    pointer(
      c,
      x,
      y - 8,
      t,
      ink.yellow,
      pop(t, 0.3) * (1 - between(t, 1.4, 1.6)),
    );
    label(c, 'yours: white', x + 30, y - 78, {
      size: 22,
      back: '#a8743c',
      show: pop(t, 0.4) * (1 - between(t, 1.4, 1.6)),
    });
  }
  countDots(
    c,
    178,
    34,
    9,
    6 + between(t, a!, a! + 0.3) + between(t, b!, b! + 0.3),
  );
  says(c, t, 'In! So you play again', a! + 0.2, 5, GOOD, 512);
  says(c, t, 'All nine first: you win', b! + 0.4, 9, GOOD, 512);
}

// ---- 2 the place of the striker

const PLACE = film(
  LIE.map((q) => (q[0] === 14 ? ([14, 0.11, 0.232] as const) : q)),
  DOWN,
  [{ t: 99, x: 0, angle: 0, power: 0.5 }],
);
const DRAG = [[0.8, 4.9]] as const,
  FINE = [
    [5.6, 5.95],
    [6.2, 6.45],
  ] as const;
function place(c: C, t: number) {
  const x = through(t, [
    [0.9, 0],
    [1.9, 0.105],
    [3.1, 0.105],
    [4.6, -0.13],
    [5.6, -0.13],
    [5.95, -0.13 + 0.084],
    [6.2, -0.046],
    [6.45, -0.06],
  ]);
  play(c, NEAR, PLACE, t, {
    aim: { x, angle: 0, power: 0.5 },
    under: () => {
      // Along this line, between the red circles.
      const k = 0.35 + 0.25 * Math.sin(t * 5);
      stripe(
        c,
        NEAR,
        [-0.2, BASE.z],
        [0.2, BASE.z],
        0.026,
        clear(ink.yellow, k * (1 - between(t, 6.8, 7.2))),
      );
    },
  });
  const [sx, sy] = put(NEAR, x, BASE.z);
  if (t < 5.4)
    cursor(
      c,
      [
        lerp(sx + 150, sx + 2, between(t, 0.1, 0.72)),
        lerp(sy + 40, sy - 4, between(t, 0.1, 0.72)),
      ],
      pressed(t, DRAG),
      1 - between(t, 5, 5.3),
    );
  stamp(c, 'cross', sx, sy - 66, pop(t, 2) * (1 - between(t, 3, 3.2)), 25);
  says(c, t, 'Not on a coin: the ring turns red', 2, 3.6, BAD);
  says(c, t, 'Free: here it can start', 4.7, 7.8, GOOD);
  stamp(c, 'tick', sx, sy - 66, pop(t, 6.8), 25);
}

// ---- 3 aiming

const SHOT = { x: -0.06, angle: 0.519 };
const AIMED = film(LIE, DOWN, [{ t: 6.6, ...SHOT, power: 0.5 }]);
const SWEEP = [
    [0.7, 2],
    [3.7, 5],
  ] as const,
  TURN = [[5.2, 5.5]] as const;
function point(c: C, t: number) {
  const wrong = 0.578,
    near = 0.533;
  const angle = through(t, [
    [0.7, -0.35],
    [2, wrong],
    [3.7, wrong],
    [4.9, near],
    [5.2, near],
    [5.5, SHOT.angle],
  ]);
  const { fell } = AIMED[0]!;
  play(c, NEAR, AIMED, t, {
    aim:
      t < 6.6
        ? {
            x: SHOT.x,
            angle,
            power:
              t > 6.6 - holdFor(0.5) ? (t - 6.6 + holdFor(0.5)) / FULL : 0.5,
            more: Math.max(during(t, 2.1, 3.6, 0.4), between(t, 5.5, 5.9)),
          }
        : undefined,
    under: () => {
      const [x, y] = put(NEAR, ...RIGHT);
      ring(c, x, y, 34, t, { flat: 0.9, show: 1 - between(t, 7.6, 7.9) });
    },
  });
  // The mouse points where the striker goes.
  const far = 0.44;
  if (t < 7)
    cursor(
      c,
      put(NEAR, SHOT.x + Math.sin(angle) * far, BASE.z - Math.cos(angle) * far),
      t > 6 ? during(t, 6.6 - holdFor(0.5), 6.66, 0.06) : 0,
      1 - between(t, 6.7, 6.95),
    );
  says(c, t, 'Orange: there the coin will go', 1.6, 2.7, '#a8480f');
  says(c, t, 'It would miss the corner', 2.75, 3.9, BAD);
  says(c, t, 'Now it points into the corner', 5.6, 7.1, GOOD);
  const [x, y] = put(NEAR, 0.31, -0.25);
  stamp(c, 'cross', x, y, pop(t, 2.8) * (1 - between(t, 3.6, 3.8)), 25);
  const [u, w] = put(NEAR, ...RIGHT);
  sparkle(c, u, w, t > fell[0]!.t ? 46 : 0, t);
  stamp(c, 'tick', u - 62, w + 40, pop(t, fell[0]!.t + 0.1), 27);
}

// ---- 4 power

const WEAK = 0.25,
  WELL = 0.6;
const SOFT = film(LIE, DOWN, [{ t: 1 + holdFor(WEAK), ...SHOT, power: WEAK }]),
  HARD = film(LIE, DOWN, [{ t: 4.9 + holdFor(WELL), ...SHOT, power: WELL }]);
const HOLDS = [
  [1, 1 + holdFor(WEAK)],
  [4.9, 4.9 + holdFor(WELL)],
] as const;
/** A soft change from one try to the next. */
function cut(c: C, t: number, when: number) {
  const k = during(t, when - 0.24, when + 0.24, 0.22);
  if (k <= 0) return;
  c.save();
  c.globalAlpha *= k;
  drawBoard(c, NEAR);
  c.restore();
}
/** The mouse beside the board, and what the finger does. */
function button(
  c: C,
  t: number,
  holds: readonly (readonly [number, number])[],
) {
  const down = pressed(t, holds);
  mouse(c, 902, 330, { left: down, size: 1.15 });
  const hold = holds.find(([a, b]) => t >= a - 0.7 && t < b + 1);
  if (!hold) return;
  if (t < hold[1])
    label(c, 'hold …', 898, 412, {
      size: 22,
      back: '#2b3569',
      show: pop(t, hold[0] - 0.7),
    });
  else
    label(c, 'let go!', 898, 412, {
      size: 22,
      back: ink.green,
      show: pop(t, hold[1]) * (1 - between(t, hold[1] + 0.8, hold[1] + 1)),
    });
}
function force(c: C, t: number) {
  const second = t >= 3.9,
    takes = second ? HARD : SOFT,
    hold = HOLDS[second ? 1 : 0],
    fly = t >= hold[1];
  const k = t < hold[0] ? 0.5 : clamp((t - hold[0]) / FULL, 0.05, 1);
  play(c, NEAR, takes, t, {
    aim: fly ? undefined : { ...SHOT, power: k },
  });
  cut(c, t, 3.9);
  button(c, t, HOLDS);
  // The bar is easy to miss: point at it.
  const [bx, by] = put(NEAR, 0, 0.3945, RAIL);
  if (t < hold[1])
    pointer(c, bx + 74, by - 10, t, ink.yellow, pop(t, hold[0] - 0.75) * 0.9);
  const [x, y] = put(NEAR, 0.16, -0.12);
  stamp(c, 'cross', x, y - 46, pop(t, 2.5) * (1 - between(t, 3.5, 3.7)), 25);
  says(c, t, 'Too soft: nothing falls', 2.4, 3.8, BAD);
  const fall = HARD[0]!.fell[0]!.t,
    [u, w] = put(NEAR, ...RIGHT);
  stamp(c, 'tick', u - 62, w + 40, pop(t, fall + 0.1), 27);
  if (t > fall) sparkle(c, u, w, 46, t);
  says(c, t, 'In! You may play again', fall + 0.3, 8.6, GOOD);
}

// ---- 5 the foul

const FOUL_AT = { x: -0.15, angle: 0.694 };
const FOUL = film(LIE, DOWN, [
    { t: 0.6 + holdFor(0.8), ...FOUL_AT, power: 0.8 },
  ]),
  CLEAN = film(LIE, DOWN, [
    { t: 6.1 + holdFor(0.35), ...FOUL_AT, power: 0.35 },
  ]);
const HOLDS_5 = [
  [0.6, 0.6 + holdFor(0.8)],
  [6.1, 6.1 + holdFor(0.35)],
] as const;
function foul(c: C, t: number) {
  const second = t >= 5.3,
    takes = second ? CLEAN : FOUL,
    hold = HOLDS_5[second ? 1 : 0];
  play(c, NEAR, takes, t, {
    aim:
      t < hold[1]
        ? {
            ...FOUL_AT,
            power: t < hold[0] ? 0.5 : clamp((t - hold[0]) / FULL, 0.05, 1),
          }
        : undefined,
  });
  cut(c, t, 5.3);
  button(c, t, HOLDS_5);
  const gone = FOUL[0]!.fell.find((f) => f.id === STRIKER)!.t,
    [u, w] = put(NEAR, ...RIGHT);
  shoutOut(
    c,
    'Foul!',
    440,
    250,
    pop(t, gone + 0.15) * (1 - between(t, gone + 1.1, gone + 1.3)),
    '#ff7a5a',
    72,
  );
  stamp(
    c,
    'cross',
    u - 62,
    w + 40,
    pop(t, gone + 0.1) * (1 - between(t, 4.9, 5.05)),
    27,
  );
  says(c, t, 'Two coins back, and your turn is over', gone + 1.1, 5.1, BAD);
  const fall = CLEAN[0]!.fell[0]!.t;
  stamp(c, 'tick', u - 62, w + 40, pop(t, fall + 0.5), 27);
  says(c, t, 'Softer: the striker stays out', fall + 0.4, 9, GOOD);
}

// ---- 6 the queen

const QUEENS: Lie = [
  [1, -0.13, -0.13],
  [2, 0.2, -0.17],
  [3, -0.2, 0.14],
  [11, 0.03, -0.1],
  [12, -0.2, 0.06],
  [13, 0.13, 0.05],
];
const QUEEN_DOWN: readonly [number[], number[]] = [
  [4, 5, 6, 7, 8, 9, 10],
  [14, 15, 16, 17, 18, 19],
];
const CROWN = film(QUEENS, QUEEN_DOWN, [
  { t: 1.7, x: 0.12, angle: -0.561, power: 0.42 },
  { t: 5.7, x: -0.09, angle: 0.594, power: 0.5 },
]);
function queen(c: C, t: number) {
  rival(c, t, t > 6.7 ? 'oh' : 'plain');
  const [a, b] = CROWN.map((q) => q.fell[0]!.t) as [number, number];
  play(c, WIDE, CROWN, t, {
    aim: prepare(CROWN, t, 0.5, 0) ?? prepare(CROWN, t, 4.9, 1),
    under: () => {
      const [x, y] = put(WIDE, ...LEFT);
      ring(c, x, y, 27, t, {
        flat: 0.8,
        color: '#ff5a5a',
        show: during(t, 0.4, a),
      });
      const [u, w] = put(WIDE, ...RIGHT);
      ring(c, u, w, 27, t, { flat: 0.8, show: during(t, a + 1.7, b) });
    },
  });
  const [x, y] = put(WIDE, -0.13, -0.13);
  if (t < 1.7) pointer(c, x, y - 8, t, '#ff5a5a', pop(t, 0.3));
  says(c, t, 'The queen! Now cover her at once', a + 0.3, 5, '#a01f2b', 512);
  if (t > a + 1.7 && t < 5.7) {
    const [u, w] = put(WIDE, 0.2, -0.17);
    pointer(c, u, w - 8, t, ink.yellow, pop(t, a + 1.7));
  }
  says(c, t, 'Covered: 3 more points if you win', b + 0.3, 9, GOOD, 512);
  stamp(c, 'tick', 836, 300, pop(t, b + 0.4), 32);
  confetti(c, t, b + 0.5);
}

const tutorial: Tutorial = {
  id: 'carrom',
  theme: { back: '#4b2a14', main: '#b06a34', accent: '#ffd08a' },
  steps: [
    {
      title: 'Clear your colour',
      text: 'Flick the big striker at coins of your colour, so that they fall into the corners. Whoever clears all nine first wins the board.',
      seconds: 9,
      draw: goal,
    },
    {
      title: 'Place the striker',
      text: 'Drag it along your line, or use A and D. It must not lie on a coin.',
      seconds: 8,
      keys: [
        { key: 'Drag', down: DRAG },
        { key: 'A / D', down: FINE },
      ],
      draw: place,
    },
    {
      title: 'Aim at your coin',
      text: 'Point with the mouse, or use ← →. The orange line shows where the coin goes. Turn until it points into a corner.',
      seconds: 9,
      keys: [
        { key: 'Mouse', down: SWEEP },
        { key: '← / →', down: TURN },
      ],
      draw: point,
    },
    {
      title: 'Hold, then let go',
      text: 'While you hold the button, the bar grows, then shrinks. Let go to flick. Or set the power with ↑ ↓ and press Enter.',
      seconds: 8.8,
      keys: [{ key: 'Hold left mouse', down: HOLDS }],
      draw: force,
    },
    {
      title: 'Keep the striker out',
      text: 'If the striker falls in, that is a foul: your coin comes back and you give one more. Play softer, or from another place.',
      seconds: 9,
      keys: [{ key: 'Hold left mouse', down: HOLDS_5 }],
      draw: foul,
    },
    {
      title: 'Win the queen',
      text: 'After your first coin, take the red queen, then at once a coin of yours. You need her before your last coin, or you lose.',
      seconds: 9,
      draw: queen,
    },
  ],
};
export default tutorial;
