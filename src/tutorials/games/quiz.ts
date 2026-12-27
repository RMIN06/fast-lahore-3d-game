import {
  at,
  between,
  box,
  burst,
  cheer,
  change,
  circle,
  clamp,
  clear,
  confetti,
  countDots,
  during,
  ease,
  fingers,
  hand,
  hands,
  ink,
  label,
  lerp,
  line,
  looks,
  oval,
  person,
  pop,
  ring,
  room,
  shade,
  shadow,
  shape,
  sit,
  speech,
  stamp,
  swing,
  tableTop,
  text,
  walkThrough,
} from '../kit';
import type { C, Camera, Look, Point } from '../kit';
import type { Tutorial } from '../types';
import {
  FAR_ROW,
  bars,
  classroom,
  gaze,
  pupil,
  seat,
  slip,
  teacher,
  writing,
} from './class/room';

// Class quiz: take a paper, tick boxes with the number keys, ask a neighbour
// while nobody looks, hand in. Times and words are those of
// src/minigames/classroom/surprise.ts: a neighbour whispers after 0.9 s and
// only says which box is wrong; five right ticks of ten are a pass.

const PRINT = "Cambria, Georgia, 'Times New Roman', serif",
  PEN = '#1c2f9e',
  RED = '#c3202b',
  COVER = '#2f4a8c';

function print(
  c: C,
  words: string,
  x: number,
  y: number,
  size: number,
  color = '#23222a',
  weight = 600,
) {
  c.font = `${weight} ${size}px ${PRINT}`;
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.fillStyle = color;
  c.fillText(words, x, y);
}
/** The first part of a line drawn by hand. */
function stroke(
  c: C,
  points: readonly Point[],
  share: number,
  color: string,
  width: number,
) {
  if (share <= 0) return;
  const upTo = clamp(share) * (points.length - 1);
  c.beginPath();
  c.moveTo(points[0]![0], points[0]![1]);
  for (let i = 1; i < points.length && upTo > i - 1; i += 1) {
    const k = Math.min(1, upTo - (i - 1)),
      a = points[i - 1]!,
      b = points[i]!;
    c.lineTo(lerp(a[0], b[0], k), lerp(a[1], b[1], k));
  }
  c.lineCap = c.lineJoin = 'round';
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}
const tick = (c: C, x: number, y: number, s: number, k: number, color = PEN) =>
  stroke(
    c,
    [
      [x - s * 0.42, y - s * 0.05],
      [x - s * 0.06, y + s * 0.42],
      [x + s * 0.18, y - s * 0.1],
      [x + s * 0.66, y - s * 0.72],
    ],
    k,
    color,
    s * 0.15,
  );
const cross = (c: C, x: number, y: number, s: number, k: number) => {
  const h = s / 2;
  stroke(
    c,
    [
      [x - h, y - h],
      [x + h, y + h],
    ],
    k * 2,
    RED,
    s * 0.16,
  );
  stroke(
    c,
    [
      [x + h, y - h],
      [x - h, y + h],
    ],
    k * 2 - 1,
    RED,
    s * 0.16,
  );
};

// ---- the paper of the game

interface Question {
  text: string;
  options: readonly [string, string, string, string];
}
const FIRST: readonly Question[] = [
  {
    text: 'What is the square root of 144?',
    options: ['13', '12', '14', '11'],
  },
  {
    text: 'Which planet is the largest?',
    options: ['Saturn', 'Earth', 'Neptune', 'Jupiter'],
  },
  { text: 'What is 25% of 360?', options: ['90', '80', '100', '120'] },
];
const SECOND: readonly Question[] = [
  {
    text: 'What is the binary number 1011 in decimal?',
    options: ['9', '10', '11', '13'],
  },
  {
    text: 'Which of these words is a noun?',
    options: ['quickly', 'happiness', 'beautiful', 'run away'],
  },
  {
    text: 'Which shape has exactly three sides?',
    options: ['Triangle', 'Square', 'Circle', 'Cube'],
  },
];
const WIDE = 580,
  TOP = 112,
  STEP = 134;
/** The middle of a box on the sheet, from its upper left corner. */
const boxAt = (row: number, option: number): Point => [
  72 + (option % 2) * 250,
  TOP + row * STEP + 62 + Math.floor(option / 2) * 38,
];
/** One side of the sheet; x, y is its upper left corner. */
function sheet(
  c: C,
  x: number,
  y: number,
  how: {
    side?: 0 | 1;
    /** The box that is ticked in every row, and how far. */
    ticks?: readonly (readonly [option: number, share: number])[];
    red?: number;
  } = {},
) {
  const { side = 0, ticks = [], red = 0 } = how,
    list = side ? SECOND : FIRST;
  at(c, x, y, {}, () => {
    box(c, 7, 9, WIDE, 800, 3, 'rgba(12,16,44,.28)');
    box(c, 0, 0, WIDE, 800, 3, '#f9f7f0', '#8f8a7c', 1.5);
    if (side) print(c, 'Page 2', 34, 60, 22, '#55525c');
    else {
      print(c, 'Class quiz', 34, 42, 30, '#23222a', 700);
      print(c, 'Name', 34, 78, 19, '#55525c');
      c.font = `italic 600 23px ${PRINT}`;
      c.fillStyle = PEN;
      c.fillText('A student', 92, 76);
      line(c, 86, 89, 290, 89, '#77737e', 1.4);
    }
    line(c, 34, 102, WIDE - 34, 102, '#23222a', 2);
    list.forEach((q, row) => {
      const qy = TOP + row * STEP + 26;
      print(c, `${row + 1 + side * 5}.`, 22, qy, 23, '#23222a', 700);
      print(c, q.text, 52, qy, 23);
      q.options.forEach((o, n) => {
        const [bx, by] = boxAt(row, n);
        print(c, String(n + 1), bx - 30, by + 1, 18, '#5c5a63');
        c.strokeStyle = '#23222a';
        c.lineWidth = 2;
        c.strokeRect(bx - 11, by - 11, 22, 22);
        print(c, o, bx + 22, by + 1, 21, '#23222a', 500);
      });
    });
    ticks.forEach(([n, k], row) => {
      const [bx, by] = boxAt(row, n);
      tick(c, bx, by, 30, k);
    });
    if (red > 0) red10(c, WIDE - 76, 54, red, 1);
  });
}
/** 7/10 in a red ring. */
function red10(c: C, x: number, y: number, k: number, size: number) {
  at(c, x, y, { turn: -6, size }, () => {
    const round: Point[] = Array.from({ length: 25 }, (_, i) => {
      const a = -2 + (i / 23) * Math.PI * 2;
      return [Math.cos(a) * 54 * (1 + i / 400), Math.sin(a) * 36];
    });
    stroke(c, round, k * 1.6, RED, 5);
    if (k > 0.55)
      print(c, '7/10', -33, 2, 34, clear(RED, clamp((k - 0.55) * 4)), 700);
  });
}
/** A hand whose pen touches (x, y). */
function pen(c: C, x: number, y: number, lift = 0, s = 158) {
  const px = x + lift * 0.5,
    py = y - lift;
  oval(c, x + 34 + lift, y + 34 + lift, 60, 26, 'rgba(12,16,44,.13)');
  hand(c, {
    x: px + 0.48 * s,
    y: py + 0.86 * s,
    size: s,
    turn: 225,
    shape: fingers.pinch,
    arm: 2.2,
    hold: () => {
      line(c, 0.18 * s, 0.06 * s, 0.86 * s, -0.232 * s, ink.dark, 0.105 * s);
      line(c, 0.18 * s, 0.06 * s, 0.86 * s, -0.232 * s, '#2b4fc4', 0.07 * s);
      line(c, 0.86 * s, -0.232 * s, 0.95 * s, -0.27 * s, ink.dark, 0.03 * s);
    },
  });
}

// ---- the room

/** The slide over the board: what the projector says. */
function slide(c: C, cam: Camera, words: string, aside = 0.5) {
  const [x, y] = cam.at(-2.26, 2.29, 0.02),
    [x2, y2] = cam.at(2.26, 0.9, 0.02),
    w = x2 - x,
    h = y2 - y;
  box(c, x - 4, y - 4, w + 8, h + 8, 3, '#2b2f3d');
  box(c, x, y, w, h, 1, '#f5f2e6');
  c.fillStyle = '#1d3f94';
  c.fillRect(x, y, w, h * 0.2);
  text(c, 'Class quiz', x + w / 2, y + h * 0.105, {
    size: 19,
    color: ink.white,
    weight: 600,
  });
  text(c, words, x + w * aside, y + h * 0.62, {
    size: words.length > 5 ? 36 : 56,
    color: '#1b2148',
  });
}
const clockOf = (left: number) =>
  `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;

// ---- 1

const MARKS = [1, 1, 0, 1, 1, 1, 0, 1, 1, 0] as const;
function aim(c: C, t: number) {
  const cam = seat(4, -3, 60);
  classroom(c, cam);
  slide(c, cam, clockOf(240 - Math.floor(t * 3)));
  const j = teacher(c, cam, {
    x: -1.75,
    t,
    round: 1,
    writes: 0,
    z: 1.1,
    look: looks.teacherWoman,
  });
  for (const [x, look] of FAR_ROW) pupil(c, cam, x, 3.1, look, t);
  pupil(c, cam, -0.35, 4.3, looks.you, t);
  speech(c, 'Surprise quiz!', j.head[0], j.head[1] - 14, {
    show: during(t, 0.4, 2.6),
    aside: 40,
    up: 24,
  });
  // The ten boxes, one after the other, with the red pen.
  const show = pop(t, 0.7);
  at(c, 716, 292, { size: show, turn: 3 }, () => {
    box(c, -142, -206, 300, 424, 5, 'rgba(12,16,44,.3)');
    box(c, -150, -214, 300, 424, 5, '#f9f7f0', '#6d6a62', 2);
    print(c, 'Class quiz', -128, -184, 27, '#23222a', 700);
    line(c, -128, -160, 128, -160, '#23222a', 2);
    let right = 0;
    MARKS.forEach((good, i) => {
      const x = i < 5 ? -122 : 16,
        y = -128 + (i % 5) * 46,
        k = between(t, 1.6 + i * 0.28, 1.84 + i * 0.28);
      print(c, `${i + 1}.`, x, y, 20, '#23222a', 700);
      for (let b = 0; b < 3; b += 1)
        line(
          c,
          x + 32,
          y - 5 + b * 6,
          x + 74 - b * 8,
          y - 5 + b * 6,
          '#c4bfb2',
          2,
        );
      if (good) tick(c, x + 94, y, 27, k, RED);
      else cross(c, x + 94, y, 20, k);
      if (good && k >= 1) right += 1;
    });
    const all = Math.min(right, 5);
    countDots(c, 0, 132, 5, all, right >= 5 ? '#5fce86' : ink.yellow);
    text(c, right >= 5 ? 'Five right: passed!' : 'You need five', 0, 180, {
      size: 24,
      color: right >= 5 ? '#247a48' : '#23222a',
    });
  });
  stamp(c, 'tick', 852, 470, pop(t, 4.0));
}

// ---- 2

// The bundle goes from hand to hand: three of one kind.
const ROW: readonly (readonly [x: number, look: Look])[] = [
  [190, looks.boyTwo],
  [480, looks.you],
  [770, looks.boy],
];
/** The desk from the front; x is its middle. */
function deskOf(c: C, x: number) {
  shadow(c, x, 522, 150, 12);
  for (const s of [-1, 1])
    box(c, x + s * 112 - 6, 440, 12, 82, 3, '#8b919e', ink.dark, 2);
  shape(
    c,
    [
      [x - 112, 372],
      [x + 112, 372],
      [x + 134, 436],
      [x - 134, 436],
    ],
    '#c08552',
    ink.dark,
    2.4,
  );
  box(c, x - 134, 436, 268, 34, 3, '#9b6238', ink.dark, 2.4);
}
/** A flat thing on a desk that is seen from the front. */
function flat(
  c: C,
  x: number,
  y: number,
  w: number,
  color: string,
  size = 1,
  lined = false,
) {
  const h = w * 0.42 * size,
    a = w * 0.44,
    b = w * 0.5;
  shape(
    c,
    [
      [x - a, y - h / 2],
      [x + a, y - h / 2],
      [x + b, y + h / 2],
      [x - b, y + h / 2],
    ],
    color,
    ink.dark,
    2,
  );
  if (lined)
    for (let i = 0; i < 3; i += 1) {
      const q = y - h * 0.24 + i * h * 0.24;
      line(c, x - w * 0.32, q, x + w * (0.3 - i * 0.1), q, '#a9b2cc', 2);
    }
}
/** The back wall of a classroom: notices and a clock. */
function backWall(c: C, t: number) {
  box(c, 318, 36, 324, 178, 4, '#7b5330', ink.dark, 2.4);
  box(c, 328, 46, 304, 158, 2, '#2f5a4c');
  for (const [x, y, w, h, turn, color] of [
    [352, 64, 62, 80, -3, '#fffdf6'],
    [432, 60, 84, 56, 2, '#ffe9a8'],
    [536, 66, 70, 88, 3, '#fffdf6'],
    [438, 130, 74, 58, -2, '#d8ecf2'],
    [360, 156, 54, 36, 2, '#f7cfc4'],
  ] as const)
    at(c, x + w / 2, y + h / 2, { turn }, () => {
      box(c, -w / 2, -h / 2, w, h, 1, color, 'rgba(12,16,44,.4)', 1.2);
      for (let i = 0; i < 3; i += 1)
        line(
          c,
          -w * 0.34,
          -h * 0.2 + i * h * 0.2,
          w * (0.34 - 0.16 * (i % 2)),
          -h * 0.2 + i * h * 0.2,
          'rgba(50,60,100,.4)',
          2.4,
        );
      circle(c, 0, -h / 2 + 5, 3.4, ink.red);
    });
  circle(c, 760, 96, 35, '#fffdf6', ink.dark, 4);
  line(c, 760, 96, 760, 74, ink.dark, 4);
  line(c, 760, 96, 777, 104, ink.dark, 4);
  const a = Math.floor(t) * 0.105;
  line(c, 760, 96, 760 + Math.sin(a) * 25, 96 - Math.cos(a) * 25, ink.red, 2);
}
function bundle(c: C, x: number, y: number, many: number) {
  shadow(c, x + 3, y + 18, 52, 12);
  for (let i = 0; i < many; i += 1)
    flat(
      c,
      x + (i % 2),
      y - i * 3.4,
      86,
      i % 2 ? '#f2eee0' : '#fffdf6',
      1,
      i === many - 1,
    );
}
const SHUT = 1.5,
  TAKE = 4.1;
function take(c: C, t: number) {
  room(c, { floor: 420, wall: '#cfc7b8', tiles: '#a8a195' });
  c.fillStyle = '#7d6a60';
  c.fillRect(0, 236, 960, 172);
  c.fillStyle = '#63524a';
  c.fillRect(0, 232, 960, 5);
  backWall(c, t);
  // A row behind them.
  for (const [x, look] of [
    [334, looks.girlThree],
    [628, looks.girlTwo],
  ] as const) {
    person(c, {
      x,
      y: 390,
      h: 226,
      hip: [x, 352],
      look,
      turn: 90,
      pose: sit,
      t: t + x,
      noShadow: true,
      mood: t > 0.5 && t < 2 ? 'oh' : 'plain',
    });
    box(c, x - 82, 342, 164, 22, 3, '#a26a40', ink.dark, 2);
    box(c, x - 76, 364, 152, 44, 2, '#7f5232', ink.dark, 2);
  }
  // The bundle goes from hand to hand.
  ROW.slice(1).forEach(([, to], i) => hands(ROW[i]![1], to));
  const [bx, by] = walkThrough(t, [
    [2.1, -80, 404],
    [2.7, 236, 402],
    [2.95, 236, 402],
    [3.55, 402, 402],
    [4.8, 402, 402],
    [5.5, 700, 402],
  ]);
  const shut = between(t, SHUT, SHUT + 0.55),
    away = between(t, SHUT + 0.6, SHUT + 1),
    got = between(t, TAKE, TAKE + 0.5);
  ROW.forEach(([x, look], i) => {
    const mine = i === 1,
      near = Math.abs(bx - x) < 190 && t > 2.2;
    const reach: Point | undefined = near
      ? [clamp(bx + (bx < x ? 34 : -34), x - 100, x + 100), 398]
      : undefined;
    const lay: Point = mine
      ? got > 0
        ? [lerp(430, x + 8, got) - 22, 402]
        : shut > 0 && shut < 1
          ? [lerp(x - 50, x + 26, shut), 386 - Math.sin(shut * Math.PI) * 26]
          : [x - 46, 398]
      : [x - 46, 398];
    const j = person(c, {
      x,
      y: 470,
      h: 372,
      hip: [x, 408],
      look,
      turn: 90,
      pose: change(sit, { head: 16, look: near ? (bx < x ? 24 : -24) : 0 }),
      mood: t > 0.7 && t < 1.5 ? 'oh' : 'plain',
      t: t + i,
      noShadow: true,
    });
    deskOf(c, x);
    // Its own hands lie on the desk, in front of its edge.
    if (!mine || away > 0.6) {
      flat(c, x + 92, 392, 50, i === 2 ? '#8a3b34' : COVER, 0.9);
    } else
      at(
        c,
        x + 92 * away,
        402 - 8 * away,
        { size: lerp(1.35, 0.8, away) },
        () => {
          // Open: two white halves. The left one folds over.
          const k = Math.cos(shut * Math.PI);
          flat(c, 26, 0, 54, COVER, 1);
          if (shut < 1) flat(c, 26, -2, 48, '#fffdf6', 1, true);
          at(c, 0, -Math.sin(shut * Math.PI) * 20, {}, () => {
            c.scale(k || 0.01, 1);
            flat(c, -26, 0, 54, k > 0 ? '#fffdf6' : COVER, 1, k > 0);
          });
        },
      );
    if ((i === 0 && t > 2.95) || (i === 2 && t > 5.6))
      flat(c, x - 14, 406, 84, '#fffdf6', 1, true);
    if (mine && got > 0)
      flat(
        c,
        lerp(402, x - 6, got),
        404 - Math.sin(got * Math.PI) * 26,
        lerp(86, 94, got),
        '#fffdf6',
        1,
        true,
      );
    // The hand on the side of the bundle passes it on.
    const over = near && bx > x ? -1 : 1;
    for (const [side, to] of [
      [over, reach ?? (over > 0 ? lay : ([x + 52, 400] as Point))],
      [-over, over > 0 ? ([x + 52, 400] as Point) : lay],
    ] as const) {
      const from = side > 0 ? j.right : j.left;
      line(c, from[0], from[1] - 6, to[0], to[1], ink.dark, 31);
      line(c, from[0], from[1] - 6, to[0], to[1], look.top ?? ink.teal, 26);
      circle(c, to[0], to[1], 13, look.skin ?? '#d39a6c', ink.dark, 2);
    }
  });
  if (t > 2.1 && t < 5.9) bundle(c, bx, by, t < 2.9 ? 7 : t < TAKE ? 6 : 5);
  speech(c, 'Books closed, please!', 26, 176, {
    show: during(t, 0.3, 2),
    up: 40,
    aside: 130,
  });
  ring(c, 402, 408, 74, t, { show: during(t, 3.5, TAKE + 0.1, 0.12) });
  stamp(c, 'tick', 590, 250, pop(t, 4.75) * (1 - between(t, 6.6, 6.8)));
}

// ---- 3

const PRESS = [1.1, 3.1] as const;
function boxes(c: C, t: number) {
  tableTop(c, '#a8683c');
  const x = 226,
    y = 16;
  shape(
    c,
    [
      [-20, 30],
      [132, 10],
      [168, 300],
      [-20, 330],
    ],
    COVER,
    ink.dark,
    3,
  );
  line(c, 14, 62, 118, 48, shade(COVER, 0.3), 5);
  const [a, b] = PRESS;
  const k1 = between(t, a + 0.2, a + 0.5, ease.linear),
    k2 = between(t, b + 0.2, b + 0.5, ease.linear);
  // The question the pen is at.
  const at1 = t < a + 0.95 ? 0 : t < b + 0.95 ? 1 : 2;
  box(
    c,
    x + 10,
    y + TOP + at1 * STEP + 4,
    WIDE - 20,
    STEP - 14,
    10,
    clear(ink.yellow, 0.3),
  );
  sheet(c, x, y, {
    ticks: [
      [1, k1],
      [3, k2],
    ],
  });
  const spot = (row: number, n: number): Point => {
    const [p, q] = boxAt(row, n);
    return [x + p, y + q];
  };
  const p1 = spot(0, 1),
    p2 = spot(1, 3);
  if (t < a + 0.1) ring(c, p1[0], p1[1], 24, t, { flat: 1 });
  if (t > 2.2 && t < b + 0.1) ring(c, p2[0], p2[1], 24, t, { flat: 1 });
  const rest = (row: number): Point => [x + WIDE + 20, y + 170 + row * STEP];
  const move = (p: Point, k: number): Point => [
    p[0] - 12 + 8 * Math.min(1, k * 2) + 24 * Math.max(0, k * 2 - 1),
    p[1] - 2 + 14 * Math.min(1, k * 2) - 34 * Math.max(0, k * 2 - 1),
  ];
  const m1 = move(p1, k1),
    m2 = move(p2, k2);
  const [hx, hy] =
    k1 > 0 && k1 < 1
      ? m1
      : k2 > 0 && k2 < 1
        ? m2
        : walkThrough(t, [
            [a, ...rest(0)],
            [a + 0.2, ...move(p1, 0)],
            [a + 0.5, ...move(p1, 1)],
            [a + 1, ...rest(1)],
            [b, ...rest(1)],
            [b + 0.2, ...move(p2, 0)],
            [b + 0.5, ...move(p2, 1)],
            [b + 1, ...rest(2)],
          ]);
  const writes = (k1 > 0 && k1 < 1) || (k2 > 0 && k2 < 1);
  pen(c, hx, hy, writes ? 0 : 10);
  slip(c, { left: 226 - t, of: 240, words: '\u2003seconds' }, [
    ['Ticked', `${t > b + 0.5 ? 2 : t > a + 0.5 ? 1 : 0} of 10`],
  ]);
}

// ---- 4

const FIRST_LEAN = [0.8, 2.5] as const,
  SECOND_LEAN = [4.1, 6.3] as const,
  TURNS = 4.8;
function ask(c: C, t: number) {
  const cam = seat(7, -4.4, 58);
  classroom(c, cam);
  slide(c, cam, clockOf(171 - Math.floor(t)), 0.66);
  const round = between(t, TURNS, TURNS + 0.45) * (1 - between(t, 8.6, 9)),
    leans = during(t, ...FIRST_LEAN, 0.3) + during(t, ...SECOND_LEAN, 0.3),
    caught = t > SECOND_LEAN[1] - 0.15;
  const j = teacher(c, cam, {
    x: 2.3,
    t,
    round,
    writes: 1 - round,
    z: 0.9,
    look: looks.teacherWoman,
    mood: caught ? 'angry' : 'plain',
  });
  for (const [x, look] of FAR_ROW) if (x < 1) pupil(c, cam, x, 2.7, look, t);
  gaze(c, [j.head[0], j.head[1] + 4], round * 0.75);
  const me = 0.12,
    he = 1.36;
  const friend = pupil(c, cam, he, 4.05, looks.boy, t, {
    turn: 270 - 62 * leans,
    pose: change(writing, {
      head: 34 - 22 * leans,
      lean: 30 - 20 * leans,
    }),
  });
  const you = pupil(c, cam, me, 4.05, looks.you, t, {
    pose: change(writing, {
      side: 16 * leans,
      head: 34 - 28 * leans,
      look: 58 * leans,
      lean: 30 - 16 * leans,
    }),
    mood: caught ? 'oh' : 'plain',
  });
  speech(c, 'Not number 2!', friend.head[0], friend.head[1] - 10, {
    show: during(t, 1.7, 3.5),
    up: 34,
    aside: 30,
  });
  // What it is good for: one box less on the own paper.
  at(c, 172, 250, { turn: -3, size: pop(t, 0.3) }, () => {
    box(c, -146, -88, 304, 190, 5, 'rgba(12,16,44,.32)');
    box(c, -152, -96, 304, 190, 5, '#f9f7f0', '#6d6a62', 2);
    print(c, '2.', -136, -66, 21, '#23222a', 700);
    print(c, 'The largest planet?', -108, -66, 21);
    FIRST[1]!.options.forEach((o, n) => {
      const y = -28 + n * 32;
      print(c, String(n + 1), -128, y, 18, '#5c5a63');
      c.strokeStyle = '#23222a';
      c.lineWidth = 2;
      c.strokeRect(-104, y - 10, 20, 20);
      print(c, o, -70, y + 1, 21, '#23222a', 500);
    });
    const k = between(t, 2, 2.5);
    stroke(
      c,
      Array.from({ length: 9 }, (_, i): Point => [
        -110 + i * 15,
        4 + (i % 2 ? 4 : -4),
      ]),
      k,
      '#5d5a55',
      4,
    );
  });
  stamp(c, 'tick', 312, 176, pop(t, 2.6) * (1 - between(t, 3.8, 4)));
  const full = between(t, TURNS + 0.35, SECOND_LEAN[1] - 0.15, ease.linear);
  if (t > SECOND_LEAN[0])
    bars(c, [['Suspicion', full * (1 - between(t, 6.4, 7))]]);
  if (caught) {
    speech(c, 'Eyes on your own paper!', j.head[0], j.head[1] - 8, {
      show: during(t, 6.15, 8.4),
      aside: -60,
      up: 14,
    });
    stamp(
      c,
      'cross',
      you.head[0],
      you.head[1] - 74,
      pop(t, 6.2) * (1 - between(t, 8.3, 8.5)),
    );
  }
}

// ---- 5

const TURN = 0.8,
  HAND = 2.9;
function handIn(c: C, t: number) {
  const later = between(t, 3.9, 4.25);
  if (later < 1) {
    tableTop(c, '#a8683c');
    const over = between(t, TURN, TURN + 0.5),
      gone = between(t, HAND, HAND + 0.8, ease.in),
      k = Math.abs(Math.cos(over * Math.PI));
    const x = 226 - gone * 900,
      y = 16 - gone * 60;
    c.save();
    c.translate(x + WIDE / 2, 0);
    c.scale(Math.max(0.02, k), 1);
    c.translate(-WIDE / 2, 0);
    sheet(c, 0, y, {
      side: over > 0.5 ? 1 : 0,
      ticks:
        over > 0.5
          ? [
              [2, 1],
              [1, 1],
              [0, 1],
            ]
          : [
              [1, 1],
              [3, 1],
              [0, 1],
            ],
    });
    c.restore();
    if (over <= 0 || over >= 1)
      hand(c, {
        x: x + WIDE + 60,
        y: y + 430,
        size: 170,
        turn: 212,
        shape: fingers.rest,
        arm: 2,
      });
    slip(
      c,
      { left: 64 - t * 1.4, of: 240, words: 'seconds' },
      [['Ticked', '10 of 10']],
      during(t, 1.6, 2.6),
    );
    label(c, 'All ten ticked', 858, 170, {
      show: pop(t, 1.7) * (1 - between(t, HAND, HAND + 0.2)),
      back: '#2f9e5b',
      size: 24,
    });
  }
  if (later <= 0) return;
  // Ten minutes later: the paper is back.
  c.save();
  c.beginPath();
  c.rect(0, 0, 960 * later, 540);
  c.clip();
  room(c, { floor: 420, wall: '#cfc7b8', tiles: '#a8a195' });
  c.fillStyle = '#7d6a60';
  c.fillRect(0, 262, 960, 146);
  const glad = pop(t, 4.6);
  for (const [i, [x, look]] of (
    [
      [80, looks.girlThree],
      [218, looks.girl],
      [700, looks.boyTwo],
      [852, looks.boy],
    ] as const
  ).entries()) {
    const clap = 6 + 16 * swing(t + i * 0.13, 0.34);
    person(c, {
      x,
      y: 474,
      h: 214,
      look,
      turn: 90,
      t: t + i,
      mood: 'happy',
      hands: { right: [x - clap, 350], left: [x + clap, 350] },
    });
  }
  const j = person(c, {
    x: 500,
    y: 512,
    h: 306,
    look: looks.you,
    turn: 90,
    pose: cheer,
    mood: 'happy',
    t,
  });
  at(c, j.right[0] - 66, j.right[1] - 30, { turn: -8, size: glad }, () => {
    box(c, -82, -104, 170, 214, 4, 'rgba(12,16,44,.3)');
    box(c, -88, -110, 170, 214, 4, '#f9f7f0', '#6d6a62', 2);
    print(c, 'Class quiz', -74, -86, 22, '#23222a', 700);
    for (let i = 0; i < 5; i += 1) {
      line(c, -72, 14 + i * 18, 10, 14 + i * 18, '#c4bfb2', 3);
      if (i === 2) cross(c, 48, 14 + i * 18, 13, 1);
      else tick(c, 48, 14 + i * 18, 16, 1, RED);
    }
    red10(c, 0, -36, between(t, 4.8, 5.6), 1);
  });
  burst(c, j.right[0] - 66, j.right[1] - 60, between(t, 5.3, 5.9), 120);
  confetti(c, t, 5.2);
  c.restore();
}

const tutorial: Tutorial = {
  id: 'quiz',
  theme: { back: '#6b4429', main: '#1d3f94', accent: '#ffc94a' },
  steps: [
    {
      title: 'Five right is a pass',
      text: 'A surprise quiz: ten questions on paper and four minutes. Tick five boxes right and you have passed.',
      seconds: 6.5,
      draw: aim,
    },
    {
      title: 'Close the book, take a paper',
      text: 'Press E to close your book. The papers come along the row: when they lie before you, press E again and take one.',
      seconds: 7,
      keys: [
        {
          key: 'E',
          down: [
            [SHUT, SHUT + 0.3],
            [TAKE, TAKE + 0.3],
          ],
        },
      ],
      draw: take,
    },
    {
      title: 'Press the number of the box',
      text: 'Every box has a number, 1 to 4. Press it and it is ticked. Then the pen goes on to the next question.',
      seconds: 5.6,
      keys: [
        { key: '2', down: [[PRESS[0], PRESS[0] + 0.3]] },
        { key: '4', down: [[PRESS[1], PRESS[1] + 0.3]] },
      ],
      draw: boxes,
    },
    {
      title: 'Ask, but do not be seen',
      text: 'Hold D or A: a neighbour tells you one wrong box. Let go when the teacher looks. Seen twice, you get a DC notice.',
      seconds: 9,
      keys: [{ key: 'Hold D', down: [FIRST_LEAN, SECOND_LEAN] }],
      draw: ask,
    },
    {
      title: 'Turn it over, hand it in',
      text: 'Space turns the sheet: five more are on the back. When all ten are ticked, press E to hand it in.',
      seconds: 8,
      keys: [
        { key: 'Space', down: [[TURN, TURN + 0.3]] },
        { key: 'E', down: [[HAND, HAND + 0.3]] },
      ],
      draw: handIn,
    },
  ],
};
export default tutorial;
