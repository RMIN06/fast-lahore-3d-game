import {
  at,
  between,
  box,
  burst,
  cheer,
  circle,
  clear,
  confetti,
  during,
  ease,
  fingers,
  glow,
  hand,
  ink,
  label,
  lerp,
  line,
  looks,
  path,
  person,
  personAbove,
  pop,
  poses,
  ring,
  room,
  run,
  shade,
  shadow,
  sparkle,
  speech,
  stamp,
  stand,
  steps,
  text,
  walk,
  walkThrough,
  wide,
} from '../kit';
import type { C, Point } from '../kit';
import type { Tutorial } from '../types';
import { slip } from './class/room';

// Library book hunt: read the number, find the shelf, take the book. The plan
// is the one of data/fixtures: rows A to F stand back to back in pairs, an
// aisle runs between 3 and 4, the issue desk is before row A. A wrong shelf
// costs five seconds, there are three books and 150 seconds.

const WOOD = '#8a5a35',
  TEAL = '#0f5a5e',
  CREAM = '#f7f3e6';
const SPINES = [
  '#8c2f2b',
  '#1f5a6b',
  '#7a5a1e',
  '#3f5f3a',
  '#5b4a7a',
  '#a8763a',
  '#2d3f6b',
  '#7b3f5c',
] as const;

const clock = (left: number) => ({ left, of: 150, words: '\u2003seconds' });

/** A row of spines that stand on a board. */
function spines(
  c: C,
  x: number,
  y: number,
  w: number,
  h: number,
  seed: number,
  /** Leaves this part free for the wanted book. */
  gap?: readonly [number, number],
) {
  let q = x,
    i = seed;
  const wideOf = (n: number) => (0.1 + 0.09 * (((n * 37) % 10) / 10)) * h * 1.1;
  while (q < x + w - 4) {
    const wide = Math.min(wideOf(i), x + w - q),
      tall = h * (0.74 + 0.2 * (((i * 53) % 10) / 10)),
      color = SPINES[(i * 5) % SPINES.length]!;
    i += 1;
    if (gap && q + wide > gap[0] && q < gap[1]) {
      q = gap[1];
      continue;
    }
    box(c, q, y - tall, wide - 1, tall, 2, color, shade(color, -0.45), 1.4);
    if (wide > 9) {
      line(
        c,
        q + 2.5,
        y - tall * 0.82,
        q + wide - 3.5,
        y - tall * 0.82,
        '#d8b25a',
        1.8,
      );
      line(
        c,
        q + 2.5,
        y - tall * 0.2,
        q + wide - 3.5,
        y - tall * 0.2,
        '#d8b25a',
        1.8,
      );
    }
    q += wide;
  }
}
/** The sign of a shelf: letter field and code. */
function sign(c: C, x: number, y: number, code: string, s = 1, hot = 0) {
  if (hot > 0) glow(c, x, y, 80 * s, ink.yellow, 0.7 * hot);
  box(c, x - 46 * s, y - 20 * s, 92 * s, 40 * s, 5 * s, CREAM, ink.dark, 2.4);
  box(c, x - 46 * s, y - 20 * s, 34 * s, 40 * s, 5 * s, TEAL, ink.dark, 2.4);
  text(c, code[0]!, x - 29 * s, y + 1, { size: 27 * s, color: CREAM });
  text(c, code, x + 17 * s, y + 1, { size: 27 * s, color: '#23222a' });
}
/** The wanted book from its back, x is its middle, y its foot. */
function wanted(c: C, x: number, y: number, h: number, number: string) {
  const w = h * 0.31;
  box(c, x - w / 2, y - h, w, h, 4, '#8c2f2b', ink.dark, 2.6);
  box(c, x - w / 2 + 3, y - h + 3, 5, h - 6, 2, '#b4524c');
  for (const k of [0.07, 0.12, 0.88, 0.93])
    line(c, x - w / 2 + 3, y - h * k, x + w / 2 - 3, y - h * k, '#e0b85a', 2.4);
  at(c, x, y - h * 0.5, { turn: -90 }, () => {
    box(c, -h * 0.33, -w * 0.32, h * 0.66, w * 0.64, 3, CREAM);
    text(c, number, 0, 1, { size: h * 0.155, color: '#23222a' });
  });
}

/** The wanted book on its side, round 0, 0. */
function wantedFlat(c: C) {
  box(c, -66, -21, 132, 36, 4, '#8c2f2b', ink.dark, 2.4);
  for (const q of [-58, -52, 52, 58]) line(c, q, -18, q, 12, '#e0b85a', 2.4);
  box(c, -40, -15, 80, 24, 3, CREAM);
  text(c, '317', 0, -2, { size: 21, color: '#c5372c' });
}

// ---- 1

const BOOKS = ['C4-317', 'A2-105', 'E6-540'] as const;
function read(c: C, t: number) {
  // The issue desk with shelves behind it.
  room(c, { floor: 420, wall: '#e4dcc8', tiles: '#b7a88f' });
  for (const [i, x] of [20, 226, 744].entries()) {
    box(c, x, 120, 196, 300, 4, WOOD, ink.dark, 2.6);
    for (let k = 0; k < 3; k += 1) {
      c.fillStyle = shade(WOOD, -0.45);
      c.fillRect(x + 9, 162 + k * 84, 178, 76);
      spines(c, x + 11, 237 + k * 84, 174, 74, i * 7 + k * 3 + 1);
    }
    sign(c, x + 98, 138, ['A1', 'A2', 'A6'][i]!, 0.8);
  }
  person(c, {
    x: 152,
    y: 452,
    h: 268,
    look: looks.you,
    turn: 14,
    t,
    pose: stand,
    mood: t > 3.4 ? 'happy' : 'plain',
    hands: { right: [212, 318] },
    inRight: () => {
      box(c, 4, -24, 32, 42, 3, '#fffdf6', ink.dark, 2);
      for (let k = 0; k < 3; k += 1)
        line(c, 9, -14 + k * 9, 30, -14 + k * 9, '#7f87a8', 2.2);
    },
  });
  // The slip, big.
  const k = pop(t, 0.5);
  at(c, 588, 228, { size: k, turn: -2 }, () => {
    box(c, -222, -156, 460, 330, 8, 'rgba(12,16,44,.3)');
    box(c, -230, -164, 460, 330, 8, '#fffdf6', '#6d6a62', 2.4);
    box(c, -230, -164, 460, 50, 8, TEAL);
    text(c, 'Bring these three books', 0, -138, { size: 25, color: CREAM });
    // C4 is the shelf, 317 the book.
    const wA = wide(c, 'C4', 44),
      wDash = wide(c, 'C4-', 44) - wA,
      wB = wide(c, '317', 44),
      from = -148,
      xA = from + wA / 2,
      xB = from + wA + wDash + wB / 2,
      a = pop(t, 1.5),
      b = pop(t, 2.7);
    BOOKS.forEach((n, i) => {
      const y = i ? 78 + i * 36 : -70;
      circle(c, -182, y, 12, undefined, clear(TEAL, i ? 0.5 : 1), 3);
      if (i)
        text(c, n, from, y + 1, {
          size: 26,
          color: clear('#23222a', 0.5),
          align: 'left',
        });
    });
    line(c, -200, 88, 200, 88, '#d8d2c0', 2);
    text(c, 'C4', xA, -69, { size: 44, color: '#23222a' });
    text(c, '-', from + wA + wDash / 2, -69, { size: 44, color: '#23222a' });
    text(c, '317', xB, -69, { size: 44, color: b > 0 ? '#c5372c' : '#23222a' });
    for (const [k, x, w, color, words] of [
      [a, xA, wA, '#e8a200', 'the shelf'],
      [b, xB, wB, '#c5372c', 'the book'],
    ] as const) {
      if (k <= 0) continue;
      box(
        c,
        x - w / 2 - 6,
        -97,
        w + 12,
        52,
        8,
        undefined,
        clear(color, Math.min(1, k)),
        4.5,
      );
      const to = words === 'the shelf' ? x : x + 86;
      path(
        c,
        [
          [x, -42],
          [(x + to) / 2 + 4, -26],
          [to, -8],
        ],
        { color, width: 5, dash: 0, head: true, show: Math.min(1, k) },
      );
      at(c, to, 24, { size: k }, () => {
        if (words === 'the shelf') sign(c, 0, -2, 'C4', 1.1);
        else wantedFlat(c);
        text(c, words, 0, 42, { size: 22, color: '#23222a' });
      });
    }
  });
  slip(c, clock(150 - t), [
    ['Books', '0 of 3'],
    ['Shelf', 'C4'],
  ]);
}

// ---- 2

// The plan: 1 far left, 6 far right, the desk below.
const colX = (n: number) => 246 + (n - 1) * 82 + (n > 3 ? 66 : 0);
const ROWS: readonly (readonly [string, number])[] = [
  ['F', 78],
  ['E', 112],
  ['D', 206],
  ['C', 240],
  ['B', 334],
  ['A', 368],
];
const LEFT = 206,
  RIGHT = 246 + 5 * 82 + 66 + 40;
const GO: readonly [number, number] = [1.0, 4.6],
  RUN: readonly [number, number] = [1.9, 3.7];
function plan(c: C, t: number) {
  c.fillStyle = '#d5c4a4';
  c.fillRect(0, 0, 960, 540);
  c.fillStyle = 'rgba(120,92,56,.16)';
  for (let x = 0; x < 960; x += 60) c.fillRect(x, 0, 2, 540);
  for (let y = 0; y < 540; y += 60) c.fillRect(0, y, 960, 2);
  // A carpet in the aisle.
  c.fillStyle = 'rgba(15,90,94,.2)';
  const mid = (colX(3) + colX(4)) / 2;
  c.fillRect(mid - 28, 40, 56, 400);
  const there = t > 1.0;
  for (const [row, y] of ROWS) {
    for (let n = 1; n <= 6; n += 1) {
      const x = colX(n),
        goal = row === 'C' && n === 4;
      if (goal && there) glow(c, x, y, 88, ink.yellow, 0.75);
      box(c, x - 40, y - 11, 82, 34, 3, 'rgba(40,28,14,.25)');
      box(c, x - 40, y - 16, 80, 32, 3, goal ? '#ffc94a' : WOOD, ink.dark, 2.2);
      text(c, `${row}${n}`, x, y + 1, {
        size: goal ? 23 : 19,
        color: goal ? ink.dark : '#f7e6c8',
        weight: 600,
      });
    }
    // Big letters at the end of the rows.
    box(
      c,
      LEFT - 46,
      y - 15,
      30,
      30,
      5,
      row === 'C' ? '#ffc94a' : TEAL,
      ink.dark,
      2.2,
    );
    text(c, row, LEFT - 31, y + 1, {
      size: 22,
      color: row === 'C' ? ink.dark : CREAM,
    });
  }
  // The issue desk.
  box(c, mid - 102, 470, 204, 44, 8, '#c08552', ink.dark, 2.6);
  text(c, 'Issue desk', mid, 493, { size: 21, color: ink.dark });
  // Tables with readers at the right.
  for (const [y, look] of [
    [160, looks.boyThree],
    [330, looks.girl],
  ] as const) {
    const x = RIGHT + 92;
    box(c, x - 34, y - 46, 72, 100, 8, 'rgba(40,28,14,.25)');
    box(c, x - 38, y - 50, 72, 100, 8, '#c99a63', ink.dark, 2.4);
    box(c, x - 26, y - 16, 28, 34, 2, '#fffdf6', '#8a8578', 1.6);
    personAbove(c, { x: x + 54, y, size: 46, look, turn: 180, pose: stand });
  }
  const way: Point[] = [
    [mid, 428],
    [mid, 290],
    [colX(4), 284],
  ];
  path(c, way, { color: ink.white, width: 7, t, head: true });
  const [x, y] = walkThrough(t, [
    [GO[0], mid, 428],
    [3.6, mid, 286],
    [GO[1], colX(4), 284],
  ]);
  const goes = during(t, ...GO, 0.15),
    fast = during(t, ...RUN, 0.15),
    way2 = 428 - y + (x - mid);
  personAbove(c, {
    x,
    y,
    size: 52,
    look: looks.you,
    turn:
      t < 3.6
        ? 270
        : lerp(
            lerp(270, 360, between(t, 3.6, 3.8)),
            270,
            between(t, GO[1], GO[1] + 0.3),
          ),
    pose: poses(goes, [
      [0, stand],
      [1, fast > 0.5 ? run(steps(way2, 120, 'run')) : walk(steps(way2, 90))],
    ]),
  });
  if (fast > 0.3)
    for (const s of [-16, 0, 16])
      line(c, x + s, y + 40, x + s, y + 62, 'rgba(255,255,255,.75)', 4);
  ring(c, colX(4), 284, 42, t, {
    flat: 0.6,
    show: 1 - between(t, 4.2, 4.6),
  });
  stamp(c, 'tick', colX(4) + 66, 284, pop(t, GO[1] + 0.3), 27);
  // The compass of the numbers.
  text(c, '1 to 3: left', colX(2), 38, { size: 21, color: '#3c2c1a' });
  text(c, '4 to 6: right', colX(5), 38, { size: 21, color: '#3c2c1a' });
}

// ---- 3 and 4: before the shelves

/** Two shelves side by side; `out` how far the wanted book stands out. */
function shelves(
  c: C,
  codes: readonly [string, string],
  how: { x?: number; book?: number; t: number; taken?: boolean },
) {
  const { x = 0, t } = how;
  c.fillStyle = '#d9cfb8';
  c.fillRect(0, 0, 960, 540);
  c.fillStyle = '#a8987c';
  c.fillRect(0, 494, 960, 46);
  c.fillStyle = '#8f8068';
  c.fillRect(0, 494, 960, 5);
  codes.forEach((code, i) => {
    const sx = x + 226 + i * 366;
    box(c, sx, 78, 358, 430, 5, WOOD, ink.dark, 3);
    box(c, sx + 5, 83, 348, 8, 2, shade(WOOD, 0.25));
    for (let k = 0; k < 3; k += 1) {
      const y = 126 + k * 126;
      c.fillStyle = shade(WOOD, -0.5);
      c.fillRect(sx + 14, y, 330, 112);
      const free = how.book !== undefined && i === 0 && k === 1;
      spines(
        c,
        sx + 17,
        y + 111,
        324,
        108,
        i * 11 + k * 5 + code.charCodeAt(1),
        free ? [sx + 158, sx + 196] : undefined,
      );
      box(c, sx + 8, y + 111, 342, 12, 2, shade(WOOD, 0.12), ink.dark, 1.8);
    }
    sign(c, sx + 179, 90, code, 1.25, 0);
  });
  if (how.book !== undefined && !how.taken) {
    const bx = x + 226 + 177,
      by = 252 + 111 + how.book * 12;
    glow(c, bx, by - 56, 120, '#ffe28a', 0.85 * how.book);
    wanted(c, bx, by, 104 + 16 * how.book, 'C4-317');
    sparkle(c, bx, by - 56, 74 * how.book + 4, t);
  }
}
/** A hand with a sleeve from below. */
function reach(c: C, x: number, y: number, holds: boolean) {
  hand(c, {
    x,
    y,
    size: 158,
    turn: 262,
    shape: holds ? fingers.grip : fingers.open,
    arm: 2,
  });
}
const MISS = 1.9;
function wrong(c: C, t: number) {
  shelves(c, ['C5', 'C6'], { t });
  const j = person(c, {
    x: 130,
    y: 568,
    h: 372,
    look: looks.girl,
    turn: 22,
    t,
    mood: t > MISS + 0.5 ? 'angry' : 'plain',
    pose: stand,
    ...(t > MISS + 0.5 ? { hands: { right: [172, 262] as Point } } : {}),
  });
  const [x, y] = walkThrough(t, [
    [1.1, 560, 640],
    [MISS, 470, 420],
    [MISS + 0.35, 470, 420],
    [MISS + 0.9, 600, 700],
  ]);
  if (t < MISS + 1) reach(c, x, y, false);
  slip(
    c,
    clock(t > MISS + 0.05 ? 121 - t : 126 - t),
    [
      ['Books', '0 of 3'],
      ['Shelf', 'C4', true],
    ],
    during(t, MISS + 0.05, MISS + 0.6),
  );
  label(c, 'Not on C5: \u22125 s', 406, 290, {
    show: pop(t, MISS + 0.1),
    back: ink.red,
    size: 30,
  });
  stamp(c, 'cross', 406, 214, pop(t, MISS + 0.1), 40);
  ring(c, 405, 92, 78, t, {
    flat: 0.5,
    color: '#ff6b52',
    show: between(t, MISS + 1, MISS + 1.3),
  });
  speech(c, 'Shhh!', j.head[0] + 24, j.head[1] - 30, {
    show: pop(t, MISS + 0.55) * (1 - between(t, 4.9, 5.1)),
    up: 6,
    aside: 40,
    size: 25,
  });
}

const TAKE = 1.8,
  END = 3.4;
function found(c: C, t: number) {
  const got = between(t, TAKE, TAKE + 0.6);
  if (t < END) {
    shelves(c, ['C4', 'C5'], {
      t,
      book: between(t, 0.4, 0.8),
      taken: got > 0,
    });
    ring(c, 405, 92, 78, t, { flat: 0.5, show: during(t, 0.3, TAKE) });
    const [x, y] = walkThrough(t, [
      [1, 640, 690],
      [TAKE, 432, 470],
      [TAKE + 0.6, 560, 500],
    ]);
    if (got > 0) {
      const bx = lerp(403, 530, got),
        by = lerp(376, 420, got),
        h = lerp(120, 230, got);
      glow(c, bx, by - h / 2, 210, '#ffe28a', 0.8 * got);
      wanted(c, bx, by, h, 'C4-317');
    }
    reach(c, x, y, got > 0);
    burst(c, 403, 320, between(t, TAKE, TAKE + 0.5), 100);
    label(c, 'Found it!', 540, 140, {
      show: pop(t, TAKE + 0.3),
      back: '#2f9e5b',
      size: 32,
    });
    slip(c, clock(96 - t), [
      ['Books', got > 0 ? '1 of 3' : '0 of 3'],
      ['Shelf', got > 0 ? 'A2' : 'C4'],
    ]);
  } else {
    // All three on the issue desk.
    room(c, { floor: 420, wall: '#e4dcc8', tiles: '#b7a88f' });
    for (const [i, x] of [20, 226, 538, 744].entries()) {
      box(c, x, 120, 196, 300, 4, WOOD, ink.dark, 2.6);
      for (let k = 0; k < 3; k += 1) {
        c.fillStyle = shade(WOOD, -0.45);
        c.fillRect(x + 9, 162 + k * 84, 178, 76);
        spines(c, x + 11, 237 + k * 84, 174, 74, i * 7 + k * 3 + 1);
      }
      sign(c, x + 98, 138, ['A1', 'A2', 'A4', 'A5'][i]!, 0.8);
    }
    person(c, {
      x: 664,
      y: 470,
      h: 280,
      look: looks.teacherWoman,
      turn: 108,
      t,
      mood: 'happy',
      pose: stand,
    });
    person(c, {
      x: 356,
      y: 470,
      h: 290,
      look: looks.you,
      turn: 84,
      t,
      mood: 'happy',
      pose: cheer,
    });
    shadow(c, 510, 530, 330, 12);
    box(c, 196, 400, 632, 128, 6, '#9b6238', ink.dark, 3);
    for (const x of [216, 424, 632])
      box(c, x, 422, 176, 90, 4, '#ad7446', shade('#9b6238', -0.3), 2);
    box(c, 180, 384, 664, 24, 6, '#c08552', ink.dark, 3);
    // The pile grows.
    BOOKS.forEach((n, i) => {
      const k = pop(t, END + 0.3 + i * 0.35, 0.3);
      if (k <= 0) return;
      const y = 383 - i * 34 - (1 - k) * 90,
        color = ['#8c2f2b', '#1f5a6b', '#7a5a1e'][i]!;
      at(c, 510 + (i % 2 ? 7 : -4), y, { size: Math.min(1, k) }, () => {
        box(c, -84, -34, 168, 33, 4, color, ink.dark, 2.4);
        for (const q of [-74, -68, 68, 74])
          line(c, q, -31, q, -5, '#e0b85a', 2.4);
        box(c, -48, -28, 96, 21, 3, CREAM);
        text(c, n, 0, -17, { size: 19, color: '#23222a' });
      });
    });
    slip(c, clock(41), [['Books', t > END + 1.1 ? '3 of 3' : '2 of 3']]);
    label(c, 'All found!', 510, 74, {
      show: pop(t, END + 1.2),
      back: '#2f9e5b',
      size: 34,
    });
    confetti(c, t, END + 1.2);
  }
  const shut = Math.min(
    between(t, END - 0.2, END),
    1 - between(t, END, END + 0.25, ease.linear),
  );
  if (shut > 0) {
    c.fillStyle = `rgba(13,16,38,${shut})`;
    c.fillRect(0, 0, 960, 540);
  }
}

const tutorial: Tutorial = {
  id: 'bookhunt',
  theme: { back: '#5a3b22', main: '#0f5a5e', accent: '#ffc94a' },
  steps: [
    {
      title: 'Read the number first',
      text: 'Bring three books in 150 seconds. The first part of the number is the shelf: C4-317 stands on shelf C4.',
      seconds: 6.4,
      draw: read,
    },
    {
      title: 'Go to the right row',
      text: 'Walk with W A S D and hold Shift to run. Row A is next to the desk, then B, C and on. The aisle is between 3 and 4.',
      seconds: 6.2,
      keys: [
        { key: 'WASD', down: [GO] },
        { key: 'Shift', down: [RUN] },
      ],
      draw: plan,
    },
    {
      title: 'Read the sign, then press E',
      text: 'Do not search just any shelf. A wrong one costs five seconds, and the readers get angry.',
      seconds: 5.4,
      keys: [{ key: 'E', down: [[MISS, MISS + 0.3]] }],
      draw: wrong,
    },
    {
      title: 'Take the book with E',
      text: 'On the right shelf the book stands out and shines. Press E and it is yours. Find all three in time and you win.',
      seconds: 7,
      keys: [{ key: 'E', down: [[TAKE, TAKE + 0.3]] }],
      draw: found,
    },
  ],
};
export default tutorial;
