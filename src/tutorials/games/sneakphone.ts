import {
  at,
  between,
  box,
  during,
  ease,
  glow,
  ink,
  label,
  lerp,
  phone,
  poses,
  pop,
  ring,
  shake,
  sparkle,
  speech,
  spotlight,
  stamp,
  text,
  timer,
  waves,
  circle,
  oval,
  shade,
} from '../kit';
import type { C } from '../kit';
import type { Tutorial } from '../types';
import {
  FAR_ROW,
  NEAR_ROW,
  blinkOut,
  classroom,
  gaze,
  pupil,
  seat,
  slip,
  stiff,
  teacher,
  writing,
} from './class/room';

// Don't get caught (src/minigames/classroom/sneak.ts): hold Space and the phone
// saves courses, answer its arrows, let go and it is hidden. The numbers are those
// of the game: a quarter of a second to hide, the shoe right after the marker,
// three seconds of ringing, seen twice and it is over.

const COURSES = [
  'Operating Systems',
  'Linear Algebra',
  'Databases',
  'Technical Writing',
  'Digital Logic',
] as const;

/** Arrows that a course asks for, as in courses.ts. */
const ASKS = [1, 2, 2, 3, 3] as const;
/** From here on somebody whispers. */
const BRIGHT = 0.62;

interface Page {
  /** Courses that are safe, and the bar of the next one 0..1. */
  done: number;
  part?: number;
  left: number;
  /** The thumb is on it. */
  holds?: boolean;
  call?: boolean;
  /** Waits for this arrow (degrees from up), with this share of its time. */
  ask?: readonly [turn: number, left: number] | undefined;
  /** How much of its light is on the wall, 0..1. */
  light?: number;
  t: number;
}
/** The registration page as phone.ts paints it; small phones get bars for names. */
function page(c: C, w: number, p: Page) {
  const big = w > 180;
  at(c, 0, 0, { size: w / 288 }, () => {
    c.translate(-144, -288);
    c.fillStyle = '#eef3f4';
    c.fillRect(0, 0, 288, 576);
    c.fillStyle = '#12202c';
    c.fillRect(0, 0, 288, 92);
    text(c, big ? 'Registration' : 'Register', 16, 47, {
      size: big ? 31 : 44,
      align: 'left',
      color: ink.white,
    });
    text(c, String(Math.ceil(p.left)), 272, 48, {
      size: big ? 42 : 52,
      align: 'right',
      color: p.left < 15 ? '#ff8a7e' : ink.white,
    });
    if (big || p.light) {
      const full = Math.min(1, p.light ?? 0.2);
      box(c, 16, 68, 170, 14, 3, '#33485a');
      box(c, 16, 68, 170 * full, 14, 3, full > BRIGHT ? '#ff8a7e' : '#ffd27a');
      box(c, 16 + 170 * BRIGHT, 64, 4, 22, 1, ink.white);
    }
    COURSES.forEach((name, i) => {
      const y = 104 + i * 62,
        safe = i < p.done,
        now = i === p.done;
      box(
        c,
        10,
        y,
        268,
        54,
        9,
        safe ? '#c9efd9' : now ? '#ffffff' : '#dfe7ea',
        now ? '#12202c' : undefined,
        3,
      );
      if (now && p.part)
        box(c, 13, y + 3, 262 * Math.min(1, p.part), 48, 8, '#ffc65c');
      for (let n = 1; n <= ASKS[i]!; n += 1)
        box(c, 11 + (264 * n) / (ASKS[i]! + 1), y + 36, 6, 18, 0, '#12202c');
      const color = safe ? '#0f8a5f' : now ? '#12202c' : '#8a9aa3';
      c.lineWidth = big ? 4.5 : 7;
      c.strokeStyle = color;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.beginPath();
      if (safe) {
        c.moveTo(20, y + 28);
        c.lineTo(28, y + 37);
        c.lineTo(43, y + 17);
      } else c.arc(31, y + 27, 9, 0, Math.PI * 2);
      c.stroke();
      if (big) text(c, name, 54, y + 28, { size: 25, align: 'left', color });
      else box(c, 60, y + 19, 110 + ((i * 47) % 70), 15, 7, color);
    });
    const all = p.done > 4;
    box(
      c,
      10,
      428,
      268,
      big ? 76 : 100,
      14,
      all ? '#0f8a5f' : p.holds ? '#d18b12' : '#12202c',
    );
    text(
      c,
      all ? 'All saved' : p.holds ? 'Saving' : 'Hold',
      144,
      big ? 468 : 480,
      { size: big ? 32 : 52, color: ink.white },
    );
    if (p.ask) {
      const [turn, left] = p.ask,
        tone = left < 0.35 ? '#ff8a7e' : '#ffd27a';
      box(c, 6, 420, 276, 150, 14, '#12202c');
      box(c, 18, 552, 252 * left, 10, 3, tone);
      at(c, 144, 486, { turn }, () => {
        c.beginPath();
        c.moveTo(0, -56);
        for (const [ax, ay] of [
          [54, 4],
          [22, 4],
          [22, 54],
          [-22, 54],
          [-22, 4],
          [-54, 4],
        ] as const)
          c.lineTo(ax, ay);
        c.closePath();
        c.fillStyle = tone;
        c.fill();
      });
    }
    if (p.call) {
      const x = Math.sin(p.t * 60) * 4;
      box(c, 8 + x, 150, 272, 236, 22, '#b3261e');
      text(c, 'Ammi', 144 + x, 222, { size: 72, color: ink.white });
      text(c, 'calls', 144 + x, 282, { size: 46, color: '#ffd9b0' });
      text(c, 'Press E', 144 + x, 344, { size: 52, color: ink.white });
    }
  });
}
/** The phone in your hand: `up` 0 under the desk .. 1 in front of the face. */
function inHand(c: C, up: number, p: Page, w = 138, x = 480, y = 392) {
  if (up <= 0) return;
  const top = lerp(700, y, up);
  glow(c, x, top, w * 2.1, '#a9d8ff', 0.42 * up);
  // The hand comes from the lower right: palm behind the phone, one thumb on it.
  const skin = '#d39a6c',
    dark = shade(skin, -0.45),
    edge = Math.max(4, w * 0.036);
  const limb = (
    way: readonly [number, number, number, number, number, number],
    wide: number,
    fill: string,
    rim = dark,
  ) => {
    const [ax, ay, mx, my, bx, by] = way;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(x + ax * w, top + ay * w);
    c.quadraticCurveTo(x + mx * w, top + my * w, x + bx * w, top + by * w);
    c.strokeStyle = rim;
    c.lineWidth = wide * w + edge;
    c.stroke();
    c.strokeStyle = fill;
    c.lineWidth = wide * w;
    c.stroke();
  };
  limb([1.5, 2, 1.1, 1.6, 0.95, 1.42], 0.46, ink.teal, shade(ink.teal, -0.45));
  limb([0.88, 1.3, 0.7, 1.05, 0.34, 0.72], 0.5, skin);
  phone(c, x, top, w, { screen: () => page(c, w, p) });
  const lift = p.holds ? 0 : 0.05;
  limb([0.74, 1.12, 0.68, 0.66, 0.2, 0.68 - lift], 0.2, skin);
  // No line where the thumb grows out of the hand.
  circle(c, x + 0.77 * w, top + 1.13 * w, 0.125 * w, skin);
  // Its nail.
  at(c, x + 0.17 * w, top + (0.675 - lift) * w, { turn: 4 }, () =>
    oval(c, 0, 0, 0.055 * w, 0.045 * w, '#f0c9a4', dark, 1.4),
  );
}
/** Your own desk at the lower edge. */
function ownDesk(c: C) {
  box(c, 150, 500, 660, 60, 12, '#a5673f', '#4a2b1c', 3);
  box(c, 160, 504, 640, 7, 3, 'rgba(255,236,204,.35)');
}

interface Scene {
  t: number;
  /** 0 the teacher writes .. 1 looks at you. */
  round?: number;
  writes?: number;
  /** 0 bent over the paper .. 1 the class sits up straight. */
  up?: number;
  mood?: 'plain' | 'angry' | 'happy';
  x?: number;
  dark?: number;
  joy?: number;
  /** The class representative at the left turns round, 0..1. */
  cr?: number;
}
/** The dark lesson with its one lamp over the board. */
function lesson(c: C, s: Scene) {
  const cam = seat(0, -5.5);
  const { t, round = 0, up = 0, dark = 0.8, x = 1.0 } = s;
  classroom(c, cam, 0.45 + 0.04 * t);
  const sir = teacher(c, cam, {
    x,
    t,
    round,
    writes: s.writes ?? 1,
    mood: s.mood ?? 'plain',
  });
  if (dark > 0) {
    spotlight(c, sir.head[0] - 90, 190, 400, dark);
    glow(c, sir.head[0] - 60, 96, 260, '#fff0c4', 0.3 * dark);
  }
  if (round > 0.5) gaze(c, sir.head, (round - 0.5) * 1.3 * dark);
  const pose = poses(up, [
    [0, writing],
    [1, stiff],
  ]);
  for (const [px, look] of FAR_ROW) pupil(c, cam, px, 2.3, look, t, { pose });
  NEAR_ROW.forEach(([px, look], i) => {
    const cr = i ? 0 : (s.cr ?? 0);
    pupil(c, cam, px, 4.1, look, t, {
      pose: cr ? stiff : pose,
      turn: 270 - 180 * cr,
    });
  });
  if (dark > 0) {
    // The class is only shapes against the light.
    const g = c.createLinearGradient(0, 200, 0, 420);
    g.addColorStop(0, 'rgba(9,12,34,0)');
    g.addColorStop(1, `rgba(9,12,34,${0.62 * dark})`);
    c.fillStyle = g;
    c.fillRect(-40, 200, 1040, 380);
  }
  ownDesk(c);
  return sir;
}
/** The small eye beside the phone, as ClassHud.tsx draws it: it opens in four steps. */
function eye(c: C, seen: number, x = 322, y = 510) {
  const step = seen < 0.03 ? 0 : Math.min(4, Math.ceil(seen * 4)),
    h = [0, 5, 9.5, 14.5, 20][step]!;
  at(c, x, y, { size: 1.05 }, () => {
    circle(c, 0, 0, 34, 'rgba(8,10,30,.62)');
    const lids = () => {
      c.beginPath();
      c.moveTo(-26, 0);
      c.quadraticCurveTo(0, -h * 1.9, 26, 0);
      c.quadraticCurveTo(0, h * 1.9, -26, 0);
      c.closePath();
    };
    c.lineCap = 'round';
    c.lineWidth = 4;
    c.strokeStyle = ink.white;
    if (!step) {
      c.beginPath();
      c.moveTo(-24, -4);
      c.quadraticCurveTo(0, 13, 24, -4);
      for (const [ax, ay, bx, by] of [
        [-15, 4, -19, 12],
        [0, 6, 0, 15],
        [15, 4, 19, 12],
      ] as const) {
        c.moveTo(ax, ay);
        c.lineTo(bx, by);
      }
      c.stroke();
      return;
    }
    c.save();
    lids();
    c.fillStyle = '#e9e4d6';
    c.fill();
    c.clip();
    circle(c, 0, 0, 13, '#7a5a34');
    circle(c, 0, 0, 6, ink.dark);
    c.restore();
    lids();
    c.stroke();
  });
}
const warned = (n: number) => '●'.repeat(n) + '○'.repeat(2 - n);
const panel = (
  c: C,
  left: number,
  done: number,
  warnings = 0,
  hot = false,
  hop = 0,
) =>
  slip(
    c,
    { left, of: 100, words: 'to the bell' },
    [
      ['Saved', `${done} of 5`],
      ['Seen', warned(warnings), hot],
    ],
    hop,
  );

// ---- 1

function aimOf(c: C, t: number) {
  lesson(c, { t, x: -0.9, dark: 0.7 });
  // One course after the other, much quicker than in the game.
  const all = between(t, 0.7, 5.2, ease.linear) * 5,
    done = Math.min(5, Math.floor(all + 1e-6));
  inHand(
    c,
    between(t, 0, 0.5, ease.out),
    { t, done, part: all - done, left: 100 - all * 16, holds: done < 5 },
    222,
    690,
    282,
  );
  timer(c, 430, 58, 34, 1 - all * 0.17);
  label(c, `${done} of 5 saved`, 430, 122, {
    back: done > 4 ? '#0f8a5f' : ink.dark,
    size: 24,
  });
  if (t > 5.2) sparkle(c, 690, 270, 190, t);
  stamp(c, 'tick', 690, 250, pop(t, 5.3), 56);
}

// ---- 2

const OUT = 0.8,
  IN = 5;
function holdIt(c: C, t: number) {
  lesson(c, { t });
  const holds = t > OUT && t < IN,
    up = Math.min(between(t, OUT, OUT + 0.26), 1 - between(t, IN, IN + 0.26)),
    // Half of the first course is there already; its arrow has been answered.
    all = 0.32 + between(t, OUT + 0.2, OUT + 3.6, ease.linear) * 0.68;
  const saved = all >= 1;
  inHand(c, up, {
    t,
    done: saved ? 1 : 0,
    part: saved ? 0.06 * (t - OUT - 3.6) : all,
    left: 96 - t,
    holds,
  });
  panel(c, 96 - t, saved ? 1 : 0, 0, false, pop(t, 4.4) - between(t, 4.7, 5));
  eye(c, 0);
  stamp(c, 'tick', 620, 330, pop(t, 4.45) * (1 - between(t, 5, 5.2)), 32);
  label(c, 'Phone out', 300, 452, {
    show: during(t, OUT + 0.1, IN, 0.2),
    back: '#d18b12',
    size: 24,
  });
  label(c, 'Hidden', 480, 452, {
    show: pop(t, IN + 0.25),
    back: '#0f8a5f',
    size: 24,
  });
}

// ---- 3

function tooLate(c: C, t: number) {
  const [dx, dy] = shake(t, 3.3, 8);
  c.translate(dx, dy);
  const first = t < 4.4;
  // Try one: the phone stays out. Try two: it is gone before the eyes are there.
  const round = first
    ? between(t, 1.6, 2.3)
    : Math.min(between(t, 6.1, 6.9), 1);
  lesson(c, {
    t,
    round,
    writes: first ? 1 - between(t, 1.3, 1.6) : 1 - between(t, 5.7, 6),
    up: first ? between(t, 1.5, 1.9) : between(t, 5.7, 6),
    mood: first && t > 3.1 ? 'angry' : 'plain',
  });
  const holds = first ? t > 0.4 && t < 3.3 : t > 4.8 && t < 6;
  const up = first
    ? between(t, 0.4, 0.66)
    : Math.min(between(t, 4.8, 5.06), 1 - between(t, 6, 6.26));
  inHand(c, up, {
    t,
    done: first || t < 4.4 ? 1 : 0,
    part: first ? 0.2 + t * 0.12 : 0.1 + (t - 4.8) * 0.2,
    left: 80 - t,
    holds,
  });
  const seen = first ? between(t, 1.95, 3.3, ease.linear) : 0;
  const n = t > 3.3 ? 1 : 0;
  panel(c, 80 - t, n ? 0 : 1, n, n > 0, during(t, 3.3, 3.8, 0.15));
  eye(c, seen);
  stamp(c, 'cross', 480, 230, t < 4.4 ? pop(t, 3.35) : 0, 58);
  blinkOut(c, t, 4.4);
  if (first) return;
  label(c, 'Let go!', 480, 452, {
    show: pop(t, 5.95) * (1 - between(t, 7, 7.2)),
    back: '#0f8a5f',
    size: 28,
  });
  stamp(c, 'tick', 480, 230, pop(t, 7.2), 58);
}

// ---- 4

function signs(c: C, t: number) {
  const back = between(t, 6, 6.7);
  const sir = lesson(c, {
    t,
    round: between(t, 3.6, 4.3) - back,
    writes: 1 - between(t, 1.5, 1.8) + between(t, 6.6, 6.9),
    up: between(t, 1.7, 2.05) - between(t, 6.7, 7.2),
  });
  const holds = (t > 0.4 && t < 2.7) || t > 7,
    up =
      Math.min(between(t, 0.4, 0.66), 1 - between(t, 2.7, 2.96)) +
      between(t, 7, 7.26);
  inHand(c, up, {
    t,
    done: 2,
    part: 0.2 + Math.min(t, 2.7) * 0.15,
    left: 61 - t,
    holds,
  });
  panel(c, 61 - t, 2);
  eye(c, 0);
  const show = 1 - between(t, 3.4, 3.6);
  if (t > 1.55 && t < 3.6) {
    speech(c, 'Ahem …', sir.head[0], sir.head[1] - 18, {
      show: pop(t, 1.55) * show,
      up: 14,
      aside: 60,
      size: 24,
    });
    ring(c, sir.right[0], sir.right[1], 26, t, { flat: 1, show });
    for (const x of [112, 848])
      ring(c, x, 236, 58, t, { flat: 1, show: show * between(t, 1.8, 2) });
  }
  label(c, 'A sound: let go!', 262, 452, {
    show: pop(t, 1.9) * (1 - between(t, 2.7, 2.9)),
    back: '#c9482f',
    size: 26,
  });
  label(c, 'Safe', 480, 452, {
    show: pop(t, 4.4) * (1 - between(t, 5.9, 6.1)),
    back: '#0f8a5f',
    size: 26,
  });
  label(c, 'Go on', 268, 452, {
    show: pop(t, 7),
    back: '#d18b12',
    size: 26,
  });
}

// ---- 5

function calls(c: C, t: number) {
  const rings = t > 1.2 && t < 3.3;
  const [dx, dy] = rings ? [Math.sin(t * 64) * 1.6, 0] : [0, 0];
  c.translate(dx, dy);
  lesson(c, { t });
  if (rings) {
    waves(c, 398, 370, t, { to: 180, r: 120, color: '#ff9d86', wide: 44 });
    waves(c, 590, 370, t, { to: 0, r: 120, color: '#ff9d86', wide: 44 });
  }
  inHand(c, 1, {
    t,
    done: 3,
    part: 0.3 + Math.min(t, 1.2) * 0.12 + Math.max(0, t - 3.3) * 0.12,
    left: 44 - t,
    holds: !rings,
    call: rings,
  });
  panel(c, 44 - t, 3);
  eye(c, 0);
  if (t > 1.2 && t < 3.5) {
    const k = 1 - (t - 1.2) / 3;
    at(c, 262, 452, { size: pop(t, 1.25) * (1 - between(t, 3.3, 3.5)) }, () => {
      timer(c, 0, 0, 36, k, ink.orange);
      text(c, String(Math.ceil(k * 3)), 0, 2, {
        size: 34,
        color: ink.white,
        edge: ink.dark,
      });
    });
  }
  stamp(c, 'tick', 650, 300, pop(t, 3.4), 44);
  label(c, 'Quiet again', 480, 150, {
    show: pop(t, 3.6),
    back: '#0f8a5f',
    size: 26,
  });
}

// ---- the arrows of the page

function arrows(c: C, t: number) {
  const first = t < 4.2;
  const [dx, dy] = shake(t, 6.3, 5);
  c.translate(dx, dy);
  lesson(c, { t });
  // Right arrow: the bar goes on. Too late: it falls back to the notch before.
  const part = first
    ? 0.18 +
      between(t, 0.3, 1.4, ease.linear) * 0.32 +
      between(t, 2.5, 4.2, ease.linear) * 0.5
    : t < 6.3
      ? between(t, 4.2, 4.9, ease.linear) * 0.333
      : between(t, 6.6, 7.6, ease.linear) * 0.3;
  const waits = (t > 1.4 && t < 2.5) || (t > 4.9 && t < 6.3);
  inHand(
    c,
    1,
    {
      t,
      done: first ? 0 : 1,
      part,
      left: 88 - t,
      holds: true,
      ask: waits
        ? first
          ? [0, 1 - (t - 1.4) / 1.5]
          : [90, 1 - (t - 4.9) / 1.4]
        : undefined,
    },
    196,
    480,
    292,
  );
  eye(c, between(t, 6.3, 6.6) * 0.2, 250, 500);
  stamp(c, 'tick', 700, 260, pop(t, 2.55) * (1 - between(t, 3.9, 4.1)), 48);
  stamp(c, 'cross', 700, 260, pop(t, 6.35), 48);
  label(c, 'Bzzz!', 262, 300, {
    show: pop(t, 6.35),
    back: '#c9482f',
    size: 26,
  });
}

// ---- the light and the class representative

function others(c: C, t: number) {
  const cr = between(t, 5.3, 5.8) - between(t, 7.3, 7.8);
  lesson(c, { t, cr });
  const light = Math.min(1, 0.25 + 0.17 * t);
  const up =
    1 -
    between(t, 3, 3.26) +
    between(t, 3.9, 4.16) -
    between(t, 5, 5.26);
  inHand(c, Math.max(0, Math.min(1, up)), {
    t,
    done: 2,
    part: 0.2 + Math.min(t, 3) * 0.12,
    left: 66 - t,
    holds: up > 0.9,
    light: t < 3.4 ? light : 0.2,
  });
  panel(c, 66 - t, 2);
  eye(c, 0);
  if (t > 2.1 && t < 3.6)
    speech(c, 'Psst. Your light!', 250, 330, {
      show: pop(t, 2.1) * (1 - between(t, 3.4, 3.6)),
      up: 16,
      aside: -30,
      size: 24,
    });
  if (t > 4.6 && t < 6)
    waves(c, 300, 372, t, { to: -90, r: 80, wide: 60, color: '#ffd27a' });
  label(c, 'CR', 330, 452, {
    show: pop(t, 4.6),
    back: '#5c6aa0',
    size: 24,
  });
  stamp(c, 'tick', 480, 230, pop(t, 6.2), 54);
}

const tutorial: Tutorial = {
  id: 'sneakphone',
  theme: { back: '#171a2b', main: '#454c78', accent: '#9db4ff' },
  steps: [
    {
      title: 'Save five courses',
      text: 'Register five courses on your phone before the bell. Three teachers: the first is hard, the last is nearly impossible.',
      seconds: 7,
      draw: aimOf,
    },
    {
      title: 'Hold Space: the phone is out',
      text: 'Hold Space while the marker writes: the bar fills. Let go, and the phone is hidden. Saved all five? Then keep still.',
      seconds: 7,
      keys: [{ key: 'Hold Space', down: [[OUT, IN]] }],
      draw: holdIt,
    },
    {
      title: 'Answer the arrows',
      text: 'The bar stops at every mark. Press the arrow on the phone in time. Wrong or late: it buzzes, and the bar falls back.',
      seconds: 7.8,
      keys: [
        { key: 'Hold Space', down: [[0, 7.8]] },
        { key: 'Arrows', down: [[2.35, 2.65]] },
      ],
      draw: arrows,
    },
    {
      title: 'Listen: every look has a sound',
      text: 'The marker stops: let go! A shoe right after it means a real turn. No shoe? Only a bluff. Never come back at the same moment.',
      seconds: 8.4,
      keys: [
        {
          key: 'Hold Space',
          down: [
            [0.4, 2.7],
            [7, 8.4],
          ],
        },
      ],
      draw: signs,
    },
    {
      title: 'Light and the CR',
      text: 'Somebody whispers? Your light is too bright: hide it for two seconds. A chair creaks? The CR turns round and tells.',
      seconds: 8,
      keys: [
        {
          key: 'Hold Space',
          down: [
            [0, 3],
            [3.9, 5],
          ],
        },
      ],
      draw: others,
    },
    {
      title: 'Seen twice: the office',
      text: 'The small eye opens when you are noticed, and it hardly closes again. Seen once: a course is gone. Seen twice: the office.',
      seconds: 8.6,
      keys: [
        {
          key: 'Hold Space',
          down: [
            [0.4, 3.3],
            [4.8, 6],
          ],
        },
      ],
      draw: tooLate,
    },
    {
      title: 'E stops a call',
      text: 'Somebody from home calls you. Press E within three seconds, or the whole class hears it.',
      seconds: 5.6,
      keys: [{ key: 'E', down: [[3.1, 3.45]] }],
      draw: calls,
    },
  ],
};
export default tutorial;
