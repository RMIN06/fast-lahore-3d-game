import { BITE } from '../../minigames/bikerepair/ride';
import {
  at,
  between,
  box,
  chance,
  change,
  cheer,
  circle,
  clamp,
  confetti,
  crate,
  cup,
  during,
  ease,
  fingers,
  glow,
  hand,
  handsOnHips,
  ink,
  keycap,
  label,
  lerp,
  line,
  looks,
  meter,
  oneFistUp,
  oval,
  person,
  point,
  pop,
  pose,
  poses,
  push,
  ring,
  run,
  shade,
  shadow,
  shape,
  shoutOut,
  sparkle,
  speech,
  stamp,
  stand,
  steps,
  text,
  through,
  timingBar,
  tree,
  upper,
  wash,
  waves,
} from '../kit';
import type { C, Look, Point } from '../kit';
import type { Tutorial } from '../types';

// Friend's bike: the small blue motorbike of the first job, drawn in metres
// like the model of the game (x to the front, y up). It looks to the left, as
// it stands there. The fault of the story is the first one too: the fuel tap
// is shut, and after that the cold engine needs a push.

/** The parts one works on (m). */
const PART = {
  key: [0.345, 0.962],
  tap: [0.1, 0.685],
  carb: [0.05, 0.575],
  plug: [0.3, 0.47],
  filter: [-0.19, 0.6],
  chain: [-0.42, 0.3],
  lamp: [0.47, 0.87],
  kick: [-0.04, 0.31],
  grip: [0.25, 1.03],
  horn: [0.44, 0.75],
  pipeEnd: [-0.9, 0.335],
} as const satisfies Record<string, Point>;
type Part = keyof typeof PART;

const BLUE = '#2a5cab',
  STEEL = '#c3cad1',
  PETROL = '#e2872b';

interface Moped {
  /** Where the middle of the bike touches the ground, and pixels in a metre. */
  x: number;
  y: number;
  m: number;
  /** 0 shut .. 1 open */
  tap?: number;
  /** How far petrol has run down the clear pipe, 0..1. */
  petrol?: number;
  /** The lamp is dark: the key is off. */
  dark?: boolean;
  /** 0 lever up .. 1 kicked down */
  kick?: number;
  /** Way rolled (px). */
  roll?: number;
  /** 1: the engine runs and shakes. */
  runs?: number;
  /** Dust in the filter, 0..1; undefined: its cover is on. */
  dust?: number;
  /** The plug is wet and drips. */
  drip?: boolean;
  t?: number;
  noShadow?: boolean;
}
/** A place of the bike on the picture. */
const on = (b: Moped, part: Part | Point): Point => {
  const [mx, my] = typeof part === 'string' ? PART[part] : part;
  return [b.x - mx * b.m, b.y - my * b.m];
};

function moped(c: C, b: Moped) {
  const { m, tap = 0, petrol = 0, kick = 0, roll = 0, runs = 0, t = 0 } = b;
  // Outlines as thick as everywhere in these pictures, also from near.
  const e = (2.4 + m / 420) / m;
  if (!b.noShadow) shadow(c, b.x, b.y, m * 1.02, m * 0.07);
  const jump = runs * Math.sin(t * 58) * 0.004;
  const bar = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    w: number,
    tone: string,
  ) => {
    line(c, x0, -y0, x1, -y1, ink.dark, w + e * 1.7);
    line(c, x0, -y0, x1, -y1, tone, w);
  };
  const plate = (points: readonly Point[], tone: string) =>
    shape(
      c,
      points.map(([px, py]) => [px, -py] as const),
      tone,
      ink.dark,
      e,
    );
  const wheel = (wx: number) => {
    circle(c, wx, -0.285, 0.262, undefined, '#24262d', 0.05);
    circle(c, wx, -0.285, 0.286, undefined, ink.dark, e * 0.8);
    circle(c, wx, -0.285, 0.23, undefined, ink.dark, 0.022);
    circle(c, wx, -0.285, 0.229, undefined, STEEL, 0.014);
    const turn = -roll / (0.285 * m);
    for (let i = 0; i < 12; i += 1) {
      const a = turn + (i * Math.PI) / 6;
      line(
        c,
        wx + Math.cos(a) * 0.05,
        -0.285 + Math.sin(a) * 0.05,
        wx + Math.cos(a + 0.22) * 0.222,
        -0.285 + Math.sin(a + 0.22) * 0.222,
        '#a5adb5',
        0.0065,
      );
    }
    circle(c, wx, -0.285, 0.062, '#9aa3ac', ink.dark, e);
    circle(c, wx, -0.285, 0.02, '#e4e8ec');
  };
  const fender = (wx: number, from: number, to: number) => {
    for (const [w, tone] of [
      [0.036 + e * 1.7, ink.dark],
      [0.036, STEEL],
      [0.01, '#eef1f4'],
    ] as const) {
      c.beginPath();
      c.arc(wx, -0.285, 0.325, from, to);
      c.lineWidth = w;
      c.lineCap = 'round';
      c.strokeStyle = tone;
      c.stroke();
    }
  };
  at(c, b.x, b.y, { flip: true, size: m }, () => {
    wheel(-0.6);
    wheel(0.6);
    c.save();
    c.translate(0, jump);
    // Behind: swing arm, chain, spring, frame.
    bar(-0.6, 0.285, -0.1, 0.34, 0.03, '#33363f');
    bar(-0.6, 0.33, -0.08, 0.375, 0.012, '#8b8f97');
    bar(-0.56, 0.32, -0.42, 0.74, 0.03, STEEL);
    for (let i = 0; i < 6; i += 1)
      line(
        c,
        -0.555 + i * 0.019,
        -(0.4 + i * 0.042),
        -0.5 + i * 0.019,
        -(0.42 + i * 0.042),
        ink.dark,
        0.011,
      );
    bar(0.36, 0.86, 0.16, 0.36, 0.032, '#2c2f38');
    bar(0.3, 0.78, -0.4, 0.7, 0.036, '#2c2f38');
    bar(-0.16, 0.74, -0.12, 0.34, 0.032, '#2c2f38');
    // Engine: the cylinder lies to the front, with fins.
    plate(
      [
        [0.02, 0.27],
        [0.28, 0.35],
        [0.25, 0.53],
        [0.0, 0.48],
      ],
      '#a3abb3',
    );
    for (let i = 0; i < 7; i += 1) {
      const k = i / 6;
      line(
        c,
        lerp(0.05, 0.255, k),
        -lerp(0.285, 0.345, k),
        lerp(0.025, 0.228, k),
        -lerp(0.482, 0.522, k),
        i % 2 ? '#e2e6ea' : '#5c646d',
        0.012,
      );
    }
    bar(0.225, 0.5, 0.298, 0.474, 0.022, '#f2efe6');
    circle(c, 0.302, -0.47, 0.024, '#24262d', ink.dark, e);
    c.beginPath();
    c.moveTo(0.306, -0.485);
    c.quadraticCurveTo(0.33, -0.62, 0.24, -0.71);
    c.lineWidth = 0.011;
    c.strokeStyle = '#24262d';
    c.stroke();
    box(c, -0.17, -0.45, 0.24, 0.23, 0.07, '#b3bac1', ink.dark, e);
    circle(c, -0.03, -0.325, 0.085, '#cfd5da', ink.dark, e);
    circle(c, -0.03, -0.325, 0.055, undefined, '#8d959d', 0.01);
    // Exhaust.
    bar(0.21, 0.34, 0.11, 0.18, 0.034, STEEL);
    bar(0.11, 0.18, -0.35, 0.21, 0.034, STEEL);
    bar(-0.36, 0.215, -0.88, 0.33, 0.066, STEEL);
    line(c, -0.42, -0.245, -0.83, -0.338, '#f3f6f8', 0.014);
    oval(c, -0.895, -0.333, 0.013, 0.034, '#24262d', ink.dark, e, -12);
    if (b.drip) {
      const k = (t * 0.9) % 1;
      circle(c, 0.29, -0.45, 0.012, '#7fb9d6', ink.dark, e * 0.6);
      circle(
        c,
        0.29,
        -lerp(0.44, 0.3, k * k),
        0.012 * (1 - 0.3 * k),
        '#7fb9d6',
        ink.dark,
        e * 0.6,
      );
      oval(c, 0.26, -0.28, 0.05, 0.01, '#7fb9d6', ink.dark, e * 0.6);
    }
    // Carburettor with the clear pipe down from the tap.
    box(c, -0.03, -0.61, 0.13, 0.1, 0.022, '#8f979f', ink.dark, e);
    box(c, 0.01, -0.535, 0.06, 0.05, 0.016, '#c0c7cd', ink.dark, e);
    const pipe = (upTo: number, w: number, tone: string) => {
      c.beginPath();
      for (let i = 0; i <= 12; i += 1) {
        const k = (i / 12) * upTo;
        const px = lerp(0.1, 0.055, k) + 0.035 * Math.sin(k * Math.PI),
          py = lerp(0.665, 0.606, k);
        if (i) c.lineTo(px, -py);
        else c.moveTo(px, -py);
      }
      c.lineWidth = w;
      c.lineCap = 'butt';
      c.strokeStyle = tone;
      c.stroke();
    };
    pipe(1, 0.026 + e * 1.6, ink.dark);
    pipe(1, 0.026, '#eef6f7');
    if (petrol > 0) pipe(petrol, 0.022, PETROL);
    pipe(1, 0.005, 'rgba(255,255,255,.75)');
    // Side cover, or the filter behind it.
    if (b.dust === undefined) {
      plate(
        [
          [-0.05, 0.7],
          [-0.35, 0.72],
          [-0.33, 0.55],
          [-0.24, 0.48],
          [-0.08, 0.5],
        ],
        BLUE,
      );
      line(c, -0.1, -0.665, -0.3, -0.682, shade(BLUE, 0.45), 0.014);
      circle(c, -0.2, -0.585, 0.02, STEEL, ink.dark, e);
    } else {
      plate(
        [
          [-0.05, 0.7],
          [-0.35, 0.72],
          [-0.33, 0.55],
          [-0.24, 0.48],
          [-0.08, 0.5],
        ],
        '#2a2c33',
      );
      box(c, -0.3, -0.69, 0.2, 0.165, 0.02, '#d8b46a', ink.dark, e);
      for (let i = 0; i < 6; i += 1)
        line(
          c,
          -0.28 + i * 0.032,
          -0.68,
          -0.28 + i * 0.032,
          -0.535,
          '#a87f3a',
          0.008,
        );
      c.save();
      c.globalAlpha *= b.dust;
      box(c, -0.3, -0.69, 0.2, 0.165, 0.02, 'rgba(92,88,84,.72)');
      for (let i = 0; i < 26; i += 1)
        circle(
          c,
          -0.29 + chance(i) * 0.18,
          -0.68 + chance(i + 60) * 0.145,
          0.008 + 0.01 * chance(i + 9),
          i % 2 ? '#57534f' : '#7d7771',
        );
      c.restore();
    }
    fender(-0.6, Math.PI * 1.08, Math.PI * 1.83);
    fender(0.6, Math.PI * 1.2, Math.PI * 1.86);
    // Seat and tank.
    plate(
      [
        [-0.03, 0.85],
        [-0.3, 0.83],
        [-0.66, 0.87],
        [-0.72, 0.84],
        [-0.68, 0.77],
        [-0.3, 0.74],
        [-0.02, 0.76],
      ],
      '#23252b',
    );
    line(c, -0.1, -0.825, -0.6, -0.838, '#5b606c', 0.012);
    c.beginPath();
    c.moveTo(-0.04, -0.72);
    c.quadraticCurveTo(-0.06, -0.86, 0.08, -0.892);
    c.quadraticCurveTo(0.3, -0.93, 0.38, -0.85);
    c.quadraticCurveTo(0.41, -0.76, 0.3, -0.715);
    c.closePath();
    c.fillStyle = BLUE;
    c.fill();
    c.lineWidth = e;
    c.lineJoin = 'round';
    c.strokeStyle = ink.dark;
    c.stroke();
    line(c, 0.05, -0.862, 0.27, -0.885, shade(BLUE, 0.55), 0.018);
    line(c, 0.0, -0.765, 0.33, -0.765, '#f2d06a', 0.012);
    box(c, 0.13, -0.925, 0.09, 0.03, 0.012, STEEL, ink.dark, e);
    // The tap under it: across is shut, down is open.
    box(c, 0.08, -0.71, 0.04, 0.045, 0.01, '#8d959d', ink.dark, e);
    at(c, 0.1, -0.685, { turn: 90 * tap }, () => {
      box(c, -0.012, -0.012, 0.078, 0.024, 0.012, '#e8402f', ink.dark, e);
      circle(c, 0, 0, 0.018, STEEL, ink.dark, e);
    });
    // Fork, lamp, handlebar.
    bar(0.6, 0.285, 0.37, 0.93, 0.034, STEEL);
    line(c, 0.56, -0.38, 0.47, -0.635, '#f3f6f8', 0.008);
    bar(0.37, 0.93, 0.25, 1.03, 0.022, '#4a505c');
    bar(0.285, 1.0, 0.2, 1.05, 0.036, '#23252b');
    bar(0.35, 0.95, 0.31, 1.17, 0.01, '#4a505c');
    oval(c, 0.305, -1.19, 0.022, 0.045, '#9fb4c4', ink.dark, e, 8);
    circle(c, 0.44, -0.75, 0.032, '#5b626c', ink.dark, e);
    circle(c, 0.44, -0.75, 0.014, '#c3cad1');
    box(c, 0.32, -0.995, 0.09, 0.06, 0.014, '#23252b', ink.dark, e);
    circle(c, 0.365, -0.975, 0.02, b.dark ? '#7b8188' : '#fff6d8');
    if (!b.dark) glow(c, 0.52, -0.87, 0.2, '#ffe9a0', 0.75);
    circle(c, 0.45, -0.87, 0.075, '#4d545f', ink.dark, e);
    oval(
      c,
      0.5,
      -0.87,
      0.034,
      0.072,
      b.dark ? '#8b9198' : '#fff3bf',
      ink.dark,
      e,
    );
    oval(c, -0.75, -0.76, 0.028, 0.036, '#d8281f', ink.dark, e);
    // Kick lever and foot rest.
    at(c, PART.kick[0], -PART.kick[1], { turn: 28 - 82 * kick }, () => {
      line(c, 0, 0, -0.2, -0.0, ink.dark, 0.024 + e * 1.7);
      line(c, 0, 0, -0.2, -0.0, STEEL, 0.024);
      line(c, -0.2, 0.012, -0.2, -0.04, ink.dark, 0.04 + e * 1.4);
      line(c, -0.2, 0.012, -0.2, -0.04, '#33363f', 0.04);
    });
    c.restore();
  });
}
/** End of the kick lever, where the foot is. */
const pedal = (b: Moped, kick: number): Point => {
  const a = ((28 - 82 * kick) * Math.PI) / 180;
  return on(b, [
    PART.kick[0] - 0.2 * Math.cos(a),
    PART.kick[1] + 0.2 * Math.sin(a) + 0.03,
  ]);
};
/** Puffs out of the exhaust. */
function smoke(
  c: C,
  [x, y]: Point,
  t: number,
  how: { color?: string; thick?: number; size?: number; drift?: number } = {},
) {
  const { color = '120,124,136', thick = 0.6, size = 1, drift = 90 } = how;
  if (thick <= 0) return;
  for (let i = 0; i < 9; i += 1) {
    const k = (t * 0.9 + i / 9) % 1;
    circle(
      c,
      x + drift * k * size + (chance(i) - 0.5) * 22 * k * size,
      y - (10 + 58 * chance(i + 5)) * k * size,
      (6 + 24 * k) * size,
      `rgba(${color},${(thick * (1 - k)).toFixed(2)})`,
    );
  }
}

/** The bike yard: wall, trees, parked bikes, brick paving. `way` moves it to the right. */
function yard(c: C, t: number, way = 0) {
  wash(c, 0, 0, 960, 260, '#a9d8ee', '#e3f1ea');
  const again = (every: number, slow: number, fn: (x: number) => void) => {
    const s = (way * slow) % every;
    for (let x = -every + s; x < 960 + every; x += every) fn(x);
  };
  again(480, 0.45, (x) => {
    tree(c, x + 90, 262, 210, { t });
    tree(c, x + 330, 262, 170, { t: t + 2 });
  });
  // The wall behind the stands.
  box(c, -10, 196, 980, 132, 0, '#c9775a');
  c.strokeStyle = 'rgba(110,50,34,.3)';
  c.lineWidth = 2;
  c.beginPath();
  for (let r = 0; r < 6; r += 1) {
    c.moveTo(0, 214 + r * 20);
    c.lineTo(960, 214 + r * 20);
  }
  again(60, 0.7, (x) => {
    for (let r = 0; r < 6; r += 1) {
      const px = x + (r % 2) * 30;
      c.moveTo(px, 214 + r * 20);
      c.lineTo(px, 234 + r * 20);
    }
  });
  c.stroke();
  box(c, -10, 186, 980, 16, 3, '#efe3cb', ink.dark, 2.6);
  // Paving.
  wash(c, 0, 326, 960, 214, '#d3bd9b', '#c1a77f');
  line(c, 0, 327, 960, 327, 'rgba(60,40,26,.45)', 4);
  c.strokeStyle = 'rgba(120,88,54,.32)';
  c.lineWidth = 2;
  c.beginPath();
  const rows = [348, 374, 406, 446, 494];
  for (const y of rows) {
    c.moveTo(0, y);
    c.lineTo(960, y);
  }
  again(120, 1, (x) => {
    rows.forEach((y, r) => {
      const px = x + (r % 2) * 60;
      c.moveTo(px, y);
      c.lineTo(px - 6, rows[r + 1] ?? 540);
    });
  });
  c.stroke();
}
/** A stool with two teas. */
function teas(c: C, x: number, y: number, t: number) {
  shadow(c, x, y, 44, 8);
  crate(c, x, y, 66);
  cup(c, x - 15, y - 46, 26, t);
  cup(c, x + 15, y - 46, 26, t + 1);
}
const FRIEND: Look = {
  ...looks.boy,
  top: '#3c6e8f',
  bottom: '#d9cdb4',
};
/** You on the seat, looking to the left. */
function rider(
  c: C,
  b: Moped,
  t: number,
  how: { up?: number; foot?: Point; lean?: number; mood?: 'happy' | 'oh' } = {},
) {
  const { up = 0, lean = 10 } = how;
  person(c, {
    x: b.x,
    y: b.y,
    h: b.m * 1.7,
    look: looks.you,
    turn: 180,
    hip: on(b, [-0.2, 0.93 + up]),
    pose: pose({ lean, head: -lean * 0.6 }),
    hands: { right: on(b, [0.23, 1.05]), left: on(b, [0.26, 1.05]) },
    feet: {
      right: how.foot ?? on(b, [-0.02, 0.17]),
      left: on(b, up > 0 ? [0.12, 0.03] : [0.02, 0.18]),
    },
    mood: how.mood ?? 'plain',
    t,
    noShadow: true,
  });
}
/** A look through a round glass at one part. */
function lens(
  c: C,
  x: number,
  y: number,
  r: number,
  part: Part | Point,
  m: number,
  bike: Partial<Moped>,
  more?: (b: Moped) => void,
) {
  const [mx, my] = typeof part === 'string' ? PART[part] : part;
  const b: Moped = {
    ...bike,
    m,
    x: x + mx * m,
    y: y + my * m,
    noShadow: true,
  };
  circle(c, x, y + 5, r + 7, 'rgba(12,16,44,.3)');
  c.save();
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.clip();
  wash(c, x - r, y - r, r * 2, r * 2, '#ead9b8', '#cfb68d');
  moped(c, b);
  more?.(b);
  c.restore();
  circle(c, x, y, r + 2, undefined, ink.dark, 9);
  circle(c, x, y, r + 1, undefined, '#ffd68f', 5);
}
/** The rings of light on the parts one can go to. */
function dots(c: C, b: Moped, t: number, show: number, lit?: Part) {
  if (show <= 0) return;
  c.save();
  c.globalAlpha *= show;
  for (const part of [
    'key',
    'tap',
    'plug',
    'filter',
    'chain',
  ] as const satisfies readonly Part[]) {
    const [x, y] = on(b, part),
      big = part === lit;
    circle(c, x, y, big ? 21 : 14, undefined, ink.dark, big ? 9 : 7);
    circle(
      c,
      x,
      y,
      big ? 21 : 14 + Math.sin(t * 3),
      undefined,
      '#ffd68f',
      big ? 5 : 3.6,
    );
    circle(c, x, y, big ? 6 : 4, '#fff3d6', ink.dark, 1.6);
  }
  c.restore();
}

// ---- 1

function listen(c: C, t: number) {
  const KICK = 2.6;
  const down = through(t, [
    [KICK, 0],
    [KICK + 0.18, 1],
    [KICK + 0.6, 1],
    [KICK + 1.1, 0],
  ]);
  const b: Moped = { x: 500, y: 478, m: 232, kick: down, t };
  yard(c, t);
  teas(c, 78, 470, t);
  person(c, {
    x: 212,
    y: 438,
    h: 350,
    look: FRIEND,
    turn: 40,
    pose: poses(t, [
      [0.2, stand],
      [0.7, point],
      [2.2, point],
      [2.7, handsOnHips],
    ]),
    mood: t > KICK + 0.8 ? 'sad' : 'plain',
    t,
  });
  moped(c, b);
  rider(c, b, t, {
    up: 0.1 - 0.12 * down,
    foot: pedal(b, down),
    lean: 8 + 10 * down,
    ...(t > KICK + 0.8 ? { mood: 'oh' as const } : {}),
  });
  speech(c, ['It ran two seconds.', 'Now nothing!'], 206, 104, {
    show: pop(t, 0.5) * (1 - between(t, 2.4, 2.6)),
    size: 24,
    aside: 20,
    up: 16,
  });
  if (t > KICK && t < KICK + 0.9)
    waves(c, ...on(b, 'carb'), (t - KICK) * 1.2, { r: 40 });
  shoutOut(
    c,
    'tuk … tuk …',
    668,
    282,
    pop(t, KICK + 0.1) * (1 - between(t, KICK + 1.2, KICK + 1.4)),
    ink.white,
    38,
  );
  const show = pop(t, 4.3);
  if (show > 0) {
    const [x, y] = on(b, 'tap');
    line(c, x, y, lerp(x, 760, show), lerp(y, 190, show), ink.dark, 8);
    line(c, x, y, lerp(x, 760, show), lerp(y, 190, show), '#ffd68f', 4);
    circle(c, x, y, 17, undefined, '#ffd68f', 4);
    at(c, 770, 178, { size: show }, () =>
      lens(c, 0, 0, 122, [0.08, 0.645], 980, { t }),
    );
    label(c, 'no petrol comes!', 770, 332, {
      show: pop(t, 4.9),
      back: ink.red,
      size: 27,
    });
  }
}

// ---- 2

function signs(c: C, t: number) {
  wash(c, 0, 0, 960, 540, '#35465c', '#1f2b3d');
  for (let i = 0; i < 9; i += 1)
    circle(
      c,
      chance(i) * 960,
      chance(i + 20) * 540,
      60 + 80 * chance(i + 40),
      'rgba(255,214,143,.035)',
    );
  const clue = (
    i: number,
    sees: string,
    does: string,
    draw: (x: number, y: number) => void,
  ) => {
    const from = 0.3 + i * 1.05,
      x = 126 + i * 236;
    at(c, x, 230, { size: pop(t, from) }, () => {
      box(c, -108, -164, 216, 336, 20, 'rgba(12,16,44,.4)');
      box(c, -108, -170, 216, 336, 20, '#fff6e2', ink.dark, 3.5);
      draw(0, -66);
      text(c, sees, 0, 53, { size: 23 });
      const k = pop(t, from + 0.55);
      if (k > 0) {
        shape(
          c,
          [
            [-13, 74],
            [13, 74],
            [0, 74 + 16 * k],
          ],
          '#c9772f',
        );
        at(c, 0, 126, { size: k }, () => {
          box(c, -98, -25, 196, 50, 14, ink.green, ink.dark, 3);
          text(c, does, 0, 1, { size: 22, color: ink.white });
        });
      }
    });
  };
  clue(0, 'The lamp is dark', 'Turn the key', (x, y) =>
    lens(c, x, y, 84, [0.42, 0.91], 480, { dark: true, t }),
  );
  clue(1, 'The pipe is empty', 'Open the tap', (x, y) =>
    lens(c, x, y, 84, [0.08, 0.645], 760, { t }),
  );
  clue(2, 'Black smoke', 'Clean the filter', (x, y) =>
    lens(c, x, y, 84, [-0.93, 0.4], 330, { runs: 0.6, t }, (b) =>
      smoke(c, on(b, 'pipeEnd'), t, {
        color: '30,30,34',
        thick: 0.95,
        size: 0.85,
        drift: 60,
      }),
    ),
  );
  clue(3, 'Drip and smell', 'Dry the plug', (x, y) =>
    lens(c, x, y, 84, [0.27, 0.42], 620, { drip: true, t }),
  );
  // The friend knows more.
  const ask = 5.4,
    show = pop(t, 4.7);
  if (show > 0) {
    person(c, {
      x: 330,
      y: 838 + 60 * (1 - show),
      h: 420,
      look: FRIEND,
      turn: 60,
      pose: stand,
      mood: t > ask + 0.3 ? 'happy' : 'plain',
      t,
      noShadow: true,
      alpha: clamp(show),
    });
    keycap(c, 'H', 190, 478, {
      down: during(t, ask, ask + 0.35, 0.06),
      size: 1.3 * show,
    });
    speech(c, 'Look at the pipe under the tank!', 384, 514, {
      show: pop(t, ask + 0.35),
      size: 26,
      aside: 226,
      up: 34,
    });
  }
}

// ---- 3

const NEAR: Point = [0.06, 0.63];
/** From the whole bike (0) to the tap (1). */
function closer(k: number): Moped {
  const m = 240 * Math.pow(1000 / 240, k);
  const far: Point = [500, 478];
  const near: Point = [470 + NEAR[0] * 1000, 262 + NEAR[1] * 1000];
  // The tap runs in one line to its place, however big the bike is.
  const from: Point = [far[0] - NEAR[0] * 240, far[1] - NEAR[1] * 240],
    to: Point = [near[0] - NEAR[0] * 1000, near[1] - NEAR[1] * 1000];
  return {
    m,
    x: lerp(from[0], to[0], k) + NEAR[0] * m,
    y: lerp(from[1], to[1], k) + NEAR[1] * m,
  };
}
/** The yard behind, bigger and paler the nearer one is. */
function behind(c: C, t: number, k: number) {
  c.save();
  c.translate(480, 330);
  c.scale(1 + 1.6 * k, 1 + 1.6 * k);
  c.translate(-480, -330);
  yard(c, t);
  c.restore();
  if (k > 0) {
    c.fillStyle = `rgba(238,222,190,${(0.62 * k).toFixed(2)})`;
    c.fillRect(0, 0, 960, 540);
  }
}
function cursor(c: C, x: number, y: number, down: number) {
  at(c, x, y, { size: 1.7 - 0.25 * down }, () =>
    shape(
      c,
      [
        [0, 0],
        [0, 23],
        [5.5, 18],
        [9.5, 27],
        [13.5, 25],
        [9.5, 16.5],
        [17, 16.5],
      ],
      ink.white,
      ink.dark,
      2,
    ),
  );
}
function look(c: C, t: number) {
  const CLICK = 1.6,
    BACK = 4.6,
    NEXT = 6.1;
  const k =
    between(t, CLICK + 0.1, CLICK + 0.9, ease.smooth) -
    between(t, BACK + 0.1, BACK + 0.9, ease.smooth);
  const b = { ...closer(k), t };
  behind(c, t, k);
  if (k < 0.05) teas(c, 96, 470, t);
  moped(c, b);
  const lit = t < NEXT ? (t > 1.1 ? 'tap' : undefined) : 'plug';
  dots(c, b, t, (1 - clamp(k * 4)) * pop(t, 0.2), lit);
  const [tx, ty] = on(b, 'tap');
  if (t < CLICK + 0.35) {
    const s = between(t, 0.4, 1.2);
    cursor(
      c,
      lerp(760, tx, s),
      lerp(210, ty, s),
      during(t, CLICK - 0.05, CLICK + 0.2, 0.06),
    );
    if (t > CLICK)
      circle(
        c,
        tx,
        ty,
        20 + 60 * (t - CLICK),
        undefined,
        `rgba(255,255,255,${clamp(1 - (t - CLICK) * 3).toFixed(2)})`,
        5,
      );
  }
  if (k > 0.9) {
    const show = pop(t, CLICK + 1);
    ring(c, tx + 14, ty + 4, 74, t, { flat: 1, show });
    label(c, 'the fuel tap', 250, 330, { show, size: 30, back: '#24356f' });
    label(c, 'it is shut', 250, 386, {
      show: pop(t, CLICK + 1.5),
      size: 26,
      back: ink.red,
    });
  }
  if (t > NEXT - 0.5) {
    label(c, 'next part', 500, 88, {
      show: pop(t, NEXT + 0.1),
      size: 28,
      back: '#24356f',
    });
  } else if (t > BACK + 0.5)
    label(c, 'back again', 500, 88, {
      show: pop(t, BACK + 0.5) * (1 - between(t, NEXT - 0.7, NEXT - 0.5)),
      size: 28,
      back: '#24356f',
    });
}

// ---- 4

function hold(c: C, t: number) {
  const A = 1,
    A2 = 2.1,
    B = 3.9,
    B2 = 6;
  const p =
    t < A2
      ? 0.45 * between(t, A, A2, ease.linear)
      : t < B
        ? 0.45 * (1 - between(t, A2, A2 + 0.4))
        : between(t, B, B2 - 0.25, ease.linear);
  const done = t > B2 - 0.2;
  const b: Moped = {
    ...closer(1),
    t,
    tap: ease.smooth(p),
    petrol: between(t, B2 - 0.2, B2 + 0.7),
  };
  behind(c, t, 1);
  moped(c, b);
  // The finger tips on the red lever, which turns down.
  const a = (90 * ease.smooth(p) * Math.PI) / 180,
    [tx, ty] = on(b, 'tap');
  const tip: Point = [tx - 56 * Math.cos(a), ty + 56 * Math.sin(a)];
  const come =
    between(t, 0.3, 0.9) *
    (1 - during(t, A2 + 0.05, B - 0.25, 0.3)) *
    (1 - between(t, B2, B2 + 0.4));
  const size = 178,
    turn = 212 - 26 * ease.smooth(p),
    r = (turn * Math.PI) / 180;
  const off = 190 * (1 - come);
  hand(c, {
    x: tip[0] - Math.cos(r) * size * 0.86 + off,
    y: tip[1] - Math.sin(r) * size * 0.86 + off * 0.9,
    size,
    turn,
    arm: 1.2,
    shape: come > 0.95 ? fingers.pinch : fingers.rest,
  });
  if (done) sparkle(c, ...on(b, [0.08, 0.63]), 90, t);
  meter(c, {
    x: 230,
    y: 86,
    w: 300,
    h: 30,
    value: p,
    color: done ? ink.green : ink.yellow,
    words: 'your hands',
  });
  label(c, 'let go too early', 230, 150, {
    show: pop(t, A2 + 0.1) * (1 - between(t, B - 0.3, B - 0.1)),
    back: ink.red,
    size: 26,
  });
  stamp(
    c,
    'cross',
    424,
    84,
    pop(t, A2 + 0.1) * (1 - between(t, B - 0.3, B - 0.1)),
    30,
  );
  stamp(c, 'tick', 424, 84, pop(t, B2 - 0.1), 30);
  label(c, 'petrol runs!', 230, 150, {
    show: pop(t, B2 + 0.1),
    back: ink.green,
    size: 28,
  });
}

// ---- 5 and 6: moving

/** The way (px) after t seconds of this speed (px a second). */
function far(t: number, speed: (t: number) => number): number {
  let way = 0;
  for (let s = 0; s < t; s += 0.05)
    way += speed(s + 0.025) * Math.min(0.05, t - s);
  return way;
}
const EARLY = 1.3,
  HITS = [3.3, 4.7, 6.1] as const,
  FULL = 3.4,
  GREEN = [BITE[0] / FULL, BITE[1] / FULL] as const;
/** Speed of the push on the bar, 0..1: falls after every try, as in the game. */
const pace = (t: number) =>
  through(
    t,
    [
      [0.1, 0.04],
      [EARLY, 0.34],
      [EARLY + 0.25, 0.14],
      [HITS[0], 0.7],
      [HITS[0] + 0.25, 0.44],
      [HITS[1], 0.7],
      [HITS[1] + 0.25, 0.44],
      [HITS[2], 0.7],
      [HITS[2] + 0.8, 0.9],
      [9, 0.95],
    ],
    ease.linear,
  );
function pushing(c: C, t: number) {
  const M = 196,
    speed = (s: number) => pace(s) * FULL * M * 0.8;
  const way = far(t, speed),
    go = HITS[2],
    runs = t > go;
  const jerk = Math.max(
    during(t, EARLY, EARLY + 0.3, 0.1),
    ...HITS.slice(0, 2).map((s) => during(t, s, s + 0.35, 0.1)),
  );
  const b: Moped = {
    x: 430,
    y: 470,
    m: M,
    roll: way,
    tap: 1,
    petrol: 1,
    runs: runs ? 1 : jerk,
    t,
  };
  yard(c, t, way);
  // Your friend runs behind the bike; when it starts he stays back and cheers.
  const left = runs ? way - far(go, speed) : 0,
    h = 330;
  const glad = between(t, go + 0.05, go + 0.4);
  if (left < 420)
    person(c, {
      x: 668 + left,
      y: 474,
      h,
      look: FRIEND,
      turn: 180,
      pose: runs
        ? poses(glad, [
            [0, upper(run(steps(far(go, speed), h, 'run')), push)],
            [1, cheer],
          ])
        : change(upper(run(steps(way, h, 'run')), push), { lean: 26 }),
      ...(runs
        ? {}
        : {
            hands: {
              right: on(b, [-0.74, 0.86]),
              left: on(b, [-0.72, 0.8]),
            },
          }),
      mood: runs ? 'happy' : 'plain',
      t,
    });
  moped(c, b);
  rider(c, b, t, {
    lean: 12 - 8 * jerk,
    ...(runs
      ? { mood: 'happy' as const }
      : jerk > 0.3
        ? { mood: 'oh' as const }
        : {}),
  });
  const pipe = on(b, 'pipeEnd');
  if (runs) smoke(c, pipe, t, { drift: 150, thick: 0.5 });
  HITS.slice(0, 2).forEach((s) => {
    const k = during(t, s, s + 0.7, 0.25);
    if (k > 0) smoke(c, pipe, t, { drift: 130, thick: 0.8 * k, size: 0.8 });
  });
  timingBar(c, {
    x: 330,
    y: 66,
    w: 460,
    at: pace(t),
    from: GREEN[0],
    to: GREEN[1],
    hit: Math.max(...HITS.map((s) => during(t, s, s + 0.4, 0.12))),
  });
  const say = (words: string, from: number, back: string, until: number) =>
    label(c, words, 190, 134, {
      show: pop(t, from) * (1 - between(t, until - 0.2, until)),
      back,
      size: 28,
    });
  stamp(
    c,
    'cross',
    612,
    66,
    pop(t, EARLY + 0.1) * (1 - between(t, 2.5, 2.7)),
    30,
  );
  say('too slow', EARLY + 0.1, ink.red, 2.7);
  say('it coughs: once more!', HITS[0] + 0.05, '#c9772f', HITS[1] - 0.2);
  say('nearly!', HITS[1] + 0.05, '#c9772f', HITS[2] - 0.2);
  say('it runs!', HITS[2] + 0.05, ink.green, 20);
  stamp(c, 'tick', 612, 66, pop(t, HITS[2] + 0.1), 30);
}

const STOP = 5.4;
function ride(c: C, t: number) {
  const M = 200,
    speed = (s: number) =>
      through(
        s,
        [
          [0.7, 190],
          [2.4, 620],
          [3.2, 620],
          [STOP, 0],
        ],
        ease.linear,
      );
  const way = far(t, speed),
    end = far(STOP, speed),
    there = t > STOP;
  const b: Moped = {
    x: 560,
    y: 474,
    m: M,
    roll: way,
    tap: 1,
    petrol: 1,
    runs: there ? 0.4 : 1,
    t,
  };
  yard(c, t, way);
  // People at the way out: they come nearer with the ground.
  const stay = way - end;
  const wait = (x: number, who: Look, i: number) => {
    const px = x + stay;
    if (px < -90) return;
    person(c, {
      x: px,
      y: 446,
      h: 330,
      look: who,
      turn: 50,
      pose: there
        ? poses(t, [
            [STOP + i * 0.1, stand],
            [STOP + 0.4 + i * 0.1, i ? oneFistUp : cheer],
          ])
        : stand,
      mood: 'happy',
      t: t + i,
    });
  };
  wait(96, looks.boyThree, 1);
  wait(236, FRIEND, 0);
  moped(c, b);
  rider(c, b, t, {
    lean: 10 + 8 * during(t, 0.8, 3, 0.4),
    mood: 'happy',
  });
  smoke(c, on(b, 'pipeEnd'), t, {
    drift: 60 + speed(t) * 0.25,
    thick: there ? 0.3 : 0.5,
  });
  // Speed lines when the gas is open.
  const fast = clamp((speed(t) - 320) / 300);
  if (fast > 0)
    for (let i = 0; i < 7; i += 1) {
      const x = ((chance(i) * 1100 + way * 1.6) % 1200) - 120,
        y = 226 + i * 34;
      line(
        c,
        x,
        y,
        x + 90,
        y,
        `rgba(255,255,255,${(0.55 * fast).toFixed(2)})`,
        5,
      );
    }
  const horn = during(t, 3.4, 4.3, 0.1);
  if (horn > 0) {
    waves(c, ...on(b, 'horn'), t, { to: 180, r: 60 });
    shoutOut(c, 'Peep peep!', 246, 214, pop(t, 3.4) * horn, ink.yellow, 44);
  }
  const show = pop(t, STOP + 0.5);
  if (show > 0) {
    at(c, 788, 146, { size: show }, () => {
      box(c, -146, -66, 292, 140, 20, 'rgba(12,16,44,.35)');
      box(c, -146, -72, 292, 140, 20, '#24356f', '#ffd68f', 4);
      text(c, 'few touches, no help', 0, -40, { size: 25, color: '#dbe6ff' });
      text(c, 'USTAD', 0, 16, { size: 62, color: '#ffd68f', weight: 800 });
    });
    stamp(c, 'tick', 916, 212, pop(t, STOP + 0.9), 34);
    confetti(c, t, STOP + 0.5);
  }
}

const tutorial: Tutorial = {
  id: 'bikerepair',
  theme: { back: '#2b3a50', main: '#2a5cab', accent: '#ffd68f' },
  steps: [
    {
      title: 'Kick it once and listen',
      text: 'The bike of your friend is dead. Space kicks the engine. Listen and look what happens: that tells you what is broken.',
      seconds: 7.2,
      keys: [{ key: 'Space', down: [[2.6, 2.95]] }],
      draw: listen,
    },
    {
      title: 'Every fault gives a sign',
      text: 'Look for the sign before you touch anything. If you find nothing, H asks your friend for a hint.',
      seconds: 8.4,
      keys: [{ key: 'H', down: [[5.4, 5.75]] }],
      draw: signs,
    },
    {
      title: 'Go near and look',
      text: 'Click a ring of light to look at that part from near. S steps back. A and D take you to the next part.',
      seconds: 7.8,
      keys: [
        { key: 'Left click', down: [[1.6, 1.85]] },
        { key: 'S', down: [[4.6, 4.9]] },
        { key: 'D', down: [[6.1, 6.4]] },
      ],
      draw: look,
    },
    {
      title: 'Hold until the work is done',
      text: 'Keep the left mouse button down on the part, or E. If you let go too early, it slips back and you begin again.',
      seconds: 7.8,
      keys: [
        {
          key: 'Hold left mouse',
          down: [
            [1, 2.1],
            [3.9, 6],
          ],
        },
      ],
      draw: hold,
    },
    {
      title: 'Cold engine? Push start!',
      text: 'Your friend pushes. Press Space when the needle is in the green. It coughs twice, the third time it runs.',
      seconds: 8.2,
      keys: [
        {
          key: 'Space',
          down: [
            [EARLY, EARLY + 0.3],
            ...HITS.map((s) => [s, s + 0.3] as const),
          ],
        },
      ],
      draw: pushing,
    },
    {
      title: 'Ride one lap',
      text: 'Hold W for more gas, H is the horn. Who finds the fault with few touches and without help is an ustad.',
      seconds: 8,
      keys: [
        { key: 'Hold W', down: [[0.7, 3.2]] },
        { key: 'Hold H', down: [[3.4, 4.3]] },
      ],
      draw: ride,
    },
  ],
};
export default tutorial;
