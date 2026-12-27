import { fly, toss } from '../../minigames/classroom/throw';
import type { Ball } from '../../minigames/classroom/throw';
import {
  at,
  ball,
  between,
  box,
  burst,
  change,
  clear,
  circle,
  confetti,
  during,
  ease,
  fingers,
  hand,
  ink,
  label,
  lerp,
  line,
  looks,
  mouse,
  oval,
  poses,
  pop,
  ring,
  shake,
  sit,
  speech,
  stamp,
  text,
} from '../kit';
import type { C, Camera, Joints, Look, Point, Spot } from '../kit';
import type { Tutorial } from '../types';
import {
  EYE,
  bars,
  bin,
  blinkOut,
  classroom,
  desk,
  gaze,
  pupil,
  seat,
  slip,
  stiff,
  teacher,
  watched,
  writing,
} from './class/room';

// Paper throw (src/minigames/classroom/paperthrow.ts): five things, sixteen
// sheets. The paper here flies with the numbers of the game itself (throw.ts),
// so the dots and the ball go where they would go there.

type Id = 'bin' | 'sleeper' | 'bottle' | 'fan' | 'hand' | 'teacher';
const SPOTS: Record<Id, { at: Spot; r: number; name: string }> = {
  bin: { at: [-2.75, 0.42, 0.8], r: 0.26, name: 'Bin' },
  sleeper: { at: [-1.1, 0.98, 3.1], r: 0.24, name: 'Sleeper' },
  bottle: { at: [2.35, 0.94, 1.3], r: 0.17, name: 'Bottle' },
  fan: { at: [-0.3, 2.72, 2.4], r: 0.5, name: 'Fan' },
  hand: { at: [1.63, 1.54, 2.75], r: 0.17, name: 'Raised hand' },
  teacher: { at: [0.75, 1.35, 0.6], r: 0.2, name: '' },
};
const STILL = { x: 0, z: 0, fans: [] };
/** Seconds between two points of a flight. */
const TICK = 1 / 60;

/** Where the paper is at every tick, thrown with this power and view (degrees). */
function flight(yaw: number, pitch: number, power: number): Ball[] {
  const a = (yaw * Math.PI) / 180;
  const b = toss(
    EYE[0] + Math.cos(a) * 0.16,
    1.48,
    EYE[2] - 0.34,
    a - 0.03,
    (pitch * Math.PI) / 180,
    power,
  );
  const way = [{ ...b }];
  for (let i = 0; i < 110 && b.y > 0.04 && b.z > 0.15; i += 1) {
    for (let j = 0; j < 2; j += 1) fly(b, STILL, TICK / 2);
    way.push({ ...b });
  }
  return way;
}
interface Aim {
  yaw: number;
  pitch: number;
  power: number;
  way: Ball[];
  /** Tick of the hit. */
  hit: number;
}
const known = new Map<Id, Aim>();
/** The throw that hits: one looks at the thing and only the power is searched. */
function aimed(id: Id): Aim {
  let best = known.get(id);
  if (best) return best;
  const [x, y, z] = SPOTS[id].at;
  let least = Infinity;
  const far = Math.hypot(x - EYE[0], EYE[2] - z);
  const pitch =
    (Math.atan2(y - 1.44, far) * 180) / Math.PI + (id === 'fan' ? 4 : 0);
  for (let turn = -4; turn <= 4; turn += 0.5)
    for (let power = 0.02; power < 1; power += 0.02) {
      const yaw = (Math.atan2(x - EYE[0], EYE[2] - z) * 180) / Math.PI + turn;
      const way = flight(yaw, pitch, power);
      way.forEach((p, i) => {
        // Into the bin only from above.
        const d = Math.hypot(p.x - x, p.y - y, p.z - z) + (p.vy > 0 ? 0.1 : 0);
        if (d < least) {
          least = d;
          best = { yaw, pitch, power, way, hit: i };
        }
      });
    }
  known.set(id, best!);
  return best!;
}
/** Seconds that the paper is in the air. */
const airOf = (id: Id) => aimed(id).hit * TICK;

/** The paper `s` seconds after the hand has opened. */
function paperAt(
  c: C,
  cam: Camera,
  way: readonly Ball[],
  s: number,
  end: number,
) {
  if (s < 0 || s / TICK > end) return;
  const put = (k: number): [Point, number] => {
    const p = way[Math.max(0, Math.min(way.length - 1, Math.floor(k)))]!;
    return [cam.at(p.x, p.y, p.z), cam.px(p.x, p.y, p.z)];
  };
  for (let i = 8; i > 0; i -= 1) {
    const k = s / TICK - i;
    if (k < 0) continue;
    const [[x, y], px] = put(k);
    circle(c, x, y, Math.min(20, 0.055 * px), clear('#fffaf0', 0.3 - i * 0.03));
  }
  const [[x, y], px] = put(s / TICK);
  ball(c, 'paper', x, y, Math.min(24, Math.max(8, 0.06 * px)), s * 2.4);
}
/** The dots of the game: eighteen of them, three quarters of a second ahead. */
function dots(c: C, cam: Camera, yaw: number, pitch: number, power: number) {
  const way = flight(yaw, pitch, power);
  for (let i = 17; i >= 0; i -= 1) {
    const p = way[Math.round((i + 1) * 2.55)];
    if (!p) continue;
    const [x, y] = cam.at(p.x, p.y, p.z),
      r = Math.min(10, Math.max(4.2, 0.02 * cam.px(p.x, p.y, p.z)));
    circle(c, x, y, r, '#ffc978', '#7a5320', 1.6);
  }
}

const SLEEPER: Look = { ...looks.boyTwo, glasses: false, top: '#5f7d4e' };
const TIPU: Look = { ...looks.boy, top: '#c77b3b' };
const asleep = change(sit, {
  lean: 66,
  head: 40,
  armR: [96, 26, 92, -50],
  armL: [96, 26, 92, -50],
});
interface Scene {
  t: number;
  cam: Camera;
  round?: number;
  writes?: number;
  x?: number;
  mood?: 'plain' | 'angry';
  /** What has been hit already, or 0..1 for the moment of it. */
  hits?: Partial<Record<Id, number>>;
  /** 0..1: the class cheers. */
  joy?: number;
  up?: number;
}
function lesson(c: C, s: Scene): { sir: Joints; tipu: Joints } {
  const { t, cam, hits = {}, joy = 0, up = 0 } = s;
  classroom(c, cam);
  // The fan under the ceiling.
  const [fx, fy] = cam.at(...SPOTS.fan.at),
    fp = cam.px(...SPOTS.fan.at),
    [, top] = cam.at(SPOTS.fan.at[0], 3.1, SPOTS.fan.at[2]);
  line(c, fx, top, fx, fy, '#5d6470', 0.045 * fp);
  const shakes = Math.sin(t * 40) * 5 * during(hits.fan ?? 0, 0.02, 0.9);
  at(c, fx, fy, { turn: shakes }, () => {
    for (let i = 0; i < 3; i += 1) {
      const a = t * 7 + (i * Math.PI * 2) / 3,
        x = Math.cos(a) * 0.5 * fp,
        y = Math.sin(a) * 0.12 * fp;
      line(c, 0, 0, x, y, '#4c525d', 0.085 * fp);
      line(c, 0, 0, x, y, '#e8e4d8', 0.06 * fp);
    }
    oval(c, 0, 0, 0.11 * fp, 0.06 * fp, '#8e95a3', '#3a4050', 2);
  });
  bin(c, cam, SPOTS.bin.at[0], SPOTS.bin.at[2], hits.bin ?? 0);
  const sir = teacher(c, cam, {
    x: s.x ?? 0.75,
    t,
    round: s.round ?? 0,
    writes: s.writes ?? 1,
    mood: s.mood ?? 'plain',
  });
  // The front desk with the bottle.
  const [bx, , bz] = SPOTS.bottle.at;
  desk(c, cam, bx, bz + 0.3, 0.62);
  const fall = hits.bottle ?? 0,
    [px, py] = cam.at(bx, 0.74, bz),
    bp = cam.px(bx, 0.8, bz);
  at(
    c,
    px + fall * 0.3 * bp,
    py - fall * 0.04 * bp,
    { turn: 90 * ease.out(Math.min(1, fall * 1.6)) },
    () => {
      const w = 0.095 * bp,
        h = 0.3 * bp;
      box(c, -w / 2, -h, w, h, w * 0.25, '#63b4d6', ink.dark, 2);
      box(c, -w * 0.3, -h * 0.9, w * 0.2, h * 0.7, 2, 'rgba(255,255,255,.55)');
      box(c, -w * 0.3, -h * 1.2, w * 0.6, h * 0.22, 2, '#d2452f', ink.dark, 2);
    },
  );
  const calm = poses(up, [
    [0, writing],
    [1, stiff],
  ]);
  const cheering = change(sit, { armR: [160, 24, 20], armL: [156, 24, 24] });
  const pose = poses(joy, [
    [0, calm],
    [1, cheering],
  ]);
  for (const [x, look] of [
    [-2.55, looks.girl],
    [2.75, looks.boyThree],
  ] as const)
    pupil(c, cam, x, 2.6, look, t, { pose });
  // Tipu holds a hand up and looks round for the paper.
  const caught = hits.hand ?? 0;
  const tipu = pupil(c, cam, 1.26, 2.85, TIPU, t, {
    turn: 292,
    pose: change(joy > 0.5 ? cheering : sit, {
      look: 60,
      armR: [168 + 3 * Math.sin(t * 5), 14, 8],
    }),
  });
  if (caught > 0) ball(c, 'paper', tipu.right[0], tipu.right[1] - 12, 11);
  const awake = hits.sleeper ?? 0;
  const he = pupil(c, cam, SPOTS.sleeper.at[0], 3.2, SLEEPER, t, {
    pose: poses(awake, [
      [0, asleep],
      [0.5, change(stiff, { armR: [150, 20, 30], armL: [140, 24, 40] })],
      [1, joy > 0.5 ? cheering : stiff],
    ]),
  });
  if (awake < 0.1)
    for (let i = 0; i < 3; i += 1) {
      const k = (t * 0.45 + i / 3) % 1;
      at(
        c,
        he.head[0] + 26 + k * 34,
        he.head[1] - 14 - k * 58,
        { size: 0.7 + k * 0.6, alpha: Math.sin(k * Math.PI) },
        () =>
          text(c, 'z', 0, 0, { size: 28, color: ink.white, edge: ink.dark }),
      );
    }
  // Your own desk.
  box(c, -20, 512, 1000, 50, 10, '#a5673f', '#4a2b1c', 3);
  box(c, -20, 516, 1000, 6, 3, 'rgba(255,236,204,.35)');
  return { sir, tipu };
}
/** Your hand: `up` 0 behind the desk, 0.4 rests with the paper, 1 ready to throw. */
function arm(c: C, t: number, up: number, open = 0, holds = true) {
  const x = lerp(836, 792, up) - open * 70,
    y = lerp(700, 512, up) - open * 30,
    tremble = up > 0.9 ? Math.sin(t * 40) * 1.2 : 0;
  hand(c, {
    x: x + tremble,
    y,
    size: 158,
    turn: lerp(262, 282, up) - open * 34,
    shape: open > 0.3 ? fingers.open : fingers.grip,
    sleeve: ink.teal,
    arm: 1.2,
    hold: () => {
      if (holds && open <= 0) ball(c, 'paper', 116, 8, 30, 0.1);
    },
  });
}
/** The ring round what is next, as in the game. */
function mark(c: C, cam: Camera, id: Id, t: number, show = 1) {
  const s = SPOTS[id],
    [x, y] = cam.at(...s.at);
  ring(c, x, y, Math.max(22, (s.r + 0.06) * cam.px(...s.at)), t, {
    flat: id === 'fan' ? 0.4 : 1,
    color: '#ffc978',
    show,
  });
  return [x, y] as const;
}
const DOTTED = ['bin', 'sleeper', 'bottle', 'fan', 'hand'] as const;
const panel = (c: C, sheets: number, hit: number, hop = 0) =>
  slip(
    c,
    undefined,
    [
      ['Sheets', String(sheets), sheets < 4 || hop > 0],
      ['Hit', '●'.repeat(hit) + '○'.repeat(5 - hit)],
    ],
    hop,
  );
/** Power goes up in 1.15 s, and then down again. */
const wave = (s: number) => {
  const k = (s / 1.15) % 2;
  return k < 1 ? k : 2 - k;
};
/** How long to hold for the throw that hits. */
const holdFor = (id: Id) => aimed(id).power * 1.15;

// ---- 1

const EACH = 1.15,
  FIRST = 0.5;
function five(c: C, t: number) {
  const cam = seat(-1, 2, 70);
  const hits: Partial<Record<Id, number>> = {};
  DOTTED.forEach((id, i) => {
    hits[id] = between(t, FIRST + i * EACH + 0.72, FIRST + i * EACH + 1.3);
  });
  const { sir } = lesson(c, { t, cam, hits, joy: between(t, 6.4, 6.8) });
  let done = 0;
  DOTTED.forEach((id, i) => {
    const from = FIRST + i * EACH;
    if (t < from) return;
    const hit = from + 0.72,
      now = during(t, from, from + EACH + 0.1, 0.15);
    const [x, y] = mark(c, cam, id, t, now);
    const { way, hit: end } = aimed(id);
    // Quicker than real: five throws in a few seconds.
    paperAt(c, cam, way, (t - from - 0.2) * ((end * TICK) / 0.52), end);
    burst(c, x, y, between(t, hit, hit + 0.4), 52);
    label(
      c,
      SPOTS[id].name,
      x,
      y + (id === 'fan' ? 58 : id === 'bin' ? -56 : -66),
      {
        show: now,
        back: '#9a5a1e',
        size: 24,
      },
    );
    if (t > hit) done += 1;
  });
  panel(c, 16 - done, done);
  if (t > 6.5)
    speech(c, '?', sir.head[0], sir.head[1] - 16, {
      show: pop(t, 6.5),
      up: 10,
      size: 26,
    });
}

// ---- 2

function aiming(c: C, t: number) {
  const a = aimed('bin');
  const k = between(t, 1, 2.6),
    yaw = lerp(6, a.yaw, k),
    pitch = lerp(-2, a.pitch, k);
  const cam = seat(yaw * 0.8, pitch - 4);
  lesson(c, { t, cam });
  mark(c, cam, 'bin', t);
  const from = 3.2,
    on = t > from;
  // Up to the right power, and it stays there: the picture explains the dots.
  const power = Math.min(a.power, wave(Math.min(1.15, (t - from) * 0.42)));
  arm(c, t, on ? between(t, from, from + 0.2) * 0.6 + 0.4 : 0.4);
  if (on) dots(c, cam, yaw, pitch, power);
  panel(c, 16, 0);
  bars(c, [
    ['Noticed', 0],
    ...(on ? [['Power', power, '#4fc4cf'] as const] : []),
  ]);
  mouse(c, 120, 440, {
    arrows: 'xy',
    moved: [lerp(26, -30, k), lerp(-10, 8, k)],
    size: 0.95 * (pop(t, 0.3) - between(t, 2.9, 3.1)),
  });
  label(c, 'The paper flies along the dots', 480, 482, {
    show: pop(t, from + 0.9),
    back: '#9a5a1e',
    size: 24,
  });
}

// ---- 3

function letGo(c: C, t: number) {
  const a = aimed('bin'),
    cam = seat(a.yaw * 0.72, a.pitch - 2);
  const soon = 0.32,
    one = 0.7,
    off1 = one + soon * 1.8,
    two = 4.2,
    off2 = two + holdFor('bin') * 1.8,
    land2 = off2 + airOf('bin');
  // Slowed down a little, so that one can follow it.
  lesson(c, {
    t,
    cam,
    hits: { bin: between(t, land2, land2 + 0.15) },
    joy: between(t, land2 + 0.3, land2 + 0.6),
  });
  mark(c, cam, 'bin', t, 1 - between(t, land2, land2 + 0.2));
  const first = t < 3.6,
    from = first ? one : two,
    off = first ? off1 : off2;
  const holds = t > from && t < off,
    power = wave((t - from) / 1.8);
  if (holds) dots(c, cam, a.yaw, a.pitch, power);
  const weak = soon / 1.15,
    short = flight(a.yaw, a.pitch, weak);
  if (first) paperAt(c, cam, short, t - off1, short.length - 1);
  else paperAt(c, cam, a.way, t - off2, a.hit);
  const fell = off1 + short.length * TICK;
  const end = short[short.length - 1]!,
    [sx, sy] = cam.at(end.x, 0.05, end.z);
  if (first && t > fell) {
    ball(c, 'paper', sx, sy, 13);
    stamp(c, 'cross', sx, sy - 60, pop(t, fell + 0.1), 36);
    label(c, 'Too early: too short', 480, 482, {
      show: pop(t, fell + 0.1) - between(t, 3.4, 3.6),
      back: '#c9482f',
      size: 24,
    });
  }
  const [x, y] = cam.at(...SPOTS.bin.at);
  burst(c, x, y, between(t, land2, land2 + 0.45), 70);
  stamp(c, 'tick', x + 10, y - 96, pop(t, land2 + 0.15), 44);
  label(c, 'The dots end in the ring: let go!', 480, 482, {
    show: pop(t, off2 - 0.35) - between(t, land2 + 1.5, land2 + 1.7),
    back: '#0f8a5f',
    size: 24,
  });
  arm(
    c,
    t,
    holds ? 0.4 + 0.6 * between(t, from, from + 0.2) : 0.4,
    during(t, off, off + 0.55, 0.12),
    t < off || t > off + 0.6,
  );
  panel(c, t < off1 ? 16 : t < off2 ? 15 : 14, t > land2 ? 1 : 0);
  bars(c, [
    ['Noticed', 0],
    ...(holds ? [['Power', power, '#4fc4cf'] as const] : []),
  ]);
}
const THIRD = (() => {
  const two = 4.2;
  return { one: [0.7, 0.7 + 0.32 * 1.8], two: [two, 0] } as const;
})();

// ---- 4

function armDown(c: C, t: number) {
  const [dx, dy] = shake(t, 3.1, 8);
  c.translate(dx, dy);
  const first = t < 4.3,
    a = aimed('bottle'),
    cam = seat(a.yaw * 0.4, -4);
  const round = first ? between(t, 1.3, 1.9) : between(t, 5.9, 6.6);
  const { sir } = lesson(c, {
    t,
    cam,
    x: -0.4,
    round,
    writes: first ? 1 - between(t, 1, 1.3) : 1 - between(t, 5.6, 5.9),
    up: first ? between(t, 1.2, 1.6) : between(t, 5.7, 6),
    mood: first && t > 3 ? 'angry' : 'plain',
  });
  mark(c, cam, 'bottle', t);
  gaze(c, sir.head, Math.max(0, round - 0.5) * 0.7);
  const holds = first ? t > 0.5 && t < 3.1 : t > 4.7 && t < 5.95;
  const s = t - (first ? 0.5 : 4.7);
  if (holds) dots(c, cam, a.yaw, a.pitch, wave(s));
  const up = first
    ? 0.4 + 0.6 * between(t, 0.5, 0.7) - 0.6 * between(t, 3.2, 3.5)
    : 0.4 + 0.6 * between(t, 4.7, 4.9) - between(t, 5.95, 6.2);
  arm(c, t, up);
  const seen = first ? between(t, 1.7, 3.1, ease.linear) : 0;
  watched(c, first ? between(t, 1.7, 2.2) : 0);
  panel(c, t > 3.1 ? 12 : 14, 1, first ? during(t, 3.1, 3.7, 0.15) : 0);
  bars(c, [
    ['Noticed', seen],
    ...(holds ? [['Power', wave(s), '#4fc4cf'] as const] : []),
  ]);
  stamp(c, 'cross', 480, 250, first ? pop(t, 3.15) : 0, 52);
  label(c, 'Caught: 2 sheets less', 480, 482, {
    show: first ? pop(t, 3.2) : 0,
    back: '#c9482f',
    size: 24,
  });
  blinkOut(c, t, 4.3);
  if (first) return;
  label(c, 'Arm down, sit still', 480, 482, {
    show: pop(t, 6.05),
    back: '#0f8a5f',
    size: 24,
  });
  stamp(c, 'tick', 480, 250, pop(t, 7), 52);
}

// ---- 5

function notHim(c: C, t: number) {
  const off1 = 1,
    hit1 = off1 + airOf('teacher');
  const [dx, dy] = shake(t, hit1, 10, 0.6);
  c.translate(dx, dy);
  const first = t < 4,
    two = 5.7,
    hit2 = two + airOf('bottle');
  const a = aimed(first ? 'teacher' : 'bottle'),
    cam = seat(aimed('bottle').yaw * 0.45, -4);
  const { sir } = lesson(c, {
    t,
    cam,
    // He writes on, and the way is free.
    x: first ? 0.75 : through2(t),
    round: first ? between(t, hit1 + 0.15, hit1 + 0.55) : 0,
    writes: first ? 1 - between(t, hit1, hit1 + 0.15) : 1,
    mood: first ? 'angry' : 'plain',
    up: first ? between(t, hit1, hit1 + 0.2) : 0,
    hits: { bin: 1, sleeper: 1, bottle: between(t, hit2, hit2 + 0.6) },
    joy: first ? 0 : between(t, hit2 + 0.3, hit2 + 0.6),
  });
  mark(c, cam, 'bottle', t, first ? 0.6 : 1 - between(t, hit2, hit2 + 0.2));
  const off = first ? off1 : two,
    from = first ? 0.35 : 4.6,
    holds = t > from && t < off;
  if (holds)
    dots(c, cam, a.yaw, a.pitch, a.power * between(t, from, off - 0.15));
  paperAt(c, cam, a.way, t - off, a.hit);
  if (first) {
    const [x, y] = cam.at(...SPOTS.teacher.at);
    burst(c, x, y, between(t, hit1, hit1 + 0.45), 80, '#ff8a6a');
    watched(c, between(t, hit1 + 0.2, hit1 + 0.7));
    if (t > hit1 + 0.7)
      speech(c, 'Out of my class!', sir.head[0], sir.head[1] - 16, {
        show: pop(t, hit1 + 0.7),
        up: 12,
        aside: -110,
        size: 26,
      });
    stamp(c, 'cross', 480, 330, pop(t, hit1 + 1), 56);
  } else {
    const [x, y] = cam.at(...SPOTS.bottle.at);
    burst(c, x, y, between(t, hit2, hit2 + 0.45), 60);
    label(c, 'The way is free', 480, 482, {
      show: pop(t, 4.5) - between(t, two, two + 0.2),
      back: '#0f8a5f',
      size: 24,
    });
    stamp(c, 'tick', x - 10, y - 90, pop(t, hit2 + 0.2), 44);
  }
  arm(
    c,
    t,
    holds ? 0.4 + 0.6 * between(t, from, from + 0.2) : 0.4,
    during(t, off, off + 0.55, 0.12),
    t < off || t > off + 0.6,
  );
  panel(
    c,
    t < off1 ? 11 : t < 4 ? 10 : t < two ? 11 : 10,
    first || t < hit2 ? 2 : 3,
  );
  bars(c, [['Noticed', 0]]);
  blinkOut(c, t, 4);
}
const through2 = (t: number) => lerp(0.6, -0.7, between(t, 3.9, 5.2));

// ---- 6

function won(c: C, t: number) {
  const a = aimed('hand'),
    cam = seat(a.yaw * 0.5, -1);
  const from = 0.6,
    off = 1.7,
    hit = off + airOf('hand');
  const joy = between(t, hit + 0.4, hit + 0.8);
  const { tipu } = lesson(c, {
    t,
    cam,
    x: -0.8,
    joy,
    hits: { bin: 1, sleeper: 1, bottle: 1, hand: t > hit ? 1 : 0 },
  });
  mark(c, cam, 'hand', t, 1 - between(t, hit, hit + 0.2));
  const holds = t > from && t < off;
  if (holds)
    dots(c, cam, a.yaw, a.pitch, a.power * between(t, from, off - 0.15));
  paperAt(c, cam, a.way, t - off, a.hit);
  const [x, y] = cam.at(...SPOTS.hand.at);
  burst(c, x, y, between(t, hit, hit + 0.45), 60);
  if (t > hit + 0.35)
    speech(c, 'Howzat!', tipu.head[0], tipu.head[1] - 14, {
      show: pop(t, hit + 0.35),
      up: 26,
      aside: 90,
      size: 26,
    });
  arm(
    c,
    t,
    holds ? 0.4 + 0.6 * between(t, from, from + 0.2) : 0.4,
    during(t, off, off + 0.55, 0.12),
    t < off,
  );
  panel(c, t < off ? 4 : 3, t > hit ? 5 : 4);
  bars(c, [['Noticed', 0]]);
  stamp(c, 'tick', 480, 300, pop(t, hit + 0.8), 62);
  confetti(c, t, hit + 0.8);
}

const right = THIRD.two[0] + holdFor('bin') * 1.8;
const tutorial: Tutorial = {
  id: 'paperthrow',
  theme: { back: '#2a3b2c', main: '#9a6a3f', accent: '#ffc978' },
  steps: [
    {
      title: 'Hit five things',
      text: 'Throw balls of paper from your chair: at the bin, the sleeper, the bottle, the fan and a raised hand.',
      seconds: 7.6,
      draw: five,
    },
    {
      title: 'Aim, then hold Space',
      text: 'Turn to the yellow ring with the mouse or the arrow keys. Hold Space: dots show where the paper will fly.',
      seconds: 7,
      keys: [
        { key: 'Mouse', down: [[1, 2.6]] },
        { key: 'Hold Space', down: [[3.2, 7]] },
      ],
      draw: aiming,
    },
    {
      title: 'Let go in the ring',
      text: 'The longer you hold, the farther it flies, then the power falls again. Let go when the dots end in the ring.',
      seconds: 8.6,
      keys: [{ key: 'Hold Space', down: [THIRD.one, [THIRD.two[0], right]] }],
      draw: letGo,
    },
    {
      title: 'He turns: press Q',
      text: 'The teacher looks round? Press Q and the arm goes down. Caught once: two sheets less. Twice: you are out.',
      seconds: 8.4,
      keys: [
        {
          key: 'Hold Space',
          down: [
            [0.5, 3.1],
            [4.7, 5.95],
          ],
        },
        { key: 'Q', down: [[5.85, 6.2]] },
      ],
      draw: armDown,
    },
    {
      title: 'Never hit the teacher',
      text: 'Paper on the teacher ends the game at once. He walks along the board: wait until the way is free.',
      seconds: 8,
      keys: [
        {
          key: 'Hold Space',
          down: [
            [0.35, 1],
            [4.6, 5.7],
          ],
        },
      ],
      draw: notHim,
    },
    {
      title: 'All five before the paper ends',
      text: 'You have 16 sheets. Hit all five things before they are gone, and the class cheers for you.',
      seconds: 6,
      keys: [{ key: 'Hold Space', down: [[0.6, 1.7]] }],
      draw: won,
    },
  ],
};
export default tutorial;
