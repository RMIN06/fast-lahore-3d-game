import {
  at,
  batsman,
  between,
  bike,
  board,
  bowl,
  box,
  building,
  burst,
  camera,
  carAbove,
  chance,
  change,
  cheer,
  circle,
  clamp,
  confetti,
  countDots,
  crouch,
  during,
  dust,
  ease,
  glow,
  hills,
  ink,
  label,
  land,
  lerp,
  line,
  looks,
  path,
  person,
  personAbove,
  plan,
  pop,
  ready,
  ring,
  run,
  shadow,
  sky,
  stamp,
  stand,
  steps,
  team,
  text,
  through,
  trail,
  tree,
} from '../kit';
import type { C, Camera, Look, Point, Pose, Spot } from '../kit';
import type { Tutorial } from '../types';

// Street cricket in the lane beside the parked bikes, with the sizes of the
// game (src/minigames/streetcricket). Metres: x to the right, z towards us; the
// bat is at z = 0, the bowler at -12.5, the chalk line at -7, the far fence at
// -22. The arrow is yellow and turns green at the moment of the swing.

const SIDE = 3.45,
  LINE = -7,
  FAR = -22;
const YELLOW = '#ffd23f',
  GREEN = '#5dff86';
const CHALK = '#fbf8ee';
const BOWLER = team('#c2452e', { bottom: '#5b2a22' }),
  BLUE = team('#3f6fa3'),
  GOLD = team('#d9a530'),
  PURPLE = team('#6b4f8f');

/** The ball: white tape with a red stripe. */
function tape(c: C, x: number, y: number, r: number, spin = 0) {
  circle(c, x, y, r, '#f8f4e8', ink.dark, Math.max(1.6, r * 0.2));
  at(c, x, y, { turn: spin * 360 }, () =>
    line(c, -r * 0.7, 0, r * 0.7, 0, '#c8402f', Math.max(2, r * 0.32)),
  );
}

/** Stumps of the street: a red crate on its end with a brick on top. */
function stumps(c: C, x: number, y: number, m: number, fall = 0, way = -1) {
  const w = 0.36 * m,
    h = 0.62 * m;
  shadow(c, x, y, w * 0.8, w * 0.2);
  at(
    c,
    x + (way * w) / 2,
    y,
    { turn: way * 84 * ease.bounce(clamp(fall)) },
    () => {
      const left = way > 0 ? -w : 0;
      box(c, left, -h, w, h, 3, '#8f2618', ink.dark, 3);
      for (let i = 0; i < 5; i += 1)
        box(c, left + 3, -h + 3 + (i * h) / 5, w - 6, h / 5 - 6, 2, '#d8452f');
      box(c, left + w / 2 - w * 0.09, -h, w * 0.18, h, 1, '#b3341f');
    },
  );
  const k = clamp(fall);
  at(
    c,
    x + way * k * 1.1 * m,
    y - h - 0.05 * m + k * (h - 0.02 * m) - 4 * 0.45 * m * k * (1 - k),
    { turn: way * 200 * k },
    () =>
      box(
        c,
        -0.12 * m,
        -0.05 * m,
        0.24 * m,
        0.1 * m,
        3,
        '#a65a3c',
        ink.dark,
        2.5,
      ),
  );
}

// ---- the lane, from behind the bat as in the game

const BACK = camera([0.55, 3.4, 8], [0.05, 0.3, -9], 62);

function mesh(c: C, cam: Camera, a: Spot, b: Spot, high: number, n: number) {
  const on = (k: number, y: number) =>
    cam.at(lerp(a[0], b[0], k), y, lerp(a[2], b[2], k));
  cam.fill(
    c,
    [a, b, [b[0], high, b[2]], [a[0], high, a[2]]],
    'rgba(214,226,232,.2)',
  );
  c.beginPath();
  for (let i = -3; i < n * 3; i += 1)
    for (const s of [0, 1]) {
      const p = clamp(i / (n * 3)),
        q = clamp((i + 3) / (n * 3));
      c.moveTo(...on(s ? p : q, 0.3));
      c.lineTo(...on(s ? q : p, high));
    }
  c.strokeStyle = 'rgba(240,246,248,.32)';
  c.lineWidth = 1.2;
  c.stroke();
  cam.fill(c, [a, b, [b[0], 0.35, b[2]], [a[0], 0.35, a[2]]], '#8c8a86');
  for (let i = 0; i <= n; i += 1) {
    const k = i / n,
      w = Math.max(
        2,
        0.07 * cam.px(lerp(a[0], b[0], k), 1, lerp(a[2], b[2], k)),
      );
    line(c, ...on(k, 0), ...on(k, high), '#e3e9ec', w);
  }
  line(c, ...on(0, high), ...on(1, high), '#f2f5f6', 3);
}
function lane(c: C, t: number) {
  sky(c, 'day', t, 130);
  hills(c, 132, '#7fae86', 4, 44);
  land(c, 128, '#86ab5f');
  building(c, 545, 144, 180, 66, { floors: 2, bays: 6, color: '#e9e4d8' });
  tree(c, 372, 152, 110, { t });
  tree(c, 236, 176, 160, { t: t + 1 });
  tree(c, 62, 222, 230, { t: t + 2 });
  tree(c, 850, 152, 116, { t: t + 3 });
  const cam = BACK;
  cam.fill(
    c,
    [
      [-SIDE, 0, FAR],
      [16, 0, FAR],
      [16, 0, 6],
      [-SIDE, 0, 6],
    ],
    '#b0a08e',
  );
  for (let z = FAR; z < 5; z += 1) {
    if (z % 2 === 0)
      cam.fill(
        c,
        [
          [-SIDE, 0, z],
          [16, 0, z],
          [16, 0, z + 1],
          [-SIDE, 0, z + 1],
        ],
        'rgba(90,70,60,.09)',
      );
  }
  for (let x = -3; x < 4; x += 1)
    cam.stripe(c, [x, 0, FAR], [x, 0, 5], 'rgba(70,55,55,.11)', 0.05);
  mesh(c, cam, [-SIDE, 0, FAR], [SIDE, 0, FAR], 2.6, 4);
  mesh(c, cam, [-SIDE, 0, FAR], [-SIDE, 0, 3], 2.6, 10);
  // The bikes under their roof are the wall at the right.
  for (let z = FAR + 1; z < 3; z += 1.45) {
    const [x, y] = cam.at(SIDE + 0.95, 0, z);
    bike(c, x, y, 1.85 * cam.px(SIDE, 0, z), {
      flip: true,
      color: ['#c4392c', '#2f4f8c', '#3a3f4a', '#c4392c'][
        Math.floor(chance(z) * 4)
      ]!,
    });
  }
  cam.fill(
    c,
    [
      [SIDE + 0.3, 2.7, FAR],
      [SIDE + 5, 2.9, FAR],
      [SIDE + 5, 2.9, 3],
      [SIDE + 0.3, 2.7, 3],
    ],
    '#93aaa8',
  );
  for (let z = FAR; z < 3; z += 2.5)
    cam.stripe(
      c,
      [SIDE + 0.3, 2.7, z],
      [SIDE + 5, 2.9, z],
      'rgba(40,60,70,.25)',
      0.12,
    );
  cam.stripe(c, [SIDE + 0.3, 2.7, FAR], [SIDE + 0.3, 2.7, 3], '#2f6b52', 0.22);
  for (const z of [-21, -14, -7]) {
    const w = Math.max(2, 0.1 * cam.px(SIDE, 1, z));
    line(
      c,
      ...cam.at(SIDE + 0.4, 0, z),
      ...cam.at(SIDE + 0.4, 2.7, z),
      '#d5dde0',
      w,
    );
  }
  cam.stripe(c, [-SIDE + 0.1, 0, LINE], [SIDE - 0.1, 0, LINE], CHALK, 0.11);
  cam.stripe(c, [-0.95, 0, -0.1], [0.95, 0, -0.1], CHALK, 0.07);
  cam.stripe(c, [-0.95, 0, -12], [0.95, 0, -12], CHALK, 0.09);
}
/** The arrow before the bat. `aim` in degrees, to the right is more. */
function chalkArrow(
  c: C,
  cam: Camera,
  aim: number,
  color: string,
  lit = 0,
  wide = 1,
) {
  const a = (aim * Math.PI) / 180,
    s = Math.sin(a),
    k = Math.cos(a);
  const on = (side: number, far: number): Spot => [
    side * k + far * s,
    0,
    -1.1 + side * s - far * k,
  ];
  if (lit > 0) {
    const [x, y] = cam.at(...on(0, 1.6));
    glow(c, x, y, 190, GREEN, 0.75 * lit);
  }
  const arrow = (grow: number, fill: string) => {
    const w = 0.09 * wide + grow,
      e = 0.3 * wide + grow * 2;
    cam.fill(c, [on(-w, -grow), on(-w, 2.3), on(w, 2.3), on(w, -grow)], fill);
    cam.fill(
      c,
      [on(-e, 2.25 - grow), on(0, 3.1 + grow * 2), on(e, 2.25 - grow)],
      fill,
    );
  };
  arrow(0.055, ink.dark);
  arrow(0, color);
}
function stands(
  c: C,
  cam: Camera,
  x: number,
  z: number,
  look: Look,
  t: number,
  pose: Pose = ready,
  turn = 90,
) {
  const [a, b] = cam.at(x, 0, z);
  return person(c, {
    x: a,
    y: b,
    h: 1.75 * cam.px(x, 0, z),
    look,
    t: t + x,
    pose,
    turn,
  });
}

/** You from behind, with the bat. k: 0 waits, 0.35 bat up, 0.55 the hit, 1 over. */
function you(c: C, k: number, t: number, joy = 0) {
  const x = -0.62;
  const [px, py] = BACK.at(x, 0, 0),
    h = 1.75 * BACK.px(x, 0, 0);
  const tap = k === 0 ? Math.sin(t * 6) * 2 : 0;
  const keys = (values: readonly (readonly [number, number])[]) =>
    through(k, values, ease.linear);
  const gx =
      px +
      h *
        keys([
          [0, 0.15],
          [0.35, 0.2],
          [0.55, 0.17],
          [0.78, 0.02],
          [1, -0.1],
        ]),
    gy =
      py -
      h *
        keys([
          [0, 0.4],
          [0.35, 0.62],
          [0.55, 0.44],
          [0.78, 0.66],
          [1, 0.76],
        ]);
  const turn =
    tap +
    keys([
      [0, 80],
      [0.35, -48],
      [0.55, 68],
      [0.78, -70],
      [1, -150],
    ]);
  const a = (turn * Math.PI) / 180,
    long = 0.44 * h;
  const blade = () =>
    at(c, gx, gy, { turn }, () => {
      const w = long * 0.085;
      box(
        c,
        -long * 0.12,
        -w * 0.4,
        long * 0.4,
        w * 0.8,
        w * 0.4,
        '#2d6b4f',
        ink.dark,
        2,
      );
      box(
        c,
        long * 0.24,
        -w,
        long * 0.7,
        w * 2,
        w * 0.6,
        '#edc98a',
        ink.dark,
        3,
      );
      box(c, long * 0.5, -w * 0.8, long * 0.16, w * 1.6, 2, '#e0483c');
    });
  if (k > 0.6) blade();
  person(c, {
    x: px,
    y: py,
    h,
    look: looks.you,
    turn: 306,
    t,
    mood: joy ? 'happy' : 'plain',
    pose: change(ready, {
      lean: 14 - 12 * between(k, 0.6, 1),
      twist: 20 * between(k, 0.5, 1),
    }),
    hands: {
      right: [gx, gy],
      left: [gx - Math.cos(a) * 0.05 * h, gy - Math.sin(a) * 0.05 * h],
    },
  });
  if (k <= 0.6) blade();
  for (const s of [0, -0.05])
    circle(
      c,
      gx + Math.cos(a) * s * h,
      gy + Math.sin(a) * s * h,
      0.032 * h,
      '#d39a6c',
      '#6b4a3a',
      1.8,
    );
}

/** Where the ball is on its way to the bat; it bounces once. k 0..1. */
function coming(k: number, x0 = 0.55): Spot {
  const drop = 0.68,
    z = lerp(-12.3, -0.35, k),
    x = lerp(x0, -0.12, k);
  if (k < drop) return [x, 2.15 * (1 - (k / drop) ** 1.7) + 0.04, z];
  const s = (k - drop) / (1 - drop);
  return [x, 0.04 + s * (1.45 - 0.85 * s), z];
}
const HIT = BACK.at(-0.12, 0.62, -0.35);
/** The way after the hit: [part of the time, x, z, how high it jumps before that]. */
type Hop = readonly [k: number, x: number, z: number, high: number];
function goes(k: number, hops: readonly Hop[]): Spot {
  let from: Hop = [0, -0.12, -0.35, 0];
  for (const [i, to] of hops.entries()) {
    if (k <= to[0]) {
      const s = clamp((k - from[0]) / (to[0] - from[0])),
        low = i === 0 ? 0.62 * (1 - s) : 0;
      return [
        lerp(from[1], to[1], s),
        0.04 + low + 4 * to[3] * s * (1 - s),
        lerp(from[2], to[2], s),
      ];
    }
    from = to;
  }
  return [from[1], 0.04, from[2]];
}
function flies(
  c: C,
  cam: Camera,
  where: (t: number) => Spot,
  t: number,
  least = 7,
) {
  const [x, , z] = where(t),
    [gx, gy] = cam.at(x, 0, z),
    size = (s: Spot) => Math.max(least, 0.055 * cam.px(...s));
  shadow(c, gx, gy, size(where(t)) * 1.3);
  const [bx, by] = cam.at(...where(t));
  trail(c, (s) => cam.at(...where(s)), t, size(where(t)));
  tape(c, bx, by, size(where(t)), t * 2);
}
/** The bowler runs in and lets the ball go at `away`. */
function bowls(c: C, t: number, away: number) {
  const k = between(t, away - 1.15, away, ease.linear),
    z = lerp(-16, -12.7, k),
    going = t > away - 1.15 && t < away - 0.42;
  const pose =
    t < away - 0.42
      ? going
        ? run(steps((z + 16) * 42, 74, 'run'))
        : stand
      : bowl(between(t, away - 0.42, away + 0.42, ease.linear));
  stands(c, BACK, 0.6, z, BOWLER, t, t > away + 0.42 ? ready : pose, 100);
}
/** The words that stand where it happened, as in the game. */
function call(
  c: C,
  words: string,
  x: number,
  y: number,
  show: number,
  out = false,
) {
  label(c, words, x, y, {
    size: 34,
    show,
    back: out ? '#8f1f16' : '#0e5b2e',
    weight: 800,
  });
}
const swing = (t: number, hit: number) =>
  t < hit
    ? 0.35 * between(t, hit - 0.7, hit - 0.25) +
      0.2 * between(t, hit - 0.16, hit, ease.in)
    : 0.55 + 0.45 * between(t, hit, hit + 0.45, ease.out);

// ---- 1

const SIDE_SHOT: readonly Hop[] = [
  [0.3, -0.9, -4.6, 0.25],
  [0.62, -2.1, -9.6, 0.6],
  [0.86, -3.35, -13.6, 0.35],
  [1, -2.6, -14.6, 0.12],
];
function aimOf(c: C, t: number) {
  const away = 1.5,
    hit = 2.75,
    end = 4.3;
  lane(c, t);
  const cheers = t > 4.1;
  stands(c, BACK, 1.0, -20.3, PURPLE, t);
  bowls(c, t, away);
  stands(
    c,
    BACK,
    -1.5,
    -9.4,
    GOLD,
    t,
    t > 3.4 ? change(crouch, { armL: [70, 50, 10] }) : ready,
    70,
  );
  stands(c, BACK, 1.95, -5.2, BLUE, t, ready, 120);
  chalkArrow(
    c,
    BACK,
    -17,
    Math.abs(t - hit) < 0.18 ? GREEN : YELLOW,
    during(t, hit - 0.2, hit + 0.2, 0.08),
  );
  const where = (s: number): Spot =>
    s < hit
      ? coming(clamp((s - away) / (hit - away)))
      : goes(clamp((s - hit) / (end - hit)), SIDE_SHOT);
  if (t > away) flies(c, BACK, where, t);
  const [wx, wy] = BACK.at(-3.35, 0.3, -13.6);
  burst(c, wx, wy, between(t, 4.05, 4.5), 50);
  dust(c, wx, wy, between(t, 4.05, 4.7), 40);
  you(c, swing(t, hit), t, cheers ? 1 : 0);
  burst(c, ...HIT, between(t, hit, hit + 0.35), 60);
  const [sx, sy] = BACK.at(0, 0, 1.05);
  stumps(c, sx, sy, BACK.px(0, 0, 1.05));
  call(c, 'To the side: 2', 300, 118, pop(t, 4.2));
  board(c, `${t < 4.4 ? 0 : 2} of 8`, 480, 46);
  if (t < 1.4) {
    const [yx, yy] = BACK.at(-0.62, 1.7, 0),
      [bx, by] = BACK.at(0.6, 2.1, -14);
    label(c, 'you', yx - 96, yy - 14, { show: pop(t, 0.2), back: '#127f8b' });
    label(c, 'bowler', bx + 62, by - 4, { show: pop(t, 0.4), back: '#8c2f1f' });
  }
}

// ---- 2: from above

const TOP = plan({ metres: 26.6, z: -9.7, turned: true, mid: [480, 292] });
interface Way {
  from: number;
  to: Point;
  mid: Point;
  runs: number;
  tone: string;
  /** Where the number stands. */
  at: Point;
}
const WAYS: readonly Way[] = [
  {
    from: 0.4,
    mid: [0.5, -4],
    to: [1, -9],
    runs: 1,
    tone: '#2f66c8',
    at: [0.2, -8.6],
  },
  {
    from: 2.2,
    mid: [-1.4, -5],
    to: [-3.3, -11.5],
    runs: 2,
    tone: '#23874a',
    at: [-3.4, -11.5],
  },
  {
    from: 4,
    mid: [1.4, -6],
    to: [4.7, -15],
    runs: 3,
    tone: '#8a4fb0',
    at: [4.7, -15],
  },
  {
    from: 5.8,
    mid: [-0.4, -9],
    to: [-0.6, -21.9],
    runs: 4,
    tone: '#c4392c',
    at: [-0.6, -21.7],
  },
];
function above(c: C, t: number) {
  c.fillStyle = '#7ba258';
  c.fillRect(0, 0, 960, 540);
  c.fillStyle = 'rgba(50,90,40,.25)';
  for (let i = 0; i < 60; i += 1)
    c.fillRect(chance(i) * 960, chance(i + 80) * 540, 14, 4);
  const cam = TOP;
  const area = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    color: string,
  ) =>
    cam.fill(
      c,
      [
        [x0, 0, z0],
        [x1, 0, z0],
        [x1, 0, z1],
        [x0, 0, z1],
      ],
      color,
    );
  area(-SIDE, FAR, 8, 4, '#b0a08e');
  for (let z = FAR; z < 3; z += 2)
    area(-SIDE, z, SIDE, z + 1, 'rgba(90,70,60,.1)');
  // What counts lights up when a ball has been there.
  const lit = WAYS.map((w) => between(t, w.from + 1, w.from + 1.3));
  area(-SIDE, FAR, SIDE, LINE, `rgba(47,102,200,${0.26 * lit[0]!})`);
  cam.stripe(c, [-SIDE, 0, LINE], [SIDE, 0, LINE], CHALK, 0.2);
  cam.stripe(c, [-0.95, 0, -0.1], [0.95, 0, -0.1], CHALK, 0.14);
  for (let z = FAR + 0.6; z < 2.4; z += 1.12) {
    const [x, y] = cam.at(SIDE + 0.95, 0, z);
    carAbove(c, x, y, 60, {
      kind: 'bike',
      turn: -90,
      color: chance(z * 3) > 0.4 ? '#c4392c' : '#34486e',
    });
  }
  const wall = (a: Spot, b: Spot, k: number, color: string) => {
    cam.stripe(c, a, b, ink.dark, 0.44);
    cam.stripe(c, a, b, '#e8eef0', 0.26);
    if (k > 0) {
      c.save();
      c.globalAlpha *= k;
      cam.stripe(c, a, b, color, 0.36);
      c.restore();
    }
  };
  wall([-SIDE, 0, FAR], [-SIDE, 0, 2.6], lit[1]!, '#3fbf6c');
  wall([-SIDE, 0, FAR], [SIDE, 0, FAR], lit[3]!, '#ff6a55');
  wall([-SIDE, 0, 2.6], [SIDE, 0, 2.6], 0, '#fff');
  text(c, 'fence', 330, 146, { size: 24, color: ink.white, edge: ink.dark });
  text(c, 'parked bikes', 330, 512, {
    size: 24,
    color: ink.white,
    edge: ink.dark,
  });
  const [lx, ly] = cam.at(-2.7, 0, LINE);
  text(c, 'white line', lx - 62, ly, {
    size: 22,
    color: ink.white,
    edge: ink.dark,
  });

  const [kx, ky] = cam.at(0, 0, 1.05);
  box(c, kx - 10, ky - 9, 20, 18, 3, '#d8452f', ink.dark, 2.5);
  const stay = (x: number, z: number, look: Look, turn: number) => {
    const [a, b] = cam.at(x, 0, z);
    personAbove(c, { x: a, y: b, size: 32, look, turn, pose: ready });
  };
  stay(1.95, -5.2, BLUE, 200);
  stay(-1.5, -9.4, GOLD, 165);
  stay(1.6, -19.6, PURPLE, 180);
  stay(0.8, -11.9, BOWLER, 180);
  const [yx, yy] = cam.at(-0.55, 0, 0);
  personAbove(c, {
    x: yx,
    y: yy,
    size: 36,
    look: looks.you,
    turn: 30,
    pose: ready,
  });
  for (const w of WAYS) {
    const k = between(t, w.from, w.from + 1.1, ease.linear);
    if (k <= 0) continue;
    const from = cam.at(0, 0, -0.5),
      mid = cam.at(w.mid[0], 0, w.mid[1]),
      to = cam.at(w.to[0], 0, w.to[1]);
    path(c, [from, mid, to], { show: k, color: w.tone, width: 7, dash: 0 });
    if (k < 1) {
      const [x, y] = path(c, [from, mid, to], {
        show: k,
        color: ink.white,
        width: 3,
        dash: 0,
      });
      tape(c, x, y, 11, k * 4);
    }
  }
  // The numbers lie over all the lines.
  for (const w of WAYS) {
    const [nx, ny] = cam.at(w.at[0], 0, w.at[1]);
    at(c, clamp(nx, 40, 916), ny, { size: pop(t, w.from + 1.05) }, () => {
      circle(c, 0, 4, 36, 'rgba(12,16,44,.35)');
      circle(c, 0, 0, 34, w.tone, ink.white, 5);
      text(c, String(w.runs), 0, 3, {
        size: 46,
        color: ink.white,
        weight: 800,
      });
    });
  }
  const now = WAYS.reduce((n, w, i) => (t > w.from + 0.9 ? i : n), -1);
  const words = [
    'past the line: 1 run',
    'fence or bikes: 2 runs',
    'lost behind the bikes: 3 runs',
    'far end: 4 runs',
  ];
  if (now >= 0)
    label(c, words[now]!, 440, 62, {
      size: 34,
      show: pop(t, WAYS[now]!.from + 0.9),
      back: WAYS[now]!.tone,
    });
}

// ---- 3

function turnIt(c: C, t: number) {
  const aim = through(t, [
    [0.6, 0],
    [1.4, 24],
    [2.2, -6],
    [2.9, -19],
    [3.5, -19],
    [4, 4],
    [4.5, 4],
    [5, -19],
  ]);
  lane(c, t);
  stands(c, BACK, 1.0, -20.3, PURPLE, t);
  stands(c, BACK, 0.6, -13.4, BOWLER, t, stand);
  const gap =
    between(t, 2.7, 3) * (1 - between(t, 3.5, 3.7)) + between(t, 4.9, 5.2);
  const a = (aim * Math.PI) / 180;
  const way = [3.4, 6.4, 9.4, 12].map((far) =>
    BACK.at(far * Math.sin(a), 0, -1.1 - far * Math.cos(a)),
  );
  path(c, way, { t, color: ink.white, width: 6, head: true });
  const [gx, gy] = BACK.at(-2.6, 0, -8);
  ring(c, gx, gy, 46, t, { color: GREEN, show: gap });
  stands(c, BACK, 0.2, -8.6, GOLD, t, ready, 90);
  stands(c, BACK, 1.95, -5.2, BLUE, t, ready, 120);
  chalkArrow(c, BACK, aim, YELLOW);
  you(c, 0, t);
  const [sx, sy] = BACK.at(0, 0, 1.05);
  stumps(c, sx, sy, BACK.px(0, 0, 1.05));
  label(c, 'nobody here', gx - 10, gy - 74, {
    size: 28,
    show: gap,
    back: '#23774a',
  });
}

// ---- 4: from the side, so that the moment can be seen

const FLANK = camera([9.2, 1.9, -1.8], [0, 1.5, -1.8], 48);
function flank(c: C, t: number) {
  const cam = FLANK;
  sky(c, 'day', t, 300);
  hills(c, 302, '#7fae86', 9, 74);
  land(c, 300, '#86ab5f');
  tree(c, 70, 336, 270, { t });
  tree(c, 500, 326, 220, { t: t + 2 });
  tree(c, 820, 336, 290, { t: t + 1, kind: 'tall' });
  const area = (x0: number, x1: number, color: string) =>
    cam.fill(
      c,
      [
        [x0, 0, -14],
        [x1, 0, -14],
        [x1, 0, 9],
        [x0, 0, 9],
      ],
      color,
    );
  area(-SIDE, 7.5, '#b0a08e');
  for (let z = -13; z < 9; z += 1)
    cam.stripe(c, [-SIDE, 0, z], [7.5, 0, z], 'rgba(70,55,55,.13)', 0.05);
  for (let x = -3; x < 7; x += 1)
    cam.stripe(c, [x, 0, -14], [x, 0, 9], 'rgba(70,55,55,.13)', 0.05);
  mesh(c, cam, [-SIDE, 0, 9], [-SIDE, 0, -14], 2.6, 9);
  cam.stripe(c, [-0.95, 0, -0.2], [0.95, 0, -0.2], CHALK, 0.08);
}
const BAT_X = FLANK.at(0, 0, 0)[0] - 12,
  BAT_Y = FLANK.at(0, 0, 0)[1] + 8;
/** The same for every ball: from the right, one bounce, to the bat and past it. */
function passes(k: number): Point {
  const floor = BAT_Y - 10,
    meet = BAT_X + 88;
  if (k < 0.62) {
    const s = k / 0.62;
    return [lerp(1010, 590, s), floor - 190 * (1 - s ** 1.8)];
  }
  const s = (k - 0.62) / 0.38;
  return [lerp(590, meet, s), floor - 118 * s * (1.72 - s)];
}
function moment(c: C, t: number) {
  const hits = [1.75, 5.7] as const;
  const early = 1.05;
  flank(c, t);
  const second = t > 3.9,
    hit = hits[second ? 1 : 0],
    from = hit - 1.35;
  // The players at the fence look on.
  person(c, {
    x: 700,
    y: 404,
    h: 156,
    look: BLUE,
    pose: t > 2.2 && t < 3.7 ? cheer : ready,
    turn: 160,
    t,
    mood: t > 2.2 && t < 3.7 ? 'happy' : 'plain',
  });
  person(c, {
    x: 420,
    y: 400,
    h: 152,
    look: GOLD,
    pose: t > 2.2 && t < 3.7 ? cheer : ready,
    turn: 90,
    t: t + 1,
    mood: t > 2.2 && t < 3.7 ? 'happy' : 'plain',
  });
  const lit = during(t, hit - 0.24, hit + 0.16, 0.07);
  chalkArrow(c, FLANK, 0, lit > 0.3 ? GREEN : YELLOW, lit, 2);
  const fall = second ? 0 : between(t, 1.98, 2.7, ease.linear);
  const [sx] = FLANK.at(0, 0, 1.05);
  stumps(c, sx, BAT_Y, FLANK.px(0, 0, 0) * 1.05, fall);
  const k = second
    ? swing(t, hit)
    : t < early
      ? 0.35 * between(t, early - 0.45, early - 0.05)
      : 0.35 + 0.65 * between(t, early, early + 0.4);
  const settle = !second && t > 3 ? 1 - between(t, 3.2, 3.8) : 1;
  batsman(c, {
    x: BAT_X,
    y: BAT_Y,
    h: 218,
    look: looks.you,
    shot: 'drive',
    k: k * settle,
    t,
    mood:
      !second && t > 2 && t < 3.6
        ? 'oh'
        : second && t > 5.9
          ? 'happy'
          : 'plain',
  });
  // The ball.
  const where = (s: number): Point => {
    const p = (s - from) / (hit - from);
    if (p <= 1) return passes(Math.max(0, p));
    const [mx, my] = passes(1);
    const after = s - hit;
    if (!second) {
      const q = clamp(after / 0.23);
      if (q < 1) return [lerp(mx, sx + 12, q), my + 6 * q];
      const r = clamp((after - 0.23) / 0.6);
      return [sx + 12 + 60 * r, lerp(my + 6, BAT_Y - 8, ease.bounce(r))];
    }
    const q = after / 0.55;
    if (q < 1) return [lerp(mx, 640, q), lerp(my, BAT_Y - 8, q * q)];
    const r = after / 0.55 - 1;
    return [640 + 330 * r, BAT_Y - 8 - 160 * r * (1.3 - r)];
  };
  if (t > from) {
    const [bx, by] = where(t);
    if (bx < 1000) {
      shadow(c, bx, BAT_Y + 2, 14);
      trail(c, where, t, 11);
      tape(c, bx, by, 11, t * 2);
    }
  }
  const [mx, my] = passes(1);
  if (!second) {
    burst(c, sx, BAT_Y - 60, between(t, 1.98, 2.4), 60);
    label(c, 'too early', BAT_X + 60, 128, {
      size: 26,
      show: during(t, early, 1.75, 0.1),
    });
    call(c, 'Bowled!', 330, 78, pop(t, 2.1) * (1 - between(t, 3.6, 3.8)), true);
    stamp(c, 'cross', 330, 150, pop(t, 2.2) * (1 - between(t, 3.6, 3.8)), 40);
  } else {
    burst(c, mx, my, between(t, hit, hit + 0.4), 74);
    call(c, 'Now!', 330, 78, pop(t, hit - 0.22) * (1 - between(t, 6.2, 6.3)));
    call(c, 'Good hit', 330, 78, pop(t, 6.35));
    stamp(c, 'tick', 330, 150, pop(t, 6.1), 40);
  }
}

// ---- 5

const FULL: readonly Hop[] = [
  [0.75, 3.3, -12.5, 1.55],
  [1, 2.5, -13.2, 0],
];
const SOFT: readonly Hop[] = [
  [0.3, -0.7, -3.6, 0.05],
  [0.5, -1.15, -5.6, 0.16],
  [1, -2.3, -10.4, 0],
];
function bounce(c: C, t: number) {
  const second = t > 3.9;
  const away = second ? 4.3 : 0.25,
    hit = second ? 5.3 : 1.25,
    end = hit + (second ? 1.7 : 1.15);
  lane(c, t);
  const smile = !second && t > 2.4;
  stands(c, BACK, 1.0, -20.3, PURPLE, t, smile ? cheer : ready);
  if (second) bowls(c, t, away);
  else
    stands(
      c,
      BACK,
      0.6,
      -12.7,
      BOWLER,
      t,
      t < 0.67
        ? bowl(between(t, -0.17, 0.67, ease.linear))
        : smile
          ? cheer
          : ready,
      100,
    );
  stands(c, BACK, -0.4, -9.4, GOLD, t, smile ? cheer : ready);
  chalkArrow(
    c,
    BACK,
    second ? -13 : 17,
    Math.abs(t - hit) < 0.18 ? GREEN : YELLOW,
    during(t, hit - 0.2, hit + 0.2, 0.08),
  );
  const where = (s: number): Spot =>
    s < hit
      ? coming(clamp((s - away) / (hit - away)))
      : goes(clamp((s - hit) / (end - hit)), second ? SOFT : FULL);
  if (t > away && (second || t < 3.8)) flies(c, BACK, where, t);
  stands(c, BACK, 1.95, -5.2, BLUE, t, smile ? cheer : ready, 120);
  const [wx, wy] = BACK.at(3.3, 0.5, -12.5);
  burst(c, wx, wy, between(t, 2.1, 2.55), 56);
  you(c, swing(t, hit), t);
  burst(c, ...HIT, between(t, hit, hit + 0.35), second ? 34 : 60);
  const [sx, sy] = BACK.at(0, 0, 1.05);
  stumps(c, sx, sy, BACK.px(0, 0, 1.05));
  const first = 1 - between(t, 3.7, 3.9);
  call(c, 'On the full: out', 480, 64, pop(t, 2.25) * first, true);
  stamp(c, 'cross', 480, 138, pop(t, 2.4) * first, 40);
  const [jx, jy] = BACK.at(-0.7, 0, -3.6);
  ring(c, jx, jy, 30, t, { show: during(t, 5.75, 6.7), color: GREEN });
  label(c, 'bounces first', jx + 150, jy + 2, {
    size: 26,
    show: during(t, 5.8, 7.2, 0.2),
    back: '#23774a',
  });
  call(c, 'Past the line: 1', 480, 64, pop(t, 6.6));
  stamp(c, 'tick', 480, 138, pop(t, 6.75), 40);
}

// ---- 6

const STRAIGHT: readonly Hop[] = [
  [0.32, -0.35, -6.2, 0.3],
  [0.6, -0.55, -12.4, 0.8],
  [0.92, -0.75, -21.8, 0.6],
  [1, -0.8, -20.8, 0.1],
];
function reach(c: C, t: number) {
  const away = 1.4,
    hit = 2.6,
    end = 4.3,
    won = 4.15;
  lane(c, t);
  const sad = t > won;
  stands(c, BACK, 1.9, -20.3, PURPLE, t, sad ? stand : ready);
  bowls(c, t, away);
  stands(c, BACK, -2.1, -9.4, GOLD, t, ready, 60);
  stands(c, BACK, 1.95, -5.2, BLUE, t, ready, 120);
  chalkArrow(
    c,
    BACK,
    -2,
    Math.abs(t - hit) < 0.18 ? GREEN : YELLOW,
    during(t, hit - 0.2, hit + 0.2, 0.08),
  );
  const where = (s: number): Spot =>
    s < hit
      ? coming(clamp((s - away) / (hit - away)))
      : goes(clamp((s - hit) / (end - hit)), STRAIGHT);
  if (t > away) flies(c, BACK, where, t);
  const [wx, wy] = BACK.at(-0.75, 0.3, -21.8);
  burst(c, wx, wy, between(t, 4.1, 4.6), 60);
  you(c, swing(t, hit), t, sad ? 1 : 0);
  burst(c, ...HIT, between(t, hit, hit + 0.35), 60);
  const [sx, sy] = BACK.at(0, 0, 1.05);
  stumps(c, sx, sy, BACK.px(0, 0, 1.05));
  confetti(c, t, won + 0.2);
  board(c, `${t < won + 0.2 ? 4 : 8} of 8`, 480, 46);
  text(c, 'chances', 160, 32, { size: 24, color: ink.white, edge: ink.dark });
  countDots(c, 160, 68, 3, 2, '#ff8a5c');
  call(c, 'Far end: 4', 480, 122, pop(t, won) * (1 - between(t, 5.3, 5.5)));
  call(c, 'Round won!', 480, 122, pop(t, 5.5));
}

const click = (hit: number): readonly [number, number] => [
  hit - 0.05,
  hit + 0.25,
];
const tutorial: Tutorial = {
  id: 'streetcricket',
  theme: { back: '#6d5f52', main: '#c4392c', accent: '#ffd23f' },
  steps: [
    {
      title: 'Hit the ball away',
      text: 'The bowler throws the ball at you, and you hit it with the bat. Nobody runs: you get runs for the place it reaches.',
      seconds: 6.4,
      draw: aimOf,
    },
    {
      title: 'What gives runs',
      text: 'Past the white line is 1, the fence or the bikes at the side 2, lost behind the bikes 3, and the far end 4.',
      seconds: 8.4,
      draw: above,
    },
    {
      title: 'Turn the arrow',
      text: 'The yellow arrow shows where your shot goes. Turn it with the mouse, or with A and D, to where nobody stands.',
      seconds: 6.6,
      keys: [
        { key: 'Mouse', down: [[0.6, 2.9]] },
        { key: 'D', down: [[3.5, 4]] },
        { key: 'A', down: [[4.5, 5]] },
      ],
      draw: turnIt,
    },
    {
      title: 'Click when it turns green',
      text: 'The arrow is green when the ball is at the bat. Too early, and you miss: the ball hits the red crate and you are out.',
      seconds: 7.8,
      keys: [{ key: 'Left click', down: [[1.05, 1.35], click(5.7)] }],
      draw: moment,
    },
    {
      title: 'It must bounce first',
      text: 'Straight into a wall or a hand, and you are out. Right click plays a soft push: it stays low, so it is safer.',
      seconds: 8.2,
      keys: [
        { key: 'Left click', down: [click(1.25)] },
        { key: 'Right click', down: [click(5.3)] },
      ],
      draw: bounce,
    },
    {
      title: 'Reach the target',
      text: 'Make the runs on the board before your balls or your 3 chances are gone. There are three rounds, each a little harder.',
      seconds: 7.4,
      keys: [{ key: 'Left click', down: [click(2.6)] }],
      draw: reach,
    },
  ],
};
export default tutorial;
