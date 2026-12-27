import {
  aim,
  at,
  between,
  box,
  burst,
  camera,
  change,
  chance,
  circle,
  clear,
  confetti,
  during,
  ease,
  fingers,
  glow,
  hand,
  ink,
  lerp,
  line,
  looks,
  oval,
  path,
  person,
  pop,
  poses,
  room,
  shade,
  shadow,
  shape,
  shake,
  sit,
  speech,
  stamp,
  stand,
  steps,
  swing,
  text,
  walk,
  walkThrough,
} from '../kit';
import type { C, Camera, Look, Mood, Point } from '../kit';
import type { Tutorial } from '../types';
import { FAR_ROW, NEAR_ROW, bars, classroom, pupil, seat } from './class/room';

// Presentation day: walk to the front, breathe, say the sentence that fits the
// slide, wake the one who sleeps. The numbers are those of
// src/minigames/classroom/presentation-rules.ts: the way to the front brings
// the fear up, one deep breath down, a right sentence takes some away and a
// wrong one adds more; with a full bar the voice is gone.

const MAIN = '#1aa6b4',
  HAPPY = change(stand, { armR: [40, 34, 62], armL: [14, 16, 24] });

/** The slide on the front wall. */
function onBoard(c: C, cam: Camera, title: string, aside = 0) {
  const [x, y] = cam.at(-2.26, 2.29, 0.02),
    [x2, y2] = cam.at(1.1, 0.9, 0.02),
    w = x2 - x,
    h = y2 - y,
    mid = aside ? x2 - aside : x + w / 2;
  box(c, x - 3, y - 3, w + 6, h + 6, 3, '#2b2f3d');
  c.fillStyle = '#f6f2e8';
  c.fillRect(x, y, w, h);
  c.fillStyle = MAIN;
  c.fillRect(x, y, w * 0.03, h);
  text(c, title, mid, y + h * 0.36, { size: 27, color: '#1b2148' });
  line(c, mid - 72, y + h * 0.56, mid + 72, y + h * 0.56, MAIN, 4);
  text(c, 'by you', mid, y + h * 0.74, {
    size: 20,
    color: '#6a6f86',
    weight: 600,
  });
}
/** The lectern with its laptop; its front looks at the class. */
function lectern(c: C, x: number, y: number, s: number) {
  shadow(c, x, y, s * 0.42, s * 0.07);
  shape(
    c,
    [
      [x - s * 0.27, y - s],
      [x + s * 0.27, y - s],
      [x + s * 0.23, y],
      [x - s * 0.23, y],
    ],
    '#9b6238',
    ink.dark,
    2.6,
  );
  box(
    c,
    x - s * 0.15,
    y - s * 0.78,
    s * 0.3,
    s * 0.5,
    s * 0.03,
    '#ad7446',
    shade('#9b6238', -0.3),
    2,
  );
  shape(
    c,
    [
      [x - s * 0.36, y - s * 1.02],
      [x + s * 0.36, y - s * 1.02],
      [x + s * 0.3, y - s * 1.12],
      [x - s * 0.3, y - s * 1.12],
    ],
    '#c08552',
    ink.dark,
    2.6,
  );
  box(
    c,
    x - s * 0.17,
    y - s * 1.3,
    s * 0.34,
    s * 0.22,
    s * 0.02,
    '#8d95a6',
    ink.dark,
    2.2,
  );
  circle(c, x, y - s * 1.19, s * 0.024, '#dfe4ee');
}
const fear = (k: number) =>
  ['Fear', k, k > 0.6 ? '#ee5a45' : '#f0b34a'] as const;
/** Drops of sweat round a head. */
function sweat(c: C, x: number, y: number, r: number, t: number, k: number) {
  if (k <= 0) return;
  for (let i = 0; i < 5; i += 1) {
    const age = (t * 0.9 + chance(i)) % 1,
      a = -Math.PI * (0.08 + 0.21 * i),
      px = x + Math.cos(a) * r * (1.1 + age * 0.5),
      py = y + Math.sin(a) * r * (1.1 + age * 0.4) + age * age * 34;
    c.save();
    c.globalAlpha *= k * (1 - age);
    c.beginPath();
    c.moveTo(px, py - 11);
    c.quadraticCurveTo(px + 9, py + 3, px, py + 6);
    c.quadraticCurveTo(px - 9, py + 3, px, py - 11);
    c.fillStyle = '#8fd4f2';
    c.fill();
    c.strokeStyle = '#2d6f94';
    c.lineWidth = 1.8;
    c.stroke();
    c.restore();
  }
}

// ---- 1

const GO: readonly [number, number] = [0.9, 4.7];
function toFront(c: C, t: number) {
  const cam = seat(4, -8, 66);
  classroom(c, cam);
  onBoard(c, cam, 'My presentation');
  // Out of the row, up the aisle, round the lectern.
  const [x, z] = walkThrough(t, [
    [GO[0], 0.05, 4.2],
    [3.1, 0.05, 1.5],
    [3.4, 0.25, 1.1],
    [GO[1], 1.75, 0.75],
  ]);
  const [px, py] = cam.at(x, 0, z),
    h = 1.76 * cam.px(x, 0.9, z),
    goes = during(t, GO[0], GO[1], 0.2),
    round = between(t, GO[1], GO[1] + 0.45),
    turn =
      t < 3.1 ? 270 : lerp(lerp(270, 350, between(t, 3.1, 3.4)), 450, round);
  const far = Math.hypot(x - 0.05, z - 4.2);
  const you = () => {
    const j = person(c, {
      x: px,
      y: py,
      h,
      look: looks.you,
      turn,
      t,
      mood: round > 0.5 ? 'oh' : 'plain',
      pose: poses(goes, [
        [0, stand],
        [1, walk(steps(far * 100, 176))],
      ]),
    });
    sweat(c, j.head[0], j.head[1], h * 0.1, t, between(t, 2.4, 3.6));
  };
  // The way there.
  const way: Point[] = (
    [
      [0.05, 3.4],
      [0.05, 1.7],
      [0.35, 1.05],
      [1.5, 0.8],
    ] as const
  ).map(([a, b]) => cam.at(a, 0.02, b));
  path(c, way, { color: ink.yellow, width: 6, t, show: 1, head: true });
  const stands = () => {
    const [lx, ly] = cam.at(1.85, 0, 1.25);
    lectern(c, lx, ly, 1.02 * cam.px(1.85, 0.5, 1.25));
  };
  if (z < 3) you();
  stands();
  // Every head follows.
  for (const [sx, look] of FAR_ROW)
    pupil(c, cam, sx, 3.1, look, t, {
      pose: change(sit, { look: (x - sx) * 9, head: 4 }),
    });
  if (z >= 3) you();
  for (const [sx, look] of NEAR_ROW)
    pupil(c, cam, sx * 1.25, 4.6, look, t, {
      pose: change(sit, { look: (x - sx) * 9, head: 4 }),
    });
  bars(c, [fear(lerp(0.2, 0.78, between(t, ...GO, ease.linear)))]);
}

// ---- 2

const BREATH: readonly [number, number] = [1.3, 3.2];
function breathe(c: C, t: number) {
  const cam = camera([0.75, 1.5, 4.6], [1.35, 1.12, 0], 48);
  classroom(c, cam);
  onBoard(c, cam, 'My presentation', 215);
  const air = between(t, ...BREATH, ease.linear),
    out = between(t, BREATH[1], BREATH[1] + 0.8),
    calm = between(t, 1.6, 3.6),
    full = air * (1 - out),
    x = 1.75,
    z = 0.75;
  const [px, py] = cam.at(x, 0, z),
    h = 1.76 * cam.px(x, 0.9, z),
    tremble = (1 - calm) * Math.sin(t * 46) * 2.4;
  const j = person(c, {
    x: px + tremble,
    y: py - full * 5,
    h: h * (1 + 0.02 * full),
    look: looks.you,
    turn: 90,
    t,
    mood: calm > 0.8 ? 'happy' : calm > 0.3 ? 'plain' : 'oh',
    pose: poses(full, [
      [0, change(stand, { armR: [30, 12, 74], armL: [30, 12, 74] })],
      [1, change(stand, { armR: [26, 26, 84], armL: [26, 26, 84], head: -9 })],
    ]),
  });
  sweat(c, j.head[0], j.head[1], h * 0.11, t, 1 - calm);
  const [lx, ly] = cam.at(x, 0, 1.2);
  lectern(c, lx, ly, 0.98 * cam.px(x, 0.5, 1.2));
  // Air goes in, air goes out.
  const [mx, my] = [j.head[0], j.head[1] + h * 0.045];
  for (const s of [-1, 1])
    for (let i = 0; i < 2; i += 1) {
      const into = during(t, ...BREATH, 0.25),
        k = (t * 1.1 + i * 0.5) % 1;
      if (into > 0)
        path(
          c,
          [
            [mx + s * (190 - 70 * k), my - 58 + i * 62 - 6 * k],
            [mx + s * (130 - 40 * k), my - 40 + i * 44],
            [mx + s * (76 - 8 * k), my + i * 8],
          ],
          {
            color: '#e9fbff',
            width: 5,
            dash: 0,
            head: true,
            show: into,
          },
        );
    }
  for (let i = 0; i < 6; i += 1) {
    const k = between(t, BREATH[1] + i * 0.05, BREATH[1] + 1 + i * 0.05);
    if (k > 0 && k < 1)
      circle(
        c,
        mx + (i % 2 ? 1 : -1) * (24 + 90 * k + i * 6),
        my + 6 - 24 * k * (i % 3),
        7 + 13 * k,
        `rgba(240,252,255,${0.65 * (1 - k)})`,
      );
  }
  // Two heads in front of us.
  for (const [sx, look] of [
    [0.02, looks.girlTwo],
    [2.52, looks.boyThree],
  ] as const)
    pupil(c, cam, sx, 2.6, look, t, { pose: change(sit, { head: 2 }) });
  bars(c, [
    fear(lerp(0.78, 0.55, between(t, 1.7, 3.5))),
    ...(t > BREATH[0] - 0.2 && t < BREATH[1] + 0.8
      ? ([['Breath', air * (1 - out), '#4fc4cf']] as const)
      : []),
  ]);
  stamp(c, 'tick', j.head[0] + 96, j.head[1] - 38, pop(t, 3.7), 31);
}

// ---- 3

const SAY = 2.6;
const SENTENCES = [
  'Everybody makes a line of their own and pushes.',
  'Everybody stands in one line. First come, first served.',
  'This is a straight line. I drew it myself.',
] as const;
/** The slide of the game with its drawing, upper left corner x, y. */
function slide(c: C, x: number, y: number, told: number) {
  const w = 540,
    h = 304;
  box(c, x - 8, y - 8, w + 16, h + 16, 4, '#2b2f3d', ink.dark, 2.4);
  c.fillStyle = '#f6f2e8';
  c.fillRect(x, y, w, h);
  c.fillStyle = MAIN;
  c.fillRect(x, y, 14, h);
  text(c, 'One line for everybody', x + 36, y + 38, {
    size: 32,
    color: '#1b2148',
    align: 'left',
  });
  line(c, x + 36, y + 64, x + 250, y + 64, MAIN, 5);
  // The counter and the queue.
  const ground = y + 178;
  box(c, x + 40, ground - 62, 96, 62, 4, '#c08552', ink.dark, 2.4);
  box(c, x + 34, ground - 72, 108, 13, 4, '#e2ad75', ink.dark, 2.4);
  box(c, x + 44, ground - 112, 88, 30, 5, MAIN, ink.dark, 2.4);
  text(c, 'Counter', x + 88, ground - 96, { size: 19, color: ink.white });
  ['#f2913d', '#7fa650', '#8c7ac0', '#c8577a', '#1aa6b4'].forEach(
    (color, i) => {
      const px = x + 184 + i * 66;
      circle(c, px, ground - 62, 13, '#c98d5e', ink.dark, 2.2);
      box(c, px - 15, ground - 47, 30, 47, 11, color, ink.dark, 2.2);
      if (i)
        path(
          c,
          [
            [px - 20, ground - 82],
            [px - 46, ground - 82],
          ],
          { color: '#9aa0b4', width: 3, dash: 0, head: true },
        );
    },
  );
  line(c, x + 30, ground, x + w - 24, ground, '#b9b19c', 3);
  [
    'First come, first served',
    'One slow order stops nobody',
    'The next free counter calls',
  ].forEach((words, i) => {
    const k = told > 0 ? Math.min(1, Math.max(0, told * 3 - i)) : 0,
      qy = y + 210 + i * 32;
    if (k <= 0) return;
    c.save();
    c.globalAlpha *= k;
    circle(c, x + 46, qy, 6, MAIN);
    text(c, words, x + 66 + (1 - k) * 24, qy + 1, {
      size: 22,
      color: '#1b2148',
      align: 'left',
      weight: 600,
    });
    c.restore();
  });
}
/** The three sentences, as in the game. */
function choices(
  c: C,
  words: readonly string[],
  took: number | undefined,
  good: boolean,
  show = 1,
) {
  if (show <= 0) return;
  at(c, 480, 456 + (1 - show) * 120, {}, () => {
    box(c, -400, -68, 800, 140, 14, 'rgba(8,10,30,.35)');
    box(c, -400, -72, 800, 140, 14, '#111738', '#5a68b8', 2);
    words.forEach((s, i) => {
      const y = -48 + i * 44,
        mine = took === i;
      box(
        c,
        -390,
        y - 18,
        780,
        38,
        8,
        mine ? (good ? '#2f9e5b' : '#c5372c') : '#1f2852',
      );
      box(c, -384, y - 13, 30, 28, 6, '#fffdf6', ink.dark, 2);
      text(c, String(i + 1), -369, y + 2, { size: 20, color: ink.dark });
      text(c, s, -340, y + 2, {
        size: 21,
        color: ink.white,
        align: 'left',
        weight: 600,
      });
    });
  });
}
/** The front of the room with the slide: you stand at the right. */
function stageOf(
  c: C,
  t: number,
  how: { told: number; mood: Mood; shakes?: number; talks?: number },
) {
  room(c, { floor: 420, wall: '#cfc7b8', tiles: '#a8a195' });
  c.fillStyle = '#7d6a60';
  c.fillRect(0, 252, 960, 156);
  glow(c, 320, 210, 420, '#fff6da', 0.4);
  slide(c, 56, 62, how.told);
  const x = 772,
    talks = how.talks ?? 0;
  const j = person(c, {
    x: x + (how.shakes ?? 0) * Math.sin(t * 48) * 3,
    y: 470,
    h: 338,
    look: looks.you,
    turn: 112,
    t,
    mood: how.mood,
    pose: poses(talks, [
      [0, change(stand, { armR: [32, 12, 70], armL: [32, 12, 70] })],
      [
        1,
        change(stand, {
          armR: [78 + 7 * Math.sin(t * 6), 40, 22],
          armL: [32, 12, 70],
        }),
      ],
    ]),
  });
  lectern(c, x + 14, 500, 190);
  return j;
}
function say(c: C, t: number) {
  const told = between(t, SAY + 0.3, SAY + 1.5),
    j = stageOf(c, t, {
      told,
      mood: t > SAY + 0.2 ? 'happy' : 'plain',
      talks: during(t, SAY + 0.1, 5.8, 0.25),
    });
  choices(
    c,
    SENTENCES,
    t > SAY + 0.05 ? 1 : undefined,
    true,
    between(t, 0.2, 0.6) * (1 - between(t, 4.7, 5.1)),
  );
  // What the sentence and the drawing have in common.
  if (t < SAY) ring2(c, 374, 210, 178, 66, during(t, 1, SAY));
  speech(c, 'One line for all!', j.head[0], j.head[1] - 34, {
    show: during(t, SAY + 0.2, 6),
    up: 22,
    aside: -10,
  });
  stamp(
    c,
    'tick',
    872,
    454,
    pop(t, SAY + 0.3) * (1 - between(t, 4.6, 4.8)),
    28,
  );
  bars(c, [fear(lerp(0.55, 0.4, between(t, SAY + 0.3, SAY + 1.1)))]);
}
function ring2(
  c: C,
  x: number,
  y: number,
  rx: number,
  ry: number,
  show: number,
) {
  if (show <= 0) return;
  c.save();
  c.globalAlpha *= show;
  oval(c, x, y, rx, ry, undefined, clear('#e8a200', 0.9), 5);
  c.restore();
}

// ---- 4

const LOOK: readonly [number, number] = [0.9, 2.1],
  THROW = 2.6,
  HIT = 3.0;
/** A desk from the front, its middle at x. */
function deskFront(c: C, x: number, y: number, s: number) {
  for (const q of [-1, 1])
    box(
      c,
      x + q * 112 * s - 6 * s,
      y,
      12 * s,
      110 * s,
      3,
      '#8b919e',
      ink.dark,
      2,
    );
  shape(
    c,
    [
      [x - 116 * s, y - 50 * s],
      [x + 116 * s, y - 50 * s],
      [x + 136 * s, y],
      [x - 136 * s, y],
    ],
    '#c08552',
    ink.dark,
    2.4,
  );
  box(c, x - 136 * s, y, 272 * s, 32 * s, 3, '#9b6238', ink.dark, 2.4);
}
const SLEEPS: Look = {
  wear: 'shirt',
  top: '#8a3a44',
  bottom: '#3a4566',
  skin: looks.boy.skin,
};
function listener(
  c: C,
  x: number,
  y: number,
  s: number,
  look: Look,
  t: number,
  how: { mood?: Mood; look?: number; hop?: number; claps?: boolean } = {},
) {
  const hop = how.hop ?? 0,
    clap = 8 + 22 * swing(t + x * 0.01, 0.34);
  const j = person(c, {
    x,
    y: y + 60 * s,
    h: 350 * s,
    hip: [x, y - 6 * s - hop * 34 * s],
    look,
    turn: 90,
    t: t + x,
    noShadow: true,
    mood: how.mood ?? 'plain',
    pose: change(sit, { look: how.look ?? 0 }),
    ...(how.claps
      ? {
          hands: {
            right: [x - clap * s, y - 96 * s] as Point,
            left: [x + clap * s, y - 96 * s] as Point,
          },
        }
      : {}),
  });
  deskFront(c, x, y, s);
  return j;
}
/** Head on the arms. */
function asleep(c: C, x: number, y: number, s: number, t: number) {
  const up = Math.sin(t * 2.2) * 2.4 * s,
    top = SLEEPS.top!,
    skin = SLEEPS.skin!;
  // The back is bent over the desk.
  c.beginPath();
  c.moveTo(x - 84 * s, y);
  c.quadraticCurveTo(x - 86 * s, y - 100 * s - up, x, y - 112 * s - up);
  c.quadraticCurveTo(x + 86 * s, y - 100 * s - up, x + 84 * s, y);
  c.closePath();
  c.fillStyle = shade(top, -0.12);
  c.fill();
  c.strokeStyle = ink.dark;
  c.lineWidth = 2.4;
  c.stroke();
  deskFront(c, x, y, s);
  // Head on its side, then the arms before it.
  const hy = y - 62 * s - up * 0.6;
  circle(c, x + 6 * s, hy, 42 * s, skin, ink.dark, 2.4);
  c.beginPath();
  c.arc(x + 6 * s, hy, 43 * s, Math.PI * 0.86, Math.PI * 2.02);
  c.quadraticCurveTo(x + 10 * s, hy - 20 * s, x - 34 * s, hy + 18 * s);
  c.closePath();
  c.fillStyle = '#2b2322';
  c.fill();
  c.stroke();
  for (const q of [-8, 24]) {
    c.beginPath();
    c.arc(x + q * s, hy + 5 * s, 8 * s, 0.15 * Math.PI, 0.85 * Math.PI);
    c.lineWidth = 2.8;
    c.stroke();
  }
  oval(c, x + 9 * s, hy + 25 * s, 6 * s, 4 * s + up * 0.6, '#7a2b2b');
  for (const q of [-1, 1]) {
    line(
      c,
      x + q * 78 * s,
      y - 46 * s,
      x - q * 22 * s,
      y - 22 * s,
      ink.dark,
      35 * s,
    );
    line(
      c,
      x + q * 78 * s,
      y - 46 * s,
      x - q * 22 * s,
      y - 22 * s,
      top,
      30 * s,
    );
    circle(c, x - q * 44 * s, y - 19 * s, 13 * s, skin, ink.dark, 2);
  }
}
function sleeper(c: C, t: number) {
  const [sx, sy] = shake(t, HIT, 6, 0.3);
  c.translate(sx, sy);
  room(c, { floor: 330, wall: '#cfc7b8', tiles: '#a8a195' });
  c.fillStyle = '#7d6a60';
  c.fillRect(0, 196, 960, 122);
  // A door at the back.
  box(c, 60, 78, 104, 240, 3, '#7b4f2f', ink.dark, 2.4);
  box(c, 74, 94, 76, 86, 2, '#8f6240', shade('#7b4f2f', -0.25), 2);
  circle(c, 146, 208, 5, '#d9c27a', ink.dark, 1.6);
  const woke = t > HIT;
  for (const [x, look] of [
    [250, looks.girlThree],
    [500, looks.girlTwo],
    [760, looks.boyThree],
  ] as const)
    listener(c, x, 316, 0.62, look, t, { mood: woke ? 'happy' : 'plain' });
  listener(c, 156, 448, 1, looks.girl, t, {
    look: woke ? 34 : 0,
    mood: woke ? 'happy' : 'plain',
  });
  listener(c, 480, 448, 1, looks.boyTwo, t, {
    look: woke ? 34 : 0,
    mood: woke ? 'happy' : 'plain',
  });
  const hx = 800,
    hy = 384;
  if (!woke) {
    asleep(c, hx, 448, 1, t);
    for (let i = 0; i < 3; i += 1) {
      const k = (t * 0.55 + i / 3) % 1;
      text(c, 'z', hx + 52 + k * 58, hy - 52 - k * 110, {
        size: 24 + 26 * k,
        color: clear('#ffffff', Math.sin(k * Math.PI)),
        edge: clear('#2b2f5e', Math.sin(k * Math.PI)),
      });
    }
    speech(c, 'khrrr\u2026', hx - 30, hy - 52, {
      show: during(t, 0.2, 2.5),
      up: 26,
      aside: -44,
    });
  } else {
    const hop = Math.max(0, Math.sin(Math.min(1, (t - HIT) / 0.5) * Math.PI));
    const j = listener(c, hx, 448, 1, SLEEPS, t, { mood: 'oh', hop });
    burst(c, hx + 6, hy - 10, between(t, HIT, HIT + 0.45), 110);
    speech(c, 'PRESENT, SIR!', j.head[0], j.head[1] - 40, {
      show: pop(t, HIT + 0.25) * (1 - between(t, 5.7, 5.9)),
      up: 28,
      aside: -40,
      size: 25,
    });
    stamp(c, 'tick', hx - 128, 300, pop(t, HIT + 0.9), 32);
  }
  // The look goes to him, the chalk after it.
  const [ax, ay] = walkThrough(t, [
    [LOOK[0], 440, 250],
    [LOOK[1], hx + 6, hy],
  ]);
  if (!woke) aim(c, ax, ay, between(t, 1.7, 2.3), ink.yellow, 25);
  const fly = between(t, THROW + 0.08, HIT, ease.linear),
    wind = during(t, THROW - 0.35, THROW + 0.1, 0.2);
  hand(c, {
    x:
      566 +
      26 * wind +
      40 * between(t, THROW, HIT) * (1 - between(t, 3.2, 3.6)),
    y: 548 + 30 * between(t, 3.3, 3.8) - 26 * wind,
    size: 140,
    turn: 290 - 18 * wind,
    shape: fly > 0 ? fingers.open : fingers.pinch,
    arm: 1,
    ...(fly > 0
      ? {}
      : {
          hold: (q: C) => box(q, 88, -34, 36, 13, 5, '#ffffff', ink.dark, 2.2),
        }),
  });
  if (fly > 0 && fly < 1)
    at(
      c,
      lerp(640, hx, fly),
      lerp(430, hy, fly) - Math.sin(fly * Math.PI) * 90,
      { turn: t * 1300 },
      () => box(c, -17, -6, 34, 12, 5, '#ffffff', ink.dark, 2.2),
    );
}

// ---- 5

const BAD = 1.4,
  SECOND = 4.4,
  RIGHT = 5.1;
const LAST = [
  'Thank you. Now everybody knows how to queue.',
  'I have forgotten what this was about.',
  'Please push harder at the counter.',
] as const;
function ends(c: C, t: number) {
  if (t < SECOND) {
    const lost = t > BAD + 0.7,
      j = stageOf(c, t, {
        told: 0,
        mood: lost ? 'sad' : t > BAD ? 'oh' : 'plain',
        shakes: between(t, BAD, BAD + 0.4),
      });
    sweat(c, j.head[0], j.head[1], 42, t, 1);
    choices(
      c,
      SENTENCES,
      t > BAD ? 0 : undefined,
      false,
      1 - between(t, 2.3, 2.6),
    );
    speech(c, 'Er\u2026 er\u2026', j.head[0], j.head[1] - 34, {
      show: during(t, BAD + 0.4, SECOND - 0.3),
      up: 22,
      aside: -60,
    });
    // A paper ball comes from the class.
    const k = between(t, 2.6, 3.2, ease.linear);
    if (k > 0) {
      const s = Math.max(0, t - 3.2),
        x = k < 1 ? lerp(-20, j.head[0] - 26, k) : j.head[0] - 26 - s * 130,
        y =
          k < 1
            ? lerp(470, j.head[1] - 6, k) - Math.sin(k * Math.PI) * 150
            : j.head[1] - 6 - 90 * s + 520 * s * s;
      circle(c, x, y, 17, '#f7f2e4', ink.dark, 2.4);
      line(c, x - 8, y - 5, x + 3, y + 2, '#a9a392', 2);
      line(c, x + 3, y + 2, x + 8, y - 6, '#a9a392', 2);
      line(c, x + 2, y + 2, x - 2, y + 10, '#a9a392', 2);
      burst(c, j.head[0] - 26, j.head[1], between(t, 3.2, 3.6), 60);
    }
    bars(c, [fear(lerp(0.84, 1, between(t, BAD + 0.1, BAD + 0.8)))]);
    stamp(c, 'cross', 640, 150, pop(t, BAD + 0.8), 42);
  } else {
    const done = t > RIGHT + 0.7,
      up = pop(t, RIGHT + 0.7);
    const j = stageOf(c, t, {
      told: 1,
      mood: 'happy',
      talks: during(t, RIGHT, RIGHT + 1, 0.2),
    });
    if (!done || up < 0.3)
      choices(
        c,
        LAST,
        t > RIGHT + 0.05 ? 0 : undefined,
        true,
        1 - between(t, RIGHT + 0.5, RIGHT + 0.8),
      );
    speech(c, 'Thank you!', j.head[0], j.head[1] - 34, {
      show: pop(t, RIGHT + 0.2),
      up: 22,
      aside: -20,
    });
    // The class stands up before us and claps.
    if (done)
      [looks.girl, looks.girlTwo, looks.boy, looks.boyTwo].forEach(
        (look, i) => {
          const x = 84 + i * 158,
            clap = 8 + 24 * swing(t + i * 0.11, 0.32);
          person(c, {
            x,
            y: 700 + (1 - up) * 260,
            h: 390,
            look,
            turn: 270,
            t: t + i,
            noShadow: true,
            pose: HAPPY,
            hands: {
              right: [x + clap, 286 + (1 - up) * 260],
              left: [x - clap, 286 + (1 - up) * 260],
            },
          });
        },
      );
    bars(c, [fear(lerp(0.3, 0.08, between(t, RIGHT + 0.1, RIGHT + 0.9)))]);
    stamp(c, 'tick', 640, 150, pop(t, RIGHT + 0.9), 42);
    confetti(c, t, RIGHT + 0.8);
  }
  const shut = Math.min(
    between(t, SECOND - 0.22, SECOND),
    1 - between(t, SECOND, SECOND + 0.25),
  );
  if (shut > 0) {
    c.fillStyle = `rgba(13,16,38,${shut})`;
    c.fillRect(0, 0, 960, 540);
  }
}

const tutorial: Tutorial = {
  id: 'presentation',
  theme: { back: '#5b4a42', main: '#157f8c', accent: '#ffc94a' },
  steps: [
    {
      title: 'Walk to the front',
      text: 'It is your turn to speak. Hold W and walk to the desk at the front. Your fear grows with every step.',
      seconds: 6.4,
      keys: [{ key: 'Hold W', down: [GO] }],
      draw: toFront,
    },
    {
      title: 'First a deep breath',
      text: 'Hold Space until the breath bar is full. The fear falls. Do it again whenever the words get blurred.',
      seconds: 5.6,
      keys: [{ key: 'Hold Space', down: [BREATH] }],
      draw: breathe,
    },
    {
      title: 'Say what fits the slide',
      text: 'Look at the slide, then press 1, 2 or 3 for the sentence that belongs to it. A right one takes fear away.',
      seconds: 6.8,
      keys: [{ key: '2', down: [[SAY, SAY + 0.3]] }],
      draw: say,
    },
    {
      title: 'Wake the one who sleeps',
      text: 'Somebody snores. Look at him with the mouse and click: the chalk flies. Clapping with C works, too.',
      seconds: 6.4,
      keys: [
        { key: 'Mouse', down: [LOOK] },
        { key: 'Left click', down: [[THROW, THROW + 0.3]] },
      ],
      draw: sleeper,
    },
    {
      title: 'Keep the bar from filling',
      text: 'Wrong sentences and silence bring fear. With a full bar your voice is gone. Reach the end, and the class claps.',
      seconds: 8.2,
      keys: [
        {
          key: '1',
          down: [
            [BAD, BAD + 0.3],
            [RIGHT, RIGHT + 0.3],
          ],
        },
      ],
      draw: ends,
    },
  ],
};
export default tutorial;
