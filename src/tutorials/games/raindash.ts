import {
  at,
  between,
  box,
  building,
  burst,
  chance,
  change,
  cheer,
  circle,
  clear,
  countDots,
  during,
  ease,
  glow,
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
  paper,
  path,
  person,
  point,
  pop,
  poses,
  rain,
  ring,
  room,
  run,
  shade,
  shadow,
  shake,
  shape,
  shoutOut,
  sky,
  sparkle,
  speech,
  stamp,
  stand,
  steps,
  table,
  text,
  through,
  tree,
  upper,
  walk,
  wave,
} from '../kit';
import type { C, Point, Pose } from '../kit';
import type { Tutorial } from '../types';

// Rain dash: carry the assignment through the storm. The rules are those of
// src/minigames/world/rain/rules.ts: hold the mouse in a gust, E three times
// for an umbrella that turned over (a roof brings it back as well), blue rings
// are dry, Space over water.

const GROUND = 470,
  H = 208;
const GREEN = '#2a8066',
  CREAM = '#efe6cf',
  DRY = '#7fe3e0',
  WATER = '#4a7391';

// ---- things of this game

/** The green and cream umbrella; 0, 0 is the hand, `over` 1 is inside out. */
function umbrella(
  c: C,
  [x, y]: Point,
  how: { turn?: number; over?: number; size?: number; shut?: number } = {},
) {
  const { turn = 0, over = 0, size = 1, shut = 0 } = how;
  at(c, x, y, { turn, size }, () => {
    const top = -132,
      w = lerp(lerp(104, 74, over), 13, shut),
      // Where the edge of the cloth is: below the tip, or above it.
      edge = lerp(lerp(top + 42, top - 46, over), top + 96, shut);
    line(c, 0, 20, 0, top - 10, ink.dark, 8);
    line(c, 0, 20, 0, top - 10, '#c3c8cc', 4);
    box(c, -4.5, 0, 9, 27, 4, '#6a3b1e', ink.dark, 2);
    const cut = [-1, -0.62, -0.22, 0.22, 0.62, 1];
    for (let i = 0; i < 5; i += 1) {
      const a = cut[i]! * w,
        b = cut[i + 1]! * w,
        bow = (edge - top) * 0.05;
      c.beginPath();
      c.moveTo(0, top);
      c.quadraticCurveTo(a * 0.86, top + bow, a, edge);
      c.quadraticCurveTo((a + b) / 2, edge - 11 * (1 - 2 * over), b, edge);
      c.quadraticCurveTo(b * 0.86, top + bow, 0, top);
      c.closePath();
      const color = i % 2 ? CREAM : GREEN;
      c.fillStyle = over > 0.5 ? shade(color, -0.16) : color;
      c.fill();
      c.lineJoin = 'round';
      c.lineWidth = 3;
      c.strokeStyle = ink.dark;
      c.stroke();
    }
    if (over > 0.5)
      for (const s of [-1, -0.45, 0.45, 1])
        line(c, 0, top + 26, s * w * 0.8, edge + 12, '#dfe3e6', 2.5);
  });
}
/** The blue file with the assignment. `wet` 0..1. */
function file(c: C, x: number, y: number, w: number, wet = 0, turn = 0) {
  at(c, x, y, { turn }, () => {
    const h = w * 1.3;
    box(c, -w / 2, -h / 2, w, h, 4, '#35506b', ink.dark, 2.5);
    box(
      c,
      -w * 0.4,
      -h * 0.4,
      w * 0.8,
      h * 0.8,
      2,
      wet > 0.4 ? '#c9cfc9' : '#fbfaf4',
    );
    for (let i = 0; i < 4; i += 1)
      line(
        c,
        -w * 0.28,
        h * (-0.22 + i * 0.15),
        w * (i ? 0.28 : 0.1),
        h * (-0.22 + i * 0.15),
        wet > 0.4 ? '#9aa8b4' : '#5b6796',
        2.4,
      );
  });
}
/** You with umbrella and file. */
function you(
  c: C,
  x: number,
  how: {
    y?: number;
    pose?: Pose;
    t: number;
    /** Both hands on the stick, low against the wind. */
    tight?: number;
    over?: number;
    bend?: number;
    wet?: number;
    mood?: 'plain' | 'happy' | 'oh' | 'sad';
    turn?: number;
  },
) {
  const {
    y = GROUND,
    pose = stand,
    t,
    tight = 0,
    over = 0,
    bend = 0,
    wet = 0,
  } = how;
  const bob = Math.sin(t * 9) * 1.5,
    s = how.turn === 180 ? -1 : 1;
  const grip: Point = [
    x + s * lerp(30, 40, tight),
    y - H * lerp(0.63, 0.6, tight) + bob,
  ];
  const shiver = bend * Math.sin(t * 47) * 3;
  const hold: Point =
    tight > 0.5 ? [grip[0] - s * 1, grip[1] + 18] : [x + s * 24, y - H * 0.46];
  umbrella(c, grip, {
    turn: s * (lerp(-6, 24, tight) - 30 * bend * (1 - tight)) + shiver,
    over,
  });
  const j = person(c, {
    x,
    y,
    h: H,
    look: looks.you,
    t,
    pose,
    turn: how.turn ?? 0,
    mood: how.mood ?? 'plain',
    hands: { right: grip, left: hold },
  });
  // Under the arm while both hands are needed.
  if (tight > 0.5) file(c, x - s * 4, y - H * 0.56, 36, wet, s * 14);
  else file(c, hold[0] + s * 6, hold[1] - 6, 42, wet, s * 8);
  return j;
}
/** The storm over the campus. `heavy` 0..1, `wind` tilts the rain. */
function storm(c: C, t: number) {
  sky(c, 'rain', t, 392);
  hills(c, 392, '#6f8f86', 5, 46);
  land(c, 390, '#6c8f62');
  c.fillStyle = '#a79f98';
  c.fillRect(0, 432, 960, 108);
  c.strokeStyle = 'rgba(70,72,90,.28)';
  c.lineWidth = 2;
  c.beginPath();
  for (let i = -2; i < 14; i += 1) {
    c.moveTo(i * 80 + 60, 432);
    c.lineTo(i * 104 - 40, 540);
  }
  c.moveTo(0, 462);
  c.lineTo(960, 462);
  c.moveTo(0, 500);
  c.lineTo(960, 500);
  c.stroke();
  // The wet stones shine.
  for (let i = 0; i < 9; i += 1)
    oval(
      c,
      chance(i + 3) * 960,
      446 + chance(i + 30) * 84,
      70,
      5,
      'rgba(226,238,248,.22)',
    );
}
/** Rings of drops on the ground, and the rain itself. */
function pours(c: C, t: number, heavy = 0.7, wind = 0) {
  for (let i = 0; i < 16; i += 1) {
    const k = loop(t * 1.4 + chance(i), 1);
    oval(
      c,
      chance(i + 60) * 960,
      440 + chance(i + 90) * 92,
      3 + 15 * k,
      (3 + 15 * k) * 0.3,
      undefined,
      `rgba(236,246,255,${0.6 * (1 - k)})`,
      2,
    );
  }
  if (!wind) return rain(c, t, heavy);
  c.save();
  c.translate(480, 270);
  c.transform(1, 0, -0.55 * wind, 1, 0, 0);
  c.scale(1.35, 1.1);
  c.translate(-480, -270);
  rain(c, t * 1.2, heavy);
  c.restore();
}
function puddle(c: C, x: number, y: number, r: number, t: number) {
  oval(c, x, y, r + 5, (r + 5) * 0.2, 'rgba(40,50,74,.35)');
  oval(c, x, y, r, r * 0.19, WATER, shade(WATER, -0.35), 3);
  oval(c, x - r * 0.2, y - r * 0.05, r * 0.5, r * 0.05, 'rgba(230,244,255,.5)');
  const k = loop(t, 1.1);
  oval(
    c,
    x + r * 0.35,
    y,
    r * 0.35 * k,
    r * 0.07 * k,
    undefined,
    `rgba(255,255,255,${0.7 * (1 - k)})`,
    2.5,
  );
}
/** The five pages of the real screen: dry ones are white, lost ones crossed out. */
function pages(c: C, x: number, y: number, dry: number, lost = 0) {
  box(c, x - 156, y - 26, 312, 60, 14, 'rgba(12,16,44,.25)');
  box(c, x - 156, y - 30, 312, 60, 14, ink.dark, ink.white, 2.5);
  for (let i = 0; i < 5; i += 1) {
    const px = x + (i - 2) * 58,
      on = Math.min(1, Math.max(0, dry - i)),
      gone = i >= 5 - lost;
    box(c, px - 24, y - 18, 48, 36, 6, '#3a4676');
    if (on > 0)
      at(c, px, y, { size: ease.back(on) }, () =>
        box(c, -24, -18, 48, 36, 6, '#f3eee4'),
      );
    text(c, `p.${i + 1}`, px, y + 1, {
      size: 20,
      color: on > 0.5 ? '#151d4a' : '#9aa5cc',
    });
    if (gone) line(c, px - 19, y + 12, px + 19, y - 12, ink.red, 5);
  }
}
/** What stands at the top of the real screen: arrow and metres. */
function arrowTo(c: C, words: string, show = 1) {
  if (show <= 0) return;
  at(c, 420, 122, { size: show }, () => {
    box(c, -112, -23, 224, 46, 23, 'rgba(12,17,48,.88)');
    at(c, -84, 0, { turn: 90 }, () =>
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
    text(c, words, 16, 1, { size: 22, color: ink.white });
  });
}
/** Leaves and lines of a gust, from the right to the left. */
function wind(c: C, t: number, show: number) {
  if (show <= 0) return;
  c.save();
  c.globalAlpha = show;
  for (let i = 0; i < 9; i += 1) {
    const x = 1060 - loop(t * 1.2 + chance(i), 1) * 1240,
      y = 150 + chance(i + 40) * 290 + Math.sin(t * 6 + i) * 10;
    if (i % 3 === 0)
      at(c, x, y, { turn: t * 300 + i * 50 }, () =>
        oval(c, 0, 0, 11, 5, '#7fa65a', shade('#7fa65a', -0.4), 2),
      );
    else {
      c.beginPath();
      c.moveTo(x, y);
      c.bezierCurveTo(x + 50, y - 14, x + 90, y + 14, x + 150, y);
      c.lineWidth = 4;
      c.lineCap = 'round';
      c.strokeStyle = 'rgba(255,255,255,.75)';
      c.stroke();
    }
  }
  c.restore();
}
/** Water that is thrown up at x, y; `k` 0..1. */
function splash(c: C, x: number, y: number, k: number, r = 80) {
  if (k <= 0 || k >= 1) return;
  for (let i = 0; i < 16; i += 1) {
    const a = Math.PI * (1.08 + 0.84 * ((i + 0.5) / 16)),
      far = r * (0.6 + 0.7 * chance(i)) * ease.out(k);
    circle(
      c,
      x + Math.cos(a) * far * 1.2,
      y + Math.sin(a) * far + 60 * k * k,
      (3 + 6 * chance(i + 5)) * (1 - k * 0.7),
      '#cfe6f5',
      'rgba(50,84,112,.6)',
      1.6,
    );
  }
}
const wetness = (c: C, x: number, y: number, value: number) =>
  meter(c, {
    x,
    y,
    value,
    w: 190,
    color: value > 0.64 ? ink.red : value > 0.28 ? ink.orange : ink.green,
    words: 'Wet',
  });

// ---- 1

const RUN: readonly (readonly [number, number])[] = [
  [0.5, 110],
  [2.9, 480],
  [5, 480],
  [7, 800],
];
function fetch(c: C, t: number) {
  storm(c, t);
  building(c, 470, 424, 330, 270, { floors: 3, bays: 5, name: 'F', lit: 0.5 });
  tree(c, 70, 430, 220, { t });
  tree(c, 900, 432, 230, { t, kind: 'tall' });
  const x = through(t, RUN, ease.linear),
    moving = (t > 0.5 && t < 2.9) || (t > 5 && t < 7),
    met = t > 3.5;
  if (!met) ring(c, 566, GROUND + 6, 58, t);
  const friend = person(c, {
    x: 612,
    y: GROUND - 8,
    h: 196,
    look: { ...looks.boyThree, vest: '#6b3f3a' },
    turn: 180,
    t: t + 1,
    mood: 'happy',
    pose: t < 3 ? wave : t < 4.4 ? point : wave,
  });
  // Page five goes from hand to hand.
  if (!met && t > 2.6)
    paper(
      c,
      lerp(friend.right[0], 520, between(t, 3, 3.5)),
      friend.right[1] - 8,
      30,
      { lines: 4 },
    );
  if (moving)
    path(
      c,
      [
        [x + 70, 512],
        [Math.min(940, x + 330), 512],
      ],
      { t, color: ink.yellow },
    );
  you(c, x, {
    t,
    y: GROUND + 10,
    pose: moving ? run(steps(x - 110, H, 'run')) : stand,
    mood: met ? 'happy' : 'plain',
  });
  speech(c, 'You forgot page five!', friend.head[0], friend.head[1] - 12, {
    show: during(t, 3.1, 5),
    size: 24,
    aside: 70,
  });
  pours(c, t, 0.6);
  pages(c, 480, 48, 4 + between(t, 3.5, 3.9));
  if (t < 3)
    arrowTo(c, `F Block ${Math.round(34 - 32 * between(t, 0.5, 2.9))} m`);
  else if (t > 5)
    arrowTo(c, `Office ${Math.round(96 - 22 * between(t, 5, 7))} m`, pop(t, 5));
  if (t > 3.5 && t < 5) sparkle(c, 596, 48, 40, t);
}

// ---- 2

function shelter(c: C, x: number, y: number) {
  for (const s of [-130, 130]) {
    box(c, x + s - 10, y - 232, 20, 232, 2, '#c98f6a', ink.dark, 2.5);
    box(c, x + s - 15, y - 12, 30, 14, 2, '#a86f4e', ink.dark, 2.5);
  }
  box(c, x - 170, y - 266, 340, 36, 5, '#b7785a', ink.dark, 3);
  box(c, x - 170, y - 266, 340, 10, 4, '#d8a184');
}
function dry(c: C, t: number) {
  storm(c, t);
  tree(c, 60, 428, 220, { t });
  tree(c, 420, 428, 180, { t, kind: 'tall' });
  const sx = 730;
  wash2(c, sx);
  shelter(c, sx, 446);
  const from = 150,
    x = through(
      t,
      [
        [0.4, from],
        [1, from + 60],
        [2.6, from + 100],
        [4.4, sx],
      ],
      ease.linear,
    );
  const heavy = during(t, 1.3, 6.4, 0.5),
    moving = t > 0.4 && t < 4.4,
    under = t > 4.1;
  ring(c, sx, GROUND + 8, 92, t, { color: DRY });
  const wet = through(
    t,
    [
      [0.4, 0.12],
      [1.4, 0.16],
      [4.1, 0.46],
      [7.6, 0.1],
    ],
    ease.linear,
  );
  you(c, x, {
    t,
    pose: moving
      ? t < 2.6
        ? walk(steps(x - from, H))
        : run(steps(x - from, H, 'run'))
      : stand,
    mood: under ? 'happy' : t > 1.4 ? 'oh' : 'plain',
    bend: during(t, 1.6, 4, 0.4) * 0.45,
    wet: under ? 0 : wet,
  });
  // No drop falls under the roof.
  c.save();
  c.beginPath();
  c.rect(-20, -20, 1000, 580);
  c.moveTo(sx - 168, 182);
  c.lineTo(sx - 168, 540);
  c.lineTo(sx + 168, 540);
  c.lineTo(sx + 168, 182);
  c.closePath();
  c.clip('evenodd');
  pours(c, t, 0.5 + 0.5 * heavy, heavy * 0.8);
  if (heavy > 0) pours(c, t + 0.4, heavy, heavy * 0.8);
  c.restore();
  shoutOut(c, 'Cloudburst!', 330, 120, during(t, 1.1, 3), '#ffb39a', 54);
  wetness(c, 130, 62, wet);
  const lost = between(t, 3.1, 3.4);
  pages(c, 480, 48, 5 - lost, lost > 0.5 ? 1 : 0);
  stamp(c, 'cross', 664, 48, during(t, 3.2, 4.6, 0.2), 26);
  label(c, 'dry: the file dries', sx, 146, {
    show: pop(t, 5),
    back: '#1b7f86',
    size: 24,
  });
  stamp(c, 'tick', sx + 160, 146, pop(t, 5.6), 28);
}
/** The light wall behind the shelter. */
function wash2(c: C, x: number) {
  c.fillStyle = '#d9b48f';
  c.fillRect(x - 130, 200, 260, 232);
  c.fillStyle = '#8a5a3b';
  c.fillRect(x + 30, 290, 70, 142);
  c.fillStyle = '#f4d98f';
  c.fillRect(x - 96, 270, 80, 70);
  line(c, x - 56, 270, x - 56, 340, '#8a5a3b', 4);
}

// ---- 3

const HOLD = [
  [1.5, 4],
  [5.1, 7.1],
] as const;
/** A white van that drives to the left. */
function van(c: C, x: number, y: number, w: number) {
  const h = w * 0.42;
  shadow(c, x, y, w * 0.54, w * 0.055);
  glow(c, x - w * 0.52, y - w * 0.13, w * 0.28, '#ffe9a8', 0.6);
  at(c, x, y, {}, () => {
    shape(
      c,
      [
        [-w * 0.5, -w * 0.08],
        [-w * 0.5, -h * 0.5],
        [-w * 0.37, -h * 0.98],
        [w * 0.47, -h],
        [w * 0.5, -h * 0.9],
        [w * 0.5, -w * 0.08],
      ],
      '#eef0ee',
      ink.dark,
      4,
    );
    box(c, -w * 0.49, -h * 0.4, w * 0.98, h * 0.09, 0, '#2c7a68');
    shape(
      c,
      [
        [-w * 0.45, -h * 0.52],
        [-w * 0.34, -h * 0.88],
        [-w * 0.24, -h * 0.88],
        [-w * 0.24, -h * 0.52],
      ],
      '#9cc4d4',
      ink.dark,
      3,
    );
    for (const k of [-0.2, 0.03, 0.26])
      box(c, w * k, -h * 0.88, w * 0.19, h * 0.36, 4, '#9cc4d4', ink.dark, 3);
    line(c, -w * 0.22, -h * 0.88, -w * 0.22, -h * 0.14, ink.dark, 2);
    box(c, -w * 0.51, -h * 0.34, w * 0.05, h * 0.13, 3, '#ffe9a8', ink.dark, 2);
    for (const k of [-0.31, 0.3])
      at(c, w * k, -w * 0.075, { turn: x * 2.9 }, () => {
        circle(c, 0, 0, w * 0.078, '#23272d', ink.dark, 3);
        circle(c, 0, 0, w * 0.042, '#c3c8cc', ink.dark, 2);
        line(c, -w * 0.035, 0, w * 0.035, 0, '#5c646c', 3);
        line(c, 0, -w * 0.035, 0, w * 0.035, '#5c646c', 3);
      });
  });
}
function gust(c: C, t: number) {
  storm(c, t);
  tree(c, 120, 428, 230, { t: t * (1 + 2 * during(t, 1.4, 4)) });
  tree(c, 860, 430, 240, { t: t * 1.4, kind: 'tall' });
  const blows = during(t, 1.6, 4, 0.3);
  // The van behind you, through its puddle.
  const vx = lerp(1130, -190, between(t, 4.5, 6.9, ease.linear));
  puddle(c, 560, 440, 92, t);
  van(c, vx, 444, 260);
  const wash = between(t, 5.45, 6.35, ease.linear);
  splash(c, 540, 436, wash, 150);
  splash(c, 490, 430, between(t, 5.55, 6.4, ease.linear), 120);
  const tight = Math.max(
    during(t, HOLD[0][0], HOLD[0][1], 0.2),
    during(t, HOLD[1][0], HOLD[1][1], 0.2),
  );
  const x = 380 + 26 * between(t, 1.7, 3.9, ease.linear);
  you(c, x, {
    t,
    tight,
    y: GROUND + 12,
    pose:
      t > 1.7 && t < 3.9
        ? upper(walk(steps(x - 380, H * 0.35)), change(stand, { lean: 16 }))
        : change(stand, { lean: 2 + 12 * tight }),
    mood: t > 6.4 || (t > 3.9 && t < 5) ? 'happy' : 'oh',
    bend: during(t, 1.2, 1.7, 0.2) * 0.6,
  });
  // Drops run off the cloth.
  if (tight > 0.5)
    for (let i = 0; i < 5; i += 1) {
      const k = loop(t * 1.5 + i * 0.2, 1);
      circle(
        c,
        x + 150 - i * 7,
        292 + i * 14 + k * 110,
        4 * (1 - k * 0.5),
        '#cfe6f5',
      );
    }
  wind(c, t, blows);
  pours(c, t, 0.65, blows * 0.8);
  shoutOut(c, 'A gust!', 480, 90, during(t, 0.5, 2.2), '#ffb39a', 62);
  label(c, 'hold …', 480, 94, {
    show: during(t, 2.3, 3.8),
    back: ink.dark,
    size: 28,
  });
  shoutOut(c, 'A van!', 480, 90, during(t, 4.5, 5.9), '#ffb39a', 62);
  stamp(c, 'tick', 250, 200, during(t, 3.8, 5, 0.2) + pop(t, 6.6), 40);
}

// ---- 4

const FLICK = [3.3, 4.2, 5.1] as const;
function inside(c: C, t: number) {
  const [dx, dy] = shake(t, 1.75, 9);
  c.translate(dx, dy);
  storm(c, t);
  building(c, -60, 424, 300, 210, { floors: 2, bays: 4, lit: 0.5 });
  tree(c, 830, 430, 250, { t: t * (1 + during(t, 0.4, 2.4)) });
  const strain = between(t, 0.6, 1.7, ease.linear);
  const over = through(t, [
    [1.7, 0],
    [1.85, 1],
    [FLICK[0], 1],
    [FLICK[0] + 0.2, 0.82],
    [FLICK[1], 0.82],
    [FLICK[1] + 0.2, 0.62],
    [FLICK[2], 0.62],
    [FLICK[2] + 0.2, 0],
  ]);
  const wet = through(
    t,
    [
      [0.5, 0.15],
      [1.8, 0.2],
      [5.2, 0.56],
      [7, 0.58],
    ],
    ease.linear,
  );
  const x = 440,
    done = t > FLICK[2] + 0.2;
  you(c, x, {
    t,
    y: GROUND + 14,
    over,
    bend: t < 1.8 ? strain : 0,
    wet,
    mood: done ? 'happy' : t > 1.7 ? 'oh' : 'plain',
    pose: change(stand, {
      lean: 2 - 8 * during(t, 1.6, 2.4) + 8 * during(t, 3.2, 5.3),
    }),
  });
  for (const f of FLICK) burst(c, x + 34, 224, between(t, f, f + 0.35), 74);
  // It pours down on him and the file.
  if (over > 0.5)
    for (let i = 0; i < 9; i += 1) {
      const k = loop(t * 1.8 + chance(i), 1),
        px = x - 26 + i * 12;
      line(
        c,
        px,
        236 + k * 150,
        px,
        252 + k * 150,
        '#dff0fb',
        4 * (1 - k * 0.6),
      );
    }
  wind(c, t, during(t, 0.4, 2.3));
  pours(c, t, 0.7, during(t, 0.4, 2.3) * 0.7);
  meter(c, {
    x: 760,
    y: 150,
    value: t < 1.75 ? strain : over > 0 ? 1 : 0.1,
    color: t > 1.4 && over > 0 ? ink.red : done ? ink.green : ink.orange,
    words:
      over > 0.4
        ? 'Umbrella: inside out'
        : done
          ? 'Umbrella: fine'
          : 'Umbrella: bending',
    w: 210,
  });
  wetness(c, 150, 62, wet);
  stamp(c, 'cross', 250, 190, during(t, 1.9, 3.1, 0.2), 40);
  if (t > 2.8)
    countDots(
      c,
      480,
      54,
      3,
      FLICK.reduce((n, f) => n + between(t, f, f + 0.2), 0),
    );
  stamp(c, 'tick', 600, 54, pop(t, 5.5), 28);
}

// ---- 5

const UNDER = 2.7,
  WHOLE = UNDER + 1.2;
function roofed(c: C, t: number) {
  const sx = 690,
    from = 180;
  storm(c, t);
  tree(c, 60, 428, 220, { t });
  wash2(c, sx);
  shelter(c, sx, 446);
  ring(c, sx, GROUND + 8, 92, t, { color: DRY });
  const x = lerp(from, sx, between(t, 0.5, UNDER, ease.linear)),
    moving = t > 0.5 && t < UNDER,
    fold = between(t, UNDER + 0.3, WHOLE, ease.linear),
    done = t > WHOLE;
  const wet = through(
    t,
    [
      [0, 0.3],
      [UNDER, 0.52],
      [7, 0.36],
    ],
    ease.linear,
  );
  you(c, x, {
    t,
    over: 1 - fold,
    wet,
    pose: moving ? run(steps(x - from, H, 'run')) : stand,
    mood: done ? 'happy' : moving ? 'oh' : 'plain',
  });
  burst(c, x + 34, 224, between(t, WHOLE, WHOLE + 0.4), 80);
  // No drop falls under the roof.
  c.save();
  c.beginPath();
  c.rect(-20, -20, 1000, 580);
  c.moveTo(sx - 168, 182);
  c.lineTo(sx - 168, 540);
  c.lineTo(sx + 168, 540);
  c.lineTo(sx + 168, 182);
  c.closePath();
  c.clip('evenodd');
  pours(c, t, 0.7);
  c.restore();
  meter(c, {
    x: 760,
    y: 62,
    value: Math.max(0.06, 1 - fold),
    color: fold < 0.3 ? ink.red : fold < 0.65 ? ink.orange : ink.green,
    words: done
      ? 'Umbrella: fine'
      : fold > 0
        ? 'Umbrella: folds back'
        : 'Umbrella: inside out',
    w: 210,
  });
  wetness(c, 150, 62, wet);
  label(c, 'a roof does it, too', 330, 146, {
    show: during(t, UNDER + 0.2, 6.9),
    back: '#1b7f86',
    size: 26,
  });
  stamp(c, 'tick', sx + 150, 146, pop(t, WHOLE + 0.1), 30);
}

// ---- 6

const TRY = 4,
  JUMP = 5.55;
/** 0..1 on the way down, and up again: feet away, on the back, stands. */
const slip = (s: number): Pose =>
  poses(s, [
    [0, run(0.15)],
    [
      0.4,
      change(stand, {
        tilt: -78,
        legR: [40, 8, 20],
        legL: [24, 8, 10],
        armR: [120, 40, 20],
        armL: [110, 40, 20],
      }),
    ],
    [1.3, change(stand, { tilt: -78, legR: [30, 8, 40], armR: [60, 40, 30] })],
    [1.8, stand],
  ]);
function jump(c: C, t: number) {
  const second = t > TRY,
    px = 500;
  storm(c, t);
  building(c, 600, 424, 420, 230, { floors: 2, bays: 5, lit: 0.5 });
  tree(c, 90, 430, 230, { t });
  puddle(c, px, GROUND + 14, 104, t);
  if (!second) {
    const x = through(
        t,
        [
          [0.3, 120],
          [1.5, 440],
          [1.9, 500],
        ],
        ease.linear,
      ),
      falls = t - 1.5;
    if (falls < 0)
      you(c, x, {
        t,
        y: GROUND + 14,
        pose: t > 0.3 ? run(steps(x - 120, H, 'run')) : stand,
      });
    else {
      // Everything flies.
      const k = between(t, 1.5, 2.2, ease.linear);
      umbrella(c, [x + 40 + 190 * k, 330 - 90 * k * (1 - k) + 120 * k], {
        turn: 100 * k,
      });
      file(
        c,
        x - 60 - 90 * k,
        380 + 96 * k - 200 * k * (1 - k),
        42,
        1,
        -70 * k,
      );
      person(c, {
        x: x + 40 * between(falls, 0, 0.4),
        y: GROUND + 16,
        h: H,
        look: looks.you,
        pose: slip(falls),
        mood: 'oh',
        noShadow: falls < 1.4,
      });
    }
    splash(c, x + 10, GROUND + 6, between(t, 1.55, 2.5, ease.linear), 130);
    shoutOut(c, 'Splat!', 480, 110, during(t, 1.7, 3.3), '#ffb39a', 66);
    stamp(c, 'cross', 720, 120, during(t, 1.9, 3.7, 0.2), 42);
  } else {
    const x = through(
        t,
        [
          [TRY + 0.35, 120],
          [JUMP, 380],
          [JUMP + 0.75, 640],
          [JUMP + 1.4, 780],
        ],
        ease.linear,
      ),
      k = between(t, JUMP, JUMP + 0.75, ease.linear),
      air = k > 0 && k < 1;
    if (t < JUMP + 0.75)
      path(
        c,
        [
          [370, 430],
          [510, 300],
          [650, 430],
        ],
        { t, color: ink.yellow, width: 4, head: true },
      );
    if (air) shadow(c, x, GROUND + 16, 34, 7);
    you(c, x, {
      t,
      y: GROUND + 14 - 4 * 86 * k * (1 - k),
      mood: 'happy',
      pose: air
        ? change(stand, {
            lean: 10,
            legR: [58, 4, 46],
            legL: [-30, 4, 60],
          })
        : t > TRY + 0.35 && t < JUMP + 1.4
          ? run(steps(x - 120, H, 'run'))
          : stand,
    });
    stamp(c, 'tick', 720, 120, pop(t, JUMP + 0.8), 42);
  }
  pours(c, t, 0.65);
  // A short blink between the two tries.
  c.fillStyle = clear('#1b2147', during(t, TRY - 0.25, TRY + 0.3, 0.24));
  c.fillRect(-20, -20, 1000, 580);
}

// ---- 7

function star(c: C, x: number, y: number, r: number, show: number) {
  if (show <= 0) return;
  at(c, x, y, { size: show }, () => {
    const p: Point[] = Array.from({ length: 10 }, (_, i) => {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2,
        q = i % 2 ? r * 0.45 : r;
      return [Math.cos(a) * q, Math.sin(a) * q];
    });
    shape(c, p, ink.yellow, ink.dark, 3.5);
  });
}
function handIn(c: C, t: number) {
  room(c, { floor: 408, wall: '#e9d9b8', tiles: '#a98f78', window: true });
  c.save();
  c.beginPath();
  c.rect(716, 72, 168, 154);
  c.clip();
  c.fillStyle = 'rgba(93,114,144,.62)';
  c.fillRect(700, 60, 200, 180);
  rain(c, t, 1);
  c.restore();
  // Some minutes to five.
  circle(c, 416, 128, 44, '#fffdf6', ink.dark, 4);
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    circle(c, 416 + Math.sin(a) * 34, 128 - Math.cos(a) * 34, 2.4, ink.dark);
  }
  const m = ((-24 + 14 * between(t, 0, 7, ease.linear)) * Math.PI) / 180,
    q = (146 * Math.PI) / 180;
  line(
    c,
    416,
    128,
    416 + Math.sin(q) * 20,
    128 - Math.cos(q) * 20,
    ink.dark,
    5,
  );
  line(c, 416, 128, 416 + Math.sin(m) * 32, 128 - Math.cos(m) * 32, ink.red, 4);
  text(c, 'closes at 5', 416, 192, { size: 20 });
  const given = between(t, 2.7, 3.4);
  const clerk = person(c, {
    x: 770,
    y: 462,
    h: 206,
    look: { ...looks.teacher, vest: '#3c4654' },
    turn: 180,
    t: t + 1,
    mood: t > 3.4 ? 'happy' : 'plain',
    pose: change(stand, { armR: [70 - 20 * between(t, 3.4, 4), 6, 16] }),
  });
  table(c, 690, 492, 190, 84);
  const x = through(
      t,
      [
        [0.4, 120],
        [2.4, 520],
      ],
      ease.linear,
    ),
    moving = t > 0.4 && t < 2.4;
  const joy = t > 4.6;
  const j = person(c, {
    x,
    y: 482,
    h: 214,
    look: looks.you,
    t,
    mood: t > 3.4 ? 'happy' : 'plain',
    turn: joy ? 40 : 0,
    pose: moving
      ? upper(walk(steps(x - 120, 214)), change(stand, { armR: [40, 6, 60] }))
      : joy
        ? cheer
        : change(stand, { armR: [78, 4, 10 + 50 * between(t, 3.4, 4)] }),
  });
  // The closed umbrella stands and drips.
  if (t > 2.4) {
    oval(c, 420, 490, 34, 7, 'rgba(74,115,145,.55)');
    umbrella(c, [420, 356], { turn: 180, shut: 1 });
  } else
    umbrella(c, [j.left[0], j.left[1]], { turn: 176, shut: 1, size: 0.86 });
  if (t < 3.5)
    file(
      c,
      lerp(j.right[0] + 12, clerk.right[0] - 10, given),
      lerp(j.right[1] - 6, clerk.right[1] - 6, given),
      46,
      0,
      6,
    );
  else file(c, 690, 398, 50, 0, -84);
  speech(c, 'Four dry pages. Shabash!', clerk.head[0], clerk.head[1] - 12, {
    show: during(t, 3.6, 7.8),
    size: 24,
    aside: -110,
    up: 30,
  });
  pages(c, 206, 48, 4, 1);
  for (let i = 0; i < 3; i += 1)
    star(c, 136 + i * 72, 134 - (i === 1 ? 10 : 0), 32, pop(t, 4.6 + i * 0.35));
  if (joy) sparkle(c, 208, 130, 120, t);
}

const tutorial: Tutorial = {
  id: 'raindash',
  theme: { back: '#33495e', main: GREEN, accent: DRY },
  steps: [
    {
      title: 'Carry the assignment',
      text: 'Follow the arrow through the storm: first to your friend, who has page five, then to the office. Shift makes you run.',
      seconds: 7.6,
      keys: [
        {
          key: 'WASD',
          down: [
            [0.5, 2.9],
            [5, 7],
          ],
        },
        {
          key: 'Shift',
          down: [
            [0.5, 2.9],
            [5, 7],
          ],
        },
      ],
      draw: fetch,
    },
    {
      title: 'Blue rings are dry',
      text: 'Rain makes the file wet, and wet pages are lost. In a cloudburst run to a blue ring: under a roof the file dries.',
      seconds: 8,
      keys: [
        { key: 'WASD', down: [[0.4, 4.4]] },
        { key: 'Shift', down: [[2.6, 4.4]] },
      ],
      draw: dry,
    },
    {
      title: 'A gust? Hold the mouse',
      text: 'Hold the mouse button until the wind is gone: both hands keep the umbrella tight. It also stops the water from a van.',
      seconds: 8,
      keys: [{ key: 'Hold left mouse', down: HOLD }],
      draw: gust,
    },
    {
      title: 'Turned over? E, E, E',
      text: 'Without holding, a gust turns the umbrella inside out and the file gets wet fast. Press E three times to turn it back.',
      seconds: 7,
      keys: [{ key: 'E', down: FLICK.map((f) => [f, f + 0.22] as const) }],
      draw: inside,
    },
    {
      title: 'A roof brings it back, too',
      text: 'Wait a moment in a block or under a roof: the umbrella folds back by itself. A tree keeps you dry, but it does not help here.',
      seconds: 7,
      keys: [
        { key: 'WASD', down: [[0.5, UNDER]] },
        { key: 'Shift', down: [[0.5, UNDER]] },
      ],
      draw: roofed,
    },
    {
      title: 'Jump over deep water',
      text: 'Who runs through a deep puddle slips and loses time. Press Space just before the water and jump over it.',
      seconds: 7.8,
      keys: [
        {
          key: 'WASD',
          down: [
            [0.3, 1.5],
            [TRY + 0.35, JUMP + 1.4],
          ],
        },
        { key: 'Space', down: [[JUMP - 0.05, JUMP + 0.2]] },
      ],
      draw: jump,
    },
    {
      title: 'Hand it in before five',
      text: 'Give the file to the clerk before the office closes. Four dry pages, at most one fall and a quick run: three stars.',
      seconds: 8,
      keys: [{ key: 'WASD', down: [[0.4, 2.4]] }],
      draw: handIn,
    },
  ],
};
export default tutorial;
