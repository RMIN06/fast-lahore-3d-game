import {
  SIDES,
  windows,
  type Way as Side,
} from '../../minigames/cricket/batting';
import { KINDS, RUNUP, GREEN, LINE } from '../../minigames/cricket/bowling';
import {
  at,
  ball,
  bat,
  batsman,
  between,
  bowl,
  box,
  building,
  burst,
  camera,
  change,
  cheer,
  circle,
  confetti,
  court,
  during,
  dust,
  ease,
  fly,
  hills,
  ink,
  label,
  land,
  lerp,
  line,
  mouse,
  oval,
  person,
  pointer,
  pop,
  poses,
  reachUp,
  ready,
  ring,
  run,
  sad,
  shade,
  shape,
  shout,
  sky,
  stamp,
  stand,
  steps,
  stumps,
  team,
  text,
  throwOver,
  through,
  trail,
  tree,
  wide,
} from '../kit';
import type { C, Camera, Look, Mood, Point, Pose, Shot, Spot } from '../kit';
import type { Tutorial } from '../types';

// Cricket for somebody who has never seen it. One function for each step, in
// the order of the list at the end, and every step stands alone: change, swap
// or leave out one without touching the others.
//   1 aim   2 timing   3 direction   4 run   5 bowl   6 out   7 win
// The sides for the arrow, the widths of the green and the names of the balls
// come from the game itself. Its colours are those of sports/tv.css.

const TV = {
  kit: '#17409c',
  theirs: '#9a3b22',
  chalk: '#f7f6f1',
  ink: '#101a33',
  leather: '#a91f2c',
  lamp: '#ffd23f',
  go: '#2fae5f',
  clay: '#c9ac78',
} as const;
/** The arrow of the game: does the direction suit the ball? */
const ARROW = { right: '#46d973', fair: '#ffc04a', wrong: '#ff5a45' } as const;

/** You bat and bowl in turquoise, as in all films; they wear white and red caps. */
const YOU: Look = team('#1aa6b4', { bottom: '#f3eee4', helmet: '#24356f' });
const YOU_BOWL: Look = team('#1aa6b4', { bottom: '#f3eee4', cap: '#24356f' });
const MATE: Look = team('#5f9fc4', {
  bottom: '#f3eee4',
  helmet: '#24356f',
  skin: '#e3ae82',
});
const FRIEND: Look = team('#5f9fc4', { bottom: '#f3eee4', cap: '#24356f' });
const THEY: Look = team('#efece2', { bottom: '#5a4a48', cap: '#8c2a22' });
const THEY_TWO: Look = { ...THEY, skin: '#b27a50', beard: true };
const THEY_BAT: Look = team('#b0492f', {
  bottom: '#f3eee4',
  helmet: '#5a1c18',
});
const UMPIRE: Look = { wear: 'shirt', top: '#2b3138', bottom: '#23272e' };

// ---- signs of the real screen

/** The slanted plate of the television strip; x is its left edge. */
function plate(c: C, x: number, y: number, w: number, h: number, fill: string) {
  const s = h * 0.09;
  shape(
    c,
    [
      [x + s, y - h / 2],
      [x + w + s, y - h / 2],
      [x + w - s, y + h / 2],
      [x - s, y + h / 2],
    ],
    fill,
  );
}
/** FOUR blue, SIX yellow, out red: the great words of the game. */
function great(
  c: C,
  words: string,
  sort: 'four' | 'six' | 'out',
  x: number,
  y: number,
  show: number,
  size = 74,
) {
  if (show <= 0) return;
  at(c, x, y, { size: show }, () => {
    const w = wide(c, words, size, 800) + size * 0.9;
    plate(c, -w / 2 + 3, 5, w, size * 1.18, 'rgba(12,16,44,.3)');
    plate(
      c,
      -w / 2,
      0,
      w,
      size * 1.18,
      sort === 'four' ? TV.kit : sort === 'six' ? TV.lamp : TV.leather,
    );
    text(c, words, 0, 2, {
      size,
      weight: 800,
      color: sort === 'six' ? TV.ink : TV.chalk,
    });
  });
}
/** What your partner shouts: green yes, red no. */
function call(
  c: C,
  words: string,
  good: boolean,
  x: number,
  y: number,
  k: number,
) {
  if (k <= 0) return;
  at(c, x, y, { size: k }, () => {
    const w = wide(c, words, 30) + 46;
    plate(c, -w / 2, 0, w, 50, good ? '#15803f' : TV.leather);
    text(c, words, 0, 1, { size: 30, color: '#ffffff' });
  });
}
interface Bar {
  fair: readonly [number, number];
  green: readonly [number, number];
  over: number;
}
/** The bar of the game: the pitch, a green part, and the ball that runs along it. */
function clock(
  c: C,
  b: Bar,
  needle: number,
  how: {
    x?: number;
    y?: number;
    w?: number;
    words?: boolean;
    hit?: number;
  } = {},
) {
  const { x = 480, y = 508, w = 470, words = true, hit = 0 } = how,
    h = 26,
    left = x - w / 2,
    put = (k: number) => left + Math.min(1, Math.max(0, k)) * w;
  box(c, left - 4, y - h / 2 - 1, w + 8, h + 10, 17, 'rgba(12,16,44,.35)');
  box(c, left - 4, y - h / 2 - 4, w + 8, h + 8, 17, TV.chalk);
  c.save();
  c.beginPath();
  c.roundRect(left, y - h / 2, w, h, 13);
  c.clip();
  const part = (from: number, to: number, color: string) => {
    c.fillStyle = color;
    c.fillRect(put(from), y - h / 2, put(to) - put(from), h);
  };
  part(0, 1, TV.clay);
  part(b.fair[0], b.fair[1], TV.lamp);
  part(b.green[0], b.green[1], hit > 0 ? shade(TV.go, 0.5 * hit) : TV.go);
  part(b.over, 1, TV.leather);
  c.restore();
  if (words) {
    text(c, 'Early', left + 38, y + 1, { size: 19, color: TV.ink });
    text(c, 'Late', left + w - 42, y + 1, { size: 19, color: TV.ink });
  }
  const n = put(needle);
  circle(c, n, y + 2, 21, 'rgba(12,16,44,.35)');
  ball(c, 'cricket', n, y, 19);
  line(c, n, y - 16, n, y + 16, '#ffffff', 3);
}

// ---- behind the batter, as in the game

/** Lines of the game in metres: the crease one stands at, and the stumps. */
const CREASE = 8.84,
  STUMPS = 10.06;
const BACK = camera([-0.95, 2.75, 15.4], [0.1, 0.72, 0.56], 68, [480, 240]);
const RAD = Math.PI / 180;
/** `deg` as the batter sees it: 0 over the bowler, + right, - left. */
const out = (deg: number, m: number): readonly [x: number, z: number] => [
  Math.sin(deg * RAD) * m,
  CREASE - Math.cos(deg * RAD) * m,
];
const ROPE = 46;
const man = (
  c: C,
  cam: Camera,
  x: number,
  z: number,
  look: Look,
  more: {
    pose?: Pose;
    turn?: number;
    mood?: Mood;
    t?: number;
    tall?: number;
  } = {},
) => {
  const [px, py] = cam.at(x, 0, z);
  return person(c, {
    x: px,
    y: py,
    h: (more.tall ?? 1.78) * cam.px(x, 0, z),
    look,
    turn: 90,
    ...more,
  });
};
/** Red and white, as the rope lies round the ground. */
function rope(c: C, cam: Camera, from: number, to: number) {
  for (let a = from; a < to; a += 2) {
    const [x, z] = out(a, ROPE),
      [p, q] = out(a + 2, ROPE);
    const [x1, y1] = cam.at(x, 0.12, z),
      [x2, y2] = cam.at(p, 0.12, q);
    line(c, x1, y1, x2, y2, (a / 2) % 2 ? '#d8433a' : '#fffaf0', 5);
  }
}
function behind(c: C, t: number) {
  const horizon = 143;
  sky(c, 'day', t, horizon);
  building(c, -20, horizon + 4, 300, 62, {
    color: '#b8685a',
    floors: 2,
    bays: 9,
    door: false,
  });
  building(c, 690, horizon + 4, 300, 92, { floors: 3, bays: 8, door: false });
  for (const [x, h] of [
    [300, 84],
    [372, 70],
    [436, 92],
    [520, 76],
    [596, 90],
    [668, 78],
    [902, 74],
  ] as const)
    tree(c, x, horizon + 7, h, { t });
  land(c, horizon + 4, ink.grass);
  court(c, BACK, 'cricket', { color: '#cdb186' });
  rope(c, BACK, -56, 56);
}
/** The far end: umpire, stumps, your partner and the men in the field. */
function field(c: C, t: number, gone = -1) {
  const spots = [
    [27, 32],
    [-20, 33],
    [48, 15],
    [-52, 15],
  ] as const;
  spots.forEach(([deg, m], i) => {
    if (i === gone) return;
    const [x, z] = out(deg, m);
    man(c, BACK, x, z, i % 2 ? THEY_TWO : THEY, { pose: ready, t: t + i });
  });
  man(c, BACK, -0.65, -12.4, UMPIRE, { t });
  const [sx, sy] = BACK.at(0, 0, -STUMPS);
  stumps(c, sx, sy, 0.72 * BACK.px(0, 0, -STUMPS));
  man(c, BACK, -1.9, -8.6, MATE, { t, pose: stand });
}
/** Runs in, and the ball leaves at `let` (s). */
function bowler(c: C, t: number, let_: number) {
  const k = between(t, let_ - 0.9, let_, ease.linear);
  const z = lerp(-14.2, -8.9, k);
  const [, y] = BACK.at(0.6, 0, z);
  const h = 1.85 * BACK.px(0.6, 0, z);
  const pose =
    t < let_ - 0.35
      ? k > 0
        ? run(k * 2.4)
        : stand
      : bowl(between(t, let_ - 0.35, let_ + 0.45, ease.linear));
  person(c, { x: BACK.at(0.6, 0, z)[0], y, h, look: THEY, turn: 90, pose, t });
}
/**
 * The way of a ball from the hand to the bat (s = 1), and on to the stumps.
 * `x`: where it lands and where it is at the bat (+ is the right side).
 */
const way =
  (landX: number, batX: number, length: number, high: number) =>
  (s: number): Spot => {
    const from = -8.7,
      end = 8.3,
      z = lerp(from, end, s),
      k = 1 - length;
    if (s < k)
      return [lerp(0.55, landX, s / k), 2.2 * (1 - (s / k) ** 2) + 0.05, z];
    const q = (s - k) / (1 - k);
    return [
      lerp(landX, batX, q),
      0.05 + high * Math.sin(Math.min(1.5, q * 1.3)),
      z,
    ];
  };
function fling(c: C, where: (t: number) => Spot, t: number) {
  const on = (s: number): Point => BACK.at(...where(s));
  const [x, y, z] = where(t),
    r = Math.max(5.5, 0.085 * BACK.px(x, y, z));
  const [gx, gy] = BACK.at(x, 0, z);
  oval(c, gx, gy, r * 1.1, r * 0.4, 'rgba(16,20,48,.35)');
  trail(c, on, t, r * 0.8);
  const [px, py] = on(t);
  ball(c, 'cricket', px, py, r, t * 2);
}

/** [k, grip x, grip up, blade to the side -1..1, degrees round: 0 down, -90 to us, 90 away]. */
type Grip = readonly [
  k: number,
  x: number,
  up: number,
  side: number,
  round: number,
];
const SWINGS: Record<'drive' | 'pull' | 'loft', readonly Grip[]> = {
  drive: [
    [0.55, 0.17, 0.44, 0.12, 8],
    [0.74, 0.1, 0.64, -0.15, 112],
    [1, -0.02, 0.8, -0.35, 196],
  ],
  loft: [
    [0.55, 0.18, 0.47, 0.2, 24],
    [0.74, 0.08, 0.72, -0.2, 130],
    [1, -0.06, 0.86, -0.5, 215],
  ],
  pull: [
    [0.55, 0.2, 0.55, 0.82, 40],
    [0.74, 0.02, 0.66, -0.7, 95],
    [1, -0.12, 0.76, -0.6, 170],
  ],
};
/** You at the crease, seen from the back; the bat leads and the hands follow. */
function striker(c: C, k: number, shot: keyof typeof SWINGS, t: number) {
  const [x, y] = BACK.at(-0.42, 0, CREASE),
    h = 1.78 * BACK.px(-0.42, 0, CREASE);
  const keys: readonly Grip[] = [
    [0, 0.17, 0.41, 0.2, -14],
    [0.35, 0.1, 0.6, 0.24, -160],
    ...SWINGS[shot],
  ];
  let i = 0;
  while (i < keys.length - 2 && k > keys[i + 1]![0]) i += 1;
  const a = keys[i]!,
    b = keys[i + 1]!,
    part = Math.min(1, Math.max(0, (k - a[0]) / (b[0] - a[0])));
  const q = i === 0 ? ease.smooth(part) : i === 1 ? ease.in(part) : part;
  const mid = (n: 1 | 2 | 3 | 4) => lerp(a[n], b[n], q);
  const tap = k === 0 ? 5 * Math.max(0, Math.sin(t * 5)) : 0;
  const gx = mid(1) * h,
    gy = -mid(2) * h,
    side = mid(3),
    round = (mid(4) - tap) * RAD;
  const vx = side,
    vy = Math.sqrt(1 - side * side) * Math.cos(round),
    long = Math.max(0.3, Math.hypot(vx, vy)),
    turn = Math.atan2(vy, vx);
  const blade = () =>
    at(c, x + gx, y + gy, { turn: turn / RAD }, () => {
      c.scale(long, 1);
      bat(c, 0.46 * h);
    });
  const away = Math.sin(round) > 0.3;
  if (away) blade();
  person(c, {
    x,
    y,
    h,
    look: YOU,
    t,
    turn: through(k, [
      [0, 338],
      [0.4, 345],
      [0.6, 318],
      [1, 288],
    ]),
    pose: poses(k, [
      [
        0,
        change(ready, {
          look: -48,
          head: 4,
          legR: [-12, 9, 20],
          legL: [14, 9, 22],
        }),
      ],
      [
        0.35,
        change(ready, {
          look: -52,
          twist: -26,
          lean: 8,
          legR: [-14, 9, 22],
          legL: [22, 9, 24],
        }),
      ],
      [
        0.55,
        change(ready, {
          look: -30,
          twist: 8,
          lean: 14,
          legR: [-20, 9, 14],
          legL: [30, 9, 28],
        }),
      ],
      [
        1,
        change(ready, {
          look: 0,
          twist: 20,
          lean: 2,
          legR: [-14, 8, 12],
          legL: [16, 8, 12],
        }),
      ],
    ]),
    hands: {
      right: [x + gx, y + gy],
      left: [x + gx - vx * 0.05 * h, y + gy - vy * 0.05 * h],
    },
  });
  if (!away) blade();
  for (const s of [0, 0.055])
    circle(
      c,
      x + gx - vx * s * h,
      y + gy - vy * s * h,
      0.034 * h,
      '#f4f1ea',
      ink.dark,
      1.8,
    );
}
/** Your stumps, right in front of us. */
function wicket(c: C, fallen = 0) {
  const [x, y] = BACK.at(0.1, 0, STUMPS);
  stumps(c, x, y, 0.72 * BACK.px(0, 0, STUMPS), fallen);
}

/** The bar for a ball that needs `MOMENT` seconds, on the normal level. */
const MOMENT = 0.7,
  HALF = windows({ window: 1.5 }),
  MIDDLE = 0.74;
const share = (s: number) => MIDDLE * (1 + s / MOMENT);
const BAT_BAR: Bar = {
  fair: [share(-HALF.good), share(HALF.good)],
  green: [share(-HALF.perfect), share(HALF.perfect)],
  over: share(HALF.edge),
};
/** The bat is down this much after the needle was in the middle (of the same time). */
const AFTER = 1.19;

// ---- from the side, like a picture book

function meadow(c: C, t: number, foot: number) {
  const far = foot - 128;
  sky(c, 'day', t, far);
  hills(c, far, '#8dbf9a', 5, 40);
  building(c, 36, far + 6, 250, 116, { color: '#c47a66', floors: 2, bays: 7 });
  building(c, 640, far + 6, 270, 150, { floors: 3, bays: 7 });
  for (const [x, h] of [
    [12, 150],
    [330, 130],
    [420, 158],
    [540, 136],
    [614, 110],
    [938, 150],
  ] as const)
    tree(c, x, far + 9, h, { t });
  land(c, far + 4, ink.grass);
  // The rope, and the strip of clay in front of us.
  for (let i = 0; i < 24; i += 1)
    line(
      c,
      i * 42 - 10,
      far + 24,
      i * 42 + 28,
      far + 24,
      i % 2 ? '#d8433a' : '#fffaf0',
      6,
    );
  shape(
    c,
    [
      [44, foot - 26],
      [916, foot - 26],
      [1010, foot + 30],
      [-50, foot + 30],
    ],
    '#d3b88b',
  );
  shape(
    c,
    [
      [44, foot - 26],
      [916, foot - 26],
      [924, foot - 21],
      [36, foot - 21],
    ],
    'rgba(255,246,223,.35)',
  );
}
/** White line across the clay. */
const chalk = (c: C, x: number, foot: number, lean: number) =>
  line(c, x + lean, foot - 23, x - lean, foot + 27, '#fffdf2', 5);

/** You bat at the left, he bowls from the right; `k` of the swing, `let_` the moment of his. */
function duel(
  c: C,
  t: number,
  foot: number,
  how: { let_: number; k: number; shot: Shot; mood?: Mood; after?: Pose },
): Point {
  const { let_, k, shot } = how;
  stumps(c, 118, foot - 2, 84);
  chalk(c, 196, foot, 12);
  chalk(c, 792, foot, -12);
  stumps(c, 850, foot - 2, 84);
  const x = through(
    t,
    [
      [let_ - 1.2, 905],
      [let_, 742],
    ],
    ease.linear,
  );
  const running = t > let_ - 1.2 && t < let_ - 0.35;
  person(c, {
    x,
    y: foot + 6,
    h: 190,
    look: THEY,
    turn: 180,
    t,
    mood: t > let_ + 1.6 ? 'oh' : 'plain',
    pose: running
      ? run(steps(905 - x, 190, 'run'))
      : t < let_
        ? t < let_ - 1
          ? stand
          : bowl(between(t, let_ - 0.35, let_ + 0.35, ease.linear))
        : t < let_ + 0.5
          ? bowl(between(t, let_ - 0.35, let_ + 0.35, ease.linear))
          : stand,
    inRight: t < let_ ? (h) => ball(h, 'cricket', 6, 0, 8) : undefined,
  });
  if (how.after) {
    person(c, {
      x: 206,
      y: foot + 6,
      h: 198,
      look: YOU,
      t,
      mood: 'happy',
      pose: how.after,
      turn: 40,
      inRight: (h) => bat(h, 84),
    });
    return [280, foot - 40];
  }
  return batsman(c, {
    x: 206,
    y: foot + 6,
    h: 198,
    look: YOU,
    shot,
    k,
    t,
    mood: how.mood ?? 'plain',
  });
}
/** From his hand over the ground to the bat, 0..1. */
const pitched = (k: number, foot: number): Point =>
  k < 0.62
    ? fly(k / 0.62, [724, foot - 196], [418, foot - 4], 14)
    : fly((k - 0.62) / 0.38, [418, foot - 4], [287, foot - 58], 8);

// ---- 1 what it is about

function aim(c: C, t: number) {
  const foot = 474,
    LET = 4,
    HIT = 5,
    FENCE = 6.5;
  meadow(c, t, foot);
  const k =
    t < HIT
      ? 0.55 * between(t, 4.35, HIT, ease.linear)
      : 0.55 + 0.45 * between(t, HIT, HIT + 0.45, ease.linear);
  // Fielders between us and the rope: one runs after it and is too late.
  const chase = through(
    t,
    [
      [HIT + 0.2, 470],
      [FENCE + 0.1, 640],
    ],
    ease.linear,
  );
  const goes = t > HIT + 0.2 && t < FENCE + 0.1;
  person(c, {
    x: chase,
    y: 398,
    h: 100,
    look: THEY_TWO,
    t,
    pose: goes ? run(steps(chase - 470, 100, 'run')) : t > FENCE ? sad : ready,
    turn: goes ? 0 : 90,
  });
  person(c, {
    x: 350,
    y: 424,
    h: 108,
    look: THEY,
    t: t + 1,
    pose: ready,
    turn: 120,
  });
  const toBat = (s: number) => pitched(between(s, LET, HIT, ease.linear), foot);
  const toRope = (s: number): Point => {
    const q = between(s, HIT, FENCE + 0.2, ease.out);
    return [
      lerp(287, 806, q),
      lerp(foot - 58, 366, q) + 34 * Math.sin(q * Math.PI),
    ];
  };
  duel(c, t, foot, {
    let_: LET,
    k,
    shot: 'drive',
    mood: t > FENCE ? 'happy' : 'plain',
  });
  if (t >= LET) {
    const where = t < HIT ? toBat : toRope,
      r = t < HIT ? 9 : lerp(9, 6, between(t, HIT, FENCE));
    trail(c, where, t, r);
    ball(c, 'cricket', ...where(t), r, t * 2);
  }
  burst(c, 287, foot - 58, between(t, HIT, HIT + 0.35), 50);
  // Who is who.
  const off = 1 - between(t, 3.4, 3.7);
  label(c, 'You bat', 206, 216, { show: pop(t, 0.4) * off, back: '#127d89' });
  label(c, 'They bowl', 846, 236, { show: pop(t, 1) * off, back: TV.theirs });
  label(c, 'They catch the ball', 412, 270, {
    show: pop(t, 1.6) * off,
    back: TV.theirs,
  });
  if (t > 2.3 && off > 0) {
    ring(c, 118, foot - 42, 58, t, { flat: 1, show: off });
    label(c, 'Guard these: your wicket', 160, 520, { show: pop(t, 2.3) * off });
  }
  if (t > HIT + 0.5 && t < FENCE + 1.6) pointer(c, 806, 344, t);
  great(
    c,
    'FOUR',
    'four',
    480,
    150,
    pop(t, FENCE) * (1 - between(t, 8.6, 8.8)),
  );
  // The board: runs against runs.
  const runs = t < FENCE + 0.2 ? 0 : 4;
  at(
    c,
    480,
    50,
    { size: 1 + 0.16 * during(t, FENCE + 0.2, FENCE + 0.7, 0.2) },
    () => {
      plate(c, -190, 0, 190, 54, TV.kit);
      plate(c, 0, 0, 190, 54, TV.theirs);
      text(c, `You  ${runs}`, -95, 1, { size: 32, color: TV.chalk });
      text(c, 'They  0', 95, 1, { size: 32, color: TV.chalk });
    },
  );
}

// ---- 2 the moment

function timing(c: C, t: number) {
  // Twice the same ball: the click comes too early, then in the green.
  const second = t > 4.1,
    LET = second ? 5 : 0.8,
    RUNS = 1.35,
    MEET = LET + RUNS * AFTER;
  const CLICK = second ? LET + RUNS : LET + (0.45 / MIDDLE) * RUNS;
  behind(c, t);
  const straight = way(0.12, 0.12, 0.26, 0.36);
  const toBat = (s: number) => straight(between(s, LET, MEET, ease.linear));
  const four = (s: number): Spot => {
    const [x, z] = out(-7, 0.4 + 50 * between(s, MEET, MEET + 1.5, ease.out));
    return [x + 0.15, 0.3 * (1 - between(s, MEET, MEET + 0.3)) + 0.05, z];
  };
  field(c, t);
  bowler(c, t, LET);
  const needle =
    MIDDLE *
    Math.max(0, (Math.min(t, second ? CLICK : MEET + 0.3) - LET) / RUNS);
  const pressed = !second && t > CLICK ? 0.45 : needle;
  const k =
    t < CLICK ? 0 : 0.2 + 0.8 * between(t, CLICK, CLICK + 0.58, ease.linear);
  const gone = !second && t > MEET + 0.14;
  if (second && t > MEET) {
    fling(c, four, t);
    striker(c, k, 'drive', t);
  } else if (t > LET && !gone) {
    striker(c, k, 'drive', t);
    if (t < MEET) fling(c, toBat, t);
    else {
      const [x, y, z] = [
        0.12,
        0.45,
        lerp(8.3, STUMPS, between(t, MEET, MEET + 0.14, ease.linear)),
      ];
      fling(c, () => [x, y, z], t);
    }
  } else striker(c, k, 'drive', t);
  wicket(c, second ? 0 : between(t, MEET + 0.12, MEET + 0.6, ease.out));
  if (second)
    burst(c, ...BACK.at(0.12, 0.36, 8.3), between(t, MEET, MEET + 0.35), 54);
  clock(c, BAT_BAR, pressed, {
    hit: second ? during(t, CLICK, CLICK + 1.4, 0.2) : 0,
  });
  mouse(c, 800, 478, {
    left: during(t, CLICK - 0.05, CLICK + 0.3, 0.06),
    size: 1,
  });
  if (!second) {
    label(c, 'Too early', 480, 450, {
      show: pop(t, CLICK) * (1 - between(t, 3.8, 4)),
      back: TV.leather,
    });
    great(
      c,
      'BOWLED',
      'out',
      480,
      84,
      pop(t, MEET + 0.3) * (1 - between(t, 3.8, 4)),
      62,
    );
    stamp(c, 'cross', 700, 300, pop(t, MEET + 0.5) * (1 - between(t, 3.8, 4)));
  } else {
    label(c, 'Now!', 480, 450, {
      show: pop(t, CLICK - 0.02) * (1 - between(t, CLICK + 0.8, CLICK + 1)),
      back: '#15803f',
    });
    great(c, 'FOUR', 'four', 480, 84, pop(t, MEET + 0.9), 62);
    stamp(c, 'tick', 700, 300, pop(t, MEET + 1.1));
  }
}

// ---- 3 where to

/** The arrow on the ground: broad at the feet, narrow far away. */
function arrowOn(c: C, deg: number, color: string) {
  const a = deg * RAD,
    s = Math.sin(a),
    k = Math.cos(a);
  const p = (m: number, w: number): Spot => [
    s * m + k * w,
    0.02,
    CREASE - k * m + s * w,
  ];
  for (const [wideBy, fill] of [
    [0.09, 'rgba(16,20,48,.45)'],
    [0, color],
  ] as const)
    BACK.fill(
      c,
      [
        p(1.2, -0.31 - wideBy),
        p(1.2, 0.31 + wideBy),
        p(8.8, 0.07 + wideBy),
        p(8.8, -0.07 - wideBy),
      ],
      fill,
    );
}
/** The right side, green on the grass. */
function fan(c: C, side: Side, show: number) {
  const [from, to] = SIDES[side];
  const p = (deg: number, m: number): Spot => {
    const [x, z] = out(deg, m);
    return [x, 0.01, z];
  };
  const n = 8,
    list: Spot[] = [];
  for (let i = 0; i <= n; i += 1) list.push(p(lerp(from, to, i / n), 1.3));
  for (let i = n; i >= 0; i -= 1) list.push(p(lerp(from, to, i / n), 8.4));
  c.save();
  c.globalAlpha *= 0.42 * show;
  BACK.fill(c, list, ARROW.right);
  c.restore();
}
function direction(c: C, t: number) {
  // Wide at the right: D, low. At the legs: A, high.
  const second = t > 4.55,
    LET = second ? 5.55 : 1.4,
    RUNS = 1,
    CLICK = LET + RUNS,
    MEET = LET + RUNS * AFTER;
  const side: Side = second ? 'leg' : 'off';
  const [from, to] = SIDES[side],
    goal = (from + to) / 2;
  const deg = second
    ? through(t, [
        [4.75, 32],
        [5.55, goal],
      ])
    : through(t, [
        [0.55, -34],
        [1.35, goal],
      ]);
  const beside = Math.max(from - deg, deg - to),
    fit = beside <= 0 ? 'right' : beside <= 24 ? 'fair' : 'wrong';
  behind(c, t);
  field(c, t);
  const live = t < CLICK + 0.05,
    landX = second ? -0.26 : 0.5,
    batX = second ? -0.1 : 0.34;
  const length = 0.3,
    landZ = lerp(-8.7, 8.3, 1 - length);
  if (live) {
    fan(c, side, 1);
    arrowOn(c, deg, ARROW[fit]);
    const [rx, ry] = BACK.at(landX, 0, landZ);
    ring(c, rx, ry, 24, t, { flat: 0.42 });
    circle(c, rx, ry, 4.5, ink.red);
  }
  bowler(c, t, LET);
  const toBat = way(landX, batX, length, 0.4);
  const after = (s: number): Spot => {
    const q = between(
      s,
      MEET,
      MEET + (second ? 1.75 : 1.4),
      second ? ease.linear : ease.out,
    );
    const [x, z] = out(goal, 0.4 + (second ? 56 : 50) * q);
    return [
      x + batX * (1 - q),
      second ? 0.45 + 62 * q * (1 - q) * 0.62 : 0.06 + 0.5 * (1 - q) ** 6,
      z,
    ];
  };
  const k =
    t < CLICK ? 0 : 0.2 + 0.8 * between(t, CLICK, CLICK + 0.5, ease.linear);
  if (t > MEET && t < MEET + 1.9) fling(c, after, t);
  striker(c, k, second ? 'loft' : 'drive', t);
  if (t > LET && t <= MEET)
    fling(c, (s) => toBat(between(s, LET, MEET, ease.linear)), t);
  wicket(c);
  burst(c, ...BACK.at(batX, 0.42, 8.3), between(t, MEET, MEET + 0.35), 54);
  clock(c, BAT_BAR, MIDDLE * between(t, LET, CLICK, ease.linear), {
    hit: during(t, CLICK, CLICK + 1.2, 0.2),
  });
  mouse(c, 800, 478, {
    [second ? 'right' : 'left']: during(t, CLICK - 0.05, CLICK + 0.35, 0.06),
  });
  const words = second
    ? 'At the legs: play it left'
    : 'Outside off: play it right';
  label(c, words, 480, 452, {
    show:
      pop(t, second ? 4.65 : 0.2) * (1 - between(t, CLICK + 0.1, CLICK + 0.3)),
  });
  if (second) great(c, 'SIX', 'six', 480, 84, pop(t, MEET + 1.3), 66);
  else
    great(
      c,
      'FOUR',
      'four',
      480,
      84,
      pop(t, MEET + 0.85) * (1 - between(t, 4.3, 4.5)),
      62,
    );
}

// ---- 4 running

function running(c: C, t: number) {
  const foot = 474,
    GO = 1.7,
    HOME = 4.1;
  meadow(c, t, foot);
  // The ball is far away; a fielder has to fetch it, then it comes back.
  const FETCH = 4.3,
    THROW = 5.4;
  const roll = (s: number): Point => {
    const q = between(s, -0.5, 2.2, ease.out);
    return [lerp(330, 660, q), lerp(446, 372, q)];
  };
  const fx = through(
    t,
    [
      [0.6, 380],
      [FETCH - 0.4, 640],
    ],
    ease.linear,
  );
  const goes = t > 0.6 && t < FETCH - 0.4;
  const f = person(c, {
    x: fx,
    y: 392,
    h: 112,
    look: THEY,
    t,
    turn: t > FETCH + 0.4 ? 20 : 0,
    pose: goes
      ? run(steps(fx - 380, 112, 'run'))
      : poses(t, [
          [FETCH - 0.4, ready],
          [FETCH, change(ready, { lean: 74, armR: [60, 4, 6] })],
          [FETCH + 0.5, stand],
          [THROW - 0.5, stand],
        ]),
    ...(t > THROW - 0.5 && t < THROW + 0.5
      ? { pose: throwOver(between(t, THROW - 0.5, THROW + 0.4, ease.linear)) }
      : {}),
  });
  stumps(c, 92, foot - 2, 80);
  chalk(c, 168, foot, 12);
  chalk(c, 800, foot, -12);
  stumps(c, 872, foot - 2, 80);
  const throwEnd: Point = [838, foot - 70];
  if (t < FETCH) {
    trail(c, roll, t, 6);
    ball(c, 'cricket', ...roll(t), 7, t);
  } else if (t < THROW) ball(c, 'cricket', ...f.right, 7);
  else {
    const q = between(t, THROW, THROW + 0.75, ease.linear);
    if (q < 1) {
      const arc = (s: number) =>
        fly(
          between(s, THROW, THROW + 0.75, ease.linear),
          [682, 300],
          throwEnd,
          60,
        );
      trail(c, arc, t, 7);
      ball(c, 'cricket', ...arc(t), 8);
    }
  }
  // The one who waits for the throw.
  const got = t > THROW + 0.75;
  const w = person(c, {
    x: 916,
    y: foot - 6,
    h: 168,
    look: THEY_TWO,
    turn: 180,
    t,
    pose: change(ready, { armR: [78, 6, 20], armL: [78, 6, 20], lean: 10 }),
  });
  if (got) ball(c, 'cricket', ...w.right, 8);
  // Both run at once and pass each other.
  const go = between(t, GO, HOME, ease.linear),
    moves = go > 0 && go < 1;
  const runner = (look: Look, a: number, b: number, y: number) => {
    const x = lerp(a, b, go),
      right = b > a;
    if (moves) dust(c, x - (right ? 44 : -44), y, (t * 3) % 1, 22);
    return person(c, {
      x,
      y,
      h: 172,
      look,
      t,
      turn: go < 1 ? (right ? 0 : 180) : right ? 150 : 30,
      mood: go === 1 ? 'happy' : 'plain',
      pose: moves
        ? run(steps(Math.abs(x - a), 172, 'run'))
        : t < GO
          ? stand
          : poses(t, [
              [HOME, run(0.1)],
              [HOME + 0.35, stand],
            ]),
      inRight: (h) => bat(h, 74),
    });
  };
  const mate = runner(MATE, 754, 196, foot - 8);
  const you = runner(YOU, 206, 762, foot + 18);
  if (t < GO + 0.3 || t > HOME + 0.1)
    label(c, 'You', you.head[0], you.head[1] - 44, {
      back: '#127d89',
      show: 1,
    });
  if (t < GO)
    label(c, 'Your partner', mate.head[0] - 40, mate.head[1] - 44, {
      back: '#41718f',
    });
  call(
    c,
    'YES! Press W and run',
    true,
    480,
    108,
    pop(t, 0.9) * (1 - between(t, 3.4, 3.6)),
  );
  if (t > HOME) {
    great(
      c,
      '+1',
      'four',
      480,
      214,
      pop(t, HOME) * (1 - between(t, 5.2, 5.4)),
      66,
    );
    stamp(
      c,
      'tick',
      590,
      214,
      pop(t, HOME + 0.2) * (1 - between(t, 5.2, 5.4)),
      30,
    );
  }
  call(c, 'NO, stay', false, 480, 108, pop(t, 5));
  if (t > THROW + 0.9)
    label(c, 'The ball is back: do not run', 480, 170, {
      show: pop(t, THROW + 0.9),
    });
}

// ---- 5 bowling

const FRONT = camera([-2, 6.4, 25], [0.1, 0, -4], 36, [480, 226]);
/** 7 m of run-up, the hand lets go at the line. */
const BOWL_BAR: Bar = (() => {
  const w = (s: number) => (s + 0.9) / 1.2;
  return {
    fair: [w(-0.14), w(LINE)],
    green: [w(-GREEN), w(GREEN)],
    over: w(LINE),
  };
})();
const PICK = 2;
function bowling(c: C, t: number) {
  const HOLD = 3.1,
    LET = HOLD + RUNUP,
    FLY = 1.15,
    MEET = LET + FLY;
  // Trees behind the rope, then the whole ground.
  c.fillStyle = '#4f8a54';
  c.fillRect(0, 0, 960, 540);
  court(c, FRONT, 'cricket', { color: '#cdb186' });
  for (let i = 0; i < 9; i += 1)
    tree(c, 30 + i * 116, 34 + (i % 3) * 5, 78 + (i % 4) * 9, { t });
  for (let i = 0; i < 26; i += 1)
    line(
      c,
      i * 40 - 20,
      50 + 6 * Math.cos((i - 13) / 7),
      i * 40 + 18,
      50 + 6 * Math.cos((i - 12) / 7),
      i % 2 ? '#d8433a' : '#fffaf0',
      5,
    );
  // Where it may land. Near the bat is full, near us is short.
  const zone = (a: number, b: number, color: string) =>
    FRONT.fill(
      c,
      [
        [-1.5, 0.01, a],
        [1.5, 0.01, a],
        [1.5, 0.01, b],
        [-1.5, 0.01, b],
      ],
      color,
    );
  const zones = between(t, 0.9, 1.3) * (1 - between(t, LET, LET + 0.3));
  if (zones > 0) {
    c.save();
    c.globalAlpha *= zones;
    zone(-8.4, -5, 'rgba(255,192,74,.5)');
    zone(-5, -1.6, 'rgba(70,217,115,.62)');
    zone(-1.6, 3, 'rgba(255,90,69,.42)');
    for (const [z, words] of [
      [-6.7, 'too full'],
      [-3.3, 'good length'],
      [0.7, 'too short'],
    ] as const) {
      const [x, y] = FRONT.at(1.75, 0, z);
      text(c, words, x, y, {
        size: 21,
        align: 'left',
        color: ink.white,
        edge: ink.dark,
      });
    }
    c.restore();
  }
  // Your own side in the field.
  for (const [x, z] of [
    [-13, -14],
    [12, -20],
    [-15, 0],
  ] as const)
    man(c, FRONT, x, z, FRIEND, {
      pose: ready,
      t: t + x,
      turn: x < 0 ? 40 : 140,
    });
  // Their batter and his stumps.
  const [sx, sy] = FRONT.at(0, 0, -STUMPS),
    px = FRONT.px(0, 0, -STUMPS);
  const fallen = between(t, MEET + 0.12, MEET + 0.6, ease.out);
  stumps(c, sx, sy, 0.78 * px, fallen);
  const [bx, by] = FRONT.at(0.55, 0, -CREASE);
  batsman(c, {
    x: bx,
    y: by,
    h: 1.9 * FRONT.px(0, 0, -CREASE),
    look: THEY_BAT,
    shot: 'drive',
    flip: true,
    k: between(t, MEET - 0.35, MEET + 0.45, ease.linear),
    t,
    mood: t > MEET + 0.3 ? 'sad' : 'plain',
  });
  // The ring goes with the mouse.
  const mx = through(t, [
      [1.3, 1],
      [2.6, -0.34],
    ]),
    mz = through(t, [
      [1.3, 1.6],
      [2.6, -3.2],
    ]);
  if (t < LET + 0.5) {
    const [x, y] = FRONT.at(mx, 0, mz);
    ring(c, x, y, 24, t, { flat: 0.5 });
  }
  // You run in from below.
  const go = between(t, HOLD, LET, ease.linear),
    z = lerp(12.6, 8.9, go),
    [yx, yy] = FRONT.at(-0.75, 0, z);
  const h = 1.8 * FRONT.px(0, 0, z);
  person(c, {
    x: yx,
    y: yy,
    h,
    look: YOU_BOWL,
    turn: 270,
    t,
    pose:
      t < HOLD
        ? change(stand, { armR: [40, 4, 80] })
        : t < LET - 0.35
          ? run((t - HOLD) * 1.7)
          : bowl(between(t, LET - 0.35, LET + 0.5, ease.linear)),
    inRight: t < LET ? (g) => ball(g, 'cricket', 8, 0, 9) : undefined,
  });
  if (t >= LET && t < MEET + 0.14) {
    const where = (s: number): Spot => {
      const k = between(s, LET, MEET + 0.12, ease.linear),
        LAND = 0.68;
      if (k < LAND) {
        const q = k / LAND;
        return [
          lerp(-0.55, -0.34, q),
          2.2 * (1 - q * q) + 0.04,
          lerp(8.7, -3.2, q),
        ];
      }
      const q = (k - LAND) / (1 - LAND);
      return [
        lerp(-0.34, 0, q),
        0.05 + 0.55 * Math.sin(q * 2),
        lerp(-3.2, -STUMPS, q),
      ];
    };
    const on = (s: number): Point => FRONT.at(...where(s));
    trail(c, on, t, 8, '#ffcf3a', 0.3);
    ball(
      c,
      'cricket',
      ...on(t),
      Math.max(6, 0.08 * FRONT.px(...where(t))),
      t * 3,
    );
  }
  burst(c, sx, sy - 24, between(t, MEET + 0.12, MEET + 0.5), 50);
  // The balls of the game at the left, by their numbers.
  const at_ = t < 0.75 ? 0 : PICK;
  KINDS.forEach((kind, i) => {
    const y = 112 + i * 34,
      on = i === at_;
    plate(c, 22, y, 152, 31, on ? TV.lamp : 'rgba(16,26,51,.86)');
    text(c, `${i + 1}`, 38, y + 1, { size: 19, color: on ? TV.ink : TV.lamp });
    text(c, kind.name, 56, y + 1, {
      size: 19,
      align: 'left',
      color: on ? TV.ink : TV.chalk,
    });
  });
  label(c, KINDS[PICK]!.hint, 292, 112 + PICK * 34, {
    show: pop(t, 0.8) * (1 - between(t, 2.7, 2.9)),
    size: 20,
  });
  const push = between(t, 1.3, 2.6);
  mouse(c, 850, 330, {
    left: during(t, HOLD, LET, 0.08),
    moved: [lerp(26, -16, push), lerp(20, -18, push)],
    arrows: 'xy',
  });
  clock(c, BOWL_BAR, (Math.min(t, LET) - LET + 0.9) / 1.2, {
    x: 756,
    y: 488,
    w: 340,
    words: false,
    hit: during(t, LET, LET + 1.2, 0.2),
  });
  label(c, 'Hold …', 756, 442, {
    show: pop(t, HOLD) * (1 - between(t, LET - 0.1, LET)),
    back: '#41718f',
  });
  label(c, 'Let go!', 756, 442, {
    show: pop(t, LET - 0.02) * (1 - between(t, LET + 1.1, LET + 1.3)),
    back: '#15803f',
  });
  great(c, 'BOWLED', 'out', 660, 150, pop(t, MEET + 0.35), 60);
  stamp(c, 'tick', 660, 234, pop(t, MEET + 0.7));
}

// ---- 6 how one is out

const PANEL = [462, 254] as const;
/** Four small pictures; each plays when it is its turn, `s` seconds of its own. */
function outs(c: C, t: number) {
  c.fillStyle = TV.ink;
  c.fillRect(0, 0, 960, 540);
  const scenes = [bowled, caught, runOut, legBefore],
    names = ['Bowled', 'Caught', 'Run out', 'Leg before'],
    notes = [
      'the ball hits the stumps',
      'before it touches the ground',
      'the ball is faster than you',
      'the leg stops it, not the bat',
    ];
  const [w, h] = PANEL,
    LONG = 2;
  scenes.forEach((scene, i) => {
    const x = i % 2 ? 488 : 10,
      y = i > 1 ? 276 : 10,
      s = t - 0.2 - i * LONG,
      now = s > 0 && s < LONG;
    c.save();
    c.beginPath();
    c.roundRect(x, y, w, h, 10);
    c.clip();
    c.translate(x, y);
    c.fillStyle = '#a9d9ea';
    c.fillRect(0, 0, w, h);
    for (let n = 0; n < 6; n += 1)
      tree(c, 20 + n * 92, 128, 70 + ((n * 7 + i * 5) % 4) * 10, { t: t + i });
    c.fillStyle = '#79b560';
    c.fillRect(0, 124, w, h);
    c.fillStyle = '#d3b88b';
    c.fillRect(0, 186, w, 38);
    scene(c, Math.min(LONG, Math.max(0, s)), t);
    // Name below, what happened beside it.
    c.fillStyle = 'rgba(16,26,51,.9)';
    c.fillRect(0, h - 32, w, 32);
    text(c, names[i]!, 14, h - 15, { size: 23, align: 'left', color: TV.lamp });
    text(c, notes[i]!, w - 12, h - 15, {
      size: 19,
      align: 'right',
      weight: 600,
      color: TV.chalk,
    });
    great(c, 'OUT', 'out', 392, 40, pop(s, 1.35), 34);
    if (!now) {
      c.fillStyle = `rgba(16,26,51,${s <= 0 ? 0.45 : 0.12})`;
      c.fillRect(0, 0, w, h);
    }
    c.restore();
    c.beginPath();
    c.roundRect(x, y, w, h, 10);
    c.strokeStyle = now ? TV.lamp : TV.chalk;
    c.lineWidth = now ? 6 : 3;
    c.stroke();
  });
}
/** Local ground of a small picture. */
const FLOOR = 214;
function bowled(c: C, s: number, t: number) {
  const hit = 0.95,
    fallen = between(s, hit, hit + 0.45, ease.out);
  stumps(c, 76, FLOOR, 74, fallen, -1);
  batsman(c, {
    x: 146,
    y: FLOOR + 2,
    h: 150,
    look: YOU,
    k: between(s, 0.75, 1.4, ease.linear),
    t,
    mood: s > hit ? 'oh' : 'plain',
  });
  if (s < hit) {
    const where = (q: number): Point => {
      const k = between(q, 0.1, hit, ease.linear);
      return k < 0.55
        ? [lerp(480, 270, k / 0.55), lerp(96, FLOOR - 4, (k / 0.55) ** 2)]
        : [
            lerp(270, 82, (k - 0.55) / 0.45),
            FLOOR - 4 - 40 * Math.sin(((k - 0.55) / 0.45) * 1.6),
          ];
    };
    trail(c, where, s, 7);
    ball(c, 'cricket', ...where(s), 8, s * 3);
  } else ball(c, 'cricket', 60 - 30 * fallen, FLOOR - 8, 8);
  burst(c, 78, FLOOR - 44, between(s, hit, hit + 0.35), 42);
}
function caught(c: C, s: number, t: number) {
  const up = 0.35,
    down = 1.2;
  batsman(c, {
    x: 76,
    y: FLOOR - 22,
    h: 100,
    look: YOU,
    shot: 'loft',
    k: 0.35 + 0.65 * between(s, 0.15, 0.75, ease.linear),
    t,
    mood: s > down ? 'sad' : 'plain',
  });
  const f = person(c, {
    x: 318,
    y: FLOOR + 8,
    h: 158,
    look: THEY,
    turn: 170,
    t,
    mood: s > down ? 'happy' : 'plain',
    pose: poses(s, [
      [0.5, ready],
      [1, change(reachUp, { lean: -4 })],
    ]),
  });
  const goal: Point = [
    (f.right[0] + f.left[0]) / 2,
    Math.min(f.right[1], f.left[1]) - 5,
  ];
  const where = (q: number) =>
    fly(between(q, up, down, ease.linear), [122, FLOOR - 66], goal, 82);
  if (s > up && s < down) trail(c, where, s, 7);
  if (s > up) ball(c, 'cricket', ...where(s), 8);
  burst(c, ...goal, between(s, down, down + 0.35), 38);
}
function runOut(c: C, s: number, t: number) {
  const hit = 1.05;
  line(c, 292, 188, 280, 222, '#fffdf2', 5);
  stumps(c, 350, FLOOR, 74, between(s, hit, hit + 0.45, ease.out));
  const x = lerp(56, 232, between(s, 0, 1.25, ease.linear));
  person(c, {
    x,
    y: FLOOR + 6,
    h: 146,
    look: YOU,
    t,
    mood: s > hit ? 'oh' : 'plain',
    pose:
      s > 0 && s < 1.25
        ? run(steps(x - 56, 146, 'run'))
        : s === 0
          ? run(0)
          : change(stand, { lean: 14 }),
    inRight: (h) => bat(h, 60),
  });
  const where = (q: number) =>
    fly(between(q, 0.3, hit, ease.linear), [476, 84], [354, FLOOR - 50], 20);
  if (s > 0.3 && s < hit) {
    trail(c, where, s, 7);
    ball(c, 'cricket', ...where(s), 8);
  } else if (s >= hit) ball(c, 'cricket', 392, FLOOR - 7, 8);
  burst(c, 354, FLOOR - 46, between(s, hit, hit + 0.35), 42);
}
function legBefore(c: C, s: number, t: number) {
  const hit = 0.9;
  stumps(c, 62, FLOOR, 74);
  batsman(c, {
    x: 128,
    y: FLOOR + 2,
    h: 150,
    look: YOU,
    shot: 'pull',
    k: 0.35 * between(s, 0.3, 0.7) + 0.65 * between(s, 1, 1.5, ease.linear),
    t,
    mood: s > hit ? 'oh' : 'plain',
  });
  const leg: Point = [160, FLOOR - 30];
  const where = (q: number): Point => {
    const k = between(q, 0.1, hit, ease.linear);
    return k < 0.6
      ? [lerp(480, 280, k / 0.6), lerp(96, FLOOR - 4, (k / 0.6) ** 2)]
      : [
          lerp(280, leg[0], (k - 0.6) / 0.4),
          lerp(FLOOR - 4, leg[1], (k - 0.6) / 0.4),
        ];
  };
  if (s < hit) trail(c, where, s, 7);
  ball(
    c,
    'cricket',
    ...(s < hit
      ? where(s)
      : ([
          leg[0] + 26 * between(s, hit, hit + 0.4),
          FLOOR - 8 - 22 * (1 - between(s, hit, hit + 0.4)),
        ] as Point)),
    8,
  );
  burst(c, ...leg, between(s, hit, hit + 0.35), 40);
  // It would have gone on into the stumps.
  if (s > hit + 0.1) {
    c.save();
    c.setLineDash([7, 7]);
    line(c, leg[0], leg[1], 66, FLOOR - 48, TV.leather, 4);
    c.restore();
  }
  person(c, {
    x: 330,
    y: FLOOR + 4,
    h: 140,
    look: THEY_TWO,
    turn: 180,
    t,
    mood: s > hit ? 'happy' : 'plain',
    pose:
      s > hit + 0.15
        ? change(shout, { armR: [150, 10, 10], armL: [150, 10, 10] })
        : stand,
  });
}

// ---- 7 how one wins

function strip(
  c: C,
  t: number,
  s: {
    score: string;
    over: string;
    marks: readonly string[];
    big: string;
    small: string;
    bump: number;
  },
) {
  const y = 502,
    h = 58;
  plate(c, 26, y + 5, 908, h, 'rgba(12,16,44,.35)');
  plate(c, 26, y, 908, h, TV.chalk);
  plate(c, 26, y, 150, h, TV.kit);
  plate(c, 764, y, 170, h, TV.lamp);
  at(c, 101, y, { size: 1 + 0.2 * s.bump }, () =>
    text(c, s.score, 0, 2, { size: 40, color: TV.chalk }),
  );
  text(c, 'You bat, target 16', 198, y - 11, {
    size: 20,
    align: 'left',
    color: TV.ink,
  });
  text(c, `Over ${s.over} of 2`, 198, y + 14, {
    size: 19,
    align: 'left',
    weight: 600,
    color: '#4b5672',
  });
  s.marks.forEach((m, i) => {
    const x = 482 + i * 46;
    circle(
      c,
      x,
      y,
      19,
      m === 'W'
        ? TV.leather
        : m === '4'
          ? TV.kit
          : m === '6'
            ? TV.lamp
            : m
              ? '#dfe0e2'
              : undefined,
      m ? undefined : '#b7bac6',
      2.5,
    );
    if (m)
      text(c, m, x, y + 1, {
        size: 21,
        color: m === 'W' || m === '4' ? TV.chalk : TV.ink,
      });
  });
  text(c, s.big, 849, y - 9, { size: 26, color: TV.ink });
  text(c, s.small, 849, y + 15, { size: 18, weight: 600, color: TV.ink });
}
function win(c: C, t: number) {
  const foot = 424,
    LET = 4.7,
    HIT = 5.6,
    OVER = 6.7,
    WON = 7.2;
  meadow(c, t, foot);
  const k =
    t < HIT
      ? 0.55 * between(t, 4.95, HIT, ease.linear)
      : 0.55 + 0.45 * between(t, HIT, HIT + 0.45, ease.linear);
  const joy = t > OVER + 0.2;
  const hop = change(cheer, { lift: 0.06 * Math.abs(Math.sin(t * 5)) });
  person(c, {
    x: 470,
    y: 344,
    h: 92,
    look: THEY_TWO,
    t,
    pose: joy ? sad : ready,
    turn: 100,
  });
  person(c, {
    x: 600,
    y: 358,
    h: 98,
    look: THEY,
    t: t + 1,
    pose: joy ? sad : ready,
    turn: 110,
  });
  duel(c, t, foot, {
    let_: LET,
    k,
    shot: 'loft',
    ...(joy ? { after: hop } : {}),
  });
  const where = (s: number): Point =>
    s < HIT
      ? pitched(between(s, LET, HIT, ease.linear), foot)
      : fly(
          between(s, HIT, OVER + 0.3, ease.linear),
          [287, foot - 58],
          [900, 214],
          190,
        );
  if (t >= LET && t < OVER + 0.3) {
    trail(c, where, t, 9);
    ball(c, 'cricket', ...where(t), t < HIT ? 9 : 8, t * 2);
  }
  burst(c, 287, foot - 58, between(t, HIT, HIT + 0.35), 50);
  const done = t > OVER + 0.1;
  strip(c, t, {
    score: done ? '18/2' : '12/2',
    over: done ? '1.5' : '1.4',
    marks: ['1', 'W', '•', '4', done ? '6' : '', ''],
    big: done ? 'Won!' : 'Need 4',
    small: done ? '1 ball left' : 'from 2 balls',
    bump: during(t, OVER + 0.1, OVER + 0.6, 0.2),
  });
  // Read the strip, one part after the other.
  const off = 1 - between(t, 4.3, 4.5);
  const note = (words: string, x: number, from: number, px = x) => {
    const show = pop(t, from) * off;
    if (show <= 0) return;
    label(c, words, x, 440, { show });
    shape(
      c,
      [
        [px - 9, 458],
        [px + 9, 458],
        [px, 470],
      ],
      ink.dark,
    );
  };
  note('12 runs, 2 are out', 126, 0.5, 101);
  note('6 balls = 1 over', 596, 1.7);
  note('What you still need', 826, 2.9, 849);
  great(
    c,
    'SIX',
    'six',
    480,
    120,
    pop(t, OVER) * (1 - between(t, WON + 0.1, WON + 0.3)),
    72,
  );
  great(c, 'YOU WIN', 'four', 480, 120, pop(t, WON + 0.3), 72);
  confetti(c, t, WON);
}

const tutorial: Tutorial = {
  id: 'cricket',
  theme: { back: '#173a24', main: TV.kit, accent: TV.lamp },
  steps: [
    {
      title: 'Make more runs than they do',
      text: 'One side bats, the other side bowls, then they change. Hit the ball away to get runs. More runs wins.',
      seconds: 9,
      draw: aim,
    },
    {
      title: 'Click in the green',
      text: 'The red ball on the bar runs with the real one. Click when it is in the green. Too early or too late: you miss it.',
      seconds: 9,
      keys: [
        {
          key: 'Left click',
          down: [
            [1.6, 1.9],
            [6.33, 6.65],
          ],
        },
      ],
      draw: timing,
    },
    {
      title: 'Turn the arrow to the green',
      text: 'The ring shows where the ball lands. Turn the arrow until it is green. Left click: low, for four. Right click: high, for six.',
      seconds: 9,
      keys: [
        {
          key: 'A / D',
          down: [
            [0.55, 1.35],
            [4.75, 5.55],
          ],
        },
        { key: 'Left click', down: [[2.38, 2.7]] },
        { key: 'Right click', down: [[6.53, 6.85]] },
      ],
      draw: direction,
    },
    {
      title: 'Run when he shouts YES',
      text: 'No four and no six? Then run. Both must reach the other end: 1 run. On NO you stay. S turns you back.',
      seconds: 8,
      keys: [{ key: 'W', down: [[1.6, 1.95]] }],
      draw: running,
    },
    {
      title: 'Now you bowl',
      text: 'Choose a ball with 1 to 8 and put the ring in front of the stumps. Hold the button to run in, let go in the green.',
      seconds: 8.8,
      keys: [
        { key: '1–8', down: [[0.6, 0.9]] },
        { key: 'Mouse', down: [[1.3, 2.6]] },
        { key: 'Hold left mouse', down: [[3.1, 5]] },
      ],
      draw: bowling,
    },
    {
      title: 'Four ways to be out',
      text: 'Out: the next batter comes. A low hit is hard to catch, and Space only blocks: good for a difficult ball.',
      seconds: 9,
      draw: outs,
    },
    {
      title: 'Reach the target and win',
      text: 'Get there before the balls or your batters run out. When you bowl, do not let them reach your runs.',
      seconds: 9,
      keys: [{ key: 'Right click', down: [[5.35, 5.65]] }],
      draw: win,
    },
  ],
};
export default tutorial;
