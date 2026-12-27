import {
  arrow,
  at,
  between,
  box,
  burst,
  chance,
  change,
  cheer,
  circle,
  clamp,
  clear,
  confetti,
  countDots,
  crouch,
  during,
  ease,
  fingers,
  fly,
  hand,
  hands,
  hills,
  ink,
  label,
  land,
  lerp,
  line,
  looks,
  loop,
  megaphone,
  mouse,
  onPhone,
  oval,
  path,
  person as drawPerson,
  pointer,
  pop,
  poses,
  ring,
  run,
  shade,
  shadow,
  shape,
  shout,
  shoutOut,
  sky,
  sneak,
  sparkle,
  speech,
  stamp,
  stand,
  steps,
  table,
  text,
  through,
  throwOver,
  timer,
  tree,
  wash,
  wave,
} from '../kit';
import type { C, Look, Person, Point } from '../kit';
import { useAppStore } from '../../state/app-store';
import type { Tutorial } from '../types';

// The last day: colour, eggs, cake, a shirt to write on, garlands, one photo
// and the bus. Rules of src/stories/farewell: a throw is full after 0.85 s,
// everybody needs three hits, a friend lifts his arm 0.85 s before he throws,
// the photo comes 6.5 s after E (here a little sooner).

const COLOURS = [
  '#e5308a',
  '#f5a800',
  '#19a7c9',
  '#5fb52a',
  '#8a3fd1',
  '#ef4b2d',
] as const;
const FULL = 0.85;
const friend = (look: Look): Look => ({
  ...look,
  wear: 'shirt',
  top: '#fbfaf4',
  bottom: '#46648f',
});
const ALI = friend({ ...looks.boy, beard: true }),
  BILAL = friend(looks.boyTwo),
  SAAD = friend({ ...looks.boyThree, beard: true }),
  UMAR = friend({ ...looks.boy, skin: '#e3ae82', glasses: true, beard: true }),
  HAMZA = friend({ ...looks.boyThree, skin: '#c48a5e', beard: true });

// As in the story, men are among men and women among women: a player with a
// female figure sees the same film with girls only.
const girl = (look: Look, scarf: string): Look => ({
  ...look,
  top: '#fbfaf4',
  bottom: '#e6e2d8',
  scarf,
});
const GIRLS = new Map<Look, Look>([
  [looks.you, looks.youGirl],
  [ALI, girl(looks.girl, '#c8577a')],
  [BILAL, girl(looks.girlTwo, '#4a7f6b')],
  [SAAD, girl(looks.girlThree, '#5b63a8')],
  [UMAR, girl(looks.girl, '#d9b45f')],
  [HAMZA, girl(looks.girlTwo, '#8c6bb0')],
]);
const herFilm = () => useAppStore.getState().profile?.avatar.body === 'female';
const cast = (look: Look): Look =>
  herFilm() ? (GIRLS.get(look) ?? look) : look;
const person = (c: C, p: Person & { look: Look }) =>
  drawPerson(c, { ...p, look: cast(p.look) });

/** The cricket ground on the last afternoon: flags, banner, table. */
function ground(
  c: C,
  t: number,
  how: { table?: boolean; hour?: 'day' | 'evening' } = {},
): void {
  sky(c, how.hour ?? 'day', t, 372);
  hills(c, 372, how.hour === 'evening' ? '#5f6a86' : '#8dbf9a', 5, 50);
  land(c, 368, how.hour === 'evening' ? '#8aa05a' : '#7fb85e');
  tree(c, 60, 388, 210, { t });
  tree(c, 905, 386, 230, { t: t + 2, kind: 'tall' });
  tree(c, 250, 380, 140, { t: t + 4 });
  // Strings of small flags.
  for (const [x1, y1, x2, y2] of [
    [-20, 96, 480, 118],
    [480, 118, 990, 84],
  ] as const) {
    const on = (k: number): Point => [
      lerp(x1, x2, k),
      lerp(y1, y2, k) + 46 * Math.sin(k * Math.PI),
    ];
    c.beginPath();
    for (let i = 0; i <= 16; i += 1) {
      const [x, y] = on(i / 16);
      if (i) c.lineTo(x, y);
      else c.moveTo(x, y);
    }
    c.strokeStyle = 'rgba(40,40,60,.55)';
    c.lineWidth = 2;
    c.stroke();
    for (let i = 0; i < 11; i += 1) {
      const [x, y] = on((i + 0.5) / 11);
      shape(
        c,
        [
          [x - 11, y],
          [x + 11, y],
          [x + 3 * Math.sin(t * 3 + i), y + 24],
        ],
        COLOURS[i % 6]!,
        shade(COLOURS[i % 6]!, -0.35),
        1.6,
      );
    }
  }
  if (how.table) {
    table(c, 760, 412, 190, 56, '#f4efe2');
    box(c, 664, 356, 192, 26, 3, '#fbfaf4', ink.dark, 2);
    COLOURS.forEach((color, i) => {
      const x = 684 + i * 30;
      oval(c, x, 351, 13, 9, color, ink.dark, 1.8);
      box(c, x - 13, 351, 26, 9, 3, '#e9e4d4', ink.dark, 1.8);
    });
  }
}
/** Coloured powder: a cloud that grows and thins out. */
function cloud(
  c: C,
  x: number,
  y: number,
  k: number,
  color: string,
  r = 90,
): void {
  if (k <= 0 || k >= 1) return;
  for (let i = 0; i < 14; i += 1) {
    const a = chance(i) * Math.PI * 2,
      far = r * (0.2 + 0.8 * chance(i + 30)) * ease.out(k);
    circle(
      c,
      x + Math.cos(a) * far,
      y + Math.sin(a) * far * 0.8 - 22 * k,
      r * (0.24 + 0.3 * chance(i + 60)) * (0.5 + 0.6 * k),
      clear(i % 4 ? color : shade(color, 0.3), 0.6 * (1 - k)),
    );
  }
}
/** What sticks to a shirt. */
function stain(
  c: C,
  x: number,
  y: number,
  color: string,
  s: number,
  n = 0,
): void {
  if (s <= 0) return;
  for (let i = 0; i < 6; i += 1)
    circle(
      c,
      x + (chance(i + n) - 0.5) * 26 * s,
      y + (chance(i + n + 20) - 0.5) * 34 * s,
      (4 + 6 * chance(i + n + 40)) * s,
      clear(color, 0.85),
    );
}
/** A handful in the air. */
function handful(
  c: C,
  x: number,
  y: number,
  color: string,
  r = 10,
  alpha = 1,
): void {
  c.save();
  c.globalAlpha = alpha;
  for (let i = 0; i < 5; i += 1)
    circle(
      c,
      x + (chance(i) - 0.5) * r * 1.5,
      y + (chance(i + 9) - 0.5) * r * 1.5,
      r * 0.62,
      i % 2 ? color : shade(color, 0.25),
    );
  c.restore();
}
/** Three rings over a head: how often he has been hit. */
const hits = (c: C, [x, y]: Point, n: number, color: string) =>
  countDots(c, x, y - 48, 3, n, color);
/** The dotted way of a throw and the ring where it comes down. */
function aimed(c: C, from: Point, to: Point, high: number, t: number): void {
  path(
    c,
    Array.from({ length: 13 }, (_, i) => fly(i / 12, from, to, high)),
    { color: ink.white, width: 5, dash: 9, t },
  );
  ring(c, to[0], to[1], 26, t, { color: ink.yellow, flat: 1 });
}

// ---- 1 throw

const ONE = [0.8, 1.15] as const,
  TWO = [3.6, 4.45] as const;
function throwing(c: C, t: number): void {
  ground(c, t, { table: true });
  person(c, {
    x: 330,
    y: 404,
    h: 112,
    look: HAMZA,
    t,
    turn: 30,
    pose: change(cheer, {}),
    mood: 'happy',
  });
  const second = t > 3.1,
    [from, off] = second ? TWO : ONE,
    go = off + 0.14,
    color = second ? COLOURS[0] : COLOURS[1];
  const hit = go + 0.75,
    struck = second && t > hit;
  const target = person(c, {
    x: 700,
    y: 486,
    h: 206,
    look: BILAL,
    t,
    turn: 180,
    mood: struck ? 'oh' : 'happy',
    pose: struck
      ? change(stand, { lean: -10, armR: [70, 40, 40], armL: [70, 40, 40] })
      : t > 1.9 && t < 3
        ? change(stand, { armR: [150, 20, 20 + 20 * Math.sin(t * 9)] })
        : stand,
  });
  const k = through(
    t,
    [
      [from - 0.1, 0.02],
      [from + 0.25, 0.34],
      [off, 0.38],
      [off + 0.14, 0.55],
      [off + 0.6, 1],
    ],
    ease.linear,
  );
  const j = person(c, {
    x: 170,
    y: 508,
    h: 246,
    look: looks.you,
    t,
    pose: t < from - 0.1 ? stand : throwOver(k),
    mood: struck ? 'happy' : 'plain',
  });
  const start: Point = [250, 306];
  const reach = clamp((Math.min(t, off) - from) / FULL),
    end: Point = [
      lerp(330, target.chest[0], reach),
      lerp(500, target.chest[1] + 20, reach),
    ],
    high = lerp(20, 90, reach);
  if (t < go) handful(c, j.right[0] + 4, j.right[1] - 6, color, 12);
  if (t > from && t < go) aimed(c, start, end, high, t);
  if (t >= go) {
    const q = (t - go) / 0.75;
    if (q < 1) {
      const [x, y] = fly(q, start, end, high);
      for (const b of [0.1, 0.05]) {
        const [bx, by] = fly(Math.max(0, q - b), start, end, high);
        handful(c, bx, by, color, 13, 0.4);
      }
      handful(c, x, y, color, 13);
    }
    stain(
      c,
      target.chest[0] - 6,
      target.chest[1] + 26,
      color,
      struck ? 1.6 : 0,
    );
    cloud(
      c,
      end[0],
      end[1],
      between(t, hit, hit + (second ? 1.7 : 1), ease.linear),
      color,
      second ? 105 : 60,
    );
  }
  hits(c, target.head, struck ? 1 : 0, COLOURS[0]);
  // How long the button is held.
  mouse(c, 74, 92, { left: during(t, from, off, 0.06), size: 1.05 });
  box(c, 120, 78, 172, 26, 13, 'rgba(27,33,71,.75)', ink.white, 2.5);
  if (t > from)
    box(
      c,
      124,
      82,
      Math.max(18, 164 * reach),
      18,
      9,
      reach > 0.9 ? ink.green : ink.orange,
    );
  label(c, second ? 'long: far' : 'short: near', 206, 132, {
    show: pop(t, off) * (second ? 1 : 1 - between(t, 2.9, 3.1)),
    back: second ? ink.green : ink.red,
  });
  stamp(
    c,
    'cross',
    470,
    420,
    pop(t, ONE[1] + 1) * (1 - between(t, 2.9, 3.1)),
    32,
  );
  if (second) stamp(c, 'tick', 820, 250, pop(t, hit + 0.3));
}

// ---- 2 duck

const WIND = 1,
  DUCK = [1.45, 2.95] as const,
  EGG = 3.9,
  SIDE = [4.3, 5] as const;
function egg(c: C, x: number, y: number, r: number, turn: number): void {
  at(c, x, y, { turn }, () => {
    oval(c, 0, 0, r, r * 0.76, '#fff3dc', ink.dark, 2.2);
    oval(c, -r * 0.3, -r * 0.28, r * 0.26, r * 0.14, '#fff');
  });
}
function splat(c: C, x: number, y: number, k: number): void {
  if (k <= 0) return;
  c.beginPath();
  for (let i = 0; i < 9; i += 1) {
    const a = (i / 9) * Math.PI * 2,
      r = 30 * k * (0.75 + 0.5 * chance(i));
    c.moveTo(x, y);
    c.ellipse(
      x + Math.cos(a) * r,
      y + Math.sin(a) * r * 0.3,
      14 * k,
      5 * k,
      0,
      0,
      Math.PI * 2,
    );
  }
  c.fillStyle = 'rgba(255,252,240,.95)';
  c.fill();
  oval(c, x, y - 2, 15 * k, 7 * k, '#ffb52e', '#d98a14', 2);
}
function ducking(c: C, t: number): void {
  ground(c, t);
  const x = through(
      t,
      [
        [SIDE[0], 250],
        [SIDE[1], 420],
      ],
      ease.linear,
    ),
    moving = t > SIDE[0] && t < SIDE[1];
  const aimK = (at0: number) =>
    through(
      t,
      [
        [at0, 0.02],
        [at0 + 0.3, 0.36],
        [at0 + FULL, 0.4],
        [at0 + FULL + 0.14, 0.55],
        [at0 + FULL + 0.6, 1],
      ],
      ease.linear,
    );
  const thrower = (px: number, look: Look, at0: number, h: number) => {
    const up = t > at0 && t < at0 + FULL + 0.6;
    const j = person(c, {
      x: px,
      y: 496,
      h,
      look,
      turn: 180,
      t: t + px,
      pose: up ? throwOver(aimK(at0)) : stand,
      mood: 'happy',
    });
    const show =
      pop(t, at0) * (1 - between(t, at0 + FULL + 0.2, at0 + FULL + 0.4));
    if (show > 0)
      at(c, j.head[0], j.head[1] - 62, { size: show }, () => {
        circle(c, 0, 0, 22, ink.red, ink.white, 4);
        text(c, '!', 0, 2, { size: 32, color: ink.white, weight: 800 });
      });
    return j;
  };
  const one = thrower(690, ALI, WIND, 214),
    two = thrower(842, SAAD, EGG - FULL - 0.14, 206);
  const low = t > DUCK[0] && t < DUCK[1] + 0.35;
  const j = person(c, {
    x,
    y: 508,
    h: 246,
    look: looks.you,
    t,
    turn: t > 5.5 ? 40 : 0,
    mood: low ? 'oh' : t > 5.4 ? 'happy' : 'plain',
    pose: moving
      ? run(steps(x - 250, 246, 'run'))
      : low
        ? poses(t, [
            [DUCK[0], stand],
            [DUCK[0] + 0.2, crouch],
            [DUCK[1], crouch],
            [DUCK[1] + 0.35, stand],
          ])
        : t > 5.5
          ? change(cheer, { lift: 0.05 * Math.abs(Math.sin(t * 5)) })
          : stand,
  });
  // The powder goes over the head.
  const off = WIND + FULL + 0.14;
  if (t < off) handful(c, one.right[0], one.right[1] - 6, COLOURS[2], 11);
  const q = (t - off) / 1;
  if (q > 0 && q < 1) {
    const [px, py] = fly(q, [610, 318], [-40, 308], 24);
    for (const b of [0.09, 0.045]) {
      const [bx, by] = fly(Math.max(0, q - b), [610, 318], [-40, 308], 24);
      handful(c, bx, by, COLOURS[2], 15, 0.4);
    }
    handful(c, px, py, COLOURS[2], 15);
  }
  // Then an egg, in a high curve: one runs aside.
  if (t < EGG) egg(c, two.right[0], two.right[1] - 6, 11, 0);
  const e = (t - EGG) / 1.15;
  if (e > 0 && e < 1) {
    const [px, py] = fly(e, [760, 320], [250, 506], 170);
    egg(c, px, py, 13, t * 500);
    ring(c, 250, 508, 34, t, { color: ink.red });
  }
  splat(c, 250, 508, pop(t, EGG + 1.15));
  if (low)
    label(c, 'over your head', j.head[0] + 20, 250, {
      back: ink.green,
      show: pop(t, off + 0.2) * (1 - between(t, 3, 3.2)),
    });
  if (moving || (t > 4 && t < SIDE[0]))
    arrow(c, [x + 60, 440], [x + 150, 440], { color: ink.yellow, width: 9 });
  stamp(c, 'tick', 540, 250, pop(t, 5.3));
}

// ---- 3 cake

const SIDEWAYS = [0.6, 2.4] as const,
  AGAIN = [4.2, 5.2] as const,
  CAKE = [5.6, 6.3] as const;
/** A cream cake on a plate, in the hand. */
function cake(c: C, x: number, y: number, w: number, turn = 0): void {
  at(c, x, y, { turn, size: w / 60 }, () => {
    oval(c, 0, 4, 38, 7, '#e9eef6', ink.dark, 2.2);
    box(c, -27, -26, 54, 29, 7, '#fff6e8', ink.dark, 2.4);
    box(c, -26, -13, 52, 7, 2, '#e58aa0');
    for (const q of [-18, -6, 6, 18])
      circle(c, q, -27, 7, '#ffffff', '#c9bfae', 1.6);
    circle(c, 0, -35, 5.5, ink.red, ink.dark, 1.8);
  });
}
function smashing(c: C, t: number): void {
  ground(c, t, { table: true });
  // Those who listen to him.
  [ALI, SAAD, UMAR].forEach((look, i) =>
    person(c, {
      x: 836 + (i % 2) * 62 - i * 6,
      y: 446 + i * 26,
      h: 150 + i * 16,
      look,
      t: t + i,
      turn: 180,
      mood: t > 6.5 ? 'happy' : 'plain',
      pose:
        t > 6.5
          ? change(cheer, { lift: 0.05 * Math.abs(Math.sin(t * 5 + i)) })
          : stand,
    }),
  );
  const looksBack = between(t, 2.55, 2.85) * (1 - between(t, 3.8, 4.1)),
    hit = CAKE[1] + 0.22;
  const x = through(
    t,
    [
      [SIDEWAYS[0], 120],
      [SIDEWAYS[1], 354],
      [AGAIN[0], 354],
      [AGAIN[1], 484],
    ],
    ease.linear,
  );
  const moving =
    (t > SIDEWAYS[0] && t < SIDEWAYS[1]) || (t > AGAIN[0] && t < AGAIN[1]);
  hands(cast(looks.you), cast(BILAL));
  const him = person(c, {
    x: 610,
    y: 506,
    h: 236,
    look: BILAL,
    t,
    turn: looksBack > 0 ? 180 * looksBack : 0,
    pose:
      t > hit
        ? change(stand, { lean: 14, armR: [60, 50, 60], armL: [60, 50, 60] })
        : looksBack > 0.3
          ? stand
          : shout,
    mood: t > hit ? 'oh' : 'happy',
    ...(looksBack > 0.05 || t > hit
      ? {}
      : { inRight: (h: C) => megaphone(h, 40) }),
  });
  if (looksBack > 0.6) {
    // He looks this way: nobody moves.
    c.beginPath();
    c.moveTo(him.head[0] - 24, him.head[1]);
    c.lineTo(190, 270);
    c.lineTo(190, 480);
    c.closePath();
    c.fillStyle = 'rgba(224,72,60,.2)';
    c.fill();
  }
  const raise = between(t, CAKE[0], CAKE[0] + 0.45),
    smash = between(t, CAKE[1], hit, ease.linear);
  const j = person(c, {
    x,
    y: 508,
    h: 246,
    look: looks.you,
    t,
    mood: looksBack > 0.4 ? 'oh' : t > hit ? 'happy' : 'plain',
    pose: moving
      ? change(sneak(steps(x - 120, 246, 'sneak')), { armR: [40, 4, 80] })
      : change(stand, {
          lean: 6 + 12 * smash,
          armR:
            raise > 0
              ? [
                  lerp(40, 136, raise) - 40 * smash,
                  4,
                  lerp(80, 60, raise) * (1 - smash),
                ]
              : [40, 4, 80],
        }),
  });
  if (t < hit) cake(c, j.right[0] + 12, j.right[1] - 8, 66, 12 * smash);
  else {
    // Cream all over the face.
    const k = between(t, hit, hit + 0.4);
    for (let i = 0; i < 11; i += 1) {
      const a = chance(i) * 6.28;
      circle(
        c,
        him.head[0] - 6 + Math.cos(a) * 24 * chance(i + 5),
        him.head[1] + 2 + Math.sin(a) * 25 * chance(i + 8),
        8 + 7 * chance(i + 12),
        '#fffaf0',
      );
    }
    circle(c, him.head[0] - 4, him.head[1] - 34, 6, ink.red, ink.dark, 1.8);
    burst(c, him.head[0] - 20, him.head[1], k, 96, '#fffaf0');
  }
  if (t < 2.4 && looksBack === 0)
    speech(c, 'My dear friends …', him.head[0], him.head[1] - 20, {
      show: pop(t, 0.3) * (1 - between(t, 2.3, 2.5)),
      aside: 30,
      up: 34,
    });
  label(c, 'Looks round: stand still!', 400, 214, {
    back: ink.red,
    show: pop(t, 2.7) * (1 - between(t, 3.9, 4.1)),
    size: 26,
  });
  label(c, 'Talks: go', 300, 214, {
    back: ink.green,
    show: Math.max(
      pop(t, 0.7) * (1 - between(t, 2.3, 2.45)),
      pop(t, 4.15) * (1 - between(t, 5.2, 5.4)),
    ),
    size: 24,
  });
  stamp(c, 'tick', 480, 180, pop(t, 6.8));
}

// ---- 4 wipe, write

const CUT = 3.1,
  PEN = [
    [3.7, 5],
    [5.7, 6.8],
  ] as const,
  OTHER = 5.3;
/** Your face with cream on it: wiping it away. */
function wiping(c: C, t: number): void {
  ground(c, t);
  [ALI, SAAD, BILAL].forEach((look, i) =>
    person(c, {
      x: 300 + i * 180,
      y: 500,
      h: 226,
      look,
      t: t + i,
      turn: 90,
      mood: 'happy',
      pose: change(cheer, { lift: 0.04 * Math.abs(Math.sin(t * 5 + i)) }),
    }),
  );
  // The hand goes to and fro and takes the cream along.
  const way = (s: number): Point => [
      480 + 330 * Math.sin((s - 0.5) * 4.4),
      270 + 110 * Math.sin((s - 0.5) * 2.1 + 0.6),
    ],
    [hx, hy] = way(clamp(t, 0.5, 2.8));
  for (let i = 0; i < 70; i += 1) {
    const x = chance(i) * 1000 - 20,
      y = chance(i + 50) * 580 - 20,
      gone = 0.7 + 1.9 * chance(i + 100),
      k = 1 - between(t, gone, gone + 0.35);
    if (k <= 0) continue;
    const r = (52 + 46 * chance(i + 150)) * k;
    circle(c, x, y, r, i % 3 ? '#fffdf6' : '#fff6e6');
    // Soft curls, as in whipped cream.
    if (i % 2) {
      c.beginPath();
      c.arc(x, y, r * 0.55, 0.4 + i, 2.6 + i);
      c.strokeStyle = 'rgba(214,190,150,.4)';
      c.lineWidth = 5 * k;
      c.lineCap = 'round';
      c.stroke();
    }
  }
  at(c, hx, hy, { turn: 9 * Math.sin(t * 6) }, () => {
    box(c, -52, -36, 104, 76, 14, '#8ecae0', ink.dark, 3);
    for (const q of [-20, 6])
      line(c, -44, q, 44, q + 6, 'rgba(255,255,255,.6)', 4);
  });
  mouse(c, 850, 440, {
    arrows: 'x',
    moved: [24 * Math.sin((t - 0.5) * 4.4), 0],
    size: 1.25,
  });
}
/** "Dua" as lines, and a star under it. */
const WORDS: readonly (readonly Point[])[] = (() => {
  const d: Point[] = [
      [350, 330],
      [350, 238],
    ],
    u: Point[] = [],
    a: Point[] = [];
  for (let i = 0; i <= 10; i += 1) {
    const q = -Math.PI / 2 + (i / 10) * Math.PI;
    d.push([350 + 56 * Math.cos(q), 284 + 46 * Math.sin(q)]);
  }
  u.push([440, 270]);
  for (let i = 0; i <= 8; i += 1) {
    const q = Math.PI - (i / 8) * Math.PI;
    u.push([466 + 26 * Math.cos(q), 304 + 26 * Math.sin(q)]);
  }
  u.push([492, 270], [492, 330]);
  for (let i = 0; i <= 14; i += 1) {
    const q = -0.3 - (i / 14) * Math.PI * 1.9;
    a.push([556 + 28 * Math.cos(q), 301 + 29 * Math.sin(q)]);
  }
  a.push([585, 270], [585, 330]);
  return [d, u, a];
})();
const STAR: readonly Point[] = Array.from({ length: 11 }, (_, i) => {
  const r = i % 2 ? 19 : 44,
    a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
  return [470 + r * Math.cos(a), 414 + r * Math.sin(a)] as const;
});
function drawn(
  c: C,
  list: readonly (readonly Point[])[],
  k: number,
  color: string,
): Point {
  const n = clamp(k, 0, 0.9999) * list.length,
    now = Math.floor(n);
  let end: Point = list[now]![0]!;
  list.forEach((s, i) => {
    if (i > now) return;
    const q = i < now ? 1 : n - now;
    end = curveOn(s, q);
    if (k <= 0) return;
    c.beginPath();
    c.moveTo(s[0]![0], s[0]![1]);
    for (let e = 1; e <= 24; e += 1) {
      const [x, y] = curveOn(s, (q * e) / 24);
      c.lineTo(x, y);
    }
    c.lineWidth = 12;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.strokeStyle = color;
    c.stroke();
  });
  return end;
}
/** A point on straight pieces, 0..1. */
function curveOn(s: readonly Point[], k: number): Point {
  const n = clamp(k) * (s.length - 1),
    i = Math.min(s.length - 2, Math.floor(n)),
    a = s[i]!,
    b = s[i + 1]!;
  return [lerp(a[0], b[0], n - i), lerp(a[1], b[1], n - i)];
}
function shirt(c: C, t: number): void {
  ground(c, t);
  // A friend's back, close by.
  hands(cast(looks.you), cast(SAAD));
  shape(
    c,
    [
      [196, 560],
      [214, 236],
      [292, 170],
      [404, 142],
      [536, 142],
      [648, 170],
      [726, 236],
      [744, 560],
    ],
    '#fbfaf4',
    ink.dark,
    3.5,
  );
  shape(
    c,
    [
      [196, 560],
      [214, 236],
      [262, 194],
      [290, 300],
      [276, 560],
    ],
    '#e6e3d8',
    ink.dark,
    3,
  );
  shape(
    c,
    [
      [744, 560],
      [726, 236],
      [678, 194],
      [650, 300],
      [664, 560],
    ],
    '#dcd8cc',
    ink.dark,
    3,
  );
  if (herFilm()) {
    // The scarf covers head, neck and shoulders.
    const cloth = cast(SAAD).scarf!;
    shape(
      c,
      [
        [396, 30],
        [544, 30],
        [574, 128],
        [640, 176],
        [470, 208],
        [300, 176],
        [366, 128],
      ],
      cloth,
      ink.dark,
      3,
    );
    circle(c, 470, 34, 82, cloth);
    for (const q of [-1, 1])
      line(c, 470 + q * 34, 96, 470 + q * 66, 182, shade(cloth, -0.25), 4);
  } else {
    box(c, 424, 84, 92, 76, 24, '#c48a5e', ink.dark, 3);
    box(c, 398, 132, 144, 26, 12, '#f1eee3', ink.dark, 3);
    circle(c, 470, 40, 74, '#2b2320', ink.dark, 3);
    oval(c, 392, 52, 13, 21, '#c48a5e', ink.dark, 3);
    oval(c, 548, 52, 13, 21, '#c48a5e', ink.dark, 3);
  }
  for (let i = 0; i < 3; i += 1)
    line(c, 320 + i * 150, 480, 312 + i * 156, 560, 'rgba(120,120,130,.25)', 4);
  // What others have already written.
  text(c, 'Shabash!', 586, 228, { size: 30, color: COLOURS[3] });
  circle(c, 336, 408, 17, undefined, COLOURS[1], 6);
  stain(c, 598, 410, COLOURS[2], 2.4, 5);
  const a = between(t, PEN[0][0], PEN[0][1], ease.linear),
    b = between(t, PEN[1][0], PEN[1][1], ease.linear);
  let tip = drawn(c, WORDS, a, COLOURS[0]);
  if (t > PEN[0][1]) {
    const [x, y] = drawn(c, [STAR], b, COLOURS[4]),
      k = between(t, PEN[0][1] + 0.1, PEN[1][0] - 0.05);
    tip = [lerp(tip[0], x, k), lerp(tip[1], y, k)];
  }
  const color = t > OTHER ? COLOURS[4] : COLOURS[0],
    away = between(t, 6.9, 7.3);
  at(c, tip[0] + 200 * away, tip[1] + 160 * away, { turn: 42 }, () => {
    shape(
      c,
      [
        [0, 0],
        [22, -9],
        [22, 9],
      ],
      color,
      ink.dark,
      2.4,
    );
    box(c, 20, -15, 130, 30, 7, '#fffaf0', ink.dark, 2.8);
    box(c, 20, -15, 40, 30, 7, color, ink.dark, 2.8);
    box(c, 116, -15, 34, 30, 7, color, ink.dark, 2.8);
  });
  hand(c, {
    x: tip[0] + 200 * away + 158,
    y: tip[1] + 160 * away + 142,
    size: 142,
    turn: 223,
    shape: fingers.pinch,
    sleeve: '#1aa6b4',
    arm: 3,
  });
  // The pens: F takes the next one.
  COLOURS.forEach((p, i) => {
    const on = p === color;
    circle(
      c,
      836 + (i % 2) * 50,
      200 + Math.floor(i / 2) * 50,
      on ? 20 : 14,
      p,
      on ? ink.white : ink.dark,
      on ? 5 : 2,
    );
  });
  stamp(c, 'tick', 800, 440, pop(t, 7));
}
function wipeAndWrite(c: C, t: number): void {
  if (t < CUT) wiping(c, t);
  else shirt(c, t);
  const dark = during(t, CUT - 0.2, CUT + 0.2, 0.18);
  if (dark > 0) {
    c.fillStyle = `rgba(255,250,240,${dark})`;
    c.fillRect(0, 0, 960, 540);
  }
}

// ---- 5 garlands

function garland(
  c: C,
  x: number,
  y: number,
  w: number,
  turn = 0,
  flat = 0.62,
): void {
  at(c, x, y, { turn }, () => {
    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * Math.PI * 2;
      circle(
        c,
        Math.cos(a) * w,
        Math.sin(a) * w * flat,
        w * 0.23,
        i % 2 ? '#ff9a1f' : '#ffd34d',
        '#b8640c',
        1.6,
      );
    }
  });
}
const NO = [1.5, 2.1] as const,
  YES = [4.6, 5.2] as const;
function prizes(c: C, t: number): void {
  ground(c, t);
  const wrong = NO[1] + 0.14,
    right = YES[1] + 0.14;
  // The sleeper with his pillow, the one on the phone, the one who eats.
  const sleeps = t < right + 0.7;
  const s = person(c, {
    x: 850,
    y: 486,
    h: 200,
    look: SAAD,
    t,
    turn: 150,
    mood: sleeps ? 'plain' : 'happy',
    pose: sleeps
      ? change(stand, {
          lean: 6,
          head: 44,
          side: 8,
          armR: [44, -4, 108],
          armL: [40, -4, 108],
        })
      : change(cheer, { armL: [30, 4, 90] }),
  });
  at(c, s.head[0] - 24, s.head[1] + 30, { turn: -14 }, () => {
    box(c, -36, -21, 72, 42, 16, '#f3f6ff', ink.dark, 2.6);
    line(c, -20, -6, 20, -6, '#b9c6e6', 3);
  });
  if (sleeps)
    [0, 1, 2].forEach((i) => {
      const k = loop(t * 0.6 + i / 3, 1);
      text(c, 'z', s.head[0] + 36 + 26 * k, s.head[1] - 18 - 56 * k, {
        size: 20 + 14 * k,
        color: clear(ink.dark, Math.sin(k * Math.PI)),
      });
    });
  const refuse = during(t, wrong + 0.7, wrong + 1.9, 0.2);
  const p = person(c, {
    x: 700,
    y: 470,
    h: 192,
    look: ALI,
    t: t + 1,
    turn: 150,
    mood: refuse > 0 ? 'angry' : 'plain',
    pose: change(onPhone, {
      armL: refuse > 0 ? [120, 20, 20 + 30 * Math.sin(t * 16)] : [6, 9, 18],
    }),
    inRight: (h) => box(h, -3, -9, 8, 18, 2, ink.dark),
  });
  const e = person(c, {
    x: 556,
    y: 456,
    h: 184,
    look: UMAR,
    t: t + 2,
    turn: 150,
    pose: change(stand, {
      armR: [40, 2, 88 + 20 * Math.sin(t * 4)],
      armL: [36, 4, 66],
    }),
  });
  box(c, e.left[0] - 26, e.left[1] - 14, 38, 20, 4, '#b9c2cf', ink.dark, 2.2);
  oval(c, e.left[0] - 7, e.left[1] - 15, 15, 5, '#e9a93a', ink.dark, 1.8);
  // The one who reads the names.
  const m = person(c, {
    x: 72,
    y: 440,
    h: 158,
    look: { ...looks.teacher, glasses: false },
    t,
    pose: shout,
    inRight: (h) => megaphone(h, 34),
  });
  speech(c, 'Always asleep!', m.head[0], m.head[1] - 16, {
    show: pop(t, 0.3) * (1 - between(t, 7.4, 7.6)),
    aside: 76,
    up: 38,
    size: 24,
  });
  const second = t > 3.9,
    [from, off] = second ? YES : NO,
    go = off + 0.14,
    k = through(
      t,
      [
        [from - 0.1, 0.02],
        [from + 0.3, 0.35],
        [off, 0.38],
        [go, 0.55],
        [off + 0.6, 1],
      ],
      ease.linear,
    );
  const j = person(c, {
    x: 250,
    y: 510,
    h: 246,
    look: looks.you,
    t,
    pose: t < from - 0.1 ? stand : throwOver(k),
    mood: t > right + 0.8 ? 'happy' : refuse > 0 ? 'oh' : 'plain',
  });
  hands(cast(looks.you), cast(second ? SAAD : ALI));
  const start: Point = [330, 306],
    neck = second ? s : p,
    end: Point = [neck.head[0], neck.head[1] + 34];
  if (t < go) garland(c, j.right[0] + 14, j.right[1] + 6, 26, 20);
  if (t > from && t < go) aimed(c, start, end, 120, t);
  const q = (t - go) / 0.7;
  if (q >= 0 && q < 1) {
    const [x, y] = fly(q, start, end, 120);
    garland(c, x, y, 29, t * 300);
  } else if (q >= 1 && second) garland(c, end[0], end[1] + 2, 25, 0, 0.74);
  else if (q >= 1 && !second) {
    // It comes back.
    const r = clamp((t - wrong - 1) / 0.8);
    if (r < 1) {
      const [x, y] = fly(r, end, [300, 460], 80);
      garland(c, x, y, 25, r * 320);
    }
  }
  stamp(
    c,
    'cross',
    p.head[0],
    p.head[1] - 66,
    pop(t, wrong + 0.75) * (1 - between(t, 3.7, 3.9)),
    30,
  );
  stamp(c, 'tick', s.head[0] - 10, s.head[1] - 72, pop(t, right + 0.8), 32);
  if (second && t < from) pointer(c, s.head[0], s.head[1] - 50, t);
  if (t > right + 0.8) sparkle(c, s.head[0], s.head[1] + 20, 80, t);
}

// ---- 6 photo

const START = 0.7,
  GO = [1.2, 3.5] as const,
  FLASH = 5.7,
  LEAP = 5.42;
function photo(c: C, t: number): void {
  ground(c, t);
  box(c, 300, 170, 360, 58, 6, '#fffaf0', ink.dark, 3);
  for (const x of [306, 654]) line(c, x, 170, x, 398, '#8a5a3b', 7);
  text(c, 'FAREWELL', 480, 200, { size: 40, color: COLOURS[0], weight: 800 });
  const jump = Math.sin(clamp((t - LEAP) / 0.62) * Math.PI);
  const row: readonly [number, Look, number][] = [
    [262, ALI, 0],
    [364, HAMZA, 3],
    [596, BILAL, 1],
    [698, SAAD, 4],
  ];
  row.forEach(([x, look, n]) => {
    const j = person(c, {
      x,
      y: 432 - 40 * jump * (0.7 + 0.3 * chance(n)),
      h: 178,
      look,
      t: t + n,
      turn: 90,
      mood: 'happy',
      pose: jump > 0.05 ? cheer : change(stand, { armR: [10 + n, 12, 16] }),
      noShadow: jump > 0.05,
    });
    stain(c, j.chest[0], j.chest[1] + 12, COLOURS[n]!, 1.4, n);
    stain(
      c,
      j.chest[0] + 8,
      j.chest[1] + 34,
      COLOURS[(n + 2) % 6]!,
      1.1,
      n + 7,
    );
  });
  if (t < GO[1]) {
    ring(c, 480, 434, 44, t, { color: ink.yellow });
    if (t > GO[0] - 0.2) pointer(c, 480, 330, t);
  }
  // You: from the camera into the gap, then round.
  const k = between(t, GO[0], GO[1], ease.linear),
    x = lerp(330, 480, k),
    y = lerp(524, 434, k ** 0.8),
    h = lerp(250, 180, k ** 0.8),
    there = t > GO[1];
  const me = () =>
    person(c, {
      x,
      y: y - 46 * jump,
      h,
      look: looks.you,
      t,
      turn: there ? 90 : t < GO[0] ? 330 : 292,
      mood: there ? 'happy' : 'plain',
      noShadow: jump > 0.05,
      pose: there
        ? jump > 0.05
          ? cheer
          : stand
        : t > GO[0]
          ? run(loop(t, 0.56))
          : change(stand, { armR: [70, 6, 20] }),
    });
  if (k > 0.55) me();
  // The camera on three legs, seen from behind.
  const beat =
    t > START && t < FLASH
      ? t > 4
        ? loop(t, 0.25) < 0.12
        : loop(t, 0.8) < 0.2
      : false;
  for (const q of [-46, 4, 50])
    line(c, 480, 480, 480 + q * 1.3, 560, ink.dark, 9);
  box(c, 434, 446, 92, 62, 9, '#2b2f45', ink.dark, 3);
  box(c, 446, 456, 56, 40, 4, '#9fd0ea', ink.white, 2);
  for (const q of [456, 466, 482, 490]) box(c, q, 476, 6, 14, 2, '#fbfaf4');
  circle(c, 514, 464, 6, beat ? '#ff5a3c' : '#5a2a2a', ink.white, 1.6);
  if (k <= 0.55) me();
  if (t < FLASH)
    timer(
      c,
      860,
      150,
      44,
      t < START ? 1 : 1 - between(t, START, FLASH, ease.linear),
      t > 4 ? ink.red : ink.green,
    );
  if (t > FLASH) {
    const f = 1 - between(t, FLASH, FLASH + 0.5);
    if (f > 0) {
      c.fillStyle = `rgba(255,255,255,${0.95 * f})`;
      c.fillRect(0, 0, 960, 540);
    }
    // The picture itself.
    const s = pop(t, FLASH + 0.45);
    if (s > 0)
      at(c, 480, 282, { turn: -5, size: s }, () => {
        box(c, -252, -178, 520, 384, 6, 'rgba(20,20,40,.35)');
        box(c, -260, -190, 520, 384, 6, '#fffdf6', ink.dark, 3);
        c.save();
        c.beginPath();
        c.rect(-240, -170, 480, 296);
        c.clip();
        wash(c, -240, -170, 480, 200, '#8fd0ee', '#e6f4ea');
        wash(c, -240, 30, 480, 100, '#8cc268', '#6fae58');
        [ALI, HAMZA, looks.you, BILAL, SAAD].forEach((look, i) => {
          const j = person(c, {
            x: -172 + i * 86,
            y: 66 - 14 * chance(i),
            h: 168,
            look,
            turn: 90,
            pose: cheer,
            mood: 'happy',
            noShadow: true,
          });
          if (i !== 2)
            stain(c, j.chest[0], j.chest[1] + 14, COLOURS[i]!, 1.5, i);
        });
        c.restore();
        text(c, 'The last day', 0, 158, { size: 32, color: '#4a4f6e' });
      });
    stamp(c, 'tick', 742, 446, pop(t, FLASH + 1));
  }
}

// ---- 7 the bus

function bus(c: C, x: number, y: number, t: number, way: number): void {
  shadow(c, x + 200, y + 4, 226, 14);
  box(c, x, y - 176, 410, 152, 22, '#2f8f6a', ink.dark, 3.5);
  box(c, x + 4, y - 80, 402, 22, 0, '#ffd34d', ink.dark, 2.4);
  box(c, x + 18, y - 160, 374, 66, 10, '#22304a', ink.dark, 3);
  [ALI, BILAL, SAAD, UMAR].forEach((look, i) => {
    const px = x + 67 + i * 92;
    c.save();
    c.beginPath();
    c.rect(px - 38, y - 157, 76, 60);
    c.clip();
    wash(c, px - 38, y - 157, 76, 60, '#bfe2f2', '#dff0f4');
    person(c, {
      x: px,
      y: y + 6,
      h: 170,
      look,
      t: t + i,
      turn: 100,
      mood: 'happy',
      noShadow: true,
      pose: change(wave, { armR: [150, 20 + 26 * Math.sin(t * 8 + i), 40] }),
    });
    c.restore();
    box(c, px - 38, y - 157, 76, 60, 6, undefined, ink.dark, 3);
  });
  circle(c, x + 398, y - 52, 9, '#fff2b8', ink.dark, 2.4);
  for (const q of [84, 322]) {
    circle(c, x + q, y - 22, 31, '#22252f', ink.dark, 3);
    circle(c, x + q, y - 22, 15, '#c9ced8', ink.dark, 2);
    for (let i = 0; i < 3; i += 1) {
      const a = way / 31 + (i * Math.PI) / 1.5;
      line(
        c,
        x + q,
        y - 22,
        x + q + Math.cos(a) * 14,
        y - 22 + Math.sin(a) * 14,
        ink.dark,
        3,
      );
    }
  }
}
const WAVES = [0.7, 5.2] as const;
function goodbye(c: C, t: number): void {
  ground(c, t, { hour: 'evening' });
  wash(c, 0, 408, 960, 62, '#6a6672', '#59565f');
  for (let i = 0; i < 9; i += 1)
    box(c, i * 120 + 10, 436, 62, 6, 2, 'rgba(255,250,230,.6)');
  const go = between(t, 1.8, 6.6, ease.in) * 720;
  bus(c, 330 + go, 452, t, go);
  if (go > 4)
    for (let i = 0; i < 3; i += 1)
      circle(
        c,
        316 + go - 26 * i - 20 * loop(t, 0.5),
        432 - 8 * i,
        9 + 5 * i,
        'rgba(230,230,236,.35)',
      );
  const on = during(t, WAVES[0], WAVES[1], 0.3),
    side = Math.sin((t - WAVES[0]) * 5.4);
  person(c, {
    x: 178,
    y: 522,
    h: 262,
    look: looks.you,
    t,
    turn: 300,
    pose: change(stand, {
      armR: [10 + 146 * on, 14 + 22 * side * on, 16 + 24 * on],
    }),
    mood: 'happy',
  });
  mouse(c, 776, 112, { arrows: 'x', moved: [28 * side * on, 0], size: 0.95 });
  shoutOut(
    c,
    'Khuda hafiz!',
    390,
    130,
    pop(t, 4.9) * (1 - between(t, 7.4, 7.6)),
    ink.yellow,
    62,
  );
  if (t > 5) confetti(c, t, 5);
}

const tap = (a: number) => [a, a + 0.18] as const;
const tutorial: Tutorial = {
  id: 'farewell',
  theme: { back: '#5b2a63', main: '#e5308a', accent: '#ffd34d' },
  steps: [
    {
      title: 'Throw the colour',
      text: 'Hold the button, aim, let go. The longer you hold, the farther it flies. Three hits for every friend, then eggs in the same way.',
      seconds: 7.4,
      keys: [
        { key: 'Mouse', down: [[TWO[0] - 0.4, TWO[0]]] },
        { key: 'Hold left mouse', down: [ONE, TWO] },
      ],
      draw: throwing,
    },
    {
      title: 'Arm up? Duck or run!',
      text: 'A friend lifts an arm before every throw. Hold F to duck, or run aside. You can throw only when you stand up again.',
      seconds: 7,
      keys: [
        { key: 'Hold F', down: [DUCK] },
        { key: 'WASD', down: [SIDE] },
      ],
      draw: ducking,
    },
    {
      title: 'The cake surprise',
      text: 'Walk up behind your friend with W during the talk. Stop when the head turns. When you are close, hold the button and let go: smash!',
      seconds: 8.2,
      keys: [
        { key: 'W', down: [SIDEWAYS, AGAIN] },
        { key: 'Hold left mouse', down: [CAKE] },
      ],
      draw: smashing,
    },
    {
      title: 'Wipe, then sign',
      text: 'Cream in your eyes? Move the mouse. Then hold the button and write on the shirt. F: next colour. E: done.',
      seconds: 8,
      keys: [
        { key: 'Mouse', down: [[0.5, 2.8]] },
        { key: 'Hold left mouse', down: PEN },
        { key: 'F', down: [tap(OTHER)] },
      ],
      draw: wipeAndWrite,
    },
    {
      title: 'Who gets the garland?',
      text: 'Listen to the prize and find the friend it fits. Throw the garland over that head. The wrong one gives it back: try again.',
      seconds: 8,
      keys: [{ key: 'Hold left mouse', down: [NO, YES] }],
      draw: prizes,
    },
    {
      title: 'Into the photo',
      text: 'E starts the timer. Run into the gap. Fast beeps? Jump!',
      seconds: 8.6,
      keys: [
        { key: 'E', down: [tap(START)] },
        { key: 'W + Shift', down: [GO] },
        { key: 'Space', down: [tap(LEAP)] },
      ],
      draw: photo,
    },
    {
      title: 'The last bus',
      text: 'Move the mouse from side to side and wave until the bus is gone. This is the end of the day.',
      seconds: 7.8,
      keys: [{ key: 'Mouse', down: [WAVES] }],
      draw: goodbye,
    },
  ],
};
export default tutorial;
