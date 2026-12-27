import {
  closeness,
  FRAME,
  HINT_COST,
  LENS,
  photoScore,
  warmth,
} from '../../minigames/world/photo/rules';
import type { Match } from '../../minigames/world/photo/rules';
import {
  at,
  between,
  box,
  burst,
  camera,
  chance,
  change,
  circle,
  clamp,
  clear,
  curveAt,
  countDots,
  during,
  ease,
  ink,
  label,
  land,
  lerp,
  line,
  looks,
  mix,
  oval,
  person,
  personAbove,
  phone,
  pop,
  ring,
  run,
  shade,
  shape,
  shoutOut,
  sky,
  sparkle,
  stamp,
  stand,
  text,
  through,
  tree,
  walk,
} from '../kit';
import type { C, Camera, Point, Spot } from '../kit';
import type { Tutorial } from '../types';

// Picture hunt: a picture of the campus is shown; go there and take the same
// one. Lens, frame, bars and points are worked out with the rules of the game
// (src/minigames/world/photo/rules.ts), so the numbers here are real ones.

const BRICK = '#a9583f',
  TILE = '#2aa7b8';

// ---- the place: the front of a block, seen through the lens

interface Eye {
  x: number;
  z: number;
  /** Looks at this point of the front. */
  lx: number;
  ly: number;
  zoom: number;
}
/** Where the picture was taken. */
const RIGHT: Eye = { x: 3, z: 14, lx: 0.4, ly: 4.1, zoom: 1.5 };
const HIGH = 1.62;
const lensOf = (e: Eye): Camera =>
  camera(
    [e.x, HIGH, e.z],
    [e.lx, e.ly, 0],
    (2 *
      Math.atan(480 / ((270 / Math.tan((LENS * Math.PI) / 360)) * e.zoom)) *
      180) /
      Math.PI,
  );
/** How well it fits: metres, angle and zoom, as the game measures them. */
function matchOf(e: Eye): Match {
  const dir = (o: Eye) => {
    const v = [o.lx - o.x, o.ly - HIGH, -o.z] as const,
      n = Math.hypot(...v);
    return [v[0] / n, v[1] / n, v[2] / n] as const;
  };
  const a = dir(e),
    b = dir(RIGHT);
  return {
    distance: Math.hypot(e.x - RIGHT.x, e.z - RIGHT.z),
    turn: Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])),
    zoom: e.zoom / RIGHT.zoom,
  };
}

/** Fills the whole stage with what the lens sees. */
function front(c: C, e: Eye, t: number) {
  const cam = lensOf(e);
  const horizon = clamp(cam.at(e.x, 0, -3000)[1], 60, 1200);
  sky(c, 'day', t, Math.min(560, horizon));
  if (horizon < 540) land(c, horizon - 2, '#79b560');
  const wall = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string,
    z = 0,
  ) =>
    cam.fill(
      c,
      [
        [x1, y1, z],
        [x2, y1, z],
        [x2, y2, z],
        [x1, y2, z],
      ],
      color,
    );
  const floor = (
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    color: string,
    y = 0,
  ) =>
    cam.fill(
      c,
      [
        [x1, y, z1],
        [x2, y, z1],
        [x2, y, z2],
        [x1, y, z2],
      ],
      color,
    );
  // The square before it.
  floor(-9, 0, 9, 40, '#d6c3a2');
  for (let i = -8; i <= 8; i += 2)
    cam.stripe(c, [i, 0, 3], [i, 0, 40], '#b8a27f', 0.05);
  for (let i = 4; i < 24; i += 2)
    cam.stripe(c, [-9, 0, i], [9, 0, i], '#b8a27f', 0.05);
  // The long wall with its battlements.
  wall(-22, 0, 22, 8.4, BRICK);
  for (let i = 0; i < 9; i += 1)
    wall(-22, 1 + i * 0.86, 22, 1.05 + i * 0.86, shade(BRICK, -0.12));
  for (let i = -22; i < 22; i += 1)
    wall(i + 0.12, 8.4, i + 0.78, 9, shade(BRICK, 0.08));
  wall(-22, 3.1, 22, 3.36, TILE);
  wall(-22, 6, 22, 6.26, TILE);
  /** A window with a pointed top. */
  const arch = (
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    z: number,
  ) => {
    const p: Spot[] = [
      [x - w, y, z],
      [x - w, y + h * 0.62, z],
      [x - w * 0.8, y + h * 0.8, z],
      [x, y + h, z],
      [x + w * 0.8, y + h * 0.8, z],
      [x + w, y + h * 0.62, z],
      [x + w, y, z],
    ];
    cam.fill(c, p, color);
  };
  for (const s of [-1, 1])
    for (let i = 0; i < 5; i += 1) {
      const x = s * (6.6 + i * 2.7);
      for (const y of [1.1, 3.9]) {
        arch(x, y, 0.78, 1.85, shade(BRICK, -0.3), 0.02);
        arch(x, y + 0.08, 0.62, 1.62, '#27444f', 0.03);
        wall(x - 0.03, y + 0.1, x + 0.03, y + 1.6, '#7fa3a8', 0.04);
      }
    }
  // The gate, a little before the wall.
  wall(-4.9, 0.9, 4.9, 10.2, shade(BRICK, 0.1), 0.7);
  for (let i = 0; i < 10; i += 1)
    wall(-4.9, 1.6 + i * 0.86, 4.9, 1.65 + i * 0.86, shade(BRICK, -0.03), 0.71);
  for (let i = 0; i < 10; i += 1)
    wall(
      -4.82 + i * 0.98,
      10.2,
      -4.12 + i * 0.98,
      10.85,
      shade(BRICK, 0.16),
      0.7,
    );
  for (const s of [-1, 1]) {
    wall(s * 3.35 - 0.62, 3.6, s * 3.35 + 0.62, 7.9, '#f0ead9', 0.73);
    wall(s * 3.35 - 0.46, 3.8, s * 3.35 + 0.46, 7.7, '#cfe8e6', 0.74);
  }
  wall(-2.5, 0.9, 2.5, 8.4, '#f0ead9', 0.73);
  wall(-2.35, 0.9, 2.35, 8.25, TILE, 0.74);
  for (let i = 0; i < 6; i += 1)
    for (let j = 0; j < 9; j += 1)
      if ((i + j) % 2)
        wall(
          -2.35 + i * 0.783,
          0.95 + j * 0.81,
          -1.57 + i * 0.783,
          1.76 + j * 0.81,
          '#3fb8c6',
          0.75,
        );
  arch(0, 0.9, 1.75, 6.6, '#f0ead9', 0.77);
  arch(0, 0.9, 1.6, 6.35, '#203845', 0.78);
  for (const x of [-0.8, 0, 0.8])
    wall(x - 0.04, 3.6, x + 0.04, 5.8, '#c9a65a', 0.79);
  wall(-1.6, 3.5, 1.6, 3.75, '#c9a65a', 0.79);
  wall(-1.15, 0.9, 1.15, 3.5, '#121b28', 0.79);
  // Its small blue sign.
  wall(-4.6, 2.5, -3.2, 3.2, '#1b2560', 0.75);
  const [sx, sy] = cam.at(-3.9, 2.85, 0.75),
    sp = cam.px(-3.9, 2.85, 0.75);
  if (sp > 20) text(c, 'A', sx, sy, { size: 0.5 * sp, color: ink.white });
  // Steps.
  for (let i = 0; i < 5; i += 1) {
    const z = 0.7 + i * 0.55,
      y = 0.9 - i * 0.18;
    floor(-7, z, 7, z + 0.55, mix('#efe2c4', '#d9c8a4', (i % 2) * 0.4), y);
    wall(-7, y - 0.18, 7, y, '#bfa980', z + 0.55);
  }
  const put = (
    x: number,
    z: number,
    draw: (x: number, y: number, px: number) => void,
  ) => {
    const [px, py] = cam.at(x, 0, z);
    if (z < e.z - 0.8 && px > -700 && px < 1660) draw(px, py, cam.px(x, 0, z));
  };
  put(-12, 3, (x, y, p) => tree(c, x, y, 7.4 * p, { t }));
  put(13, 3.4, (x, y, p) => tree(c, x, y, 7 * p, { t, kind: 'palm' }));
  for (const s of [-1, 1])
    put(s * 8, 3.6, (x, y, p) => {
      circle(
        c,
        x,
        y - 1.25 * p,
        0.62 * p,
        '#4c8f4e',
        shade('#4c8f4e', -0.4),
        2,
      );
      circle(c, x - 0.18 * p, y - 1.42 * p, 0.32 * p, '#63a861');
      shape(
        c,
        [
          [x - 0.42 * p, y - 0.8 * p],
          [x + 0.42 * p, y - 0.8 * p],
          [x + 0.26 * p, y],
          [x - 0.26 * p, y],
        ],
        '#cfc5b2',
        ink.dark,
        2,
      );
    });
  // The street lamp stands near: it tells whether one stands right.
  put(3, 7.4, (x, y, p) => {
    oval(c, x, y, 0.4 * p, 0.1 * p, 'rgba(16,20,48,.3)');
    line(c, x, y, x, y - 4.4 * p, '#171d38', 0.11 * p);
    line(c, x, y, x, y - 0.7 * p, '#171d38', 0.2 * p);
    c.beginPath();
    c.moveTo(x - 0.62 * p, y - 3.75 * p);
    c.quadraticCurveTo(x - 0.55 * p, y - 4.5 * p, x, y - 4.1 * p);
    c.quadraticCurveTo(x + 0.55 * p, y - 4.5 * p, x + 0.62 * p, y - 3.75 * p);
    c.strokeStyle = '#171d38';
    c.lineWidth = 0.08 * p;
    c.stroke();
    for (const s of [-1, 1]) {
      circle(
        c,
        x + s * 0.62 * p,
        y - 3.5 * p,
        0.23 * p,
        '#fff1c4',
        '#171d38',
        2,
      );
      shape(
        c,
        [
          [x + s * 0.62 * p - 0.3 * p, y - 3.55 * p],
          [x + s * 0.62 * p + 0.3 * p, y - 3.55 * p],
          [x + s * 0.62 * p, y - 3.86 * p],
        ],
        '#171d38',
      );
    }
  });
}
/** Another place: a fountain in a garden. */
function fountain(c: C) {
  sky(c, 'day', 2, 250);
  c.fillStyle = BRICK;
  c.fillRect(0, 130, 960, 160);
  c.fillStyle = TILE;
  c.fillRect(0, 196, 960, 10);
  for (let i = 0; i < 9; i += 1) {
    box(c, 40 + i * 108, 216, 44, 66, 20, shade(BRICK, -0.35));
    box(c, 46 + i * 108, 222, 32, 60, 15, '#27444f');
  }
  c.fillStyle = '#d6c3a2';
  c.fillRect(0, 288, 960, 260);
  for (const x of [190, 780]) {
    tree(c, x, 320, 230, { t: 1 });
    box(c, x - 150, 306, 300, 48, 20, '#4c8f4e', shade('#4c8f4e', -0.4), 3);
    for (let i = 0; i < 12; i += 1)
      circle(
        c,
        x - 130 + i * 23,
        318 + 20 * chance(i + x),
        7,
        i % 2 ? '#e0483c' : '#ffc94a',
      );
  }
  oval(c, 480, 432, 250, 66, '#a8553c', ink.dark, 4);
  oval(c, 480, 426, 222, 52, '#7fc4e6');
  oval(c, 480, 420, 150, 28, '#a9dcf2');
  box(c, 466, 290, 28, 136, 8, '#3b4654', ink.dark, 3);
  oval(c, 480, 356, 84, 17, '#4c5868', ink.dark, 3);
  oval(c, 480, 298, 52, 11, '#4c5868', ink.dark, 3);
  for (const s of [-1, 1])
    for (const [w, y] of [
      [74, 356],
      [44, 298],
    ] as const) {
      c.beginPath();
      c.moveTo(480 + s * w, y);
      c.quadraticCurveTo(
        480 + s * (w + 24),
        y + 14,
        480 + s * (w + 28),
        y + 62,
      );
      c.strokeStyle = 'rgba(226,244,255,.9)';
      c.lineWidth = 7;
      c.stroke();
    }
}

// ---- the things of the screen

/** What lies inside the frame of the camera: 3 to 2, 76 % of the height. */
const FH = 540 * FRAME,
  FW = FH * 1.5;
/** A print with a white border; x, y is its middle, `w` the width of the picture. */
function print(
  c: C,
  x: number,
  y: number,
  w: number,
  draw: (c: C) => void,
  how: { words?: string; turn?: number; size?: number; alpha?: number } = {},
) {
  const h = (w * 2) / 3,
    foot = how.words ? 40 : 10;
  at(
    c,
    x,
    y,
    { turn: how.turn ?? 0, size: how.size ?? 1, alpha: how.alpha ?? 1 },
    () => {
      box(
        c,
        -w / 2 - 9,
        -h / 2 - 4,
        w + 18,
        h + 14 + foot,
        5,
        'rgba(12,16,44,.35)',
      );
      box(
        c,
        -w / 2 - 9,
        -h / 2 - 9,
        w + 18,
        h + 9 + foot,
        5,
        '#f7f3ea',
        'rgba(27,33,71,.5)',
        1.5,
      );
      c.save();
      c.beginPath();
      c.rect(-w / 2, -h / 2, w, h);
      c.clip();
      c.scale(w / FW, w / FW);
      c.translate(-480, -270);
      draw(c);
      c.restore();
      if (how.words)
        text(c, how.words, 0, h / 2 + 21, { size: 20, color: '#24262b' });
    },
  );
}
const picture = (c: C) => front(c, RIGHT, 0);
const CARD: Point = [764, 100];
/** The picture to match, where the screen has it. */
const wanted = (c: C, how: { size?: number } = {}) =>
  print(c, CARD[0], CARD[1], 214, picture, { words: 'Where is this?', ...how });

/** The frame of the camera, and how far it is zoomed. */
function finder(c: C, zoom: number) {
  const x = 480 - FW / 2,
    y = 270 - FH / 2;
  c.fillStyle = 'rgba(0,0,0,.36)';
  c.beginPath();
  c.rect(0, 0, 960, 540);
  c.rect(x, y, FW, FH);
  c.fill('evenodd');
  c.fillStyle = 'rgba(255,255,255,.4)';
  for (const k of [1 / 3, 2 / 3]) {
    c.fillRect(x + FW * k, y, 1.5, FH);
    c.fillRect(x, y + FH * k, FW, 1.5);
  }
  box(c, x, y, FW, FH, 0, undefined, 'rgba(255,255,255,.8)', 3);
  box(c, x + FW - 82, y + FH - 44, 70, 34, 7, 'rgba(0,0,0,.6)');
  text(c, `${zoom.toFixed(1)}×`, x + FW - 47, y + FH - 26, {
    size: 22,
    color: ink.white,
  });
}
const flash = (c: C, k: number) => {
  if (k <= 0) return;
  c.fillStyle = `rgba(0,0,0,${0.92 * k})`;
  c.fillRect(0, 0, 960, 540);
};

const TONE = {
  good: '#8fe08a',
  warn: '#ffc978',
  bad: '#ff8a70',
  plain: '#7fe3e0',
};
interface Bar {
  name: string;
  value: number;
  tone: keyof typeof TONE;
  note: string;
}
function plate(c: C, head: string, bars: readonly Bar[], x = 20, y = 20) {
  const w = 236,
    h = 46 + bars.length * 47;
  box(c, x, y + 4, w, h, 11, 'rgba(12,16,44,.28)');
  box(c, x, y, w, h, 11, 'rgba(12,17,48,.93)', 'rgba(243,238,228,.45)', 1.5);
  text(c, head, x + 14, y + 24, {
    size: 20,
    color: '#f3eee4',
    align: 'left',
  });
  bars.forEach((b, i) => {
    const top = y + 54 + i * 47,
      color = TONE[b.tone];
    text(c, b.name, x + 14, top, {
      size: 19,
      color: '#f3eee4',
      align: 'left',
      weight: 600,
    });
    text(c, b.note, x + w - 14, top, { size: 19, color, align: 'right' });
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
/** The three bars as the game fills them. */
function bars(e: Eye): Bar[] {
  const m = matchOf(e),
    near = warmth(m.distance),
    q = closeness(m);
  const tone = (v: number) => (v > 0.85 ? 'good' : v > 0.4 ? 'warn' : 'bad');
  return [
    { name: 'Place', value: near.value, tone: near.tone, note: near.text },
    {
      name: 'Direction',
      value: q.direction,
      tone: tone(q.direction),
      note:
        q.direction > 0.85
          ? 'Good'
          : `${Math.round((m.turn * 180) / Math.PI)}° off`,
    },
    {
      name: 'Zoom',
      value: q.zoom,
      tone: tone(q.zoom),
      note: q.zoom > 0.85 ? 'Good' : m.zoom > 1 ? 'Too near' : 'Too far',
    },
  ];
}

// ---- 1: the same picture

function same(c: C, t: number) {
  front(c, { x: 1.5, z: 19, lx: 0.5, ly: 2.6, zoom: 1.15 }, t);
  c.fillStyle = `rgba(20,26,58,${0.28 * between(t, 0.2, 0.8)})`;
  c.fillRect(0, 0, 960, 540);
  const TAKE = 3.1;
  // You, from behind, with the telephone up.
  const up = between(t, 2.1, 2.8);
  person(c, {
    x: 480,
    y: 532,
    h: 262,
    look: looks.you,
    turn: 292,
    t,
    pose: change(stand, {
      armR: [lerp(8, 98, up), 4, lerp(16, 38, up)],
      head: -8,
    }),
    ...(up > 0.4
      ? { inRight: (h: C) => phone(h, 10, -8, 22, { turn: 0, lit: 0.4 }) }
      : {}),
  });
  print(c, 226, 192, 300, picture, {
    words: 'Where is this?',
    turn: -3,
    size: pop(t, 0.4),
  });
  print(c, 734, 192, 300, picture, {
    words: 'Your photo',
    turn: 3,
    size: pop(t, TAKE + 0.2),
  });
  flash(c, during(t, TAKE, TAKE + 0.2, 0.06));
  text(c, '=', 480, 192, {
    size: 90 * pop(t, TAKE + 0.8),
    color: ink.yellow,
    edge: ink.dark,
  });
  sparkle(c, 734, 190, t > TAKE + 0.8 ? 190 : 0, t);
  stamp(c, 'tick', 878, 282, pop(t, TAKE + 1.1), 38);
  countDots(c, 140, 492, 5, between(t, TAKE + 1.4, TAKE + 1.7));
  label(c, '1 of 5', 278, 492, { show: pop(t, TAKE + 1.5) });
}

// ---- 2: cold, warm, hot, from above

const GOAL: Point = [716, 268],
  /** Metres per pixel of this plan. */
  M = 0.2;
const block = (
  c: C,
  x: number,
  y: number,
  w: number,
  h: number,
  name: string,
) => {
  box(c, x + 9, y + 12, w, h, 5, 'rgba(16,20,48,.28)');
  box(c, x, y, w, h, 5, BRICK, ink.dark, 3);
  box(c, x + 9, y + 9, w - 18, h - 18, 3, shade(BRICK, 0.22));
  box(c, x + 9, y + 9, w - 18, 5, 2, TILE);
  text(c, name, x + w / 2, y + h / 2 + 2, {
    size: 30,
    color: shade(BRICK, -0.45),
  });
};
function campus(c: C) {
  c.fillStyle = '#76b05c';
  c.fillRect(0, 0, 960, 540);
  c.fillStyle = '#7fb965';
  for (let i = 0; i < 12; i += 2) c.fillRect(i * 84, 0, 84, 540);
  const way = (w: number, color: string) => {
    c.strokeStyle = color;
    c.lineWidth = w;
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(-30, 300);
    c.lineTo(990, 300);
    c.moveTo(430, 300);
    c.lineTo(430, 570);
    c.moveTo(716, 300);
    c.lineTo(716, 190);
    c.moveTo(200, 300);
    c.lineTo(200, 570);
    c.stroke();
  };
  way(66, '#a8553c');
  way(57, '#dcc7a4');
  circle(c, 430, 300, 62, '#a8553c');
  circle(c, 430, 300, 57, '#dcc7a4');
  circle(c, 430, 300, 27, '#cbb48c', '#a8553c', 4);
  circle(c, 430, 300, 21, '#7fc4e6');
  circle(c, 430, 300, 7, '#4c5868', ink.dark, 2);
  block(c, 566, 70, 300, 122, 'A');
  box(c, 672, 192, 88, 26, 2, '#efe2c4', ink.dark, 2);
  c.fillStyle = 'rgba(120,96,70,.4)';
  c.fillRect(674, 200, 84, 2);
  c.fillRect(674, 209, 84, 2);
  block(c, 500, 372, 250, 108, 'B');
  block(c, 20, 372, 120, 130, 'C');
  for (const [x, y, r] of [
    [310, 214, 32],
    [310, 420, 38],
    [900, 420, 44],
    [832, 356, 24],
    [486, 210, 27],
    [902, 232, 26],
  ] as const) {
    circle(c, x + 7, y + 9, r, 'rgba(16,20,48,.2)');
    circle(c, x, y, r, '#4f9450', shade('#4f9450', -0.4), 3);
    circle(c, x - r * 0.25, y - r * 0.25, r * 0.6, '#64a862');
  }
}
const HEAT: Record<string, string> = {
  Cold: '#5aa7ff',
  Cool: '#8fd0e8',
  Warm: '#ffb84a',
  Hot: '#ff7a3c',
  'Here!': '#5fe07a',
};
const metres = ([x, y]: Point) => Math.hypot(x - GOAL[0], y - GOAL[1]) * M;
function heat(c: C, t: number) {
  campus(c);
  // First the wrong way, then back and to the block.
  const WRONG: readonly Point[] = [
      [410, 354],
      [392, 304],
      [300, 302],
      [152, 302],
    ],
    BACK: readonly Point[] = [
      [152, 302],
      [340, 306],
      [420, 350],
      [500, 306],
      [640, 302],
      [712, 296],
      GOAL,
    ];
  const a = between(t, 0.6, 2.6, ease.linear),
    b = between(t, 3.3, 7, ease.linear);
  const points = b > 0 ? BACK : WRONG,
    k = b > 0 ? b : a;
  const [x, y] = curveAt(points, k),
    [nx, ny] = curveAt(points, Math.min(1, k + 0.02)),
    [ox, oy] = curveAt(points, Math.max(0, k - 0.02));
  const w = warmth(metres([x, y])),
    color = HEAT[w.text]!;
  const goes = (a > 0 && a < 1) || (b > 0 && b < 1);
  ring(c, GOAL[0], GOAL[1], 26, t, {
    flat: 1,
    color: '#fff6e2',
    show: w.text === 'Here!' ? 0 : 0.55,
  });
  // How warm it is, round the player.
  const halo = c.createRadialGradient(x, y, 12, x, y, 92);
  halo.addColorStop(0, clear(color, 0.85));
  halo.addColorStop(1, clear(color, 0));
  c.fillStyle = halo;
  c.fillRect(x - 92, y - 92, 184, 184);
  personAbove(c, {
    x,
    y,
    size: 52,
    look: looks.you,
    turn:
      w.text === 'Here!' && b >= 1
        ? 270
        : (Math.atan2(ny - oy, nx - ox) * 180) / Math.PI,
    pose: goes ? (b > 0 ? run((t * 1.9) % 1) : walk((t * 1.2) % 1)) : stand,
  });
  plate(c, 'Picture 1 of 5', [
    { name: 'Place', value: w.value, tone: w.tone, note: w.text },
  ]);
  label(c, w.text, x, y - 66, {
    back: shade(color, -0.55),
    size: 30,
    show: pop(t, 0.2),
  });
  stamp(c, 'cross', 244, 236, pop(t, 2.5) * (1 - between(t, 3.6, 3.8)));
  stamp(c, 'tick', 812, 262, pop(t, 7.1));
  if (t > 7) burst(c, x, y, between(t, 7, 7.5), 70, '#8fe08a');
}

// ---- 3: stand and look

function stage(c: C, e: Eye, t: number, head = 'Try 1 of 3') {
  front(c, e, t);
  finder(c, e.zoom);
  plate(c, head, bars(e));
}
const eye = (some: Partial<Eye>): Eye => ({ ...RIGHT, ...some });
function aimAt(c: C, t: number) {
  const go = between(t, 0.7, 2.5),
    look = between(t, 3.1, 5);
  const e = eye({
    x: lerp(-3.2, RIGHT.x, go),
    z: lerp(17, RIGHT.z, go),
    lx: lerp(lerp(-7, -4.6, go), RIGHT.lx, look),
    ly: lerp(3.1, RIGHT.ly, look),
  });
  stage(c, e, t);
  wanted(c);
  label(c, 'Same place', 480, 448, {
    show: pop(t, 0.4) * (1 - between(t, 2.8, 3)),
    size: 26,
  });
  label(c, 'Same direction', 480, 448, {
    show: pop(t, 3) * (1 - between(t, 5.3, 5.5)),
    size: 26,
  });
  stamp(c, 'tick', 480, 270, pop(t, 5.4), 46);
}

// ---- 4: zoom

function zoom(c: C, t: number) {
  const z = through(t, [
    [0.8, 1],
    [2.5, 2.5],
    [3.7, 2.5],
    [5, 1.5],
  ]);
  stage(c, eye({ zoom: z }), t);
  wanted(c);
  label(c, 'Too near', 480, 448, {
    show: pop(t, 2.5) * (1 - between(t, 3.8, 4)),
    back: '#c0392f',
    size: 26,
  });
  label(c, 'As big as in the picture', 480, 448, {
    show: pop(t, 5.1),
    back: '#2f8f55',
    size: 26,
  });
  stamp(c, 'tick', 480, 270, pop(t, 5.3), 46);
}

// ---- 5: click

const FIRST: Eye = eye({ x: 0, z: 16.2, lx: -4, ly: 3.2, zoom: 1.1 });
const pointsOf = (e: Eye) => photoScore(matchOf(e));
function click(c: C, t: number) {
  const A = 0.9,
    B = 5,
    k = between(t, 2.6, 4.5);
  const e = eye({
    x: lerp(FIRST.x, RIGHT.x, k),
    z: lerp(FIRST.z, RIGHT.z, k),
    lx: lerp(FIRST.lx, RIGHT.lx, k),
    ly: lerp(FIRST.ly, RIGHT.ly, k),
    zoom: lerp(FIRST.zoom, RIGHT.zoom, k),
  });
  stage(c, e, t, t < A ? 'Try 1 of 3' : 'Try 2 of 3');
  wanted(c);
  label(c, `Nearly there: ${pointsOf(FIRST)} points`, 480, 448, {
    show: pop(t, A + 0.25) * (1 - between(t, 2.9, 3.1)),
    size: 26,
    back: '#a8662c',
  });
  label(c, 'All three bars green: click!', 480, 448, {
    show: pop(t, 4.3) * (1 - between(t, B - 0.05, B + 0.05)),
    back: '#2f8f55',
    size: 26,
  });
  if (t > B) {
    burst(c, 480, 280, between(t, B + 0.2, B + 0.8), 190);
    shoutOut(c, 'Perfect!', 480, 250, pop(t, B + 0.25), ink.yellow, 84);
    label(c, `${pointsOf(RIGHT)} points`, 480, 336, {
      show: pop(t, B + 0.6),
      size: 34,
      back: '#2f8f55',
    });
  }
  flash(
    c,
    Math.max(during(t, A, A + 0.22, 0.07), during(t, B, B + 0.22, 0.07)),
  );
}

// ---- 6: help, and going on

function lostIt(c: C, t: number) {
  campus(c);
  const HELP = 0.9,
    SKIP = 5;
  const line0: readonly Point[] = [
    [200, 470],
    [204, 326],
    [340, 304],
    [420, 348],
    [506, 304],
    [650, 302],
  ];
  const k = between(t, 2.1, 4.6, ease.linear) * 0.72,
    [x, y] = curveAt(line0, k),
    [nx, ny] = curveAt(line0, k + 0.02);
  const goes = k > 0 && k < 0.72,
    to = (Math.atan2(GOAL[1] - y, GOAL[0] - x) * 180) / Math.PI;
  const show = pop(t, HELP) * (1 - between(t, SKIP, SKIP + 0.2));
  if (show > 0)
    ring(c, GOAL[0], GOAL[1], 26, t, { flat: 1, color: ink.yellow, show });
  personAbove(c, {
    x,
    y,
    size: 52,
    look: looks.you,
    turn: goes ? (Math.atan2(ny - y, nx - x) * 180) / Math.PI : -50,
    pose: goes ? run((t * 1.9) % 1) : stand,
  });
  // The arrow turns round the player and tells the metres.
  at(c, x, y, { turn: to, size: show }, () =>
    shape(
      c,
      [
        [92, 0],
        [52, -21],
        [60, 0],
        [52, 21],
      ],
      ink.yellow,
      ink.dark,
      3,
    ),
  );
  if (show > 0) {
    at(c, 480, 44, { size: show }, () => {
      box(c, -76, -23, 152, 46, 23, 'rgba(12,17,48,.93)');
      at(c, -44, 0, { turn: to + 90 }, () =>
        shape(
          c,
          [
            [0, -14],
            [11, 11],
            [0, 5],
            [-11, 11],
          ],
          '#ffc978',
        ),
      );
      text(c, `${Math.round(metres([x, y]))} m`, 18, 1, {
        size: 24,
        color: '#f3eee4',
      });
    });
    label(c, `−${HINT_COST} points`, 480, 100, {
      show: pop(t, HELP + 0.4) * (1 - between(t, SKIP, SKIP + 0.2)),
      back: '#a8662c',
      size: 24,
    });
  }
  if (t < 0.9)
    label(c, 'Where is it?', x + 20, y - 60, { show: pop(t, 0.15), size: 24 });
  plate(c, t < SKIP ? 'Picture 1 of 5' : 'Picture 2 of 5', []);
  // The old picture goes, the next one comes.
  const out = between(t, SKIP, SKIP + 0.5, ease.in);
  if (out < 1)
    print(c, CARD[0] + 40 * out, 402 + 330 * out, 230, picture, {
      words: 'Where is this?',
      turn: 26 * out,
    });
  if (t > SKIP + 0.4)
    print(c, CARD[0], 402, 230, fountain, {
      words: 'Where is this?',
      size: pop(t, SKIP + 0.4),
    });
  label(c, 'Next picture', 500, 500, {
    show: pop(t, SKIP + 0.6),
    back: '#c43d2b',
    size: 24,
  });
}

const tutorial: Tutorial = {
  id: 'photohunt',
  theme: { back: '#2b3140', main: '#c43d2b', accent: '#ffc978' },
  steps: [
    {
      title: 'Take the same photo',
      text: 'You see a picture of the campus. Find that place and take the same photo. Five pictures, up to 100 points each.',
      seconds: 7,
      draw: same,
    },
    {
      title: 'Cold, warm, hot',
      text: 'Walk with WASD, run with Shift. The bar “Place” tells how near you are: cold is far away, “Here!” is the right spot.',
      seconds: 8.5,
      keys: [
        {
          key: 'WASD',
          down: [
            [0.6, 2.6],
            [3.3, 7],
          ],
        },
        { key: 'Shift', down: [[3.3, 7]] },
      ],
      draw: heat,
    },
    {
      title: 'Same place, same view',
      text: 'Small steps until “Place” is green. Then move the mouse until you see the same as in the picture.',
      seconds: 7,
      keys: [
        { key: 'WASD', down: [[0.7, 2.5]] },
        { key: 'Mouse', down: [[3.1, 5]] },
      ],
      draw: aimAt,
    },
    {
      title: 'Zoom with the wheel',
      text: 'Turn the wheel until things in the frame are as big as in the picture. The bar “Zoom” helps you. Keys 1, 2, 3 zoom too.',
      seconds: 7,
      keys: [
        {
          key: 'Wheel',
          down: [
            [0.8, 2.5],
            [3.7, 5],
          ],
        },
      ],
      draw: zoom,
    },
    {
      title: 'Three green bars: click',
      text: 'You have three tries for each picture, and the best one counts. With 90 points or more the next picture comes at once.',
      seconds: 7.5,
      keys: [
        {
          key: 'Left click',
          down: [
            [0.9, 1.15],
            [5, 5.25],
          ],
        },
      ],
      draw: click,
    },
    {
      title: 'Lost? Ask for the way',
      text: 'E shows an arrow to the place, but it costs 15 points. A right click skips the picture and brings the next one.',
      seconds: 7.5,
      keys: [
        { key: 'E', down: [[0.9, 1.2]] },
        { key: 'WASD', down: [[2.1, 4.6]] },
        { key: 'Right click', down: [[5, 5.25]] },
      ],
      draw: lostIt,
    },
  ],
};
export default tutorial;
