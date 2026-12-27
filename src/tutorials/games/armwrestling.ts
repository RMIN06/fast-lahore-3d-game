import {
  arrow,
  at,
  between,
  board,
  box,
  burst,
  chance,
  change,
  cheer,
  circle,
  clamp,
  clear,
  confetti,
  during,
  ease,
  glow,
  ink,
  label,
  line,
  looks,
  meter,
  oval,
  path,
  person,
  pop,
  shade,
  shake,
  shape,
  shoutOut,
  sit,
  skins,
  sparkle,
  stamp,
  stand,
  text,
  through,
  wash,
} from '../kit';
import type { C, Mood, Point } from '../kit';
import type { Tutorial } from '../types';

// Arm wrestling, seen as in the game: over your own shoulder, your hand pushes
// to the left. Rings, colours and signs are those of the game
// (src/minigames/armwrestling): white closes, green is the moment, orange
// warns, red is the push of the other one.

/** Where the elbows stand, and how long the arm is from there to the grip. */
const X = 520,
  Y = 388,
  ARM = 136;
/** The small ring round the hands, and how far away the big one begins. */
const RING = 80,
  WIDE = 190;
const WHITE = '#ffffff',
  GREEN = '#7dff9b',
  AMBER = '#ffb347',
  RED = '#ff5a4a',
  BLUE = '#8fc0ff';
const MINE = skins[1],
  HIS = '#94603c',
  SHIRT = '#8a6236';

/** -1 your hand is on the table, 1 the other one is. */
const turnOf = (lean: number) => (Math.abs(lean) >= 1 ? lean * 82 : lean * 68);
function gripAt(lean: number): Point {
  const a = (turnOf(lean) * Math.PI) / 180;
  return [X - Math.sin(a) * ARM, Y - 6 - Math.cos(a) * ARM];
}

/** A part of an arm: thick where it begins, thinner where it ends. */
function tube(
  c: C,
  a: Point,
  ra: number,
  b: Point,
  rb: number,
  color: string,
): void {
  const n = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const way = (big: number) => {
    c.beginPath();
    c.arc(a[0], a[1], ra * big, n + Math.PI / 2, n - Math.PI / 2);
    c.arc(b[0], b[1], rb * big, n - Math.PI / 2, n + Math.PI / 2);
    c.closePath();
  };
  way(1);
  c.lineJoin = 'round';
  c.lineWidth = 6;
  c.strokeStyle = shade(color, -0.45);
  c.stroke();
  c.fillStyle = shade(color, -0.08);
  c.fill();
  c.save();
  c.translate(-ra * 0.2, -ra * 0.12);
  way(0.6);
  c.fillStyle = shade(color, 0.12);
  c.fill();
  c.restore();
}

function wall(c: C) {
  wash(c, 0, 0, 960, 320, '#8d4f40', '#7a4236');
  // Bricks, one row shifted against the next.
  for (let row = 0; row < 15; row += 1)
    for (let i = -1; i < 14; i += 1) {
      const n = chance(row * 17 + i);
      c.fillStyle = n > 0.5 ? '#96584a' : n > 0.2 ? '#84493c' : '#a0634f';
      c.fillRect(i * 74 + (row % 2) * 37 + 2, row * 21 + 2, 70, 17);
    }
  // The turquoise band of the library.
  box(c, -10, 58, 980, 34, 0, '#1f7f88', shade('#1f7f88', -0.4), 3);
  c.beginPath();
  for (let x = -10; x < 970; x += 26) {
    c.moveTo(x, 61);
    c.lineTo(x + 26, 89);
    c.moveTo(x + 26, 61);
    c.lineTo(x, 89);
  }
  c.strokeStyle = '#6cc6c6';
  c.lineWidth = 3;
  c.stroke();
  wash(c, 0, 316, 960, 224, '#a39280', '#867462');
  c.fillStyle = 'rgba(30,25,40,.2)';
  c.fillRect(0, 316, 960, 8);
}

const FRIENDS = [
  [92, looks.boy, 22],
  [246, looks.boyThree, 40],
  [800, looks.boyTwo, 146],
  [914, looks.cook, 160],
] as const;

function table(c: C) {
  const top: Point[] = [
    [270, 322],
    [780, 322],
    [884, 474],
    [150, 474],
  ];
  for (const x of [192, 832])
    box(c, x - 11, 480, 22, 90, 3, '#59606c', ink.dark, 3);
  shape(
    c,
    [
      [150, 474],
      [884, 474],
      [884, 498],
      [150, 498],
    ],
    '#6f7883',
    ink.dark,
    3.5,
  );
  shape(c, top, '#a7b0b8', ink.dark, 3.5);
  line(c, 238, 388, 814, 388, '#e9edf0', 5);
  // The pad under the elbows.
  shape(
    c,
    [
      [X - 52, 362],
      [X + 52, 362],
      [X + 62, 420],
      [X - 62, 420],
    ],
    '#2b3f8c',
    '#e9edf0',
    4,
  );
}

interface Look {
  lean: number;
  /** 0..1: how hard both of them work. */
  work?: number;
  /** Face of the other one. */
  mood?: Mood;
  /** The friends throw their arms up: 0..1. */
  joy?: number;
  /** Nobody stands on the left: signs hang there. */
  room?: boolean;
  /** Drawn on the table, under the arms. */
  marks?: (c: C) => void;
}
/** Everything but the signs; gives back where the hands are. */
function scene(c: C, t: number, look: Look): Point {
  const { work = 0.4, joy = 0 } = look;
  const done = Math.abs(look.lean) >= 1;
  const lean = done
    ? look.lean
    : clamp(
        look.lean +
          work * 0.02 * (Math.sin(t * 41) + 0.6 * Math.sin(t * 67)) * 0.7,
        -0.99,
        0.99,
      );
  wall(c);
  FRIENDS.forEach(([x, who, turn], i) => {
    if (look.room && x < X) return;
    const hop = joy * Math.abs(Math.sin(t * 6 + i)) * 0.03;
    person(c, {
      x,
      y: 378,
      h: 318,
      look: who,
      turn,
      t: t + i,
      pose: joy > 0.5 ? change(cheer, { lift: hop }) : stand,
      mood: joy > 0.5 ? 'happy' : 'plain',
    });
  });
  // The other one sits behind the table; this arm of his is drawn below.
  const side = -lean * 7;
  const his = person(c, {
    x: 688,
    y: 420,
    h: 540,
    hip: [692, 436],
    look: { wear: 'shirt', top: SHIRT, bottom: '#39404f', skin: HIS },
    turn: 96,
    pose: change(sit, { lean: 12, side, head: 6 }),
    hands: { right: [648, 470], left: [772, 480] },
    mood: look.mood ?? 'plain',
    t,
  });
  table(c);
  look.marks?.(c);

  const grip = gripAt(lean),
    turn = -turnOf(lean),
    a = (turn * Math.PI) / 180;
  const on = (x: number, y: number): Point => [
    grip[0] + x * Math.cos(a) - y * Math.sin(a),
    grip[1] + x * Math.sin(a) + y * Math.cos(a),
  ];
  c.fillStyle = 'rgba(16,20,48,.2)';
  c.beginPath();
  c.ellipse((grip[0] + X) / 2, Y + 14, 40 + 50 * Math.abs(lean), 12, 0, 0, 7);
  c.fill();
  // His arm: a short sleeve, then skin.
  const shoulder: Point = [his.chest[0] - 50, his.chest[1] + 14],
    elbow: Point = [X + 14, Y - 14];
  tube(c, shoulder, 27, elbow, 21, SHIRT);
  tube(c, elbow, 21, on(-9, 20), 15, HIS);

  // You, from behind.
  person(c, {
    x: 280,
    y: 700,
    h: 660,
    hip: [276, 712],
    look: looks.you,
    turn: 288,
    pose: change(sit, { lean: 12, side: lean * -5, head: 4 }),
    hands: { right: [292, 640], left: [190, 690] },
    t,
  });
  const mine: Point = [X - 2, Y + 8];
  tube(c, [336, 520], 34, mine, 25, looks.you.top);
  tube(c, mine, 25, on(8, 26), 17, looks.you.top);

  at(c, grip[0], grip[1], { turn }, () => {
    const edge = (color: string) => shade(color, -0.5);
    box(c, -34, -34, 42, 52, 17, HIS, edge(HIS), 3);
    box(c, -8, -31, 38, 52, 17, MINE, edge(MINE), 3);
    // His fingers lie round the back of your hand.
    for (let i = 0; i < 4; i += 1)
      box(c, 13, -27 + i * 10.5, 21, 11, 5.5, HIS, edge(HIS), 2.4);
    // Your thumb.
    at(c, -2, -20, { turn: -18 }, () =>
      box(c, -22, -9, 34, 15, 7.5, shade(MINE, 0.08), edge(MINE), 2.6),
    );
  });
  return [X - Math.sin((turnOf(look.lean) * Math.PI) / 180) * ARM, grip[1]];
}

/** A ring as the game draws it. */
function hoop(c: C, p: Point, r: number, color: string, show = 1) {
  if (show <= 0) return;
  const w = Math.max(6, r * 0.075);
  c.save();
  c.globalAlpha *= show;
  circle(c, p[0], p[1], r, undefined, 'rgba(12,16,44,.45)', w + 5);
  circle(c, p[0], p[1], r, undefined, color, w);
  c.restore();
}
/** The sign over the hands: who is ahead, the word, and its key. */
function sign(c: C, p: Point, key: string, word: string, lit = false) {
  const push = word === 'PUSH',
    color = push ? GREEN : BLUE;
  const lean = clamp((X - p[0]) / ARM, -1, 1);
  at(c, clamp(p[0], 130, 750), Math.max(66, p[1] - 196), {}, () => {
    box(
      c,
      -118,
      -58,
      236,
      116,
      18,
      '#0c1130',
      push && lit ? GREEN : '#f3eee4',
      push && lit ? 4 : 2.5,
    );
    // Your side is on the left.
    const arc = (from: number, to: number, colour: string) => {
      c.beginPath();
      c.arc(0, 92, 132, Math.min(from, to), Math.max(from, to));
      c.lineWidth = 9;
      c.lineCap = 'round';
      c.strokeStyle = colour;
      c.stroke();
    };
    const middle = -Math.PI / 2,
      now = middle - lean * 0.66;
    arc(middle - 0.66, middle + 0.66, 'rgba(243,238,228,.25)');
    arc(middle, now, lean > 0 ? '#ff9d8a' : '#8cc4ee');
    circle(
      c,
      Math.cos(now) * 132,
      92 + Math.sin(now) * 132,
      9,
      '#f3eee4',
      '#0c1130',
      3,
    );
    c.save();
    c.globalAlpha *= lit || !push ? 1 : 0.75;
    text(c, word, 0, -4, { size: 40, color });
    c.restore();
    text(c, key, 0, 36, { size: 22, color: '#f3eee4' });
  });
}

/** One white ring: begins, meets the hands at `meets`, and the click. */
interface Push {
  from: number;
  meets: number;
  click: number;
  well: boolean;
}
function pushRing(c: C, t: number, p: Point, r: Push) {
  const gone = r.click + 0.55;
  if (t < r.from || t > gone) return;
  const hit = t >= r.click;
  const near = Math.abs(t - r.meets) < 0.16;
  const color = hit ? (r.well ? GREEN : RED) : near ? GREEN : WHITE;
  const flash = hit ? 1 - between(t, r.click, r.click + 0.4) : 0;
  const show = 1 - between(t, gone - 0.2, gone);
  if (hit && r.well) glow(c, p[0], p[1], 150, GREEN, 0.7 * flash);
  hoop(c, p, RING * (1 + 0.18 * flash), color, show);
  if (!hit)
    hoop(
      c,
      p,
      RING + WIDE * clamp(1 - (t - r.from) / (r.meets - r.from)),
      color,
    );
  sign(c, p, 'left click', 'PUSH', near || (hit && r.well));
}

/** One push of the other one: orange warns, red pushes. */
interface Attack {
  from: number;
  push: number;
  over: number;
}
function blockRing(c: C, t: number, p: Point, r: Attack, held: boolean) {
  if (t < r.from || t > r.over) return;
  const now = t >= r.push,
    left = now ? 1 - (t - r.push) / (r.over - r.push) : 1;
  const color = now ? RED : AMBER;
  glow(c, p[0], p[1], 170, color, 0.35);
  hoop(c, p, RING, color);
  hoop(
    c,
    p,
    RING * (1.15 + 0.6 * left) + (now ? 0 : 7 * Math.sin(t * 18)),
    held ? GREEN : color,
  );
  sign(c, p, 'right button', 'HOLD', held);
}

// ---- 1

function goal(c: C, t: number) {
  const lean = through(t, [
    [0.7, 0],
    [1.5, 0.3],
    [2.1, 0.12],
    [3, 0.62],
    [3.4, 0.55],
    [4, 1],
  ]);
  const down = t >= 4;
  const [dx, dy] = shake(t, 4, 8);
  c.translate(dx, dy);
  const p = scene(c, t, {
    lean: down ? 1 : lean,
    work: down ? 0 : between(t, 0.4, 0.8),
    mood: down ? 'sad' : t > 2.4 ? 'oh' : 'plain',
    joy: down ? 1 : 0,
    marks: () => {
      const beat = 1 + 0.06 * Math.sin(t * 5);
      oval(c, 384, 372, 60 * beat, 22 * beat, clear(ink.green, 0.55), WHITE, 4);
      oval(c, 690, 392, 56, 21, clear(ink.red, 0.45), WHITE, 4);
      text(c, 'you win', 393, 408, {
        size: 22,
        color: '#fff',
        edge: '#1d6b40',
      });
      text(c, 'you lose', 764, 440, {
        size: 24,
        color: '#fff',
        edge: '#8f2a22',
      });
    },
  });
  if (!down)
    path(
      c,
      [
        [p[0] - 46, p[1] - 14],
        [Math.min(p[0] - 60, 402), (p[1] + 350) / 2 - 24],
        [366, 350],
      ],
      {
        t,
        color: ink.yellow,
        width: 8,
        head: true,
        show: between(t, 0.2, 0.7) * (1 - between(t, 3, 3.3)),
      },
    );
  burst(c, 384, 366, between(t, 4, 4.5), 90);
  if (t < 3.8) {
    label(c, 'you', 262, 334, { show: pop(t, 0.2), back: '#127f8b' });
    label(c, 'Zain', 692, 132, { show: pop(t, 0.35), back: '#6d4a26' });
  }
  shoutOut(c, 'Down! You win', 470, 120, during(t, 4.1, 6.5), GREEN, 60);
}

// ---- 2: slowly

const SLOW: Push = { from: 0.5, meets: 3.7, click: 3.75, well: true };
function wait(c: C, t: number) {
  const lean = 0.34 * between(t, 3.8, 4.4, ease.out);
  const p = scene(c, t, {
    lean,
    work: t > 3.7 && t < 4.6 ? 1 : 0.35,
    mood: t > 3.9 ? 'oh' : 'plain',
  });
  pushRing(c, t, p, SLOW);
  // Small arrows show where the ring goes.
  const k = clamp((t - SLOW.from) / (SLOW.meets - SLOW.from));
  if (k > 0 && k < 0.8) {
    const r = RING + WIDE * (1 - k);
    for (const a of [-30, 210, 150, 30]) {
      const x = Math.cos((a * Math.PI) / 180),
        y = Math.sin((a * Math.PI) / 180);
      arrow(
        c,
        [p[0] + x * (r - 12), p[1] + y * (r - 12)],
        [p[0] + x * (r - 44), p[1] + y * (r - 44)],
        { color: ink.yellow, width: 6 },
      );
    }
  }
  if (t > 0.7 && t < 3.45)
    label(c, 'wait …', 832, 214, { size: 30, show: pop(t, 0.7) });
  shoutOut(c, 'Now!', 826, 214, during(t, 3.5, 4.6, 0.12), GREEN, 76);
  if (t > 4.5) {
    label(c, 'Exactly right!', p[0] + 20, 78, {
      size: 28,
      back: '#23774a',
      show: pop(t, 4.6),
    });
    arrow(c, [p[0] - 54, p[1] - 6], [p[0] - 124, p[1] + 40], {
      color: GREEN,
      width: 10,
      bow: -14,
      show: between(t, 4.6, 5),
    });
  }
}

// ---- 3: wrong, then right

const EARLY: Push = { from: 0.5, meets: 1.75, click: 1.1, well: false };
const RIGHT: Push = { from: 3.2, meets: 4.45, click: 4.45, well: true };
function early(c: C, t: number) {
  const lean = through(
    t,
    [
      [1.1, 0],
      [1.6, -0.26],
      [4.45, -0.26],
      [5, 0.3],
    ],
    ease.out,
  );
  const p = scene(c, t, {
    lean,
    work: (t > 1.1 && t < 1.8) || (t > 4.4 && t < 5.2) ? 1 : 0.35,
    mood: t > 1.2 && t < 3.4 ? 'happy' : t > 4.5 ? 'oh' : 'plain',
  });
  pushRing(c, t, p, EARLY);
  pushRing(c, t, p, RIGHT);
  const show = 1 - between(t, 2.9, 3.1);
  // Where the ring was when the click came: far too big.
  if (t >= 1.1 && t < 3.1)
    hoop(c, p, RING + WIDE * (1 - 0.6 / 1.25), RED, 0.7 * show);
  stamp(c, 'cross', 832, 196, pop(t, 1.2) * show, 44);
  label(c, 'Too early', 832, 268, {
    size: 28,
    show: pop(t, 1.3) * show,
    back: '#b5332a',
  });
  stamp(c, 'tick', 832, 196, pop(t, 4.55), 44);
  label(c, 'On green', 832, 268, {
    size: 28,
    show: pop(t, 4.65),
    back: '#23774a',
  });
}

// ---- 4: no block, then a block

const FREE: Attack = { from: 0.5, push: 1.25, over: 2.4 };
const HELD: Attack = { from: 3.7, push: 4.6, over: 5.9 };
const HOLD = [4.05, 5.95] as const;
function block(c: C, t: number) {
  const holds = t >= HOLD[0] && t < HOLD[1];
  const lean = through(
    t,
    [
      [1.25, 0],
      [2.4, -0.52],
      [4.6, -0.52],
      [5.9, -0.54],
    ],
    ease.linear,
  );
  const pushes = (t > 1.25 && t < 2.4) || (t > 4.6 && t < 5.9);
  const p = scene(c, t, {
    lean,
    work: pushes ? 1 : 0.3,
    room: true,
    mood: pushes
      ? 'angry'
      : t > 6
        ? 'oh'
        : t > 2.4 && t < 3.7
          ? 'happy'
          : 'plain',
  });
  blockRing(c, t, p, FREE, false);
  blockRing(c, t, p, HELD, holds);
  // The way he pushes, and the wall that stops him.
  if (pushes) {
    const k = 0.5 + 0.5 * Math.sin(t * 9);
    const from: Point = [p[0] - 214 + 16 * k, p[1] - 62],
      to: Point = [p[0] - 142 + 16 * k, p[1] - 22];
    arrow(c, from, to, { color: RED, width: 13, bow: 12 });
  }
  const first = 1 - between(t, 3.2, 3.4);
  label(c, 'orange: get ready', 212, 150, {
    size: 26,
    back: '#b36a14',
    show: Math.max(
      pop(t, 0.6) * (1 - between(t, 1.2, 1.3)),
      pop(t, 3.75) * (1 - between(t, 4.5, 4.6)),
    ),
  });
  label(c, 'red: the push', 212, 150, {
    size: 26,
    back: '#b5332a',
    show: Math.max(
      pop(t, 1.3) * (1 - between(t, 2.4, 2.5)),
      pop(t, 4.62) * (1 - between(t, 5.9, 6)),
    ),
  });
  stamp(c, 'cross', 212, 224, pop(t, 2.1) * first, 44);
  label(c, 'no block', 212, 150, {
    size: 28,
    show: pop(t, 2.55) * first,
    back: '#b5332a',
  });
  stamp(c, 'tick', 212, 224, pop(t, 5.8), 44);
  label(c, 'Blocked!', 212, 150, {
    size: 28,
    show: pop(t, 6.05),
    back: '#23774a',
  });
}

// ---- 5: holding makes tired

const TIRED: Attack = { from: 2, push: 2.7, over: 3.8 };
const FRESH: Attack = { from: 5.8, push: 6.5, over: 7.6 };
const LONG = [0.5, 3.9] as const,
  SHORT = [6.1, 7.65] as const;
function letGo(c: C, t: number) {
  const holds =
    (t >= LONG[0] && t < LONG[1]) || (t >= SHORT[0] && t < SHORT[1]);
  const strength = through(
    t,
    [
      [0.5, 1],
      [3.5, 0.06],
      [3.9, 0.02],
      [6.1, 0.76],
      [7.65, 0.34],
      [8.6, 0.6],
    ],
    ease.linear,
  );
  const lean = through(
    t,
    [
      [2.7, 0],
      [3.8, -0.44],
      [6.5, -0.44],
      [7.6, -0.47],
    ],
    ease.linear,
  );
  const pushes = (t > 2.7 && t < 3.8) || (t > 6.5 && t < 7.6);
  const p = scene(c, t, {
    lean,
    work: pushes ? 1 : 0.3,
    room: true,
    mood: pushes ? 'angry' : t > 3.8 && t < 5.6 ? 'happy' : 'plain',
  });
  blockRing(c, t, p, TIRED, holds);
  blockRing(c, t, p, FRESH, holds);
  const low = strength < 0.3;
  box(c, 62, 118, 300, 112, 18, 'rgba(12,17,48,.88)', '#f3eee4', 2.5);
  text(c, 'your strength', 212, 146, { size: 26, color: ink.white });
  at(c, 212, 188, { size: low ? 1 + 0.03 * Math.sin(t * 16) : 1 }, () =>
    meter(c, {
      x: 0,
      y: 0,
      w: 246,
      h: 30,
      value: strength,
      color: low ? ink.red : strength < 0.55 ? ink.orange : ink.green,
    }),
  );
  const off = (a: number, b: number) =>
    pop(t, a) * (1 - between(t, b - 0.15, b));
  label(c, 'holds all the time', 212, 262, { size: 26, show: off(0.7, 3) });
  label(c, 'too tired to block', 212, 262, {
    size: 26,
    back: '#b5332a',
    show: off(3, 4.6),
  });
  stamp(c, 'cross', 420, 172, off(3.4, 4.6), 40);
  label(c, 'let go: it comes back', 212, 262, {
    size: 26,
    back: '#23774a',
    show: off(4.6, 6.2),
  });
  label(c, 'hold only now', 212, 262, {
    size: 26,
    back: '#23774a',
    show: pop(t, 6.3),
  });
  stamp(c, 'tick', 420, 172, pop(t, 7.6), 40);
}

// ---- 6

const LAST: readonly Push[] = [
  { from: 0.4, meets: 1.4, click: 1.4, well: true },
  { from: 2.2, meets: 3.2, click: 3.2, well: true },
];
function win(c: C, t: number) {
  const down = t >= 3.6;
  const lean = through(
    t,
    [
      [1.4, 0.3],
      [1.9, 0.62],
      [3.2, 0.6],
      [3.6, 1],
    ],
    ease.linear,
  );
  c.save();
  const [dx, dy] = shake(t, 3.6, 9);
  c.translate(dx, dy);
  const p = scene(c, t, {
    lean: down ? 1 : lean,
    work: down ? 0 : 0.6,
    mood: down ? (t > 5 ? 'plain' : 'sad') : 'oh',
    joy: down ? 1 : 0,
  });
  c.restore();
  for (const r of LAST) if (t < 3.6) pushRing(c, t, p, r);
  burst(c, p[0], p[1], between(t, 3.6, 4.1), 100);
  board(c, `You ${t < 4 ? 1 : 2} : 1 Zain`, 160, 44);
  confetti(c, t, 3.9);
  shoutOut(c, 'You win!', 520, 150, pop(t, 4.1), ink.yellow, 88);
  if (t > 4) sparkle(c, 160, 44, 110, t);
}

const tutorial: Tutorial = {
  id: 'armwrestling',
  theme: { back: '#6b3a30', main: '#c0503f', accent: '#7dff9b' },
  steps: [
    {
      title: 'Push to the left',
      text: 'Press the other hand down on the left side of the table. If your own hand goes down on the right, you lose the round.',
      seconds: 6.5,
      draw: goal,
    },
    {
      title: 'Wait for the green ring',
      text: 'A white ring closes round the hands. When it meets the small ring, both turn green and PUSH lights up. Click then.',
      seconds: 6.5,
      keys: [{ key: 'Left click', down: [[3.75, 4.1]] }],
      draw: wait,
    },
    {
      title: 'Not before, not after',
      text: 'One click for each ring. Too early or too late, and your own hand goes back. So watch the ring, not the faces.',
      seconds: 6.5,
      keys: [
        {
          key: 'Left click',
          down: [
            [1.1, 1.35],
            [4.45, 4.75],
          ],
        },
      ],
      draw: early,
    },
    {
      title: 'Orange and red: block!',
      text: 'Orange and HOLD warn you: a push is coming. Hold the right mouse button until the red ring is gone, and your hand stays.',
      seconds: 7.6,
      keys: [{ key: 'Hold right mouse', down: [HOLD] }],
      draw: block,
    },
    {
      title: 'Then let go',
      text: 'Holding costs strength, and a tired arm blocks badly. Let go as soon as the red ring is gone, then it comes back.',
      seconds: 8.8,
      keys: [{ key: 'Hold right mouse', down: [LONG, SHORT] }],
      draw: letGo,
    },
    {
      title: 'Win two rounds',
      text: 'Every push on green brings the other hand lower. On the table wins the round, and two rounds win the match.',
      seconds: 7.5,
      keys: [
        {
          key: 'Left click',
          down: [
            [1.4, 1.65],
            [3.2, 3.45],
          ],
        },
      ],
      draw: win,
    },
  ],
};
export default tutorial;
