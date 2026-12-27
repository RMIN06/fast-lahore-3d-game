import {
  at,
  beam,
  between,
  board,
  box,
  building,
  burst,
  chance,
  change,
  cheer,
  circle,
  confetti,
  countDots,
  crouch,
  cup,
  curveAt,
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
  looks,
  loop,
  megaphone,
  meter,
  path,
  person,
  personAbove,
  pointer,
  pop,
  poses,
  carry,
  putDown,
  ready,
  ring,
  run,
  scoop,
  shade,
  shadow,
  shake,
  shout,
  shoutOut,
  sky,
  slam,
  sneak,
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
  waves,
} from '../kit';
import type { C, Point } from '../kit';
import type { Tutorial } from '../types';

// Bomb F Block: find four toy boxes, put one at each corner, stay out of the
// guard's light, run behind the safe line, press the button. The times are
// those of src/minigames/bombfblock (a box takes 2.9 s, the lamp is on at 2.1).

const GROUND = 470,
  BAG = '#8a5a3b';
const you = { ...looks.you, bag: BAG };

/** The toy box: red, striped, a star that says BOOM, a clock with a face, a spring and a lamp. */
function toy(c: C, x: number, y: number, w: number, lamp = 0, onGround = true) {
  const h = w * 0.65;
  if (onGround) shadow(c, x, y, w * 0.62, w * 0.1);
  if (lamp > 0)
    glow(c, x + w * 0.24, y - h - w * 0.1, w * 1.1, '#ff4a2e', 0.75 * lamp);
  // The curly spring, then the clock with its two bells.
  c.beginPath();
  for (let i = 0; i <= 24; i += 1)
    c.lineTo(
      x + w * (0.02 + 0.045 * Math.sin(i * 1.05)),
      y - h - (i / 24) * w * 0.3,
    );
  c.strokeStyle = ink.dark;
  c.lineWidth = Math.max(1.4, w * 0.03);
  c.stroke();
  circle(c, x + w * 0.02, y - h - w * 0.33, w * 0.05, '#35b6a8', ink.dark, 1.6);
  const cx = x - w * 0.24,
    cy = y - h - w * 0.16;
  for (const s of [-1, 1])
    circle(
      c,
      cx + s * w * 0.12,
      cy - w * 0.15,
      w * 0.065,
      '#d8372b',
      ink.dark,
      1.6,
    );
  circle(c, cx, cy, w * 0.18, '#fff4d8', ink.dark, 2.2);
  if (w > 40) {
    for (const s of [-1, 1])
      circle(c, cx + s * w * 0.055, cy - w * 0.04, w * 0.018, ink.dark);
    c.beginPath();
    c.arc(cx, cy, w * 0.09, 0.15 * Math.PI, 0.85 * Math.PI);
    c.stroke();
  }
  c.beginPath();
  c.arc(x + w * 0.24, y - h, w * 0.17, Math.PI, 0);
  c.closePath();
  c.fillStyle = lamp > 0.5 ? '#ff6a4a' : '#8c2016';
  c.fill();
  c.strokeStyle = ink.dark;
  c.lineWidth = 2.4;
  c.stroke();
  box(c, x - w / 2, y - h, w, h, 4, '#d8372b', ink.dark, 2.4);
  // Yellow and black stripes above and below.
  for (const top of [y - h + 1.2, y - h * 0.15 - 1.2]) {
    c.save();
    c.beginPath();
    c.rect(x - w / 2 + 1.2, top, w - 2.4, h * 0.15);
    c.clip();
    c.fillStyle = '#f4b92e';
    c.fillRect(x - w / 2, top, w, h * 0.15);
    c.fillStyle = '#2b2320';
    for (let i = -1; i < 8; i += 1) {
      const p = x - w / 2 + (i * w) / 7;
      c.beginPath();
      c.moveTo(p, top + h * 0.15);
      c.lineTo(p + w * 0.05, top);
      c.lineTo(p + w * 0.11, top);
      c.lineTo(p + w * 0.06, top + h * 0.15);
      c.fill();
    }
    c.restore();
  }
  c.beginPath();
  for (let i = 0; i < 20; i += 1) {
    const r = i % 2 ? 0.7 : 1,
      a = (i / 20) * Math.PI * 2;
    c.lineTo(
      x + Math.cos(a) * r * w * 0.42,
      y - h * 0.5 + Math.sin(a) * r * h * 0.36,
    );
  }
  c.closePath();
  c.fillStyle = '#ffe27a';
  c.fill();
  c.lineWidth = 1.8;
  c.stroke();
  if (w > 40)
    text(c, 'BOOM', x, y - h * 0.48, {
      size: w * 0.2,
      color: '#c92a20',
      weight: 800,
    });
}
/** The lamp of a box: on for a moment every 1.5 s, together with its beep. */
const blink = (t: number) => 1 - between(loop(t, 1.5), 0.12, 0.34);

function evening(c: C, t: number) {
  sky(c, 'evening', t, 392);
  hills(c, 392, '#6b6a9c', 3, 60);
  hills(c, 392, '#4f6b62', 8, 34);
  land(c, 390, '#6f9258');
}

// ---- 1

function find(c: C, t: number) {
  evening(c, t);
  building(c, 40, 398, 300, 150, { lit: 0.7, floors: 2, bays: 5 });
  tree(c, 430, 412, 200, { t });
  tree(c, 905, 420, 250, { t, kind: 'tall' });
  // The path, up to the box.
  const x = through(
    t,
    [
      [0.4, 90],
      [3.3, 612],
    ],
    ease.linear,
  );
  c.fillStyle = 'rgba(240,222,180,.5)';
  c.beginPath();
  c.ellipse(480, 478, 560, 30, 0, 0, Math.PI * 2);
  c.fill();
  if (t < 3.6)
    path(
      c,
      [
        [x + 60, 492],
        [640, 492],
      ],
      {
        t,
        color: ink.yellow,
        width: 5,
        // It shows the area only: on the last metres one looks and listens.
        show: 1 - between(t, 1.7, 2.1),
      },
    );
  label(c, 'Listen …', 480, 108, {
    show: pop(t, 2) * (1 - between(t, 3.7, 3.9)),
    back: '#5c6aa0',
  });
  // Its beep is heard from far away.
  const bx = 706,
    taken = between(t, 3.95, 4.5);
  if (taken === 0) {
    toy(c, bx, GROUND + 4, 74, blink(t));
    waves(c, bx - 8, GROUND - 60, t, {
      to: 205,
      r: 105,
      color: '#ffe6d8',
      show: 1 - blink(t + 0.75) * 0.4,
    });
  }
  const moving = t > 0.4 && t < 3.3;
  const body = poses(t, [
    [3.35, moving ? walk(steps(x - 90, 205)) : stand],
    [3.85, scoop],
    [4.05, scoop],
    [4.7, change(carry, { armR: [58, 5, 62], armL: [54, 5, 66] })],
  ]);
  const j = person(c, {
    x,
    y: GROUND,
    h: 205,
    look: you,
    pose: body,
    t,
    mood: t > 4.3 ? 'happy' : 'plain',
  });
  if (taken > 0) {
    const [hx, hy] = j.right,
      k = between(t, 3.95, 4.2);
    toy(
      c,
      lerp(bx, hx + 14, k),
      lerp(GROUND + 4, hy + 18, k),
      74,
      blink(t),
      false,
    );
  }
  // A bush, and a cardboard box over it that tips away: it was hidden.
  {
    const k = between(t, 3.75, 4.05);
    at(c, 754, GROUND + 6, { turn: 100 * k }, () => {
      box(c, -76, -92, 76, 92, 3, '#c0986a', ink.dark, 2.6);
      box(c, -76, -92, 76, 16, 3, '#a9824f', ink.dark, 2.2);
      box(c, -46, -92, 14, 16, 2, '#dcc59c');
    });
  }
  c.fillStyle = '#3f7043';
  c.strokeStyle = shade('#3f7043', -0.4);
  c.lineWidth = 4;
  c.beginPath();
  for (const [a, b, r] of [
    [766, 474, 24],
    [800, 458, 34],
    [840, 470, 27],
  ] as const) {
    c.moveTo(a + r, b);
    c.arc(a, b, r, 0, Math.PI * 2);
  }
  c.stroke();
  c.fill();
  sparkle(c, 700, GROUND - 105, t > 4.6 ? 74 : 0, t);
  if (t > 3.45 && t < 4.7)
    keycap(c, 'E', 560, 196, {
      down: during(t, 3.9, 4.35, 0.08),
      size: pop(t, 3.45),
    });
  countDots(c, 480, 60, 4, between(t, 4.5, 4.8));
  label(c, '1 of 4', 480, 108, { show: pop(t, 4.7), back: ink.red });
}

// ---- 2

/** The plan of the block in a corner of the picture, with its four corners. */
function corners(c: C, x: number, y: number, done: number, t: number) {
  at(c, x, y, {}, () => {
    box(c, -118, -82, 236, 170, 12, 'rgba(12,16,44,.3)');
    box(c, -118, -86, 236, 170, 12, '#22306f', ink.white, 2.5);
    box(c, -70, -48, 140, 92, 4, '#e6cf9f', ink.dark, 2.5);
    box(c, -58, -36, 116, 68, 3, shade('#e6cf9f', -0.12));
    text(c, 'F', 0, -1, { size: 40, color: '#a5794a' });
    [
      [-84, 58],
      [84, 58],
      [84, -62],
      [-84, -62],
    ].forEach(([a, b], i) => {
      const k = Math.min(1, Math.max(0, done - i));
      if (k < 1)
        circle(
          c,
          a!,
          b!,
          12 + 2 * Math.sin(t * 5 + i),
          undefined,
          ink.yellow,
          3,
        );
      if (k > 0)
        at(c, a!, b!, { size: ease.back(k) }, () =>
          toy(c, 0, 11, 32, blink(t + i * 0.2), false),
        );
    });
  });
}
const HOLD = [1.7, 4.6] as const;
function plant(c: C, t: number) {
  evening(c, t);
  // The corner of the block, close by.
  building(c, 560, 412, 520, 350, {
    floors: 3,
    bays: 5,
    lit: 0.15,
    door: false,
  });
  tree(c, 70, 416, 240, { t });
  c.fillStyle = 'rgba(214,196,166,.75)';
  c.fillRect(0, 446, 960, 100);
  c.fillStyle = 'rgba(120,96,70,.25)';
  for (let i = 0; i < 12; i += 1) c.fillRect(i * 88 - 20, 446, 2.5, 100);
  const spot = 570,
    x = through(
      t,
      [
        [0, 230],
        [1.45, 466],
      ],
      ease.linear,
    );
  const k = between(t, HOLD[0], HOLD[1], ease.linear),
    down = between(k, 0.02, 0.47);
  ring(c, spot, GROUND + 6, 62, t, {
    color: '#ff7a4a',
    show: 1 - between(t, 4.5, 4.8),
  });
  const lit = k > 0.72 ? 1 : 0;
  const body =
    t < HOLD[0]
      ? upper(t < 1.45 ? walk(steps(x - 230, 205)) : stand, carry)
      : t < HOLD[1]
        ? poses(k, [
            [0, carry],
            [0.46, putDown(0.6)],
            [0.9, change(crouch, { armR: [66, 2, 10] })],
            [1, crouch],
          ])
        : poses(t, [
            [HOLD[1], crouch],
            [5.1, stand],
          ]);
  const drawn = () =>
    person(c, { x, y: GROUND, h: 205, look: you, pose: body, t });
  const j = drawn();
  const [hx, hy] = j.right;
  const inHands: Point = [hx + 16, hy + 20];
  toy(
    c,
    lerp(inHands[0], spot, down ** 3),
    lerp(inHands[1], GROUND + 8, down ** 3),
    76,
    t > HOLD[1] ? blink(t - HOLD[1]) : lit,
    down > 0.9,
  );
  // How long to hold: until the lamp is on.
  const show = pop(t, 1.45) * (1 - between(t, 4.9, 5.1));
  if (show > 0) {
    at(c, 440, 252, { size: show }, () => {
      keycap(c, 'E', -128, 4, {
        down: during(t, HOLD[0], HOLD[1], 0.1),
        size: 1.15,
      });
      meter(c, {
        x: 16,
        y: 2,
        value: k,
        w: 190,
        color: k > 0.72 ? ink.green : ink.orange,
      });
    });
  }
  stamp(c, 'tick', spot, 330, pop(t, 4.7) * (1 - between(t, 7.4, 7.6)));
  const done = t < 4.6 ? 0 : 1 + 3 * between(t, 5.4, 7.2, ease.linear);
  corners(c, 168, 118, done, t);
}

// ---- 3

const ROUND: readonly Point[] = [
  [1010, 318],
  [240, 318],
  [214, 300],
  [206, 268],
  [206, -40],
];
function guard(c: C, t: number) {
  // From above, at night.
  c.fillStyle = '#33486a';
  c.fillRect(0, 0, 960, 540);
  c.fillStyle = '#3d5673';
  for (let y = 0; y < 7; y += 1)
    for (let x = 0; x < 12; x += 1)
      if ((x + y) % 2) c.fillRect(x * 84 - 20, y * 84 - 20, 84, 84);
  c.fillStyle = '#2f5147';
  c.fillRect(0, 392, 960, 150);
  c.fillStyle = '#34594d';
  for (let i = 0; i < 40; i += 1)
    c.fillRect(chance(i) * 960, 398 + chance(i + 60) * 140, 12, 3);
  // The roof of the block.
  box(c, 322, -30, 452, 262, 4, 'rgba(8,12,34,.45)');
  box(c, 312, -40, 452, 262, 4, '#cdb98f', ink.dark, 3);
  box(c, 326, -26, 424, 234, 3, '#b3a17c');
  box(c, 470, 40, 130, 84, 3, '#c7b48a', shade('#b3a17c', -0.3), 2);
  text(c, 'F Block', 538, 168, { size: 28, color: '#6d5c3c' });
  toy(c, 296, 262, 38, blink(t));
  // His round and he.
  path(c, ROUND, { dash: 9, width: 3, color: '#8fa3c4' });
  const k = between(t, 0, 6.6, ease.linear),
    [gx, gy] = curveAt(ROUND, k),
    [nx, ny] = curveAt(ROUND, Math.min(1, k + 0.012));
  const to = (Math.atan2(ny - gy, nx - gx) * 180) / Math.PI,
    look = to + Math.sin(t * 2.2) * 9;
  beam(c, gx, gy, look, 300, { wide: 21, alpha: 0.85 });
  personAbove(c, {
    x: gx,
    y: gy,
    size: 62,
    look: looks.guard,
    turn: to,
    pose: change(walk(loop(t, 1)), { armR: [70, 0, 10] }),
    inRight: (h) => torch(h, 28),
  });
  // You wait beside the tree, then you go behind his back.
  const way: readonly Point[] = [
    [640, 470],
    [742, 420],
    [806, 330],
    [796, 262],
  ];
  const go = between(t, 3.1, 5, ease.linear),
    [x, y] = curveAt(way, go),
    [ax, ay] = curveAt(way, Math.min(1, go + 0.02));
  const walking = go > 0 && go < 1;
  if (t > 2.5 && go < 1)
    path(c, way, {
      show: between(t, 2.5, 3.1),
      t,
      color: ink.yellow,
      head: true,
    });
  ring(c, 790, 236, 26, t, {
    flat: 1,
    color: '#ff7a4a',
    show: 1 - between(t, 6.9, 7.1),
  });
  const put = between(t, 5.2, 6.9, ease.linear);
  if (put > 0.3) toy(c, 790, 250, 38, put >= 0.72 ? blink(t - 6.4) : 0);
  personAbove(c, {
    x,
    y,
    size: 60,
    look: you,
    turn: walking
      ? (Math.atan2(ay - y, ax - x) * 180) / Math.PI
      : go === 0
        ? 285
        : 262,
    pose: walking
      ? sneak(loop(t, 0.7))
      : go < 1
        ? change(ready, {})
        : change(scoop, {}),
  });
  // The crown of the tree hides him.
  at(c, 590, 500, { size: 1 + 0.01 * Math.sin(t * 1.4) }, () => {
    c.beginPath();
    for (const [a, b, r] of [
      [-44, 10, 46],
      [6, -26, 50],
      [48, 14, 44],
      [0, 34, 48],
    ] as const) {
      c.moveTo(a + r, b);
      c.arc(a, b, r, 0, Math.PI * 2);
    }
    c.strokeStyle = '#16302a';
    c.lineWidth = 5;
    c.stroke();
    c.fillStyle = '#3f7a55';
    c.fill();
    c.fillStyle = '#4f9166';
    for (const [a, b, r] of [
      [-52, 0, 26],
      [-4, -38, 28],
      [40, 2, 24],
    ] as const) {
      c.beginPath();
      c.arc(a, b, r, 0, Math.PI * 2);
      c.fill();
    }
  });
  if (t < 3)
    speech(c, 'Kaun hai?', gx, gy - 26, {
      show: during(t, 0.7, 2.5, 0.3),
      size: 22,
      up: 26,
    });
  label(c, 'Wait …', 690, 508, {
    show: pop(t, 0.5) * (1 - between(t, 2.8, 3)),
    back: '#5c6aa0',
  });
  label(c, 'Now!', 690, 508, {
    show: pop(t, 3) * (1 - between(t, 4.6, 4.8)),
    back: ink.green,
  });
  if (t > 5)
    keycap(c, 'E', 872, 224, {
      down: during(t, 5.2, 6.9, 0.1),
      size: pop(t, 5),
    });
  stamp(c, 'tick', 872, 224, pop(t, 7), 30);
}

// ---- 4

const CROWD = [
  looks.girl,
  looks.boy,
  looks.boyThree,
  looks.girlTwo,
  looks.teacher,
  looks.boyTwo,
  looks.girlThree,
  looks.boy,
] as const;
function tape(c: C, x: number, y: number, t: number) {
  for (const s of [0, 1])
    line(c, x + s * 26, y - 62 + s * 74, x + s * 26, y + s * 74, ink.dark, 9);
  for (const s of [0, 1])
    line(c, x + s * 26, y - 62 + s * 74, x + s * 26, y + s * 74, '#f2913d', 5);
  c.beginPath();
  c.moveTo(x, y - 54);
  c.quadraticCurveTo(x + 16 + Math.sin(t * 3) * 3, y - 6, x + 26, y + 20);
  c.lineWidth = 11;
  c.strokeStyle = ink.dark;
  c.stroke();
  c.lineWidth = 7;
  c.strokeStyle = '#fffaf0';
  c.stroke();
  c.setLineDash([12, 12]);
  c.strokeStyle = ink.red;
  c.stroke();
  c.setLineDash([]);
}
/** Table with the big red button; x, y is the ground under it. */
function button(c: C, x: number, y: number, down = 0, size = 1) {
  at(c, x, y, { size }, () => {
    shadow(c, 0, 2, 66, 12);
    for (const s of [-40, 40])
      box(c, s - 5, -74, 10, 76, 3, '#8a6242', ink.dark, 2.4);
    box(c, -56, -84, 112, 15, 5, '#b9804f', ink.dark, 2.4);
    box(c, -31, -102, 62, 19, 5, '#f4b92e', ink.dark, 2.4);
    const top = -102 - 15 * (1 - down);
    c.beginPath();
    c.moveTo(-23, -102);
    c.lineTo(-23, top + 6);
    c.quadraticCurveTo(-23, top - 7, 0, top - 7);
    c.quadraticCurveTo(23, top - 7, 23, top + 6);
    c.lineTo(23, -102);
    c.closePath();
    c.fillStyle = '#e0372b';
    c.fill();
    c.strokeStyle = ink.dark;
    c.lineWidth = 2.4;
    c.stroke();
    box(c, -14, top - 3, 18, 5, 2.5, 'rgba(255,255,255,.5)');
  });
}
function rush(c: C, t: number) {
  sky(c, 'day', t, 392);
  hills(c, 392, '#8dbf9a', 5, 46);
  land(c, 390, '#79b560');
  building(c, -60, 410, 420, 300, { floors: 3, bays: 5, name: 'F' });
  tree(c, 520, 408, 180, { t });
  c.fillStyle = 'rgba(224,208,178,.85)';
  c.beginPath();
  c.moveTo(130, 410);
  c.lineTo(182, 410);
  c.quadraticCurveTo(330, 452, 960, 456);
  c.lineTo(960, 520);
  c.quadraticCurveTo(230, 512, 130, 410);
  c.fill();
  waves(c, 214, 70, t, { to: 0, r: 80, color: '#ff8a75', wide: 50 });
  // Those who come out, one after the other.
  CROWD.forEach((look, i) => {
    const from = i * 0.42 - 0.9,
      goal = 770 + (i % 4) * 46,
      row = i % 3;
    const k = between(t, from, from + 3.4, ease.linear);
    if (k <= 0) return;
    const x = lerp(155, goal, k),
      y = lerp(412, 440 + row * 9, Math.min(1, k * 3)),
      h = lerp(70, 116 + row * 6, Math.min(1, k * 1.6));
    person(c, {
      x,
      y,
      h,
      look,
      t: t + i,
      mood: i % 3 ? 'oh' : 'happy',
      pose: k < 1 ? run(steps(x - 155 + i * 40, h, 'run')) : stand,
      turn: k < 1 ? 0 : 180,
    });
  });
  tape(c, 716, 432, t);
  // The one with the megaphone.
  const m = person(c, {
    x: 480,
    y: 462,
    h: 150,
    look: { ...looks.teacher, glasses: false },
    turn: 180,
    pose: shout,
    mood: 'oh',
    t,
    inRight: (h) => megaphone(h, 40),
  });
  if (t < 3.6)
    speech(c, 'F Block, sab bahar!', m.head[0], m.head[1] - 14, {
      show: during(t, 0.3, 3.5, 0.3),
      aside: -20,
      up: 40,
    });
  // You, in front of all of them.
  const x = through(
      t,
      [
        [0.5, 170],
        [4.4, 826],
      ],
      ease.linear,
    ),
    moving = t > 0.5 && t < 4.4;
  button(c, 902, 520, 0, 1.05);
  if (moving)
    path(
      c,
      [
        [x + 60, 526],
        [820, 526],
      ],
      { t, color: ink.yellow },
    );
  if (moving) dust(c, x - 60, 516, loop(t, 0.36), 26);
  person(c, {
    x,
    y: 518,
    h: 200,
    look: looks.you,
    t,
    pose: moving
      ? run(steps(x - 170, 200, 'run'))
      : t < 0.5
        ? ready
        : poses(t, [
            [4.4, run(0.1)],
            [4.8, stand],
          ]),
  });
  const left = Math.max(
    0,
    Math.round(14 * (1 - between(t, 0.2, 4.6, ease.linear))),
  );
  board(c, `Still inside: ${left}`, 480, 48, {
    size: 28,
    color: left ? ink.yellow : '#8ff0ae',
  });
  stamp(c, 'tick', 640, 48, pop(t, 4.8), 26);
  if (t > 4.9) pointer(c, 902, 388, t, ink.yellow, pop(t, 4.9));
}

// ---- 5

const PRESS = 1.35,
  BANG = 4.6;
function boom(c: C, t: number) {
  const s = t - BANG;
  const [dx, dy] = shake(t, BANG, 11, 1.6);
  c.translate(dx, dy);
  sky(c, 'day', t, 400);
  hills(c, 400, '#8dbf9a', 5, 46);
  land(c, 396, '#79b560');
  // The block sinks into its own dust.
  const fall = between(s, 0.35, 2.1, ease.in);
  c.save();
  c.beginPath();
  c.rect(420, 0, 560, 414);
  c.clip();
  if (fall < 1)
    at(
      c,
      730,
      414 + fall * 250,
      { turn: Math.sin(fall * 9) * 2.4 * fall },
      () => building(c, -180, 0, 360, 230, { floors: 3, bays: 5, name: 'F' }),
    );
  c.restore();
  if (fall > 0.3) {
    // What is left.
    const k = between(fall, 0.3, 1);
    for (let i = 0; i < 26; i += 1) {
      const a = chance(i),
        px = 560 + a * 340,
        high = Math.sin(a * Math.PI) * 58 * k * (0.35 + 0.65 * chance(i + 40)),
        w = 24 + chance(i + 70) * 34;
      at(c, px, 414 - high, { turn: chance(i + 9) * 60 - 30 }, () =>
        box(
          c,
          -w / 2,
          -w * 0.3,
          w,
          w * 0.6,
          3,
          i % 4 ? shade('#e6cf9f', -0.08 * (i % 3)) : '#b7785a',
          ink.dark,
          2,
        ),
      );
    }
  }
  [560, 660, 800, 900].forEach((x, i) => {
    if (t < BANG)
      toy(
        c,
        x,
        420,
        26,
        t > PRESS + 0.4 ? blink(loop(t, 0.4) * 1.5) : blink(t),
      );
    burst(
      c,
      x,
      396,
      between(s, i * 0.09, i * 0.09 + 0.5),
      76,
      i % 2 ? '#ffb347' : '#ffe27a',
    );
  });
  // Clouds of dust, one behind the other.
  if (s > 0.1) {
    for (let i = 0; i < 24; i += 1) {
      const k = between(s, 0.1 + 0.05 * (i % 8), 3.4 + 0.1 * (i % 5), ease.out);
      if (k <= 0 || k >= 1) continue;
      const a = chance(i + 3);
      c.fillStyle = `rgba(${218 - (i % 3) * 14},${204 - (i % 3) * 14},${178 - (i % 3) * 12},${0.82 * (1 - k)})`;
      c.beginPath();
      c.arc(
        730 + (a - 0.5) * (340 + 330 * k),
        400 - k * 190 * chance(i + 11),
        30 + 62 * k,
        0,
        Math.PI * 2,
      );
      c.fill();
    }
  }
  tape(c, 402, 432, t);
  const joy = s > 2.6;
  [looks.girl, looks.boyThree, looks.girlTwo].forEach((look, i) =>
    person(c, {
      x: 330 - i * 40,
      y: 446 - i * 5,
      h: 122,
      look,
      t: t + i,
      mood: joy ? 'happy' : s > 0 ? 'oh' : 'plain',
      pose: joy
        ? change(cheer, { lift: 0.07 * Math.abs(Math.sin(t * 5 + i)) })
        : s > 0.2
          ? change(crouch, { armR: [120, 20, 120], armL: [120, 20, 120] })
          : stand,
      turn: joy ? 60 : 0,
    }),
  );
  // You and the button.
  const k = between(t, PRESS - 0.75, PRESS + 0.95, ease.linear);
  button(c, 236, 522, during(t, PRESS, PRESS + 0.6, 0.06), 1.15);
  person(c, {
    x: 118,
    y: 520,
    h: 226,
    look: looks.you,
    t,
    mood: joy ? 'happy' : s > 0 ? 'oh' : 'plain',
    pose: joy
      ? change(cheer, { lift: 0.06 * Math.abs(Math.sin(t * 5)) })
      : slam(k),
    turn: joy ? 50 : 0,
  });
  burst(c, 236, 386, between(t, PRESS, PRESS + 0.35), 58);
  if (t < PRESS + 0.5)
    keycap(c, 'E', 300, 300, {
      down: during(t, PRESS, PRESS + 0.35, 0.06),
      size: pop(t, 0.25) * 1.2,
    });
  // Ten seconds in the game, a little quicker here.
  const from = PRESS + 0.6;
  if (t > from && t < BANG) {
    const q = ((t - from) / (BANG - from)) * 5,
      n = 5 - Math.floor(q);
    shoutOut(
      c,
      `${n} · ${['ek', 'do', 'teen', 'chaar', 'paanch'][n - 1]}`,
      480,
      120,
      pop(q % 1, 0, 0.4),
      n < 4 ? '#ff8a5c' : ink.yellow,
      76,
    );
  }
  if (s > 2.9) {
    // One cup of chai has survived.
    spotlight(c, 730, 330, 120, 0.35 * between(s, 2.9, 3.4));
    at(c, 730, 366, { size: pop(s, 2.9) }, () => cup(c, 0, 0, 54, t));
    sparkle(c, 730, 336, 62, t);
  }
  confetti(c, t, BANG + 2.6, 470);
}

const tutorial: Tutorial = {
  id: 'bombfblock',
  theme: { back: '#2b2f63', main: '#d8372b', accent: '#ffc94a' },
  steps: [
    {
      title: 'Find four toy boxes',
      text: 'The arrow leads you near. Then look behind and under things: the box beeps faster when you are close. Press E beside it. Too far? E also takes a car.',
      seconds: 6.6,
      keys: [
        { key: 'WASD', down: [[0.4, 3.3]] },
        { key: 'E', down: [[3.92, 4.3]] },
      ],
      draw: find,
    },
    {
      title: 'One box at every corner',
      text: 'Go to an orange ring at the block and hold E until the lamp is on. Let go too early and you simply try again.',
      seconds: 8,
      keys: [{ key: 'Hold E', down: [HOLD] }],
      draw: plant,
    },
    {
      title: 'Stay out of his light',
      text: 'Wait until the guard has passed. When he coughs he looks back once. If he sees you, you start again at the car park, with your boxes.',
      seconds: 8,
      keys: [
        { key: 'WASD', down: [[3.1, 5]] },
        { key: 'Hold E', down: [[5.2, 6.9]] },
      ],
      draw: guard,
    },
    {
      title: 'Run behind the safe line',
      text: 'Next day everybody has to leave. Hold Shift and run to the tape, or drive and stop behind it. The lamp on the table turns green when the button works.',
      seconds: 6.8,
      keys: [
        { key: 'WASD', down: [[0.5, 4.4]] },
        { key: 'Shift', down: [[0.5, 4.4]] },
      ],
      draw: rush,
    },
    {
      title: 'Press the red button',
      text: 'E starts the countdown, then F Block comes down. Follow the arrow into the ruins and take the cup that survived: E.',
      seconds: 9,
      keys: [{ key: 'E', down: [[PRESS, PRESS + 0.35]] }],
      draw: boom,
    },
  ],
};
export default tutorial;
