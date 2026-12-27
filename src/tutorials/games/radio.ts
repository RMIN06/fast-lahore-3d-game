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
  cup,
  during,
  ease,
  fingers,
  glow,
  hand,
  hills,
  ink,
  keycap,
  label,
  land,
  lerp,
  line,
  looks,
  loop,
  oval,
  person,
  pop,
  shade,
  shadow,
  shake,
  shape,
  shoutOut,
  sit,
  sky,
  speech,
  stamp,
  stand,
  steps,
  text,
  through,
  tree,
  walk,
  wash,
  waves,
  wide,
} from '../kit';
import type { C, Look, Point, Pose } from '../kit';
import type { Tutorial } from '../types';

// Campus radio: take a call, answer while they talk, press the right sound in
// the pause. Only talk and noises. Buttons, colours, words and times are those
// of src/stories/radio (a sound counts from 0.45 s before the pause until 1.9 s
// after it); the caller is Professor Bucket with his own lines.

const WOOD = '#c98a52',
  NAVY = '#211f42',
  GOLD = '#ffcf56',
  PLATE = '#0c1130';
const BUTTONS = [
  { key: 'Z', word: 'WRONG!', rows: ['WRONG!'], color: '#e4572e' },
  { key: 'X', word: 'HA HA HA', rows: ['HA HA', 'HA!'], color: '#f2b134' },
  { key: 'C', word: 'HEE HAW', rows: ['HEE', 'HAW'], color: '#9c7a5b' },
  { key: 'V', word: 'POM POM', rows: ['POM', 'POM'], color: '#3fa34d' },
  { key: 'B', word: 'BOOM', rows: ['BOOM'], color: '#5b6ee1' },
  { key: 'N', word: 'CLAP', rows: ['CLAP'], color: '#d65db1' },
  { key: 'M', word: 'CRI CRI', rows: ['CRI', 'CRI'], color: '#2aa9a0' },
] as const;
const Z = 0,
  X = 1,
  N = 5,
  M = 6;
const buttonAt = (i: number): Point => [150 + i * 92, 474];
const REDAT: Point = [812, 472];

const LAUGH: Pose = change(stand, {
  lean: 14,
  head: -10,
  armR: [16, 6, 104],
  armL: [12, 6, 108],
});
const EARS: Pose = change(stand, {
  lean: 12,
  head: 14,
  armR: [126, 26, 122],
  armL: [122, 26, 124],
});
/** On the grass before the window: men and women, each with some room. */
const LAWN: readonly (readonly [Look, number, number])[] = [
  [looks.boyThree, 206, 0],
  [looks.girl, 345, 4],
  [looks.boy, 100, 6],
  [looks.girlTwo, 440, -4],
  [looks.teacher, 258, -14],
  [looks.boyTwo, 152, -16],
  [looks.girlThree, 392, -16],
  [looks.teacherWoman, 490, -12],
];

// ---- parts of the studio

/** The meter under the monitor: red, yellow, green and a needle. */
function gauge(
  c: C,
  x: number,
  y: number,
  w: number,
  value: number,
  listeners: number,
  t: number,
) {
  const h = w * 0.64,
    r = w * 0.36;
  box(c, x - w / 2 - 6, y - 6, w + 12, h + 12, 8, '#2f7f86', ink.dark, 2.6);
  box(c, x - w / 2, y, w, h, 4, '#fff3d6');
  const cy = y + h * 0.66,
    from = Math.PI * 1.12,
    long = Math.PI * 0.76;
  for (const [a, b, color] of [
    [0, 0.35, '#e4572e'],
    [0.35, 0.7, '#f2b134'],
    [0.7, 1, '#3fa34d'],
  ] as const) {
    c.beginPath();
    c.arc(x, cy, r, from + a * long, from + b * long);
    c.lineCap = 'butt';
    c.lineWidth = w * 0.09;
    c.strokeStyle = color;
    c.stroke();
  }
  const a = from + long * clamp(value + 0.015 * Math.sin(t * 19));
  line(
    c,
    x,
    cy,
    x + Math.cos(a) * r * 1.08,
    cy + Math.sin(a) * r * 1.08,
    ink.dark,
    Math.max(3, w * 0.03),
  );
  circle(c, x, cy, w * 0.04, ink.dark);
  if (w > 100)
    text(c, `${listeners} listening`, x, y + h * 0.87, {
      size: Math.max(18, w * 0.13),
      color: '#2c2a33',
    });
}
const listenersOf = (meter: number) => Math.round(11 + 420 * meter ** 1.7);

function onAir(c: C, x: number, y: number, w: number, on: boolean) {
  const h = w * 0.27;
  if (on) glow(c, x, y + h / 2, w * 0.8, '#ff5a3c', 0.5);
  box(c, x - w / 2, y, w, h, 6, on ? '#e23c2a' : '#5a2a28', '#f3e3c4', 3);
  text(c, 'ON AIR', x, y + h * 0.54, {
    size: h * 0.72,
    color: on ? ink.white : '#a87c74',
  });
}

/** Professor Bucket, as on the monitor. */
function professor(
  c: C,
  x: number,
  y: number,
  w: number,
  talk: number,
  t: number,
  mood = 0,
) {
  const h = w * 0.72;
  c.save();
  c.beginPath();
  c.roundRect(x - w / 2, y, w, h, 7);
  c.clip();
  wash(c, x - w / 2, y, w, h, '#a7b8d8', '#41527f');
  c.translate(x + w * 0.03, y + h * 0.5 + Math.sin(t * 2.4) * w * 0.006);
  const s = w / 176;
  c.scale(s, s);
  // The bucket with its Wi-Fi.
  for (let i = 0; i < 3; i += 1) {
    const k = loop(t * 0.7 + i / 3, 1);
    c.beginPath();
    c.arc(-66, 18, 8 + k * 24, -2.3, -0.84);
    c.lineWidth = 4;
    c.strokeStyle = `rgba(125,240,255,${1 - k})`;
    c.stroke();
  }
  shape(
    c,
    [
      [-86, 24],
      [-46, 24],
      [-51, 66],
      [-81, 66],
    ],
    '#3d74c7',
    ink.dark,
    2.4,
  );
  oval(c, -66, 24, 20, 5, '#16325e', ink.dark, 2);
  // Shoulders, collar, bow.
  c.beginPath();
  c.moveTo(-54, 80);
  c.quadraticCurveTo(-46, 40, 0, 40);
  c.quadraticCurveTo(46, 40, 54, 80);
  c.closePath();
  c.fillStyle = '#6b5a45';
  c.fill();
  c.strokeStyle = ink.dark;
  c.lineWidth = 2.6;
  c.stroke();
  shape(
    c,
    [
      [-15, 38],
      [15, 38],
      [0, 62],
    ],
    '#efe8d8',
  );
  for (const [a, b, r] of [
    [-36, -26, 13],
    [-39, -10, 11],
    [36, -26, 13],
    [39, -10, 11],
    [-25, -42, 11],
    [25, -42, 11],
  ] as const)
    circle(c, a, b, r, '#f6f4ee', '#8f93a5', 2);
  oval(c, 0, -8, 34, 44, '#e6b98f', ink.dark, 2.6);
  oval(c, 0, -34, 24, 13, '#f1cba4');
  for (const a of [-14, 14]) {
    circle(c, a, -12, 11.5, '#ffffff', '#6d4b1f', 3);
    circle(c, a + 1, -11 + mood, 4, ink.dark);
    line(
      c,
      a - 9,
      -29 - mood * 2 + (a < 0 ? 0 : 1),
      a + 9,
      -29 - mood * 2 + (a < 0 ? 1 : 0),
      '#f6f4ee',
      5,
    );
  }
  line(c, -3, -12, 3, -12, '#6d4b1f', 3);
  oval(c, 0, 3, 6.5, 8, '#d99b72');
  oval(c, 0, 20, 11, 2.5 + 8 * talk, '#7a2c2a', ink.dark, 2);
  if (talk > 0.3) oval(c, 0, 24 + 3 * talk, 6, 2.5 * talk, '#e98f86');
  shape(
    c,
    [
      [0, 47],
      [-15, 40],
      [-15, 55],
      [0, 47],
      [15, 40],
      [15, 55],
    ],
    '#a8323e',
    ink.dark,
    1.8,
  );
  c.restore();
  // His name.
  const n = Math.max(19, w * 0.1);
  box(c, x - w / 2, y + h - n * 1.4, w, n * 1.4, 0, 'rgba(8,10,30,.78)');
  circle(c, x - w / 2 + n * 0.8, y + h - n * 0.7, n * 0.24, '#ff4a35');
  text(c, 'Prof. Bucket', x - w / 2 + n * 1.3, y + h - n * 0.66, {
    size: n,
    color: ink.white,
    align: 'left',
  });
}

function pushButton(c: C, i: number, down: number, shine: number) {
  const b = BUTTONS[i]!,
    [x, y] = buttonAt(i),
    d = down * 7;
  if (shine > 0) glow(c, x, y, 82, b.color, shine);
  box(c, x - 40, y - 34, 80, 78, 10, shade(b.color, -0.45), ink.dark, 2.6);
  box(
    c,
    x - 40,
    y - 40 + d,
    80,
    74,
    10,
    shade(b.color, 0.15 * shine + 0.2 * down),
    shine > 0 ? ink.white : ink.dark,
    shine > 0 ? 3.6 : 2.6,
  );
  box(c, x - 34, y - 36 + d, 68, 6, 3, 'rgba(255,255,255,.35)');
  b.rows.forEach((r, k) =>
    text(c, r, x, y + d - (b.rows.length > 1 ? 21 - k * 20 : 11), {
      size: b.rows.length > 1 ? 22 : 21,
      color: ink.white,
      edge: shade(b.color, -0.5),
    }),
  );
  box(c, x - 14, y + 7 + d, 28, 24, 6, 'rgba(20,20,35,.78)');
  text(c, b.key, x, y + 20 + d, { size: 20, color: ink.white });
}
function redButton(c: C, open: number, down: number) {
  const [x, y] = REDAT;
  box(c, x - 54, y - 46, 108, 96, 7, '#f3c623', ink.dark, 2.8);
  c.save();
  c.beginPath();
  c.roundRect(x - 52, y - 44, 104, 92, 5);
  c.clip();
  for (let i = -3; i < 8; i += 1)
    shape(
      c,
      [
        [x - 60 + i * 24, y + 52],
        [x - 48 + i * 24, y + 52],
        [x + 50 + i * 24, y - 48],
        [x + 38 + i * 24, y - 48],
      ],
      '#1d1b22',
    );
  c.restore();
  box(c, x - 43, y - 35, 86, 74, 4, '#f3c623');
  text(c, 'DO NOT', x, y - 28, { size: 19, color: '#1d1b22' });
  oval(c, x, y + 21, 30, 17, '#3a3d48', ink.dark, 2.4);
  const lift = 13 * (1 - down);
  oval(c, x, y + 17, 23, 13, '#8f1010', ink.dark, 2.2);
  oval(c, x, y + 15 - lift, 23, 13, '#ec2a24', ink.dark, 2.4);
  oval(c, x - 6, y + 11 - lift, 8, 4, 'rgba(255,255,255,.55)');
  // Its clear cover.
  if (open < 0.98) {
    const h = lerp(82, 6, open);
    box(
      c,
      x - 48,
      y - 40 - open * 34,
      96,
      h,
      7,
      'rgba(210,240,255,.38)',
      '#eafaff',
      3,
    );
    line(
      c,
      x - 36,
      y - 32 - open * 34,
      x - 12,
      y - 32 - open * 34,
      'rgba(255,255,255,.85)',
      4,
    );
  } else {
    shape(
      c,
      [
        [x - 48, y - 46],
        [x + 48, y - 46],
        [x + 42, y - 98],
        [x - 42, y - 98],
      ],
      'rgba(210,240,255,.38)',
      '#eafaff',
      3,
    );
  }
}

interface Studio {
  /** People at the window, may be between two numbers: then one is coming. */
  crowd?: number;
  /** 0..1: they laugh; `ears`: they cover their ears. */
  laugh?: number;
  ears?: boolean;
  meter?: number;
  /** The professor speaks with a mouth this wide; without: who waits. */
  talk?: number | undefined;
  mood?: number;
  down?: { i: number; k: number };
  shine?: number | undefined;
  /** The light at the upper right: which sound is wanted. */
  sign?: number | undefined;
  open?: number;
  red?: number;
  air?: boolean;
  zara?: 'plain' | 'happy' | 'oh';
  phone?: boolean;
}
/** The picture from the chair of the speaker. */
function studio(c: C, t: number, how: Studio = {}) {
  const {
    crowd = 3,
    laugh = 0,
    meter = 0.34,
    zara = 'plain',
    air = true,
  } = how;
  wash(c, -20, -20, 1000, 580, '#2c2958', NAVY);
  for (let i = 0; i < 9; i += 1)
    line(c, 26 + i * 120, 0, 26 + i * 120, 350, 'rgba(255,255,255,.035)', 3);
  // The window to the lawn.
  c.save();
  c.beginPath();
  c.rect(34, 56, 492, 282);
  c.clip();
  sky(c, 'day', t, 230);
  hills(c, 230, '#8dbf9a', 5, 30);
  land(c, 228, '#79b560');
  tree(c, 92, 268, 196, { t });
  tree(c, 300, 262, 172, { t: t + 2, kind: 'tall' });
  tree(c, 500, 272, 206, { t: t + 1 });
  const seen = LAWN.map((p, i) => [p, i] as const)
    .filter(([, i]) => i < crowd)
    .sort((a, b) => a[0][2] - b[0][2]);
  for (const [[look, x, low], i] of seen) {
    const come = clamp(crowd - i);
    const from = x < 290 ? -70 : 610;
    const px = lerp(from, x, come),
      h = 176 + low * 1.4;
    const fun = laugh > 0 && come >= 1;
    person(c, {
      x: px,
      y: 372 + low,
      h,
      look,
      t: t + i * 1.3,
      turn: come < 1 ? (from < x ? 20 : 160) : 78 + (i % 3) * 10,
      mood: how.ears ? 'sad' : fun ? 'happy' : 'plain',
      pose:
        come < 1
          ? walk(steps(px - from, h))
          : how.ears
            ? EARS
            : fun
              ? change(LAUGH, {
                  lean: LAUGH.lean + 7 * Math.sin(t * 9 + i * 2) * laugh,
                })
              : stand,
    });
  }
  shape(
    c,
    [
      [70, 56],
      [150, 56],
      [40, 338],
      [-40, 338],
    ],
    'rgba(255,255,255,.1)',
  );
  c.restore();
  for (const [x, y, w, h] of [
    [22, 44, 516, 16],
    [22, 332, 516, 18],
    [22, 44, 16, 300],
    [522, 44, 16, 300],
  ] as const)
    box(c, x, y, w, h, 4, WOOD, ink.dark, 2.6);
  // Lights along the top.
  for (let i = 0; i < 9; i += 1) {
    const on = (Math.floor(t * 2) + i) % 3 > 0;
    if (on) glow(c, 52 + i * 57, 34, 18, GOLD, 0.6);
    circle(c, 52 + i * 57, 34, 6, on ? '#ffe9a8' : '#b98a3c', ink.dark, 1.8);
  }
  // Zara behind the glass at the right.
  box(c, 750, 126, 190, 212, 5, '#3a3566', ink.dark, 2.6);
  c.save();
  c.beginPath();
  c.rect(754, 130, 182, 204);
  c.clip();
  wash(c, 754, 130, 182, 204, '#514a86', '#3a3566');
  person(c, {
    x: 862,
    y: 412,
    h: 236,
    look: looks.girlTwo,
    turn: 150,
    t: t + 3,
    mood: zara,
    pose:
      zara === 'happy'
        ? LAUGH
        : zara === 'oh'
          ? change(stand, { armR: [118, 26, 118], armL: [118, 26, 118] })
          : change(stand, { armR: [50, 6, 50], armL: [46, 6, 54] }),
    noShadow: true,
  });
  computer(c, 794, 346, 62);
  c.restore();
  box(c, 742, 332, 206, 18, 4, WOOD, ink.dark, 2.6);
  // The pillar: lamp, monitor, meter.
  box(c, 548, 0, 192, 352, 0, '#262350', 'rgba(0,0,0,.35)', 3);
  onAir(c, 644, 16, 140, air);
  box(c, 556, 64, 176, 138, 10, '#e9dcc3', ink.dark, 2.8);
  if (how.talk !== undefined) professor(c, 644, 71, 164, how.talk, t, how.mood);
  else {
    box(c, 562, 70, 164, 126, 6, '#101632');
    text(c, 'Who is first?', 644, 90, { size: 21, color: GOLD });
    ['1', '2', '3'].forEach((n, i) => {
      const lit = (t + i * 0.3) % 0.9 < 0.5;
      box(c, 572, 106 + i * 29, 144, 24, 5, lit ? '#24407c' : '#1a2650');
      text(c, n, 586, 119 + i * 29, { size: 18, color: ink.white });
      text(c, 'ringing …', 604, 119 + i * 29, {
        size: 18,
        color: lit ? '#8dffc0' : '#6b7bb5',
        align: 'left',
      });
    });
  }
  gauge(c, 644, 218, 150, meter, air ? listenersOf(meter) : 0, t);
  // The light: which sound.
  const want = how.sign === undefined ? undefined : BUTTONS[how.sign]!;
  box(
    c,
    752,
    20,
    142,
    86,
    9,
    want ? '#b93a16' : PLATE,
    want ? GOLD : '#4b5384',
    3,
  );
  if (want) {
    glow(c, 823, 63, 92, '#ff8a3c', 0.4 + 0.2 * Math.sin(t * 12));
    keycap(c, want.key, 823, 50, { size: 0.86 });
    text(c, want.word, 823, 90, { size: 22, color: ink.white });
  } else text(c, 'wait for it…', 823, 64, { size: 20, color: '#8d97cc' });
  // The desk with the telephone, the buttons and the microphone.
  wash(c, -20, 350, 1000, 210, '#7a4a34', '#573122');
  line(c, -20, 351, 980, 351, ink.dark, 3);
  line(c, -20, 356, 980, 356, '#a16a4c', 4);
  box(c, 90, 418, 794, 118, 14, 'rgba(10,8,24,.35)');
  box(c, 90, 412, 794, 118, 14, '#2b2f3c', ink.dark, 3);
  box(c, 100, 420, 644, 102, 8, '#596078');
  BUTTONS.forEach((_, i) =>
    pushButton(
      c,
      i,
      how.down?.i === i ? how.down.k : 0,
      how.shine === i ? 0.75 + 0.25 * Math.sin(t * 12) : 0,
    ),
  );
  redButton(c, how.open ?? 0, how.red ?? 0);
  cup(c, 928, 402, 40, t);
}
/** The microphone before you, over everything on the desk. */
function mic(c: C) {
  line(c, -20, 372, 26, 420, ink.dark, 15);
  line(c, -20, 372, 26, 420, '#59617c', 9);
  at(c, 40, 436, { turn: 40 }, () => {
    box(c, -30, -21, 66, 42, 21, '#c7ccd8', ink.dark, 3);
    for (let i = 0; i < 4; i += 1)
      line(c, 2 + i * 8, -16, 2 + i * 8, 16, '#8790a8', 2.4);
    box(c, -8, -23, 9, 46, 3, '#e4572e', ink.dark, 2);
  });
}
/** Your finger: rests below the buttons and goes to one of them. */
function finger(c: C, to: Point, k: number, rest: Point = [560, 560]) {
  const x = lerp(rest[0], to[0], k),
    y = lerp(rest[1], to[1], k),
    size = 112,
    a = (262 * Math.PI) / 180,
    u = 0.97 * size,
    v = 0.08 * size;
  hand(c, {
    x: x - u * Math.cos(a) + v * Math.sin(a),
    y: y - u * Math.sin(a) - v * Math.cos(a),
    size,
    turn: 262,
    shape: fingers.point,
    arm: 1.6,
  });
}
const pressAt = (t: number, when: number) =>
  between(t, when - 0.4, when - 0.05) *
  (1 - between(t, when + 0.3, when + 0.75));

/** What is said, letter by letter, as in the game. */
function line1(
  c: C,
  who: string,
  words: string,
  said: number,
  y: number,
  you = false,
) {
  const size = 25,
    n = Math.round(words.length * clamp(said));
  const w = wide(c, who, size) + wide(c, words, size) + 62;
  box(
    c,
    480 - w / 2,
    y - 23,
    w,
    46,
    14,
    you ? '#1d5f45' : clear(PLATE, 0.94),
    you ? '#58e0b5' : '#4b5384',
    2.6,
  );
  text(c, who, 480 - w / 2 + 20, y + 1, {
    size,
    color: you ? '#aef5d6' : GOLD,
    align: 'left',
  });
  text(c, words.slice(0, n), 480 - w / 2 + 34 + wide(c, who, size), y + 1, {
    size,
    color: ink.white,
    align: 'left',
  });
}
const chatter = (t: number, on: boolean) =>
  on ? 0.25 + 0.75 * Math.abs(Math.sin(t * 13) * Math.sin(t * 5.3 + 1)) : 0;
function bubbles(c: C, t: number, from: number) {
  speech(c, 'Hahaha!', 214, 206, {
    show: during(t, from, from + 1.7, 0.2),
    size: 24,
  });
  speech(c, 'Turn it up!', 414, 204, {
    show: during(t, from + 0.3, from + 1.9, 0.2),
    size: 24,
  });
}

// ---- 1: from outside

function show(c: C, t: number) {
  sky(c, 'day', t, 372);
  hills(c, 372, '#8dbf9a', 5, 46);
  land(c, 370, '#79b560');
  tree(c, 60, 404, 250, { t });
  tree(c, 906, 400, 236, { t: t + 1, kind: 'tall' });
  tree(c, 716, 392, 176, { t: t + 2 });
  // The cabin.
  shadow(c, 316, 432, 236, 20);
  box(c, 96, 408, 440, 24, 4, '#8a5a3b', ink.dark, 3);
  box(c, 120, 128, 392, 284, 6, '#2c2958', ink.dark, 3.2);
  for (let i = 1; i < 8; i += 1)
    line(c, 120 + i * 49, 330, 120 + i * 49, 408, 'rgba(255,255,255,.09)', 3);
  wash(c, 150, 184, 332, 138, '#5a4f8f', '#3a3566');
  // You at the microphone, Zara beside you behind her own glass.
  c.save();
  c.beginPath();
  c.rect(150, 184, 332, 138);
  c.clip();
  glow(c, 260, 196, 190, '#ffdf9a', 0.5);
  person(c, {
    x: 246,
    y: 384,
    h: 210,
    look: looks.you,
    turn: 66,
    t,
    mood: 'happy',
    pose: change(sit, {
      armR: [70, 6, 60 + 16 * Math.sin(t * 5)],
      armL: [52, 8, 50],
    }),
    hip: [246, 322],
  });
  person(c, {
    x: 420,
    y: 384,
    h: 200,
    look: looks.girlTwo,
    turn: 108,
    t: t + 1,
    mood: 'happy',
    pose: sit,
    hip: [420, 322],
  });
  line(c, 340, 180, 340, 324, WOOD, 11);
  line(c, 292, 326, 286, 262, ink.dark, 8);
  line(c, 292, 326, 286, 262, '#c7ccd8', 4.5);
  at(c, 284, 252, { turn: -70 }, () => {
    box(c, -10, -9, 30, 18, 9, '#c7ccd8', ink.dark, 2.4);
    line(c, -3, -9, -3, 9, '#e4572e', 5);
  });
  c.restore();
  for (const [x, y, w, h] of [
    [142, 176, 348, 12],
    [138, 316, 356, 15],
    [142, 176, 12, 146],
    [478, 176, 12, 146],
  ] as const)
    box(c, x, y, w, h, 3, WOOD, ink.dark, 2.6);
  // Its striped roof.
  for (let i = 0; i < 9; i += 1) {
    const x0 = 92 + i * 50;
    shape(
      c,
      [
        [116 + i * 44.4, 82],
        [116 + (i + 1) * 44.4, 82],
        [x0 + 50, 140],
        [x0, 140],
      ],
      i % 2 ? '#fff3df' : '#d6472f',
    );
    c.beginPath();
    c.arc(x0 + 25, 140, 25, 0, Math.PI);
    c.fillStyle = i % 2 ? '#fff3df' : '#d6472f';
    c.fill();
    c.strokeStyle = ink.dark;
    c.lineWidth = 2.6;
    c.stroke();
  }
  shape(
    c,
    [
      [116, 82],
      [516, 82],
      [542, 140],
      [92, 140],
    ],
    undefined,
    ink.dark,
    3,
  );
  onAir(c, 316, 34, 156, t > 0.5);
  // Its loudspeaker talks to the lawn.
  box(c, 500, 206, 46, 60, 7, '#39436e', ink.dark, 2.8);
  circle(c, 524, 236, 16, '#1b2147', '#8792ad', 3);
  waves(c, 552, 236, t, {
    to: 0,
    r: 100,
    color: '#ffe9b0',
    wide: 40,
    show: between(t, 0.5, 0.9),
  });
  // More and more stop to listen.
  const come: readonly (readonly [Look, number, number, number])[] = [
    [looks.boyThree, 614, 470, 0],
    [looks.girl, 800, 476, 0],
    [looks.boyTwo, 562, 520, 0.8],
    [looks.girlThree, 872, 486, 1.6],
    [looks.boy, 664, 526, 2.4],
    [looks.teacherWoman, 914, 530, 3.1],
    [looks.teacher, 736, 508, 3.8],
  ];
  const laughs = (t > 2 && t < 3.6) || t > 4.8;
  for (const [look, x, y, at0] of come) {
    const k = at0 ? between(t, at0, at0 + 1.5, ease.linear) : 1,
      from = 1030,
      h = 150 + (y - 460) * 0.75,
      px = lerp(from, x, k);
    if (at0 && k <= 0) continue;
    person(c, {
      x: px,
      y,
      h,
      look,
      t: t + x,
      turn: k < 1 ? 180 : 205,
      mood: laughs ? 'happy' : 'plain',
      pose:
        k < 1
          ? walk(steps(from - px, h))
          : laughs
            ? change(LAUGH, { lean: 14 + 7 * Math.sin(t * 9 + x) })
            : stand,
    });
  }
  speech(c, 'Hahaha!', 800, 312, { show: during(t, 2, 3.6, 0.2) });
  speech(c, 'Is this live?', 614, 306, {
    show: during(t, 3.9, 5.4, 0.2),
    aside: 44,
  });
  const value = through(t, [
    [0.8, 0.3],
    [2, 0.42],
    [3, 0.6],
    [4.4, 0.68],
    [5.6, 0.92],
  ]);
  gauge(c, 716, 28, 212, value, listenersOf(value), t);
  stamp(c, 'tick', 858, 108, pop(t, 5.7), 34);
}

// ---- 2

const TAKE = 3;
const CALLERS = [
  ['Khala', 'Wrong number,', 'right vegetables', 'Urdu'],
  ['Professor Bucket', 'Found:', 'one Wi-Fi', 'English'],
  ['Uncle Smart', 'Hello,', 'computer?', 'Mixed'],
] as const;
function take(c: C, t: number) {
  const taken = t > TAKE + 0.25;
  studio(c, t, {
    crowd: 3,
    talk: taken ? chatter(t, t > TAKE + 0.8) : undefined,
    mood: 1,
  });
  mic(c);
  const away = between(t, TAKE + 0.35, TAKE + 0.8);
  if (!taken)
    for (const s of [0, 1])
      waves(c, 560, 150, t + s, {
        to: 180,
        r: 50,
        color: '#8dffc0',
        wide: 34,
        show: 0.6,
      });
  if (away < 1)
    CALLERS.forEach(([who, tag, more, tongue], i) => {
      const x = 40 + i * 300,
        mine = i === 1,
        press = mine ? during(t, TAKE - 0.05, TAKE + 0.4, 0.06) : 0;
      const ringing =
        Math.sin(t * 46 + i) *
        2.4 *
        Number(loop(t + i * 0.3, 1.2) < 0.45) *
        Number(t < TAKE);
      const show =
        pop(t, 0.3 + i * 0.16) *
        (1 - (mine ? away : between(t, TAKE + 0.05, TAKE + 0.35)));
      at(
        c,
        x + 140 + ringing,
        372,
        { size: show * (1 - 0.05 * press), alpha: clamp(show) },
        () => {
          box(c, -138, -54, 280, 100, 14, 'rgba(8,8,24,.5)');
          box(
            c,
            -140,
            -60,
            280,
            100,
            14,
            press ? '#1d5f45' : '#0c1130',
            press ? '#58e0b5' : GOLD,
            press ? 5 : 3,
          );
          box(c, -127, -46, 40, 42, 9, GOLD, ink.dark, 2);
          text(c, String(i + 1), -107, -24, { size: 30 });
          text(c, who, -76, -37, { size: 24, color: ink.white, align: 'left' });
          text(c, tag, -76, -8, { size: 20, color: '#cfd3ea', align: 'left' });
          text(c, more, -76, 16, { size: 20, color: '#cfd3ea', align: 'left' });
          text(c, tongue, 130, 24, { size: 19, color: GOLD, align: 'right' });
        },
      );
    });
  burst(c, 480, 364, between(t, TAKE, TAKE + 0.45), 120, '#8dffc0');
  if (t > TAKE + 0.8)
    line1(
      c,
      'Professor Bucket',
      'Good afternoon. I have found the campus Wi-Fi.',
      between(t, TAKE + 0.8, TAKE + 2.6, ease.linear),
      380,
    );
  stamp(c, 'tick', 706, 82, pop(t, TAKE + 0.7), 26);
}

// ---- 3

const SAY = 3.4;
const ANSWERS = [
  'How strong is the signal?',
  'What does it look like?',
] as const;
function answer(c: C, t: number) {
  const said = between(t, 0.2, 3.6, ease.linear),
    mine = t > SAY + 0.8;
  const shock = t > SAY + 2.2;
  studio(c, t, {
    crowd: 4,
    talk: chatter(t, t < 3.6 || shock),
    meter: 0.36 + 0.04 * between(t, SAY + 0.9, SAY + 1.5),
    mood: mine ? -1 : 0,
    zara: mine ? 'happy' : 'plain',
    laugh: during(t, SAY + 1.2, SAY + 3.4),
  });
  mic(c);
  if (!mine) {
    line1(
      c,
      'Professor Bucket',
      'It was on the grass, so I put it in a bucket.',
      said,
      338,
    );
    const show = pop(t, 1.2);
    if (show > 0) {
      const picked = t > SAY,
        left = 1 - between(t, 1.4, 5, ease.linear);
      ANSWERS.forEach((a, i) =>
        at(
          c,
          262 + i * 436,
          398,
          { size: show, alpha: clamp(show) * (picked && i ? 0.45 : 1) },
          () => {
            const on = picked && i === 0;
            box(c, -206, -28, 412, 58, 13, 'rgba(8,8,24,.45)');
            box(
              c,
              -206,
              -32,
              412,
              58,
              13,
              on ? '#1d5f45' : '#0c1130',
              on ? '#58e0b5' : GOLD,
              on ? 5 : 3,
            );
            box(c, -194, -21, 36, 36, 8, GOLD, ink.dark, 2);
            text(c, String(i + 1), -176, -2, { size: 26 });
            text(c, a, -144, -2, { size: 27, color: ink.white, align: 'left' });
          },
        ),
      );
      // The time for it.
      box(c, 52, 429, 856, 12, 6, 'rgba(8,8,24,.75)');
      box(
        c,
        54,
        431,
        Math.max(8, 852 * left),
        8,
        4,
        left < 0.3 ? '#ff7a5a' : GOLD,
      );
    }
    if (t > SAY) burst(c, 262, 396, between(t, SAY, SAY + 0.4), 110, '#8dffc0');
  } else if (!shock) line1(c, 'You', ANSWERS[0], 1, 350, true);
  else
    line1(
      c,
      'Professor Bucket',
      'Strong? It lifted the lid. Twice!',
      between(t, SAY + 2.2, SAY + 3.4, ease.linear),
      350,
    );
  waves(c, 78, 398, t, {
    to: -40,
    r: 70,
    color: '#aef5d6',
    show: during(t, SAY + 0.8, SAY + 2.2),
    wide: 40,
  });
  stamp(
    c,
    'tick',
    762,
    350,
    pop(t, SAY + 1.1) * (1 - between(t, SAY + 2, SAY + 2.2)),
    30,
  );
}

// ---- 4

const HASTE = 1.5,
  PAUSE = 3.9,
  HIT = 4.35;
function pause(c: C, t: number) {
  const open = t > PAUSE - 0.05 && t < HIT + 0.05;
  const k = Math.max(pressAt(t, HASTE), pressAt(t, HIT));
  const [dx, dy] = shake(t, HIT, 4, 0.4);
  c.translate(dx, dy);
  studio(c, t, {
    crowd: 4 + between(t, HIT + 0.6, HIT + 1.8, ease.linear),
    talk: chatter(t, t < PAUSE),
    mood: t > PAUSE ? 1 : 0,
    meter: 0.4 + 0.085 * between(t, HIT, HIT + 0.6),
    sign: open ? X : undefined,
    shine: open ? X : undefined,
    down: {
      i: X,
      k: Math.max(
        during(t, HASTE, HASTE + 0.25, 0.06),
        during(t, HIT, HIT + 0.3, 0.06),
      ),
    },
    laugh: during(t, HIT + 0.15, 7.6),
    zara: t > HIT + 0.1 ? 'happy' : 'plain',
  });
  mic(c);
  line1(
    c,
    'Professor Bucket',
    'Now the brick has four bars.',
    between(t, 0.2, PAUSE - 0.1, ease.linear),
    376,
  );
  finger(c, buttonAt(X), k, [330, 566]);
  // He talks: not yet. He stops: now.
  if (t < PAUSE)
    label(c, 'He still talks …', 846, 306, {
      show: pop(t, 0.5) * (1 - between(t, PAUSE - 0.2, PAUSE)),
      size: 22,
    });
  label(c, 'Too early', 318, 306, {
    show: pop(t, HASTE + 0.1) * (1 - between(t, 2.8, 3)),
    back: ink.red,
    size: 28,
  });
  stamp(
    c,
    'cross',
    214,
    304,
    pop(t, HASTE + 0.15) * (1 - between(t, 2.8, 3)),
    32,
  );
  shoutOut(
    c,
    'Now!',
    846,
    300,
    during(t, PAUSE, HIT + 0.05, 0.1),
    '#8ff0ae',
    46,
  );
  burst(c, ...buttonAt(X), between(t, HIT, HIT + 0.45), 74);
  if (t > HIT + 0.1) {
    label(c, 'Right on time!', 296, 80, {
      show: pop(t, HIT + 0.1),
      back: '#1f8a4c',
      size: 27,
    });
    bubbles(c, t, HIT + 0.35);
    stamp(c, 'tick', 444, 80, pop(t, HIT + 0.25), 28);
  }
}

// ---- 5

const FALSE = 1.5,
  BETTER = 2.5,
  THIRD = 5.4;
function which(c: C, t: number) {
  const second = t > 3.8;
  const open = second
    ? t > 4.8 && t < THIRD + 0.05
    : t > 0.7 && t < BETTER + 0.05;
  const want = second ? N : M;
  const press: readonly (readonly [number, number])[] = [
    [FALSE, Z],
    [BETTER, M],
    [THIRD, N],
  ];
  const last = [...press].reverse().find(([w]) => t > w - 0.42) ?? press[0]!;
  const k = pressAt(t, last[0]);
  studio(c, t, {
    crowd: 5 + between(t, THIRD + 0.3, THIRD + 1.5, ease.linear),
    talk: chatter(t, second && t < 4.8),
    mood: 1,
    meter: through(t, [
      [FALSE, 0.5],
      [FALSE + 0.4, 0.46],
      [BETTER, 0.46],
      [BETTER + 0.4, 0.52],
      [THIRD, 0.52],
      [THIRD + 0.5, 0.62],
    ]),
    sign: open ? want : undefined,
    shine: open ? want : undefined,
    down: { i: last[1], k: during(t, last[0], last[0] + 0.28, 0.06) },
    laugh: Math.max(during(t, BETTER + 0.15, 3.9), during(t, THIRD + 0.15, 8)),
    zara:
      t > THIRD || (t > BETTER && t < 4)
        ? 'happy'
        : t > FALSE && t < BETTER
          ? 'oh'
          : 'plain',
  });
  mic(c);
  line1(
    c,
    'Professor Bucket',
    second
      ? 'Oh! Oh, I feel marvellous!'
      : 'It is small. Blue. And rather shy …',
    second ? between(t, 3.8, 4.8, ease.linear) : 1,
    376,
  );
  finger(c, buttonAt(last[1]), k, [470, 566]);
  // From the light to the button with the same letter.
  if (open) {
    const [x, y] = buttonAt(want);
    c.save();
    c.setLineDash([12, 11]);
    c.lineDashOffset = -t * 40;
    c.lineCap = 'round';
    for (const [w, color] of [
      [10, 'rgba(12,16,44,.6)'],
      [5, GOLD],
    ] as const) {
      c.beginPath();
      c.moveTo(800, 112);
      c.quadraticCurveTo(746, 300, x + 6, y - 50);
      c.lineWidth = w;
      c.strokeStyle = color;
      c.stroke();
    }
    c.restore();
  }
  label(c, 'Wrong button', 296, 80, {
    show: pop(t, FALSE + 0.08) * (1 - between(t, BETTER - 0.2, BETTER - 0.05)),
    back: ink.red,
    size: 27,
  });
  stamp(
    c,
    'cross',
    150,
    398,
    pop(t, FALSE + 0.12) * (1 - between(t, BETTER - 0.2, BETTER - 0.05)),
    28,
  );
  burst(c, ...buttonAt(M), between(t, BETTER, BETTER + 0.45), 74);
  label(c, 'Good one!', 296, 80, {
    show: pop(t, BETTER + 0.08) * (1 - between(t, 3.7, 3.85)),
    back: '#1f8a4c',
    size: 27,
  });
  burst(c, ...buttonAt(N), between(t, THIRD, THIRD + 0.45), 74);
  label(c, 'Right on time! 2 in a row', 286, 80, {
    show: pop(t, THIRD + 0.08),
    back: '#1f8a4c',
    size: 27,
  });
  if (t > THIRD) bubbles(c, t, THIRD + 0.3);
}

// ---- 6

const COVER = 1.3,
  HOWL = 2.5,
  AFTER = 4.7;
function forbidden(c: C, t: number) {
  if (t < AFTER) {
    const loud = during(t, HOWL, AFTER - 0.1, 0.2);
    const [dx, dy] = shake(t, HOWL, 12, 1.4);
    c.save();
    c.translate(dx, dy);
    const k = Math.max(pressAt(t, COVER), pressAt(t, HOWL));
    studio(c, t, {
      crowd: 5,
      talk: 0,
      mood: t > HOWL ? -2 : 0,
      meter: 0.66 - 0.18 * between(t, HOWL, HOWL + 0.6),
      open: between(t, COVER, COVER + 0.3),
      red: during(t, HOWL, HOWL + 0.4, 0.06),
      ears: t > HOWL + 0.1,
      zara: t > COVER ? 'oh' : 'plain',
    });
    mic(c);
    if (loud > 0)
      for (const s of [0, 1])
        waves(c, REDAT[0], REDAT[1] - 30, t * 2 + s * 0.5, {
          to: 230 + s * 60,
          r: 190,
          color: '#ff8a75',
          wide: 60,
          show: loud,
        });
    finger(c, [REDAT[0], REDAT[1] + 2], k, [700, 570]);
    speech(c, 'No, no, no!', 838, 178, {
      show: during(t, COVER + 0.1, HOWL, 0.15),
      aside: 34,
      size: 26,
    });
    if (loud > 0) {
      c.fillStyle = `rgba(214,30,20,${0.26 * loud})`;
      c.fillRect(-20, -20, 1000, 580);
      speech(c, 'MY EARS!', 214, 206, {
        show: during(t, HOWL + 0.2, AFTER - 0.1, 0.2),
        size: 27,
      });
    }
    burst(c, ...REDAT, between(t, HOWL, HOWL + 0.5), 130, '#ff8a5c');
    c.restore();
    label(c, 'A howl and a DC notice!', 296, 80, {
      show: pop(t, HOWL + 0.1),
      back: ink.red,
      size: 27,
    });
    stamp(c, 'cross', 810, 384, pop(t, HOWL + 0.25), 38);
    return;
  }
  // How a good show ends: the needle in the green, all of them clap.
  const s = t - AFTER;
  sky(c, 'evening', t, 330);
  hills(c, 330, '#6b6a9c', 3, 50);
  land(c, 328, '#6f9258');
  tree(c, 70, 380, 270, { t });
  tree(c, 890, 380, 260, { t: t + 1 });
  tree(c, 700, 360, 190, { t: t + 2, kind: 'tall' });
  const all: readonly (readonly [Look, number, number])[] = [
    [looks.girlTwo, 90, 444],
    [looks.boyThree, 214, 436],
    [looks.teacher, 742, 436],
    [looks.girl, 866, 444],
    [looks.boy, 160, 528],
    [looks.girlThree, 320, 516],
    [looks.boyTwo, 640, 518],
    [looks.teacherWoman, 806, 530],
  ];
  all.forEach(([look, x, y], i) => {
    const clap = Math.abs(Math.sin(t * 9 + i));
    person(c, {
      x,
      y,
      h: 168 + (y - 436) * 0.4,
      look,
      turn: x < 480 ? 50 : 130,
      t: t + i,
      mood: 'happy',
      pose:
        i % 3
          ? change(stand, {
              armR: [78, 4 - 14 * clap, 44],
              armL: [78, 4 - 14 * clap, 44],
            })
          : change(cheer, { lift: 0.05 * clap }),
    });
  });
  person(c, {
    x: 480,
    y: 524,
    h: 232,
    look: looks.you,
    turn: 90,
    t,
    mood: 'happy',
    pose: change(cheer, { lift: 0.04 * Math.abs(Math.sin(t * 6)) }),
  });
  const v = lerp(0.6, 0.94, between(s, 0.2, 1.1));
  gauge(c, 480, 34, 236, v, listenersOf(v), t);
  stamp(c, 'tick', 640, 110, pop(s, 1.1), 40);
  speech(c, 'One more!', 330, 316, { show: pop(s, 0.9), aside: -10 });
  confetti(c, t, AFTER + 0.5);
}

const tutorial: Tutorial = {
  id: 'radio',
  theme: { back: '#2a2350', main: '#d6472f', accent: '#ffcf56' },
  steps: [
    {
      title: 'Make the campus laugh',
      text: 'You have a radio show with four funny calls. The better you play, the more people stop to listen and the needle climbs.',
      seconds: 7,
      draw: show,
    },
    {
      title: 'Take a call',
      text: 'Three lines are ringing. Press 1, 2 or 3 or click the one you like. Below stands the language that the caller speaks.',
      seconds: 6.6,
      keys: [{ key: '1–3', down: [[TAKE, TAKE + 0.25]] }],
      draw: take,
    },
    {
      title: 'Answer while they talk',
      text: 'Two answers appear. Press 1 or 2 before the yellow line is empty. Both are fine. Only silence is bad on the radio.',
      seconds: 7.4,
      keys: [{ key: '1 / 2', down: [[SAY, SAY + 0.25]] }],
      draw: answer,
    },
    {
      title: 'A sound in the pause',
      text: 'Wait until the caller stops. Then a light shows a key and its word: press it at once. While they still talk it is too early.',
      seconds: 7,
      keys: [
        {
          key: 'X',
          down: [
            [HASTE, HASTE + 0.22],
            [HIT, HIT + 0.25],
          ],
        },
      ],
      draw: pause,
    },
    {
      title: 'Find the right button',
      text: 'The letter in the light is also on the button. Wrong one? Quick, press the right one. Many in a row bring more people.',
      seconds: 7.6,
      keys: [
        { key: 'Z', down: [[FALSE, FALSE + 0.22]] },
        { key: 'M', down: [[BETTER, BETTER + 0.22]] },
        { key: 'N', down: [[THIRD, THIRD + 0.22]] },
      ],
      draw: which,
    },
    {
      title: 'Not the red button!',
      text: 'It howls, listeners go and you get a DC notice. Leave its cover shut. With the needle in the green your show is a hit.',
      seconds: 8,
      keys: [
        {
          key: 'Left click',
          down: [
            [COVER, COVER + 0.2],
            [HOWL, HOWL + 0.25],
          ],
        },
      ],
      draw: forbidden,
    },
  ],
};
export default tutorial;
