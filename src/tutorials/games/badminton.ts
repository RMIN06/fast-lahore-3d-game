import {
  at,
  ball,
  between,
  box,
  building,
  burst,
  camera,
  change,
  cheer,
  circle,
  clamp,
  clear,
  confetti,
  during,
  ease,
  forehand,
  hills,
  ink,
  lerp,
  line,
  looks,
  mouse,
  oval,
  person,
  pointer,
  pop,
  racket,
  ready,
  run,
  sad,
  shape,
  sit,
  sky,
  smash,
  stamp,
  stand,
  steps,
  team,
  text,
  through,
  trail,
  tree,
  wide,
} from '../kit';
import type { C, Camera, Look, Mood, Point, Pose, Spot } from '../kit';
import type { Tutorial } from '../types';

// Badminton: over the net and onto their floor. One click in the green, a ring
// to aim with, three strokes. Everything on the lower edge looks as in the
// match (src/minigames/sports/duel.ts, racket.css); the green parts of the bar
// and the names of the strokes are those of badminton/game.ts.
//
// Metres: x to the right as you see it, y up, z towards you; you play at +z.
// The table tennis film uses the signs of this file as well.

export const US: Look = team('#2a6fbd', { number: '7', bottom: '#1b2233' });
const THEM: Look = team('#d0492f', { number: '9', bottom: '#1d2027' });
const RED = '#c8452e';

// ---------------------------------------------------------------- the signs of the match

/** The strip along the lower edge: your score, their score, what one plays to. */
export function strip(
  c: C,
  how: {
    you: number;
    them: number;
    name: string;
    color: string;
    middle: string;
    serves?: 'you' | 'them';
    /** 0..1: your number jumps. */
    bump?: number;
  },
): void {
  const { you, them, name, color, middle, serves, bump = 0 } = how;
  const y = 507,
    h = 38;
  const plate = (from: number, to: number, fill: string) =>
    shape(
      c,
      [
        [from + 6, y - h / 2],
        [to + 6, y - h / 2],
        [to - 6, y + h / 2],
        [from - 6, y + h / 2],
      ],
      fill,
    );
  c.save();
  c.shadowColor = 'rgba(12,16,44,.5)';
  c.shadowBlur = 12;
  plate(170, 790, '#f8f7f1');
  c.restore();
  plate(170, 256, '#1f5fa8');
  plate(410, 550, '#ffd23f');
  plate(704, 790, color);
  text(c, String(you), 213, y + 1 - bump * 9, {
    size: 29 + bump * 8,
    color: ink.white,
  });
  text(c, String(them), 747, y + 1, { size: 29, color: ink.white });
  text(c, 'You', 296, y, { size: 20 });
  text(c, name, 660, y, { size: 20 });
  if (serves) circle(c, serves === 'you' ? 330 : 604, y, 5, '#a91f2c');
  text(c, middle, 480, y + 1, { size: 23 });
}

/** The bar one looks at: `needle` 0..1, the right moment is at 0.78. */
export const MOMENT = 0.78;
export function courtBar(
  c: C,
  how: {
    needle: number;
    kind: 'shuttle' | 'pingpong';
    /** 1 at a hit in the green. */
    hit?: number;
    show?: number;
    /** Half the widths of the yellow and the green. */
    fair?: number;
    green?: number;
  },
): void {
  const { needle, kind, hit = 0, show = 1, fair = 0.165, green = 0.065 } = how;
  if (show <= 0) return;
  const w = 520,
    h = 26,
    left = -w / 2;
  at(c, 480, 456, { size: show }, () => {
    box(c, left - 5, -h / 2 - 1, w + 10, h + 8, 17, 'rgba(12,16,44,.35)');
    box(c, left - 4, -h / 2 - 4, w + 8, h + 8, 17, ink.white);
    c.save();
    c.beginPath();
    c.roundRect(left, -h / 2, w, h, 13);
    c.clip();
    c.fillStyle = kind === 'shuttle' ? '#1f6f74' : '#1d4f9a';
    c.fillRect(left, -h / 2, w, h);
    c.fillStyle = '#ffd23f';
    c.fillRect(left + (MOMENT - fair) * w, -h / 2, fair * 2 * w, h);
    c.fillStyle = hit > 0 ? '#5fe08d' : '#27a05a';
    c.fillRect(left + (MOMENT - green) * w, -h / 2, green * 2 * w, h);
    c.restore();
    text(c, 'Early', left + 38, 1, { size: 18, color: ink.white });
    text(c, 'Late', w / 2 - 28, 1, {
      size: 18,
      color: ink.white,
      edge: ink.dark,
    });
    const x = left + clamp(needle) * w;
    if (hit > 0)
      circle(c, x, 0, 20 + 26 * hit, clear('#5fe08d', 0.5 * (1 - hit)));
    if (kind === 'pingpong') ball(c, 'pingpong', x, 0, 19);
    else {
      // The shuttle from behind: feathers round the cork.
      circle(c, x, 0, 20, '#fffdf6', ink.dark, 2.5);
      for (let i = 0; i < 12; i += 1) {
        const a = (i / 12) * Math.PI * 2;
        line(
          c,
          x + Math.cos(a) * 8,
          Math.sin(a) * 8,
          x + Math.cos(a) * 18,
          Math.sin(a) * 18,
          '#aeb6c8',
          1.8,
        );
      }
      circle(c, x, 0, 7, '#c9a877', ink.dark, 1.8);
    }
  });
}

/** The three strokes over the bar; the green one is clever now. */
export function choices(
  c: C,
  list: readonly {
    key: 'left' | 'right' | 'Space' | 'S';
    word: string;
    tip?: boolean;
    down?: number;
  }[],
  how: { y?: number; size?: number; show?: number } = {},
): void {
  const { y = 412, size = 1, show = 1 } = how;
  if (show <= 0) return;
  const cap = (key: string) =>
    key === 'left' || key === 'right' ? 20 : wide(c, key, 17) + 16;
  const widths = list.map((k) => cap(k.key) + wide(c, k.word, 21) + 32);
  const all = widths.reduce((a, b) => a + b, 0) + (list.length - 1) * 12;
  at(c, 480, y, { size: size * show }, () => {
    let x = -all / 2;
    list.forEach((k, i) => {
      const w = widths[i]!,
        { down = 0 } = k;
      box(
        c,
        x,
        -19,
        w,
        38,
        8,
        k.tip ? '#15803f' : 'rgba(16,26,51,.72)',
        k.tip ? ink.white : undefined,
        2.5,
      );
      const n = cap(k.key),
        mid = x + 9 + n / 2;
      if (k.key === 'left' || k.key === 'right')
        mouse(c, mid, 0, {
          size: 0.35 - 0.03 * down,
          [k.key]: 1,
          color: down > 0.5 ? '#ff8a3c' : '#f2b01e',
        });
      else {
        box(
          c,
          mid - n / 2,
          -13 + down * 2,
          n,
          26,
          5,
          down > 0.5 ? '#ffc94a' : ink.white,
        );
        text(c, k.key, mid, 1 + down * 2, { size: 17 });
      }
      text(c, k.word, x + 17 + n, 1, {
        size: 21,
        color: ink.white,
        align: 'left',
      });
      x += w + 12;
    });
  });
}

/** What the match says over the bar: "Perfect!", "Your serve". */
export function word(
  c: C,
  words: string,
  show: number,
  y = 412,
  color: string = ink.white,
): void {
  if (show <= 0) return;
  at(c, 480, y, { size: show }, () =>
    text(c, words, 0, 0, { size: 32, color, edge: ink.dark }),
  );
}
/** The big slanted sign of a great moment. */
export function banner(
  c: C,
  words: string,
  show: number,
  color = '#1f5fa8',
  y = 92,
): void {
  if (show <= 0) return;
  const w = wide(c, words, 58) / 2 + 40;
  at(c, 480 - (1 - Math.min(1, show)) * 420, y, {}, () => {
    c.globalAlpha *= Math.min(1, show * 1.4);
    const plate = (dy: number, fill: string) =>
      shape(
        c,
        [
          [-w + 12, -43 + dy],
          [w + 12, -43 + dy],
          [w - 12, 43 + dy],
          [-w - 12, 43 + dy],
        ],
        fill,
      );
    plate(7, 'rgba(12,16,44,.35)');
    plate(0, color);
    text(c, words, 0, 2, { size: 58, color: ink.white });
  });
}

// ---------------------------------------------------------------- people with a racket

export interface Player {
  at: readonly [x: number, z: number];
  look: Look;
  /** 0 looks right, 90 at us, 180 left, 270 shows the back. */
  turn: number;
  pose: Pose;
  mood?: Mood | undefined;
  kind?: 'badminton' | 'tabletennis';
  /** Colour of the racket. */
  color: string;
  /** Holds it in the other hand, ready to serve; `free`: it has left the hand. */
  serves?: {
    ball: 'shuttle' | 'pingpong';
    free: boolean;
    hand: [number, number];
  };
}
/** Draws one and says where the middle of the strings is on the stage. */
export function player(c: C, cam: Camera, t: number, p: Player): Point {
  const [x, z] = p.at,
    kind = p.kind ?? 'badminton',
    h = 1.76 * cam.px(x, 0, z),
    [px, py] = cam.at(x, 0, z);
  const long = h * (kind === 'badminton' ? 0.37 : 0.17),
    mid = long * (kind === 'badminton' ? 0.8 : 0.62);
  const base = c.getTransform();
  let tip: Point = [px, py];
  const place = (g: C, x: number, y: number): [number, number] => {
    const m = g.getTransform();
    const dx = m.a * x + m.c * y + m.e - base.e,
      dy = m.b * x + m.d * y + m.f - base.f,
      det = base.a * base.d - base.b * base.c;
    return [
      (dx * base.d - dy * base.c) / det,
      (dy * base.a - dx * base.b) / det,
    ];
  };
  const { serves } = p;
  person(c, {
    x: px,
    y: py,
    h,
    look: p.look,
    turn: p.turn,
    pose: p.pose,
    t,
    ...(p.mood ? { mood: p.mood } : {}),
    inRight: (g) => {
      racket(g, long, kind, p.color);
      tip = place(g, mid, 0);
    },
    ...(serves
      ? {
          inLeft: (g: C) => {
            const r = serves.ball === 'shuttle' ? 13 : 10;
            serves.hand = place(g, r * 0.9, 0);
            if (!serves.free)
              ball(
                g,
                serves.ball,
                r * 0.9,
                0,
                r,
                serves.ball === 'shuttle' ? 0.5 : 0,
              );
          },
        }
      : {}),
  });
  return tip;
}

type Stop = readonly [at: number, x: number, z: number];
/** Runs from place to place; the feet fit the way. */
export function runner(
  t: number,
  stops: readonly Stop[],
  h: number,
  px: number,
) {
  const pick = (i: 1 | 2) =>
    through(
      t,
      stops.map((s) => [s[0], s[i]] as const),
      ease.linear,
    );
  let way = 0,
    moves = false;
  for (let i = 1; i < stops.length; i += 1) {
    const a = stops[i - 1]!,
      b = stops[i]!;
    if (t <= a[0]) break;
    const far = Math.hypot(b[1] - a[1], b[2] - a[2]);
    way += far * clamp((t - a[0]) / (b[0] - a[0]));
    moves = far > 0.05 && t < b[0];
  }
  return {
    at: [pick(1), pick(2)] as const,
    pose: moves ? run(steps(way * px, h, 'run')) : ready,
    moves,
  };
}
/** The stroke that meets the ball at `hit`; before and after it `other`. */
export function stroke(
  t: number,
  hit: number,
  act: (k: number) => Pose,
  other: Pose,
  seconds = 0.9,
): Pose {
  const k = (t - hit) / seconds + 0.5;
  return k <= 0 || k >= 1 ? other : act(k);
}

// ---------------------------------------------------------------- the flight

export interface Leg {
  from: number;
  to: number;
  a: Spot;
  b: Spot;
  /** Above the straight line, in the middle (m). */
  high: number;
  /** A shuttle slows down on its way; a ball does not. */
  slows?: number;
}
export function flight(legs: readonly Leg[], t: number): Spot {
  let leg = legs[0]!;
  for (const l of legs) if (t >= l.from) leg = l;
  const k = clamp((t - leg.from) / (leg.to - leg.from)),
    u = 1 - (1 - k) ** (leg.slows ?? 1.35);
  return [
    lerp(leg.a[0], leg.b[0], u),
    lerp(leg.a[1], leg.b[1], u) + 4 * leg.high * u * (1 - u),
    lerp(leg.a[2], leg.b[2], u),
  ];
}
/** Over the net to him, just before he hits it. */
const coming = (when: number, b: Spot): Leg => ({
  from: when - 0.55,
  to: when,
  a: [b[0] + 0.1, b[1] + 1.1, 0.4],
  b,
  high: 0.35,
});
/** The shuttle (or ball) with its shadow and its trail. */
export function flies(
  c: C,
  cam: Camera,
  t: number,
  legs: readonly Leg[],
  how: {
    kind?: 'shuttle' | 'pingpong';
    /** Meets the racket exactly: when, and where it is now. */
    meets?: readonly (readonly [at: number, tip: Point])[];
    size?: number;
    /** Height of what is under it. */
    ground?: (p: Spot) => number;
    calm?: boolean;
  } = {},
): Point {
  const { kind = 'shuttle', meets = [], size = 1, ground } = how;
  const where = (s: number): Point => {
    const p = cam.at(...flight(legs, s));
    let [x, y] = p;
    for (const [when, tip] of meets) {
      const k = clamp(1 - Math.abs(s - when) / 0.13) ** 2;
      x = lerp(x, tip[0], k);
      y = lerp(y, tip[1], k);
    }
    return [x, y];
  };
  // It comes into the picture softly, on its way.
  const start = legs[0]!.from;
  const seen = start > 0 ? between(t, start, start + 0.15) : 1;
  if (seen <= 0) return where(t);
  c.save();
  c.globalAlpha *= seen;
  const p = flight(legs, t),
    px = cam.px(...p),
    last = legs[legs.length - 1]!;
  const r = Math.max(kind === 'shuttle' ? 6.5 : 5, 0.085 * px * size);
  const g = ground?.(p) ?? 0,
    [sx, sy] = cam.at(p[0], g, p[2]);
  oval(c, sx, sy, r * 1.3, r * 0.42, 'rgba(16,20,48,.28)');
  const flying = t < last.to && t > legs[0]!.from;
  if (flying && !how.calm) trail(c, where, t, r * 0.8, ink.white, 0.2);
  const [x, y] = where(t),
    [nx, ny] = where(t + 0.02),
    [bx, by] = where(t - 0.02);
  const angle =
    nx === bx && ny === by ? 0.18 : Math.atan2(ny - by, nx - bx) / Math.PI / 2;
  ball(c, kind, x, y, r, kind === 'shuttle' ? angle : 0);
  c.restore();
  return [x, y];
}

// ---------------------------------------------------------------- the court

const NET = 1.53,
  HALF = 3.05,
  LONG = 6.7;
const rect = (x: number, z: number): Spot[] => [
  [-x, 0, -z],
  [x, 0, -z],
  [x, 0, z],
  [-x, 0, z],
];
/** `side`, `back`: how far the paving goes; behind it stand the buildings. */
function ground(c: C, cam: Camera, side: number, back: number) {
  cam.fill(
    c,
    [
      [-side, 0, -back],
      [60, 0, -back],
      [60, 0, 60],
      [-side, 0, 60],
    ],
    '#cdc4b2',
  );
  cam.fill(c, rect(HALF + 1.1, LONG + 1.2), '#4d7fcb');
  cam.fill(c, rect(HALF, LONG), '#2c8270');
  cam.fill(
    c,
    [
      [-HALF, 0, -LONG],
      [HALF, 0, -LONG],
      [HALF, 0, 0],
      [-HALF, 0, 0],
    ],
    '#338d79',
  );
  const white = '#f6f4ea';
  for (const s of [-1, 1]) {
    cam.stripe(c, [-HALF, 0, s * LONG], [HALF, 0, s * LONG], white, 0.05);
    cam.stripe(c, [s * HALF, 0, -LONG], [s * HALF, 0, LONG], white, 0.05);
    cam.stripe(c, [s * 2.59, 0, -LONG], [s * 2.59, 0, LONG], white, 0.05);
    cam.stripe(c, [-HALF, 0, s * 1.98], [HALF, 0, s * 1.98], white, 0.05);
    cam.stripe(c, [0, 0, s * 1.98], [0, 0, s * LONG], white, 0.05);
  }
}
/** The net with its green tape; `knock` 0..1 bulges it at x. */
function net(c: C, cam: Camera, knock = 0, kx = 0) {
  const low = NET - 0.78,
    w = HALF + 0.15;
  const p = (x: number, y: number) =>
    cam.at(
      x,
      y,
      -0.34 *
        knock *
        Math.exp(-(((x - kx) / 0.6) ** 2)) *
        (y < NET - 0.02 ? 1 : 0.3),
    );
  c.save();
  c.lineCap = c.lineJoin = 'round';
  c.strokeStyle = 'rgba(28,34,60,.5)';
  c.lineWidth = 1.1;
  c.beginPath();
  for (let i = 0; i <= 34; i += 1) {
    const x = -w + (i / 34) * 2 * w;
    c.moveTo(...p(x, low));
    c.lineTo(...p(x, NET - 0.35));
    c.lineTo(...p(x, NET));
  }
  for (let j = 0; j <= 6; j += 1) {
    const y = low + ((NET - low) * j) / 6;
    for (let i = 0; i <= 24; i += 1) {
      const q = p(-w + (i / 24) * 2 * w, y);
      if (i) c.lineTo(...q);
      else c.moveTo(...q);
    }
  }
  c.stroke();
  for (const s of [-1, 1]) {
    const [a, b] = [cam.at(s * w, 0, 0), cam.at(s * w, NET, 0)],
      k = cam.px(s * w, 1, 0);
    line(c, ...a, ...b, ink.dark, Math.max(5, 0.08 * k));
    line(c, ...a, ...b, '#3f6fc4', Math.max(2.5, 0.05 * k));
  }
  const tape = (color: string, more: number) => {
    c.beginPath();
    for (let i = 0; i <= 24; i += 1) {
      const q = p(-w + (i / 24) * 2 * w, NET);
      if (i) c.lineTo(...q);
      else c.moveTo(...q);
    }
    c.lineWidth = Math.max(5, 0.075 * cam.px(0, NET, 0)) + more;
    c.strokeStyle = color;
    c.stroke();
  };
  tape(ink.dark, 3);
  tape('#178a43', 0);
  c.restore();
}
/** A green bench with people who watch; x, y is the ground under its middle. */
function bench(
  c: C,
  x: number,
  y: number,
  k: number,
  t: number,
  who: readonly Look[],
) {
  const w = 1.5 * k,
    seat = y - 0.44 * k;
  const plank = (py: number, h: number) =>
    box(c, x - w / 2, py, w, h, h * 0.3, '#2f8f5f', ink.dark, 1.6);
  for (const s of [-0.4, 0.4])
    line(
      c,
      x + s * w,
      y,
      x + s * w,
      y - 0.85 * k,
      ink.dark,
      Math.max(3, 0.06 * k),
    );
  plank(seat - 0.42 * k, 0.12 * k);
  plank(seat - 0.24 * k, 0.12 * k);
  plank(seat, 0.1 * k);
  who.forEach((look, i) =>
    person(c, {
      x: x + (i - (who.length - 1) / 2) * 0.72 * k,
      y,
      h: 1.68 * k,
      hip: [x + (i - (who.length - 1) / 2) * 0.72 * k, seat - 0.06 * k],
      look,
      pose: sit,
      turn: 90,
      t: t + i * 1.3,
      mood: 'happy',
    }),
  );
}

/** Beside the court, as from the bench: you at the left, he at the right. */
const SIDE = camera([12.6, 2.5, 0], [0, 1.62, 0], 45);
function fromTheSide(c: C, t: number) {
  const far = SIDE.at(-11, 0, 0)[1] + 1;
  sky(c, 'day', t, far);
  hills(c, far, '#93bfa3', 5, 40);
  building(c, 30, far, 270, 110, { floors: 2, bays: 6 });
  tree(c, 350, far, 92, { t });
  tree(c, 615, far, 104, { t });
  building(c, 690, far, 300, 92, { floors: 2, bays: 7 });
  ground(c, SIDE, 11, 60);
  const k = SIDE.px(-6, 0, 0);
  const spot = (z: number) => SIDE.at(-6, 0, z);
  bench(c, ...spot(2.35), k, t, [looks.girlTwo, looks.girl]);
  bench(c, ...spot(-2.35), k, t, [looks.boyTwo, looks.boyThree]);
}
/** As in the match: behind you. */
const BEHIND = camera([0.85, 3.15, 11], [0.1, 0.3, -1.4], 48);
function fromBehind(c: C, t: number) {
  const far = BEHIND.at(0, 0, -15)[1] + 1;
  sky(c, 'day', t, far);
  hills(c, far, '#93bfa3', 5, 30);
  building(c, -30, far, 300, 84, { floors: 2, bays: 7 });
  tree(c, 330, far, 74, { t });
  building(c, 640, far, 360, 96, { floors: 2, bays: 8 });
  ground(c, BEHIND, 60, 15);
  const put = (x: number, z: number, who: readonly Look[]) =>
    bench(c, ...BEHIND.at(x, 0, z), BEHIND.px(x, 0, z), t, who);
  put(-4.9, -7.2, [looks.boyThree, looks.boyTwo]);
  put(4.7, -7.2, [looks.girl, looks.girlThree]);
}
/** The yellow ring of your aim lies on his half. */
function target(c: C, cam: Camera, x: number, t: number, z = -4.2, r = 0.42) {
  const [px, py] = cam.at(x, 0, z),
    k = cam.px(x, 0, z) * (1 + 0.06 * Math.sin(t * 6));
  const flat = 0.36;
  for (const [color, w] of [
    [ink.dark, 9],
    ['#ffd23f', 5.5],
  ] as const) {
    c.beginPath();
    c.ellipse(px, py, r * k, r * k * flat, 0, 0, Math.PI * 2);
    c.strokeStyle = color;
    c.lineWidth = w;
    c.stroke();
  }
}

/** Arm out to the side, as one sees it from behind. */
const wideHit = (k: number): Pose => {
  const p = forehand(k);
  const out = during(k, 0.12, 0.88, 0.3);
  return change(p, {
    armR: [p.armR[0], lerp(p.armR[1], 62, out), p.armR[2] * (1 - 0.6 * out)],
  });
};

const SCORE = { name: 'Zayan', color: RED } as const;

// ---- 1

function aimOfIt(c: C, t: number) {
  fromTheSide(c, t);
  const legs: readonly Leg[] = [
    {
      from: -0.3,
      to: 1.1,
      a: [0.3, 2.3, -3.6],
      b: [0.3, 1.45, 2.85],
      high: 1.5,
    },
    {
      from: 1.1,
      to: 2.4,
      a: [0.3, 1.45, 2.85],
      b: [-0.2, 1.45, -2.75],
      high: 1.6,
    },
    {
      from: 2.4,
      to: 3.6,
      a: [-0.2, 1.45, -2.75],
      b: [0.3, 2.5, 3.2],
      high: 0.9,
    },
    { from: 3.6, to: 4.7, a: [0.3, 2.5, 3.2], b: [0, 0.06, -4.85], high: 0.55 },
  ];
  const k = SIDE.px(0, 0, 0),
    h = 1.76 * k;
  const me = runner(
    t,
    [
      [0, 0.2, 4.1],
      [0.75, 0.2, 3.55],
      [2.5, 0.2, 3.55],
      [3.05, 0.2, 3.35],
    ],
    h,
    k,
  );
  const he = runner(
    t,
    [
      [1.2, -0.3, -4],
      [1.95, -0.3, -3.45],
      [3.65, -0.3, -3.45],
      [4.5, -0.3, -3.95],
    ],
    h,
    k,
  );
  const over = t > 4.75;
  const hisTip = player(c, SIDE, t, {
    at: he.at,
    look: THEM,
    turn: he.moves && t > 3 ? 0 : 180,
    color: RED,
    pose: over ? sad : stroke(t, 2.4, forehand, he.pose),
    mood: over ? 'sad' : 'plain',
  });
  net(c, SIDE);
  const myTip = player(c, SIDE, t, {
    at: me.at,
    look: US,
    turn: over ? 40 : 0,
    color: '#1f4f8a',
    pose: over
      ? cheer
      : t < 2.6
        ? stroke(t, 1.1, forehand, me.pose)
        : stroke(t, 3.6, smash, me.pose),
    mood: over ? 'happy' : 'plain',
  });
  flies(c, SIDE, t, legs, {
    meets: [
      [1.1, myTip],
      [2.4, hisTip],
      [3.6, myTip],
    ],
  });
  if (t < 3.4) {
    const [x, y] = SIDE.at(me.at[0], 1.98, me.at[1]);
    pointer(c, x, y, t, ink.yellow, 0.9 * (1 - between(t, 3.1, 3.35)));
  }
  const [lx, ly] = SIDE.at(0, 0, -4.85);
  burst(c, lx, ly, between(t, 4.7, 5.1), 40);
  if (over) {
    pointer(c, lx, ly - 22, t, ink.yellow, pop(t, 4.9));
    confetti(c, t, 4.9);
  }
  banner(c, 'Your point', between(t, 4.85, 5.15));
  strip(c, {
    ...SCORE,
    you: over ? 1 : 0,
    them: 0,
    middle: 'To 7',
    serves: 'you',
    bump: during(t, 4.8, 5.3),
  });
}

// ---- 2

const CLICK = 2.25,
  EARLY = 5.55;
function timing(c: C, t: number) {
  fromBehind(c, t);
  const HIT = CLICK + 0.15,
    LATE = 6.1;
  const legs: readonly Leg[] = [
    coming(0.5, [0.35, 2.2, -4.2]),
    {
      from: 0.5,
      to: HIT,
      a: [0.35, 2.2, -4.2],
      b: [0.45, 1.3, 3.7],
      high: 1.4,
    },
    { from: HIT, to: 4, a: [0.45, 1.3, 3.7], b: [0.3, 2.1, -4], high: 1.25 },
    { from: 4, to: LATE, a: [0.3, 2.1, -4], b: [0.45, 1.3, 3.7], high: 1.4 },
    {
      from: LATE,
      to: 6.5,
      a: [0.45, 1.3, 3.7],
      b: [0.35, 1.2, 0.08],
      high: 0.04,
    },
    {
      from: 6.5,
      to: 7.1,
      a: [0.35, 1.2, 0.08],
      b: [0.35, 0.05, 0.4],
      high: 0.02,
    },
  ];
  const hisTip = player(c, BEHIND, t, {
    at: [0.25, -4.6],
    look: THEM,
    turn: 100,
    color: RED,
    pose:
      t > 7
        ? cheer
        : t < 2.4
          ? stroke(t, 0.5, smash, ready)
          : stroke(t, 4, smash, ready),
  });
  const done = t > LATE;
  const fly = (meets: readonly (readonly [number, Point])[]) =>
    flies(c, BEHIND, t, legs, { meets, size: 1.15 });
  const near = (t > 1.6 && t < 3.1) || (t > 5.2 && t < 7.2);
  if (!near)
    fly([
      [0.5, hisTip],
      [4, hisTip],
    ]);
  net(c, BEHIND, during(t, 6.42, 6.95, 0.2), 0.35);
  const myTip = player(c, BEHIND, t, {
    at: [-0.35, 3.9],
    look: US,
    turn: 285,
    color: '#1f4f8a',
    pose:
      t > 7.1
        ? sad
        : t < 4
          ? stroke(t, HIT, wideHit, ready)
          : stroke(t, LATE, wideHit, ready),
  });
  if (near)
    fly([
      [HIT, myTip],
      [LATE, myTip],
    ]);
  if (t < HIT) {
    courtBar(c, {
      kind: 'shuttle',
      needle: t < CLICK ? MOMENT * clamp((t - 0.5) / (CLICK - 0.5)) : MOMENT,
      hit: between(t, CLICK, CLICK + 0.4, ease.linear),
      show: pop(t, 0.5, 0.2),
    });
  } else if (t > 4 && t < 7.4) {
    const full = (LATE - 0.15 - 4) / MOMENT;
    courtBar(c, {
      kind: 'shuttle',
      needle: (Math.min(t, EARLY) - 4) / full,
      show: 1,
    });
  }
  word(c, 'Perfect!', pop(t, HIT) * (1 - between(t, 3.6, 3.8)), 440, '#8ff0ae');
  word(
    c,
    'Too early',
    pop(t, EARLY) * (1 - between(t, 7.8, 8)),
    410,
    '#ffd9a0',
  );
  stamp(c, 'tick', 700, 400, pop(t, HIT + 0.1) * (1 - between(t, 3.6, 3.8)));
  stamp(c, 'cross', 700, 400, pop(t, 6.5));
  strip(c, {
    ...SCORE,
    you: 1,
    them: t > 7.2 ? 1 : 0,
    middle: done ? 'Rally 3' : 'Rally 2',
    serves: 'you',
  });
}

// ---- 3

function aiming(c: C, t: number) {
  fromBehind(c, t);
  const CLICKS = 3,
    HIT = 3.15,
    DOWN = 4.6;
  const x = through(t, [
    [0.7, 0],
    [1.3, -0.9],
    [2.3, 1.9],
  ]);
  const legs: readonly Leg[] = [
    coming(1.4, [-1.2, 2.2, -4]),
    { from: 1.4, to: HIT, a: [-1.2, 2.2, -4], b: [0.55, 1.3, 3.7], high: 1.3 },
    {
      from: HIT,
      to: DOWN,
      a: [0.55, 1.3, 3.7],
      b: [1.9, 0.05, -4.2],
      high: 1.7,
    },
  ];
  if (t < 5.6) target(c, BEHIND, x, t);
  const k = BEHIND.px(0, 0, -4.6),
    he = runner(
      t,
      [
        [HIT + 0.3, -1.5, -4.4],
        [DOWN + 0.05, 0.3, -4.5],
      ],
      1.76 * k,
      k,
    );
  const late = t > DOWN + 0.1;
  const hisTip = player(c, BEHIND, t, {
    at: he.at,
    look: THEM,
    turn: he.moves ? 20 : 95,
    color: RED,
    pose: late ? sad : stroke(t, 1.4, smash, he.pose),
    mood: late ? 'sad' : 'plain',
  });
  const near = t > 2.5 && t < 3.8;
  const fly = (meets: readonly (readonly [number, Point])[]) =>
    flies(c, BEHIND, t, legs, { meets, size: 1.15 });
  if (!near) fly([[1.4, hisTip]]);
  net(c, BEHIND);
  const myTip = player(c, BEHIND, t, {
    at: [-0.35, 3.9],
    look: US,
    turn: 285,
    color: '#1f4f8a',
    pose: t > 5 ? cheer : stroke(t, HIT, wideHit, ready),
  });
  if (near) fly([[HIT, myTip]]);
  const [rx, ry] = BEHIND.at(1.9, 0, -4.2);
  burst(c, rx, ry, between(t, DOWN, DOWN + 0.4), 44);
  stamp(c, 'tick', rx + 6, ry - 64, pop(t, DOWN + 0.1), 30);
  // The hand on the mouse moves the ring.
  if (t < 2.7)
    mouse(c, 838, 330, {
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
  if (t > 1.4 && t < 3.5)
    courtBar(c, {
      kind: 'shuttle',
      needle: MOMENT * clamp((t - 1.4) / (CLICKS - 1.4)),
      hit: between(t, CLICKS, CLICKS + 0.4, ease.linear),
    });
  banner(c, 'Your point', between(t, DOWN + 0.35, DOWN + 0.65), undefined, 62);
  strip(c, {
    ...SCORE,
    you: late ? 3 : 2,
    them: 1,
    middle: 'Rally 4',
    serves: 'you',
    bump: during(t, DOWN + 0.2, DOWN + 0.7),
  });
}

// ---- 4

const SMASHED = 2,
  LOW = 5.9;
function smashing(c: C, t: number) {
  fromTheSide(c, t);
  const first = t < 3.95;
  const legs: readonly Leg[] = first
    ? [
        coming(0.4, [0, 1.4, -3.6]),
        {
          from: 0.4,
          to: 2.15,
          a: [0, 1.4, -3.6],
          b: [0.3, 2.75, 3.15],
          high: 1.25,
        },
        {
          from: 2.15,
          to: 2.65,
          a: [0.3, 2.75, 3.15],
          b: [0, 0.06, -3.1],
          high: 0.05,
          slows: 1.1,
        },
      ]
    : [
        coming(4.4, [0, 1.4, -2.6]),
        {
          from: 4.4,
          to: LOW + 0.15,
          a: [0, 1.4, -2.6],
          b: [0.3, 0.6, 1.55],
          high: 0.55,
        },
        {
          from: LOW + 0.15,
          to: 6.4,
          a: [0.3, 0.6, 1.55],
          b: [0.2, 1, 0.07],
          high: 0.02,
        },
        {
          from: 6.4,
          to: 6.95,
          a: [0.2, 1, 0.07],
          b: [0.2, 0.06, 0.45],
          high: 0.02,
        },
      ];
  const won = first && t > 2.75,
    lost = !first && t > 6.95;
  const hisTip = player(c, SIDE, t, {
    at: [-0.2, first ? -4.3 : -3.3],
    look: THEM,
    turn: lost ? 140 : 180,
    color: RED,
    pose: won
      ? sad
      : lost
        ? cheer
        : stroke(t, first ? 0.4 : 4.4, forehand, ready),
    mood: won ? 'sad' : 'plain',
  });
  net(c, SIDE, during(t, 6.32, 6.85, 0.2), 0.2);
  const myTip = player(c, SIDE, t, {
    at: [0.2, first ? 3.4 : 2.25],
    look: US,
    turn: won ? 40 : 0,
    color: '#1f4f8a',
    pose: won
      ? cheer
      : lost
        ? sad
        : first
          ? stroke(t, 2.15, smash, ready)
          : stroke(t, LOW + 0.15, dig, ready),
    mood: won ? 'happy' : lost ? 'sad' : 'plain',
  });
  const tips: [number, Point][] = first
    ? [
        [0.4, hisTip],
        [2.15, myTip],
      ]
    : [
        [4.4, hisTip],
        [LOW + 0.15, myTip],
      ];
  flies(c, SIDE, t, legs, { meets: tips });
  if (first) burst(c, ...SIDE.at(0.3, 2.75, 3.15), between(t, 2.15, 2.5), 54);
  banner(c, 'Smash!', between(t, 2.4, 2.65) * (1 - between(t, 3.7, 3.9)));
  const high = pop(t, 0.7) * (1 - between(t, SMASHED, SMASHED + 0.15)),
    low = pop(t, 4.7) * (1 - between(t, LOW, LOW + 0.15));
  const [hx, hy] = SIDE.at(0.3, 2.75, 3.15),
    [wx, wy] = SIDE.at(0.3, 0.6, 1.55);
  tag(c, 'high', hx - 92, hy - 34, high, '#27a05a');
  tag(c, 'low', wx, wy + 78, low, '#c8452e');
  stamp(c, 'tick', 700, 92, pop(t, 2.7) * (1 - between(t, 3.7, 3.9)));
  stamp(c, 'cross', 480, 160, pop(t, 6.4));
  word(
    c,
    'Too low for a smash',
    pop(t, LOW) * (1 - between(t, 7.8, 8)),
    452,
    '#ffd9a0',
  );
  strip(c, {
    ...SCORE,
    you: t > 2.75 ? 4 : 3,
    them: lost ? 2 : 1,
    middle: 'Rally 5',
    serves: 'you',
    bump: during(t, 2.75, 3.25),
  });
}
/** A small word with a point at its side: how the shuttle comes. */
function tag(
  c: C,
  words: string,
  x: number,
  y: number,
  show: number,
  color: string,
) {
  if (show <= 0) return;
  at(c, x, y, { size: show }, () => {
    const w = wide(c, words, 24) + 28;
    box(c, -w / 2, -18, w, 40, 11, 'rgba(12,16,44,.3)');
    box(c, -w / 2, -21, w, 40, 11, color, ink.white, 2.5);
    text(c, words, 0, 0, { size: 24, color: ink.white });
  });
}
/** A low one: down on the knee, the racket near the floor. */
const dig = (k: number): Pose => {
  const p = forehand(k),
    in2 = during(k, 0.1, 0.9, 0.3);
  return change(p, {
    lean: lerp(p.lean, 34, in2),
    armR: [
      lerp(p.armR[0], k < 0.5 ? 34 : 74, in2),
      p.armR[1] * (1 - in2 * 0.6),
      lerp(p.armR[2], 4, in2),
    ],
    legR: [lerp(p.legR[0], 62, in2), 8, lerp(p.legR[2], 74, in2)],
    legL: [lerp(p.legL[0], -26, in2), 8, lerp(p.legL[2], 40, in2)],
  });
};

// ---- 5

function greenWord(c: C, t: number) {
  fromTheSide(c, t);
  const PRESS = 3.2,
    HIT = 3.35,
    DOWN = 4.7;
  const legs: readonly Leg[] = [
    coming(0.7, [0, 2.3, -4.4]),
    {
      from: 0.7,
      to: HIT,
      a: [0, 2.3, -4.4],
      b: [0.3, 2.55, 3.35],
      high: 1.35,
      slows: 1.2,
    },
    {
      from: HIT,
      to: DOWN,
      a: [0.3, 2.55, 3.35],
      b: [0, 0.06, -1.05],
      high: 0.5,
      slows: 1.2,
    },
  ];
  const k = SIDE.px(0, 0, 0),
    he = runner(
      t,
      [
        [HIT + 0.35, -0.3, -4.85],
        [DOWN + 0.05, -0.3, -2.9],
      ],
      1.76 * k,
      k,
    );
  const over = t > DOWN + 0.1;
  const hisTip = player(c, SIDE, t, {
    at: he.at,
    look: THEM,
    turn: 180,
    color: RED,
    pose: over ? sad : stroke(t, 0.7, smash, he.pose),
    mood: over ? 'sad' : t > HIT + 0.3 ? 'oh' : 'plain',
  });
  net(c, SIDE);
  const myTip = player(c, SIDE, t, {
    at: [0.2, 3.75],
    look: US,
    turn: over ? 40 : 0,
    color: '#1f4f8a',
    pose: over ? cheer : stroke(t, HIT, soft, ready, 1.1),
    mood: over ? 'happy' : 'plain',
  });
  // Far behind: that is why it is the green one.
  if (t > 1.2 && t < 3.3) {
    const s = pop(t, 1.2) * (1 - between(t, 3.1, 3.3));
    const [a, y] = SIDE.at(-1.5, 0, -0.6),
      [b] = SIDE.at(-1.5, 0, -4.1);
    at(c, 0, 0, { alpha: Math.min(1, s) }, () => {
      line(c, a, y, b, y, ink.dark, 9);
      line(c, a, y, b, y, '#ffd23f', 5);
      for (const [x, d] of [
        [a, 1],
        [b, -1],
      ] as const)
        shape(
          c,
          [
            [x - d * 6, y],
            [x + d * 14, y - 11],
            [x + d * 14, y + 11],
          ],
          '#ffd23f',
          ink.dark,
          2,
        );
      text(c, 'empty', (a + b) / 2, y - 22, {
        size: 24,
        color: '#ffd23f',
        edge: ink.dark,
      });
    });
  }
  flies(c, SIDE, t, legs, {
    meets: [
      [0.7, hisTip],
      [HIT, myTip],
    ],
  });
  choices(
    c,
    [
      { key: 'left', word: 'Clear' },
      { key: 'right', word: 'Smash' },
      {
        key: 'Space',
        word: 'Drop',
        tip: true,
        down: during(t, PRESS, PRESS + 0.35, 0.08),
      },
    ],
    {
      y: 455,
      size: 1.2,
      show: pop(t, 0.9) * (1 - between(t, 4.2, 4.4)),
    },
  );
  const [lx, ly] = SIDE.at(0, 0, -1.05);
  burst(c, lx, ly, between(t, DOWN, DOWN + 0.4), 36);
  banner(c, 'Lovely drop!', between(t, DOWN + 0.15, DOWN + 0.45));
  strip(c, {
    ...SCORE,
    you: over ? 5 : 4,
    them: 2,
    middle: 'Rally 6',
    serves: 'you',
    bump: during(t, DOWN + 0.1, DOWN + 0.6),
  });
}
/** The stroke of a smash, but the hand is slow and high. */
const soft = (k: number): Pose => change(smash(k), { lift: 0 });

// ---- 6

function winning(c: C, t: number) {
  const SERVE = 1.6,
    HIT = 1.95;
  fromBehind(c, t);
  const won = t > 5.3;
  const hisTip = player(c, BEHIND, t, {
    at: [0.35, -4.4],
    look: THEM,
    turn: 95,
    color: RED,
    pose: won ? sad : t > 3 && t < 3.9 ? stroke(t, 3.45, smash, ready) : ready,
    mood: won ? 'sad' : 'plain',
  });
  net(c, BEHIND);
  const serves = {
    ball: 'shuttle' as const,
    free: t > SERVE,
    hand: [0, 0] as [number, number],
  };
  const myTip = player(c, BEHIND, t, {
    ...(t < HIT ? { serves } : {}),
    at: [-0.35, 3.7],
    look: US,
    turn: won ? 60 : 290,
    color: '#1f4f8a',
    pose: won ? cheer : stroke(t, HIT, lift, t < HIT ? serveReady : ready),
    mood: won ? 'happy' : 'plain',
  });
  const legs: readonly Leg[] = [
    { from: HIT, to: 3.45, a: [0.8, 1.1, 2.9], b: [0.4, 2.1, -4], high: 1.4 },
  ];
  if (t > HIT && t < 3.45)
    flies(c, BEHIND, t, legs, {
      meets: [
        [HIT, myTip],
        [3.45, hisTip],
      ],
      size: 1.15,
    });
  else if (serves.free && t <= HIT) {
    const u = between(t, SERVE, HIT);
    ball(
      c,
      'shuttle',
      lerp(serves.hand[0], myTip[0], u),
      lerp(serves.hand[1], myTip[1], u),
      13,
      0.25,
    );
  }
  word(
    c,
    'Your serve',
    pop(t, 0.3) * (1 - between(t, SERVE, SERVE + 0.15)),
    452,
  );
  // One rally after the other, told by the board.
  const mine = 5 + (t > 4.35 ? 1 : 0) + (t > 5.15 ? 1 : 0);
  strip(c, {
    ...SCORE,
    you: mine,
    them: t > 4.45 ? 3 : 2,
    middle: 'To 7',
    serves: 'you',
    bump: Math.max(during(t, 4.35, 4.75), during(t, 5.15, 5.6)),
  });
  if (won) confetti(c, t, 5.3);
  banner(c, 'You win!', between(t, 5.35, 5.65), undefined, 62);
}
const serveReady = change(stand, {
  lean: 6,
  armR: [-24, 24, 26],
  armL: [46, 46, 30],
});
const lift = (k: number): Pose => {
  const a = between(k, 0.2, 0.5),
    b = between(k, 0.5, 0.75);
  return change(serveReady, {
    twist: lerp(-20, 14, a),
    armR: [lerp(-34, 66, a) + 66 * b, lerp(30, 40, a), lerp(20, 8, a)],
    armL: [lerp(46, 24, b), lerp(46, 14, b), 30],
  });
};

const tutorial: Tutorial = {
  id: 'badminton',
  theme: { back: '#2c8270', main: '#1f5fa8', accent: '#ffd23f' },
  steps: [
    {
      title: 'Down on his side',
      text: 'Hit the shuttle over the net. When it lands on his side, the point is yours. You run by yourself.',
      seconds: 7,
      draw: aimOfIt,
    },
    {
      title: 'Click in the green',
      text: 'Click when the shuttle on the bar is in the green. Too early or too late, and it goes into the net or out.',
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
      text: 'The shuttle goes to the yellow ring. Move the ring with the mouse, or hold A or D. Then click in the green.',
      seconds: 7,
      keys: [
        { key: 'Mouse', down: [[0.7, 2.3]] },
        { key: 'Left click', down: [[3, 3.3]] },
      ],
      draw: aiming,
    },
    {
      title: 'Smash the high ones',
      text: 'Right click is the smash. It wins points when the shuttle comes high. A low one only goes into the net.',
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
      text: 'You always have three strokes. The green one is a good choice. Here he is far back, so Space drops it short.',
      seconds: 7,
      keys: [{ key: 'Space', down: [[3.2, 3.5]] }],
      draw: greenWord,
    },
    {
      title: 'Serve and win',
      text: '“Your serve”: click when you like. Every rally gives a point. First to 7, 11 or 21 wins, two points ahead.',
      seconds: 8,
      keys: [{ key: 'Left click', down: [[1.6, 1.9]] }],
      draw: winning,
    },
  ],
};
export default tutorial;
