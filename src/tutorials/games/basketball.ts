import {
  LEVELS,
  zoneFor,
  type Zone,
} from '../../minigames/basketball/duel-rules';
import { callOf, verdictOf } from '../../minigames/basketball/timing';
import {
  at,
  ball,
  between,
  box,
  burst,
  camera,
  change,
  cheer,
  circle,
  court,
  crouch,
  during,
  dust,
  ease,
  hills,
  hoop,
  ink,
  jumpShot,
  label,
  land,
  lerp,
  line,
  looks,
  loop,
  mouse,
  oval,
  path,
  person,
  pointer,
  pop,
  poses,
  ready,
  ring,
  run,
  sad,
  shade,
  shape,
  sky,
  stamp,
  stand,
  steps,
  team,
  text,
  through,
  trail,
  tree,
  upper,
} from '../kit';
import type { C, Camera, Look, Mood, Point, Pose, Spot } from '../kit';
import type { Tutorial } from '../types';

// Basketball: into the ring, let go in the green, get past him, stop him, and
// the shots alone. The bar, its words and the width of the green part are those
// of the game itself (src/minigames/basketball: duel-rules.ts, timing.ts).

/** Shirts and trousers of src/minigames/basketball/duel.ts. */
const BLUE = '#1f56b3',
  RED = '#b23a26';
const YOU: Look = team(BLUE, {
    number: '10',
    bottom: '#1b2230',
    skin: looks.you.skin,
  }),
  HIM: Look = team(RED, {
    number: '3',
    bottom: '#7c2417',
    skin: '#b27a50',
    beard: true,
  }),
  FRIEND: Look = team('#c9a227', { number: '4', bottom: '#1b2230' });

/** The middle of the ring, and the height of a person (m). */
const RIM: Spot = [0, 3.05, -12.425],
  TALL = 1.75,
  BALL = 0.135;

// ---- the place

interface Place {
  cam: Camera;
  /** y of the horizon on the stage. */
  far: number;
}
function look(eye: Spot, to: Spot, wide: number): Place {
  const cam = camera(eye, to, wide);
  const dx = to[0] - eye[0],
    dz = to[2] - eye[2];
  return { cam, far: cam.at(eye[0] + dx * 900, eye[1], eye[2] + dz * 900)[1] };
}

/** Wire between posts, on a low wall. */
function fence(c: C, cam: Camera, from: Spot, to: Spot, parts: number) {
  const spot = (k: number, up: number) =>
    cam.at(lerp(from[0], to[0], k), up, lerp(from[2], to[2], k));
  shape(
    c,
    [spot(0, 0), spot(1, 0), spot(1, 0.4), spot(0, 0.4)],
    '#8f8372',
    shade('#8f8372', -0.4),
    2,
  );
  c.save();
  c.lineWidth = 1;
  c.strokeStyle = 'rgba(240,244,248,.34)';
  c.beginPath();
  const n = parts * 6;
  for (let i = -5; i < n; i += 1)
    for (const s of [0, 1]) {
      const a = Math.max(0, i / n),
        b = Math.min(1, (i + 5) / n),
        up = (k: number) => 0.4 + ((k * n - i) / 5) * 2.7;
      c.moveTo(...spot(a, s ? 3.5 - up(a) : up(a)));
      c.lineTo(...spot(b, s ? 3.5 - up(b) : up(b)));
    }
  c.stroke();
  c.restore();
  for (let i = 0; i <= parts; i += 1)
    line(c, ...spot(i / parts, 0), ...spot(i / parts, 3.15), '#dfe4e8', 4);
  for (const up of [1.7, 3.1])
    line(c, ...spot(0, up), ...spot(1, up), '#dfe4e8', 3);
}

const BOYS = [looks.boyTwo, looks.boy, looks.boyThree],
  GIRLS = [looks.girlTwo, looks.girl, looks.girlThree];
/** Behind the fence: they watch, and they are glad with you. */
function watchers(
  c: C,
  cam: Camera,
  t: number,
  where: (i: number, girl: boolean) => Spot,
  joy: number,
) {
  for (const girl of [false, true])
    (girl ? GIRLS : BOYS).forEach((who, i) => {
      const s = where(i, girl),
        [x, y] = cam.at(...s);
      person(c, {
        x,
        y,
        h: (girl ? 1.62 : 1.74) * cam.px(...s),
        look: who,
        t: t + i * 1.3,
        turn: 90,
        mood: joy > 0.3 ? 'happy' : 'plain',
        pose:
          joy > 0 && !(girl && i === 1)
            ? poses(joy, [
                [0, stand],
                [
                  1,
                  change(cheer, { lift: 0.03 * Math.abs(Math.sin(t * 6 + i)) }),
                ],
              ])
            : stand,
      });
    });
}

/** The post is painted black and white. */
function post(c: C, cam: Camera) {
  const z = -14.9,
    w = 0.27 * cam.px(0, 1, z);
  for (let i = 0; i < 6; i += 1) {
    const [x, y] = cam.at(0, i * 0.44, z),
      [, y2] = cam.at(0, (i + 1) * 0.44, z);
    box(
      c,
      x - w / 2,
      y2,
      w,
      y - y2,
      2,
      i % 2 ? '#23262e' : '#f4f2ec',
      ink.dark,
      2,
    );
  }
}

/** Ground, lines, fence, people and the ring. `side`: seen from the side line. */
function place(
  c: C,
  t: number,
  { cam, far }: Place,
  how: { side?: boolean; joy?: number; shake?: number } = {},
) {
  const { side, joy = 0, shake = 0 } = how;
  sky(c, 'day', t, far);
  hills(c, far, '#8fb58a', 5, 34);
  land(c, far - 1, '#93a562');
  for (const [x, h, kind] of side
    ? ([
        [70, 190, 'round'],
        [330, 150, 'tall'],
        [500, 172, 'round'],
        [905, 200, 'round'],
      ] as const)
    : ([
        [60, 170, 'round'],
        [200, 128, 'tall'],
        [345, 118, 'round'],
        [640, 126, 'round'],
        [775, 150, 'tall'],
        [915, 180, 'round'],
      ] as const))
    tree(c, x, far + 14, h, { kind, t });
  // Bare earth round the concrete, the zone under the ring is green.
  const earth = '#a08a6c',
    concrete = '#b39b7c';
  court(c, cam, 'basketball', { color: concrete, around: '#2f6a63' });
  const patch = (x0: number, z0: number, x1: number, z1: number) =>
    cam.fill(
      c,
      [
        [x0, 0, z0],
        [x1, 0, z0],
        [x1, 0, z1],
        [x0, 0, z1],
      ],
      earth,
    );
  patch(-10.4, -17, 10.4, -14.06);
  patch(-10.4, -14.06, -7.56, 14.06);
  patch(7.56, -14.06, 10.4, 14.06);
  if (side) {
    cam.fill(
      c,
      [
        [-10.4, 0, -60],
        [-60, 0, -60],
        [-60, 0, 60],
        [-10.4, 0, 60],
      ],
      '#93a562',
    );
    watchers(
      c,
      cam,
      t,
      (i, girl) => [-11.4, 0, (girl ? -9.7 : -7.5) - i * 0.62],
      joy,
    );
    fence(c, cam, [-10.4, 0, 0], [-10.4, 0, -21], 7);
  } else {
    cam.fill(
      c,
      [
        [-60, 0, -17],
        [60, 0, -17],
        [60, 0, -70],
        [-60, 0, -70],
      ],
      '#93a562',
    );
    watchers(
      c,
      cam,
      t,
      (i, girl) => [(girl ? 2.3 : -4.1) + i * 0.85, 0, -17.8],
      joy,
    );
    fence(c, cam, [-10.4, 0, -17], [10.4, 0, -17], 7);
  }
  post(c, cam);
  hoop(c, cam, -1, shake);
}

// ---- people and the ball

const put = (
  c: C,
  { cam }: Place,
  who: Look,
  x: number,
  z: number,
  turn: number,
  pose: Pose,
  more: {
    t?: number;
    mood?: Mood;
    hands?: { right?: Point | undefined; left?: Point | undefined };
  } = {},
) => {
  const [px, py] = cam.at(x, 0, z);
  return person(c, {
    x: px,
    y: py,
    h: TALL * cam.px(x, 0, z),
    look: who,
    turn,
    pose,
    ...more,
  });
};
/** The ball in metres, with its shadow on the ground. */
function drawBall(c: C, { cam }: Place, s: Spot, spin = 0) {
  const [gx, gy] = cam.at(s[0], 0, s[2]),
    r = BALL * cam.px(...s);
  oval(c, gx, gy, r * 1.1, r * 0.35, 'rgba(20,20,40,.25)');
  ball(c, 'basketball', ...cam.at(...s), r, spin);
}
/** A throw from a to b, `high` metres over the straight line. */
const flight = (a: Spot, b: Spot, high: number, k: number): Spot => [
  lerp(a[0], b[0], k),
  lerp(a[1], b[1], k) + 4 * high * k * (1 - k),
  lerp(a[2], b[2], k),
];
/** From here it falls and bounces, rolling on a little. */
function falls(from: Spot, s: number, dx: number, dz: number): Spot {
  const first = Math.sqrt((from[1] - BALL) / 4.9);
  let y = from[1] - 4.9 * s * s;
  if (s > first) {
    let left = s - first,
      v = 4.6;
    while (left > (2 * v) / 9.8 && v > 0.4) {
      left -= (2 * v) / 9.8;
      v *= 0.62;
    }
    y = BALL + Math.max(0, v * left - 4.9 * left * left);
  }
  return [from[0] + dx * s, Math.max(BALL, y), from[2] + dz * s];
}

/** The movement of a shot: `s` seconds after the button went down, let go at `end`. */
function shooting(s: number, end: number, jump = true) {
  const k =
    s < end
      ? 0.6 * between(s, 0, end, ease.linear)
      : 0.6 + 0.4 * between(s, end, end + 0.75, ease.linear);
  const pose = jumpShot(k);
  return {
    pose: jump ? pose : change(pose, { lift: 0 }),
    up: through(k, [
      [0, 1.14],
      [0.28, 0.96],
      [0.6, jump ? 2.42 : 2.1],
    ]),
    ahead: through(k, [
      [0, 0.36],
      [0.28, 0.34],
      [0.48, 0.2],
      [0.6, 0.3],
    ]),
  };
}
/** Bouncing beside the hand: 1 at the hand, 0 at the ground. */
const bounce = (t: number, seconds = 0.62) =>
  1 - Math.sin(loop(t, seconds) * Math.PI) ** 1.3;

// ---- what the screen of the game shows

const CHALK = '#f7f6f1',
  LAMP = '#ffd23f';
const easy = (metres: number, pressure: number) =>
  zoneFor('jumper', metres, pressure, LEVELS.easy.green);

/**
 * The bar of a shot as the game draws it. While `held` the words tell what to
 * do; after that they say how it was.
 */
function bar(
  c: C,
  zone: Zone | undefined,
  k: number,
  held: boolean,
  how: { x?: number; y?: number; w?: number; show?: number } = {},
) {
  const { x = 480, y = 492, w = 500, show = 1 } = how;
  if (show <= 0) return;
  const none: Zone = { green: [0, 0], fair: [0, 0] };
  const { word, mark } =
    !held && k === 0
      ? { word: zone ? '' : 'Aim at the ring', mark: '' }
      : held
        ? callOf(k, zone ?? none)
        : verdictOf(k, zone ?? none);
  at(c, x, y, { alpha: show }, () => {
    const h = 26,
      left = -w / 2;
    const now = mark === 'now' || mark === 'good';
    if (now)
      box(
        c,
        left - 12,
        -h / 2 - 12,
        w + 24,
        h + 24,
        25,
        'rgba(76,240,138,.55)',
      );
    box(c, left - 5, -h / 2 - 5, w + 10, h + 13, 19, 'rgba(12,16,44,.4)');
    box(c, left - 5, -h / 2 - 5, w + 10, h + 10, 18, CHALK, ink.dark, 2);
    c.save();
    c.beginPath();
    c.roundRect(left, -h / 2, w, h, h / 2);
    c.clip();
    c.fillStyle = '#c9ac78';
    c.fillRect(left, -h / 2, w, h);
    if (zone) {
      const [f0, f1] = zone.fair,
        [g0, g1] = zone.green;
      c.fillStyle = LAMP;
      c.fillRect(left + f0 * w, -h / 2, (f1 - f0) * w, h);
      c.fillStyle = now ? '#5cf596' : '#2fae5f';
      c.fillRect(left + g0 * w, -h / 2, (g1 - g0) * w, h);
      c.strokeStyle = '#0b5a2c';
      c.lineWidth = 2.5;
      c.strokeRect(left + g0 * w, -h / 2 + 1, (g1 - g0) * w, h - 2);
    }
    c.restore();
    text(c, 'Early', left + 52, 1, { size: 18, color: '#101a33' });
    if ((zone?.fair[1] ?? 0) < 0.88)
      text(c, 'Late', -left - 32, 1, { size: 18, color: '#101a33' });
    circle(c, left + k * w, 0, 21, 'rgba(12,16,44,.35)');
    ball(c, 'basketball', left + k * w, 0, 19);
    if (word)
      text(c, word, 0, -44, {
        size: now ? 34 : 27,
        color: now
          ? '#8dffb4'
          : mark === 'bad'
            ? '#ffb09e'
            : mark === 'near'
              ? LAMP
              : '#ffffff',
        edge: ink.dark,
      });
  });
}

/** A slanted plate, as the score and the great words have. */
function plate(
  c: C,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
) {
  const s = h * 0.18;
  shape(
    c,
    [
      [x + s, y],
      [x + w + s, y],
      [x + w - s, y + h],
      [x - s, y + h],
    ],
    color,
  );
}
/** "Swish!" on blue at the left, as in the game. */
function shout(c: C, words: string, t: number, from: number, to: number) {
  const show =
    between(t, from, from + 0.25, ease.out) * (1 - between(t, to - 0.2, to));
  if (show <= 0) return;
  c.save();
  c.globalAlpha *= show;
  c.translate(-320 * (1 - between(t, from, from + 0.3, ease.out)), 0);
  c.font = "800 50px 'Barlow', sans-serif";
  const w = Math.max(190, words.length * 32);
  plate(c, 36, 76, w, 66, 'rgba(12,16,44,.35)');
  plate(c, 36, 70, w, 66, BLUE);
  text(c, words, 36 + w / 2, 105, { size: 46, color: '#ffffff', weight: 800 });
  c.restore();
}
/** The strip with the score. */
function score(c: C, you: number, him: number, bump = 0, y = 20) {
  const x = 230,
    w = 500,
    h = 42;
  plate(c, x, y + 5, w, h, 'rgba(12,16,44,.35)');
  plate(c, x, y, w, h, CHALK);
  plate(c, x, y, 72, h, BLUE);
  plate(c, x + w - 72, y, 72, h, RED);
  plate(c, x + w / 2 - 56, y, 112, h, LAMP);
  at(c, x + 36, y + h / 2 + 1, { size: 1 + 0.35 * bump }, () =>
    text(c, String(you), 0, 0, { size: 30, color: '#ffffff', weight: 800 }),
  );
  text(c, String(him), x + w - 36, y + h / 2 + 1, {
    size: 30,
    color: '#ffffff',
    weight: 800,
  });
  text(c, 'You', x + 118, y + h / 2 + 1, { size: 21, color: '#101a33' });
  text(c, 'Rehan', x + w - 126, y + h / 2 + 1, { size: 21, color: '#101a33' });
  text(c, 'first to 11', x + w / 2, y + h / 2 + 1, {
    size: 20,
    color: '#101a33',
  });
}
/** Dark for a moment: another try begins. */
function cut(c: C, t: number, when: number) {
  const k = during(t, when - 0.22, when + 0.22, 0.2);
  if (k <= 0) return;
  c.fillStyle = `rgba(34,22,18,${k})`;
  c.fillRect(-20, -20, 1000, 580);
}

// ---- 1: what it is about

const BEHIND = look([0.9, 4.9, 0.6], [0, 1.35, -11.2], 43);
function aimOfGame(c: C, t: number) {
  // A shot from near, then one from outside the arc.
  const near = [-1.7, -8.6] as const,
    out = [1.7, -4.9] as const;
  const A = 0.9,
    B = 4.6,
    HOLD = 0.62,
    FLY = 0.85;
  const inA = A + HOLD + FLY,
    inB = B + HOLD + FLY;
  const joy = Math.max(during(t, inA, inA + 1.1), between(t, inB, inB + 0.3));
  const shake =
    Math.sin(t * 26) *
    (during(t, inA, inA + 0.5, 0.1) + during(t, inB, inB + 0.5, 0.1));
  const p = BEHIND,
    { cam } = p;
  place(c, t, p, { joy, shake });
  // The two parts of the ground.
  const three = t > 3.1;
  cam.arc(c, 0, RIM[2], 6.75, three ? ink.yellow : '#ffffff', 0.16, 12, 168);
  const two = cam.at(2.4, 0, -9.4),
    far = cam.at(-3.4, 0, -4.2);
  label(c, '2 points', two[0], two[1], {
    size: 24,
    show: pop(t, 0.25),
    back: three ? '#6d6a75' : BLUE,
  });
  label(c, '3 points', far[0], far[1], {
    size: 27,
    show: pop(t, 3.1),
    back: BLUE,
  });
  const go = between(t, 3, 4.35, ease.linear),
    x = lerp(near[0], out[0], go),
    z = lerp(near[1], out[1], go),
    walks = go > 0 && go < 1;
  const from = t < 3 ? A : B,
    s = t - from,
    m = shooting(s, HOLD);
  const shoots = s > 0 && s < HOLD + 0.75;
  // The ball: in the hands, in the air, down again.
  const start: Spot = [x, 2.42, z - 0.3];
  let b: Spot;
  if (s < HOLD) b = [x, s < 0 ? 1.14 : m.up, z - (s < 0 ? 0.36 : m.ahead)];
  else if (s < HOLD + FLY)
    b = flight(start, RIM, t < 3 ? 0.95 : 1.35, (s - HOLD) / FLY);
  else b = falls(RIM, s - HOLD - FLY, 0.3, 0.75);
  // It comes back to you on the way out.
  if (t > 2.9 && t < 4.35) {
    const k = between(t, 2.9, 3.7);
    b = flight(falls(RIM, 2.9 - inA, 0.3, 0.75), [x, 1.14, z - 0.36], 0.4, k);
  }
  const flies = s >= HOLD && s < HOLD + FLY;
  if (flies)
    trail(
      c,
      (u) =>
        cam.at(
          ...flight(
            start,
            RIM,
            t < 3 ? 0.95 : 1.35,
            Math.max(0, (u - from - HOLD) / FLY),
          ),
        ),
      t,
      BALL * cam.px(...b),
      ink.yellow,
    );
  // Behind him while he holds it, before him when it has come down.
  const before = b[2] > z;
  if (!before) drawBall(c, p, b, t);
  put(
    c,
    p,
    YOU,
    x,
    z,
    walks ? 60 : 270,
    walks
      ? run(steps(go * Math.hypot(3.4, 3.7) * 60, TALL * 60, 'run'))
      : shoots
        ? m.pose
        : joy > 0.2 && t > 5
          ? change(cheer, { lift: 0.05 * Math.abs(Math.sin(t * 5)) })
          : ready,
    { t },
  );
  if (before) drawBall(c, p, b, t);
  if (t < 0.9) pointer(c, ...cam.at(x, 2, z), t);
  if (t < 1.4) {
    const [rx, ry] = cam.at(...RIM);
    ring(c, rx, ry, 40, t, { show: during(t, 0.1, 1.4) });
  }
  const you = (t > inA ? 2 : 0) + (t > inB ? 3 : 0);
  score(
    c,
    you,
    0,
    during(t, inA, inA + 0.5, 0.2) + during(t, inB, inB + 0.5, 0.2),
  );
  shout(c, '+2', t, inA + 0.05, inA + 1.2);
  shout(c, 'Three!', t, inB + 0.05, 8);
}

// ---- 2 and 3: the moment to let go

const SIDE = look([8.8, 2, -9.75], [0, 2.02, -9.75], 50);
const SPOT = -7.3;
/** Five metres before the ring, nobody near: the real green of the easy level. */
const FREE = easy(5.1, 0);
/** Seconds for the whole bar here; the game takes 0.9. */
const SLOW = 2.3;

/** One throw seen from the side; `s` seconds after the button went down. */
function sideShot(
  c: C,
  t: number,
  s: number,
  to: number,
  how: { joy?: number } = {},
) {
  const p = SIDE,
    { cam } = p;
  const end = to * SLOW,
    FLY = 0.95;
  const timing = verdictOf(to, FREE).mark,
    good = timing === 'good',
    early = to < FREE.green[0];
  const lands = end + FLY,
    after = s - lands;
  place(c, t, p, {
    side: true,
    joy: how.joy ?? (good ? between(after, 0, 0.35) : 0),
    shake: good ? Math.sin(t * 26) * during(after, 0, 0.5, 0.1) : 0,
  });
  const start: Spot = [0, 2.42, SPOT - 0.3];
  // Too early: before the ring. Too late: against the board, too high.
  const goal: Spot = good
      ? RIM
      : early
        ? [0, 2.2, RIM[2] + 1.05]
        : [0, 3.62, -12.68],
    high = good ? 1 : early ? 0.72 : 0.85;
  const m = shooting(s, end);
  const way = (u: number): Spot =>
    flight(start, goal, high, Math.max(0, Math.min(1, (u - end) / FLY)));
  let b: Spot;
  if (s < end) b = [0, s < 0 ? 1.14 : m.up, SPOT - (s < 0 ? 0.36 : m.ahead)];
  else if (s < lands) b = way(s);
  else if (good) b = falls(RIM, after, 0, 0.35);
  else if (early) b = falls(goal, after, 0, -0.9);
  else b = falls(goal, after, 0, 1.7);
  if (s > end && s < lands)
    trail(
      c,
      (u) => cam.at(...way(s + u - t)),
      t,
      BALL * cam.px(...b),
      ink.yellow,
    );
  const sad2 = !good && after > 0.25,
    glad = good && after > 0.3;
  const [bx, by] = cam.at(...b),
    r = BALL * cam.px(...b);
  const holds = s < end;
  if (good || s < lands) {
    // On the way it is in front of the board; through the net it is behind it.
  }
  put(
    c,
    p,
    YOU,
    0,
    SPOT,
    glad ? 40 : 0,
    s < 0
      ? ready
      : s < end + 0.75
        ? m.pose
        : glad
          ? change(cheer, { lift: 0.05 * Math.abs(Math.sin(t * 5)) })
          : sad2
            ? sad
            : stand,
    {
      t,
      mood: glad ? 'happy' : sad2 ? 'sad' : 'plain',
      ...(holds
        ? {
            hands: {
              right: [bx - r * 0.75, by + r * 0.6],
              left: [bx + r * 0.2, by + r * 0.95],
            },
          }
        : {}),
    },
  );
  drawBall(c, p, b, s > end ? -s * 1.6 : 0);
  if (!good && !early) burst(c, bx, by, between(after, 0, 0.3), 40);
  return { after, end, lands };
}
/** A mouse beside the bar: its left button is down exactly as long. */
function button(c: C, x: number, y: number, down: number, show = 1) {
  if (show > 0)
    mouse(c, x, y, { left: down, size: 0.92 * show, color: '#ff8a2e' });
}

const PRESS = 1.1,
  RIGHT = 0.7;
function inGreen(c: C, t: number) {
  const s = t - PRESS,
    end = RIGHT * SLOW,
    held = s >= 0 && s < end;
  const { after } = sideShot(c, t, s, RIGHT);
  const k = held ? s / SLOW : s < 0 ? 0 : RIGHT;
  bar(c, FREE, k, held, { x: 560 });
  button(c, 254, 480, held ? 1 : 0);
  if (s < 0)
    label(c, 'Hold …', 254, 408, { show: pop(t, 0.3), back: '#8a4a1c' });
  else if (held) label(c, 'keep holding', 254, 408, { back: '#8a4a1c' });
  else
    label(c, 'Let go!', 254, 408, {
      show: 1 - between(s, end + 0.9, end + 1.1),
      back: '#15803f',
    });
  const [rx, ry] = SIDE.cam.at(...RIM);
  stamp(c, 'tick', rx + 104, ry + 60, pop(after, 0.15), 38);
  shout(c, 'Swish!', t, PRESS + end + 1, 7);
}

const EARLY = { press: 0.7, at: 0.34, till: 4 },
  LATE = { press: 4.5, at: 0.97 };
function wrong(c: C, t: number) {
  const now = t < EARLY.till ? EARLY : LATE;
  const s = t - now.press,
    end = now.at * SLOW,
    held = s >= 0 && s < end;
  const { after } = sideShot(c, t, s, now.at);
  bar(c, FREE, held ? s / SLOW : s < 0 ? 0 : now.at, held, { x: 560 });
  button(c, 254, 480, held ? 1 : 0);
  const early = now === EARLY,
    [rx, ry] = SIDE.cam.at(...RIM);
  stamp(c, 'cross', rx + 104, ry + 60, pop(after, 0.1), 38);
  label(c, early ? 'falls short' : 'flies too far', 480, 60, {
    show: pop(after, 0.15),
    size: 28,
    back: ink.red,
  });
  cut(c, t, EARLY.till);
}

// ---- 4: he stands in the way

const GAME = look([0.95, 2.85, -1.7], [0.1, 1.42, -11], 47);
const TIGHT = easy(6.2, 0.95),
  OPEN = easy(3.6, 0);
const GATE = {
  hold: [0.6, 2.05],
  till: 3.5,
  cross: 4.35,
  shoot: [5.75, 7.1],
} as const;
/** Up with both arms, as he does before a shooter. */
const block = (k: number): Pose =>
  poses(k, [
    [0, ready],
    [0.25, crouch],
    [
      0.55,
      change(stand, {
        lift: 0.2,
        head: -14,
        armR: [168, 14, 6],
        armL: [150, 20, 12],
      }),
    ],
    [
      0.8,
      change(stand, { lift: 0.04, armR: [120, 20, 20], armL: [110, 24, 20] }),
    ],
    [1, ready],
  ]);
const guards = change(ready, {
  armR: [52, 58, 30],
  armL: [52, 58, 30],
  legR: [30, 20, 48],
  legL: [30, 20, 48],
});

function past(c: C, t: number) {
  const p = GAME,
    { cam } = p;
  const FLY = 0.75;
  if (t < GATE.till) {
    // Too close: the green is small, and his hand is there.
    const [a, e] = GATE.hold,
      s = t - a,
      len = e - a,
      m = shooting(s, len);
    const hit = s - len;
    place(c, t, p);
    const x = 0.05,
      z = -6.2,
      hx = 0,
      hz = -7.05;
    put(
      c,
      p,
      HIM,
      hx,
      hz,
      90,
      block(between(t, e - 0.7, e + 0.75, ease.linear)),
      {
        t,
        mood: hit > 0.1 ? 'happy' : 'plain',
      },
    );
    const b: Spot =
      s < len
        ? [x + 0.12, s < 0 ? 1.14 : m.up, z - (s < 0 ? 0.36 : m.ahead)]
        : hit < 0.12
          ? flight(
              [x + 0.12, 2.42, z - 0.3],
              [0.1, 2.62, hz + 0.25],
              0,
              hit / 0.12,
            )
          : falls([0.1, 2.62, hz + 0.25], hit - 0.12, 1.5, 1.1);
    const front = b[2] > z;
    if (!front) drawBall(c, p, b, hit > 0 ? hit : 0);
    put(c, p, YOU, x, z, 270, s < 0 ? ready : s < len + 0.75 ? m.pose : sad, {
      t,
    });
    if (front) drawBall(c, p, b, hit);
    const [hx2, hy2] = cam.at(0.1, 2.62, hz + 0.25);
    burst(c, hx2, hy2, between(hit, 0.1, 0.5), 60);
    bar(
      c,
      TIGHT,
      s < 0 ? 0 : Math.min(0.7, (s / len) * 0.7),
      s > 0 && s < len,
      {
        show: pop(t, 0.35),
      },
    );
    if (t < 2) {
      const g = 480 + (0.7 - 0.5) * 500;
      label(c, 'tiny green', g + 118, 436, {
        show: pop(t, 0.75),
        back: '#8a4a1c',
      });
    }
    stamp(c, 'cross', 720, 150, pop(hit, 0.35));
    label(c, 'Blocked!', 720, 214, {
      show: pop(hit, 0.4),
      size: 28,
      back: ink.red,
    });
    cut(c, t, GATE.till);
    return;
  }
  // From one hand to the other, past him, and nobody is near.
  const x = through(
      t,
      [
        [3.6, -0.15],
        [GATE.cross, -0.35],
        [4.75, 0.85],
        [5.4, 1.15],
      ],
      ease.linear,
    ),
    z = through(
      t,
      [
        [3.6, -5],
        [GATE.cross, -6],
        [4.75, -7.1],
        [5.4, -9],
      ],
      ease.linear,
    );
  const [a, e] = GATE.shoot,
    s = t - a,
    len = e - a,
    m = shooting(s, len),
    moves = t > 3.6 && t < 5.4;
  const inAt = e + FLY;
  place(c, t, p, {
    joy: between(t, inAt, inAt + 0.3),
    shake: Math.sin(t * 26) * during(t, inAt, inAt + 0.5, 0.1),
  });
  const start: Spot = [x + 0.1, 2.42, z - 0.3];
  const side = lerp(-0.42, 0.42, between(t, GATE.cross, GATE.cross + 0.28));
  let b: Spot;
  if (t < a - 0.2)
    b = [
      x + side,
      lerp(
        BALL,
        0.95,
        t > GATE.cross && t < GATE.cross + 0.28
          ? Math.abs(Math.cos(((t - GATE.cross) / 0.28) * Math.PI))
          : bounce(t - GATE.cross, 0.42),
      ),
      z - 0.25,
    ];
  else if (s < len)
    b = [
      lerp(x + side, x + 0.1, between(t, a - 0.2, a)),
      s < 0 ? lerp(0.95, 1.14, between(t, a - 0.2, a)) : m.up,
      z - (s < 0 ? 0.36 : m.ahead),
    ];
  else if (s < len + FLY) b = flight(start, RIM, 0.8, (s - len) / FLY);
  else b = falls(RIM, s - len - FLY, -0.4, 0.5);
  // He went with the first hand and comes too late.
  const fooled = between(t, GATE.cross + 0.05, GATE.cross + 0.5);
  const him = {
    x: lerp(-0.05, -0.95, fooled) + 0.5 * between(t, 5.2, 6.4),
    z: -7.1 - 0.5 * between(t, 5.2, 6.4),
  };
  const drawHim = () =>
    put(
      c,
      p,
      HIM,
      him.x,
      him.z,
      lerp(90, 150, fooled),
      poses(t, [
        [GATE.cross, guards],
        [4.75, change(crouch, { lean: 30, side: -22, armL: [80, 60, 10] })],
        [5.3, change(crouch, { lean: 30, side: -14, armL: [80, 60, 10] })],
        [5.9, stand],
      ]),
      { t, mood: fooled > 0.5 ? 'oh' : 'plain' },
    );
  const drawYou = () => {
    const [hx, hy] = cam.at(...b);
    const lowBall = t < a - 0.2;
    if (!lowBall || b[2] < z) drawBall(c, p, b, t);
    put(
      c,
      p,
      YOU,
      x,
      z,
      s > len + 0.75 && t > inAt + 0.2 ? 70 : 270,
      moves
        ? upper(
            run(steps(Math.abs(z + 5) * 62, TALL * 62, 'run')),
            change(ready, { armR: [30, 12, 40], armL: [30, 12, 40] }),
          )
        : s < 0
          ? ready
          : s < len + 0.75
            ? m.pose
            : t > inAt + 0.2
              ? change(cheer, { lift: 0.05 * Math.abs(Math.sin(t * 5)) })
              : stand,
      {
        t,
        mood: 'happy',
        ...(lowBall && b[1] > 0.7
          ? {
              hands:
                side > 0 ? { right: [hx, hy - 8] } : { left: [hx, hy - 8] },
            }
          : {}),
      },
    );
  };
  if (z < him.z) {
    drawYou();
    drawHim();
  } else {
    drawHim();
    drawYou();
  }
  if (s > len + FLY) drawBall(c, p, b, t);
  if (t < 5.4) {
    path(
      c,
      [cam.at(-0.35, 0, -5.9), cam.at(0.95, 0, -7), cam.at(1.15, 0, -9.2)],
      { t, color: ink.yellow, head: true, show: between(t, 3.75, 4.3) },
    );
    if (t > GATE.cross)
      dust(c, ...cam.at(x, 0, z + 0.3), between(t, GATE.cross, 5), 26);
  }
  label(c, 'Past him!', 240, 150, {
    size: 30,
    back: BLUE,
    show: pop(t, 4.7) * (1 - between(t, 5.7, 5.9)),
  });
  bar(c, OPEN, s < 0 ? 0 : Math.min(0.7, (s / len) * 0.7), s > 0 && s < len, {
    show: between(t, a - 0.3, a - 0.1),
  });
  label(c, 'big green', 480 + 0.2 * 500 + 126, 436, {
    show: pop(t, a) * (1 - between(t, e - 0.4, e - 0.25)),
    back: '#15803f',
  });
  stamp(c, 'tick', 720, 150, pop(t, inAt + 0.15));
  shout(c, 'Swish!', t, inAt + 0.1, 9.5);
  cut(c, t, GATE.till);
}

// ---- 5: he has the ball

const JUMP = 3.55,
  TILL = 5.1,
  GRAB = 7.02;
function stop(c: C, t: number) {
  const p = GAME,
    { cam } = p;
  place(c, t, p, {
    joy: during(t, 4, TILL) + between(t, GRAB + 0.3, GRAB + 0.6),
  });
  if (t < TILL) {
    // He goes left and right, you go with him. Then he shoots, you jump.
    const way = (u: number) =>
      through(u, [
        [0.4, 0],
        [1.3, -1.35],
        [2.7, 0.75],
      ]);
    const x = way(t),
      yours = way(t - 0.16) * 0.94,
      z = -5.6,
      yz = -6.75;
    const s = t - 3.15,
      LEN = 0.75,
      m = shooting(s, LEN),
      hit = s - LEN;
    if (t < 2.9) {
      const [rx, ry] = cam.at(...RIM),
        [mx, my] = cam.at(x, 0, z);
      path(c, [[mx, my - 60], cam.at(yours, 0.2, yz), [rx, ry + 70]], {
        t,
        color: '#ff8a6a',
        show: between(t, 0.2, 0.6),
      });
    }
    const [gx, gy] = cam.at(yours, 0, yz);
    ring(c, gx, gy, 52, t, { show: 1 - between(t, 2.9, 3.1) });
    put(
      c,
      p,
      YOU,
      yours,
      yz,
      90,
      t < JUMP
        ? change(guards, {
            legR: [30, 20 + 9 * Math.sin(t * 11), 48],
            legL: [30, 20 - 9 * Math.sin(t * 11), 48],
          })
        : hit > 0.75
          ? change(cheer, { lift: 0.04 * Math.abs(Math.sin(t * 5)) })
          : block(between(t, JUMP - 0.1, JUMP + 0.75, ease.linear)),
      { t, mood: hit > 0.1 ? 'happy' : 'plain' },
    );
    if (t < 2.9) pointer(c, ...cam.at(yours, 2, yz), t);
    const from: Spot = [x + 0.1, 2.42, z - 0.3];
    const b: Spot =
      s < 0
        ? [x + 0.42, lerp(BALL, 0.95, bounce(t - 3.15)), z - 0.2]
        : s < LEN
          ? [lerp(x + 0.42, x + 0.1, between(s, 0, 0.2)), m.up, z - m.ahead]
          : hit < 0.12
            ? flight(from, [x, 2.6, yz + 0.25], 0, hit / 0.12)
            : falls([x, 2.6, yz + 0.25], hit - 0.12, 1.7, 0.9);
    const front = b[2] > z;
    const [hx, hy] = cam.at(...b);
    if (!front) drawBall(c, p, b, t);
    put(c, p, HIM, x, z, 270, s < 0 ? ready : hit < 0.75 ? m.pose : sad, {
      t,
      ...(s < 0 && b[1] > 0.6 ? { hands: { right: [hx, hy - 8] } } : {}),
    });
    if (front) drawBall(c, p, b, hit);
    burst(c, ...cam.at(x, 2.6, yz + 0.25), between(hit, 0.1, 0.5), 60);
    label(c, 'He shoots: jump!', 480, 484, {
      size: 27,
      back: '#15803f',
      show: pop(t, 3.15, 0.2) * (1 - between(t, 4.1, 4.3)),
    });
    stamp(c, 'tick', 720, 150, pop(hit, 0.3));
    label(c, 'Blocked!', 720, 214, {
      show: pop(hit, 0.35),
      size: 28,
      back: BLUE,
    });
  } else {
    // The ball is his while it is in the hand, anybody's when it is down.
    const x = -0.35,
      z = -5.6,
      yz = -6.55,
      yx = 0.2;
    const s = t - GRAB,
      got = s > 0;
    // Down at the ground exactly when F is pressed.
    const up = bounce(t - GRAB + 0.41, 0.82),
      down = !got && up < 0.32;
    const mine: Spot = [yx + 0.35, 1.1, yz + 0.35];
    const b: Spot = got
      ? flight([x + 0.42, BALL, z - 0.2], mine, 0.25, between(s, 0, 0.4))
      : [x + 0.42, lerp(BALL, 0.95, up), z - 0.2];
    const [hx, hy] = cam.at(...b);
    put(
      c,
      p,
      YOU,
      yx,
      yz,
      90,
      poses(t, [
        [GRAB - 0.12, guards],
        [GRAB + 0.04, change(crouch, { lean: 44 })],
        [GRAB + 0.25, change(crouch, { lean: 36 })],
        [GRAB + 0.7, stand],
      ]),
      {
        t,
        mood: s > 0.3 ? 'happy' : 'plain',
        ...(s > -0.06
          ? { hands: { right: [hx - 8, hy], left: [hx + 10, hy + 4] } }
          : {}),
      },
    );
    if (s > 0.2) drawBall(c, p, b, t);
    put(
      c,
      p,
      HIM,
      x,
      z,
      270,
      s > 0.35
        ? change(stand, { armR: [40, 50, 20], armL: [40, 50, 20] })
        : ready,
      {
        t,
        ...(!got && b[1] > 0.6 ? { hands: { right: [hx, hy - 8] } } : {}),
      },
    );
    if (s <= 0.2) drawBall(c, p, b, t);
    if (!got)
      ring(c, ...cam.at(x + 0.42, 0, z - 0.2), 40, t, {
        color: down ? '#4cf08a' : '#ff8a6a',
      });
    label(c, down ? 'Now!' : 'wait …', 640, 440, {
      size: 27,
      back: down ? '#15803f' : '#6d5a50',
      show: pop(t, TILL + 0.3) * (got ? 0 : 1),
    });
    burst(c, ...cam.at(x + 0.42, 0.2, z - 0.2), between(s, 0, 0.35), 50);
    stamp(c, 'tick', 720, 150, pop(s, 0.4));
    label(c, 'Stolen!', 720, 214, { show: pop(s, 0.45), size: 28, back: BLUE });
  }
  cut(c, t, TILL);
}

// ---- 6: free throws and the shootout

const LINE = look([1, 2.3, -4.5], [0.05, 2.02, -12.4], 47),
  RACK = look([1.1, 2.3, -1.9], [0.05, 1.95, -12.4], 40);
/** The green of the free throws and of the arc, as shooting.ts works it out on Easy. */
const THROW: Zone = { green: [0.55, 0.73], fair: [0.52, 0.75] },
  LONG: Zone = { green: [0.8, 0.97], fair: [0.78, 0.99] };
const NEXT = 4.75;
/** The stand with the balls at the right of you. */
function rack(c: C, { cam }: Place, x: number, z: number, balls: number) {
  const bar2 = (a: Spot, b: Spot, w: number, color: string) => {
    line(c, ...cam.at(...a), ...cam.at(...b), ink.dark, w + 3);
    line(c, ...cam.at(...a), ...cam.at(...b), color, w);
  };
  for (const e of [-0.6, 0.6]) {
    for (const s of [-0.2, 0.2])
      bar2([x + s, 0, z + e], [x + s * 0.4, 0.78, z + e], 4, '#4a4f5c');
  }
  for (const s of [-0.09, 0.09])
    bar2([x + s, 0.78, z - 0.6], [x + s, 0.78, z + 0.6], 5, RED);
  for (let i = 0; i < balls; i += 1)
    drawBall(
      c,
      { cam, far: 0 },
      [x, 0.92, z + 0.42 - 0.28 * (balls - 1 - i)],
      i * 0.13,
    );
}
function alone(c: C, t: number) {
  const free = t < NEXT;
  const p = free ? LINE : RACK,
    { cam } = p;
  const z = free ? -7.98 : -5.55,
    press = free ? 2.1 : 5.75,
    zone = free ? THROW : LONG,
    stop2 = free ? 0.64 : 0.88,
    end = stop2 * 1.65,
    FLY = free ? 0.8 : 0.95;
  const s = t - press,
    held = s >= 0 && s < end,
    lands = end + FLY,
    after = s - lands;
  place(c, t, p, {
    joy: between(after, 0, 0.3),
    shake: Math.sin(t * 26) * during(after, 0, 0.5, 0.1),
  });
  const m = shooting(s, end, !free);
  const top = free ? 2.1 : 2.42;
  const start: Spot = [0.1, top, z - 0.3];
  const way = (u: number): Spot =>
    flight(
      start,
      RIM,
      free ? 1.05 : 1.3,
      Math.max(0, Math.min(1, (u - end) / FLY)),
    );
  const b: Spot =
    s < end
      ? [0.1, s < 0 ? 1.14 : m.up, z - (s < 0 ? 0.36 : m.ahead)]
      : s < lands
        ? way(s)
        : falls(RIM, after, free ? -0.5 : 0.3, 0.5);
  if (free)
    // The friend under the ring gives the balls back.
    put(c, p, FRIEND, -2.1, -11.2, 60, after > 0 ? cheer : ready, {
      t,
      mood: 'happy',
    });
  if (s > end && s < lands)
    trail(
      c,
      (u) => cam.at(...way(s + u - t)),
      t,
      BALL * cam.px(...b),
      ink.yellow,
    );
  drawBall(c, p, b, t);
  put(c, p, YOU, 0, z, 270, s < 0 ? ready : s < end + 0.75 ? m.pose : stand, {
    t,
  });
  if (!free) rack(c, p, 0.95, z - 0.1, 3);
  // The yellow circle goes where the mouse goes.
  const [rx, ry] = cam.at(...RIM);
  const off = free
    ? ([
        through(t, [
          [0.5, 0],
          [0.95, 150],
          [1.25, 150],
          [1.85, 0],
        ]),
        through(t, [
          [0.5, 0],
          [0.95, -40],
          [1.25, -40],
          [1.85, 0],
        ]),
      ] as const)
    : ([4 * Math.sin(t * 3), 3 * Math.cos(t * 2.3)] as const);
  const lost = Math.hypot(...off) > 26;
  if (s < end) {
    circle(
      c,
      rx + off[0],
      ry - 6 + off[1],
      17,
      undefined,
      'rgba(16,20,48,.55)',
      9,
    );
    circle(c, rx + off[0], ry - 6 + off[1], 17, undefined, '#ffc928', 5.5);
  }
  bar(c, lost ? undefined : zone, held ? s / 1.65 : s < 0 ? 0 : stop2, held, {
    x: 520,
  });
  if (free)
    mouse(c, 138, 440, {
      left: held ? 1 : 0,
      moved: [off[0] * 0.24, off[1] * 0.4],
      color: '#ff8a2e',
    });
  else button(c, 138, 440, held ? 1 : 0, 1.1);
  label(c, free ? 'Free throws' : '60-second shootout', 480, 38, {
    size: 26,
    back: BLUE,
  });
  if (!free) {
    // The clock of the strip.
    plate(c, 60, 84, 128, 62, LAMP);
    text(c, String(60 - Math.floor(7 + (t - NEXT))), 124, 108, {
      size: 34,
      color: '#101a33',
      weight: 800,
    });
    text(c, 'seconds', 124, 134, { size: 18, color: '#101a33' });
  }
  stamp(c, 'tick', rx + 130, ry + 20, pop(after, 0.12));
  cut(c, t, NEXT);
}

const tutorial: Tutorial = {
  id: 'basketball',
  theme: { back: '#2a1a12', main: '#d9722e', accent: '#ffd23f' },
  steps: [
    {
      title: 'Throw it into the ring',
      text: 'The ball must fall through the ring from above: 2 points, or 3 from outside the white arc. In 1 v 1 the first to 11 wins.',
      seconds: 8,
      draw: aimOfGame,
    },
    {
      title: 'Hold, let go in the green',
      text: 'Hold the left mouse button. A ball runs along the bar. Let go when it is in the green part, and the shot goes in.',
      seconds: 6.6,
      keys: [{ key: 'Hold left mouse', down: [[PRESS, PRESS + RIGHT * SLOW]] }],
      draw: inGreen,
    },
    {
      title: 'Not too early, not too late',
      text: 'A quick click is always too early. Let go before the green and the ball falls short. Wait too long and it flies too far.',
      seconds: 8.6,
      keys: [
        {
          key: 'Hold left mouse',
          down: [
            [EARLY.press, EARLY.press + EARLY.at * SLOW],
            [LATE.press, LATE.press + LATE.at * SLOW],
          ],
        },
      ],
      draw: wrong,
    },
    {
      title: 'Get past him, then shoot',
      text: 'When he stands close, the green is tiny and he blocks. Run at him, press Space to dribble past, then shoot when you are free.',
      seconds: 9,
      keys: [
        { key: 'WASD', down: [[3.65, 5.4]] },
        { key: 'Space', down: [[GATE.cross, GATE.cross + 0.25]] },
        { key: 'Hold left mouse', down: [GATE.hold, GATE.shoot] },
      ],
      draw: past,
    },
    {
      title: 'His ball: stop him',
      text: 'Stay between him and the ring. Press Space when he shoots. Press F to steal the ball when it is down at the ground.',
      seconds: 8.8,
      keys: [
        { key: 'WASD', down: [[0.4, 2.8]] },
        { key: 'Space', down: [[JUMP, JUMP + 0.25]] },
        { key: 'F', down: [[GRAB, GRAB + 0.25]] },
      ],
      draw: stop,
    },
    {
      title: 'Shots without an opponent',
      text: 'Keep the yellow circle on the ring with the mouse, then hold and let go in the green. From far away the green is further right.',
      seconds: 9,
      keys: [
        { key: 'Mouse', down: [[0.5, 1.85]] },
        {
          key: 'Hold left mouse',
          down: [
            [2.1, 2.1 + 0.64 * 1.65],
            [5.75, 5.75 + 0.88 * 1.65],
          ],
        },
      ],
      draw: alone,
    },
  ],
};
export default tutorial;
