import {
  at,
  between,
  box,
  building,
  burst,
  change,
  circle,
  clamp,
  curveAt,
  countDots,
  dust,
  during,
  ease,
  hills,
  ink,
  label,
  land,
  lerp,
  line,
  looks,
  path,
  person,
  pop,
  poses,
  ring,
  sad,
  shade,
  shadow,
  shape,
  shoutOut,
  sky,
  stamp,
  stand,
  text,
  through,
  tree,
  walkThrough,
} from '../kit';
import type { C, Mood, Point, Pose } from '../kit';
import type { Tutorial } from '../types';

// Kites: turn the nose, pull, give line; cross the other line and let your own
// run. Colours of the paper and the words of the bars are those of
// src/minigames/world/kites (paper.ts, game.ts), the limits those of rules.ts.

// ---- the kites

type Paper = 'eye' | 'stripes' | 'sun' | 'halves' | 'bird';
const GROUND: Record<Paper, string> = {
  eye: '#e0352f',
  stripes: '#1aa6b4',
  sun: '#ff9b21',
  halves: '#7b2ff2',
  bird: '#fff1d6',
};
/** A patang: a square on its corner with a small fin. `s` is half its diagonal, `nose` 0 is up. */
function kite(
  c: C,
  [x, y]: Point,
  s: number,
  paper: Paper,
  nose = 0,
  alpha = 1,
) {
  const edge = Math.max(1.2, s * 0.045),
    ground = GROUND[paper];
  at(c, x, y, { turn: nose, alpha }, () => {
    shape(
      c,
      [
        [0, s * 0.8],
        [-s * 0.26, s * 1.3],
        [s * 0.26, s * 1.3],
      ],
      paper === 'eye' ? '#ffc93c' : shade(ground, -0.2),
      ink.dark,
      edge,
    );
    const square = () => {
      c.beginPath();
      c.moveTo(0, -s);
      c.lineTo(s, 0);
      c.lineTo(0, s);
      c.lineTo(-s, 0);
      c.closePath();
    };
    square();
    c.fillStyle = ground;
    c.fill();
    c.save();
    c.clip();
    const band = (from: number, wide: number, color: string) => {
      c.fillStyle = color;
      c.fillRect(-s, s * (from - wide / 2), s * 2, s * wide);
    };
    if (paper === 'eye') {
      circle(c, 0, 0, s * 0.36, '#fff6e2');
      circle(c, 0, 0, s * 0.22, '#1b2a6b');
      circle(c, 0, 0, s * 0.1, '#0c0f22');
      circle(c, s * 0.06, -s * 0.08, s * 0.05, '#ffffff');
      band(-0.72, 0.16, '#ffc93c');
    } else if (paper === 'stripes') {
      band(-0.5, 0.17, '#fff6e2');
      band(-0.12, 0.17, '#e8437b');
      band(0.26, 0.17, '#fff6e2');
    } else if (paper === 'halves') {
      c.fillStyle = '#c7f464';
      c.fillRect(0, -s, s, s * 2);
    } else if (paper === 'sun') circle(c, 0, 0, s * 0.3, '#fff1b8');
    else {
      band(0.36, 0.13, '#e8437b');
      band(-0.7, 0.13, '#1aa6b4');
    }
    // Light on the upper left half: thin paper that bends in the wind.
    c.fillStyle = 'rgba(255,255,255,.14)';
    c.fillRect(-s, -s, s, s * 2);
    c.restore();
    // Bamboo: the spine and the bow.
    c.beginPath();
    c.moveTo(0, -s);
    c.lineTo(0, s);
    c.moveTo(-s, 0);
    c.quadraticCurveTo(0, -s * 0.62, s, 0);
    c.strokeStyle = 'rgba(92,60,26,.7)';
    c.lineWidth = edge * 0.8;
    c.stroke();
    square();
    c.lineJoin = 'round';
    c.strokeStyle = ink.dark;
    c.lineWidth = edge * 1.3;
    c.stroke();
  });
}
/** A cut kite sails away; k 0..1. */
function lost(
  c: C,
  from: Point,
  s: number,
  paper: Paper,
  k: number,
  /** How far to the side the wind takes it (px). */
  aside = 190,
) {
  if (k >= 1) return;
  const x = from[0] + aside * k,
    y = from[1] - 50 * Math.sin(k * 3.4) + 190 * k * k;
  // A rest of the line hangs from it.
  c.beginPath();
  c.moveTo(x, y);
  c.quadraticCurveTo(
    x - 34 + 14 * Math.sin(k * 20),
    y + 46,
    x - 8 + 12 * Math.sin(k * 17),
    y + 96,
  );
  c.strokeStyle = `rgba(255,253,246,${0.9 * (1 - k)})`;
  c.lineWidth = 2.6;
  c.stroke();
  kite(
    c,
    [x, y],
    s,
    paper,
    40 * Math.sin(k * 13) + 60 * k,
    1 - between(k, 0.75, 1),
  );
}

interface Thread {
  t?: number;
  /** 1 runs out to the kite, -1 comes back in: dashes walk along it. */
  run?: number;
  /** Hangs through (px). */
  sag?: number;
  color?: string;
}
/** The line from a hand to a kite. */
function thread(c: C, from: Point, to: Point, how: Thread = {}) {
  const { t = 0, run = 0, sag = 10, color = '#fffdf2' } = how;
  const draw = () => {
    c.beginPath();
    c.moveTo(from[0], from[1]);
    c.quadraticCurveTo(
      (from[0] + to[0]) / 2,
      (from[1] + to[1]) / 2 + sag * 2,
      to[0],
      to[1],
    );
  };
  c.save();
  c.lineCap = 'round';
  draw();
  c.strokeStyle = 'rgba(16,20,48,.45)';
  c.lineWidth = 5;
  c.stroke();
  c.strokeStyle = color;
  c.lineWidth = 2.8;
  c.stroke();
  if (run) {
    draw();
    c.setLineDash([13, 21]);
    c.lineDashOffset = -run * t * 170;
    c.strokeStyle = run > 0 ? '#ffc94a' : '#ff9d5c';
    c.lineWidth = 6.5;
    c.stroke();
  }
  c.restore();
}
/** Where two straight lines meet. */
function meet(a: Point, b: Point, p: Point, q: Point): Point {
  const rx = b[0] - a[0],
    ry = b[1] - a[1],
    sx = q[0] - p[0],
    sy = q[1] - p[1];
  const d = rx * sy - ry * sx || 1e-6,
    k = ((p[0] - a[0]) * sy - (p[1] - a[1]) * sx) / d;
  return [a[0] + rx * k, a[1] + ry * k];
}
/** Two lines saw at each other: sparks and a ring. */
function sawing(c: C, [x, y]: Point, t: number) {
  ring(c, x, y, 24, t, { flat: 1, color: '#fff3b0' });
  for (let i = 0; i < 7; i += 1) {
    const k = (t * 2.6 + i / 7) % 1,
      a = i * 2.4 + 0.4;
    circle(
      c,
      x + Math.cos(a) * 44 * k,
      y + Math.sin(a) * 34 * k + 20 * k * k,
      4 * (1 - k),
      i % 2 ? '#ffc94a' : '#ff7a4a',
    );
  }
}

// ---- the ground behind F Block, and who stands there

const LOW = 412;
function field(c: C, t: number, small = true) {
  sky(c, 'day', t, LOW);
  if (small)
    // Basant: the sky is full of others.
    for (const [x, y, s, p] of [
      [452, 74, 13, 'sun'],
      [574, 48, 10, 'halves'],
      [930, 262, 12, 'bird'],
    ] as const)
      kite(
        c,
        [x + 9 * Math.sin(t * 0.8 + x), y + 6 * Math.sin(t * 1.1 + y)],
        s,
        p,
        16 * Math.sin(t * 0.9 + x),
        0.8,
      );
  hills(c, LOW, '#8dbf9a', 5, 44);
  land(c, LOW - 2, '#79b560');
  building(c, 372, LOW + 6, 260, 104, { floors: 2, bays: 7, name: 'F' });
  tree(c, 342, LOW + 8, 116, { t });
  tree(c, 668, LOW + 8, 128, { t, kind: 'tall' });
  tree(c, 936, LOW + 10, 150, { t });
}
const KAKA = {
  ...looks.boyThree,
  top: '#6b4fa0',
  bottom: '#efe9dc',
};
/** Looks up along the line, both hands before the chest. */
const flying = change(stand, {
  lean: -4,
  head: -26,
  armR: [84, 4, 46],
  armL: [58, 4, 74],
});
const HAND: Point = [252, 366],
  HIS: Point = [820, 392];
interface Two {
  mood?: Mood;
  pose?: Pose;
  hisMood?: Mood;
  hisPose?: Pose;
  /** The arm pulls and gives: -1 .. 1. */
  arm?: number;
}
function players(c: C, t: number, how: Two = {}) {
  const { arm = 0 } = how;
  person(c, {
    x: 846,
    y: 492,
    h: 150,
    look: KAKA,
    turn: 215,
    t: t + 2,
    pose: how.hisPose ?? flying,
    mood: how.hisMood ?? 'plain',
    hands: how.hisPose ? {} : { right: HIS, left: [HIS[0] + 8, HIS[1] + 17] },
  });
  const work: Point = [HAND[0] + arm * 10, HAND[1] - arm * 14];
  person(c, {
    x: 206,
    y: 516,
    h: 208,
    look: looks.you,
    turn: 325,
    t,
    pose: how.pose ?? flying,
    mood: how.mood ?? 'plain',
    hands: how.pose ? {} : { right: work, left: [238, 398] },
  });
  if (!how.pose) spool(c, 232, 404, 0.42);
}
/** The wooden spool; `full` 0..1 is the line on it. */
function spool(c: C, x: number, y: number, size = 1, full = 0.6, turn = 0) {
  at(c, x, y, { size, turn: -14 }, () => {
    box(c, -62, -6, 124, 12, 6, '#8a5a3b', ink.dark, 3);
    const h = 16 + 32 * clamp(full);
    box(c, -30, -h / 2, 60, h, 5, '#fff6e2', ink.dark, 3);
    for (let i = 0; i < 6; i += 1) {
      const px = -25 + ((i * 10 + turn * 10) % 60);
      if (px < 27)
        line(c, px, -h / 2 + 4, px + 4, h / 2 - 4, 'rgba(160,110,60,.5)', 2);
    }
    for (const s of [-1, 1])
      box(c, s * 34 - 5, -31, 10, 62, 5, '#c98d57', ink.dark, 3);
  });
}

// ---- the bars at the left, as on the real screen

const TONE = {
  good: '#8fe08a',
  warn: '#ffc978',
  bad: '#ff8a70',
  plain: '#7fe3e0',
};
interface Bar {
  name: string;
  value: number;
  tone?: keyof typeof TONE;
  note?: string;
}
const tone = (v: number): keyof typeof TONE =>
  v > 0.6 ? 'good' : v > 0.3 ? 'warn' : 'bad';
function plate(c: C, bars: readonly Bar[], x = 20, y = 20) {
  const w = 296,
    h = 14 + bars.length * 47;
  box(c, x, y + 4, w, h, 11, 'rgba(12,16,44,.28)');
  box(c, x, y, w, h, 11, 'rgba(12,17,48,.93)', 'rgba(243,238,228,.45)', 1.5);
  bars.forEach((b, i) => {
    const top = y + 24 + i * 47,
      color = TONE[b.tone ?? 'plain'];
    text(c, b.name, x + 14, top, {
      size: 19,
      color: '#f3eee4',
      align: 'left',
      weight: 600,
    });
    if (b.note)
      text(c, b.note, x + w - 14, top, {
        size: 19,
        color,
        align: 'right',
        weight: 700,
      });
    box(c, x + 14, top + 13, w - 28, 11, 5.5, '#060a24');
    if (b.value > 0.01)
      box(
        c,
        x + 14,
        top + 13,
        Math.max(9, (w - 28) * clamp(b.value)),
        11,
        5.5,
        color,
      );
  });
}

// ---- 1: what it is about

const HOME: Point = [352, 232],
  RIVAL: Point = [716, 142];
/** A kite is never quite still. */
const sway = ([x, y]: Point, t: number, n = 0): Point => [
  x + 7 * Math.sin(t * 1.1 + n),
  y + 5 * Math.sin(t * 1.7 + n),
];
function aimOfIt(c: C, t: number) {
  field(c, t);
  const CUT = 3.7,
    gone = between(t, CUT, 6.8, ease.linear);
  const mine = sway(
    walkThrough(t, [
      [1, ...HOME],
      [2.5, 880, 112],
      [3.7, 892, 134],
    ]),
    t,
  );
  const his = sway(RIVAL, t, 2);
  if (gone === 0) thread(c, HIS, his, { sag: 6 });
  thread(c, HAND, mine, {
    t,
    run: t > 2.5 && t < CUT ? 1 : 0,
    sag: t > 2.5 && t < CUT ? 5 : 9,
  });
  if (gone === 0) kite(c, his, 40, 'stripes', 6 * Math.sin(t * 1.3));
  else lost(c, his, 40, 'stripes', gone, -120);
  kite(
    c,
    mine,
    42,
    'eye',
    through(t, [
      [0.5, 0],
      [1, 78],
      [2.4, 78],
      [3.2, 10],
    ]),
  );
  const x = meet(HAND, mine, HIS, his);
  if (t > 2.3 && t < CUT) sawing(c, x, t);
  burst(c, x[0], x[1], between(t, CUT, CUT + 0.5), 64);
  const joy = t > CUT + 0.2;
  players(c, t, {
    mood: joy ? 'happy' : 'plain',
    hisMood: joy ? 'oh' : 'plain',
    ...(joy ? { hisPose: sad } : {}),
  });
  if (t < 1.4) {
    label(c, 'You', 206, 286, { back: '#d8372b', show: pop(t, 0.2) });
    label(c, 'Rival', 846, 322, { back: '#0f7f8a', show: pop(t, 0.5) });
  }
  shoutOut(c, 'Bo kata!', 480, 214, during(t, CUT + 0.25, 6.7, 0.25));
  countDots(c, 480, 480, 3, between(t, 4.4, 4.8), '#8fe08a');
  label(c, joy ? '1 of 3 rivals cut' : 'Cut 3 rivals', 480, 520, { size: 20 });
}

// ---- 2: the nose

const turned = (t: number) =>
  through(t, [
    [0.7, 0],
    [1.6, 78],
    [2.7, 66],
    [3, 66],
    [4.5, -72],
    [5.4, -60],
  ]);
function nose(c: C, t: number) {
  field(c, t, false);
  const mid = sway([540, 258], t * 0.8),
    s = 104,
    a = turned(t);
  thread(c, HAND, mid, { sag: 14 });
  // The way it would take.
  const r = (a * Math.PI) / 180,
    to = (far: number): Point => [
      mid[0] + Math.sin(r) * far,
      mid[1] - Math.cos(r) * far,
    ];
  // Straight up there is less room.
  const far = lerp(204, 250, Math.min(1, Math.abs(a) / 50));
  kite(c, mid, s, 'eye', a);
  path(c, [to(s + 12), to((s + far) / 2), to(far)], {
    t,
    color: ink.yellow,
    width: 8,
    head: true,
  });
  const [nx, ny] = to(s);
  circle(c, nx, ny, 9, ink.yellow, ink.dark, 3);
  label(c, 'This is the nose', 740, 150, {
    show: pop(t, 0.1) * (1 - between(t, 0.7, 0.9)),
    back: '#c22f6b',
  });
  label(c, 'D: to the right', 770, 120, {
    show: pop(t, 0.7) * (1 - between(t, 2.6, 2.8)),
  });
  label(c, 'A: to the left', 320, 100, {
    show: pop(t, 3) * (1 - between(t, 5.6, 5.8)),
  });
  person(c, {
    x: 206,
    y: 516,
    h: 208,
    look: looks.you,
    turn: 325,
    t,
    pose: flying,
    hands: { right: HAND, left: [238, 398] },
  });
  spool(c, 232, 404, 0.42);
}

// ---- 3: pull

const FLY: readonly Point[] = [
  [352, 232],
  [560, 196],
  [748, 160],
];
const FALL: readonly Point[] = [
  [748, 160],
  [764, 268],
  [772, 424],
];
function pull(c: C, t: number) {
  field(c, t);
  const first = between(t, 1.3, 2.6),
    second = between(t, 4.3, 5.4, ease.in),
    down = t > 5.4;
  const mine: Point =
    second > 0
      ? curveAt(FALL, second)
      : first < 1
        ? curveAt(FLY, first)
        : [748, 160];
  const at0: Point = down ? mine : sway(mine, first > 0 && first < 1 ? 0 : t);
  const pulls = (t > 1.3 && t < 2.6) || (t > 4.3 && t < 5.4);
  if (t > 1.1 && t < 3.2)
    path(c, FLY, {
      t,
      color: ink.yellow,
      show: Math.max(0.02, between(t, 1.1, 1.4)),
      head: true,
      width: 4,
    });
  if (t > 4 && !down)
    path(c, FALL, { t, color: '#ff7a5c', head: true, width: 4 });
  thread(c, HAND, at0, {
    t,
    run: pulls ? -1 : 0,
    sag: down ? 34 : pulls ? 2 : 10,
  });
  if (down) shadow(c, 772, 446, 50);
  kite(
    c,
    down ? [772, 424] : at0,
    44,
    'eye',
    through(t, [
      [0.5, 0],
      [1.1, 79],
      [2.7, 79],
      [3.1, 72],
      [4.1, 172],
      [5.4, 176],
      [5.7, 150],
    ]),
  );
  dust(c, 776, 440, between(t, 5.38, 6.3), 74);
  person(c, {
    x: 206,
    y: 516,
    h: 208,
    look: looks.you,
    turn: 325,
    t,
    mood: down ? 'oh' : t > 2.6 && t < 3.6 ? 'happy' : 'plain',
    pose: flying,
    hands: {
      right: pulls ? [HAND[0] - 12 + 8 * Math.sin(t * 14), HAND[1] + 12] : HAND,
      left: [238, 398],
    },
  });
  spool(c, 232, 404, 0.42);
  stamp(c, 'tick', 862, 130, pop(t, 2.6) * (1 - between(t, 3.6, 3.8)));
  stamp(c, 'cross', 860, 372, pop(t, 5.6));
  label(c, 'Nose down + W: crash', 480, 478, {
    show: pop(t, 3.9),
    back: '#c0392f',
  });
}

// ---- 4: cross and give

const OVER: Point = [880, 112];
/** One's own kite over the line of the other: `far` 0..1 is the line given. */
const over = (far: number): Point => [OVER[0] + 26 * far, OVER[1] + 34 * far];
function cross(c: C, t: number) {
  field(c, t);
  const TOUCH = 2.7,
    GIVE = [3, 5.2] as const,
    CUT = 5.2;
  const far = between(t, GIVE[0], GIVE[1], ease.linear);
  const mine = sway(
    t < TOUCH
      ? walkThrough(t, [
          [1.3, ...HOME],
          [TOUCH, ...OVER],
        ])
      : over(far),
    t,
    1,
  );
  const his = sway(RIVAL, t, 2),
    gone = between(t, CUT, 8, ease.linear),
    gives = t > GIVE[0] && t < GIVE[1];
  if (gone === 0) thread(c, HIS, his, { sag: 6 });
  thread(c, HAND, mine, {
    t,
    run: gives ? 1 : t > 1.3 && t < TOUCH ? -1 : 0,
    sag: 7,
  });
  if (gone === 0) kite(c, his, 40, 'stripes', 6 * Math.sin(t * 1.3));
  else lost(c, his, 40, 'stripes', gone, -120);
  kite(
    c,
    mine,
    lerp(42, 34, far),
    'eye',
    through(t, [
      [0.5, 0],
      [1.1, 78],
      [2.7, 78],
      [3.6, 8],
    ]),
  );
  const x = meet(HAND, mine, HIS, his);
  if (t > TOUCH - 0.15 && t < CUT) sawing(c, x, t);
  burst(c, x[0], x[1], between(t, CUT, CUT + 0.5), 70);
  const joy = t > CUT + 0.2;
  players(c, t, {
    mood: joy ? 'happy' : 'plain',
    hisMood: joy ? 'oh' : 'plain',
    ...(joy ? { hisPose: sad } : {}),
    arm: gives ? Math.sin(t * 16) : 0,
  });
  plate(c, [
    {
      name: 'Line on the spool',
      value: 0.72 - 0.5 * far,
      note: `${Math.round(39 + 27 * far)} m out`,
    },
    { name: 'Your line', value: 1 - 0.22 * far, tone: 'good' },
    { name: 'Bunty’s line', value: 1 - far },
  ]);
  if (t < CUT)
    label(c, 'Lines touch!', 480, 478, {
      show: pop(t, TOUCH),
      size: 26,
    });
  shoutOut(c, 'Bo kata!', 480, 226, during(t, CUT + 0.2, 7.6, 0.25));
  spool(
    c,
    480,
    330,
    pop(t, GIVE[0]) * (1 - between(t, 5.2, 5.4)),
    1 - 0.7 * far,
    t * 5,
  );
}

// ---- 5: never stand still, and what to do when the spool is empty

function still(c: C, t: number) {
  field(c, t);
  const LOSE = 2.4,
    AGAIN = 4,
    CUT = 7.2;
  const bad = t < AGAIN,
    s = t - AGAIN;
  const far = bad ? 0 : between(s, 0.4, 1.9, ease.linear),
    back = bad ? 0 : between(s, 2.1, CUT - AGAIN, ease.linear);
  const saw = bad
    ? between(t, 0.2, LOSE, ease.linear)
    : between(s, 0.4, CUT - AGAIN, ease.linear);
  const mineGone = bad ? between(t, LOSE, AGAIN + 0.2, ease.linear) : 0,
    hisGone = between(t, CUT, CUT + 2.8, ease.linear);
  const mine = sway(bad ? OVER : over(far - 0.8 * back), t, 1),
    his = sway(RIVAL, t, 2);
  const gives = !bad && s > 0.4 && s < 1.9,
    pulls = !bad && s > 2.1 && t < CUT;
  if (hisGone === 0)
    thread(c, HIS, his, { t, sag: 6, run: bad && t < LOSE ? 1 : 0 });
  if (mineGone === 0)
    thread(c, HAND, mine, {
      t,
      run: gives ? 1 : pulls ? -1 : 0,
      sag: pulls ? 1 : 7,
    });
  if (hisGone === 0) kite(c, his, 40, 'stripes', 6 * Math.sin(t * 1.3));
  else lost(c, his, 40, 'stripes', hisGone, -120);
  if (mineGone === 0)
    kite(c, mine, 42 - 8 * (far - back), 'eye', 8 + 8 * Math.sin(t));
  else lost(c, [mine[0] - 60, mine[1]], 42, 'eye', mineGone);
  const x = meet(HAND, mine, HIS, his);
  if ((bad && t < LOSE) || (!bad && t < CUT)) sawing(c, x, t);
  burst(c, x[0], x[1], between(t, LOSE, LOSE + 0.5), 64, '#ff8a70');
  burst(c, x[0], x[1], between(t, CUT, CUT + 0.5), 70);
  const lose = bad && t > LOSE,
    joy = t > CUT + 0.1;
  players(c, t, {
    mood: lose ? 'sad' : joy ? 'happy' : 'plain',
    ...(lose ? { pose: sad } : {}),
    ...(joy ? { hisPose: sad } : {}),
    hisMood: lose ? 'happy' : joy ? 'oh' : 'plain',
    arm: gives || pulls ? Math.sin(t * 16) : 0,
  });
  const left = 0.42 * (1 - far) + 0.4 * back,
    mineLeft = bad ? 1 - saw : 1 - 0.35 * saw;
  plate(c, [
    {
      name: 'Line on the spool',
      value: bad ? 0.42 : left,
      ...(!bad && far >= 1 && back < 0.12
        ? { note: 'Empty: pull!', tone: 'warn' as const }
        : {}),
    },
    { name: 'Your line', value: mineLeft, tone: tone(mineLeft) },
    { name: 'Bunty’s line', value: bad ? 1 - 0.12 * saw : 1 - saw },
  ]);
  label(c, 'No key pressed', 480, 478, {
    back: '#c0392f',
    size: 25,
    show: pop(t, 0.3) * (1 - between(t, AGAIN - 0.2, AGAIN)),
  });
  stamp(
    c,
    'cross',
    480,
    300,
    pop(t, LOSE + 0.2) * (1 - between(t, 3.7, 3.9)),
    46,
  );
  if (!bad)
    label(c, pulls || joy ? 'then pull' : 'give …', 480, 478, {
      back: '#2f8f55',
      size: 25,
      show: pop(s, 0.3),
    });
  stamp(c, 'tick', 480, 300, pop(t, CUT + 0.25), 46);
}

// ---- 6: the pull on the line

function snap(c: C, t: number) {
  field(c, t);
  const SNAP = 2.6,
    AGAIN = 4.1,
    bad = t < AGAIN;
  const force = bad
    ? through(
        t,
        [
          [0.5, 0.3],
          [1.5, 0.95],
          [SNAP, 1],
          [SNAP + 0.1, 0],
        ],
        ease.linear,
      )
    : through(
        t,
        [
          [4.6, 0.3],
          [5.6, 0.95],
          [5.9, 0.97],
          [6.5, 0.35],
          [7, 0.35],
          [7.8, 0.72],
        ],
        ease.linear,
      );
  const pulls = (t > 0.5 && t < SNAP) || (t > 4.6 && t < 5.9) || t > 7;
  const gone = bad ? between(t, SNAP, AGAIN + 0.3, ease.linear) : 0;
  const mine: Point = bad
    ? walkThrough(t, [
        [0.5, 430, 270],
        [SNAP, 690, 130],
      ])
    : walkThrough(t, [
        [4.6, 430, 270],
        [5.9, 590, 184],
        [7, 604, 178],
        [8, 690, 132],
      ]);
  const red = force > 0.93,
    x = red ? 2.4 * Math.sin(t * 70) : 0;
  if (gone === 0)
    thread(c, HAND, [mine[0] + x, mine[1]], {
      t,
      run: pulls ? -1 : 0,
      sag: pulls ? 0 : 12,
      color: red ? '#ff7a5c' : '#fffdf2',
    });
  if (gone === 0) kite(c, [mine[0] + x, mine[1]], 46, 'eye', 61);
  else lost(c, [690, 130], 46, 'eye', gone);
  burst(c, 470, 250, between(t, SNAP, SNAP + 0.5), 66, '#ff8a70');
  const lose = bad && t > SNAP;
  person(c, {
    x: 206,
    y: 516,
    h: 208,
    look: looks.you,
    turn: 325,
    t,
    mood: lose ? 'sad' : red ? 'oh' : t > 6.2 ? 'happy' : 'plain',
    pose: lose
      ? poses(t, [
          [SNAP, flying],
          [SNAP + 0.4, sad],
        ])
      : change(flying, { lean: pulls ? -4 - 10 * force : -4 }),
    hands: lose ? {} : { right: HAND, left: [238, 398] },
  });
  if (!lose) spool(c, 232, 404, 0.42);
  // The bar of the real screen, large: this is what one has to watch.
  at(c, 20, 20, { size: 1.3 }, () =>
    plate(
      c,
      [
        {
          name: 'Pull on the line',
          value: force,
          tone: red ? 'bad' : force > 0.75 ? 'warn' : 'good',
          note: red ? 'Let go!' : '',
        },
      ],
      0,
      0,
    ),
  );
  if (red) ring(c, 183, 66, 172, t, { color: '#ff8a70', flat: 0.36 });
  stamp(
    c,
    'cross',
    560,
    330,
    pop(t, SNAP + 0.2) * (1 - between(t, 3.8, 4)),
    46,
  );
  label(c, 'Held too long: snap!', 560, 400, {
    show: pop(t, SNAP + 0.3) * (1 - between(t, 3.8, 4)),
    back: '#c0392f',
    size: 25,
  });
  if (t > 5.9)
    label(c, 'Let go, then pull again', 560, 400, {
      show: pop(t, 5.95),
      back: '#2f8f55',
      size: 25,
    });
  stamp(c, 'tick', 560, 330, pop(t, 6.2), 46);
}

const tutorial: Tutorial = {
  id: 'kites',
  theme: { back: '#7cc4e8', main: '#c22f6b', accent: '#ffc94a' },
  steps: [
    {
      title: 'Cut three kites',
      text: 'Everybody flies a kite on a line. Cut the lines of three rivals, one after the other. You have three kites to lose.',
      seconds: 7,
      draw: aimOfIt,
    },
    {
      title: 'Turn the nose',
      text: 'A kite can only fly where its nose points. D turns the nose to the right, A to the left.',
      seconds: 6,
      keys: [
        { key: 'A', down: [[3, 4.5]] },
        { key: 'D', down: [[0.7, 1.6]] },
      ],
      draw: nose,
    },
    {
      title: 'Pull: it shoots ahead',
      text: 'First turn the nose, then hold W: the kite shoots that way. Never pull with the nose down, or it hits the ground.',
      seconds: 7,
      keys: [
        {
          key: 'D',
          down: [
            [0.5, 1.1],
            [3.1, 4.1],
          ],
        },
        {
          key: 'W',
          down: [
            [1.3, 2.6],
            [4.3, 5.4],
          ],
        },
      ],
      draw: pull,
    },
    {
      title: 'Cross the line, then give',
      text: 'Fly over the rival’s line. As soon as the lines touch, hold S: your line runs out fast, and a running line cuts.',
      seconds: 8,
      keys: [
        { key: 'D', down: [[0.5, 1.1]] },
        { key: 'W', down: [[1.3, 2.7]] },
        { key: 'S', down: [[3, 5.2]] },
      ],
      draw: cross,
    },
    {
      title: 'Never hold still',
      text: 'While the lines touch, a line that stands still gets cut. Give with S. Is the spool empty? Then pull with W.',
      seconds: 9,
      keys: [
        { key: 'S', down: [[4.4, 5.9]] },
        { key: 'W', down: [[6.1, 7.2]] },
      ],
      draw: still,
    },
    {
      title: 'Let go when it is red',
      text: 'A long pull makes the bar red. Let go of W at once, or your own line snaps. Then pull again.',
      seconds: 8.5,
      keys: [
        {
          key: 'W',
          down: [
            [0.5, 2.6],
            [4.6, 5.9],
            [7, 8],
          ],
        },
      ],
      draw: snap,
    },
  ],
};
export default tutorial;
