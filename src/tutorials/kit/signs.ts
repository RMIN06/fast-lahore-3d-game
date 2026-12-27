import {
  at,
  box,
  circle,
  clear,
  ink,
  line,
  mix,
  oval,
  shade,
  shape,
  text,
  wide,
} from './paint';
import type { C, Point } from './paint';
import { chance, clamp, during, ease, lerp, loop } from './time';

// Everything that explains: paths, arrows, rings, bars, bubbles, stamps, the
// mouse and the keys on the stage.

// ---- ways and arrows

/** Points on a soft curve through all given points. */
function curve(c: C, points: readonly Point[], share: number): Point {
  // Straight pieces, short enough to look round.
  const n = points.length - 1,
    all = n * 14,
    end = share * all;
  const where = (s: number): Point => {
    const i = Math.min(n - 1, Math.floor(s / 14)),
      k = s / 14 - i;
    const p0 = points[Math.max(0, i - 1)]!,
      p1 = points[i]!,
      p2 = points[i + 1]!,
      p3 = points[Math.min(n, i + 2)]!;
    const one = (a: 0 | 1) =>
      0.5 *
      (2 * p1[a] +
        (p2[a] - p0[a]) * k +
        (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * k * k +
        (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * k * k * k);
    return [one(0), one(1)];
  };
  c.beginPath();
  c.moveTo(points[0]![0], points[0]![1]);
  for (let s = 1; s < end; s += 1) c.lineTo(...where(s));
  const last = where(end);
  c.lineTo(...last);
  return last;
}
export interface Way {
  color?: string;
  width?: number;
  /** 0..1: how much of it is drawn. It draws itself with `between(t, a, b)`. */
  show?: number;
  /** Dashes; 0 for a full line. */
  dash?: number;
  /** Makes the dashes walk along: give it `t`. */
  t?: number;
  /** A point at the end. */
  head?: boolean;
}
/** A dashed line through points, that can draw itself. Returns where it ends now. */
export function path(c: C, points: readonly Point[], how: Way = {}): Point {
  const { color = ink.white, width = 5, show = 1, dash = 13, head } = how;
  if (show <= 0 || points.length < 2) return points[0] ?? [0, 0];
  c.save();
  c.lineCap = 'round';
  c.lineJoin = 'round';
  if (dash) {
    c.setLineDash([dash, dash * 0.95]);
    if (how.t !== undefined) c.lineDashOffset = -how.t * dash * 2.6;
  }
  const end = curve(c, points, show);
  c.strokeStyle = 'rgba(16,20,48,.25)';
  c.lineWidth = width + 3;
  c.stroke();
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
  c.restore();
  if (head) {
    const near = curveAt(points, Math.max(0, show - 0.04));
    tip(c, end, Math.atan2(end[1] - near[1], end[0] - near[0]), width, color);
  }
  return end;
}
/** The point at 0..1 of the same curve: moves a ball along its path. */
export function curveAt(points: readonly Point[], k: number): Point {
  return curve(NOTHING, points, clamp(k));
}
const NOTHING = { beginPath() {}, moveTo() {}, lineTo() {} } as unknown as C;

function tip(c: C, [x, y]: Point, a: number, width: number, color: string) {
  const s = width * 2.5 + 5;
  c.save();
  c.translate(x, y);
  c.rotate(a);
  shape(
    c,
    [
      [s * 0.85, 0],
      [-s * 0.6, -s * 0.78],
      [-s * 0.25, 0],
      [-s * 0.6, s * 0.78],
    ],
    color,
    'rgba(16,20,48,.25)',
    2,
  );
  c.restore();
}
/** A thick arrow from one point to another; `bow` bends it (px). */
export function arrow(
  c: C,
  from: Point,
  to: Point,
  how: Way & { bow?: number } = {},
): void {
  const { bow = 0, color = ink.yellow, width = 9 } = how;
  const dx = to[0] - from[0],
    dy = to[1] - from[1],
    n = Math.hypot(dx, dy) || 1;
  const mid: Point = [
    (from[0] + to[0]) / 2 + (dy / n) * bow,
    (from[1] + to[1]) / 2 - (dx / n) * bow,
  ];
  path(c, [from, mid, to], { dash: 0, head: true, ...how, color, width });
}
/** A pointer that hops over something: "this one". x, y is what it points at. */
export function pointer(
  c: C,
  x: number,
  y: number,
  t: number,
  color: string = ink.yellow,
  size = 1,
): void {
  const up = Math.abs(Math.sin(t * 3.6)) * 12;
  at(c, x, y - 8 - up, { size }, () =>
    shape(
      c,
      [
        [0, 0],
        [-15, -19],
        [-6, -19],
        [-6, -40],
        [6, -40],
        [6, -19],
        [15, -19],
      ],
      color,
      ink.dark,
      3,
    ),
  );
}
/** A ring on the ground (flat = 0.35) or round something (flat = 1) that breathes. */
export function ring(
  c: C,
  x: number,
  y: number,
  r: number,
  t: number,
  how: { color?: string; flat?: number; show?: number } = {},
): void {
  const { color = ink.yellow, flat = 0.35, show = 1 } = how;
  if (show <= 0) return;
  c.save();
  c.globalAlpha *= show;
  const k = loop(t, 1.3);
  oval(c, x, y, r, r * flat, clear(color, 0.22), color, 4);
  c.globalAlpha *= 1 - k;
  oval(
    c,
    x,
    y,
    r * (1 + 0.45 * k),
    r * flat * (1 + 0.45 * k),
    undefined,
    color,
    3,
  );
  c.restore();
}
/** Cross hair that closes: something is aimed at. `k` 0 wide .. 1 exact. */
export function aim(
  c: C,
  x: number,
  y: number,
  k: number,
  color: string = ink.red,
  r = 20,
): void {
  const s = r * (1 + 1.1 * (1 - k));
  circle(c, x, y, s, undefined, 'rgba(16,20,48,.35)', 6);
  circle(c, x, y, s, undefined, color, 3.5);
  for (let i = 0; i < 4; i += 1) {
    const a = (i * Math.PI) / 2,
      p = Math.cos(a),
      q = Math.sin(a);
    line(
      c,
      x + p * s * 0.65,
      y + q * s * 0.65,
      x + p * s * 1.35,
      y + q * s * 1.35,
      color,
      3.5,
    );
  }
  circle(c, x, y, 3, color);
}

// ---- bars

/** A bar with a needle and the part in which to press. All values 0..1. */
export function timingBar(
  c: C,
  how: {
    x: number;
    y: number;
    w?: number;
    /** Where the needle is. */
    at: number;
    /** The green part. */
    from: number;
    to: number;
    /** 1 at the moment of a hit: the green part lights up. */
    hit?: number;
    words?: string;
  },
): void {
  const { x, y, w = 340, from, to, hit = 0, words } = how,
    h = 26;
  const left = x - w / 2,
    put = (k: number) => left + clamp(k) * w;
  box(c, left - 7, y - h / 2 - 7, w + 14, h + 17, 15, 'rgba(12,16,44,.3)');
  box(c, left - 7, y - h / 2 - 7, w + 14, h + 14, 14, ink.dark, '#fffaf0', 2.5);
  box(c, left, y - h / 2, w, h, 8, '#3a4676');
  const a = put(from),
    b = put(to);
  box(c, a, y - h / 2, b - a, h, 5, mix(ink.green, '#d8ffdc', hit * 0.7));
  box(c, a + 2, y - h / 2 + 3, b - a - 4, 7, 3, 'rgba(255,255,255,.35)');
  const n = put(how.at);
  shape(
    c,
    [
      [n - 11, y - h / 2 - 15],
      [n + 11, y - h / 2 - 15],
      [n + 3, y - h / 2 + 2],
      [n + 3, y + h / 2 + 3],
      [n - 3, y + h / 2 + 3],
      [n - 3, y - h / 2 + 2],
    ],
    ink.white,
    ink.dark,
    2.5,
  );
  if (words)
    text(c, words, x, y + h / 2 + 26, {
      size: 20,
      color: ink.white,
      edge: ink.dark,
    });
}
/** A bar that fills: power, patience, noise. `upright` stands. */
export function meter(
  c: C,
  how: {
    x: number;
    y: number;
    /** 0..1 */
    value: number;
    w?: number;
    h?: number;
    color?: string;
    upright?: boolean;
    words?: string;
    /** A mark not to go over, 0..1. */
    mark?: number;
  },
): void {
  const {
      x,
      y,
      w = 190,
      h = 22,
      color = ink.green,
      upright,
      words,
      mark,
    } = how,
    value = clamp(how.value);
  at(c, x, y, { turn: upright ? -90 : 0 }, () => {
    box(
      c,
      -w / 2 - 5,
      -h / 2 - 5,
      w + 10,
      h + 10,
      h / 2 + 5,
      ink.dark,
      ink.white,
      2.5,
    );
    box(c, -w / 2, -h / 2, w, h, h / 2, '#3a4676');
    if (value > 0.02) {
      box(c, -w / 2, -h / 2, Math.max(h, w * value), h, h / 2, color);
      box(
        c,
        -w / 2 + h * 0.35,
        -h / 2 + 4,
        Math.max(4, w * value - h * 0.7),
        h * 0.26,
        h * 0.13,
        'rgba(255,255,255,.4)',
      );
    }
    if (mark !== undefined)
      line(
        c,
        -w / 2 + w * mark,
        -h / 2 - 9,
        -w / 2 + w * mark,
        h / 2 + 9,
        ink.white,
        4,
      );
  });
  if (words)
    text(c, words, x, upright ? y + w / 2 + 24 : y - h / 2 - 20, {
      size: 20,
      color: ink.white,
      edge: ink.dark,
    });
}
/** A round clock that empties: `left` 1 full .. 0 over. */
export function timer(
  c: C,
  x: number,
  y: number,
  r: number,
  left: number,
  color: string = ink.green,
): void {
  circle(c, x, y + 3, r + 4, 'rgba(12,16,44,.3)');
  circle(c, x, y, r + 3, ink.dark, ink.white, 2.5);
  c.beginPath();
  c.moveTo(x, y);
  c.arc(x, y, r - 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(left));
  c.closePath();
  c.fillStyle = left < 0.25 ? ink.red : color;
  c.fill();
}

// ---- what is said and heard

/** A speech bubble; (x, y) is the mouth, the bubble floats over it. */
export function speech(
  c: C,
  words: string | readonly string[],
  x: number,
  y: number,
  how: {
    show?: number;
    size?: number;
    /** To the left or right of the mouth (px). */
    aside?: number;
    up?: number;
    back?: string;
    color?: string;
  } = {},
): void {
  const { show = 1, size = 22, aside = 0, up = 50, back = '#fffdf6' } = how;
  if (show <= 0) return;
  const lines = typeof words === 'string' ? [words] : words;
  at(c, x, y, { size: show }, () => {
    let w = 0;
    for (const l of lines) w = Math.max(w, wide(c, l, size, 600));
    w += size * 1.4;
    const h = lines.length * size * 1.25 + size * 0.75;
    const bx = clamp(aside - w / 2, 8 - x, 952 - x - w),
      by = -up - h;
    const foot = clamp(aside * 0.45, bx + 22, bx + w - 22);
    const bubble = (dy: number) => {
      c.beginPath();
      c.roundRect(bx, by + dy, w, h, size * 0.62);
      c.moveTo(foot - 12, by + h - 1 + dy);
      c.lineTo(clamp(aside * 0.12, -20, 20), -12 + dy);
      c.lineTo(foot + 12, by + h - 1 + dy);
    };
    bubble(4);
    c.fillStyle = 'rgba(12,16,44,.22)';
    c.fill();
    bubble(0);
    c.lineJoin = 'round';
    c.lineWidth = 5;
    c.strokeStyle = ink.dark;
    c.stroke();
    c.fillStyle = back;
    c.fill();
    lines.forEach((l, i) =>
      text(c, l, bx + w / 2, by + size * 0.98 + i * size * 1.25, {
        size,
        weight: 600,
        color: how.color ?? ink.dark,
      }),
    );
  });
}
/** Sound that spreads from a mouth, a phone, a beep. `to` is its direction (degrees). */
export function waves(
  c: C,
  x: number,
  y: number,
  t: number,
  how: {
    to?: number;
    r?: number;
    color?: string;
    show?: number;
    wide?: number;
  } = {},
): void {
  const { to = 0, r = 60, color = ink.white, show = 1, wide: w = 38 } = how;
  if (show <= 0) return;
  c.save();
  c.lineCap = 'round';
  for (let i = 0; i < 3; i += 1) {
    const k = loop(t + i * 0.3, 0.9);
    c.globalAlpha = show * Math.sin(k * Math.PI);
    c.beginPath();
    c.arc(
      x,
      y,
      r * (0.25 + 0.75 * k),
      ((to - w) * Math.PI) / 180,
      ((to + w) * Math.PI) / 180,
    );
    c.lineWidth = 7;
    c.strokeStyle = 'rgba(16,20,48,.3)';
    c.stroke();
    c.lineWidth = 4.5;
    c.strokeStyle = color;
    c.stroke();
  }
  c.restore();
}

// ---- right, wrong, hits

/** A round stamp that jumps in: `show` from `pop(t, 2)`. */
export function stamp(
  c: C,
  what: 'tick' | 'cross',
  x: number,
  y: number,
  show = 1,
  r = 36,
): void {
  if (show <= 0) return;
  const good = what === 'tick',
    color = good ? '#2f9e5b' : '#d63f34';
  at(
    c,
    x,
    y,
    { size: (r / 36) * show, turn: (1 - Math.min(1, show)) * -40 },
    () => {
      circle(c, 0, 5, 37, 'rgba(12,16,44,.28)');
      circle(c, 0, 0, 36, color, '#fffdf6', 5);
      c.beginPath();
      c.arc(0, 0, 28, Math.PI * 1.05, Math.PI * 1.6);
      c.lineCap = 'round';
      c.lineWidth = 5;
      c.strokeStyle = 'rgba(255,255,255,.35)';
      c.stroke();
      c.beginPath();
      if (good) {
        c.moveTo(-15, 1);
        c.lineTo(-4, 13);
        c.lineTo(17, -13);
      } else {
        c.moveTo(-12, -12);
        c.lineTo(12, 12);
        c.moveTo(12, -12);
        c.lineTo(-12, 12);
      }
      c.lineJoin = 'round';
      c.lineWidth = 10;
      c.strokeStyle = '#fffdf6';
      c.stroke();
    },
  );
}
/** A star of a hit at the moment `k` 0..1 (from `between(t, 1, 1.4)`); nothing before and after. */
export function burst(
  c: C,
  x: number,
  y: number,
  k: number,
  r = 46,
  color: string = ink.yellow,
): void {
  if (k <= 0 || k >= 1) return;
  const e = ease.out(k);
  c.save();
  c.globalAlpha *= 1 - k * k;
  c.lineCap = 'round';
  for (let i = 0; i < 10; i += 1) {
    const a = (i / 10) * Math.PI * 2 + 0.2,
      far = r * (0.75 + 0.45 * chance(i));
    const p = Math.cos(a),
      q = Math.sin(a),
      from = far * lerp(0.15, 0.8, e),
      to = far * lerp(0.35, 1.1, e);
    line(
      c,
      x + p * from,
      y + q * from,
      x + p * to,
      y + q * to,
      'rgba(16,20,48,.3)',
      8 * (1 - k) + 3,
    );
    line(
      c,
      x + p * from,
      y + q * from,
      x + p * to,
      y + q * to,
      color,
      6 * (1 - k) + 1.5,
    );
  }
  circle(c, x, y, r * 0.42 * (1 - k), '#fffdf6');
  c.restore();
}
/** Bits of paper that fall after a win, from `at` seconds on. */
export function confetti(c: C, t: number, from = 0, w = 960): void {
  const s = t - from;
  if (s <= 0) return;
  const colors = [
    ink.red,
    ink.yellow,
    ink.teal,
    ink.green,
    ink.pink,
    ink.white,
  ];
  for (let i = 0; i < 70; i += 1) {
    const y = -30 - chance(i) * 260 + s * (150 + 130 * chance(i + 50));
    if (y > 560 || y < -10) continue;
    const x = chance(i + 9) * w + Math.sin(s * 2 + i) * 22,
      turn = s * (2 + 4 * chance(i + 3)) + i;
    c.save();
    c.translate(x, y);
    c.rotate(turn);
    c.scale(1, Math.cos(turn * 1.7));
    c.fillStyle = colors[i % colors.length]!;
    c.fillRect(-6, -4, 12, 8);
    c.restore();
  }
}
/** Small stars that twinkle round something good. */
export function sparkle(
  c: C,
  x: number,
  y: number,
  r: number,
  t: number,
  color: string = ink.yellow,
): void {
  for (let i = 0; i < 6; i += 1) {
    const k = loop(t + chance(i) * 1.4, 1.4),
      a = chance(i + 20) * Math.PI * 2,
      far = r * (0.75 + 0.4 * chance(i + 40)),
      s = Math.sin(k * Math.PI) * 9;
    const px = x + Math.cos(a) * far,
      py = y + Math.sin(a) * far;
    c.beginPath();
    for (let j = 0; j < 8; j += 1) {
      const b = (j / 8) * Math.PI * 2,
        q = j % 2 ? s * 0.32 : s;
      c.lineTo(px + Math.cos(b) * q, py + Math.sin(b) * q);
    }
    c.closePath();
    c.fillStyle = color;
    c.fill();
  }
}
/** A cloud of dust at `k` 0..1: a landing, a quick stop, something that falls. */
export function dust(
  c: C,
  x: number,
  y: number,
  k: number,
  r = 60,
  color = '#d8c7a8',
): void {
  if (k <= 0 || k >= 1) return;
  c.save();
  c.globalAlpha *= (1 - k) * 0.75;
  for (let i = 0; i < 9; i += 1) {
    const a = Math.PI * (1 + (i + 0.5) / 9),
      e = ease.out(k),
      far = r * e * (0.6 + 0.6 * chance(i));
    circle(
      c,
      x + Math.cos(a) * far * 1.4,
      y + Math.sin(a) * far * 0.6 - 5,
      r * (0.13 + 0.17 * chance(i + 7)) * (0.6 + e),
      i % 2 ? color : shade(color, 0.3),
    );
  }
  c.restore();
}
/** Big words that jump in and go: "Out!", "3 · 2 · 1". */
export function shoutOut(
  c: C,
  words: string,
  x: number,
  y: number,
  show: number,
  color: string = ink.yellow,
  size = 64,
): void {
  if (show <= 0) return;
  at(c, x, y, { size: show, turn: -4, alpha: clamp(show * 2) }, () =>
    text(c, words, 0, 0, { size, color, edge: ink.dark, weight: 800 }),
  );
}
/** Dots that fill one after the other: "2 of 4". `n` may be between two numbers. */
export function countDots(
  c: C,
  x: number,
  y: number,
  of: number,
  n: number,
  color: string = ink.yellow,
): void {
  const gap = 34,
    w = of * gap + 16;
  box(c, x - w / 2, y - 21, w, 42, 21, ink.dark, ink.white, 2.5);
  for (let i = 0; i < of; i += 1) {
    const px = x + (i - (of - 1) / 2) * gap,
      k = clamp(n - i);
    circle(c, px, y, 11, '#3a4676');
    if (k > 0) circle(c, px, y, 11 * ease.back(k), color);
  }
}

// ---- mouse and keys on the stage

/** A computer mouse. `left`, `right` 0..1: pressed; `moved` shifts it (px). */
export function mouse(
  c: C,
  x: number,
  y: number,
  how: {
    left?: number;
    right?: number;
    /** Where it has been pushed from the middle of its mat. */
    moved?: Point;
    size?: number;
    /** Arrows that show which way it moves: 'x', 'y' or both. */
    arrows?: 'x' | 'y' | 'xy';
    color?: string;
  } = {},
): void {
  const {
    left = 0,
    right = 0,
    moved = [0, 0],
    size = 1,
    color = ink.teal,
  } = how;
  at(c, x, y, { size }, () => {
    const mat = how.moved || how.arrows;
    if (mat) {
      box(c, -86, -66, 172, 140, 20, 'rgba(12,16,44,.25)');
      box(c, -86, -70, 172, 140, 20, '#2b3569', '#fffaf0', 2.5);
      const a = (dx: number, dy: number) =>
        shape(
          c,
          [
            [dx * 76, dy * 60],
            [dx * 62 - dy * 9, dy * 46 - dx * 9],
            [dx * 62 + dy * 9, dy * 46 + dx * 9],
          ],
          ink.yellow,
        );
      if (how.arrows?.includes('x')) [-1, 1].forEach((s) => a(s, 0));
      if (how.arrows?.includes('y')) [-1, 1].forEach((s) => a(0, s));
    }
    c.translate(moved[0], moved[1]);
    c.fillStyle = 'rgba(12,16,44,.35)';
    c.beginPath();
    c.roundRect(-27, -37, 54, 84, 27);
    c.fill();
    const body = () => {
      c.beginPath();
      c.roundRect(-27, -43, 54, 84, [25, 25, 28, 28]);
    };
    body();
    c.lineWidth = 5;
    c.strokeStyle = ink.dark;
    c.stroke();
    c.fillStyle = '#f6f1e6';
    c.fill();
    c.save();
    body();
    c.clip();
    c.fillStyle = 'rgba(27,33,71,.1)';
    c.fillRect(8, -43, 30, 90);
    const half = (k: number, px: number) => {
      if (k <= 0) return;
      c.fillStyle = mix('#f6f1e6', color, k);
      c.fillRect(px, -43, 27, 38);
    };
    half(left, -27);
    half(right, 0);
    c.restore();
    line(c, 0, -41, 0, -6, ink.dark, 2.5);
    line(c, -25, -5, 25, -5, ink.dark, 2.5);
    box(c, -4.5, -31, 9, 17, 4.5, '#5b6796', ink.dark, 2);
    for (const [k, s] of [
      [left, -1],
      [right, 1],
    ] as const)
      if (k > 0.5)
        for (const a of [-120, -90, -60]) {
          const r = ((a + s * 32) * Math.PI) / 180;
          line(
            c,
            s * 13 + Math.cos(r) * 32,
            -24 + Math.sin(r) * 30,
            s * 13 + Math.cos(r) * 45,
            -24 + Math.sin(r) * 43,
            color,
            4.5,
          );
        }
  });
}
/** A key of the keyboard. `down` 0..1; the lamp under it shines while it is held. */
export function keycap(
  c: C,
  key: string,
  x: number,
  y: number,
  how: { down?: number; size?: number; color?: string } = {},
): void {
  const { down = 0, size = 1, color = ink.teal } = how;
  at(c, x, y, { size }, () => {
    const w = Math.max(52, wide(c, key, 25) + 28),
      dy = down * 7;
    if (down > 0)
      box(c, -w / 2 - 7, -30, w + 14, 66, 17, clear(color, 0.55 * down));
    box(c, -w / 2, -20, w, 50, 11, ink.dark);
    box(
      c,
      -w / 2,
      -26 + dy,
      w,
      46,
      11,
      mix('#f6f1e6', color, down * 0.55),
      ink.dark,
      3,
    );
    box(
      c,
      -w / 2 + 5,
      -23 + dy,
      w - 10,
      34,
      8,
      mix('#fffdf7', color, down * 0.35),
    );
    text(c, key, 0, -5 + dy, { size: 25 });
  });
}
/** Down at given times, as in `keys` of a step: `pressed(t, [[1, 2]])` is 0..1. */
export const pressed = (
  t: number,
  times: readonly (readonly [from: number, to: number])[],
): number => {
  let most = 0;
  for (const [a, b] of times)
    most = Math.max(
      most,
      during(t, a - 0.06, b + 0.08, Math.min(0.08, (b - a + 0.14) / 2)),
    );
  return most;
};
/** A score or a word in a corner of the stage, as on a board. */
export function board(
  c: C,
  words: string,
  x: number,
  y: number,
  how: { size?: number; back?: string; color?: string; bump?: number } = {},
): void {
  const { size = 30, back = ink.dark, color = ink.yellow, bump = 0 } = how;
  at(c, x, y, { size: 1 + bump * 0.18 }, () => {
    const w = wide(c, words, size) + size;
    box(c, -w / 2, -size * 0.8 + 4, w, size * 1.6, 9, 'rgba(12,16,44,.3)');
    box(c, -w / 2, -size * 0.8, w, size * 1.6, 9, back, ink.white, 2.5);
    text(c, words, 0, 1, { size, color });
  });
}
