import {
  arrow,
  at,
  ball,
  between,
  box,
  burst,
  change,
  cheer,
  circle,
  clamp,
  clear,
  countDots,
  crouch,
  cup,
  curveAt,
  during,
  ease,
  fingers,
  fly,
  hand,
  handsOnHips,
  hills,
  ink,
  label,
  land,
  lerp,
  line,
  looks,
  loop,
  meter,
  mouse,
  oval,
  path,
  person,
  pointer,
  pop,
  poses,
  ring,
  shade,
  shadow,
  shape,
  sit,
  sky,
  sparkle,
  speech,
  stamp,
  stand,
  steps,
  table,
  tableTop,
  text,
  through,
  throwOver,
  timingBar,
  tree,
  walk,
  walkThrough,
  wash,
  waves,
  wide,
} from '../kit';
import type { C, Look, Point } from '../kit';
import type { Tutorial } from '../types';
import {
  creaseOf,
  DART,
  find,
  fold,
  sheet,
} from '../../stories/societyweek/fold';
import type { P2, Piece } from '../../stories/societyweek/fold';

// Society week is three games in one film: paper planes (fold, throw, fly),
// poems on the stage, and paper boats in the puddles. Times and limits are
// those of src/stories/societyweek (power 1.05 s up, green 0.70 to 0.88, a
// ball of paper flies 1.15 s, one breath lasts 2.5 s).

const CREAM = '#f4f0e2',
  FLAG = '#3b6fc4',
  IQRA: Look = { ...looks.girl, top: '#f0b93a', scarf: '#fff3d6' },
  SAAD: Look = { ...looks.boy, top: '#d9594c' },
  NIMRA: Look = { ...looks.girlTwo, top: '#4a9a78', scarf: '#eadfca' };

// ---- 1 fold

/** The sheet before every fold, and at the end. */
const STAGES: Piece[][] = [sheet()];
for (const step of DART) {
  const now = STAGES.at(-1)!,
    crease = creaseOf(find(now, step.grab), step.to);
  STAGES.push(crease ? fold(now, crease) : now);
}
/** When each fold is dragged. */
const FOLDS = [
  [0.8, 2],
  [2.7, 3.7],
  [4.3, 5],
  [5.3, 6],
  [6.3, 6.9],
  [7.2, 7.8],
] as const;
const CM = 13.6;
const onTable = (p: P2): Point => [380 + p[0] * CM, 246 - p[1] * CM];

/** The dart from the side; x, y is its middle, it looks to the right. */
function dart(c: C, x: number, y: number, w: number, turn = 0): void {
  at(c, x, y, { turn, size: w / 100 }, () => {
    shape(
      c,
      [
        [52, 2],
        [-46, -26],
        [-40, 0],
      ],
      shade(CREAM, -0.18),
      ink.dark,
      2.4,
    );
    shape(
      c,
      [
        [52, 2],
        [-40, 0],
        [-30, 22],
      ],
      shade(CREAM, -0.08),
      ink.dark,
      2.4,
    );
    shape(
      c,
      [
        [52, 2],
        [-52, -8],
        [-40, 5],
      ],
      CREAM,
      ink.dark,
      2.4,
    );
    shape(
      c,
      [
        [-30, -5],
        [-30, -24],
        [-12, -15],
      ],
      FLAG,
      ink.dark,
      2,
    );
  });
}

function folding(c: C, t: number): void {
  tableTop(c, '#a9774c');
  // What it will be, at the side.
  const done = between(t, 7.9, 8.4);
  box(c, 736, 176, 190, 190, 18, 'rgba(12,16,44,.25)');
  box(c, 736, 170, 190, 190, 18, '#e9f4ff', ink.dark, 2.5);
  dart(c, 832, 262 + 5 * Math.sin(t * 2.4), 128 + 14 * done, -14);
  countDots(c, 831, 338, 6, FOLDS.filter(([, b]) => t >= b).length);
  let i = FOLDS.findIndex(([, b]) => t < b);
  if (i < 0) i = FOLDS.length;
  const step = DART[i],
    before = STAGES[i]!;
  let pieces = before,
    at1: Point | undefined,
    goal: Point | undefined,
    held = 0;
  if (step) {
    const [a, b] = FOLDS[i]!,
      from = find(before, step.grab),
      k = between(t, a, b);
    held = k > 0 ? 1 : between(t, a - 0.45, a - 0.05);
    const here: P2 = [
      lerp(from[0], step.to[0], k),
      lerp(from[1], step.to[1], k),
    ];
    const crease = creaseOf(from, here);
    if (crease) pieces = fold(before, crease);
    at1 = onTable(here);
    goal = onTable(step.to);
  }
  if (done > 0) {
    // Finished: opened, it is a plane.
    shadow(c, 392, 330, 150 * done, 22, 0.3);
    dart(c, 384, 270, 300 * done, -12);
    sparkle(c, 384, 250, 170 * done, t);
    pieces = [];
  }
  // Shadow, then every layer of the paper.
  for (const p of pieces)
    shape(
      c,
      p.now.map((q) => {
        const [x, y] = onTable(q);
        return [x + 7, y + 9] as const;
      }),
      'rgba(40,20,10,.2)',
    );
  for (const p of pieces)
    shape(c, p.now.map(onTable), p.front ? '#fffdf4' : '#cfe0f4', '#5d6a8c', 2);
  if (step && at1 && goal) {
    const [x, y] = goal;
    circle(c, x, y, 17, clear(ink.green, 0.25), ink.green, 4);
    line(c, x - 9, y, x + 9, y, ink.green, 4);
    line(c, x, y - 9, x, y + 9, ink.green, 4);
    if (held < 1)
      arrow(c, at1, [lerp(at1[0], x, 0.82), lerp(at1[1], y, 0.82)], {
        color: ink.orange,
        width: 5,
        bow: 26,
      });
    ring(c, at1[0], at1[1], 22, t, { color: ink.orange, flat: 1 });
    // The hand comes from below and takes the corner.
    const dx = lerp(120, 0, held),
      dy = lerp(110, 0, held),
      left = at1[0] < 340,
      side = left ? -1 : 1;
    hand(c, {
      x: at1[0] + side * (74 + dx * 0.6),
      y: at1[1] + 78 + dy,
      size: 120,
      turn: left ? -46 : 226,
      shape: held > 0.9 ? fingers.pinch : fingers.rest,
      left,
      sleeve: '#1aa6b4',
      arm: 1.5,
    });
  }
  FOLDS.forEach(([, b], n) => {
    if (n < 2 && t > b && t < b + 0.65) {
      const [x, y] = onTable(DART[n]!.to);
      stamp(
        c,
        'tick',
        x,
        y - 60,
        pop(t, b) * (1 - between(t, b + 0.5, b + 0.65)),
        26,
      );
    }
  });
  if (done > 0) sparkle(c, 832, 250, 78 * done, t);
}

// ---- 2 throw

function lawn(c: C, t: number): void {
  sky(c, 'day', t, 372);
  hills(c, 372, '#8dbf9a', 5, 50);
  // The brick block behind the trees.
  box(c, 560, 262, 420, 118, 3, '#c07a5f', shade('#c07a5f', -0.4), 2);
  for (let i = 0; i < 9; i += 1)
    for (const y of [280, 322])
      box(
        c,
        580 + i * 44,
        y,
        26,
        24,
        2,
        '#7d97b3',
        shade('#c07a5f', -0.35),
        1.5,
      );
  land(c, 368, '#79b560');
  for (const [x, h] of [
    [70, 190],
    [330, 150],
    [520, 170],
    [905, 180],
  ] as const)
    tree(c, x, 384, h, { t: t + x });
}
/** Board with the metres. */
function metres(c: C, x: number, y: number, n: number, size = 1): void {
  at(c, x, y, { size }, () => {
    shadow(c, 0, 0, 20, 5);
    box(c, -3, -30, 6, 30, 1, '#6b4a34', ink.dark, 1.5);
    box(c, -24, -58, 48, 32, 4, '#22306f', ink.dark, 2);
    text(c, String(n), 0, -41, { size: 22, color: ink.yellow });
  });
}
const HELD = [
  [0.9, 1.92],
  [4, 4.83],
] as const;
/** The bar of the power: up in 1.05 s and down again. */
const powerAt = (s: number) => {
  const k = (s / 1.05) % 2;
  return k < 1 ? k : 2 - k;
};
function throwing(c: C, t: number): void {
  lawn(c, t);
  metres(c, 430, 438, 10);
  metres(c, 610, 438, 20);
  metres(c, 790, 438, 30);
  person(c, {
    x: 60,
    y: 420,
    h: 118,
    look: SAAD,
    t,
    turn: 20,
    pose: handsOnHips,
  });
  person(c, {
    x: 306,
    y: 414,
    h: 112,
    look: IQRA,
    t: t + 1,
    turn: 40,
    mood: t > 5.6 ? 'oh' : 'plain',
  });
  const second = t > 3.5,
    [from, off] = HELD[second ? 1 : 0];
  const k = through(
    t,
    [
      [from - 0.1, second ? 0.02 : 0.02],
      [from + 0.5, 0.36],
      [off, 0.38],
      [off + 0.14, 0.55],
      [off + 0.6, 1],
    ],
    ease.linear,
  );
  const go = off + 0.14;
  const j = person(c, {
    x: 170,
    y: 506,
    h: 244,
    look: looks.you,
    t,
    pose: t < from - 0.1 ? change(stand, { armR: [40, 6, 60] }) : throwOver(k),
    mood: t > 6.7 ? 'happy' : t > 2.6 && t < 3.6 ? 'oh' : 'plain',
  });
  const fresh = !second || t > 3.7;
  if (t < go && fresh) dart(c, j.right[0] + 8, j.right[1] - 8, 78, -10);
  else if (!second) {
    // Too strong: it shakes and falls.
    const s = clamp((t - go) / 1.1),
      x = lerp(230, 440, s),
      y = 292 - 330 * s * (0.36 - s) + 34 * s,
      down = s >= 1;
    dart(
      c,
      x,
      Math.min(470, y),
      78,
      down ? 34 : lerp(-34, 62, s) + 16 * Math.sin(t * 34) * (1 - s),
    );
    stamp(c, 'cross', 560, 330, pop(t, go + 1) * (1 - between(t, 3.5, 3.7)));
  } else if (t >= go) {
    const s = between(t, go, 7.3, ease.linear),
      way = (q: number): Point => [
        lerp(240, 846, q),
        286 - 78 * Math.sin(q * Math.PI) + 172 * ease.smooth(q),
      ];
    if (s < 1)
      path(
        c,
        Array.from({ length: 12 }, (_, i) => way((s * i) / 11)),
        { color: clear(ink.white, 0.85), width: 4, dash: 9 },
      );
    const [x, y] = way(s),
      [x2, y2] = way(Math.min(1, s + 0.02));
    dart(c, x, y, 82, s < 1 ? (Math.atan2(y2 - y, x2 - x) * 180) / Math.PI : 4);
    stamp(c, 'tick', 846, 320, pop(t, 7.3));
  }
  const holding = t > from && t < off,
    last = t >= off ? powerAt(off - from) : 0;
  timingBar(c, {
    x: 480,
    y: 76,
    w: 400,
    at: holding ? powerAt(t - from) : fresh ? last : 0,
    from: 0.7,
    to: 0.88,
    hit: second ? during(t, off, off + 0.9) : 0,
    words: 'let go in the green',
  });
  label(c, 'Too strong!', 720, 172, {
    back: ink.red,
    show: pop(t, off) * (second ? 0 : 1 - between(t, 3.4, 3.6)),
  });
  label(c, 'Well thrown!', 720, 172, {
    back: ink.green,
    show: second ? pop(t, off) * (1 - between(t, 6.4, 6.6)) : 0,
  });
}

// ---- 3 fly

/** Warm air over a pan: a soft column that rises. */
function steam(
  c: C,
  x: number,
  y: number,
  w: number,
  h: number,
  t: number,
): void {
  for (let i = 0; i < 12; i += 1) {
    const k = loop(t * 0.45 + i / 12, 1);
    circle(
      c,
      x + Math.sin(k * 7 + i * 1.7) * w * 0.32,
      y - k * h,
      w * (0.22 + 0.3 * k),
      `rgba(255,255,255,${0.42 * Math.sin(k * Math.PI)})`,
    );
  }
}
/** Your plane from behind; `bank` in degrees, `nose` -1 down to 1 up. */
function behind(c: C, x: number, y: number, bank: number, nose: number): void {
  at(c, x, y, { turn: bank, size: 1.25 }, () => {
    const up = -16 - nose * 26;
    shape(
      c,
      [
        [0, up],
        [-108, -6],
        [-16, 6],
      ],
      CREAM,
      ink.dark,
      2.6,
    );
    shape(
      c,
      [
        [0, up],
        [108, -6],
        [16, 6],
      ],
      shade(CREAM, -0.08),
      ink.dark,
      2.6,
    );
    shape(
      c,
      [
        [0, up],
        [-16, 6],
        [0, 40],
      ],
      shade(CREAM, -0.16),
      ink.dark,
      2.6,
    );
    shape(
      c,
      [
        [0, up],
        [16, 6],
        [0, 40],
      ],
      shade(CREAM, -0.26),
      ink.dark,
      2.6,
    );
    shape(
      c,
      [
        [-92, -9],
        [-92, -34],
        [-62, -20],
      ],
      FLAG,
      ink.dark,
      2,
    );
  });
}
function flying(c: C, t: number): void {
  const horizon = 214;
  sky(c, 'day', t, horizon);
  hills(c, horizon, '#7fb08c', 7, 44);
  land(c, horizon - 2, '#79b560');
  // The camera flies along: metres ahead, to the side, up.
  const ahead = through(
      t,
      [
        [0, 0],
        [8.4, 44],
      ],
      ease.linear,
    ),
    aside = through(t, [
      [0.9, 0],
      [2.9, 4.2],
      [8, 4.2],
    ]),
    high = through(t, [
      [0, 3.4],
      [2.9, 2.2],
      [4.6, 5.4],
      [5.5, 4.2],
      [6.4, 2],
      [7, 2.2],
      [8, 1.2],
    ]);
  const see = (x: number, z: number): [number, number, number] => {
    const d = z - ahead + 5,
      f = 430 / Math.max(0.6, d);
    return [480 + (x - aside) * f, horizon + high * f * 1.15, f];
  };
  // Stripes of the mown lawn, to see the way go by.
  for (let i = 9; i >= 0; i -= 1) {
    const z = Math.floor(ahead / 8) * 8 + i * 8;
    if (z - ahead + 5 < 1.4) continue;
    const [, a] = see(0, z),
      [, b] = see(0, z + 4);
    if (a < 560)
      box(
        c,
        0,
        b,
        960,
        Math.max(0, Math.min(540, a) - b),
        0,
        'rgba(255,255,230,.12)',
      );
  }
  const things: [number, () => void][] = [
    ...[10, 20, 30, 40].map((n): [number, () => void] => [
      n + 1,
      () => {
        const [x, y, f] = see(n % 20 ? 7.4 : 1.4, n + 1);
        metres(c, x, y, n, f / 46);
      },
    ]),
    [
      15.5,
      () => {
        // The pan with samosas, on its burner.
        const [x, y, f] = see(4.4, 15.5),
          s = f / 60;
        steam(c, x, y - 44 * s, 96 * s, 330 * s, t);
        at(c, x, y, { size: s }, () => {
          shadow(c, 0, 0, 70, 12);
          box(c, -44, -34, 88, 34, 4, '#8a5a3b', ink.dark, 2.5);
          oval(c, 0, -38, 58, 13, '#3a3f52', ink.dark, 2.5);
          for (const q of [-28, -6, 18])
            shape(
              c,
              [
                [q, -36],
                [q + 20, -36],
                [q + 9, -52],
              ],
              '#dca04a',
              ink.dark,
              2,
            );
        });
      },
    ],
    [
      31,
      () => {
        const [x, y, f] = see(-1.5, 31),
          s = f / 60;
        steam(c, x, y - 60 * s, 84 * s, 300 * s, t + 0.7);
        at(c, x, y, { size: s }, () => {
          table(c, 0, 0, 130, 56);
          cup(c, -18, -58, 24, t);
          cup(c, 22, -58, 24, t);
        });
      },
    ],
    [
      40,
      () => {
        const [x, y, f] = see(6.6, 40);
        person(c, {
          x,
          y,
          h: 1.6 * f,
          look: NIMRA,
          turn: 100,
          t,
          pose: t > 6.6 ? change(cheer, {}) : stand,
        });
      },
    ],
  ];
  things
    .filter(([z]) => z - ahead + 5 > 1.7)
    .sort((a, b) => b[0] - a[0])
    .forEach(([, drawn]) => drawn());
  // Trees at both sides.
  const right = during(t, 0.9, 2.2),
    down = during(t, 5, 5.5),
    up = during(t, 5.9, 6.9),
    lift = during(t, 3, 4.6);
  const y = 372 - 26 * lift + 8 * Math.sin(t * 2.2);
  if (lift > 0) {
    // Steam all round it, and it goes up.
    steam(c, 480, 540, 340, 460, t * 1.5);
    for (const x of [300, 660])
      arrow(c, [x, 400], [x, 270], {
        color: clear(ink.yellow, lift),
        width: 10,
        show: between(t, 3, 3.6),
      });
  }
  behind(
    c,
    480 + 40 * right,
    y,
    24 * right,
    lift * 0.5 + up * 0.9 - down * 0.7,
  );
  if (right > 0)
    arrow(c, [610, 300], [730, 300], {
      color: clear(ink.yellow, right),
      width: 9,
      bow: 26,
    });
  label(c, 'Warm steam lifts you', 480, 74, {
    back: ink.orange,
    show: pop(t, 3.1) * (1 - between(t, 4.8, 5)),
  });
  label(c, 'down: faster', 480, 74, {
    back: '#4c6fa8',
    show: pop(t, 5) * (1 - between(t, 5.7, 5.85)),
  });
  label(c, 'up: longer in the air', 480, 74, {
    back: '#4c6fa8',
    show: pop(t, 5.95) * (1 - between(t, 7, 7.15)),
  });
  label(c, `${Math.max(0, ahead - 1).toFixed(0)} m`, 120, 60, {
    back: ink.dark,
    size: 28,
  });
  stamp(c, 'tick', 480, 84, pop(t, 7.3));
}

// ---- 4, 5 poems

const WOMEN = [looks.girl, looks.girlTwo, looks.girlThree, looks.teacherWoman],
  MEN = [looks.boy, looks.boyThree, looks.teacher, looks.boyTwo];
/** The hall as you see it from the stage. */
function hall(c: C, t: number, glad = 0): void {
  wash(c, 0, 0, 960, 170, '#6f5f5c', '#94817a');
  for (const x of [150, 330, 630, 810]) oval(c, x, 26, 26, 6, '#fff6dc');
  wash(c, 0, 168, 960, 90, '#0f4a41', '#17645a');
  for (let i = 0; i < 32; i += 1)
    box(c, i * 30 + 12, 168, 5, 90, 0, 'rgba(0,0,0,.16)');
  wash(c, 0, 256, 960, 190, '#7d1f28', '#9a2b33');
  [
    [276, 88, 78, 0],
    [330, 112, 98, 1],
    [398, 142, 122, 2],
  ].forEach(([y, h, gap, row]) => {
    for (const side of [-1, 1])
      for (let i = 0; i < 4; i += 1) {
        const x = 480 + side * (gap! * (i + 1.05) + 22);
        if (x < -40 || x > 1000) continue;
        const list = side < 0 ? WOMEN : MEN,
          look = list[(i + row!) % 4]!,
          joy = glad * Math.abs(Math.sin(t * 6 + i * 2 + row!));
        box(
          c,
          x - h! * 0.23,
          y! - h! * 0.42,
          h! * 0.46,
          h! * 0.6,
          7,
          '#5d9fd0',
          '#23405f',
          2,
        );
        person(c, {
          x,
          y: y! + h! * 0.25,
          h: h!,
          hip: [x, y! + h! * 0.04 - joy * 6],
          look,
          turn: 90 - side * 8,
          pose: change(
            sit,
            glad > 0.4 ? { armR: [120, 16, 40], armL: [120, 16, 40] } : {},
          ),
          mood: glad > 0.3 ? 'happy' : 'plain',
          t: t + i * 1.3 + row!,
          noShadow: true,
        });
      }
  });
  // The edge of the stage.
  box(c, -10, 436, 980, 14, 0, '#4a2a1c', ink.dark, 2);
  wash(c, 0, 448, 960, 92, '#a8703f', '#8a5630');
  for (let i = 0; i < 9; i += 1)
    line(
      c,
      480 + (i - 4) * 100,
      450,
      480 + (i - 4) * 150,
      540,
      'rgba(60,30,14,.35)',
      2,
    );
}
const VERSE = [
  'O',
  '*fan,',
  'you',
  '*turn,',
  'but',
  '*not',
  'for',
  '*me.',
] as const;
/** When the ball lands on each orange word. */
const BEATS = [2, 2.95, 3.9, 4.85] as const;
const EARLY = 1.45;
function verse(c: C, t: number): void {
  const x0 = 160,
    w = 640,
    y = 40;
  box(c, x0, y + 6, w, 104, 8, 'rgba(12,10,30,.35)');
  box(c, x0, y, w, 104, 8, '#1b1430', '#7a3b69', 6);
  const size = 40,
    gap = 15,
    words = VERSE.map((v) => v.replace('*', '')),
    long = words.map((v) => wide(c, v, size, 800));
  let x =
    480 - (long.reduce((a, b) => a + b, 0) + gap * (words.length - 1)) / 2;
  const spots: number[] = [];
  let n = 0;
  VERSE.forEach((v, i) => {
    const mid = x + long[i]! / 2,
      big = v.startsWith('*');
    let color: string = '#e8e3f4';
    if (big) {
      const beat = BEATS[n]!;
      color = '#ffb35c';
      if (n === 0 && t > EARLY) color = '#e2604a';
      if (n > 0 && t > beat) color = '#5fe08a';
      spots.push(mid);
      box(c, x, y + 84, long[i]!, 5, 2, color);
      if (n > 0 && t > beat && t < beat + 0.5)
        burst(c, mid, y + 62, between(t, beat, beat + 0.45), 54, '#8fffb0');
      n += 1;
    }
    text(c, words[i]!, mid, y + 64, { size, color, weight: 800 });
    x += long[i]! + gap;
  });
  // The ball hops from one orange word to the next.
  const lead = [spots[0]! - 130, ...spots];
  let hop = 0;
  while (hop < 4 && t >= BEATS[hop]!) hop += 1;
  if (hop < 4) {
    const a = hop ? BEATS[hop - 1]! : BEATS[0] - 0.95,
      k = clamp((t - a) / (BEATS[hop]! - a)),
      [bx, by] = fly(k, [lead[hop]!, y + 36], [lead[hop + 1]!, y + 36], 40);
    if (t > a - 0.4) circle(c, bx, by - 6, 11, '#ff7a2e', ink.white, 2.5);
  } else
    circle(
      c,
      lead[4]!,
      y + 30 - 4 * Math.abs(Math.sin(t * 5)),
      11,
      '#ff7a2e',
      ink.white,
      2.5,
    );
}
/** You on the stage, seen from behind, with the poem in the hand. */
const reciter = (
  c: C,
  x: number,
  t: number,
  more: Partial<Parameters<typeof person>[1]> = {},
) =>
  person(c, {
    x,
    y: 528,
    h: 232,
    look: looks.you,
    turn: 270,
    t,
    pose: change(stand, { armR: [44, 14, 70], armL: [12, 14, 20] }),
    ...more,
  });
function poem(c: C, t: number): void {
  const glad = between(t, 5.2, 5.5);
  hall(c, t, glad);
  verse(c, t);
  const said = [1, 2, 3].reduce(
    (s, i) => s + during(t, BEATS[i]! - 0.06, BEATS[i]! + 0.4, 0.12),
    0,
  );
  reciter(c, 480, t, {
    pose: change(stand, {
      armR: [44 + 60 * said, 14 + 24 * said, 70 - 40 * said],
      armL: [12, 14, 20],
    }),
  });
  stamp(c, 'cross', 300, 196, pop(t, EARLY) * (1 - between(t, 2.5, 2.7)), 30);
  label(c, 'too early', 390, 196, {
    back: ink.red,
    show: pop(t, EARLY) * (1 - between(t, 2.5, 2.7)),
  });
  stamp(c, 'tick', 640, 196, pop(t, BEATS[1]) * (1 - between(t, 5, 5.2)), 30);
  meter(c, {
    x: 126,
    y: 500,
    w: 190,
    value: through(t, [
      [1.4, 0.5],
      [1.7, 0.4],
      [3, 0.42],
      [5.2, 0.62],
      [5.8, 0.9],
    ]),
    color: '#ffb35c',
    words: 'The hall',
  });
  speech(c, 'Wah wah!', 250, 280, { show: pop(t, 5.3), size: 28, aside: 0 });
  speech(c, 'Wah!', 735, 262, { show: pop(t, 5.6), size: 26, aside: 10 });
}

/** Where a throw lands on the stage. */
function mark(c: C, x: number, show: number, t: number): void {
  if (show <= 0) return;
  oval(c, x, 520, 62 * show, 14 * show, clear(ink.red, 0.35), ink.red, 4);
  oval(c, x, 520, 34 + 6 * Math.sin(t * 12), 8, undefined, ink.red, 3);
}
/** The shoe that comes low. */
function shoe(c: C, x: number, y: number, s: number, turn: number): void {
  at(c, x, y, { size: s, turn }, () => {
    c.beginPath();
    c.moveTo(-26, -16);
    c.lineTo(-4, -16);
    c.quadraticCurveTo(8, -2, 28, 2);
    c.quadraticCurveTo(34, 12, 26, 14);
    c.lineTo(-26, 14);
    c.closePath();
    c.fillStyle = '#e0a45c';
    c.fill();
    c.strokeStyle = ink.dark;
    c.lineWidth = 2.6;
    c.stroke();
    box(c, -27, 11, 56, 6, 3, '#2f2320');
  });
}
const AIR = 1.15;
function dodge(c: C, t: number): void {
  hall(c, t);
  box(c, 220, 40, 520, 74, 8, '#1b1430', '#7a3b69', 6);
  text(c, 'Hmm …', 480, 78, { size: 34, color: '#b9aed0' });
  // Paper to the middle, paper to the right, a shoe to the right.
  const from = [0.9, 3.3, 5.6] as const;
  const x = through(
    t,
    [
      [1.2, 440],
      [1.8, 640],
      [6, 640],
      [6.55, 440],
    ],
    ease.linear,
  );
  const moving = (t > 1.2 && t < 1.8) || (t > 6 && t < 6.55);
  mark(c, 440, during(t, from[0], from[0] + AIR, 0.15), t);
  mark(c, 640, during(t, from[1], from[1] + AIR, 0.15), t);
  mark(c, 640, during(t, from[2], from[2] + AIR, 0.15), t);
  const body = moving
    ? walk(steps(Math.abs(x - 440) * 0.9, 232))
    : t > 3.7 && t < 5
      ? poses(t, [
          [3.7, stand],
          [3.95, crouch],
          [4.7, crouch],
          [5, stand],
        ])
      : undefined;
  const aimAt = [
    [440, 384],
    [640, 334],
    [640, 470],
  ] as const;
  const start = [
    [250, 250],
    [738, 256],
    [700, 300],
  ] as const;
  const flyer = (i: 0 | 1 | 2) => {
    const k = (t - from[i]) / AIR;
    if (k <= 0 || k > 1.35) return;
    const [bx, by] = fly(Math.min(k, 1.35), start[i], aimAt[i], 70),
      s = 6 + 26 * k ** 1.6;
    if (i === 2) shoe(c, bx, by, s / 24, t * 420);
    else ball(c, 'paper', bx, by, s, t * 9);
  };
  const you = () => {
    reciter(c, x, t, {
      ...(body ? { pose: body } : {}),
      turn: moving ? (t < 3 ? 0 : 180) : 270,
    });
  };
  // Before it reaches you it is behind you on the picture, then in front.
  for (const i of [0, 1, 2] as const) if ((t - from[i]) / AIR < 0.92) flyer(i);
  you();
  for (const i of [0, 1, 2] as const) if ((t - from[i]) / AIR >= 0.92) flyer(i);
  if (t > 0.95 && t < 1.9)
    arrow(c, [500, 470], [590, 470], {
      color: clear(ink.yellow, during(t, 0.95, 1.9)),
      width: 8,
    });
  label(c, 'step aside', 640, 206, {
    show: pop(t, 1.3) * (1 - between(t, 2.7, 2.9)),
    back: ink.green,
  });
  label(c, 'duck', 640, 206, {
    show: pop(t, 3.8) * (1 - between(t, 5, 5.2)),
    back: ink.green,
  });
  label(c, 'a shoe comes low: step aside', 480, 206, {
    show: pop(t, 5.7) * (1 - between(t, 7.6, 7.8)),
    back: ink.orange,
  });
  stamp(c, 'tick', x, 252, pop(t, 7));
}

// ---- 6, 7 puddles

const PUDDLE: readonly Point[] = [
  [-60, 380],
  [120, 372],
  [300, 330],
  [470, 262],
  [640, 250],
  [800, 300],
  [1020, 318],
];
/** Paving, plants and the water between them; `way` is the middle of the water. */
function court(c: C, way: readonly Point[], t: number): void {
  wash(c, 0, 0, 960, 540, '#a58a72', '#94765e');
  c.strokeStyle = 'rgba(70,46,34,.35)';
  c.lineWidth = 2;
  c.beginPath();
  for (let row = 0; row < 19; row += 1)
    for (let i = -1; i < 17; i += 1) {
      const x = i * 62 + (row % 2) * 31,
        y = row * 30;
      c.moveTo(x, y);
      c.lineTo(x + 31, y + 8);
      c.lineTo(x + 62, y);
      c.moveTo(x + 31, y + 8);
      c.lineTo(x + 31, y + 30);
    }
  c.stroke();
  const wet = (w: number, color: string, dy = 0) => {
    c.beginPath();
    c.lineCap = 'round';
    c.lineJoin = 'round';
    for (let i = 0; i <= 40; i += 1) {
      const [x, y] = curveAt(way, i / 40);
      if (i) c.lineTo(x, y + dy);
      else c.moveTo(x, y + dy);
    }
    c.lineWidth = w;
    c.strokeStyle = color;
    c.stroke();
  };
  wet(216, 'rgba(60,40,34,.4)');
  wet(200, '#4f86a8');
  wet(176, '#5f9cbd');
  wet(120, '#74b0cf');
  for (let i = 0; i < 16; i += 1) {
    const [x, y] = curveAt(way, (i + 0.5) / 16),
      s = Math.sin(t * 1.3 + i * 2);
    oval(
      c,
      x + 30 * s,
      y - 60 + ((i * 47) % 120),
      26,
      3.4,
      'rgba(255,255,255,.34)',
    );
  }
}
function pots(c: C, list: readonly Point[]): void {
  for (const [x, y] of list) {
    shadow(c, x, y, 24, 7);
    shape(
      c,
      [
        [x - 20, y - 28],
        [x + 20, y - 28],
        [x + 14, y],
        [x - 14, y],
      ],
      '#c8673e',
      ink.dark,
      2.4,
    );
    for (const [a, b] of [
      [-14, -34],
      [0, -44],
      [14, -34],
      [-5, -32],
    ] as const) {
      circle(c, x + a, y + b, 11, '#4f8a4c');
      circle(c, x + a, y + b - 4, 6, '#d8372b');
    }
  }
}
/** A folded paper boat. */
function boat(
  c: C,
  x: number,
  y: number,
  color: string,
  t: number,
  s = 1,
  flag = false,
): void {
  oval(c, x, y + 15 * s, 44 * s, 10 * s, 'rgba(24,60,84,.35)');
  at(
    c,
    x,
    y + 1.6 * Math.sin(t * 3 + x),
    { size: s, turn: 3 * Math.sin(t * 2.2 + x * 0.1) },
    () => {
      if (flag) {
        line(c, 0, -30, 0, -62, ink.dark, 3);
        shape(
          c,
          [
            [1, -62],
            [24, -54],
            [1, -45],
          ],
          '#ff7a2e',
          ink.dark,
          2,
        );
      }
      shape(
        c,
        [
          [0, -38],
          [-19, 4],
          [19, 4],
        ],
        shade(color, -0.12),
        ink.dark,
        2.4,
      );
      shape(
        c,
        [
          [-44, -14],
          [-26, 16],
          [26, 16],
          [44, -14],
          [18, 3],
          [-18, 3],
        ],
        color,
        ink.dark,
        2.4,
      );
      line(c, 0, -34, 0, 3, clear(ink.dark, 0.4), 2);
    },
  );
}
/** The mouth is your mouse; it blows to `to` (degrees). */
function lips(
  c: C,
  x: number,
  y: number,
  to: number,
  blow: number,
  t: number,
): void {
  if (blow > 0)
    for (let i = 0; i < 3; i += 1)
      waves(
        c,
        x + Math.cos((to * Math.PI) / 180) * 16,
        y + Math.sin((to * Math.PI) / 180) * 16,
        t * 2 + i * 0.3,
        {
          to,
          r: 78,
          show: blow,
          wide: 34,
        },
      );
  at(c, x, y, { size: 1 + 0.08 * blow }, () => {
    c.beginPath();
    c.moveTo(-26, 0);
    c.quadraticCurveTo(-14, -18, -4, -13);
    c.quadraticCurveTo(0, -10, 4, -13);
    c.quadraticCurveTo(14, -18, 26, 0);
    c.quadraticCurveTo(0, 26, -26, 0);
    c.closePath();
    c.fillStyle = '#e2453c';
    c.fill();
    c.strokeStyle = ink.dark;
    c.lineWidth = 2.6;
    c.stroke();
    oval(c, 0, 1, 7 + 4 * blow, 3 + 5 * blow, '#5a1518');
  });
}
function stone(c: C, x: number, y: number, r: number): void {
  oval(c, x, y + r * 0.5, r * 1.2, r * 0.5, 'rgba(24,60,84,.35)');
  shape(
    c,
    [
      [x - r, y + r * 0.4],
      [x - r * 0.7, y - r * 0.4],
      [x, y - r * 0.7],
      [x + r * 0.8, y - r * 0.3],
      [x + r, y + r * 0.4],
    ],
    '#a39a92',
    ink.dark,
    2.4,
  );
}
function blowing(c: C, t: number): void {
  court(c, PUDDLE, t);
  pots(c, [
    [70, 120],
    [128, 108],
    [186, 98],
  ]);
  stone(c, 338, 262, 26);
  // First from below: it runs into the stone. Then from behind.
  const second = t > 3.6;
  const p: Point = second
    ? curveAt(
        PUDDLE,
        through(
          t,
          [
            [3.6, 0.3],
            [4.4, 0.3],
            [6.9, 0.78],
            [8, 0.82],
          ],
          ease.linear,
        ),
      )
    : walkThrough(t, [
        [1, 268, 346],
        [2.1, 306, 288],
        [2.5, 304, 292],
      ]);
  const [x, y] = p;
  boat(
    c,
    second ? lerp(304, x, between(t, 3.6, 4.2)) : x,
    second ? lerp(292, y, between(t, 3.6, 4.2)) : y,
    '#fffaf0',
    t,
    1.15,
    true,
  );
  const [ax, ay] = curveAt(
    PUDDLE,
    clamp(0.35 + (Math.max(0, t - 4.4) / 2.5) * 0.48),
  );
  const to = second ? (Math.atan2(ay - y, ax - x) * 180) / Math.PI : -56;
  const mouth: Point = second
    ? [
        x - Math.cos((to * Math.PI) / 180) * 96,
        y + 8 - Math.sin((to * Math.PI) / 180) * 96,
      ]
    : walkThrough(t, [
        [0.3, 150, 470],
        [0.9, 214, 436],
        [2.2, 244, 390],
      ]);
  const go = between(t, 3.2, 4.2),
    m: Point = second
      ? [lerp(244, mouth[0], go), lerp(390, mouth[1], go)]
      : mouth;
  const blow = second ? during(t, 4.4, 6.7) : during(t, 1, 2.1);
  if (second && t < 4.5) {
    path(
      c,
      [
        [x - 150, y + 30],
        [x - 100, y + 12],
      ],
      { color: ink.yellow, width: 4 },
    );
    ring(c, mouth[0], mouth[1], 34, t, { flat: 1, color: ink.yellow });
  }
  lips(c, m[0], m[1], to, blow, t);
  if (!second) burst(c, 322, 268, between(t, 2.05, 2.45), 50);
  stamp(c, 'cross', 440, 180, pop(t, 2.3) * (1 - between(t, 3.4, 3.6)));
  if (second && t > 4.6 && blow > 0.05)
    arrow(
      c,
      [x + 66, y - 8],
      [x + 150, y - 8 + 84 * Math.tan((clamp(to, -40, 40) * Math.PI) / 180)],
      {
        color: clear(ink.yellow, blow),
        width: 9,
      },
    );
  stamp(c, 'tick', 770, 160, pop(t, 6.8));
  mouse(c, 826, 438, {
    left: blow,
    size: 1.1,
    ...(t < 0.9 || (t > 3.2 && t < 4.3) ? { arrows: 'xy' as const } : {}),
  });
}

const RACE: readonly Point[] = [
  [-60, 330],
  [120, 320],
  [330, 280],
  [520, 300],
  [700, 270],
  [1020, 262],
];
const EMPTY = 3.1;
function racing(c: C, t: number): void {
  court(c, RACE, t);
  pots(c, [
    [60, 98],
    [118, 92],
    [318, 524],
    [376, 524],
  ]);
  // The drain, with the water that turns into it.
  at(c, 452, 372, {}, () => {
    oval(c, 0, 0, 50, 24, '#356684');
    for (let i = 0; i < 3; i += 1) {
      const k = loop(t * 0.8 + i / 3, 1);
      oval(
        c,
        0,
        0,
        50 * (1 - k) + 14,
        24 * (1 - k) + 7,
        undefined,
        `rgba(255,255,255,${0.6 * k})`,
        2.5,
      );
    }
    oval(c, 0, 0, 21, 10, '#1d2b3a', ink.dark, 2);
    for (const q of [-10, 0, 10]) line(c, q, -8, q, 8, '#8b93a7', 3);
  });
  // The frog hops between two leaves.
  const leaves: readonly Point[] = [
    [560, 218],
    [664, 336],
  ];
  for (const [x, y] of leaves) {
    oval(c, x, y, 36, 15, '#4c8f4a', ink.dark, 2.2);
    line(c, x, y, x + 32, y - 4, '#3a6f3b', 2);
  }
  const hop = (t % 4) / 2,
    k = between(hop % 1, 0.55, 0.95),
    back = hop >= 1,
    [fx, fy] = fly(k, leaves[back ? 1 : 0]!, leaves[back ? 0 : 1]!, 34);
  at(c, fx, fy - 9, { size: 1.15 }, () => {
    oval(c, 0, 0, 18, 12, '#6fc04f', ink.dark, 2.2);
    for (const s of [-1, 1]) {
      oval(c, s * 17, 7, 9, 5, '#5aa840', ink.dark, 2);
      circle(c, s * 8, -11, 6, '#8fd86a', ink.dark, 2);
      circle(c, s * 8, -11, 2.4, ink.dark);
    }
  });
  // String with small flags: the end.
  for (const y of [146, 392]) {
    shadow(c, 846, y + 4, 12, 4);
    line(c, 846, y, 846, y - 74, ink.dark, 10);
    line(c, 846, y, 846, y - 74, '#f2c23e', 6);
  }
  const string = (q: number): Point => [
    846 + 26 * Math.sin(q * Math.PI),
    lerp(76, 322, q),
  ];
  c.beginPath();
  for (let i = 0; i <= 14; i += 1) {
    const [x, y] = string(i / 14);
    if (i) c.lineTo(x, y);
    else c.moveTo(x, y);
  }
  c.strokeStyle = ink.white;
  c.lineWidth = 3;
  c.stroke();
  for (let i = 0; i < 9; i += 1) {
    const [x, y] = string((i + 0.5) / 9);
    shape(
      c,
      [
        [x, y - 9],
        [x, y + 9],
        [x + 20 + 3 * Math.sin(t * 5 + i), y + 4],
      ],
      ['#e0483c', '#ffc94a', '#3fae6a', '#2f66c8'][i % 4]!,
      ink.dark,
      1.6,
    );
  }
  label(c, 'FINISH', 846, 44, { back: ink.dark, color: ink.yellow, size: 24 });
  const mine: Point = walkThrough(
    t,
    [
      [0.6, 130, 316],
      [2.9, 350, 268],
      [3.4, 376, 268],
      [4.3, 392, 268],
      [4.6, 420, 266],
      [6.6, 760, 268],
      [7.3, 918, 262],
    ],
    ease.linear,
  );
  boat(
    c,
    lerp(40, 610, between(t, 0.4, 7.6, ease.linear)),
    212 + 8 * Math.sin(t),
    '#d8574a',
    t + 1,
    0.86,
  );
  boat(
    c,
    lerp(90, 540, between(t, 0.6, 7.6, ease.linear)),
    366 - 50 * between(t, 3, 6),
    '#e9a93a',
    t + 2,
    0.86,
  );
  boat(c, mine[0], mine[1], '#fffaf0', t, 1.1, true);
  const breath = through(
    t,
    [
      [0.6, 1],
      [EMPTY, 0],
      [4.4, 0.62],
      [5.9, 0.02 + 0.1],
      [6.9, 0.55],
    ],
    ease.linear,
  );
  const blow = Math.max(during(t, 0.6, EMPTY, 0.12), during(t, 4.4, 5.9, 0.12));
  if (mine[0] < 800) lips(c, mine[0] - 92, mine[1] + 12, -4, blow, t);
  meter(c, {
    x: 130,
    y: 470,
    w: 200,
    value: breath,
    color: breath < 0.3 ? ink.red : '#7fd0ee',
    words: 'breath',
  });
  mouse(c, 880, 470, { left: blow });
  label(c, 'Empty! Let go and breathe', 380, 160, {
    back: ink.red,
    show: pop(t, EMPTY) * (1 - between(t, 4.3, 4.5)),
  });
  label(c, 'the drain pulls', 452, 424, {
    back: '#35506a',
    show: pop(t, 4.5) * (1 - between(t, 5.9, 6.1)),
  });
  stamp(c, 'tick', 760, 150, pop(t, 7.2));
  if (t > 7.2) sparkle(c, 900, 240, 60, t);
  if (t < 0.6) pointer(c, mine[0], mine[1] - 76, t);
}

const tutorial: Tutorial = {
  id: 'societyweek',
  theme: { back: '#234a7a', main: '#d9594c', accent: '#ffc94a' },
  steps: [
    {
      title: 'Paper planes: fold',
      text: 'Take the orange ring, drag it to the green mark and let go. Six folds. The more exact, the better the plane flies.',
      seconds: 9,
      keys: [{ key: 'Drag', down: FOLDS }],
      draw: folding,
    },
    {
      title: 'Paper planes: throw',
      text: 'Aim with the mouse and hold the button. Let go when the power is in the green. Too strong, and the plane shakes and falls.',
      seconds: 8.4,
      keys: [{ key: 'Hold left mouse', down: HELD }],
      draw: throwing,
    },
    {
      title: 'Paper planes: fly far',
      text: 'Turn into the warm steam, it lifts you. W is nose down, S is nose up. The longest of three throws wins.',
      seconds: 8.4,
      keys: [
        { key: 'A / D', down: [[0.9, 2.2]] },
        { key: 'W', down: [[5, 5.5]] },
        { key: 'S', down: [[5.9, 6.9]] },
      ],
      draw: flying,
    },
    {
      title: 'Poems: the orange words',
      text: 'Press Space when the ball lands on an orange word, not before. Say most of them well and the hall calls "Wah wah!"',
      seconds: 7.4,
      keys: [
        {
          key: 'Space',
          down: [
            [EARLY, EARLY + 0.16],
            [BEATS[1], BEATS[1] + 0.16],
            [BEATS[2], BEATS[2] + 0.16],
            [BEATS[3], BEATS[3] + 0.16],
          ],
        },
      ],
      draw: poem,
    },
    {
      title: 'Poems: paper from the hall',
      text: 'A weak line brings paper balls. The red mark shows where one lands: step aside or duck. Under a shoe you cannot duck.',
      seconds: 8.2,
      keys: [
        {
          key: 'A / D',
          down: [
            [1.2, 1.8],
            [6, 6.55],
          ],
        },
        { key: 'S', down: [[3.7, 4.7]] },
      ],
      draw: dodge,
    },
    {
      title: 'Paper boats: blow from behind',
      text: 'The mouse is your mouth. Put it behind your white boat and hold the button: the boat goes away from your mouth.',
      seconds: 8,
      keys: [
        {
          key: 'Mouse',
          down: [
            [0.3, 0.9],
            [3.2, 4.2],
          ],
        },
        {
          key: 'Hold left mouse',
          down: [
            [1, 2.1],
            [4.4, 6.7],
          ],
        },
      ],
      draw: blowing,
    },
    {
      title: 'Paper boats: save your breath',
      text: 'One breath is short. Let go before it is empty. Keep away from the drain, the frog and stones. First under the flags wins.',
      seconds: 8.4,
      keys: [
        {
          key: 'Hold left mouse',
          down: [
            [0.6, EMPTY],
            [4.4, 5.9],
          ],
        },
      ],
      draw: racing,
    },
  ],
};
export default tutorial;
