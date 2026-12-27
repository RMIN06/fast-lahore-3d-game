import {
  arrow,
  at,
  between,
  blend,
  board,
  box,
  burst,
  chair,
  change,
  circle,
  clamp,
  clear,
  confetti,
  countDots,
  cup,
  during,
  dust,
  ease,
  fingers,
  glow,
  hand,
  handsOnHips,
  ink,
  label,
  lerp,
  line,
  looks,
  loop,
  mix,
  oval,
  paper,
  person,
  phone,
  pop,
  pose,
  poses,
  ring,
  run,
  shade,
  shadow,
  shake,
  shape,
  sit,
  sparkle,
  speech,
  stamp,
  stand,
  table,
  tableTop,
  text,
  through,
  timer,
  wash,
  waves,
} from '../kit';
import type { C, Point } from '../kit';
import type { Tutorial } from '../types';

// Exam week: three times a night with the book, a run to the hall and an exam.
// Times and rules are those of src/stories/examweek: an orange dot shows where
// the marker or the pen goes on, the mosquito sits for 1.45 s, a dry pen wants
// Space three times, three marks for a right answer and one for neat writing.

const BAG = '#8a5a3b',
  GOLD = '#ffd21f',
  BLUE = '#1a2f7d',
  FAINT = 'rgba(60,76,120,.22)';
const you = { ...looks.you, bag: BAG };
const SLEEVE = '#1aa6b4';

// ---- lines that are written or marked

type Stroke = readonly Point[];
/** Draws the first `k` (0..1) of some strokes; gives back where the pen is. */
function ink2(
  c: C,
  strokes: readonly Stroke[],
  k: number,
  color: string,
  w: number,
): Point {
  const long = strokes.map((s) =>
    s
      .slice(1)
      .reduce(
        (sum, p, i) => sum + Math.hypot(p[0] - s[i]![0], p[1] - s[i]![1]),
        0,
      ),
  );
  let left = clamp(k) * long.reduce((a, b) => a + b, 0),
    end: Point = strokes[0]![0]!;
  c.save();
  c.beginPath();
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.lineWidth = w;
  c.strokeStyle = color;
  strokes.forEach((s, n) => {
    if (left <= 0.01 && n > 0) return;
    c.moveTo(s[0]![0], s[0]![1]);
    end = s[0]!;
    for (let i = 1; i < s.length && left > 0; i += 1) {
      const a = s[i - 1]!,
        b = s[i]!,
        d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
        q = Math.min(1, left / d);
      end = [lerp(a[0], b[0], q), lerp(a[1], b[1], q)];
      c.lineTo(end[0], end[1]);
      left -= d;
    }
    // Lifted here: the pen goes on at the next one.
    if (left > 0.01 && strokes[n + 1]) end = strokes[n + 1]![0]!;
    else if (left <= 0.01) left = 0;
  });
  c.stroke();
  c.restore();
  return end;
}
/** The orange dot: here it goes on. */
function dot(c: C, x: number, y: number, t: number, show = 1): void {
  if (show <= 0) return;
  circle(c, x, y, (13 + 3 * Math.sin(t * 7)) * show, clear(ink.orange, 0.35));
  circle(c, x, y, 8 * show, ink.orange, ink.white, 2.5);
}
/** A pen or marker in a hand; the tip is at x, y. */
function writing(
  c: C,
  x: number,
  y: number,
  color: string,
  how: { thick?: number; turn?: number; lift?: number } = {},
): void {
  const { thick = 13, turn = -52, lift = 0 } = how;
  at(c, x + lift * 0.4, y - lift, {}, () => {
    at(c, 0, 0, { turn }, () => {
      shape(
        c,
        [
          [0, 0],
          [20, -thick * 0.36],
          [20, thick * 0.36],
        ],
        shade(color, -0.1),
        ink.dark,
        2,
      );
      box(c, 18, -thick / 2, 128, thick, 4, color, ink.dark, 2.4);
      box(c, 104, -thick / 2, 42, thick, 4, shade(color, -0.35), ink.dark, 2.4);
    });
    hand(c, {
      x: 118,
      y: 36,
      size: 132,
      turn: 222,
      shape: fingers.pinch,
      sleeve: SLEEVE,
      arm: 3.4,
    });
  });
}

// ---- 1 the book

/** The desk at night: a warm lamp from the left. */
function desk(c: C, t: number): void {
  tableTop(c, '#7a4e33');
  glow(c, 150, 60, 560, '#ffcf7a', 0.55);
  // Chai, the flask and the phone with the alarm.
  oval(c, 862, 168, 34, 28, 'rgba(20,10,8,.35)');
  circle(c, 856, 160, 30, '#e8eef2', ink.dark, 2.5);
  circle(c, 856, 160, 23, '#a5632f', '#7a431c', 2);
  oval(c, 849, 153, 8, 5, 'rgba(255,240,210,.6)');
  oval(c, 880, 276, 42, 36, 'rgba(20,10,8,.35)');
  circle(c, 874, 266, 38, '#a43227', ink.dark, 2.5);
  circle(c, 874, 266, 24, '#c9493c', shade('#a43227', -0.3), 2);
  for (let i = 0; i < 3; i += 1) {
    const k = loop(t * 0.4 + i / 3, 1);
    circle(
      c,
      856 + 9 * Math.sin(k * 6 + i),
      150 - 60 * k,
      7 + 9 * k,
      `rgba(255,255,255,${0.28 * Math.sin(k * Math.PI)})`,
    );
  }
}
const LEFT = 98,
  FOLD = 440,
  RIGHT = 782,
  TOP = 74,
  LOW = 476;
function openBook(c: C): void {
  box(
    c,
    LEFT - 12,
    TOP + 8,
    RIGHT - LEFT + 28,
    LOW - TOP + 14,
    10,
    'rgba(20,8,6,.4)',
  );
  box(
    c,
    LEFT - 14,
    TOP - 12,
    RIGHT - LEFT + 28,
    LOW - TOP + 24,
    10,
    '#7d2b26',
    ink.dark,
    3,
  );
}
/** What a page says: one large sentence to mark, small lines round it. */
function page(
  c: C,
  x: number,
  words: readonly [string, string],
  n: number,
): void {
  const w = FOLD - LEFT;
  box(c, x, TOP, w, LOW - TOP, 3, '#fbf3df', '#a8926c', 2);
  const inner = x === LEFT ? 1 : 0;
  wash(
    c,
    x + (inner ? w - 46 : 0),
    TOP + 2,
    46,
    LOW - TOP - 4,
    inner ? '#fbf3df' : '#e2d3b2',
    inner ? '#e2d3b2' : '#fbf3df',
  );
  text(c, n % 2 ? 'Calculus' : 'Chapter 3', x + 32, TOP + 34, {
    size: 20,
    color: '#9a7d58',
    align: 'left',
  });
  for (const y of [66, 84, 102, 286, 304, 322, 340])
    box(
      c,
      x + 32,
      TOP + y,
      w - (y === 102 || y === 340 ? 150 : 64),
      6,
      3,
      'rgba(90,70,50,.2)',
    );
  words.forEach((s, i) =>
    text(c, s, x + 32, TOP + 168 + i * 56, {
      size: 30,
      color: '#2b2320',
      align: 'left',
      weight: 700,
    }),
  );
  text(c, String(n), x + w / 2, LOW - 20, { size: 18, color: '#9a7d58' });
}
/** The two lines of a page that the marker follows. */
const lines = (x: number, a: number, b: number): Stroke[] => [
  [
    [x + 32, TOP + 168],
    [x + 32 + a, TOP + 168],
  ],
  [
    [x + 32, TOP + 224],
    [x + 32 + b, TOP + 224],
  ],
];
const A = lines(LEFT, 262, 118),
  B = lines(FOLD, 272, 150);
const MARKS = [
    [0.8, 2.6],
    [3.2, 4.8],
  ] as const,
  TURN = [5.6, 6.5] as const;
function reading(c: C, t: number): void {
  desk(c, t);
  openBook(c);
  const a = between(t, MARKS[0][0], MARKS[0][1], ease.linear),
    b = between(t, MARKS[1][0], MARKS[1][1], ease.linear),
    turn = between(t, TURN[0], TURN[1]);
  page(
    c,
    LEFT,
    turn < 1
      ? ['The derivative of', 'x³ is 3x².']
      : ['A constant has', 'the slope zero.'],
    turn < 1 ? 41 : 43,
  );
  page(
    c,
    FOLD,
    turn > 0
      ? ['The sine turns', 'into cosine.']
      : ['Near 0, sin x', 'over x is one.'],
    turn > 0 ? 44 : 42,
  );
  c.save();
  c.globalCompositeOperation = 'multiply';
  if (turn < 1 && a > 0) ink2(c, A, a, GOLD, 36);
  if (turn === 0 && b > 0) ink2(c, B, b, GOLD, 36);
  c.restore();
  // The page that is turned.
  if (turn > 0 && turn < 1) {
    const k = Math.cos(turn * Math.PI),
      far = FOLD + (RIGHT - FOLD) * k,
      up = 34 * Math.sin(turn * Math.PI);
    shape(
      c,
      [
        [FOLD, TOP],
        [far, TOP - up],
        [far, LOW - up],
        [FOLD, LOW],
      ],
      k > 0 ? '#f3e8cc' : '#fbf3df',
      '#a8926c',
      2,
    );
    hand(c, {
      x: far + 66,
      y: 400 - up,
      size: 124,
      turn: 200,
      shape: fingers.pinch,
      sleeve: SLEEVE,
      arm: 4.6,
    });
  }
  line(c, FOLD, TOP, FOLD, LOW, 'rgba(90,60,40,.5)', 3);
  if (t < TURN[0]) {
    const second = t > 2.85,
      strokes = second ? B : A,
      k = second ? b : a;
    // Where the tip is: with a small lift between the two pages.
    c.save();
    c.globalAlpha = 0;
    const tip = ink2(c, strokes, k, GOLD, 1);
    c.restore();
    const move = between(t, 2.7, 3.15),
      end = A[1]![1]!,
      start: Point = second ? tip : t > 2.7 ? end : tip;
    const x = t > 2.7 && t < 3.2 ? lerp(end[0], B[0]![0]![0], move) : start[0],
      y = t > 2.7 && t < 3.2 ? lerp(end[1], B[0]![0]![1], move) : start[1];
    const away = between(t, 4.9, 5.5);
    dot(c, x, y, t, 1 - away);
    if (away < 1)
      writing(c, x + 10 + 260 * away, y + 260 * away, GOLD, {
        thick: 22,
        lift: 26 * Math.sin(move * Math.PI) * (t < 3.2 ? 1 : 0),
      });
  }
  stamp(c, 'tick', 370, 414, pop(t, 2.6) * (1 - between(t, 5.5, 5.7)), 28);
  stamp(c, 'tick', 712, 414, pop(t, 4.8) * (1 - between(t, 5.5, 5.7)), 28);
  if (t > 4.9 && t < 5.7)
    arrow(c, [700, 270], [520, 270], {
      color: ink.orange,
      width: 8,
      show: between(t, 5, 5.5),
      bow: 30,
    });
  label(c, `${t < 2.6 ? 0 : t < 4.8 ? 1 : 2} of 6 read`, 440, 36, {
    back: '#7d2b26',
    size: 24,
  });
}

// ---- 2 awake

/** The big table at night, the lamp is on. */
function night(c: C, t: number, dawn = 0): void {
  wash(c, 0, 0, 960, 400, '#2c3360', '#3d3a66');
  wash(c, 0, 400, 960, 140, '#4b3a4c', '#5a4552');
  box(c, 0, 396, 960, 9, 0, '#272c52');
  // Window with the moon.
  box(c, 92, 66, 190, 170, 6, '#6b5848', ink.dark, 3);
  c.save();
  c.beginPath();
  c.rect(104, 78, 166, 146);
  c.clip();
  wash(c, 104, 78, 166, 146, '#121a44', '#2b3a78');
  circle(c, 226, 116, 20, '#f6efcf');
  circle(c, 217, 110, 18, '#141c47');
  for (let i = 0; i < 9; i += 1)
    circle(
      c,
      116 + ((i * 53) % 146),
      92 + ((i * 37) % 118),
      1.5 + 0.7 * Math.sin(t * 3 + i),
      '#fff',
    );
  if (dawn > 0) {
    c.globalAlpha = dawn;
    wash(c, 104, 78, 166, 146, '#8fc4e8', '#ffd9a0');
    circle(c, 228, 206, 24, '#fff0b8');
  }
  c.restore();
  line(c, 187, 78, 187, 224, '#6b5848', 6);
  line(c, 104, 152, 270, 152, '#6b5848', 6);
  // Shelf.
  box(c, 620, 170, 250, 12, 3, '#7a4e33', ink.dark, 2.5);
  [
    '#c0503f',
    '#3b6fc4',
    '#e9a93a',
    '#4a9a78',
    '#7a5bb5',
    '#c0503f',
    '#d9b98a',
  ].forEach((color, i) =>
    box(
      c,
      634 + i * 27,
      170 - 58 - (i % 3) * 8,
      23,
      58 + (i % 3) * 8,
      2,
      color,
      ink.dark,
      2,
    ),
  );
}
/** A clock on the wall; `hour` with its part. */
function clock(c: C, x: number, y: number, r: number, hour: number): void {
  circle(c, x + 3, y + 5, r, 'rgba(0,0,0,.25)');
  circle(c, x, y, r, ink.white, ink.dark, 4);
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    circle(
      c,
      x + Math.sin(a) * r * 0.8,
      y - Math.cos(a) * r * 0.8,
      i % 3 ? 1.6 : 3,
      ink.dark,
    );
  }
  const h = (hour / 12) * Math.PI * 2,
    m = hour * Math.PI * 2;
  line(
    c,
    x,
    y,
    x + Math.sin(h) * r * 0.48,
    y - Math.cos(h) * r * 0.48,
    ink.dark,
    5,
  );
  line(
    c,
    x,
    y,
    x + Math.sin(m) * r * 0.7,
    y - Math.cos(m) * r * 0.7,
    ink.red,
    3,
  );
}
const UP = 2.7,
  SIP = [5, 6.7] as const;
function awake(c: C, t: number): void {
  night(c, t);
  clock(c, 440, 118, 46, 11 + t * 0.16);
  glow(c, 700, 300, 330, '#ffcf7a', 0.5);
  const sleepy = Math.max(
    between(t, 0.5, UP - 0.1) * (1 - between(t, UP, UP + 0.2)),
    0.45 * between(t, 3.8, 5) * (1 - between(t, 5.7, 6.4)),
  );
  const nod = poses(t, [
    [
      0.5,
      change(sit, { lean: 16, head: 18, armR: [58, 4, 34], armL: [50, 4, 42] }),
    ],
    [
      UP - 0.2,
      change(sit, { lean: 38, head: 62, armR: [58, 4, 34], armL: [50, 4, 42] }),
    ],
    [
      UP + 0.15,
      change(sit, { lean: 0, head: -16, armR: [40, 8, 50], armL: [40, 8, 50] }),
    ],
    [
      3.6,
      change(sit, { lean: 14, head: 14, armR: [58, 4, 34], armL: [50, 4, 42] }),
    ],
    [
      4.9,
      change(sit, { lean: 22, head: 30, armR: [58, 4, 34], armL: [50, 4, 42] }),
    ],
    [
      5.5,
      change(sit, { lean: 6, head: -4, armR: [62, 4, 84], armL: [50, 4, 42] }),
    ],
    [
      6.4,
      change(sit, {
        lean: 0,
        head: -18,
        armR: [70, 4, 100],
        armL: [50, 4, 42],
      }),
    ],
    [
      7,
      change(sit, { lean: 12, head: 10, armR: [58, 4, 34], armL: [50, 4, 42] }),
    ],
  ]);
  chair(c, 456, 496, 80, { color: '#8a5a3b' });
  const drink = during(t, SIP[0], SIP[1], 0.45);
  const j = person(c, {
    x: 470,
    y: 496,
    h: 292,
    hip: [470, 402],
    look: looks.you,
    pose: nod,
    t,
    mood:
      t > UP && t < 3.6
        ? 'oh'
        : t > 6.5
          ? 'happy'
          : sleepy > 0.4
            ? 'sad'
            : 'plain',
    noShadow: true,
    inRight:
      drink > 0.3
        ? (h) =>
            at(h, 8, 0, { turn: -40 - 40 * drink }, () => cup(h, 0, 16, 34))
        : undefined,
  });
  table(c, 730, 498, 380, 146, '#8a5a3b');
  // Open book, lamp, chai.
  shape(
    c,
    [
      [590, 352],
      [664, 342],
      [740, 352],
      [664, 358],
    ],
    '#fbf3df',
    ink.dark,
    2.4,
  );
  shape(
    c,
    [
      [586, 354],
      [664, 360],
      [744, 354],
      [664, 366],
    ],
    '#7d2b26',
    ink.dark,
    2,
  );
  line(c, 868, 350, 868, 262, ink.dark, 8);
  line(c, 868, 350, 868, 262, '#c9a45a', 4);
  oval(c, 868, 350, 30, 7, '#c9a45a', ink.dark, 2.4);
  shape(
    c,
    [
      [840, 230],
      [886, 222],
      [908, 268],
      [826, 282],
    ],
    '#e9a93a',
    ink.dark,
    2.6,
  );
  for (let i = 0; i < 3; i += 1)
    if (!(i === 0 && t > SIP[0] + 0.3))
      cup(c, 772 + i * 26, 352, 30, i === 0 ? t : 0);
  // Your eyes: the lids come down over the picture.
  const lid = 250 * sleepy;
  if (lid > 1)
    for (const s of [0, 1]) {
      c.beginPath();
      const y = s ? 540 : 0,
        to = s ? 540 - lid * 0.8 : lid;
      c.moveTo(0, y);
      c.lineTo(960, y);
      c.lineTo(960, lerp(y, to, 0.55));
      c.quadraticCurveTo(
        480,
        to + (s ? -1 : 1) * lid * 0.35,
        0,
        lerp(y, to, 0.55),
      );
      c.closePath();
      c.fillStyle = 'rgba(16,12,30,.88)';
      c.fill();
    }
  if (sleepy > 0.55)
    [0, 1, 2].forEach((i) => {
      const k = loop(t * 0.7 + i / 3, 1);
      text(c, 'z', j.head[0] + 46 + 40 * k, j.head[1] - 20 - 70 * k, {
        size: 22 + 16 * k,
        color: clear(ink.white, Math.sin(k * Math.PI)),
      });
    });
  label(c, 'Head up!', 480, 214, {
    back: ink.green,
    show: pop(t, UP) * (1 - between(t, 3.8, 4)),
    size: 30,
  });
  burst(c, j.head[0], j.head[1], between(t, UP, UP + 0.4), 84);
  stamp(c, 'tick', 610, 214, pop(t, UP + 0.1) * (1 - between(t, 3.8, 4)), 28);
  label(c, 'wide awake', 480, 214, {
    back: ink.orange,
    show: pop(t, 6.6),
    size: 28,
  });
}

// ---- 3 sleep, mosquito, alarm

const LIE = 0.7,
  WRONG = 2.3,
  SITS = 3.5,
  SLAP = 4.3,
  RING = 5.9,
  STOP = 6.7;
function mosquito(c: C, x: number, y: number, t: number, sits: number): void {
  at(c, x, y, { size: 1.15 }, () => {
    const flap = sits ? 0.35 : Math.abs(Math.sin(t * 60));
    for (const s of [-1, 1])
      oval(
        c,
        -4 + s * 3,
        -9,
        5,
        13 * (0.4 + 0.6 * flap),
        'rgba(220,235,255,.75)',
        ink.dark,
        1.4,
        s * 32,
      );
    for (const q of [-8, -1, 6]) {
      line(c, q, 0, q - 6, 12, ink.dark, 1.8);
      line(c, q, 0, q + 6, 12, ink.dark, 1.8);
    }
    oval(c, -4, 0, 15, 5, '#5a4038', ink.dark, 1.8);
    circle(c, 13, -2, 5.5, '#5a4038', ink.dark, 1.8);
    line(c, 17, 0, 26, 7, ink.dark, 2);
  });
}
/** Somebody who sleeps with the head on the table. */
const SLUMP = change(sit, {
  lean: 58,
  head: 44,
  armR: [96, 6, 20],
  armL: [92, 6, 20],
});
const BOARD = 376;
function sleeping(c: C, t: number): void {
  const dawn = between(t, 5.4, 6.1);
  night(c, t, dawn);
  clock(
    c,
    480,
    118,
    46,
    through(t, [
      [0, 2],
      [5, 3],
      [5.9, 6.5],
    ]),
  );
  // Your friend sleeps on the other side of the table, until you slap too early.
  const angry = during(t, WRONG, 3.4, 0.2);
  chair(c, 832, 498, 82, { color: '#8a5a3b', flip: true });
  const f = person(c, {
    x: 820,
    y: 498,
    h: 278,
    hip: [820, 410],
    look: looks.boyTwo,
    turn: 180,
    pose:
      angry > 0
        ? blend(SLUMP, change(sit, { lean: 2, armR: [70, 20, 50] }), angry)
        : SLUMP,
    mood: angry > 0.5 ? 'angry' : 'plain',
    noShadow: true,
    t,
  });
  speech(c, 'Kya hua?!', f.head[0], f.head[1] - 26, {
    show: during(t, WRONG + 0.15, 3.3, 0.2),
    size: 24,
    up: 26,
    aside: -20,
  });
  const down = between(t, LIE, LIE + 0.5),
    up = between(t, STOP + 0.3, STOP + 0.7),
    slap = during(t, SLAP - 0.12, SLAP + 0.55, 0.12),
    miss = during(t, WRONG - 0.12, WRONG + 0.45, 0.12),
    off = during(t, STOP - 0.12, STOP + 0.35, 0.12);
  const spot: Point = [478, BOARD - 2];
  const tired = change(sit, {
    lean: 20,
    head: 26,
    armR: [58, 4, 34],
    armL: [50, 4, 42],
  });
  chair(c, 266, 498, 82, { color: '#8a5a3b' });
  const slam = Math.max(slap, miss, off),
    reach: Point = off > 0 ? [668, BOARD - 34] : [spot[0] - 8, spot[1] - 6];
  const j = person(c, {
    x: 280,
    y: 498,
    h: 292,
    hip: [280, 408],
    look: looks.you,
    pose:
      up > 0
        ? blend(
            SLUMP,
            change(sit, {
              lean: -4,
              head: -10,
              armR: [160, 22, 24],
              armL: [160, 22, 24],
            }),
            up,
          )
        : blend(blend(tired, SLUMP, down), change(SLUMP, { lean: 70 }), slam),
    mood: up > 0.5 ? 'happy' : slam > 0 ? 'oh' : 'plain',
    t,
    noShadow: true,
    hands:
      slam > 0
        ? {
            right: [
              lerp(400, reach[0], slam),
              lerp(BOARD - 60, reach[1], slam),
            ],
          }
        : {},
  });
  table(c, 548, 498, 500, 122, '#8a5a3b');
  // The open book.
  shape(
    c,
    [
      [562, BOARD],
      [618, BOARD - 9],
      [674, BOARD],
      [618, BOARD + 5],
    ],
    '#fbf3df',
    ink.dark,
    2.2,
  );
  cup(c, 410, BOARD, 30);
  if (down > 0.9 && up === 0 && slam === 0)
    [0, 1, 2].forEach((i) => {
      const k = loop(t * 0.6 + i / 3, 1);
      text(c, 'z', j.head[0] - 10 + 30 * k, j.head[1] - 40 - 64 * k, {
        size: 20 + 14 * k,
        color: clear(ink.white, Math.sin(k * Math.PI)),
      });
    });
  // The phone lies there with the alarm.
  const rings = t > RING && t < STOP;
  at(c, 690, BOARD - 26, { turn: rings ? 8 * Math.sin(t * 60) : 0 }, () =>
    phone(c, 0, 0, 34, {
      lit: dawn,
      screen: (g) => {
        g.fillStyle = t < RING ? '#22304a' : t < STOP ? '#d8372b' : '#3fae6a';
        g.fillRect(-60, -90, 120, 180);
      },
    }),
  );
  label(c, '06:30', 690, BOARD - 88, {
    back: t < STOP ? ink.red : ink.green,
    show: pop(t, RING - 0.1),
    size: 26,
  });
  if (rings)
    for (const to of [0, 180])
      waves(c, 690 + (to ? -30 : 30), BOARD - 26, t, {
        to,
        color: ink.white,
        r: 46,
      });
  // The mosquito: round and round, then it sits down beside the book.
  if (t > 1.2 && t < SLAP) {
    const sits = t > SITS ? 1 : 0,
      land = between(t, SITS - 0.5, SITS),
      a = t * 3.4;
    const x = lerp(560 + 86 * Math.sin(a), spot[0] + 14, land),
      y = lerp(256 + 34 * Math.cos(a * 1.7), spot[1] - 12, land);
    if (!sits)
      waves(c, x - 10, y, t, { to: 180, r: 46, color: '#cfd8ff', wide: 40 });
    mosquito(c, x, y, t, sits);
    ring(c, x, y, 36, t, {
      flat: 1,
      color: ink.green,
      show: sits * pop(t, SITS),
    });
  }
  burst(c, spot[0] + 10, spot[1] - 14, between(t, SLAP, SLAP + 0.4), 70);
  label(c, 'It flies: wait', 480, 200, {
    back: '#5c6aa0',
    show: pop(t, 1.3) * (1 - between(t, WRONG - 0.05, WRONG)),
    size: 24,
  });
  stamp(c, 'cross', 480, 204, pop(t, WRONG) * (1 - between(t, 3.2, 3.4)));
  label(c, 'It sits: now!', 480, 200, {
    back: ink.green,
    show: pop(t, SITS) * (1 - between(t, SLAP + 0.9, SLAP + 1.1)),
    size: 24,
  });
  stamp(
    c,
    'tick',
    610,
    200,
    pop(t, SLAP + 0.1) * (1 - between(t, SLAP + 0.9, SLAP + 1.1)),
    26,
  );
  // Morning: the light comes through the window.
  if (dawn > 0) {
    c.fillStyle = `rgba(255,214,150,${0.14 * dawn})`;
    c.fillRect(0, 0, 960, 540);
    glow(c, 187, 150, 240, '#ffdf9a', 0.35 * dawn);
  }
  stamp(c, 'tick', 480, 214, pop(t, STOP + 0.15));
}

// ---- 4, 5 the way to the hall

/** A long corridor that comes towards us. `ahead` in metres, `aside` too. */
function corridor(ahead: number, aside: number) {
  const horizon = 196;
  const see = (x: number, z: number, up = 0): [number, number, number] => {
    const d = Math.max(0.5, z - ahead + 3.4),
      f = 520 / d;
    return [480 + (x - aside * 0.75) * f, horizon + (1.75 - up) * f * 0.92, f];
  };
  const back = (c: C, end: number) => {
    const wall = (
      s: 1 | -1,
      z0: number,
      z1: number,
      u0: number,
      u1: number,
      color: string,
    ) => {
      const [a, b] = see(s * 2.7, z0, u0),
        [, e] = see(s * 2.7, z0, u1),
        [g, h] = see(s * 2.7, z1, u0),
        [, k] = see(s * 2.7, z1, u1);
      shape(
        c,
        [
          [a, b],
          [a, e],
          [g, k],
          [g, h],
        ],
        color,
      );
    };
    const near = ahead - 2.8;
    const [l, low, f] = see(-2.7, end),
      [r] = see(2.7, end);
    wash(c, 0, 0, 960, horizon, '#d9d2c4', '#efe9da');
    wash(c, 0, horizon, 960, 540 - horizon, '#b9ac98', '#9c8e7a');
    // Tiles that go by.
    for (let i = 0; i < 16; i += 1) {
      const z = Math.floor(ahead / 2) * 2 - 2 + i * 2;
      if (z > end) break;
      const [, y] = see(0, z);
      line(c, 0, y, 960, y, 'rgba(90,76,60,.25)', 2);
    }
    for (let i = -2; i <= 2; i += 1) {
      const [a, b] = see(i * 1.08, near),
        [g, h] = see(i * 1.08, end);
      line(c, a, b, g, h, 'rgba(90,76,60,.25)', 2);
    }
    for (const s of [-1, 1] as const) {
      wall(s, near, end, 0, 1.25, '#8f8477');
      wall(s, near, end, 1.25, 4.2, '#e2d9c6');
      // Doors and notice boards.
      for (let i = 0; i < 9; i += 1) {
        const z = Math.floor(ahead / 5) * 5 - 5 + i * 5 + (s > 0 ? 2 : 0);
        if (z + 1.4 > end || z < near) continue;
        if (i % 2 === (Math.floor(ahead / 5) % 2 ? 1 : 0))
          wall(s, z, z + 1.3, 0, 2.2, '#7a3f28');
        else wall(s, z, z + 1.6, 1.3, 2.2, '#2f6a50');
      }
    }
    return { l, r, low, f };
  };
  return { see, back };
}
const bagOn = (c: C, x: number, y: number, s: number) => {
  at(c, x, y, { size: s }, () => {
    shadow(c, 0, 0, 38, 9);
    box(c, -30, -40, 60, 42, 14, '#3b6fc4', ink.dark, 2.8);
    box(c, -19, -22, 38, 22, 7, shade('#3b6fc4', -0.2), ink.dark, 2.2);
    c.beginPath();
    c.arc(0, -40, 11, Math.PI, 0);
    c.strokeStyle = ink.dark;
    c.lineWidth = 4;
    c.stroke();
  });
};
const JUMP = 4.55;
function rush(c: C, t: number): void {
  const ahead = through(
      t,
      [
        [0.3, 0],
        [7, 34],
      ],
      ease.linear,
    ),
    aside = through(t, [
      [1.3, 0],
      [1.95, 1.35],
      [2.9, 1.35],
      [3.5, -0.2],
    ]);
  const { see, back } = corridor(ahead, aside);
  back(c, ahead + 26);
  const hop = Math.sin(clamp((t - JUMP) / 0.75) * Math.PI);
  const crowd: [number, number, 'bag' | keyof typeof looks][] = [
    [0, 13, 'boy'],
    [-1.5, 15, 'girl'],
    [1.5, 19.6, 'boyThree'],
    [-0.2, 26.4, 'bag'],
    [1.7, 28, 'teacher'],
    [-1.8, 33, 'girlTwo'],
    [1.2, 40, 'boyTwo'],
    [-1, 46, 'girlThree'],
  ];
  const me = ahead + 1.2;
  const drawn = (front: boolean) =>
    crowd
      .filter(([, z]) => z - ahead > -2.2 && z - ahead < 25 && z < me === front)
      .sort((a, b) => b[1] - a[1])
      .forEach(([x, z, what]) => {
        const [px, py, f] = see(x, z);
        c.save();
        c.globalAlpha =
          clamp((z - ahead + 2.2) / 1.2) * clamp((ahead + 25 - z) / 4);
        if (what === 'bag') bagOn(c, px, py, f / 95);
        else
          person(c, {
            x: px,
            y: py,
            h: 1.72 * f * 0.92,
            look: { ...looks[what], bag: BAG },
            turn: 270,
            t,
            pose: change(stand, { head: 6 }),
          });
        c.restore();
      });
  drawn(false);
  const [x, y] = see(aside, me);
  const h = 218;
  shadow(c, x, y + 2, 58 - 20 * hop, 12);
  person(c, {
    x,
    y: y - 84 * hop,
    h,
    look: you,
    turn: 270,
    t,
    noShadow: true,
    pose:
      t < 0.3
        ? stand
        : hop > 0.05
          ? change(run(0.22), {
              lift: 0,
              armR: [120, 30, 30],
              armL: [120, 30, 30],
            })
          : run(loop(t, 0.62)),
  });
  drawn(true);
  const right = during(t, 1.2, 2.1),
    left = during(t, 2.8, 3.6);
  if (right > 0)
    arrow(c, [x + 60, y - 60], [x + 160, y - 60], {
      color: clear(ink.yellow, right),
      width: 10,
    });
  if (left > 0)
    arrow(c, [x - 60, y - 60], [x - 160, y - 60], {
      color: clear(ink.yellow, left),
      width: 10,
    });
  label(c, 'jump!', x, y - h - 120, {
    back: ink.green,
    show: pop(t, JUMP) * (1 - between(t, 5.4, 5.6)),
    size: 28,
  });
  stamp(c, 'tick', 480, 150, pop(t, 5.6));
  timer(c, 70, 66, 36, 1 - 0.55 * between(t, 0, 7.4, ease.linear), ink.orange);
  label(c, 'The door closes', 190, 66, { back: ink.dark, size: 22 });
}

const CLICKS = [1.1, 2, 2.9] as const,
  CUT = 3.9,
  SLIDE = 6;
/** Papers of two who ran into each other: click them. */
function catching(c: C, t: number): void {
  const { back } = corridor(2, 0);
  back(c, 26);
  // The two who ran into each other.
  person(c, {
    x: 218,
    y: 470,
    h: 190,
    look: looks.teacher,
    t,
    mood: 'oh',
    pose: handsOnHips,
    turn: 60,
  });
  const sheet = (i: number): [number, number, number] => {
    const k = clamp((t + 0.9 + i * 0.13) / (4.4 + (i % 3) * 0.5));
    return [
      330 + ((i * 131) % 560) + 26 * Math.sin(t * 2.2 + i * 2),
      lerp(-30 - ((i * 57) % 90), 470, k),
      28 * Math.sin(t * 2.6 + i * 1.7),
    ];
  };
  for (let i = 3; i < 13; i += 1) {
    const [x, y, turn] = sheet(i);
    paper(c, x, y, 40, { turn, lines: 4 });
  }
  const goals: readonly Point[] = [
    [500, 250],
    [690, 330],
    [440, 372],
  ];
  const me = person(c, {
    x: 560,
    y: 520,
    h: 230,
    look: you,
    turn: 270,
    t,
    pose: change(stand, { armR: [70, 24, 30], armL: [60, 20, 40] }),
    hands: {
      right: CLICKS.reduce<Point | undefined>((had, at0, i) => {
        const k = during(t, at0 - 0.05, at0 + 0.5, 0.18);
        return k > 0.05
          ? [lerp(620, goals[i]![0], k * 0.4), lerp(380, goals[i]![1], k * 0.6)]
          : had;
      }, undefined),
    },
  });
  goals.forEach(([x, y], i) => {
    const at0 = CLICKS[i]!;
    if (t > at0 + 0.4) return;
    const k = between(t, at0, at0 + 0.4),
      fall = 34 * Math.min(0, t - at0);
    paper(
      c,
      lerp(x, me.right[0], k),
      lerp(y + fall, me.right[1], k),
      58 - 20 * k,
      { turn: 12 * Math.sin(t * 3 + i), lines: 4 },
    );
    ring(c, x, y + fall - 4, 46, t, {
      flat: 1,
      color: ink.orange,
      show: 1 - k,
    });
    burst(c, x, y, k, 58);
  });
  // The pointer of the mouse goes from one to the next.
  const px = through(t, [
      [0.3, 620],
      [CLICKS[0], 506],
      [1.3, 506],
      [CLICKS[1], 696],
      [2.2, 696],
      [CLICKS[2], 446],
    ]),
    py = through(t, [
      [0.3, 180],
      [CLICKS[0], 254],
      [1.3, 254],
      [CLICKS[1], 334],
      [2.2, 334],
      [CLICKS[2], 376],
    ]);
  shape(
    c,
    [
      [px, py],
      [px, py + 34],
      [px + 9, py + 26],
      [px + 15, py + 39],
      [px + 21, py + 36],
      [px + 15, py + 24],
      [px + 26, py + 23],
    ],
    ink.white,
    ink.dark,
    2.6,
  );
  const n = CLICKS.filter((a) => t > a + 0.3).length;
  board(c, `Papers: ${n} of 8`, 480, 48, {
    size: 28,
    bump: n ? during(t, CLICKS[n - 1]! + 0.3, CLICKS[n - 1]! + 0.6, 0.12) : 0,
  });
}
function door(c: C, t: number): void {
  const s = t - CUT;
  const END = 17.6;
  const ahead = through(
    s,
    [
      [0, 0],
      [2.1, 9.4],
      [3.3, 15.4],
      [4.1, 16.2],
    ],
    ease.linear,
  );
  const { see, back } = corridor(ahead, 0);
  const { low } = back(c, END);
  // The end wall with its two leaves; what is behind it is the hall.
  const [x, , f] = see(0, END),
    wall = f * 0.92;
  box(
    c,
    x - 2.7 * f,
    low - 4.2 * wall,
    5.4 * f,
    4.2 * wall,
    0,
    '#e2d9c6',
    shade('#e2d9c6', -0.3),
    2,
  );
  const high = 2.3 * wall,
    half = 1.05 * f,
    shut = through(s, [
      [0, 0.1],
      [3.1, 0.44],
      [3.7, 0.48],
      [4.2, 1],
    ]);
  box(
    c,
    x - half - 0.1 * f,
    low - high - 0.1 * wall,
    2 * half + 0.2 * f,
    high + 0.1 * wall,
    2,
    '#4a2418',
    ink.dark,
    2.4,
  );
  wash(c, x - half, low - high, 2 * half, high, '#ffeec2', '#e6c68c');
  // Desks in the hall.
  for (const q of [-0.7, 0, 0.7])
    box(
      c,
      x + q * f - 0.22 * f,
      low - 0.75 * wall,
      0.44 * f,
      0.1 * wall,
      2,
      '#8a5a3b',
    );
  const w = half * shut;
  const leaf = (s2: 1 | -1) => {
    const a = x + s2 * half,
      b = a - s2 * w,
      tall = high * (1 + 0.1 * (1 - shut));
    shape(
      c,
      [
        [a, low - high],
        [b, low - tall],
        [b, low + (tall - high) * 0.5],
        [a, low],
      ],
      '#9a5232',
      ink.dark,
      2.6,
    );
    shape(
      c,
      [
        [lerp(a, b, 0.24), low - high * 0.86],
        [lerp(a, b, 0.76), low - high * 0.88],
        [lerp(a, b, 0.76), low - high * 0.52],
        [lerp(a, b, 0.24), low - high * 0.52],
      ],
      '#2a2f45',
      ink.dark,
      2,
    );
  };
  const me = ahead + 1.2 + 3.4 * between(s, 2.9, 3.7, ease.linear),
    slide = between(s, SLIDE - CUT, SLIDE - CUT + 0.25);
  const drawYou = () => {
    const [mx, my, mf] = see(0, me),
      h = 1.3 * Math.min(mf, 200) * 0.98;
    if (slide > 0) dust(c, mx, my, loop(t, 0.4), 60);
    person(c, {
      x: mx,
      y: my + 2,
      h,
      look: you,
      turn: 270,
      t,
      pose:
        slide > 0
          ? poses(slide, [
              [0, run(0.2)],
              [
                1,
                pose({
                  lean: -34,
                  head: 22,
                  armR: [40, 14, 30],
                  armL: [40, 14, 30],
                  legR: [84, 8, 14],
                  legL: [82, 10, 60],
                }),
              ],
            ])
          : run(loop(t, 0.62)),
    });
  };
  if (me > END) drawYou();
  leaf(-1);
  leaf(1);
  const guard = see(1.75, END - 0.5);
  person(c, {
    x: guard[0],
    y: guard[1],
    h: 1.75 * guard[2] * 0.92,
    look: looks.teacher,
    turn: 180,
    t,
    pose: change(stand, { armR: [70, 4, 20] }),
  });
  // Only the last metres count.
  if (slide === 0) {
    const [ax, ay, af] = see(0, END - 5.4),
      [, by, bf] = see(0, END - 0.7);
    shape(
      c,
      [
        [ax - 1.2 * af, ay],
        [ax + 1.2 * af, ay],
        [ax + 1.2 * bf, by],
        [ax - 1.2 * bf, by],
      ],
      clear(ink.green, 0.34 + 0.12 * Math.sin(t * 8)),
      ink.green,
      3,
    );
  }
  if (me <= END) drawYou();
  label(c, 'not yet …', 480, 74, {
    back: '#5c6aa0',
    show: pop(s, 0.3) * (1 - between(t, SLIDE - 0.25, SLIDE - 0.1)),
    size: 26,
  });
  label(c, t < 7.6 ? 'Slide!' : 'In!', 480, 74, {
    back: ink.green,
    show: pop(t, SLIDE - 0.05),
    size: 32,
  });
  stamp(c, 'tick', 600, 74, pop(t, 7.6), 30);
}
function catchAndSlide(c: C, t: number): void {
  if (t < CUT) catching(c, t);
  else door(c, t);
  // A soft cut between the two places.
  const dark = during(t, CUT - 0.22, CUT + 0.22, 0.2);
  if (dark > 0) {
    c.fillStyle = `rgba(27,33,71,${dark})`;
    c.fillRect(0, 0, 960, 540);
  }
}

// ---- 6, 7 the exam

function examDesk(c: C, t: number): void {
  tableTop(c, '#b98a5c');
  // Eraser, ruler and the number of the seat.
  box(c, 60, 92, 40, 330, 4, '#f2d98a', ink.dark, 2.4);
  for (let i = 0; i < 16; i += 1)
    line(c, 60, 108 + i * 20, i % 5 ? 70 : 78, 108 + i * 20, ink.dark, 2);
  at(c, 866, 420, { turn: 18 }, () => {
    box(c, -34, -18, 68, 36, 6, '#f4f6fb', ink.dark, 2.4);
    box(c, -34, -18, 30, 36, 6, '#3b6fc4', ink.dark, 2.4);
  });
  glow(c, 480, 40, 420, '#fff3d0', 0.25 + 0.02 * Math.sin(t));
}
const PX = 180,
  PY = 60,
  PW = 580,
  PH = 440;
function sheet(c: C, title: string, wide = 1): void {
  const w = PW * wide,
    x = PX + (PW - w) / 2;
  box(c, x + 8, PY + 10, w, PH, 4, 'rgba(40,20,10,.28)');
  box(c, x, PY, w, PH, 4, '#fffdf4', '#8a8f9e', 2);
  if (wide < 0.98) return;
  line(c, PX + 52, PY + 2, PX + 52, PY + PH - 2, 'rgba(216,55,43,.45)', 2);
  for (let i = 0; i < 9; i += 1)
    line(
      c,
      PX + 4,
      PY + 92 + i * 40,
      PX + PW - 4,
      PY + 92 + i * 40,
      'rgba(70,110,180,.18)',
      2,
    );
  text(c, title, PX + 72, PY + 48, {
    size: 30,
    color: '#232a44',
    align: 'left',
    weight: 700,
  });
}
/** "3x²", as one writes it. */
const ANSWER: Stroke[] = (() => {
  const x = 330,
    y = 240;
  const three: Point[] = [];
  for (let i = 0; i <= 12; i += 1) {
    const a = (-150 + i * 20) * (Math.PI / 180);
    three.push([x + 34 + 36 * Math.cos(a), y + 34 + 33 * Math.sin(a)]);
  }
  for (let i = 0; i <= 13; i += 1) {
    const a = (-80 + i * 18) * (Math.PI / 180);
    three.push([x + 34 + 43 * Math.cos(a), y + 104 + 39 * Math.sin(a)]);
  }
  const two: Point[] = [];
  for (let i = 0; i <= 9; i += 1) {
    const a = (-170 + i * 22) * (Math.PI / 180);
    two.push([x + 262 + 20 * Math.cos(a), y + 8 + 19 * Math.sin(a)]);
  }
  two.push([x + 242, y + 56], [x + 286, y + 56]);
  return [
    three,
    [
      [x + 122, y + 58],
      [x + 206, y + 142],
    ],
    [
      [x + 206, y + 58],
      [x + 122, y + 142],
    ],
    two,
  ];
})();
const FLIP = 1,
  WRITE = [2, 5.4] as const;
function exam(c: C, t: number): void {
  examDesk(c, t);
  const k = between(t, FLIP + 0.05, FLIP + 0.55);
  if (k < 1) {
    // It lies on its face until somebody calls.
    const w = Math.max(0.03, Math.abs(1 - 2 * k));
    sheet(
      c,
      k > 0.5 ? 'What is the derivative of x³?' : '',
      k > 0.5 ? w : w * 0.97,
    );
    label(c, 'Wait …', 480, 280, {
      back: '#5c6aa0',
      show: pop(t, 0) * (1 - between(t, 0.5, 0.6)),
      size: 28,
    });
    speech(c, 'NOW!', 480, 150, {
      show: pop(t, 0.6) * (1 - between(t, 1.1, 1.3)),
      size: 40,
      up: 30,
    });
    if (k < 0.5)
      hand(c, {
        x: PX + PW * (0.5 + w / 2) + 62,
        y: 420,
        size: 124,
        turn: 200,
        shape: fingers.pinch,
        sleeve: SLEEVE,
        arm: 3.4,
      });
    return;
  }
  sheet(c, 'What is the derivative of x³?');
  ink2(c, ANSWER, 1, FAINT, 13);
  const q = between(t, WRITE[0], WRITE[1], ease.linear);
  const tip = q > 0 ? ink2(c, ANSWER, q, BLUE, 9) : ANSWER[0]![0]!;
  const away = between(t, 5.5, 6);
  if (away < 1) {
    dot(c, tip[0], tip[1], t, 1 - away);
    const come = 1 - between(t, 1.5, 1.95);
    writing(
      c,
      tip[0] + 260 * (away + come),
      tip[1] + 200 * (away + come),
      BLUE,
      { thick: 13 },
    );
  }
  if (t > 1.6 && t < 2.1)
    label(c, 'start at the dot', tip[0] - 20, tip[1] - 62, {
      back: ink.orange,
      show: pop(t, 1.6),
    });
  // The red pen.
  if (t > 5.9) {
    const s = between(t, 5.9, 6.4);
    ink2(
      c,
      [
        [
          [664, 330],
          [688, 362],
          [736, 286],
        ],
      ],
      s,
      '#d8372b',
      9,
    );
    label(c, '3 marks + 1 neat', 574, 452, {
      back: '#d8372b',
      show: pop(t, 6.4),
      size: 26,
    });
  }
  timer(
    c,
    852,
    132,
    40,
    1 - 0.3 * between(t, 1.5, 7.4, ease.linear),
    ink.orange,
  );
}

const GUESS = 1.5,
  CUT2 = 2.7,
  SHAKES = [3.7, 4.05, 4.4] as const,
  LET = 6.1;
/** "LIFO" for the question that was read. */
const LIFO: Stroke[] = (() => {
  const x = 270,
    y = 216,
    o: Point[] = [];
  for (let i = 0; i <= 20; i += 1) {
    const a = (-90 - i * 18) * (Math.PI / 180);
    o.push([x + 330 + 40 * Math.cos(a), y + 56 + 56 * Math.sin(a)]);
  }
  return [
    [
      [x, y],
      [x, y + 112],
      [x + 62, y + 112],
    ],
    [
      [x + 118, y],
      [x + 118, y + 112],
    ],
    [
      [x + 252, y],
      [x + 184, y],
      [x + 184, y + 112],
    ],
    [
      [x + 184, y + 54],
      [x + 238, y + 54],
    ],
    o,
  ];
})();
function guessAndShake(c: C, t: number): void {
  const [dx] = shake(t, SHAKES[1], 3, 0.3);
  c.translate(dx, 0);
  examDesk(c, t);
  if (t < CUT2) {
    sheet(c, 'Binary search takes … steps');
    ['n', 'log n', 'n²'].forEach((s, i) => {
      const y = 186 + i * 92,
        on = i === 1 ? between(t, GUESS, GUESS + 0.15) : 0;
      box(
        c,
        262,
        y - 34,
        430,
        70,
        14,
        mix('#eef2fb', '#bfe8cd', on),
        on ? ink.green : '#8a93ad',
        on ? 5 : 2.4,
      );
      box(c, 280, y - 22, 46, 46, 9, '#fffaf0', ink.dark, 2.6);
      text(c, String(i + 1), 303, y + 2, {
        size: 28,
        color: ink.dark,
        weight: 800,
      });
      text(c, s, 360, y + 2, {
        size: 34,
        color: BLUE,
        align: 'left',
        weight: 700,
      });
    });
    label(c, 'Not read? Guess!', 480, 452, {
      back: '#5c6aa0',
      show: pop(t, 0.3),
      size: 24,
    });
    burst(c, 477, 278, between(t, GUESS, GUESS + 0.4), 90);
    stamp(c, 'tick', 646, 278, pop(t, GUESS + 0.15), 28);
  } else {
    sheet(c, 'A stack is …');
    ink2(c, LIFO, 1, FAINT, 13);
    const q = through(
      t,
      [
        [3, 0.2],
        [3.4, 0.36],
        [4.7, 0.36],
        [LET - 0.3, 1],
      ],
      ease.linear,
    );
    const tip = ink2(c, LIFO, q, BLUE, 9);
    const jolt = SHAKES.reduce((s, a) => s + during(t, a, a + 0.26, 0.1), 0),
      dry = t > 3.4 && t < 4.6,
      away = between(t, LET, LET + 0.5);
    if (away < 1) {
      dot(c, tip[0], tip[1], t, dry ? 0 : 1 - away);
      writing(c, tip[0] + 240 * away, tip[1] + 180 * away, BLUE, {
        lift: 40 * jolt,
        turn: -52 + 14 * jolt * Math.sin(t * 40),
      });
    }
    if (dry) {
      label(c, 'The pen is dry!', 480, 420, {
        back: ink.red,
        show: pop(t, 3.42),
        size: 26,
      });
      countDots(c, 480, 466, 3, SHAKES.filter((a) => t > a + 0.1).length);
    }
    label(c, 'Pens down!', 480, 446, {
      back: ink.orange,
      show: pop(t, LET - 0.3) * (1 - between(t, 6.8, 6.9)),
      size: 28,
    });
    if (t > 6.7) {
      at(c, 662, 398, { turn: -9, size: pop(t, 6.8) }, () => {
        circle(c, 0, 0, 62, 'rgba(255,255,255,.7)', '#d8372b', 7);
        text(c, '10/10', 0, 2, { size: 40, color: '#d8372b', weight: 800 });
      });
      sparkle(c, 662, 398, 92, t);
      confetti(c, t, 6.9);
    }
  }
  const dark = during(t, CUT2 - 0.2, CUT2 + 0.2, 0.18);
  if (dark > 0) {
    c.fillStyle = `rgba(27,33,71,${dark})`;
    c.fillRect(-10, 0, 980, 540);
  }
}

const tap = (a: number) => [a, a + 0.18] as const;
const tutorial: Tutorial = {
  id: 'examweek',
  theme: { back: '#5a2622', main: '#d8372b', accent: '#ffd21f' },
  steps: [
    {
      title: 'At night: mark the book',
      text: 'Hold the button and pull the marker along the sentence, from the orange dot. Both pages done? Drag the page to the left.',
      seconds: 7.4,
      keys: [
        { key: 'Hold left mouse', down: MARKS },
        { key: 'Drag', down: [TURN] },
      ],
      draw: reading,
    },
    {
      title: 'Stay awake',
      text: 'Your eyes close? Space: head up! E is a glass of chai. More than one, and your hand shakes in the exam.',
      seconds: 7.8,
      keys: [
        { key: 'Space', down: [tap(UP)] },
        { key: 'E', down: [tap(SIP[0])] },
      ],
      draw: awake,
    },
    {
      title: 'Sleep, slap, wake up',
      text: 'Q puts your head on the table. Space slaps the mosquito, but only when it sits, or your friend wakes up. Space also stops the alarm.',
      seconds: 8,
      keys: [
        { key: 'Q', down: [tap(LIE - 0.1)] },
        { key: 'Space', down: [tap(WRONG), tap(SLAP), tap(STOP)] },
      ],
      draw: sleeping,
    },
    {
      title: 'In the morning: run!',
      text: 'You run by yourself. A and D take you past the others, Space jumps over bags. Every bump costs time.',
      seconds: 7,
      keys: [
        {
          key: 'A / D',
          down: [
            [1.3, 1.95],
            [2.9, 3.5],
          ],
        },
        { key: 'Space', down: [tap(JUMP)] },
      ],
      draw: rush,
    },
    {
      title: 'Catch papers, slide in',
      text: 'Click papers out of the air: eight show you one more page. At the closing door press Space late, right in front of it.',
      seconds: 8.6,
      keys: [
        { key: 'Left click', down: CLICKS.map(tap) },
        { key: 'Space', down: [tap(SLIDE)] },
      ],
      draw: catchAndSlide,
    },
    {
      title: 'The exam: write what you read',
      text: 'Click to turn the paper. Then hold the button and follow the faint letters from the orange dot. Neat writing gives a mark.',
      seconds: 7.6,
      keys: [
        { key: 'Left click', down: [tap(FLIP)] },
        { key: 'Hold left mouse', down: [WRITE] },
      ],
      draw: exam,
    },
    {
      title: 'Guess, and shake the pen',
      text: 'Not read it? Guess with 1, 2 or 3. A dry pen writes again after Space three times. At "Pens down!" let go.',
      seconds: 8.8,
      keys: [
        { key: '1–3', down: [tap(GUESS)] },
        { key: 'Space', down: SHAKES.map(tap) },
        {
          key: 'Hold left mouse',
          down: [
            [3, 3.4],
            [4.7, LET],
          ],
        },
      ],
      draw: guessAndShake,
    },
  ],
};
export default tutorial;
