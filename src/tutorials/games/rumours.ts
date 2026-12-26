import {
  arrow,
  at,
  between,
  board,
  box,
  building,
  burst,
  change,
  cheer,
  circle,
  clear,
  confetti,
  during,
  dust,
  ease,
  glow,
  hills,
  ink,
  keycap,
  label,
  land,
  lerp,
  line,
  lookAt,
  looks,
  loop,
  mist,
  oval,
  person,
  point,
  pop,
  poses,
  ring,
  run,
  sad,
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
  text,
  through,
  tree,
  walk,
} from '../kit';
import type { C, Look, Point, Pose } from '../kit';
import type { Tutorial } from '../types';

// Campus rumours: see the truth, run after the whisper, find the one thing that
// was added, catch the one who began it. Words, goals and rules are those of
// src/stories/rumours; the rumour is "The samosa".

const WARM = '#ffd98a';

// ---- things of the scene

function samosa(c: C, x: number, y: number, w: number, ground = true) {
  const h = w * 0.72;
  if (ground) shadow(c, x, y, w * 0.54, w * 0.08);
  const body = () => {
    c.beginPath();
    c.moveTo(x - w * 0.46, y - h * 0.02);
    c.quadraticCurveTo(x - w * 0.53, y - h * 0.12, x - w * 0.42, y - h * 0.26);
    c.quadraticCurveTo(x - w * 0.18, y - h * 0.86, x - w * 0.03, y - h * 0.98);
    c.quadraticCurveTo(x + w * 0.03, y - h * 1.03, x + w * 0.09, y - h * 0.94);
    c.quadraticCurveTo(x + w * 0.3, y - h * 0.62, x + w * 0.46, y - h * 0.22);
    c.quadraticCurveTo(x + w * 0.52, y - h * 0.06, x + w * 0.42, y - h * 0.01);
    c.quadraticCurveTo(x, y + h * 0.05, x - w * 0.46, y - h * 0.02);
    c.closePath();
  };
  body();
  c.fillStyle = '#dc9a45';
  c.fill();
  c.save();
  body();
  c.clip();
  shape(
    c,
    [
      [x + w * 0.04, y - h],
      [x + w * 0.6, y - h * 0.1],
      [x + w * 0.5, y + h * 0.1],
      [x + w * 0.12, y + h * 0.1],
    ],
    '#c07f32',
  );
  for (const [a, b, r] of [
    [-0.22, 0.3, 0.05],
    [-0.08, 0.6, 0.04],
    [-0.02, 0.24, 0.035],
    [0.22, 0.36, 0.04],
    [-0.32, 0.14, 0.03],
    [0.32, 0.14, 0.03],
  ] as const)
    oval(c, x + a * w, y - b * h, r * w, r * w * 0.7, 'rgba(150,88,28,.4)');
  c.restore();
  // The crimped seam.
  c.beginPath();
  for (let i = 0; i <= 10; i += 1)
    c.lineTo(
      x + w * lerp(0.05, 0.13, i / 10) + (i % 2 ? w * 0.022 : -w * 0.014),
      y - h * lerp(0.95, 0.01, i / 10),
    );
  c.strokeStyle = '#8f5a20';
  c.lineWidth = Math.max(1.6, w * 0.014);
  c.stroke();
  c.beginPath();
  c.moveTo(x - w * 0.34, y - h * 0.3);
  c.quadraticCurveTo(x - w * 0.16, y - h * 0.72, x - w * 0.05, y - h * 0.86);
  c.strokeStyle = 'rgba(255,236,186,.75)';
  c.lineWidth = Math.max(1.5, w * 0.024);
  c.lineCap = 'round';
  c.stroke();
  body();
  c.lineWidth = Math.max(2, Math.min(4, w * 0.014));
  c.strokeStyle = ink.dark;
  c.stroke();
}
function bench(c: C, x: number, y: number, w: number) {
  shadow(c, x, y, w * 0.56, w * 0.07);
  for (const s of [-1, 1])
    box(
      c,
      x + s * w * 0.38 - 5,
      y - w * 0.24,
      10,
      w * 0.24,
      2,
      '#4d5872',
      ink.dark,
      2.2,
    );
  box(c, x - w / 2, y - w * 0.52, w, w * 0.1, 4, '#b9713d', ink.dark, 2.4);
  box(c, x - w / 2, y - w * 0.39, w, w * 0.09, 4, '#a8642f', ink.dark, 2.4);
  box(
    c,
    x - w / 2 - 3,
    y - w * 0.27,
    w + 6,
    w * 0.09,
    4,
    '#c98449',
    ink.dark,
    2.4,
  );
}
function bin(c: C, x: number, y: number, h: number) {
  shadow(c, x, y, h * 0.42, h * 0.08);
  shape(
    c,
    [
      [x - h * 0.34, y - h * 0.86],
      [x + h * 0.34, y - h * 0.86],
      [x + h * 0.27, y],
      [x - h * 0.27, y],
    ],
    '#3f8a5c',
    ink.dark,
    2.6,
  );
  for (const s of [-0.12, 0.12])
    line(
      c,
      x + s * h,
      y - h * 0.72,
      x + s * h * 0.85,
      y - h * 0.12,
      '#2d6a45',
      3,
    );
  box(c, x - h * 0.39, y - h, h * 0.78, h * 0.17, 5, '#56a876', ink.dark, 2.6);
}
function sunshade(c: C, x: number, y: number, h: number) {
  shadow(c, x, y, h * 0.3, h * 0.05);
  line(c, x, y, x, y - h * 0.8, ink.dark, 8);
  line(c, x, y, x, y - h * 0.8, '#e9e2cf', 4.5);
  const r = h * 0.5,
    top = y - h,
    low = y - h * 0.68;
  for (let i = 0; i < 6; i += 1)
    shape(
      c,
      [
        [x, top],
        [x - r + (i * r) / 3, low],
        [x - r + ((i + 1) * r) / 3, low],
      ],
      i % 2 ? '#fff3df' : '#e0564a',
    );
  shape(
    c,
    [
      [x, top],
      [x - r, low],
      [x + r, low],
    ],
    undefined,
    ink.dark,
    2.6,
  );
}
function satchel(c: C, x: number, y: number, w: number) {
  shadow(c, x, y, w * 0.6, w * 0.1);
  box(
    c,
    x - w / 2,
    y - w * 0.95,
    w,
    w * 0.95,
    w * 0.22,
    '#4c6fb5',
    ink.dark,
    2.4,
  );
  box(
    c,
    x - w * 0.34,
    y - w * 0.42,
    w * 0.68,
    w * 0.34,
    w * 0.1,
    '#7896cf',
    ink.dark,
    2,
  );
}
/** The whisper: a drop of light with a tail, and words that fall out of it. */
function whisper(
  c: C,
  way: (t: number) => Point,
  t: number,
  how: { show?: number; tired?: number } = {},
) {
  const { show = 1, tired = 0 } = how;
  if (show <= 0) return;
  const [x, y] = way(t);
  c.save();
  c.globalAlpha *= show;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  for (const [w, color] of [
    [15, 'rgba(255,170,70,.3)'],
    [8, '#ffb545'],
    [3.4, '#fff6da'],
  ] as const)
    for (let i = 0; i < 16; i += 1) {
      const a = way(t - i * 0.045),
        b = way(t - (i + 1) * 0.045);
      c.beginPath();
      c.moveTo(a[0], a[1]);
      c.lineTo(b[0], b[1]);
      c.lineWidth = Math.max(0.6, w * (1 - i / 16));
      c.strokeStyle = color;
      c.stroke();
    }
  glow(c, x, y, 62 - 22 * tired, '#ffcf6a', 0.95 - 0.35 * tired);
  circle(c, x, y, 12 - 2 * tired, '#fffbe9', '#f0932b', 3);
  c.restore();
}

/** Lawn before a building, so wide that one can run along it. */
function campus(c: C, t: number, cam = 0) {
  sky(c, 'day', t, 392);
  hills(c, 392, '#8dbf9a', 5, 46);
  land(c, 390, '#79b560');
  const far = (((cam * 0.45) % 1240) + 1240) % 1240;
  building(c, 90 - far, 402, 430, 214, { floors: 2, bays: 6, lit: 0.2 });
  building(c, 760 - far, 402, 330, 176, {
    floors: 2,
    bays: 4,
    color: '#d9a27e',
  });
  building(c, 1330 - far, 402, 430, 214, { floors: 2, bays: 6, lit: 0.2 });
  building(c, 2000 - far, 402, 330, 176, {
    floors: 2,
    bays: 4,
    color: '#d9a27e',
  });
  for (let i = 0; i < 5; i += 1) {
    const x = ((((i * 330 + 40 - cam * 0.78) % 1650) + 1650) % 1650) - 180;
    tree(c, x, 418, i % 2 ? 196 : 168, {
      t: t + i,
      kind: i % 2 ? 'tall' : 'round',
    });
  }
}
function pavement(c: C, cam: number) {
  c.fillStyle = '#e4cfa4';
  c.fillRect(0, 446, 960, 72);
  c.fillStyle = '#c9b183';
  c.fillRect(0, 446, 960, 5);
  c.fillRect(0, 514, 960, 4);
  for (let i = 0; i < 12; i += 1) {
    const x = ((((i * 100 - cam) % 1200) + 1200) % 1200) - 60;
    line(c, x, 451, x - 34, 514, 'rgba(150,120,70,.4)', 2.4);
  }
}

/** The arrow and the bar that the game shows at the top. */
function way(c: C, metres: number, left: number) {
  box(c, 330, 18, 300, 56, 16, 'rgba(12,16,44,.72)');
  at(c, 360, 46, { turn: 90 }, () =>
    shape(
      c,
      [
        [0, -17],
        [12, 14],
        [0, 6],
        [-12, 14],
      ],
      ink.yellow,
      ink.dark,
      2,
    ),
  );
  text(c, `${Math.round(metres)} m`, 384, 47, {
    size: 24,
    color: ink.white,
    align: 'left',
  });
  box(c, 454, 38, 160, 16, 8, '#3a4676');
  box(
    c,
    454,
    38,
    Math.max(16, 160 * left),
    16,
    8,
    left < 0.2 ? ink.red : ink.orange,
  );
}
const chip = (c: C, words: string, x = 96, bump = 0) =>
  at(c, x, 46, { size: 1 + 0.15 * bump }, () =>
    label(c, words, 0, 0, { size: 24 }),
  );

const LIPS: Pose = change(stand, {
  lean: 13,
  head: 4,
  armR: [96, 12, 118],
});
const GASP: Pose = change(stand, {
  lean: -5,
  armR: [126, 26, 122],
  armL: [122, 26, 124],
});
const LAUGH: Pose = change(stand, {
  lean: 16,
  head: -12,
  armR: [36, 6, 92],
  armL: [30, 6, 96],
});

// ---- 1

const DROP = 1.5,
  CLICK = 3.3;
/** The scene as it really was. `x`, `y`: the ground under the samosa. */
function truth(c: C, t: number, still = false) {
  campus(c, still ? 0 : t);
  bench(c, 212, 440, 150);
  bin(c, 356, 440, 66);
  sunshade(c, 820, 446, 218);
  const fall = still ? 1 : between(t, DROP, DROP + 0.45, ease.in);
  const j = person(c, {
    x: 540,
    y: 486,
    h: 226,
    look: looks.boyThree,
    turn: 40,
    ...(still ? {} : { t }),
    mood: fall > 0 ? 'sad' : 'happy',
    pose: still
      ? sad
      : poses(t, [
          [0, change(stand, { armR: [62, 4, 78] })],
          [DROP, change(stand, { armR: [62, 4, 78] })],
          [DROP + 0.4, GASP],
          [DROP + 1.1, GASP],
          [DROP + 1.6, sad],
        ]),
  });
  satchel(c, 690, 482, 50);
  const hx = lerp(j.right[0] + 8, 604, fall),
    hy = lerp(j.right[1] + 6, 496, fall);
  if (fall > 0) {
    oval(c, 604, 499, 40, 9, '#fbf8ef', shade('#fbf8ef', -0.4), 2);
  }
  samosa(
    c,
    fall > 0 ? hx : j.right[0] + 8,
    fall > 0 ? hy : j.right[1] + 6,
    46,
    fall >= 1,
  );
  return j;
}
/** A photo with a white frame; `draw` fills it with a whole stage. */
function photo(
  c: C,
  x: number,
  y: number,
  w: number,
  words: string,
  turn: number,
  draw: () => void,
) {
  const k = w / 960;
  at(c, x, y, { turn }, () => {
    const h = 540 * k,
      e = w * 0.045,
      low = Math.max(w * 0.12, 24);
    box(
      c,
      -w / 2 - e + 5,
      -h / 2 - e + 7,
      w + 2 * e,
      h + e + low,
      4,
      'rgba(12,16,44,.35)',
    );
    box(
      c,
      -w / 2 - e,
      -h / 2 - e,
      w + 2 * e,
      h + e + low,
      4,
      '#fffdf4',
      ink.dark,
      2.4,
    );
    c.save();
    c.beginPath();
    c.rect(-w / 2, -h / 2, w, h);
    c.clip();
    c.translate(-w / 2, -h / 2);
    c.scale(k, k);
    draw();
    c.restore();
    c.strokeStyle = clear(ink.dark, 0.5);
    c.lineWidth = 1.6;
    c.strokeRect(-w / 2, -h / 2, w, h);
    if (words)
      text(c, words, 0, h / 2 + low * 0.5, { size: Math.max(18, w * 0.052) });
  });
}
function remember(c: C, t: number) {
  truth(c, Math.min(t, CLICK + 0.05));
  if (t < CLICK) {
    speech(c, 'Oh no. My samosa!', 548, 246, {
      show: during(t, DROP + 0.5, CLICK, 0.25),
      aside: -30,
    });
    ring(c, 604, 494, 54, t, { show: between(t, 2.2, 2.5) });
    return;
  }
  // The photo slides to the corner; there the story begins to walk.
  const k = between(t, CLICK + 0.7, CLICK + 1.4);
  c.fillStyle = `rgba(22,20,60,${0.55 * between(t, CLICK, CLICK + 0.3)})`;
  c.fillRect(0, 0, 960, 540);
  if (k > 0) {
    c.save();
    c.globalAlpha = k;
    campus(c, t, 420);
    c.restore();
    c.globalAlpha = 1;
    const come = 1 - k;
    person(c, {
      x: 548 - 200 * come,
      y: 500,
      h: 268,
      look: looks.boy,
      turn: 0,
      t,
      alpha: k,
      pose: LIPS,
    });
    const told = t > 6;
    const ear = person(c, {
      x: 692 + 200 * come,
      y: 500,
      h: 268,
      look: looks.boyTwo,
      turn: told ? 120 : 160,
      t: t + 1,
      alpha: k,
      mood: told ? 'oh' : 'plain',
      pose: poses(t, [
        [5.8, stand],
        [6.1, GASP],
      ]),
    });
    speech(c, 'Bilal dropped a samosa. A BIG one!', 560, 238, {
      show: during(t, 4.9, 7.4, 0.25),
      aside: 24,
      up: 46,
    });
    whisper(
      c,
      (s) => {
        const a = (s - 5) * 4.6;
        return [
          ear.head[0] - 46 + Math.cos(a) * 26,
          ear.head[1] + 6 + Math.sin(a) * 18,
        ];
      },
      t,
      { show: between(t, 5, 5.3) },
    );
  }
  photo(
    c,
    lerp(480, 196, k),
    lerp(236, 176, k),
    lerp(620, 300, k),
    'What really happened',
    lerp(0, -5, k),
    () => truth(c, 0, true),
  );
  c.fillStyle = `rgba(255,255,255,${1 - between(t, CLICK, CLICK + 0.35)})`;
  c.fillRect(0, 0, 960, 540);
}

// ---- 2 and 3: the run

const RUNS = 330;
interface Ears {
  x: number;
  from: number;
  to: number;
  looks: readonly [Look, Look];
  word: string;
}
/** Two who stand on the way: the whisper goes round the first one's ear. */
function pair(c: C, e: Ears, cam: number, t: number) {
  const x = e.x - cam;
  if (x < -160 || x > 1120) return;
  const told = t > e.to - 0.25;
  person(c, {
    x: x + 78,
    y: 468,
    h: 184,
    look: e.looks[1],
    turn: 165,
    t: t + e.x,
    mood: told ? 'happy' : 'plain',
    pose: poses(t, [
      [e.to, stand],
      [e.to + 0.3, LAUGH],
    ]),
  });
  person(c, {
    x,
    y: 474,
    h: 188,
    look: e.looks[0],
    turn: told ? 95 : 25,
    t: t + e.x + 1,
    mood: told ? 'oh' : 'plain',
    pose: poses(t, [
      [e.to - 0.25, stand],
      [e.to, GASP],
      [e.to + 1.1, GASP],
      [e.to + 1.5, point],
    ]),
  });
  if (told)
    speech(c, e.word, x, 276, {
      show: during(t, e.to - 0.2, e.to + 1.2, 0.2),
      up: 30,
    });
}
const EARS: readonly [Ears, Ears] = [
  {
    x: 900,
    from: 1.35,
    to: 2.5,
    looks: [looks.boy, looks.boyThree],
    word: 'Kitna bara?',
  },
  {
    x: 1580,
    from: 3.5,
    to: 4.6,
    looks: [looks.girl, looks.girlThree],
    word: 'Like a car!',
  },
];
/** Where the whisper is on the long way. */
function flight(t: number): Point {
  const [a, b] = EARS;
  const wave = Math.sin(t * 5) * 16;
  const orbit = (e: Ears): Point => {
    const k = (t - e.from) * 5.6;
    return [
      e.x + Math.sin(k) * 44,
      300 + Math.sin(k * 0.6) * 8 - Math.cos(k) * 14,
    ];
  };
  if (t < a.from) {
    const k = between(t, 0, a.from, ease.linear);
    return [lerp(420, a.x, k), 300 + wave * (1 - k)];
  }
  if (t < a.to) return orbit(a);
  if (t < b.from) {
    const k = between(t, a.to, b.from, ease.out),
      [x, y] = [a.x + Math.sin((a.to - a.from) * 5.6) * 44, 294];
    return [lerp(x, b.x, k), y + wave * k * (1 - k) * 4 + 6 * k];
  }
  if (t < b.to) return orbit(b);
  const s = t - b.to,
    x = b.x + Math.sin((b.to - b.from) * 5.6) * 44;
  return [x + s * 300, 300 + 24 * Math.min(1, s) + wave * Math.min(1, s)];
}
function chase(c: C, t: number) {
  const me =
    200 +
    RUNS * Math.max(0, t - 0.5) -
    60 * between(t, 2.4, 3) -
    60 * between(t, 4.4, 5);
  const cam = me - 230;
  campus(c, t, cam);
  pavement(c, cam);
  for (const e of EARS) pair(c, e, cam, t);
  const go = t > 0.5;
  if (go) dust(c, 178, 504, loop(t, 0.34), 26);
  person(c, {
    x: 230,
    y: 506,
    h: 214,
    look: looks.you,
    t,
    pose: go
      ? run(steps(me - 200, 214, 'run'))
      : change(run(0.12), { lift: 0 }),
  });
  const tired = between(t, EARS[1].to, EARS[1].to + 0.5);
  const see = (s: number): Point => {
    const [x, y] = flight(Math.max(0, s));
    return [x - cam, y];
  };
  whisper(c, see, t, { tired });
  const [x, y] = see(t);
  if (tired > 0)
    label(c, 'Now it is tired', x + 6, y - 56, {
      show: pop(t, EARS[1].to + 0.15),
      back: '#1f8a4c',
    });
  else if (t < 1.2)
    label(c, 'The whisper', x + 20, y - 52, {
      show: pop(t, 0.2) * (1 - between(t, 1, 1.2)),
    });
  const heard = Number(t > EARS[0].to) + Number(t > EARS[1].to);
  way(c, Math.max(2, (x - 230) / 42), 1 - t / 11);
  chip(
    c,
    `Ears: ${heard} of 3`,
    98,
    during(t, EARS[0].to, EARS[0].to + 0.4) +
      during(t, EARS[1].to, EARS[1].to + 0.4),
  );
}

const EARLY = 1.7,
  GRAB = 5;
function pinboard(c: C, x: number, y: number, note: number, t: number) {
  shadow(c, x, y, 76, 10);
  for (const s of [-54, 54])
    box(c, x + s - 5, y - 196, 10, 196, 3, '#7a5236', ink.dark, 2.4);
  box(c, x - 74, y - 204, 148, 104, 5, '#7a5236', ink.dark, 2.6);
  box(c, x - 65, y - 195, 130, 86, 3, '#c99a63');
  for (const [a, b, w, color] of [
    [-54, -186, 36, '#fffdf4'],
    [-10, -184, 30, '#cfe6f2'],
    [28, -188, 30, '#fff3a8'],
  ] as const)
    box(c, x + a, y + b, w, 28, 1, color, clear(ink.dark, 0.5), 1.4);
  if (note > 0) {
    glow(c, x, y - 132, 60 * note, '#ffcf6a', 0.5 + 0.2 * Math.sin(t * 4));
    at(c, x, y - 134, { size: note, turn: -4 }, () => {
      box(c, -44, -17, 88, 34, 2, '#ffe9a8', ink.dark, 1.8);
      text(c, 'SAMOSA!', 0, 1, { size: 19, color: ink.red });
    });
  }
}
function grab(c: C, t: number) {
  // First too early, then, after a cut, with two ears told.
  const late = t > 2.9;
  const s = late ? t - 2.9 : t;
  const me = late
    ? 1500 + RUNS * Math.min(s, GRAB - 2.9)
    : 500 + RUNS * Math.min(s, 2.6);
  const cam = me - 270;
  campus(c, t, cam);
  pavement(c, cam);
  if (late) pinboard(c, 830, 452, 0, t);
  const moving = late ? t < GRAB + 0.1 : true;
  const see = (u: number): Point => {
    const wave = Math.sin(u * 5) * 12;
    if (!late)
      return [
        through(u, [
          [-1, 520],
          [0, 470],
          [EARLY - 0.1, 372],
          [EARLY + 0.45, 800],
          [2.9, 1040],
        ]),
        332 + wave - 50 * between(u, EARLY, EARLY + 0.4),
      ];
    if (u > GRAB) return [354, 346];
    return [
      through(
        Math.max(2.9, u),
        [
          [2.9, 620],
          [GRAB - 0.1, 362],
          [GRAB, 354],
        ],
        ease.linear,
      ),
      lerp(330, 346, between(u, 4.4, GRAB)) +
        wave * (1 - between(u, 4.4, GRAB)),
    ];
  };
  const caught = t > GRAB;
  const near = late && t > 4.3 && !caught;
  const [wx, wy] = see(t);
  if (near) ring(c, wx, wy, 34, t, { flat: 1, color: '#8ff0ae' });
  if (moving) dust(c, 210, 504, loop(t, 0.34), 26);
  const reach =
    during(t, EARLY - 0.25, EARLY + 0.4, 0.14) +
    (late ? between(t, GRAB - 0.25, GRAB) : 0);
  const legs = moving
    ? run(steps(me, 214, 'run'))
    : poses(t, [
        [GRAB + 0.1, run(0.1)],
        [GRAB + 0.5, cheer],
      ]);
  const joy = between(t, GRAB + 0.5, GRAB + 0.8);
  person(c, {
    x: 270,
    y: 506,
    h: 214,
    look: looks.you,
    t,
    mood: caught ? 'happy' : 'plain',
    pose:
      reach > 0
        ? change(legs, {
            armR: [
              lerp(legs.armR[0], 104, reach * (1 - joy)),
              4,
              lerp(legs.armR[2], 6, reach * (1 - joy)),
            ],
          })
        : legs,
    turn: 30 * joy,
  });
  if (!caught) whisper(c, see, t, { tired: late ? 1 : 0 });
  else {
    burst(c, 354, 346, between(t, GRAB, GRAB + 0.5), 110);
    burst(c, 354, 346, between(t, GRAB + 0.12, GRAB + 0.7), 74, '#fff6da');
    sparkle(c, 354, 330, 70, t);
    ['samosa!', 'sach?', 'arrey!'].forEach((w, i) => {
      const k = between(t, GRAB + 0.1 * i, GRAB + 1.5 + 0.1 * i, ease.out);
      if (k < 1)
        at(
          c,
          376 + i * 52 + k * 60,
          330 - i * 44 - k * 70,
          { alpha: 1 - k, turn: i * 8 - 8 },
          () => text(c, w, 0, 0, { size: 26, color: WARM, edge: ink.dark }),
        );
    });
  }
  chip(c, `Ears: ${late ? 2 : 1} of 3`);
  way(
    c,
    caught ? 1 : Math.max(1, (wx - 270) / 60),
    late ? 0.5 - s * 0.07 : 0.8 - s * 0.05,
  );
  shoutOut(
    c,
    'Almost!',
    560,
    180,
    during(t, EARLY + 0.05, 2.75, 0.2),
    ink.white,
    54,
  );
  stamp(
    c,
    'cross',
    716,
    176,
    pop(t, EARLY + 0.15) * (1 - between(t, 2.6, 2.75)),
    34,
  );
  label(c, 'Too early: it is still quick', 560, 236, {
    show: pop(t, EARLY + 0.2) * (1 - between(t, 2.6, 2.75)),
  });
  shoutOut(c, 'Got it!', 560, 176, pop(t, GRAB + 0.1), '#8ff0ae', 60);
  stamp(c, 'tick', 700, 172, pop(t, GRAB + 0.3), 36);
  if (t > 1.2 && t < 2.6)
    keycap(c, 'E', 270, 238, {
      down: during(t, EARLY, EARLY + 0.2, 0.05),
      size: pop(t, 1.2),
    });
  if (t > 4.2 && t < 5.7)
    keycap(c, 'E', 270, 238, {
      down: during(t, GRAB, GRAB + 0.25, 0.05),
      size: pop(t, 4.2),
    });
}

// ---- 4 and 5: the scene stands still

const WITNESSES = [
  { look: looks.boyThree, x: 470, y: 452, turn: 20, pose: GASP },
  { look: looks.girlTwo, x: 850, y: 470, turn: 170, pose: GASP },
  { look: looks.boy, x: 250, y: 462, turn: 15, pose: point },
] as const;
interface Tale {
  /** Width of the samosa. */
  big?: number;
  bench?: number;
  laugh?: boolean;
}
function tale(c: C, t: number, how: Tale = {}) {
  const { big = 330, bench: seat = 1, laugh } = how;
  campus(c, 0, 0);
  sunshade(c, 902, 432, 176);
  bin(c, 158, 436, 62);
  bench(c, 350, 420, 138 * seat);
  WITNESSES.slice(0, 2).forEach((p, i) =>
    person(c, {
      x: p.x,
      y: p.y,
      h: 150,
      look: p.look,
      turn: laugh ? 90 : p.turn,
      mood: laugh ? 'happy' : 'oh',
      pose: laugh ? (i % 2 ? LAUGH : point) : p.pose,
      ...(laugh ? { t: t + i } : {}),
    }),
  );
  if (big > 0) samosa(c, 660, 462, big);
  satchel(c, 818, 500, 44);
}
/** Grey and misty at the edges while nothing moves. */
function frozen(c: C, k: number) {
  if (k <= 0) return;
  c.fillStyle = `rgba(150,156,190,${0.26 * k})`;
  c.fillRect(0, 0, 960, 540);
  const g = c.createRadialGradient(480, 290, 260, 480, 290, 620);
  g.addColorStop(0, 'rgba(236,236,246,0)');
  g.addColorStop(1, `rgba(236,236,246,${0.85 * k})`);
  c.fillStyle = g;
  c.fillRect(0, 0, 960, 540);
}
const LOOK = [2.7, 5.3] as const;
function compare(c: C, t: number) {
  tale(c, t);
  frozen(c, 1);
  mist(c, t, 0.5);
  // You walk round it.
  const x = through(
      t,
      [
        [0.5, 80],
        [2.4, 330],
      ],
      ease.linear,
    ),
    walks = t > 0.5 && t < 2.4;
  person(c, {
    x,
    y: 530,
    h: 232,
    look: looks.you,
    turn: walks ? 0 : 325,
    t,
    pose: walks ? walk(steps(x - 80, 232)) : stand,
  });
  shoutOut(c, 'Stop!', 480, 110, during(t, 0.05, 1.3, 0.2), ink.white, 60);
  // The small photo waits in the corner; F brings it near.
  const k = during(t, LOOK[0], LOOK[1] + 0.3, 0.35);
  photo(
    c,
    lerp(140, 262, k),
    lerp(112, 200, k),
    lerp(206, 430, k),
    k > 0.5 ? 'Before' : '',
    lerp(-4, -2, k),
    () => {
      truth(c, 0, true);
      if (k > 0.8) {
        ring(c, 604, 480, 84, t, { flat: 0.8 });
        label(c, 'small', 604, 386, { size: 44 });
      }
    },
  );
  if (k < 0.5 && t < LOOK[0])
    keycap(c, 'F', 262, 196, { down: 0, size: pop(t, 1.9) * 1.1 });
  if (k > 0.8 || t > LOOK[1]) {
    ring(c, 662, 352, 190, t, { flat: 0.74, show: between(t, 3.6, 4) });
    label(c, 'Now: HUGE', 690, 170, {
      show: pop(t, 3.8),
      back: ink.red,
      size: 30,
    });
  }
}

const WRONG = 1.6,
  RIGHT = 5;
function accuse(c: C, t: number) {
  const gone = between(t, RIGHT + 0.15, RIGHT + 0.6, ease.in);
  const grown = 1 + 0.55 * between(t, WRONG + 0.05, WRONG + 0.6, ease.back);
  const laugh = t > WRONG + 0.1 && t < 3.6;
  // Out of your eyes: the point in the middle looks at things.
  const fx = through(t, [
      [0.2, 480],
      [1.2, 350],
      [3.6, 350],
      [4.6, 652],
    ]),
    fy = through(t, [
      [0.2, 330],
      [1.2, 376],
      [3.6, 366],
      [4.6, 352],
    ]);
  const zoom = through(t, [
    [0.2, 1.5],
    [1.2, 1.75],
    [WRONG, 1.75],
    [WRONG + 0.6, 1.6],
    [3.6, 1.6],
    [4.6, 1.55],
  ]);
  const [dx, dy] = shake(t, WRONG, 7);
  c.translate(dx, dy);
  lookAt(c, fx, fy, zoom, () => {
    tale(c, t, {
      bench: grown,
      laugh: laugh || t > RIGHT + 0.6,
      big:
        gone < 1
          ? 330 * (1 + 0.14 * during(t, RIGHT, RIGHT + 0.3, 0.1)) * (1 - gone)
          : 0,
    });
    if (gone >= 1) {
      oval(c, 652, 460, 30, 7, '#fbf8ef', shade('#fbf8ef', -0.4), 2);
      samosa(c, 652, 458, 38 * pop(t, RIGHT + 0.6), false);
    }
  });
  frozen(c, laugh || t > RIGHT + 0.1 ? 0 : 0.8);
  const red = during(t, WRONG, WRONG + 0.8, 0.2);
  if (red > 0) {
    c.fillStyle = `rgba(214,40,30,${0.24 * red})`;
    c.fillRect(-20, -20, 1000, 580);
  }
  burst(c, 480, 270, between(t, RIGHT + 0.1, RIGHT + 0.7), 190);
  burst(c, 480, 270, between(t, RIGHT + 0.25, RIGHT + 0.8), 120, '#fff6da');
  // The point one aims with, and the name of what lies under it.
  const over =
    t > 0.95 && t < WRONG + 0.1
      ? 'A bench'
      : t > 4.2 && t < RIGHT + 0.1
        ? 'The samosa'
        : '';
  if (t < RIGHT + 0.1) {
    circle(c, 480, 270, over ? 17 : 9, undefined, ink.dark, 7);
    circle(
      c,
      480,
      270,
      over ? 17 : 9,
      undefined,
      over ? ink.yellow : ink.white,
      4,
    );
    circle(c, 480, 270, 3.5, ink.white, ink.dark, 1.5);
  }
  if (over) label(c, over, 480, 322, { size: 27 });
  shoutOut(
    c,
    'Wrong one!',
    480,
    96,
    during(t, WRONG + 0.05, 3.4, 0.2),
    '#ff8a75',
    60,
  );
  stamp(
    c,
    'cross',
    706,
    92,
    pop(t, WRONG + 0.15) * (1 - between(t, 3.3, 3.45)),
    38,
  );
  if (laugh)
    speech(c, 'Now they say it had a driver!', 690, 238, {
      show: during(t, WRONG + 0.35, 3.55, 0.2),
      size: 25,
    });
  shoutOut(c, 'That one!', 480, 96, pop(t, RIGHT + 0.1), '#8ff0ae', 60);
  stamp(c, 'tick', 694, 92, pop(t, RIGHT + 0.25), 38);
  chip(c, `Wrong: ${t > WRONG ? 1 : 0}`, 94, during(t, WRONG, WRONG + 0.4));
}

// ---- 6

const TAP = 2.5,
  CUT = 4.2,
  STOP = 6;
function starter(c: C, t: number) {
  const second = t > CUT;
  const s = second ? t - CUT : t;
  const until = second ? STOP - CUT : TAP;
  const me = 260 + (second ? 900 : 0) + RUNS * Math.min(s, until);
  const cam = me - 300;
  campus(c, t, cam);
  pavement(c, cam);
  // Those along the way point and laugh.
  const cast: readonly (readonly [Look, number])[] = [
    [looks.girlTwo, 760],
    [looks.boy, 970],
    [looks.girlThree, 1770],
    [looks.boyTwo, 1962],
  ];
  for (const [look, wx] of cast) {
    const x = wx - cam;
    if (x > -80 && x < 1040)
      person(c, {
        x,
        y: 462,
        h: 160,
        look,
        t: t + wx,
        turn: 90,
        mood: 'happy',
        pose: Math.floor(wx / 100) % 2 ? LAUGH : point,
      });
  }
  const k = between(s, 0, until, ease.linear);
  const legs = (h: number, off = 0) => run(steps(me + off, h, 'run'));
  if (!second) {
    // From behind: E taps on the shoulder.
    const hit = t > TAP;
    const x = lerp(640, 396, k);
    person(c, {
      x: hit ? 396 : x,
      y: 500,
      h: 212,
      look: { ...looks.boyThree, top: '#c79a4b' },
      t,
      mood: hit ? 'oh' : 'sad',
      turn: hit ? lerp(0, 140, between(t, TAP + 0.2, TAP + 0.6)) : 0,
      pose: hit
        ? poses(t, [
            [TAP, run(0.1)],
            [TAP + 0.18, change(GASP, { lift: 0.05 })],
            [TAP + 0.5, GASP],
          ])
        : change(legs(212, 90), { head: 8 }),
    });
    const tapping = between(t, TAP - 0.2, TAP);
    const base = hit
      ? poses(t, [
          [TAP + 0.4, run(0.1)],
          [TAP + 0.8, stand],
        ])
      : legs(214);
    person(c, {
      x: 300,
      y: 508,
      h: 214,
      look: looks.you,
      t,
      mood: hit ? 'happy' : 'plain',
      pose: change(base, {
        lift: hit ? 0 : base.lift,
        armR: [
          lerp(
            base.armR[0],
            94,
            tapping * (1 - between(t, TAP + 0.35, TAP + 0.8)),
          ),
          4,
          lerp(
            base.armR[2],
            8,
            tapping * (1 - between(t, TAP + 0.35, TAP + 0.8)),
          ),
        ],
      }),
    });
    if (!hit) {
      dust(c, 244, 506, loop(t, 0.34), 26);
      speech(c, 'Huff… my shoe…', x + 6, 274, {
        show: during(t, 0.5, 2, 0.2),
        aside: 24,
      });
    }
    burst(c, 384, 352, between(t, TAP, TAP + 0.4), 54);
    if (t > 1.7 && t < TAP + 0.8)
      keycap(c, 'E', 300, 240, {
        down: during(t, TAP, TAP + 0.25, 0.05),
        size: pop(t, 1.7) * 1.1,
      });
    shoutOut(c, 'Caught!', 640, 150, pop(t, TAP + 0.1), '#8ff0ae', 60);
    stamp(c, 'tick', 806, 146, pop(t, TAP + 0.3), 36);
    label(c, `${Math.max(1, Math.round((x - 300) / 44))} m`, 480, 46, {
      size: 26,
    });
    return;
  }
  // A man after a woman, or the other way round: get in front, nobody touches.
  const hit = t > STOP;
  const x = hit ? 400 : lerp(360, 400, k),
    mine = hit ? 620 : lerp(120, 620, k);
  person(c, {
    x,
    y: 472,
    h: 200,
    look: looks.girl,
    t,
    mood: hit ? 'oh' : 'sad',
    pose: hit
      ? poses(t, [
          [STOP, run(0.1)],
          [STOP + 0.25, GASP],
          [STOP + 1, GASP],
          [STOP + 1.4, sad],
        ])
      : legs(200, 60),
  });
  person(c, {
    x: mine,
    y: 526,
    h: 222,
    look: looks.you,
    t,
    mood: hit ? 'happy' : 'plain',
    turn: hit ? lerp(0, 180, between(t, STOP - 0.1, STOP + 0.2)) : 0,
    pose: hit
      ? poses(t, [
          [STOP, run(0.1)],
          [
            STOP + 0.25,
            change(stand, { armR: [70, 74, 6], armL: [70, 74, 6] }),
          ],
          [STOP + 1.3, change(stand, { armR: [70, 74, 6], armL: [70, 74, 6] })],
          [STOP + 1.7, stand],
        ])
      : run(steps(me + mine, 222, 'run')),
  });
  if (!hit) {
    dust(c, mine - 56, 524, loop(t, 0.34), 26);
    label(c, 'No E? Get in front!', 480, 130, {
      show: pop(t, CUT + 0.15),
      size: 32,
    });
    arrow(c, [Math.min(mine + 20, 540), 250], [650, 262], {
      bow: 34,
      show: between(t, CUT + 0.3, CUT + 0.9),
    });
  }
  shoutOut(
    c,
    'Stopped!',
    500,
    130,
    during(t, STOP + 0.05, STOP + 1.3, 0.2),
    '#8ff0ae',
    60,
  );
  stamp(
    c,
    'tick',
    690,
    126,
    pop(t, STOP + 0.25) * (1 - between(t, STOP + 1.2, STOP + 1.3)),
    36,
  );
  speech(c, 'Okay, okay! It was me!', 400, 262, { show: pop(t, STOP + 1.3) });
  confetti(c, t, STOP + 1.3);
  const won = pop(t, STOP + 1.5);
  if (won > 0.05) board(c, 'The truth wins', 480, 62, { size: 34 * won });
}

const tutorial: Tutorial = {
  id: 'rumours',
  theme: { back: '#3b2f63', main: '#b3392b', accent: '#ffd98a' },
  steps: [
    {
      title: 'Remember the truth',
      text: 'First you see what really happened: one small samosa. Remember it! From ear to ear the story will grow.',
      seconds: 7.8,
      draw: remember,
    },
    {
      title: 'Run after the whisper',
      text: 'It is a light that flies from ear to ear. Follow the arrow at the top. When two have heard it, it gets tired.',
      seconds: 6.4,
      keys: [
        { key: 'WASD', down: [[0.5, 6.3]] },
        { key: 'Shift', down: [[0.5, 6.3]] },
      ],
      draw: chase,
    },
    {
      title: 'Grab it when it is tired',
      text: 'Wait until two ears have heard it. Then come close and press E or click. Too slow? The story still goes on.',
      seconds: 7,
      keys: [
        {
          key: 'E',
          down: [
            [EARLY, EARLY + 0.2],
            [GRAB, GRAB + 0.25],
          ],
        },
      ],
      draw: grab,
    },
    {
      title: 'What is new here?',
      text: 'Now the story stands still around you. One thing was added. Walk round it and hold F to see the photo of before.',
      seconds: 7,
      keys: [
        { key: 'WASD', down: [[0.5, 2.4]] },
        { key: 'Hold F', down: [LOOK] },
      ],
      draw: compare,
    },
    {
      title: 'Click that one thing',
      text: 'Look at it with the point in the middle and click. A wrong one grows, and all laugh. Two wrong ones bring a DC notice.',
      seconds: 7,
      keys: [
        {
          key: 'Left click',
          down: [
            [WRONG, WRONG + 0.2],
            [RIGHT, RIGHT + 0.2],
          ],
        },
      ],
      draw: accuse,
    },
    {
      title: 'Catch who began it',
      text: 'After three stories the first teller runs away. Come close and press E. If you see no E, get in front and block the way.',
      seconds: 9,
      keys: [
        {
          key: 'WASD',
          down: [
            [0.1, TAP],
            [CUT + 0.1, STOP],
          ],
        },
        {
          key: 'Shift',
          down: [
            [0.1, TAP],
            [CUT + 0.1, STOP],
          ],
        },
        { key: 'E', down: [[TAP, TAP + 0.25]] },
      ],
      draw: starter,
    },
  ],
};
export default tutorial;
