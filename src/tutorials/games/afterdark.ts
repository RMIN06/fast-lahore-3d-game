import {
  at,
  beam,
  between,
  box,
  building,
  burst,
  change,
  cheer,
  circle,
  clear,
  confetti,
  countDots,
  during,
  ease,
  fingers,
  glow,
  hand,
  hills,
  ink,
  label,
  land,
  lerp,
  line,
  looks,
  loop,
  meter,
  oval,
  person,
  pop,
  poses,
  ring,
  shade,
  shadow,
  shake,
  shape,
  shoutOut,
  sky,
  sparkle,
  speech,
  spotlight,
  stamp,
  stand,
  steps,
  text,
  through,
  torch,
  tree,
  upper,
  walk,
  walkThrough,
  wash,
  waves,
} from '../kit';
import type { C, Point } from '../kit';
import type { Tutorial } from '../types';

// Campus after dark: four switch boxes, repaired by hand. The rules are those
// of src/minigames/world/night/jobs.ts: a cable goes to the clamp of its own
// colour, black fuses out and new ones in, a lever that creeps back, the cord
// of a generator. The boxes look like night/box.ts.

const PAINT = '#5f7a72',
  INSIDE = '#a5a394',
  IRON = '#26282c',
  BRASS = '#c79c48',
  GOLD = '#ffd98a';
const WIRE = {
  red: '#d8362a',
  blue: '#2f66d4',
  yellow: '#efbd22',
  green: '#2c9a4c',
} as const;
const GROUND = 474;
const holdsTorch = change(stand, { armR: [70, 6, 22] });

// ---- shared pictures

/** The campus at night; `lit` 0..1: its lamps. */
function campus(c: C, t: number, lit: number) {
  sky(c, 'night', t, 392);
  hills(c, 392, '#1d2952', 5, 50);
  land(c, 390, '#2c4a4a');
  building(c, 40, 404, 300, 200, {
    floors: 3,
    bays: 5,
    lit,
    color: '#7f7390',
  });
  building(c, 620, 404, 320, 170, {
    floors: 2,
    bays: 6,
    lit,
    color: '#776d8b',
  });
  if (lit > 0) {
    glow(c, 190, 320, 230, '#ffcf7a', 0.4 * lit);
    glow(c, 780, 330, 230, '#ffcf7a', 0.4 * lit);
  }
  c.fillStyle = '#4a5673';
  c.fillRect(0, 446, 960, 100);
  c.fillStyle = 'rgba(20,26,60,.35)';
  for (let i = 0; i < 12; i += 1) c.fillRect(i * 88 - 20, 446, 2.5, 100);
  for (const x of [440, 560]) lamp(c, x, 440, lit);
}
function lamp(c: C, x: number, y: number, lit: number) {
  line(c, x, y, x, y - 190, ink.dark, 9);
  line(c, x, y, x, y - 190, '#8a93ad', 4.5);
  if (lit > 0) {
    glow(c, x, y - 192, 120, '#ffe0a0', 0.75 * lit);
    oval(c, x, y + 8, 100, 16, clear('#ffe0a0', 0.32 * lit));
  }
  circle(c, x, y - 196, 14, lit > 0.5 ? '#fff3cf' : '#59627f', ink.dark, 3);
}
/** A switch box from the front, (x, y) on the ground. `open` 0..1, `on` its lamp. */
function cabinet(c: C, x: number, y: number, w: number, open = 0, on = false) {
  const h = w * 1.42;
  shadow(c, x, y, w * 0.7, w * 0.12);
  at(c, x, y, {}, () => {
    box(c, -w * 0.56, -w * 0.12, w * 1.12, w * 0.12, 3, '#7b7a74', ink.dark, 3);
    box(c, -w / 2, -h, w, h - w * 0.1, 5, INSIDE, ink.dark, 3);
    if (open > 0.1) {
      (['red', 'blue', 'yellow'] as const).forEach((k, i) =>
        line(
          c,
          (i - 1) * w * 0.2,
          -w * 0.2,
          (1 - i) * w * 0.14,
          -h * 0.55,
          WIRE[k],
          w * 0.05,
        ),
      );
      box(c, -w * 0.3, -h * 0.72, w * 0.6, w * 0.1, 3, IRON);
    }
    // The door turns to the left.
    const d = w * Math.cos(open * 1.9);
    shape(
      c,
      [
        [-w / 2, -h],
        [-w / 2 + d, -h - open * w * 0.06],
        [-w / 2 + d, -w * 0.1 + open * w * 0.06],
        [-w / 2, -w * 0.1],
      ],
      open > 0.8 ? shade(PAINT, -0.2) : PAINT,
      ink.dark,
      3,
    );
    if (open < 0.3) {
      shape(
        c,
        [
          [0, -h * 0.76],
          [w * 0.2, -h * 0.5],
          [-w * 0.2, -h * 0.5],
        ],
        '#f0b90c',
        ink.dark,
        3,
      );
      shape(
        c,
        [
          [w * 0.02, -h * 0.71],
          [-w * 0.06, -h * 0.6],
          [0, -h * 0.6],
          [-w * 0.03, -h * 0.52],
          [w * 0.06, -h * 0.63],
          [0, -h * 0.63],
        ],
        ink.dark,
      );
      box(c, w * 0.32, -h * 0.5, w * 0.07, w * 0.2, 3, '#9ba0a3', ink.dark, 2);
    }
    box(c, -w * 0.55, -h - w * 0.07, w * 1.1, w * 0.09, 4, PAINT, ink.dark, 3);
    glow(c, w * 0.34, -h - w * 0.1, w * 0.3, on ? '#39ff6a' : '#ff3a2a', 0.8);
    circle(
      c,
      w * 0.34,
      -h - w * 0.1,
      w * 0.05,
      on ? '#9dffb4' : '#ff8a7a',
      ink.dark,
      2,
    );
  });
}
/** Straight into an open box, as in the game. */
function openBox(c: C, volts = 0) {
  wash(c, 0, 0, 960, 540, '#0d1330', '#141c3c');
  box(c, 150, -30, 660, 600, 6, shade(PAINT, -0.35), ink.dark, 4);
  box(c, 206, -30, 548, 600, 3, INSIDE, ink.dark, 4);
  for (const x of [226, 734])
    for (const y of [22, 516]) circle(c, x, y, 6, '#7c7a6d', ink.dark, 2);
  // The needle: nothing comes through.
  box(c, 422, -8, 116, 72, 6, ink.dark);
  box(c, 430, -2, 100, 58, 4, '#efe9d6');
  for (let i = 0; i < 7; i += 1) {
    const a = ((-54 + i * 18) * Math.PI) / 180;
    line(
      c,
      480 + Math.sin(a) * 34,
      52 - Math.cos(a) * 34,
      480 + Math.sin(a) * 42,
      52 - Math.cos(a) * 42,
      i > 4 ? '#b02a20' : ink.dark,
      2.5,
    );
  }
  const n = ((-52 + 88 * volts) * Math.PI) / 180;
  line(c, 480, 52, 480 + Math.sin(n) * 40, 52 - Math.cos(n) * 40, '#b02a20', 3);
}
/** Your right hand from below; its finger tips are at (x, y). */
function reach(c: C, x: number, y: number, takes: number) {
  const size = 172,
    turn = 246,
    a = (turn * Math.PI) / 180,
    far = size * (0.9 - 0.12 * takes);
  hand(c, {
    x: x - Math.cos(a) * far,
    y: y - Math.sin(a) * far,
    size,
    turn,
    arm: 2.4,
    shape: takes > 0.5 ? fingers.pinch : fingers.rest,
  });
}
/** The golden ring of the game: E would take this. */
const goldRing = (c: C, x: number, y: number, t: number, show: number) => {
  if (show <= 0) return;
  circle(
    c,
    x,
    y,
    25 + 2 * Math.sin(t * 6),
    undefined,
    clear(ink.dark, 0.5 * show),
    9,
  );
  circle(c, x, y, 25 + 2 * Math.sin(t * 6), undefined, clear(GOLD, show), 5);
};

// ---- 1

const OPEN = 5.4;
function dark(c: C, t: number) {
  // One block after the other goes out.
  const lit = 1 - between(t, 0.8, 1.1);
  campus(c, t, lit);
  const x = through(
      t,
      [
        [3, 130],
        [5.1, 520],
      ],
      ease.linear,
    ),
    walks = t > 3 && t < 5.1,
    on = t > 2.3 || (t > 1.95 && t < 2.1);
  const open = between(t, OPEN + 0.1, OPEN + 0.9);
  cabinet(c, 720, 466, 126, open);
  tree(c, 905, 440, 250, { t, kind: 'tall', color: '#33594d' });
  spotlight(c, on ? x + 150 : 300, 340, on ? 330 : 240, 0.62 * (1 - lit));
  if (t > 2.6 && t < OPEN + 0.2) {
    glow(c, 720, 250, 90, GOLD, 0.5 + 0.2 * Math.sin(t * 5));
    ring(c, 720, 474, 96, t, { color: GOLD });
  }
  const j = person(c, {
    x,
    y: GROUND + 14,
    h: 220,
    look: looks.you,
    t,
    mood: t < 0.8 ? 'happy' : t < 2.3 ? 'oh' : 'plain',
    pose: walks
      ? upper(walk(steps(x - 130, 220)), holdsTorch)
      : t < 1.4
        ? stand
        : t > OPEN - 0.1 && t < OPEN + 0.9
          ? change(holdsTorch, { armL: [80, 4, 10], lean: 8 })
          : holdsTorch,
    inRight: t > 1.4 ? (h) => torch(h, 34) : undefined,
  });
  if (on)
    beam(c, j.right[0] + 22, j.right[1] + 4, 4, 420, { wide: 17, alpha: 0.62 });
  shoutOut(c, 'Light chali gayi!', 400, 110, during(t, 1, 2.8), GOLD, 54);
  // The sign at the top of the real screen.
  if (t > 2.9)
    at(c, 480, 62, { size: pop(t, 2.9) }, () => {
      box(c, -108, -24, 216, 48, 24, 'rgba(12,17,48,.92)', '#5b6796', 2);
      at(c, -80, 0, { turn: 90 }, () =>
        shape(
          c,
          [
            [0, -15],
            [11, 11],
            [0, 5],
            [-11, 11],
          ],
          '#ffc978',
        ),
      );
      text(
        c,
        `Box 1 · ${Math.round(20 - 18 * between(t, 3, 5.1, ease.linear))} m`,
        16,
        1,
        { size: 23, color: ink.white },
      );
    });
}

// ---- 2

const PRESS = [1.2, 2.5, 3.9, 5.1, 6, 6.9] as const;
const CLAMPS = [
  ['red', 'R', 340],
  ['blue', 'B', 480],
  ['yellow', 'Y', 620],
] as const;
const CLAMP = 196;
/** A cable from the floor of the box to its bare end. */
function cable(c: C, from: number, [x, y]: Point, color: string) {
  c.lineCap = 'round';
  for (const [w, k] of [
    [21, ink.dark],
    [15, color],
    [4, clear('#ffffff', 0.4)],
  ] as const) {
    c.beginPath();
    c.moveTo(from - (w === 4 ? 3 : 0), 560);
    c.bezierCurveTo(
      from,
      470,
      x - (w === 4 ? 3 : 0),
      y + 120,
      x - (w === 4 ? 3 : 0),
      y + 14,
    );
    c.lineWidth = w;
    c.strokeStyle = k;
    c.stroke();
  }
  line(c, x, y + 14, x, y - 8, ink.dark, 11);
  line(c, x, y + 12, x, y - 6, '#d9834a', 6.5);
}
function cables(c: C, t: number) {
  const [dx, dy] = shake(t, PRESS[1], 9);
  c.translate(dx, dy);
  openBox(c);
  box(c, 256, 134, 448, 66, 8, IRON, ink.dark, 3);
  for (const [k, letter, x] of CLAMPS) {
    line(c, x, 140, lerp(x, 480, 0.3), 60, ink.dark, 18);
    line(c, x, 140, lerp(x, 480, 0.3), 60, WIRE[k], 12);
    box(c, x - 21, 146, 42, 42, 5, BRASS, ink.dark, 2.5);
    circle(c, x, 160, 8, '#d8dce0', ink.dark, 2);
    line(c, x - 5, 160, x + 5, 160, ink.dark, 2.5);
    circle(c, x, CLAMP, 14, ink.dark, WIRE[k], 7);
    box(c, x - 24, 78, 48, 46, 5, '#f4f1e6', ink.dark, 2.5);
    text(c, letter, x, 102, { size: 34, color: WIRE[k], weight: 800 });
  }
  const homeRed: Point = [560, 392],
    homeBlue: Point = [390, 410],
    on = (x: number): Point => [x, CLAMP + 6];
  // The hand: to red, to the wrong clamp, back, to the right one, then blue.
  const [hx, hy] = walkThrough(t, [
    [0.4, 700, 470],
    [PRESS[0] - 0.1, homeRed[0], homeRed[1]],
    [PRESS[0] + 0.25, homeRed[0], homeRed[1]],
    [PRESS[1] - 0.1, 480, CLAMP + 6],
    [PRESS[1] + 0.1, 480, CLAMP + 6],
    [PRESS[1] + 0.6, 640, 360],
    [PRESS[2] - 0.1, homeRed[0], homeRed[1]],
    [PRESS[2] + 0.2, homeRed[0], homeRed[1]],
    [PRESS[3] - 0.1, 340, CLAMP + 6],
    [PRESS[3] + 0.15, 340, CLAMP + 6],
    [PRESS[4] - 0.1, homeBlue[0], homeBlue[1]],
    [PRESS[4] + 0.1, homeBlue[0], homeBlue[1]],
    [PRESS[5] - 0.1, 480, CLAMP + 6],
    [PRESS[5] + 0.15, 480, CLAMP + 6],
    [PRESS[5] + 0.8, 650, 420],
  ]);
  const inHand = (a: number, b: number) => t >= a && t < b;
  const back = between(t, PRESS[1], PRESS[1] + 0.45, ease.back);
  const red: Point =
    inHand(PRESS[0], PRESS[1]) || inHand(PRESS[2], PRESS[3])
      ? [hx, hy]
      : t >= PRESS[3]
        ? on(340)
        : t >= PRESS[1]
          ? [lerp(480, homeRed[0], back), lerp(CLAMP + 6, homeRed[1], back)]
          : homeRed;
  const blue: Point = inHand(PRESS[4], PRESS[5])
    ? [hx, hy]
    : t >= PRESS[5]
      ? on(480)
      : homeBlue;
  cable(c, 640, on(620), WIRE.yellow);
  cable(c, 390, blue, WIRE.blue);
  cable(c, 540, red, WIRE.red);
  const holding =
    inHand(PRESS[0], PRESS[1]) ||
    inHand(PRESS[2], PRESS[3]) ||
    inHand(PRESS[4], PRESS[5]);
  spotlight(c, lerp(480, hx, 0.4), lerp(250, hy, 0.4), 330, 0.72);
  // Where the red one belongs.
  if (inHand(PRESS[2], PRESS[3])) {
    goldRing(c, 340, CLAMP, t, 1);
  } else if (inHand(PRESS[4], PRESS[5])) goldRing(c, 480, CLAMP, t, 1);
  else if (!holding && t < PRESS[4])
    goldRing(
      c,
      hx,
      hy,
      t,
      during(t, 0.8, PRESS[4], 0.2) *
        (t > PRESS[1] && t < PRESS[2] - 0.4 ? 0 : 1),
    );
  reach(c, hx + 8, hy + (holding ? 44 : 22), holding ? 1 : 0);
  // Bzzt.
  const zap = between(t, PRESS[1], PRESS[1] + 0.5, ease.linear);
  burst(c, 480, CLAMP, zap, 110, '#bfe0ff');
  stamp(
    c,
    'cross',
    836,
    120,
    during(t, PRESS[1] + 0.1, PRESS[2] - 0.1, 0.2),
    46,
  );
  label(c, 'wrong colour', 836, 200, {
    show: during(t, PRESS[1] + 0.2, PRESS[2] - 0.1, 0.2),
    back: ink.red,
    size: 22,
  });
  stamp(c, 'tick', 836, 120, pop(t, PRESS[3] + 0.1), 46);
  label(c, 'red to red', 836, 200, {
    show: pop(t, PRESS[3] + 0.2) * (1 - between(t, PRESS[5], PRESS[5] + 0.1)),
    back: ink.green,
    size: 22,
  });
  label(c, 'blue to blue', 836, 200, {
    show: pop(t, PRESS[5] + 0.15),
    back: ink.green,
    size: 22,
  });
}

// ---- 3

const FUSE = [1.2, 2.4, 3.1, 4.4] as const;
const HOLDERS = [300, 420, 540, 660] as const,
  HOLDER = 196,
  TRAY = 430;
function fuse(c: C, x: number, y: number, burnt: boolean, turn = 0) {
  at(c, x, y, { turn }, () => {
    box(c, -15, -46, 30, 92, 7, burnt ? '#2b2622' : '#f4f0e6', ink.dark, 3);
    for (const s of [-1, 1])
      box(
        c,
        -18,
        s * 34 - 11,
        36,
        22,
        4,
        burnt ? '#6a5a48' : '#c9ccd0',
        ink.dark,
        3,
      );
    if (burnt) line(c, -5, -14, 5, 14, '#ff8a4a', 3);
    else box(c, -8, -16, 16, 32, 2, '#2f6fb0');
  });
}
function fuses(c: C, t: number) {
  openBox(c);
  box(c, 236, 112, 488, 168, 10, IRON, ink.dark, 3);
  for (const x of HOLDERS)
    for (const s of [-1, 1])
      box(c, x - 24, HOLDER + s * 52 - 13, 48, 26, 4, BRASS, ink.dark, 2.5);
  const [hx, hy] = walkThrough(t, [
    [0.4, 720, 470],
    [FUSE[0] - 0.1, 420, HOLDER],
    [FUSE[0] + 0.25, 420, HOLDER],
    [FUSE[1] - 0.15, 390, TRAY - 60],
    [FUSE[1] + 0.2, 390, TRAY - 60],
    [FUSE[2] - 0.1, 540, TRAY - 24],
    [FUSE[2] + 0.2, 540, TRAY - 24],
    [FUSE[3] - 0.1, 420, HOLDER],
    [FUSE[3] + 0.2, 420, HOLDER],
    [FUSE[3] + 0.9, 760, 460],
  ]);
  const holdsOld = t >= FUSE[0] && t < FUSE[1],
    holdsNew = t >= FUSE[2] && t < FUSE[3];
  // The other two go the same way, quicker.
  const later = [5.5, 6.1] as const;
  HOLDERS.forEach((x, i) => {
    const fresh = i === 0 || (i === 1 ? t >= FUSE[3] : t >= later[i - 2]!);
    if (i === 1 && t >= FUSE[0] && t < FUSE[3]) return;
    const size = i > 1 && fresh ? pop(t, later[i - 2]!) : 1;
    at(c, x, HOLDER, { size }, () => fuse(c, 0, 0, !fresh));
    if (!fresh && t < 5)
      glow(c, x, HOLDER, 60, '#ff5a2a', 0.22 + 0.14 * Math.sin(t * 5 + i));
    if (i > 1 && fresh) sparkle(c, x, HOLDER, 54, t);
  });
  // The tray with new ones.
  for (let i = 0; i < 3; i += 1) {
    const gone = i === 0 ? t >= FUSE[2] : t >= later[i - 1]!;
    if (!gone)
      fuse(c, 540 + i * 74 - (i ? 6 : 0), TRAY - 22, false, 82 + i * 8);
  }
  box(c, 300, TRAY, 400, 34, 6, '#9ba0a3', ink.dark, 3);
  box(c, 300, TRAY, 400, 9, 4, '#d3d7da');
  text(c, 'tray', 340, TRAY + 21, { size: 20 });
  // The burnt one falls away.
  const fall = between(t, FUSE[1], FUSE[1] + 0.7, ease.in);
  if (holdsOld) fuse(c, hx, hy, true, 6);
  else if (fall > 0 && fall < 1)
    fuse(c, 390 - 60 * fall, TRAY - 60 + 240 * fall, true, 6 - 150 * fall);
  if (holdsNew) fuse(c, hx, hy, false, 5);
  spotlight(c, lerp(480, hx, 0.3), lerp(270, hy, 0.3), 350, 0.7);
  if (t < FUSE[0]) goldRing(c, 420, HOLDER, t, between(t, 0.6, 0.9));
  if (holdsOld) goldRing(c, 390, TRAY - 4, t, 1);
  if (holdsNew) goldRing(c, 420, HOLDER, t, 1);
  reach(c, hx + 6, hy + 10, holdsOld || holdsNew ? 1 : 0);
  const say: readonly (readonly [number, number, string])[] = [
    [FUSE[0], FUSE[1], 'black: out'],
    [FUSE[1], FUSE[2], 'throw it away'],
    [FUSE[2], FUSE[3], 'take a new one'],
    [FUSE[3], 7.4, 'white: in'],
  ];
  for (const [a, b, w] of say)
    label(c, w, 846, 210, {
      show: pop(t, a) * (1 - between(t, b - 0.12, b)),
      back: w.startsWith('white') ? ink.green : '#5c6aa0',
      size: 22,
    });
  stamp(c, 'tick', 846, 124, pop(t, FUSE[3] + 0.1), 44);
}

// ---- 4

const EARLY = [0.9, 1.7] as const,
  LONG = [3.2, 5.5] as const;
function lever(c: C, t: number) {
  const [dx, dy] = shake(t, LONG[1], 10);
  c.translate(dx, dy);
  const lit = t > 6 ? 1 : t > 5.8 && t < 5.9 ? 0.7 : 0;
  campus(c, t, lit);
  const p = through(
    t,
    [
      [EARLY[0], 0],
      [EARLY[1], 0.36],
      [2.5, 0],
      [LONG[0], 0],
      [4, 0.36],
      // Rust holds it in the middle.
      [4.9, 0.58],
      [LONG[1], 1],
    ],
    ease.linear,
  );
  const pulls = (t > EARLY[0] && t < EARLY[1]) || (t > LONG[0] && t < LONG[1]),
    home = t >= LONG[1];
  // The box, big, with its lever at the side.
  at(c, 690, 520, {}, () => {
    shadow(c, 0, 0, 170, 20);
    box(c, -130, -330, 260, 330, 8, PAINT, ink.dark, 4);
    box(c, -146, -346, 292, 26, 6, shade(PAINT, 0.12), ink.dark, 4);
    box(c, -104, -296, 208, 270, 5, shade(PAINT, -0.12), ink.dark, 3);
    shape(
      c,
      [
        [0, -262],
        [56, -164],
        [-56, -164],
      ],
      '#f0b90c',
      ink.dark,
      4,
    );
    shape(
      c,
      [
        [8, -240],
        [-16, -202],
        [0, -202],
        [-8, -174],
        [18, -212],
        [2, -212],
      ],
      ink.dark,
    );
    glow(c, 96, -362, 60, home ? '#39ff6a' : '#ff3a2a', 0.85);
    circle(c, 96, -358, 13, home ? '#9dffb4' : '#ff8a7a', ink.dark, 3);
  });
  spotlight(c, 560, 330, 340, 0.55 * (1 - lit));
  const angle = ((-128 - 104 * p) * Math.PI) / 180,
    px = 556,
    py = 344,
    gx = px + Math.cos(angle) * 128,
    gy = py + Math.sin(angle) * 128;
  const strain = pulls ? Math.sin(t * 40) * 2.2 : 0;
  person(c, {
    x: 372,
    y: 520,
    h: 262,
    look: looks.you,
    t,
    mood: pulls
      ? 'angry'
      : home
        ? 'happy'
        : t > 1.7 && t < 2.8
          ? 'oh'
          : 'plain',
    pose: poses(p, [
      [0, change(stand, { lean: 8 })],
      [
        0.5,
        change(stand, {
          lean: 20,
          legR: [34, 6, 44],
          legL: [-20, 6, 30],
        }),
      ],
      [1, change(stand, { lean: 34, legR: [54, 6, 66], legL: [-10, 6, 56] })],
    ]),
    hands: { right: [gx + strain, gy], left: [gx + strain - 4, gy + 9] },
  });
  // Drawn over the hands' far side: arm and red handle.
  line(c, px, py, gx, gy, ink.dark, 19);
  line(c, px, py, gx, gy, '#9ba0a3', 12);
  circle(c, px, py, 19, '#6d7479', ink.dark, 4);
  circle(c, gx + strain, gy, 16, '#c8302a', ink.dark, 4);
  circle(c, gx + strain - 4, gy - 5, 4, 'rgba(255,255,255,.6)');
  meter(c, {
    x: 190,
    y: 132,
    w: 230,
    h: 26,
    value: p,
    color: home ? ink.green : ink.orange,
    words: home
      ? 'It is down!'
      : pulls
        ? 'keep holding'
        : t > 1.7 && t < 3
          ? 'it creeps back'
          : 'the big lever',
  });
  stamp(c, 'cross', 360, 132, during(t, 1.8, 3, 0.2), 34);
  stamp(c, 'tick', 360, 132, pop(t, LONG[1] + 0.1), 34);
  burst(c, gx, gy, between(t, LONG[1], LONG[1] + 0.45), 90);
  shoutOut(c, 'One!', 400, 226, during(t, 6.1, 7.8), GOLD, 78);
}

// ---- 5

const PULLS = [0.8, 2, 3.2, 4.4] as const,
  EACH = 0.62;
function generator(c: C, t: number) {
  const runs = t > PULLS[3] + 0.4;
  const [dx, dy] = shake(t, PULLS[3] + 0.4, 7, 0.8);
  c.translate(dx, dy);
  campus(c, t, 0);
  spotlight(c, 520, 350, 380, 0.5);
  const out = PULLS.reduce(
    (most, a) =>
      Math.max(
        most,
        Math.min(
          between(t, a, a + 0.38),
          1 - between(t, a + EACH, a + EACH + 0.35),
        ),
      ),
    0,
  );
  const wheel = through(
    t,
    [
      [PULLS[0], 0],
      [PULLS[0] + 0.4, 0.36],
      [PULLS[1], 0.32],
      [PULLS[1] + 0.4, 0.66],
      [PULLS[2], 0.62],
      [PULLS[2] + 0.4, 0.93],
      [PULLS[3], 0.89],
      [PULLS[3] + 0.4, 1],
    ],
    ease.linear,
  );
  const gx = 690,
    gy = 500,
    rattle = runs ? Math.sin(t * 60) * 2.4 : out * Math.sin(t * 50) * 1.2;
  // Puffs: every pull a little more.
  for (let i = 0; i < 14; i += 1) {
    const from = runs ? 0 : PULLS[1 + (i % 2)]! + 0.35,
      k = runs
        ? loop(t * 0.7 + i / 14, 1)
        : between(t, from + i * 0.03, from + 1 + i * 0.03, ease.linear);
    if (k <= 0 || k >= 1) continue;
    circle(
      c,
      gx + 128 + 60 * k + 18 * Math.sin(i * 2 + k * 3),
      gy - 170 - 130 * k,
      9 + 26 * k,
      `rgba(196,200,214,${0.5 * (1 - k)})`,
    );
  }
  at(c, gx, gy + rattle, {}, () => {
    shadow(c, 0, 4, 170, 20);
    for (const s of [-1, 1]) {
      line(c, s * 128, -4, s * 128, -178, ink.dark, 15);
      line(c, s * 128, -4, s * 128, -178, '#31363c', 8);
    }
    line(c, -128, -178, 128, -178, ink.dark, 15);
    line(c, -128, -178, 128, -178, '#31363c', 8);
    line(c, 112, -118, 128, -166, ink.dark, 20);
    line(c, 112, -118, 128, -166, '#8a8f94', 12);
    box(c, -112, -166, 224, 62, 12, '#c8302a', ink.dark, 4);
    box(c, -96, -158, 190, 12, 6, 'rgba(255,255,255,.35)');
    box(c, -20, -178, 40, 16, 5, ink.dark);
    box(c, -112, -104, 224, 92, 8, '#4a5056', ink.dark, 4);
    // The wheel with its cord.
    circle(c, -58, -58, 40, '#262b30', ink.dark, 4);
    at(c, -58, -58, { turn: runs ? t * 900 : out * 300 + wheel * 200 }, () => {
      for (let i = 0; i < 5; i += 1)
        at(c, 0, 0, { turn: i * 72 }, () => box(c, 8, -4, 26, 8, 3, '#9ba0a3'));
      circle(c, 0, 0, 10, '#d3d7da', ink.dark, 2.5);
    });
    for (let i = 0; i < 5; i += 1)
      line(c, 14 + i * 18, -84, 14 + i * 18, -34, '#20252a', 7);
    circle(c, 92, -30, 8, runs ? '#6dff93' : '#ff6a5a', ink.dark, 2.5);
    if (runs) glow(c, 92, -30, 40, '#39ff6a', 0.8);
  });
  const from: Point = [gx - 94, gy - 62],
    grip: Point = [
      lerp(from[0] - 34, from[0] - 214, out),
      lerp(from[1] - 12, from[1] - 120, out),
    ];
  line(c, from[0], from[1], grip[0], grip[1], ink.dark, 7);
  line(c, from[0], from[1], grip[0], grip[1], '#efe9d6', 3.5);
  person(c, {
    x: 420 - 24 * out,
    y: 512,
    h: 250,
    look: looks.you,
    t,
    turn: runs && t > PULLS[3] + 1.2 ? 40 : 0,
    mood: runs ? 'happy' : out > 0.2 ? 'angry' : 'plain',
    pose:
      runs && t > PULLS[3] + 1.2
        ? cheer
        : change(stand, {
            lean: lerp(46, -8, out),
            head: lerp(-16, 0, out),
            legR: [lerp(40, 20, out), 8, lerp(52, 14, out)],
            legL: [lerp(8, -14, out), 8, lerp(40, 20, out)],
          }),
    hands: runs && t > PULLS[3] + 1.2 ? {} : { right: grip },
  });
  if (!(runs && t > PULLS[3] + 1.2))
    box(c, grip[0] - 7, grip[1] - 17, 14, 34, 6, '#c8302a', ink.dark, 3);
  const held = PULLS.some((a) => t > a && t < a + EACH);
  label(
    c,
    runs ? 'It runs!' : held ? 'hold: pull' : 'let go: it runs back',
    480,
    70,
    {
      back: runs ? ink.green : held ? '#b85f12' : '#5c6aa0',
      size: 28,
      show: pop(t, 0.3),
    },
  );
  meter(c, {
    x: 800,
    y: 190,
    w: 210,
    value: wheel,
    color: runs ? ink.green : ink.orange,
    words: 'speed of the wheel',
  });
  stamp(c, 'tick', 610, 70, pop(t, PULLS[3] + 0.6), 34);
  if (runs)
    waves(c, gx, gy - 90, t, { to: 270, r: 130, color: GOLD, show: 0.7 });
}

// ---- 6

function fright(c: C, t: number) {
  const [dx, dy] = shake(t, 1.6, 12, 0.6);
  c.translate(dx, dy);
  const lit = between(t, 5.3, 5.6);
  campus(c, t, lit);
  cabinet(c, 160, 470, 120, 0, t > 5.2);
  const boo = between(t, 1.5, 1.75, ease.back),
    laughs = t > 3;
  spotlight(c, 520, 320, 330, 0.66 * (1 - lit));
  tree(c, 800, 452, 270, { t, color: mixNight(lit) });
  // A friend jumps out from behind the tree.
  if (boo > 0 || t > 1.5) {
    const j = person(c, {
      x: lerp(800, 640, boo),
      y: GROUND + 10,
      h: 216,
      look: looks.boy,
      turn: t > 5.5 ? 140 : 160,
      t: t + 1,
      mood: 'happy',
      pose: laughs
        ? t > 5.5
          ? change(cheer, { lift: 0.04 * Math.abs(Math.sin(t * 5)) })
          : change(stand, {
              lean: 34 + 5 * Math.sin(t * 16),
              armR: [30, 4, 76],
              armL: [26, 4, 80],
            })
        : change(stand, {
            lean: 14,
            armR: [104, 26, 58],
            armL: [86, 26, 66],
            legR: [24, 8, 20],
          }),
    });
    shoutOut(c, 'BHAOOO!', 640, 130, during(t, 1.6, 3), '#ffb39a', 70);
    speech(c, 'Your face, yaar!', j.head[0], j.head[1] - 12, {
      show: during(t, 3.3, 5.2),
      size: 26,
      aside: 60,
    });
  }
  const scared = during(t, 1.6, 3, 0.12);
  const me = person(c, {
    x: 420 - 34 * between(t, 1.6, 1.9, ease.out),
    y: GROUND + 14,
    h: 220,
    look: looks.you,
    t,
    turn: t > 5.5 ? 40 : 0,
    mood: scared > 0.2 ? 'oh' : t > 3 ? 'happy' : 'plain',
    pose:
      t > 5.5
        ? change(cheer, { lift: 0.04 * Math.abs(Math.sin(t * 5 + 1)) })
        : scared > 0
          ? change(stand, {
              lean: 2 - 20 * scared,
              armR: [lerp(70, 104, scared), 14, lerp(22, 70, scared)],
              armL: [100 * scared, 14, 70 * scared],
              legR: [26 * scared, 6, 20 * scared],
            })
          : holdsTorch,
    inRight: t < 5.4 ? (h) => torch(h, 34) : undefined,
  });
  if (t < 5.3)
    beam(c, me.right[0] + 16, me.right[1], scared > 0 ? -40 * scared : 4, 330, {
      wide: 17,
      alpha: 0.5,
    });
  if (t < 1.5)
    speech(c, '… who is there?', me.head[0], me.head[1] - 12, {
      show: during(t, 0.3, 1.5),
      size: 24,
    });
  if (t > 5) countDots(c, 480, 50, 4, 3 + between(t, 5.2, 5.5), GOLD);
  shoutOut(c, 'Light aa gayi!', 480, 128, pop(t, 5.7), GOLD, 62);
  confetti(c, t, 5.7);
  stamp(c, 'tick', 610, 50, pop(t, 5.9), 28);
}
const mixNight = (lit: number) => (lit > 0.5 ? '#4b7d5e' : '#33594d');

const tutorial: Tutorial = {
  id: 'afterdark',
  theme: { back: '#141b3f', main: PAINT, accent: GOLD },
  steps: [
    {
      title: 'Bring the light back',
      text: 'All lamps are out. Four switch boxes have to be repaired. Follow the arrow to the box, stand before it and press E.',
      seconds: 7.4,
      keys: [
        { key: 'WASD', down: [[3, 5.1]] },
        { key: 'E', down: [[OPEN, OPEN + 0.3]] },
      ],
      draw: dark,
    },
    {
      title: 'Red to red, blue to blue',
      text: 'The mouse moves your hand. E takes a cable, E puts it into the clamp of the same colour. A wrong colour only makes a spark.',
      seconds: 8,
      keys: [
        {
          key: 'Mouse',
          down: [
            [0.4, 1.1],
            [1.5, 2.4],
            [3.1, 3.8],
            [4.1, 5],
            [5.3, 5.9],
            [6.1, 6.8],
          ],
        },
        { key: 'E', down: PRESS.map((p) => [p, p + 0.2] as const) },
      ],
      draw: cables,
    },
    {
      title: 'Black fuses out, new ones in',
      text: 'E pulls a black fuse out. Throw it away at the tray, take a new one there and put it in. Leave the white ones alone.',
      seconds: 7.6,
      keys: [
        {
          key: 'Mouse',
          down: [
            [0.4, 1.1],
            [1.5, 2.2],
            [2.6, 3],
            [3.3, 4.3],
          ],
        },
        { key: 'E', down: FUSE.map((p) => [p, p + 0.2] as const) },
      ],
      draw: fuses,
    },
    {
      title: 'Hold E at the big lever',
      text: 'Keep E down until the lever falls into its place. Let go too early and it creeps back up. Then the lamps come on.',
      seconds: 8,
      keys: [{ key: 'Hold E', down: [EARLY, LONG] }],
      draw: lever,
    },
    {
      title: 'Start the generator',
      text: 'At the last box: hold E to pull the cord right out, let go until it is back, and pull again. Go on until it runs.',
      seconds: 7.5,
      keys: [{ key: 'Hold E', down: PULLS.map((a) => [a, a + EACH] as const) }],
      draw: generator,
    },
    {
      title: 'Nobody can hurt you',
      text: 'It is dark, and somebody may jump out and shout. It is only fun. With four boxes repaired the campus shines and you win.',
      seconds: 8.4,
      draw: fright,
    },
  ],
};
export default tutorial;
