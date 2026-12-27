import {
  at,
  between,
  box,
  burst,
  change,
  cheer,
  circle,
  clamp,
  clear,
  computer,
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
  lookAt,
  looks,
  mouse,
  oval,
  paper,
  person,
  pointer,
  pop,
  room,
  shade,
  shadow,
  shake,
  shape,
  shoutOut,
  speech,
  stamp,
  stand,
  steps,
  table,
  text,
  through,
  timer,
  walk,
  wash,
} from '../kit';
import type { C, Fingers, Point } from '../kit';
import type { Tutorial } from '../types';

// Final-year project demo: the switch first, then five repairs with the held
// mouse button, then the switch again. Verbs, marks and times are those of
// src/stories/fypdemo/rules.ts; the machine is "Chai Kab?", as it stands there.

const RED = '#d3261f',
  BLUE = '#1f6d8c',
  STEEL = '#b9bec9';
/** The table top of the game (m: right, up, towards you) on the stage. */
const P = (x: number, y: number, z = 0): Point => [
  480 + (x - 0.22) * 640,
  440 - y * 640 + z * 300,
];
const SWITCH: Point = [728, 452],
  SOCKET: Point = [797, 456],
  PLUG: Point = [566, 506],
  SCREW = P(0.13, 0.475),
  VALVE = P(0.13, 0.2),
  LID = P(-0.24, 0.327),
  CRACK: readonly [Point, Point] = [P(-0.13, 0.462), P(0.02, 0.482)];

interface State {
  on?: boolean;
  /** Where the plug is; `in` it sits in its socket. */
  plug?: Point | 'in';
  /** 0..1: tape over the crack. */
  tape?: number;
  /** Turns of the screw, 2.5 are enough. */
  screw?: number;
  /** Degrees between the valve and its green mark. */
  valve?: number;
  /** 0..1: the lid is pressed down; 1 it sits. */
  lid?: number;
  /** 0..1 for each of the six glasses. */
  full?: number;
}
const BROKEN: Required<State> = {
  on: false,
  plug: PLUG,
  tape: 0,
  screw: 0,
  valve: 126,
  lid: 0,
  full: 0,
};
const WHOLE: State = { plug: 'in', tape: 1, screw: 2.5, valve: 0, lid: 1 };

function chaiGlass(c: C, x: number, y: number, h: number, level: number) {
  const w = h * 0.3;
  oval(c, x, y, w * 1.05, w * 0.3, 'rgba(16,20,48,.18)');
  const side = (k: number) => w * lerp(0.72, 1, k);
  if (level > 0.02) {
    const top = level * 0.8;
    shape(
      c,
      [
        [x - side(0), y - 3],
        [x + side(0), y - 3],
        [x + side(top), y - h * top],
        [x - side(top), y - h * top],
      ],
      '#c07a40',
    );
    oval(c, x, y - h * top, side(top), side(top) * 0.25, '#dc9c60');
  }
  shape(
    c,
    [
      [x - side(0), y],
      [x + side(0), y],
      [x + side(1), y - h],
      [x - side(1), y - h],
    ],
    'rgba(235,248,255,.3)',
    clear(ink.dark, 0.75),
    2,
  );
  line(c, x - w * 0.55, y - h * 0.2, x - w * 0.66, y - h * 0.85, '#ffffffb0');
}

/** The hall behind the table, and the table itself up to your side of it. */
function bench(c: C) {
  room(c, { wall: '#ddd5c2', tiles: '#a9a294', floor: 262, window: true });
}
function top(c: C) {
  shape(
    c,
    [
      [56, 336],
      [904, 336],
      [1010, 540],
      [-50, 540],
    ],
    '#d9c39a',
    ink.dark,
    3,
  );
  shape(
    c,
    [
      [60, 339],
      [900, 339],
      [903, 346],
      [57, 346],
    ],
    '#ecdcb8',
  );
  c.strokeStyle = 'rgba(120,88,48,.2)';
  c.lineWidth = 2;
  c.beginPath();
  for (const [x, y, w] of [
    [120, 372, 210],
    [560, 384, 260],
    [90, 474, 170],
    [320, 520, 300],
    [700, 514, 190],
  ] as const) {
    c.moveTo(x, y);
    c.lineTo(x + w, y);
  }
  c.stroke();
}

function hose(c: C, tape: number, t: number) {
  const way = () => {
    c.beginPath();
    c.moveTo(...P(-0.17, 0.3));
    c.bezierCurveTo(...P(-0.22, 0.44), ...P(-0.17, 0.455), ...P(-0.12, 0.463));
    c.lineTo(...P(0.09, 0.492));
  };
  c.lineCap = 'round';
  for (const [w, color] of [
    [21, ink.dark],
    [16, '#ece7d8'],
    [5, '#fffdf4'],
  ] as const) {
    way();
    c.lineWidth = w;
    c.strokeStyle = color;
    c.stroke();
  }
  const [[ax, ay], [bx, by]] = CRACK;
  c.beginPath();
  for (let i = 0; i <= 8; i += 1)
    c.lineTo(lerp(ax, bx, i / 8), lerp(ay, by, i / 8) + (i % 2 ? 4.5 : -3.5));
  c.lineWidth = 4;
  c.strokeStyle = '#3a1712';
  c.stroke();
  if (tape < 0.05)
    // It leaks.
    for (const s of [0, 0.5]) {
      const k = ((t * 0.9 + s) % 1) ** 2;
      oval(c, lerp(ax, bx, 0.3 + s * 0.6), ay + 12 + k * 60, 3, 5, '#b8703a');
    }
  if (tape > 0)
    at(
      c,
      ax - 6,
      ay + 1,
      { turn: (Math.atan2(by - ay, bx - ax) * 180) / Math.PI },
      () => {
        const w = (Math.hypot(bx - ax, by - ay) + 14) * tape;
        box(c, 0, -13, w, 26, 2, '#e0a91f', ink.dark, 2);
        box(c, 2, -9, Math.max(0, w - 4), 5, 2, '#f6cf62');
      },
    );
}

function kettle(c: C, lid: number, t: number) {
  const [x, y] = P(-0.24, 0);
  shadow(c, x, y + 4, 92, 15);
  box(c, x - 68, y - 34, 136, 36, 9, '#363b48', ink.dark, 2.6);
  box(c, x - 60, y - 30, 120, 6, 3, '#566077');
  const [, low] = P(0, 0.055),
    [, high] = P(0, 0.31);
  const pot = () => {
    c.beginPath();
    c.moveTo(x - 54, low);
    c.quadraticCurveTo(x - 96, low - 70, x - 40, high + 14);
    c.lineTo(x - 36, high);
    c.lineTo(x + 36, high);
    c.lineTo(x + 40, high + 14);
    c.quadraticCurveTo(x + 96, low - 70, x + 54, low);
    c.closePath();
  };
  pot();
  c.fillStyle = '#e8f4f6';
  c.fill();
  c.save();
  pot();
  c.clip();
  wash(c, x - 90, low - 92, 180, 96, '#cf8648', '#9c5424');
  oval(c, x, low - 92, 76, 8, '#e3a468');
  for (let i = 0; i < 5; i += 1) {
    const k = (t * 0.6 + i * 0.23) % 1;
    circle(c, x - 40 + i * 19, low - 6 - k * 78, 3, 'rgba(255,226,180,.6)');
  }
  c.restore();
  pot();
  c.lineWidth = 3;
  c.strokeStyle = ink.dark;
  c.stroke();
  c.beginPath();
  c.moveTo(x - 60, low - 30);
  c.quadraticCurveTo(x - 66, low - 84, x - 34, high + 30);
  c.lineWidth = 6;
  c.strokeStyle = 'rgba(255,255,255,.65)';
  c.stroke();
  // The lid hangs beside its place until it is pressed home.
  const [lx, ly] = LID;
  at(
    c,
    lx + 20 * (1 - lid),
    ly - 28 * (1 - lid) - 1,
    { turn: 15 * (1 - lid) },
    () => {
      box(c, -42, -5, 84, 14, 5, '#c33a2c', ink.dark, 2.6);
      box(c, -34, -3, 60, 4, 2, '#ee7f6e');
      box(c, -10, -20, 20, 16, 6, '#363b48', ink.dark, 2.4);
    },
  );
}

function tower(c: C, screw: number, valve: number, on: boolean) {
  const [x, y] = P(0.13, 0);
  shadow(c, x, y + 4, 64, 11);
  box(c, x - 52, y - 12, 104, 14, 5, '#363b48', ink.dark, 2.6);
  box(
    c,
    x - 9,
    P(0, 0.45)[1],
    18,
    y - P(0, 0.45)[1] - 8,
    4,
    STEEL,
    ink.dark,
    2.6,
  );
  // Its middle with the valve.
  const [vx, vy] = VALVE;
  box(c, x - 56, vy - 56, 112, 112, 13, BLUE, ink.dark, 3);
  box(c, x - 49, vy - 50, 98, 8, 4, shade(BLUE, 0.3));
  circle(c, x + 43, vy + 43, 6, on ? '#3dff86' : '#5b1a16', ink.dark, 2);
  circle(c, vx, vy, 41, '#f6f1e2', ink.dark, 2.4);
  c.lineWidth = 6;
  c.beginPath();
  c.arc(vx, vy, 34, 0, Math.PI * 2);
  c.strokeStyle = RED;
  c.stroke();
  c.lineWidth = 11;
  c.beginPath();
  c.arc(vx, vy, 34, -Math.PI / 2 - 0.3, -Math.PI / 2 + 0.3);
  c.strokeStyle = '#1fae52';
  c.stroke();
  at(c, vx, vy, { turn: valve }, () => {
    circle(c, 0, 0, 24, '#c33a2c', ink.dark, 2.4);
    box(c, -7, -26, 14, 52, 5, '#e05a48', ink.dark, 2.2);
    box(c, -2.5, -22, 5, 18, 2, '#ffffff');
  });
  // The head: it hangs until its screw sits.
  const [sx, sy] = SCREW,
    loose = 1 - clamp(screw / 2.5);
  at(c, sx, sy, { turn: loose * 9 }, () => {
    c.beginPath();
    c.moveTo(38, -8);
    c.quadraticCurveTo(66, -10, 70, 20);
    c.lineCap = 'round';
    c.lineWidth = 19;
    c.strokeStyle = ink.dark;
    c.stroke();
    c.lineWidth = 13;
    c.strokeStyle = STEEL;
    c.stroke();
    box(c, -42, -32, 84, 60, 12, BLUE, ink.dark, 3);
    box(c, -35, -27, 70, 7, 3, shade(BLUE, 0.3));
    at(c, 0, 0, { turn: screw * 360 }, () => {
      circle(c, 0, 0, 15, '#d5d9e2', ink.dark, 2.4);
      line(c, -9, 0, 9, 0, '#33373d', 4.5);
    });
  });
}

function strip(c: C, on: boolean) {
  line(c, 890, 462, 990, 474, ink.dark, 13);
  line(c, 890, 462, 990, 474, '#efece4', 8);
  box(c, 688, 432, 214, 54, 11, 'rgba(16,20,48,.2)');
  box(c, 688, 426, 214, 54, 11, '#f4f0e6', ink.dark, 3);
  if (on) glow(c, ...SWITCH, 74, '#ff3a22', 0.75);
  box(c, 704, 434, 50, 36, 7, on ? '#ff4a35' : '#8d211a', ink.dark, 2.6);
  text(c, on ? 'ON' : 'OFF', 729, 453, { size: 19, color: ink.white });
  for (const x of [SOCKET[0], 859]) {
    circle(c, x, SOCKET[1] - 3, 19, '#dcd7ca', shade('#dcd7ca', -0.4), 2.2);
    for (const s of [-6, 6]) circle(c, x + s, SOCKET[1] - 3, 3.4, '#23252d');
  }
}
function lead(c: C, plug: Point | 'in') {
  const inside = plug === 'in';
  const [x, y] = inside ? ([SOCKET[0], SOCKET[1] - 12] as Point) : plug;
  const way = () => {
    c.beginPath();
    c.moveTo(438, 436);
    c.bezierCurveTo(500, 500, x - 90, inside ? 360 : y + 26, x - 4, y - 10);
  };
  c.lineCap = 'round';
  way();
  c.lineWidth = 9;
  c.strokeStyle = ink.dark;
  c.stroke();
  way();
  c.lineWidth = 5;
  c.strokeStyle = '#4b5166';
  c.stroke();
  at(c, x, y, { turn: inside ? 0 : -8 }, () => {
    if (!inside)
      for (const s of [-6, 6])
        box(c, s - 2.5, 10, 5, 16, 2, '#e2bd5c', ink.dark, 1.8);
    box(c, -17, -18, 34, 30, 7, '#3b4152', ink.dark, 2.6);
    box(c, -12, -14, 24, 5, 2.5, '#6b748c');
  });
}
function machine(c: C, t: number, some: State = {}) {
  const s = { ...BROKEN, ...some };
  for (let i = 0; i < 6; i += 1) {
    const [x, y] = P(0.27 + i * 0.093, 0, -0.12);
    chaiGlass(c, x, y, 50, clamp(s.full * 6 - i));
  }
  kettle(c, s.lid, t);
  tower(c, s.screw, s.valve, s.on);
  hose(c, s.tape, t);
  strip(c, s.on);
  lead(c, s.plug);
}
/** What is broken, as in the game: a red arrow that hops. */
function arrows(c: C, t: number, which: string) {
  const all: Record<string, Point> = {
    plug: [PLUG[0], PLUG[1] - 22],
    tape: [P(-0.06, 0)[0], CRACK[0][1] - 14],
    screw: [SCREW[0], SCREW[1] - 34],
    valve: [VALVE[0] + 4, VALVE[1] - 44],
    lid: [LID[0] + 20, LID[1] - 50],
  };
  for (const id of which.split(' ')) {
    const p = all[id];
    if (p) pointer(c, p[0], p[1], t + p[0], '#ee3b2f', 1.05);
  }
}

/** Your hand; its tip (or what it holds) is at x, y. */
function reach(
  c: C,
  [x, y]: Point,
  how: { shape?: Fingers; turn?: number; size?: number; arm?: number } = {},
) {
  const { shape: f = fingers.pinch, turn = 248, size = 122, arm = 2.4 } = how;
  const [lx, ly] = f === fingers.point ? [0.97, 0.08] : [0.74, -0.04];
  const a = (turn * Math.PI) / 180,
    u = lx * size,
    v = ly * size;
  hand(c, {
    x: x - u * Math.cos(a) + v * Math.sin(a),
    y: y - u * Math.sin(a) - v * Math.cos(a),
    size,
    turn,
    shape: f,
    arm,
  });
}

/** What the screen of the game says: repaired, and when the judges are here. */
function signs(c: C, done: number, left: number, bump = 0, on = false) {
  at(c, 104, 44, { size: 1 + bump * 0.12 }, () =>
    label(c, `Repaired: ${done} of 5`, 0, 0, { size: 21 }),
  );
  label(c, `Power: ${on ? 'On' : 'Off'}`, 262, 44, {
    size: 21,
    back: on ? ink.red : ink.dark,
  });
  timer(c, 392, 44, 21, left / 74, left < 25 ? ink.red : ink.yellow);
  label(c, `Judges: ${Math.ceil(left)}`, 476, 44, { size: 21 });
}
/** The camera leans in to what the hand does. */
const near = (
  c: C,
  k: number,
  [x, y]: Point,
  zoom: number,
  draw: () => void,
) => {
  // Never past the edge of the stage.
  const z = lerp(1, zoom, k),
    w = 480 / z,
    h = 270 / z;
  lookAt(
    c,
    clamp(lerp(480, x, k), w, 960 - w),
    clamp(lerp(270, y, k), h, 540 - h),
    z,
    draw,
  );
};

// ---- 1

const JUDGES = [
  { ...looks.teacherWoman, glasses: false },
  { ...looks.teacher, top: '#f4f1ea', vest: '#c9c3b4' },
  { ...looks.girlTwo, top: '#2f9e7a', scarf: '#f3eee4' },
] as const;
const board3 = (c: C, x: number, color: string, words: string) => {
  box(c, x - 62, 128, 124, 150, 4, '#fbf8ef', ink.dark, 2.6);
  box(c, x - 62, 128, 124, 34, 4, color, ink.dark, 2.6);
  text(c, words, x, 146, { size: 19, color: ink.white });
  for (let i = 0; i < 4; i += 1)
    box(c, x - 48, 176 + i * 14, i === 3 ? 60 : 96, 5, 2, '#c9c3b4');
  line(c, x - 46, 264, x - 10, 248, color, 5);
  line(c, x - 10, 248, x + 46, 236, color, 5);
};
/** The three judges: at the far table, at the other one, then with you. */
function visitors(c: C, t: number) {
  // They come nearer: the far table, the other one, you.
  const goal = through(
    t,
    [
      [0, 712],
      [1.5, 712],
      [3.1, 238],
      [4.5, 238],
      [5.4, 190],
    ],
    ease.linear,
  );
  const goes = (t > 1.5 && t < 3.1) || (t > 4.5 && t < 5.4);
  const front = between(t, 4.5, 5.4, ease.linear);
  JUDGES.forEach((look, i) => {
    const x = goal - i * (62 + 2 * front),
      h = lerp(150, 176, front),
      left = t > 1.5 && t < 3.1;
    person(c, {
      x,
      y: lerp(452, 512, front) + (i % 2) * 5,
      h,
      look,
      turn: goes ? (left ? 180 : 20) : t < 1.5 ? 320 : front < 1 ? 220 : 345,
      pose: goes
        ? walk(steps(x - 238, h))
        : i
          ? stand
          : change(stand, { armR: [40, 4, 84] }),
      t: t + i,
      ...(i === 0
        ? {
            inRight: (g: C) =>
              paper(g, 8, -4, 24, { color: '#e2b98a', lines: 3, turn: -60 }),
          }
        : {}),
    });
  });
}
function hall(c: C, t: number) {
  room(c, { wall: '#ddd5c2', tiles: '#a9a294', floor: 318 });
  for (const x of [90, 330, 630, 870])
    box(c, x - 46, 14, 92, 13, 3, '#fffdf0', '#c8c0aa', 2);
  board3(c, 140, '#8a3b2c', 'Books');
  board3(c, 480, '#1b6f8a', 'Chai Kab?');
  board3(c, 820, '#3f7a45', 'Cooler');
  // The neighbours.
  for (const [x, a, b] of [
    [140, looks.boyThree, looks.boy],
    [820, looks.girlThree, looks.girlTwo],
  ] as const) {
    person(c, { x: x - 50, y: 392, h: 146, look: a, turn: 80, t: t + x });
    person(c, { x: x + 52, y: 392, h: 146, look: b, turn: 100, t: t + x + 1 });
    table(c, x, 412, 176, 62, x < 400 ? '#a8563f' : '#5c9560');
  }
  computer(c, 122, 348, 62);
  for (let i = 0; i < 4; i += 1)
    box(
      c,
      164 + i * 12,
      312 + (i % 2) * 4,
      11,
      34 - (i % 2) * 4,
      2,
      [ink.red, ink.teal, ink.yellow, ink.purple][i],
      ink.dark,
      1.8,
    );
  box(c, 796, 296, 48, 50, 6, '#dfe6ea', ink.dark, 2.4);
  oval(c, 820, 290, 19, 12, '#7fc4e2', ink.dark, 2.4);
  const back = t < 4.5;
  if (back) visitors(c, t);
  // Your table with the machine; two friends and you behind it.
  const worry = change(stand, { armR: [116, 24, 116], armL: [112, 24, 118] });
  person(c, {
    x: 286,
    y: 470,
    h: 200,
    look: looks.boyTwo,
    turn: 62,
    t,
    mood: 'oh',
    pose: worry,
  });
  person(c, {
    x: 742,
    y: 470,
    h: 194,
    look: looks.girl,
    turn: 116,
    t: t + 1,
    mood: 'oh',
    pose: worry,
  });
  person(c, {
    x: 560,
    y: 474,
    h: 210,
    look: looks.you,
    turn: 90,
    t: t + 2,
    mood: t > 5.6 ? 'oh' : 'plain',
  });
  table(c, 482, 520, 404, 92, '#2f86a3');
  at(c, 482, 424, { size: 0.45 }, () => {
    c.translate(-486, -452);
    machine(c, t, {});
  });
  const five: Point[] = [
    [518, 440],
    [404, 294],
    [454, 276],
    [456, 336],
    [352, 306],
  ];
  five.forEach(([x, y], i) => {
    const show = pop(t, 0.7 + i * 0.22);
    pointer(c, x, y, t + i, '#ee3b2f', show * 0.95);
  });
  if (!back) visitors(c, t);
  const left = through(
    t,
    [
      [0, 74],
      [5.4, 0],
    ],
    ease.linear,
  );
  timer(c, 412, 62, 30, left / 74, left < 25 ? ink.red : ink.yellow);
  label(
    c,
    left > 0 ? `Judges: ${Math.ceil(left)}` : 'They are here!',
    left > 0 ? 514 : 540,
    62,
    {
      size: 25,
      back: left < 25 ? ink.red : ink.dark,
    },
  );
  if (t < 4.4)
    speech(c, 'It worked at home!', 704, 262, {
      show: during(t, 0.3, 2.7, 0.3),
      aside: 26,
    });
}

// ---- 2

const TOUCH = 1.35,
  FLIP = 4.35;
function power(c: C, t: number) {
  const on = t < FLIP;
  const [dx, dy] = shake(t, TOUCH, 9, 0.5);
  c.translate(dx, dy);
  const go = between(t, 2.9, 3.9);
  near(c, 0.75 + 0.25 * go, [lerp(560, 660, go), 390], 1.42, () => {
    bench(c);
    top(c);
    machine(c, t, { on });
    if (t < 2.9) arrows(c, t, 'plug');
    if (t > 2.6 && t < FLIP)
      pointer(c, SWITCH[0], SWITCH[1] - 24, t, '#ee3b2f', pop(t, 2.6) * 1.35);
    if (t > FLIP + 0.7) arrows(c, t, 'plug valve');
    // First the plug, with the power on: a spark.
    const s = between(t, TOUCH, TOUCH + 0.5);
    burst(c, PLUG[0], PLUG[1] - 14, s, 84, '#ffe27a');
    burst(
      c,
      PLUG[0],
      PLUG[1] - 14,
      between(t, TOUCH + 0.1, TOUCH + 0.5),
      50,
      '#ffffff',
    );
    const p: Point =
      t < 2.6
        ? [
            through(t, [
              [0.2, 660],
              [TOUCH - 0.1, PLUG[0] + 2],
              [TOUCH + 0.05, PLUG[0] + 2],
              [TOUCH + 0.22, 632],
              [2.6, 640],
            ]),
            through(t, [
              [0.2, 520],
              [TOUCH - 0.1, PLUG[1] - 8],
              [TOUCH + 0.05, PLUG[1] - 8],
              [TOUCH + 0.22, 452],
              [2.6, 500],
            ]),
          ]
        : [
            through(t, [
              [2.9, 640],
              [4.1, SWITCH[0] - 8],
              [5, SWITCH[0] - 8],
              [6, 690],
            ]),
            through(t, [
              [2.9, 500],
              [4.1, 470],
              [FLIP - 0.1, 470],
              [FLIP, 459],
              [FLIP + 0.2, 470],
              [5, 474],
              [6, 520],
            ]),
          ];
    reach(c, p, { shape: fingers.point, turn: 250, size: 116 });
  });
  const lost = between(t, TOUCH + 0.2, TOUCH + 0.7);
  signs(c, 0, 64 - t - 6 * lost, 0, on);
  if (t > TOUCH + 0.2 && t < 3)
    text(c, '-6 s', 476, 88, {
      size: 30,
      color: '#ff8a75',
      edge: ink.dark,
    });
  stamp(
    c,
    'cross',
    372,
    420,
    pop(t, TOUCH + 0.15) * (1 - between(t, 2.6, 2.8)),
    44,
  );
  stamp(c, 'tick', 760, 170, pop(t, FLIP + 0.25), 40);
}

// ---- 3

const PULL = [0.7, 2.4] as const,
  TAPE = [4.1, 5.9] as const;
function drag(c: C, t: number) {
  const k = between(t, PULL[0] + 0.15, PULL[1] - 0.15);
  const second = between(t, 2.9, 3.6);
  const plug: Point = [
    lerp(PLUG[0], SOCKET[0], k),
    lerp(PLUG[1], SOCKET[1] - 30, k) - 34 * Math.sin(k * Math.PI),
  ];
  const done = t > PULL[1] - 0.12;
  const tape = between(t, TAPE[0] + 0.1, TAPE[1] - 0.1, ease.linear);
  const [[ax, ay], [bx, by]] = CRACK;
  const focus: Point = [lerp(650, 316, second), lerp(400, 168, second)];
  near(c, 1, focus, lerp(1.5, 1.72, second), () => {
    bench(c);
    top(c);
    machine(c, t, { plug: done ? 'in' : plug, tape });
    if (t < PULL[0]) arrows(c, t, 'plug');
    if (t > 2.7 && t < TAPE[0]) arrows(c, t, 'tape');
    if (second < 0.5) {
      if (!done) {
        c.setLineDash([9, 8]);
        c.lineDashOffset = -t * 34;
        circle(c, SOCKET[0], SOCKET[1] - 3, 28, undefined, ink.yellow, 4.5);
        c.setLineDash([]);
      }
      burst(
        c,
        SOCKET[0],
        SOCKET[1] - 10,
        between(t, PULL[1] - 0.12, PULL[1] + 0.3),
        60,
      );
      const away = between(t, PULL[1], 3);
      reach(
        c,
        [
          through(t, [
            [0.1, 640],
            [PULL[0] - 0.05, PLUG[0] + 8],
          ]) + (t > PULL[0] ? plug[0] - PLUG[0] + 6 * away : 0),
          (t < PULL[0]
            ? lerp(530, PLUG[1] - 4, between(t, 0.1, PULL[0] - 0.05))
            : plug[1] - 4) +
            90 * away,
        ],
        { turn: 252 },
      );
    } else {
      const p: Point = [lerp(ax, bx, tape), lerp(ay, by, tape)];
      const come = between(t, 3.4, TAPE[0]),
        away = between(t, TAPE[1] + 0.1, TAPE[1] + 0.8);
      const x = p[0] + 40 * (1 - come) + 40 * away,
        y = p[1] + 120 * (1 - come) + 110 * away;
      // The roll goes along with the hand.
      circle(c, x + 6, y - 3, 23, '#e0a91f', ink.dark, 2.6);
      circle(c, x + 6, y - 3, 12, '#8a5a1a', ink.dark, 2.4);
      reach(c, [x + 16, y + 6], { turn: 232, size: 104, arm: 4 });
      burst(c, bx, by, between(t, TAPE[1] - 0.1, TAPE[1] + 0.3), 50);
    }
  });
  const n = t > PULL[1] ? (t > TAPE[1] ? 2 : 1) : 0;
  signs(
    c,
    n,
    60 - t,
    during(t, PULL[1], PULL[1] + 0.4) + during(t, TAPE[1], TAPE[1] + 0.4),
  );
  stamp(
    c,
    'tick',
    470,
    150,
    pop(t, PULL[1] + 0.1) * (1 - between(t, 2.9, 3.1)),
    38,
  );
  stamp(c, 'tick', 720, 260, pop(t, TAPE[1] + 0.15), 40);
  const held = Math.max(
    during(t, PULL[0], PULL[1], 0.06),
    during(t, TAPE[0], TAPE[1], 0.06),
  );
  mouse(c, 112, 446, {
    left: held,
    moved: [
      second < 0.5 ? lerp(-34, 34, k) : lerp(-34, 34, tape),
      second < 0.5 ? lerp(14, -10, k) : 4,
    ],
  });
}

// ---- 4

const CIRCLES = [0.8, 3.7] as const,
  TURN = [5.2, 6.8] as const;
function turning(c: C, t: number) {
  const k = between(t, CIRCLES[0], CIRCLES[1], ease.linear) * 2.5;
  const second = between(t, 4.2, 4.9);
  const v = 126 * (1 - between(t, TURN[0] + 0.1, TURN[1] - 0.25));
  const [sx, sy] = SCREW,
    [vx, vy] = VALVE;
  const focus: Point = [
    lerp(sx + 26, vx + 36, second),
    lerp(sy + 12, vy - 8, second),
  ];
  const zoom = lerp(2.1, 2.25, second);
  const ringAt = (
    x: number,
    y: number,
    r: number,
    to: number,
    show: number,
  ) => {
    // Which way round.
    if (show <= 0) return;
    c.save();
    c.globalAlpha = show;
    c.lineCap = 'round';
    for (const [w, color] of [
      [10, 'rgba(16,20,48,.4)'],
      [6, ink.yellow],
    ] as const) {
      c.beginPath();
      c.arc(x, y, r, to - 1.9, to);
      c.lineWidth = w;
      c.strokeStyle = color;
      c.stroke();
    }
    at(
      c,
      x + Math.cos(to) * r,
      y + Math.sin(to) * r,
      { turn: (to * 180) / Math.PI + 90 },
      () =>
        shape(
          c,
          [
            [14, 0],
            [-6, -11],
            [-6, 11],
          ],
          ink.yellow,
          ink.dark,
          2,
        ),
    );
    c.restore();
  };
  near(c, 1, focus, zoom, () => {
    bench(c);
    top(c);
    machine(c, t, { plug: 'in', tape: 1, screw: k, valve: v });
    if (t < CIRCLES[0]) arrows(c, t, 'screw');
    if (t > 4.6 && t < TURN[0]) arrows(c, t, 'valve');
    const a = k * Math.PI * 2 - 0.9;
    if (second < 0.5) {
      ringAt(sx, sy, 50, a + 0.3, during(t, 0.5, CIRCLES[1] + 0.2));
      const r = 26,
        away = between(t, CIRCLES[1] + 0.1, 4.3);
      reach(
        c,
        [sx + Math.cos(a) * r + 30 * away, sy + Math.sin(a) * r + 90 * away],
        {
          turn: 236,
          size: 84,
          arm: 4,
        },
      );
      burst(c, sx, sy, between(t, CIRCLES[1], CIRCLES[1] + 0.4), 50);
    } else {
      const b = ((v - 90) * Math.PI) / 180;
      const come = between(t, 4.6, TURN[0]),
        away = between(t, TURN[1] + 0.05, TURN[1] + 0.6);
      reach(
        c,
        [
          vx + Math.cos(b) * 20 + 50 * (1 - come) + 40 * away,
          vy + Math.sin(b) * 20 + 70 * (1 - come) + 76 * away,
        ],
        { turn: 226, size: 84, arm: 4 },
      );
      burst(c, vx, vy - 34, between(t, TURN[1], TURN[1] + 0.4), 40, '#8ff0ae');
    }
  });
  const n = 2 + Number(t > CIRCLES[1]) + Number(t > TURN[1]);
  signs(
    c,
    n,
    52 - t,
    during(t, CIRCLES[1], CIRCLES[1] + 0.4) + during(t, TURN[1], TURN[1] + 0.4),
  );
  stamp(
    c,
    'tick',
    700,
    180,
    pop(t, CIRCLES[1] + 0.1) * (1 - between(t, 4.3, 4.5)),
    42,
  );
  stamp(c, 'tick', 700, 180, pop(t, TURN[1] + 0.1), 42);
  label(c, 'Let go here', 640, 110, {
    show:
      pop(t, TURN[1] - 0.35) * (1 - between(t, TURN[1] + 0.1, TURN[1] + 0.2)),
    back: '#1f8a4c',
    size: 26,
  });
  const a = k * Math.PI * 2 - 0.9,
    b = ((v - 90) * Math.PI) / 180;
  mouse(c, 112, 446, {
    left: Math.max(
      during(t, CIRCLES[0], CIRCLES[1], 0.06),
      during(t, TURN[0], TURN[1], 0.06),
    ),
    moved:
      second < 0.5
        ? [Math.cos(a) * 30, Math.sin(a) * 15]
        : [Math.cos(b) * 30, Math.sin(b) * 15],
  });
}

// ---- 5

/** The gauge rises 0.95 in a second; green is 0.62 to 0.9. */
const SHORT = [0.8, 1.2] as const,
  RIGHT = [3.6, 4.4] as const;
function pressing(c: C, t: number) {
  const value =
    t < 2.4
      ? t < SHORT[1]
        ? clamp((t - SHORT[0]) * 0.95)
        : clamp((SHORT[1] - SHORT[0]) * 0.95 - (t - SHORT[1]) * 2.4)
      : t < RIGHT[1]
        ? clamp((t - RIGHT[0]) * 0.95)
        : (RIGHT[1] - RIGHT[0]) * 0.95;
  const done = t >= RIGHT[1];
  const lid = done ? 1 : value * 0.8;
  const [lx, ly] = LID;
  near(c, 1, [lx + 96, ly + 12], 1.95, () => {
    bench(c);
    top(c);
    machine(c, t, { ...WHOLE, lid });
    if (t < SHORT[0] - 0.1) arrows(c, t, 'lid');
    const off = done ? between(t, RIGHT[1] + 0.05, RIGHT[1] + 0.7) : 0;
    const come = between(t, 0.1, SHORT[0]);
    reach(
      c,
      [
        lx - 22 + 20 * (1 - lid) + 80 * (1 - come) + 96 * off,
        ly - 24 - 28 * (1 - lid) + 46 * (1 - come) + 40 * off,
      ],
      { shape: fingers.fist, turn: 198, size: 86, arm: 5 },
    );
    burst(c, lx, ly, between(t, RIGHT[1], RIGHT[1] + 0.4), 62, '#8ff0ae');
    if (done && t > RIGHT[1] + 0.3)
      for (const s of [0, 0.5]) {
        const u = (t * 0.5 + s) % 1;
        circle(
          c,
          lx + 46 + Math.sin(u * 5 + s) * 6,
          ly - 16 - u * 50,
          5 + u * 8,
          `rgba(255,255,255,${0.5 * (1 - u)})`,
        );
      }
  });
  // The gauge of the game, large: red, green, red, and a white needle.
  const gx = 660,
    y0 = 446,
    long = 296,
    put = (v: number) => y0 - v * long;
  box(c, gx - 38, y0 - long - 14, 76, long + 28, 14, ink.dark, ink.white, 3);
  box(c, gx - 26, y0 - long, 52, long, 6, '#c33a2c');
  const lit = pop(t, RIGHT[1]) > 0 ? 1 : 0;
  box(c, gx - 26, put(0.9), 52, 0.28 * long, 4, lit ? '#5dea8f' : '#22b255');
  box(c, gx - 44, put(value) - 6, 88, 12, 5, ink.white, ink.dark, 2.6);
  label(c, 'Too short', gx + 126, put(0.38), {
    show: pop(t, SHORT[1]) * (1 - between(t, 2.6, 2.8)),
    back: ink.red,
    size: 26,
  });
  stamp(
    c,
    'cross',
    gx + 126,
    put(0.38) - 62,
    pop(t, SHORT[1] + 0.1) * (1 - between(t, 2.6, 2.8)),
    34,
  );
  label(c, 'Let go!', gx + 118, put(0.76), {
    show: pop(t, RIGHT[1] - 0.12) * (1 - between(t, 6.2, 6.4)),
    back: '#1f8a4c',
    size: 28,
  });
  stamp(c, 'tick', gx + 118, put(0.76) - 64, pop(t, RIGHT[1] + 0.15), 38);
  signs(c, done ? 5 : 4, 40 - t, during(t, RIGHT[1], RIGHT[1] + 0.4));
  mouse(c, 112, 446, {
    moved: [0, 4],
    left: Math.max(
      during(t, SHORT[0], SHORT[1], 0.06),
      during(t, RIGHT[0], RIGHT[1], 0.06),
    ),
  });
}

// ---- 6

const AGAIN = 0.9,
  ASK = 4.9,
  ANSWER = 6.5;
const OPTIONS = [
  'Nearly nothing: one old phone.',
  'It is priceless, sir.',
  'We have not counted it yet.',
] as const;
function show(c: C, t: number) {
  if (t < ASK) {
    const pour = between(t, 2.1, 4.5, ease.linear);
    bench(c);
    const come = between(t, 0.6, 1.9, ease.out);
    JUDGES.forEach((look, i) =>
      person(c, {
        x: 560 + i * 142 + 240 * (1 - come),
        y: 470 - (i % 2) * 8,
        h: 372,
        look,
        t: t + i,
        turn: come < 1 ? 180 : 112,
        mood: t > 3 ? 'happy' : 'plain',
        pose: come < 1 ? walk(steps(come * 240, 372)) : stand,
      }),
    );
    top(c);
    machine(c, t, { ...WHOLE, on: t > AGAIN, full: pour });
    if (pour > 0 && pour < 1) {
      // One glass after the other.
      const n = Math.min(5, Math.floor(pour * 6)),
        [gx, gy] = P(0.27 + n * 0.093, 0, -0.12),
        fx = SCREW[0] + 70,
        fy = SCREW[1] + 24;
      for (const [w, color] of [
        [10, ink.dark],
        [6.5, '#c07a40'],
        [2, '#f0bd88'],
      ] as const) {
        c.beginPath();
        c.moveTo(fx, fy);
        c.bezierCurveTo(fx + 8, fy - 10 + n * 2, gx, fy + 10, gx, gy - 12);
        c.lineWidth = w;
        c.lineCap = 'round';
        c.strokeStyle = color;
        c.stroke();
      }
    }
    if (t < AGAIN) pointer(c, SWITCH[0], SWITCH[1] - 24, t, '#ee3b2f', 1.3);
    const off = between(t, AGAIN + 0.2, 1.8);
    if (off < 1)
      reach(
        c,
        [
          lerp(790, SWITCH[0] - 8, between(t, 0.1, 0.7)) + 80 * off,
          lerp(540, 470, between(t, 0.1, 0.7)) -
            10 * during(t, AGAIN - 0.06, AGAIN + 0.2, 0.08) +
            150 * off,
        ],
        { shape: fingers.point, turn: 250 },
      );
    burst(c, ...SWITCH, between(t, AGAIN, AGAIN + 0.4), 70);
    stamp(c, 'tick', 330, 250, pop(t, 4.4), 40);
    shoutOut(
      c,
      'It works!',
      200,
      90,
      during(t, 2.4, 4.8, 0.25),
      ink.yellow,
      48,
    );
    return;
  }
  // The question.
  const s = t - ASK,
    picked = t > ANSWER;
  room(c, { wall: '#ddd5c2', tiles: '#a9a294', floor: 300 });
  at(c, 330, 34, { size: 1.24 }, () => {
    c.translate(-480, -120);
    board3(c, 480, '#1b6f8a', 'Chai Kab?');
  });
  person(c, {
    x: 88,
    y: 546,
    h: 400,
    look: looks.you,
    turn: 24,
    t,
    mood: picked ? 'happy' : 'plain',
    pose: picked
      ? change(cheer, { lift: 0.02 * Math.abs(Math.sin(t * 6)) })
      : stand,
  });
  JUDGES.forEach((look, i) => {
    const asks = i === 1;
    person(c, {
      x: [862, 700, 540][i]!,
      y: 520 + (asks ? 20 : 0),
      h: asks ? 420 : 386,
      look,
      t: t + i,
      turn: asks ? 164 : 146,
      mood: picked ? 'happy' : 'plain',
      pose: asks && !picked ? change(stand, { armR: [34, 8, 96] }) : stand,
    });
  });
  at(c, 0, 0, { alpha: clamp(s * 4) }, () => {
    box(c, 156, 330, 600, 196, 16, 'rgba(12,16,44,.35)');
    box(c, 156, 324, 600, 196, 16, '#12305c', ink.white, 3);
    text(c, 'Sir Kitna: How much for one month?', 180, 351, {
      size: 25,
      color: ink.yellow,
      align: 'left',
    });
    OPTIONS.forEach((o, i) => {
      const y = 376 + i * 46,
        mine = picked && i === 0;
      box(
        c,
        172,
        y,
        568,
        40,
        9,
        mine ? '#1f8a4c' : '#23467c',
        mine ? '#aef5c4' : '#4c74b0',
        2.4,
      );
      box(c, 180, y + 5, 32, 30, 7, mine ? ink.white : ink.yellow);
      text(c, String(i + 1), 196, y + 21, { size: 22 });
      text(c, o, 228, y + 21, {
        size: 22,
        color: picked && !mine ? '#9db2d6' : ink.white,
        align: 'left',
      });
    });
  });
  stamp(c, 'tick', 712, 396, pop(t, ANSWER + 0.15), 28);
  confetti(c, t, ANSWER + 0.4);
}

const tutorial: Tutorial = {
  id: 'fypdemo',
  theme: { back: '#12305c', main: '#1b6f8a', accent: '#ffe08a' },
  steps: [
    {
      title: 'Repair it before they come',
      text: 'Five parts of your machine are broken: the red arrows show them. Repair all before the clock brings the judges.',
      seconds: 7,
      draw: hall,
    },
    {
      title: 'First the red switch',
      text: 'Never touch a part while the power is on: a spark costs 6 seconds. Click the red switch off, then repair.',
      seconds: 6.4,
      keys: [
        {
          key: 'Left click',
          down: [
            [TOUCH, TOUCH + 0.2],
            [FLIP, FLIP + 0.2],
          ],
        },
      ],
      draw: power,
    },
    {
      title: 'Hold and pull',
      text: 'Hold the left button on a broken part. Pull the plug to its socket. Pull the tape along the whole crack.',
      seconds: 7.2,
      keys: [{ key: 'Hold left mouse', down: [PULL, TAPE] }],
      draw: drag,
    },
    {
      title: 'Hold and turn',
      text: 'Screw: draw circles to the right until it sits. Valve: turn it until its white line is in the green, then let go.',
      seconds: 8.2,
      keys: [{ key: 'Hold left mouse', down: [CIRCLES, TURN] }],
      draw: turning,
    },
    {
      title: 'Press, let go in the green',
      text: 'Hold the button and the needle climbs. Let go while it is in the green. Too short or too long: simply try again.',
      seconds: 6.8,
      keys: [{ key: 'Hold left mouse', down: [SHORT, RIGHT] }],
      draw: pressing,
    },
    {
      title: 'Switch on and answer',
      text: 'All five done? Click the switch again. The judges watch, then they ask one question: an honest, exact answer is best.',
      seconds: 8.8,
      keys: [
        { key: 'Left click', down: [[AGAIN, AGAIN + 0.2]] },
        { key: '1–3', down: [[ANSWER, ANSWER + 0.25]] },
      ],
      draw: show,
    },
  ],
};
export default tutorial;
