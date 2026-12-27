import {
  at,
  ball,
  between,
  box,
  burst,
  camera,
  change,
  cheer,
  confetti,
  during,
  ease,
  forehand,
  ink,
  lerp,
  line,
  looks,
  mouse,
  person,
  pointer,
  pop,
  ready,
  room,
  sad,
  shade,
  smash,
  stamp,
  stand,
  team,
  text,
  through,
  wash,
  wide,
} from '../kit';
import type { C, Camera, Look, Mood, Point, Pose, Spot } from '../kit';
import type { Tutorial } from '../types';
import {
  MOMENT,
  US,
  banner,
  choices,
  courtBar,
  flies,
  player,
  runner,
  strip,
  stroke,
  word,
} from './badminton';
import type { Leg, Player } from './badminton';

// Table tennis in the basement: it bounces on his half and he cannot reach it.
// One click in the green, a ring to aim with, a green word for the clever
// stroke. Names of strokes, bar and points: src/minigames/tabletennis/game.ts.
//
// Metres: x to the right as you see it, y up, z towards you; you play at +z.

const THEM: Look = team('#a5304a', { number: '3', bottom: '#1f222b' });
const RED = '#a5304a',
  PADDLE = '#d8372b',
  HIS_PADDLE = '#2b3047';
const SCORE = { name: 'Nofal', color: RED } as const;

// ---------------------------------------------------------------- the basement

const TOP = 0.76,
  L = 1.37,
  W = 0.7625,
  NET = TOP + 0.1525;

function tennisTable(c: C, cam: Camera) {
  const flat = (x: number, z: number, y: number): Spot[] => [
    [-x, y, -z],
    [x, y, -z],
    [x, y, z],
    [-x, y, z],
  ];
  cam.fill(c, flat(W + 0.12, L + 0.1, 0.002), 'rgba(20,20,48,.2)');
  for (const z of [-0.95, 0.95])
    for (const x of [-W + 0.14, W - 0.14]) {
      const a = cam.at(x, 0, z),
        b = cam.at(x, TOP, z),
        k = cam.px(x, 0.4, z);
      line(c, ...a, ...b, ink.dark, Math.max(5, 0.055 * k));
      line(c, ...a, ...b, '#4a5678', Math.max(2.5, 0.03 * k));
    }
  const edge = (a: Spot, b: Spot) =>
    cam.fill(
      c,
      [a, b, [b[0], b[1] - 0.06, b[2]], [a[0], a[1] - 0.06, a[2]]],
      '#143a78',
    );
  edge([-W, TOP, L], [W, TOP, L]);
  edge([W, TOP, L], [W, TOP, -L]);
  cam.fill(c, flat(W, L, TOP), '#2459ad');
  const white = '#f6f4ea';
  for (const s of [-1, 1]) {
    const x = s * (W - 0.012),
      z = s * (L - 0.012);
    cam.stripe(c, [-W, TOP, z], [W, TOP, z], white, 0.025);
    cam.stripe(c, [x, TOP, -L], [x, TOP, L], white, 0.025);
  }
  cam.stripe(c, [0, TOP, -L], [0, TOP, L], white, 0.012);
}
function tableNet(c: C, cam: Camera, knock = 0) {
  const w = W + 0.15,
    p = (x: number, y: number) =>
      cam.at(x, y, -0.05 * knock * Math.exp(-((x / 0.3) ** 2)));
  const row = (y: number) => {
    for (let i = 0; i <= 20; i += 1) {
      const q = p(-w + (i / 20) * 2 * w, y);
      if (i) c.lineTo(...q);
      else c.moveTo(...q);
    }
  };
  c.save();
  c.lineCap = c.lineJoin = 'round';
  c.strokeStyle = 'rgba(16,24,60,.6)';
  c.lineWidth = 1.1;
  c.beginPath();
  for (let i = 0; i <= 36; i += 1) {
    const x = -w + (i / 36) * 2 * w;
    c.moveTo(...p(x, TOP));
    c.lineTo(...p(x, NET));
  }
  for (let j = 1; j < 4; j += 1) row(TOP + ((NET - TOP) * j) / 4);
  c.stroke();
  for (const s of [-1, 1]) {
    const k = cam.px(s * w, TOP, 0);
    line(
      c,
      ...cam.at(s * w, TOP - 0.05, 0),
      ...cam.at(s * w, NET + 0.01, 0),
      ink.dark,
      Math.max(4, 0.03 * k),
    );
  }
  for (const [color, more] of [
    [ink.dark, 3],
    [ink.white, 0],
  ] as const) {
    c.beginPath();
    row(NET);
    c.strokeStyle = color;
    c.lineWidth = Math.max(3, 0.022 * cam.px(0, NET, 0)) + more;
    c.stroke();
  }
  c.restore();
}

/** A board on the wall with sheets of paper, x, y in its middle. */
function notices(c: C, x: number, y: number, k: number) {
  at(c, x, y, { size: k }, () => {
    box(c, -74, -44, 148, 88, 5, '#7a5a3c', ink.dark, 2.5);
    box(c, -67, -37, 134, 74, 3, '#c79a63');
    for (const [px, py, w, h, color] of [
      [-60, -30, 34, 42, '#fffdf6'],
      [-20, -28, 40, 26, '#f7e08a'],
      [-18, 4, 36, 28, '#fffdf6'],
      [26, -30, 34, 46, '#bfe0f2'],
    ] as const) {
      box(c, px, py, w, h, 2, color);
      for (let i = 1; i * 7 < h - 4; i += 1)
        line(c, px + 5, py + i * 7, px + w - 6, py + i * 7, '#8b94a8', 1.6);
      c.fillStyle = '#c8452e';
      c.fillRect(px + w / 2 - 2, py - 2, 4, 4);
    }
  });
}
/** The small board on its stand: one turns the numbers by hand. */
function board(c: C, cam: Camera, x: number, z: number, a: number, b: number) {
  const [px, py] = cam.at(x, 0, z),
    k = cam.px(x, 0, z);
  c.fillStyle = 'rgba(20,20,48,.2)';
  c.beginPath();
  c.ellipse(px, py, 0.34 * k, 0.08 * k, 0, 0, Math.PI * 2);
  c.fill();
  const top = py - 0.98 * k;
  for (const s of [-1, 1])
    line(c, px, top, px + s * 0.24 * k, py, ink.dark, 0.05 * k);
  box(
    c,
    px - 0.36 * k,
    top - 0.42 * k,
    0.72 * k,
    0.46 * k,
    5,
    '#22304f',
    ink.dark,
    2.5,
  );
  for (const [s, n, color] of [
    [-1, a, '#1f5fa8'],
    [1, b, RED],
  ] as const) {
    const mid = px + s * 0.17 * k;
    box(c, mid - 0.14 * k, top - 0.37 * k, 0.28 * k, 0.36 * k, 3, '#fffdf6');
    text(c, String(n), mid, top - 0.18 * k, { size: 0.32 * k, color });
  }
}
/** Tubes of light under the ceiling. */
function lamps(
  c: C,
  list: readonly (readonly [x: number, y: number, w: number])[],
) {
  for (const [x, y, w] of list) {
    wash(
      c,
      x - w,
      y,
      w * 2,
      90,
      'rgba(255,250,225,.16)',
      'rgba(255,250,225,0)',
    );
    box(c, x - w / 2, y - 7, w, 13, 5, '#fffdf0', ink.dark, 2);
  }
}
function watchers(
  c: C,
  cam: Camera,
  t: number,
  list: readonly (readonly [x: number, z: number, look: Look, turn: number])[],
  joy = false,
) {
  list.forEach(([x, z, look, turn], i) => {
    const [px, py] = cam.at(x, 0, z);
    person(c, {
      x: px,
      y: py,
      h: 1.68 * cam.px(x, 0, z),
      look,
      turn,
      t: t + i * 1.7,
      mood: 'happy',
      pose: joy && !look.woman ? cheer : i % 2 ? stand : folded,
    });
  });
}
const folded = change(stand, { armR: [44, 6, 96], armL: [40, 6, 100] });

const SIDE = camera([7.6, 1.75, 0], [0, 1.1, 0], 44);
function fromTheSide(c: C, t: number, joy = false) {
  const floor = SIDE.at(-3.6, 0, 0)[1];
  room(c, { floor, wall: '#d8dce0', tiles: '#a8a294' });
  c.fillStyle = '#8fa6bf';
  c.fillRect(0, floor - 92, 960, 80);
  c.fillStyle = shade('#8fa6bf', -0.25);
  c.fillRect(0, floor - 95, 960, 4);
  lamps(c, [
    [170, 26, 190],
    [480, 26, 190],
    [790, 26, 190],
  ]);
  notices(c, 872, 150, 0.56);
  watchers(
    c,
    SIDE,
    t,
    [
      [-2.7, 1.05, looks.boyTwo, 75],
      [-2.7, 0.4, looks.boyThree, 85],
      [-2.7, -0.75, looks.girlTwo, 95],
      [-2.7, -1.35, looks.girl, 100],
    ],
    joy,
  );
  tennisTable(c, SIDE);
}
const BEHIND = camera([1.1, 2.75, 6.9], [0.16, 0.28, -0.5], 50);
/** Everything behind the table: he comes next, then `table`. */
function fromBehind(c: C, t: number, a = 0, b = -1) {
  const floor = BEHIND.at(0, 0, -6)[1];
  room(c, { floor, wall: '#d8dce0', tiles: '#a8a294' });
  c.fillStyle = '#8fa6bf';
  c.fillRect(0, floor - 66, 960, 54);
  c.fillStyle = shade('#8fa6bf', -0.25);
  c.fillRect(0, floor - 69, 960, 4);
  lamps(c, [
    [220, 24, 200],
    [660, 24, 200],
  ]);
  notices(c, 366, 84, 0.62);
  watchers(c, BEHIND, t, [
    [-2.5, -3.2, looks.boyTwo, 40],
    [-2.9, -2.4, looks.boyThree, 30],
    [2, -4, looks.girlTwo, 120],
    [2.6, -3.7, looks.girl, 130],
  ]);
  if (b >= 0) board(c, BEHIND, 2.75, 0.3, a, b);
}
function target(c: C, x: number, t: number) {
  const [px, py] = BEHIND.at(x, TOP, -0.8),
    k = BEHIND.px(x, TOP, -0.8) * (1 + 0.06 * Math.sin(t * 6));
  for (const [color, w] of [
    [ink.dark, 8],
    ['#ffd23f', 5],
  ] as const) {
    c.beginPath();
    c.ellipse(px, py, 0.15 * k, 0.052 * k, 0, 0, Math.PI * 2);
    c.strokeStyle = color;
    c.lineWidth = w;
    c.stroke();
  }
}
/** From its bounce on his half up to his racket. */
const coming = (when: number, b: Spot): Leg => ({
  from: when - 0.4,
  to: when,
  a: [b[0], TOP + 0.03, -0.85],
  b,
  high: 0.12,
  slows: 1,
});
/** What lies under the ball: the table or the floor. */
const under = (p: Spot) =>
  Math.abs(p[0]) < W && Math.abs(p[2]) < L && p[1] > TOP - 0.03 ? TOP : 0;

/** From a racket over the net, one bounce, and on to where it is taken. */
function shot(
  from: number,
  to: number,
  a: Spot,
  bounce: readonly [x: number, z: number],
  b: Spot,
  high = 0.2,
  after = 0.1,
): Leg[] {
  const mid = Math.abs(bounce[1] - a[2]),
    end = Math.abs(b[2] - bounce[1]);
  const when = from + (to - from) * (mid / (mid + end * 1.15));
  const on: Spot = [bounce[0], TOP + 0.03, bounce[1]];
  return [
    { from, to: when, a, b: on, high, slows: 1 },
    { from: when, to, a: on, b, high: after, slows: 1 },
  ];
}
const bar = (
  c: C,
  t: number,
  from: number,
  click: number,
  pressed: number | undefined,
  hide: number,
) => {
  if (t < from || t > hide) return;
  const now = pressed === undefined ? t : Math.min(t, pressed);
  courtBar(c, {
    kind: 'pingpong',
    needle: (MOMENT * (now - from)) / (click - from),
    hit: pressed === click ? between(t, click, click + 0.4, ease.linear) : 0,
    fair: 0.2,
    green: 0.08,
    show: pop(t, from, 0.2),
  });
};

interface One {
  x?: number;
  z: number;
  pose: Pose;
  mood?: Mood;
  turn?: number;
  serves?: NonNullable<Player['serves']>;
}
const you = (c: C, cam: Camera, t: number, p: One) =>
  player(c, cam, t, {
    at: [p.x ?? 0, p.z],
    look: US,
    turn: p.turn ?? 0,
    pose: p.pose,
    mood: p.mood,
    kind: 'tabletennis',
    color: PADDLE,
    ...(p.serves ? { serves: p.serves } : {}),
  });
const him = (c: C, cam: Camera, t: number, p: One) =>
  player(c, cam, t, {
    at: [p.x ?? 0, p.z],
    look: THEM,
    turn: p.turn ?? 180,
    pose: p.pose,
    mood: p.mood,
    kind: 'tabletennis',
    color: HIS_PADDLE,
  });

/** A stroke over the table: short, in front of the body. */
const drive = (k: number): Pose => {
  const p = forehand(k),
    b = during(k, 0.1, 0.9, 0.3);
  return change(p, {
    armR: [
      lerp(p.armR[0], k < 0.5 ? 20 : 74, b * 0.7),
      p.armR[1] * (1 - 0.4 * b),
      lerp(p.armR[2], 34, b),
    ],
  });
};
/** The same seen from behind: the arm goes out to the side. */
const wideDrive = (k: number): Pose => {
  const p = forehand(k),
    b = during(k, 0.12, 0.88, 0.3);
  return change(p, {
    armR: [
      lerp(p.armR[0], 56, b),
      lerp(p.armR[1], 58, b),
      lerp(p.armR[2], 20, b),
    ],
  });
};
/** Holds the paddle still in front: the ball does the work. */
const block = (k: number): Pose => {
  const b = during(k, 0, 1, 0.35);
  return change(ready, {
    lean: 20,
    armR: [lerp(38, 58, b), 10, lerp(62, 42, b)],
  });
};
/** From low to high. */
const lobbed = (k: number): Pose =>
  change(ready, {
    lean: lerp(26, 2, between(k, 0.3, 0.7)),
    armR: [
      k < 0.35
        ? lerp(38, -10, between(k, 0, 0.35))
        : k < 0.5
          ? lerp(-10, 62, between(k, 0.35, 0.5, ease.in))
          : lerp(62, 138, between(k, 0.5, 0.72, ease.out)) -
            100 * between(k, 0.78, 1),
      16,
      lerp(16, 50, between(k, 0.7, 1)),
    ],
  });
/** A smash over the table: no jump. */
const smashed = (k: number): Pose => change(smash(k), { lift: 0 });

const tag = (
  c: C,
  words: string,
  x: number,
  y: number,
  show: number,
  color: string,
) => {
  if (show <= 0) return;
  at(c, x, y, { size: show }, () => {
    const w = wide(c, words, 24) + 28;
    box(c, -w / 2, -18, w, 40, 11, 'rgba(12,16,44,.3)');
    box(c, -w / 2, -21, w, 40, 11, color, ink.white, 2.5);
    text(c, words, 0, 0, { size: 24, color: ink.white });
  });
};

// ---- 1

const MINE: Spot = [0.1, 1.02, 1.62],
  HIS: Spot = [0, 1.02, -1.62];
function aimOfIt(c: C, t: number) {
  const over = t > 4.75;
  fromTheSide(c, t, over);
  const legs: Leg[] = [
    ...shot(-0.2, 1.1, HIS, [0.1, 0.8], MINE),
    ...shot(1.1, 2.3, MINE, [0, -0.8], HIS),
    ...shot(2.3, 3.5, HIS, [0.1, 0.8], MINE),
    ...shot(3.5, 4.8, MINE, [0.1, -1], [0.1, 0.5, -2.75], 0.18, 0.14),
    {
      from: 4.8,
      to: 5.3,
      a: [0.1, 0.5, -2.75],
      b: [0.1, 0.03, -3.1],
      high: 0.02,
      slows: 1,
    },
  ];
  const hisTip = him(c, SIDE, t, {
    z: -2.15,
    pose: over
      ? sad
      : t < 3.4
        ? stroke(t, 2.3, drive, ready)
        : stroke(t, 4.55, drive, ready, 0.7),
    mood: over ? 'sad' : 'plain',
  });
  const myTip = you(c, SIDE, t, {
    z: 2.15,
    turn: over ? 40 : 0,
    pose: over
      ? cheer
      : t < 2.2
        ? stroke(t, 1.1, drive, ready)
        : stroke(t, 3.5, drive, ready),
    mood: over ? 'happy' : 'plain',
  });
  tableNet(c, SIDE);
  flies(c, SIDE, t, legs, {
    kind: 'pingpong',
    ground: under,
    meets: [
      [1.1, myTip],
      [2.3, hisTip],
      [3.5, myTip],
    ],
  });
  // Here it has bounced.
  for (const [when, x, z] of [
    [legs[2]!.to, 0, -0.8],
    [legs[6]!.to, 0.1, -1],
  ] as const) {
    const k = between(t, when, when + 0.6, ease.linear);
    if (k <= 0 || k >= 1) continue;
    const [px, py] = SIDE.at(x, TOP, z);
    c.save();
    c.globalAlpha *= 1 - k;
    c.beginPath();
    c.ellipse(px, py, 14 + 34 * k, 5 + 9 * k, 0, 0, Math.PI * 2);
    c.strokeStyle = '#ffd23f';
    c.lineWidth = 5;
    c.stroke();
    c.restore();
  }
  if (t < 3.4) {
    const [x, y] = SIDE.at(0, 1.95, 2.05);
    pointer(c, x, y, t, ink.yellow, 1 - between(t, 3.1, 3.35));
  }
  if (over) confetti(c, t, 4.9);
  banner(c, 'Your point', between(t, 4.85, 5.15));
  strip(c, {
    ...SCORE,
    you: over ? 1 : 0,
    them: 0,
    middle: 'To 5',
    serves: 'you',
    bump: during(t, 4.8, 5.3),
  });
}

// ---- 2

const CLICK = 2.25,
  EARLY = 5.4;
const NEAR: Spot = [0.42, 1, 1.7],
  FAR: Spot = [-0.15, 1.02, -1.7];
function timing(c: C, t: number) {
  const HIT = CLICK + 0.15,
    LATE = 5.95;
  fromBehind(c, t, 1, t > 7.1 ? 1 : 0);
  const legs: Leg[] = [
    coming(0.6, FAR),
    ...shot(0.6, HIT, FAR, [0.25, 0.8], NEAR),
    ...shot(HIT, 3.9, NEAR, [-0.1, -0.8], FAR),
    ...shot(3.9, LATE, FAR, [0.25, 0.8], NEAR),
    {
      from: LATE,
      to: 6.4,
      a: NEAR,
      b: [0.2, 0.86, 0.03],
      high: 0.03,
      slows: 1,
    },
    {
      from: 6.4,
      to: 6.7,
      a: [0.2, 0.86, 0.03],
      b: [0.2, TOP + 0.03, 0.22],
      high: 0.02,
      slows: 1,
    },
    {
      from: 6.7,
      to: 7.4,
      a: [0.2, TOP + 0.03, 0.22],
      b: [0.22, TOP + 0.03, 0.5],
      high: 0,
      slows: 2,
    },
  ];
  const hisTip = him(c, BEHIND, t, {
    x: -0.1,
    z: -2.15,
    turn: 100,
    pose:
      t > 6.9
        ? cheer
        : t < 2.4
          ? stroke(t, 0.6, drive, ready)
          : stroke(t, 3.9, drive, ready),
  });
  tennisTable(c, BEHIND);
  tableNet(c, BEHIND, during(t, 6.35, 6.75, 0.15));
  const myTip = you(c, BEHIND, t, {
    x: -0.2,
    z: 2.15,
    turn: 285,
    pose:
      t > 7
        ? sad
        : t < 4
          ? stroke(t, HIT, wideDrive, ready)
          : stroke(t, LATE, wideDrive, ready),
  });
  flies(c, BEHIND, t, legs, {
    kind: 'pingpong',
    ground: under,
    size: 0.8,
    meets: [
      [0.6, hisTip],
      [HIT, myTip],
      [3.9, hisTip],
      [LATE, myTip],
    ],
  });
  bar(c, t, 0.6, CLICK, CLICK, HIT + 0.25);
  bar(c, t, 3.9, LATE - 0.15, EARLY, 7.4);
  word(
    c,
    'Perfect!',
    pop(t, HIT + 0.2) * (1 - between(t, 3.6, 3.8)),
    446,
    '#8ff0ae',
  );
  word(
    c,
    'Too early',
    pop(t, EARLY) * (1 - between(t, 7.8, 8)),
    408,
    '#ffd9a0',
  );
  stamp(c, 'tick', 690, 395, pop(t, HIT + 0.1) * (1 - between(t, 3.6, 3.8)));
  stamp(c, 'cross', 690, 395, pop(t, 6.4));
  strip(c, {
    ...SCORE,
    you: 1,
    them: t > 7.1 ? 1 : 0,
    middle: t > LATE ? 'Rally 5' : t > HIT ? 'Rally 3' : 'Rally 2',
    serves: 'them',
  });
}

// ---- 3

function aiming(c: C, t: number) {
  const PRESS = 3,
    HIT = 3.15,
    DOWN = 4.35;
  const RIGHT = 0.46;
  fromBehind(c, t);
  const x = through(t, [
    [0.7, 0],
    [1.3, -0.3],
    [2.3, RIGHT],
  ]);
  const legs: Leg[] = [
    coming(1.4, [-0.4, 1.02, -1.7]),
    ...shot(1.4, HIT, [-0.4, 1.02, -1.7], [0.2, 0.8], NEAR),
    ...shot(HIT, DOWN, NEAR, [RIGHT, -0.8], [0.62, 0.95, -2.1], 0.22, 0.12),
    {
      from: DOWN,
      to: DOWN + 0.6,
      a: [0.62, 0.95, -2.1],
      b: [0.75, 0.03, -3.3],
      high: 0.1,
      slows: 1,
    },
  ];
  const late = t > DOWN;
  const hisTip = him(c, BEHIND, t, {
    x: through(t, [
      [HIT + 0.35, -0.55],
      [DOWN, -0.15],
    ]),
    z: -2.15,
    turn: 95,
    pose: late ? sad : stroke(t, 1.4, drive, ready),
    mood: late ? 'sad' : 'plain',
  });
  const fly = (meets: readonly (readonly [number, Point])[]) =>
    flies(c, BEHIND, t, legs, {
      kind: 'pingpong',
      ground: under,
      size: 0.8,
      meets,
    });
  if (late) fly([]);
  tennisTable(c, BEHIND);
  if (t < 5.4) target(c, x, t);
  tableNet(c, BEHIND);
  const myTip = you(c, BEHIND, t, {
    x: -0.2,
    z: 2.15,
    turn: 285,
    pose: t > 4.9 ? cheer : stroke(t, HIT, wideDrive, ready),
  });
  if (!late)
    fly([
      [1.4, hisTip],
      [HIT, myTip],
    ]);
  const [rx, ry] = BEHIND.at(RIGHT, TOP, -0.8);
  burst(c, rx, ry, between(t, legs[3]!.to, legs[3]!.to + 0.4), 36);
  stamp(c, 'tick', rx + 84, ry + 6, pop(t, DOWN), 30);
  if (t < 2.7)
    mouse(c, 838, 344, {
      moved: [
        through(t, [
          [0.7, 0],
          [1.3, -20],
          [2.3, 40],
        ]),
        0,
      ],
      arrows: 'x',
      size: 0.95 * (1 - between(t, 2.55, 2.75)),
    });
  bar(c, t, 1.4, PRESS, PRESS, HIT + 0.35);
  banner(c, 'Your point', between(t, DOWN + 0.45, DOWN + 0.75), undefined, 62);
  strip(c, {
    ...SCORE,
    you: t > DOWN + 0.3 ? 3 : 2,
    them: 1,
    middle: 'Rally 3',
    serves: 'you',
    bump: during(t, DOWN + 0.3, DOWN + 0.8),
  });
}

// ---- 4

const SMASHED = 2,
  LOW = 5.85;
function smashing(c: C, t: number) {
  const first = t < 3.95,
    HIT = SMASHED + 0.15,
    NETTED = LOW + 0.15;
  const HIGH: Spot = [0.1, 1.62, 1.75],
    DEEP: Spot = [0.1, 0.94, 1.5];
  const won = first && t > 2.85,
    lost = !first && t > 6.8;
  fromTheSide(c, t, won);
  const legs: Leg[] = first
    ? [
        coming(0.4, HIS),
        ...shot(0.4, HIT, HIS, [0.1, 0.65], HIGH, 0.75, 0.25),
        ...shot(HIT, 2.75, HIGH, [0, -0.85], [0, 1.05, -2.6], 0.01, 0.02),
        {
          from: 2.75,
          to: 3.3,
          a: [0, 1.05, -2.6],
          b: [0, 0.4, -3.4],
          high: 0.05,
          slows: 1,
        },
      ]
    : [
        coming(4.4, HIS),
        ...shot(4.4, NETTED, HIS, [0.1, 0.75], DEEP, 0.18, 0.05),
        {
          from: NETTED,
          to: 6.25,
          a: DEEP,
          b: [0.1, 0.84, 0.03],
          high: 0.01,
          slows: 1,
        },
        {
          from: 6.25,
          to: 6.55,
          a: [0.1, 0.84, 0.03],
          b: [0.1, TOP + 0.03, 0.2],
          high: 0.02,
          slows: 1,
        },
        {
          from: 6.55,
          to: 7.2,
          a: [0.1, TOP + 0.03, 0.2],
          b: [0.1, TOP + 0.03, 0.45],
          high: 0,
          slows: 2,
        },
      ];
  const hisTip = him(c, SIDE, t, {
    z: -2.15,
    turn: lost ? 140 : 180,
    pose: won
      ? sad
      : lost
        ? cheer
        : first
          ? stroke(t, 0.4, drive, ready)
          : stroke(t, 4.4, drive, ready),
    mood: won ? 'sad' : 'plain',
  });
  const myTip = you(c, SIDE, t, {
    z: 2.15,
    turn: won ? 40 : 0,
    pose: won
      ? cheer
      : lost
        ? sad
        : first
          ? stroke(t, HIT, smashed, ready)
          : stroke(t, NETTED, drive, ready),
    mood: won ? 'happy' : lost ? 'sad' : 'plain',
  });
  tableNet(c, SIDE, during(t, 6.2, 6.6, 0.15));
  flies(c, SIDE, t, legs, {
    kind: 'pingpong',
    ground: under,
    meets: first
      ? [
          [0.4, hisTip],
          [HIT, myTip],
        ]
      : [
          [4.4, hisTip],
          [NETTED, myTip],
        ],
  });
  if (first) burst(c, ...SIDE.at(...HIGH), between(t, HIT, HIT + 0.35), 54);
  const [hx, hy] = SIDE.at(0.1, 1.62, 1.1),
    [wx, wy] = SIDE.at(0.1, TOP, 0.75);
  tag(
    c,
    'high',
    hx,
    hy - 66,
    pop(t, 0.8) * (1 - between(t, SMASHED, HIT)),
    '#27a05a',
  );
  tag(c, 'low', wx, wy + 64, pop(t, 4.8) * (1 - between(t, LOW, NETTED)), RED);
  banner(c, 'Smash!', between(t, 2.5, 2.75) * (1 - between(t, 3.7, 3.9)));
  stamp(c, 'tick', 700, 92, pop(t, 2.8) * (1 - between(t, 3.7, 3.9)));
  stamp(c, 'cross', 480, 158, pop(t, 6.25));
  word(
    c,
    'Too low for a smash',
    pop(t, LOW) * (1 - between(t, 7.9, 8.1)),
    92,
    '#ffd9a0',
  );
  strip(c, {
    ...SCORE,
    you: t > 2.85 ? 3 : 2,
    them: lost ? 2 : 1,
    middle: first ? 'Rally 5' : 'Rally 3',
    serves: first ? 'you' : 'them',
    bump: during(t, 2.85, 3.35),
  });
}

// ---- 5

function greenWord(c: C, t: number) {
  const first = t < 4.4;
  const BLOCK = 2.05,
    HIT = BLOCK + 0.15,
    LOB = 6.35,
    HIT2 = LOB + 0.15;
  fromTheSide(c, t);
  const HIGH: Spot = [0, 1.6, -1.75],
    BACK: Spot = [0.1, 0.95, 2.25];
  const legs: Leg[] = first
    ? [
        coming(1.05, HIGH),
        ...shot(1.05, HIT, HIGH, [0.1, 0.95], MINE, 0.02, 0.04),
        ...shot(HIT, 3.6, MINE, [0, -0.7], HIS, 0.22, 0.12),
      ]
    : [
        coming(5, HIGH),
        ...shot(5, HIT2, HIGH, [0.1, 1], BACK, 0.02, 0.06),
        ...shot(HIT2, 8.6, BACK, [0, -0.95], [0, 1.6, -1.9], 1, 0.3),
      ];
  const smashAt = first ? 1.05 : 5;
  const hisTip = him(c, SIDE, t, {
    z: -2.15,
    pose:
      t > 7 && !first
        ? change(ready, { head: -34 })
        : t > 2.6 && first
          ? stroke(t, 3.6, drive, ready)
          : stroke(t, smashAt, smashed, ready),
    mood: (first ? t > HIT + 0.3 : t > HIT2 + 0.3) ? 'oh' : 'plain',
  });
  const k = SIDE.px(0, 0, 2.4),
    me = runner(
      t,
      [
        [5.15, 0, 2.15],
        [5.75, 0, 2.62],
      ],
      1.76 * k,
      k,
    );
  const myTip = you(c, SIDE, t, {
    z: me.at[1],
    pose: first
      ? stroke(t, HIT, block, ready)
      : stroke(t, HIT2, lobbed, me.pose, 1.1),
    mood: t > (first ? HIT : HIT2) + 0.3 ? 'happy' : 'plain',
  });
  tableNet(c, SIDE);
  if (!first || t < 3.6)
    flies(c, SIDE, t, legs, {
      kind: 'pingpong',
      ground: under,
      meets: first
        ? [
            [1.05, hisTip],
            [HIT, myTip],
          ]
        : [
            [5, hisTip],
            [HIT2, myTip],
          ],
    });
  burst(c, ...hisTip, between(t, smashAt, smashAt + 0.35), 46);
  const held = during(t, 5.2, 6.75, 0.08);
  choices(
    c,
    [
      {
        key: 'left',
        word: 'Counter',
        down: first ? 0 : during(t, LOB, LOB + 0.3, 0.08),
      },
      { key: 'right', word: 'Smash' },
      {
        key: 'Space',
        word: 'Block',
        tip: first,
        down: during(t, BLOCK, BLOCK + 0.3, 0.08),
      },
      { key: 'S', word: 'Hold: lob', tip: !first, down: held },
    ],
    {
      y: 82,
      size: 1.45,
      show: first
        ? pop(t, 1.05, 0.25) * (1 - between(t, 3.2, 3.4))
        : pop(t, 5, 0.25) * (1 - between(t, 7.1, 7.3)),
    },
  );
  stamp(
    c,
    'tick',
    480,
    158,
    pop(t, first ? 2.7 : 7.4) * (1 - (first ? between(t, 4, 4.2) : 0)),
  );
  strip(c, {
    ...SCORE,
    you: 3,
    them: 2,
    middle: first ? 'Rally 5' : 'Rally 7',
    serves: 'you',
  });
}

// ---- 6

function winning(c: C, t: number) {
  const SERVE = 1.6,
    HIT = 2.05,
    won = t > 5.4;
  const mine = 3 + (t > 4.4 ? 1 : 0) + (t > 5.25 ? 1 : 0);
  fromBehind(c, t, mine, 2);
  const legs = shot(
    HIT,
    3.5,
    [0.35, 1.05, 1.75],
    [-0.05, -0.8],
    FAR,
    0.18,
    0.1,
  );
  const hisTip = him(c, BEHIND, t, {
    x: -0.1,
    z: -2.15,
    turn: 95,
    pose: won ? sad : stroke(t, 3.5, drive, ready),
    mood: won ? 'sad' : 'plain',
  });
  tennisTable(c, BEHIND);
  tableNet(c, BEHIND);
  const serves = {
    ball: 'pingpong' as const,
    free: t > SERVE,
    hand: [0, 0] as [number, number],
  };
  const myTip = you(c, BEHIND, t, {
    ...(t < HIT ? { serves } : {}),
    x: -0.2,
    z: 2.15,
    turn: won ? 60 : 285,
    pose: won ? cheer : stroke(t, HIT, wideDrive, t < HIT ? serveReady : ready),
    mood: won ? 'happy' : 'plain',
  });
  if (t > HIT && t < 3.5)
    flies(c, BEHIND, t, legs, {
      kind: 'pingpong',
      ground: under,
      size: 0.8,
      meets: [
        [HIT, myTip],
        [3.5, hisTip],
      ],
    });
  else if (serves.free && t <= HIT) {
    // Out of the hand, up, and onto the paddle.
    const u = between(t, SERVE, HIT, ease.linear);
    ball(
      c,
      'pingpong',
      lerp(serves.hand[0], myTip[0], u),
      lerp(serves.hand[1], myTip[1], u) - 260 * u * (1 - u),
      10,
    );
  }
  word(
    c,
    'Your serve',
    pop(t, 0.3) * (1 - between(t, SERVE, SERVE + 0.15)),
    452,
  );
  strip(c, {
    ...SCORE,
    you: mine,
    them: 2,
    middle: 'To 5',
    serves: 'you',
    bump: Math.max(during(t, 4.4, 4.8), during(t, 5.25, 5.7)),
  });
  if (won) confetti(c, t, 5.4);
  banner(c, 'You win!', between(t, 5.45, 5.75), undefined, 62);
}
const serveReady = change(stand, {
  lean: 14,
  armR: [-10, 34, 40],
  armL: [50, 48, 34],
  legR: [10, 10, 24],
  legL: [16, 10, 26],
});

const tutorial: Tutorial = {
  id: 'tabletennis',
  theme: { back: '#8fa6bf', main: '#1d4f9a', accent: '#ffd23f' },
  steps: [
    {
      title: 'One bounce on his half',
      text: 'Hit the ball over the net onto his half. When he cannot hit it back, the point is yours. You move by yourself.',
      seconds: 7,
      draw: aimOfIt,
    },
    {
      title: 'Click in the green',
      text: 'Click when the ball on the bar is in the green. Too early or too late, and it goes into the net or out.',
      seconds: 8.5,
      keys: [
        {
          key: 'Left click',
          down: [
            [CLICK, CLICK + 0.3],
            [EARLY, EARLY + 0.3],
          ],
        },
      ],
      draw: timing,
    },
    {
      title: 'Aim where he is not',
      text: 'The ball goes to the yellow ring. Move the ring with the mouse, or hold A or D. Then click in the green.',
      seconds: 7,
      keys: [
        { key: 'Mouse', down: [[0.7, 2.3]] },
        { key: 'Left click', down: [[3, 3.3]] },
      ],
      draw: aiming,
    },
    {
      title: 'Smash the high ones',
      text: 'Right click is the smash. It wins points when the ball comes high. A low one only goes into the net.',
      seconds: 8.5,
      keys: [
        {
          key: 'Right click',
          down: [
            [SMASHED, SMASHED + 0.3],
            [LOW, LOW + 0.3],
          ],
        },
      ],
      draw: smashing,
    },
    {
      title: 'Follow the green word',
      text: 'It shows a good choice. Space blocks his smash. If you must run far: hold S and click, a high lob gives you time.',
      seconds: 8.8,
      keys: [
        { key: 'Space', down: [[2.05, 2.35]] },
        { key: 'Hold S', down: [[5.2, 6.75]] },
        { key: 'Left click', down: [[6.35, 6.65]] },
      ],
      draw: greenWord,
    },
    {
      title: 'Serve and win',
      text: '“Your serve”: click when you like. Every rally gives a point. First to 5 or 11 wins, two points ahead.',
      seconds: 8,
      keys: [{ key: 'Left click', down: [[1.6, 1.9]] }],
      draw: winning,
    },
  ],
};
export default tutorial;
