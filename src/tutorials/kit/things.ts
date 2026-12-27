import {
  at,
  box,
  circle,
  clear,
  glow,
  ink,
  line,
  mix,
  oval,
  shade,
  shadow,
  shape,
  text,
} from './paint';
import type { C, Point } from './paint';
import { chance, loop } from './time';

// Things to play with and things that stand about. x, y is where a thing
// stands on the ground, or its middle when it is held or flies.

const EDGE = 2.4;

// ---- balls and what hits them

export type Ball =
  | 'tennis'
  | 'cricket'
  | 'football'
  | 'basketball'
  | 'pingpong'
  | 'shuttle'
  | 'paper';
/** A ball; `spin` in turns. A shuttlecock flies with its nose at `spin` turns. */
export function ball(
  c: C,
  kind: Ball,
  x: number,
  y: number,
  r: number,
  spin = 0,
): void {
  if (r <= 0) return;
  at(c, x, y, { turn: spin * 360 }, () => {
    const line2 = Math.max(1, r * 0.12);
    if (kind === 'shuttle') {
      shape(
        c,
        [
          [r * 0.3, -r * 0.45],
          [-r * 1.7, -r * 1.05],
          [-r * 1.7, r * 1.05],
          [r * 0.3, r * 0.45],
        ],
        '#fffdf6',
        ink.dark,
        line2,
      );
      for (const k of [-0.5, 0, 0.5])
        line(
          c,
          r * 0.2,
          k * r * 0.5,
          -r * 1.6,
          k * r * 1.5,
          '#b9c0d6',
          line2 * 0.7,
        );
      circle(c, r * 0.45, 0, r * 0.55, '#e0483c', ink.dark, line2);
      return;
    }
    const color = {
      tennis: '#cfe04a',
      cricket: '#b3262e',
      football: '#fdfbf2',
      basketball: '#e27a35',
      pingpong: '#fff6e6',
      paper: '#f7f2e4',
    }[kind];
    if (kind === 'paper') {
      const p: Point[] = [];
      for (let i = 0; i < 11; i += 1) {
        const a = (i / 11) * Math.PI * 2,
          q = r * (0.82 + 0.3 * chance(i + 3));
        p.push([Math.cos(a) * q, Math.sin(a) * q]);
      }
      shape(c, p, color, ink.dark, line2);
      c.beginPath();
      for (let i = 0; i < 5; i += 1) {
        const a = chance(i) * 6.3,
          b = chance(i + 20) * 6.3;
        c.moveTo(Math.cos(a) * r * 0.75, Math.sin(a) * r * 0.75);
        c.lineTo(Math.cos(b) * r * 0.2, Math.sin(b) * r * 0.2);
      }
      c.strokeStyle = '#b7ae98';
      c.lineWidth = line2 * 0.8;
      c.stroke();
      return;
    }
    circle(c, 0, 0, r, color, ink.dark, line2);
    c.save();
    c.beginPath();
    c.arc(0, 0, r * 0.97, 0, Math.PI * 2);
    c.clip();
    if (kind === 'football') {
      c.fillStyle = '#2a3152';
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 5) * Math.PI * 2,
          far = i ? r * 0.92 : 0;
        c.beginPath();
        for (let j = 0; j < 5; j += 1) {
          const b = (j / 5) * Math.PI * 2 + a;
          c.lineTo(
            Math.cos(a) * far + Math.cos(b) * r * 0.36,
            Math.sin(a) * far + Math.sin(b) * r * 0.36,
          );
        }
        c.fill();
      }
    } else if (kind === 'basketball') {
      c.strokeStyle = '#7a3512';
      c.lineWidth = line2;
      c.beginPath();
      c.moveTo(-r, 0);
      c.lineTo(r, 0);
      c.moveTo(0, -r);
      c.lineTo(0, r);
      c.moveTo(-r * 0.72, -r * 0.72);
      c.quadraticCurveTo(-r * 0.1, 0, -r * 0.72, r * 0.72);
      c.moveTo(r * 0.72, -r * 0.72);
      c.quadraticCurveTo(r * 0.1, 0, r * 0.72, r * 0.72);
      c.stroke();
    } else if (kind === 'cricket') {
      c.strokeStyle = '#ffe9d6';
      c.lineWidth = line2 * 0.8;
      c.setLineDash([line2, line2 * 0.8]);
      c.beginPath();
      c.moveTo(-r * 0.16, -r);
      c.quadraticCurveTo(r * 0.1, 0, -r * 0.16, r);
      c.moveTo(r * 0.16, -r);
      c.quadraticCurveTo(r * 0.42, 0, r * 0.16, r);
      c.stroke();
    } else if (kind === 'tennis') {
      c.strokeStyle = '#fdfbe9';
      c.lineWidth = line2;
      c.beginPath();
      c.arc(-r * 1.1, 0, r * 0.85, -1, 1);
      c.moveTo(r * 0.65, -r * 0.72);
      c.arc(r * 1.1, 0, r * 0.85, Math.PI - 1, Math.PI + 1);
      c.stroke();
    }
    c.restore();
    // The light comes from the upper left, however it is turned.
    const a = -spin * Math.PI * 2 - 2.3;
    c.fillStyle = 'rgba(255,255,255,.42)';
    c.beginPath();
    c.ellipse(
      Math.cos(a) * r * 0.5,
      Math.sin(a) * r * 0.5,
      r * 0.26,
      r * 0.17,
      a + 1.57,
      0,
      7,
    );
    c.fill();
  });
}
/**
 * The streak behind something quick: give the way as a function of time.
 * @example trail(c, (s) => fly(between(s, 1, 2, ease.linear), a, b, 90), t, 9);
 */
export function trail(
  c: C,
  where: (t: number) => Point,
  t: number,
  r: number,
  color: string = ink.white,
  seconds = 0.22,
): void {
  for (let i = 10; i >= 1; i -= 1) {
    const [x, y] = where(t - (i / 10) * seconds);
    c.fillStyle = clear(color, 0.34 * (1 - i / 11));
    c.beginPath();
    c.arc(x, y, r * (1 - i * 0.07), 0, Math.PI * 2);
    c.fill();
  }
}
/** Cricket bat: the hands are at 0, 0, the blade goes along x. For `inRight`. */
export function bat(c: C, long: number): void {
  const w = long * 0.075;
  c.lineJoin = 'round';
  box(
    c,
    -long * 0.12,
    -w * 0.32,
    long * 0.36,
    w * 0.64,
    w * 0.3,
    '#2f66c8',
    ink.dark,
    EDGE,
  );
  c.beginPath();
  c.moveTo(long * 0.2, -w * 0.4);
  c.quadraticCurveTo(long * 0.28, -w, long * 0.36, -w);
  c.lineTo(long * 0.86, -w);
  c.quadraticCurveTo(long * 0.95, 0, long * 0.86, w);
  c.lineTo(long * 0.36, w);
  c.quadraticCurveTo(long * 0.28, w, long * 0.2, w * 0.4);
  c.closePath();
  c.strokeStyle = ink.dark;
  c.lineWidth = EDGE * 1.6;
  c.stroke();
  c.fillStyle = '#edc98a';
  c.fill();
  box(
    c,
    long * 0.36,
    -w * 0.75,
    long * 0.46,
    w * 0.5,
    w * 0.2,
    'rgba(255,255,255,.4)',
  );
  box(c, long * 0.52, -w * 0.72, long * 0.17, w * 1.44, 2, '#e0483c');
}
/** Racket, held at 0, 0: `badminton` or `tabletennis`. For `inRight`. */
export function racket(
  c: C,
  long: number,
  kind: 'badminton' | 'tabletennis' = 'badminton',
  color: string = ink.red,
): void {
  if (kind === 'tabletennis') {
    const r = long * 0.36;
    box(
      c,
      -long * 0.1,
      -long * 0.055,
      long * 0.42,
      long * 0.11,
      3,
      '#c98f55',
      ink.dark,
      EDGE,
    );
    oval(c, long * 0.62, 0, r, r * 0.92, color, ink.dark, EDGE);
    oval(c, long * 0.55, -r * 0.35, r * 0.5, r * 0.3, 'rgba(255,255,255,.25)');
    return;
  }
  const rx = long * 0.2,
    ry = long * 0.145,
    m = long * 0.8;
  line(c, 0, 0, m - rx, 0, ink.dark, 6);
  line(c, 0, 0, m - rx, 0, '#c9d2e8', 3);
  line(c, -long * 0.08, 0, long * 0.17, 0, ink.dark, 8);
  line(c, -long * 0.08, 0, long * 0.17, 0, color, 5);
  oval(c, m, 0, rx, ry, 'rgba(255,255,255,.4)', ink.dark, 6);
  c.save();
  c.clip();
  c.beginPath();
  for (let i = -4; i <= 4; i += 1) {
    c.moveTo(m + (i / 5) * rx, -ry);
    c.lineTo(m + (i / 5) * rx, ry);
    c.moveTo(m - rx, (i / 5) * ry);
    c.lineTo(m + rx, (i / 5) * ry);
  }
  c.strokeStyle = 'rgba(255,255,255,.75)';
  c.lineWidth = 1;
  c.stroke();
  c.restore();
  oval(c, m, 0, rx, ry, undefined, color, 3);
}

// ---- small things

/** A sheet of paper with lines; `mark` writes on it, e.g. "A+" or "17/20". */
export function paper(
  c: C,
  x: number,
  y: number,
  w: number,
  how: { turn?: number; mark?: string; lines?: number; color?: string } = {},
): void {
  const h = w * 1.36,
    { lines = 7, color = '#fffdf6' } = how;
  at(c, x, y, { turn: how.turn ?? 0 }, () => {
    box(c, -w / 2 + 3, -h / 2 + 5, w, h, 4, 'rgba(12,16,44,.22)');
    box(c, -w / 2, -h / 2, w, h, 4, color, ink.dark, EDGE);
    for (let i = 0; i < lines; i += 1) {
      const py = -h / 2 + h * (0.16 + (0.74 * i) / Math.max(1, lines - 1));
      line(
        c,
        -w * 0.38,
        py,
        w * (i % 3 === 2 ? 0.12 : 0.38),
        py,
        i ? '#b4bdd6' : '#6f7fae',
        Math.max(1.5, w * 0.028),
      );
    }
    if (how.mark)
      text(c, how.mark, w * 0.16, h * 0.28, { size: w * 0.3, color: ink.red });
  });
}
/** A cup of chai that steams. x, y is the middle of its foot. */
export function cup(c: C, x: number, y: number, h: number, t = 0): void {
  const w = h * 0.42;
  shadow(c, x, y, w * 1.3, w * 0.3);
  c.beginPath();
  c.ellipse(x + w * 0.95, y - h * 0.5, w * 0.42, h * 0.24, 0, 0, Math.PI * 2);
  c.strokeStyle = ink.dark;
  c.lineWidth = h * 0.13 + 4;
  c.stroke();
  c.strokeStyle = '#fdf6e6';
  c.lineWidth = h * 0.13;
  c.stroke();
  c.beginPath();
  c.moveTo(x - w, y - h);
  c.quadraticCurveTo(x - w * 0.95, y - h * 0.1, x - w * 0.6, y);
  c.lineTo(x + w * 0.6, y);
  c.quadraticCurveTo(x + w * 0.95, y - h * 0.1, x + w, y - h);
  c.closePath();
  c.strokeStyle = ink.dark;
  c.lineWidth = EDGE * 1.7;
  c.stroke();
  c.fillStyle = '#fdf6e6';
  c.fill();
  c.fillStyle = '#1aa6b4';
  c.fillRect(x - w * 0.93, y - h * 0.62, w * 1.86, h * 0.12);
  oval(c, x, y - h, w, w * 0.26, '#b8703a', ink.dark, EDGE);
  oval(c, x, y - h + 1, w * 0.76, w * 0.15, '#cf8a50');
  c.save();
  c.lineCap = 'round';
  c.lineWidth = Math.max(3, h * 0.07);
  for (const i of [-1, 0, 1]) {
    const k = loop(t * 0.6 + i * 0.31, 1);
    c.globalAlpha = 0.65 * Math.sin(k * Math.PI);
    c.strokeStyle = '#fffdf6';
    const px = x + i * w * 0.5,
      py = y - h * (1.15 + 0.5 * k);
    c.beginPath();
    c.moveTo(px, py);
    c.bezierCurveTo(
      px + 9,
      py - h * 0.18,
      px - 9,
      py - h * 0.36,
      px + 3,
      py - h * 0.52,
    );
    c.stroke();
  }
  c.restore();
}
/** A telephone; `screen` draws on it (0, 0 is the middle, w wide and 2w high). */
export function phone(
  c: C,
  x: number,
  y: number,
  w: number,
  how: { turn?: number; lit?: number; screen?: (c: C) => void } = {},
): void {
  const h = w * 2;
  at(c, x, y, { turn: how.turn ?? 0 }, () => {
    if (how.lit) glow(c, 0, 0, w * 1.9, '#9fe8ff', 0.5 * how.lit);
    box(
      c,
      -w / 2 - w * 0.07,
      -h / 2 - w * 0.08,
      w * 1.14,
      h + w * 0.16,
      w * 0.17,
      ink.dark,
      '#46518a',
      2,
    );
    box(
      c,
      -w / 2,
      -h / 2,
      w,
      h,
      w * 0.09,
      how.screen || how.lit ? '#e9f6ff' : '#28315c',
    );
    if (how.screen) {
      c.save();
      c.beginPath();
      c.roundRect(-w / 2, -h / 2, w, h, w * 0.09);
      c.clip();
      how.screen(c);
      c.restore();
    }
    shape(
      c,
      [
        [-w * 0.1, -h / 2],
        [w * 0.22, -h / 2],
        [-w * 0.2, h / 2],
        [-w / 2, h / 2],
        [-w / 2, h * 0.1],
      ],
      'rgba(255,255,255,.1)',
    );
  });
}
/** A book, shut; x, y is its middle. */
export function book(
  c: C,
  x: number,
  y: number,
  w: number,
  color: string = ink.teal,
  turn = 0,
): void {
  const h = w * 1.3;
  at(c, x, y, { turn }, () => {
    box(c, -w / 2 + 3, -h / 2 + 5, w, h, 5, 'rgba(12,16,44,.25)');
    box(c, -w / 2, -h / 2 + 4, w, h, 5, '#fdf6e6', ink.dark, EDGE);
    box(c, -w / 2, -h / 2, w, h - 3, 5, color, ink.dark, EDGE);
    box(c, -w / 2, -h / 2, w * 0.13, h - 3, 3, shade(color, -0.25));
    box(c, -w * 0.24, -h * 0.3, w * 0.6, h * 0.2, 3, '#fdf6e6');
  });
}
/** A cardboard or wooden box that stands on the ground. */
export function crate(
  c: C,
  x: number,
  y: number,
  w: number,
  color = '#c99a63',
): void {
  const h = w * 0.72;
  shadow(c, x, y, w * 0.62, w * 0.1);
  box(c, x - w / 2, y - h, w, h, 4, color, ink.dark, EDGE);
  box(c, x + w * 0.2, y - h + 2, w * 0.3 - 2, h - 4, 3, shade(color, -0.12));
  c.fillStyle = shade(color, 0.3);
  c.fillRect(x - w * 0.09, y - h + 1.5, w * 0.18, h - 3);
}

// ---- furniture

/** A table from the side; x, y is the ground under its middle. */
export function table(
  c: C,
  x: number,
  y: number,
  w: number,
  h: number,
  color = '#b9804f',
): void {
  shadow(c, x, y, w * 0.55, 9);
  for (const s of [-1, 1]) {
    box(
      c,
      x + s * w * 0.42 - 6,
      y - h,
      12,
      h,
      3,
      shade(color, -0.25),
      ink.dark,
      EDGE,
    );
  }
  box(c, x - w / 2, y - h - 6, w, 17, 5, color, ink.dark, EDGE);
  box(c, x - w / 2 + 5, y - h - 3, w - 10, 4, 2, shade(color, 0.3));
}
/** A chair from the side; its seat is at `h` px, so the hips go to [x, y - h - 0.05 * height]. */
export function chair(
  c: C,
  x: number,
  y: number,
  h: number,
  how: { flip?: boolean; color?: string } = {},
): void {
  const { color = '#3f6f9c' } = how;
  shadow(c, x, y, h * 0.62, 7);
  at(c, x, y, { flip: how.flip ?? false }, () => {
    for (const p of [-0.42, 0.42]) {
      line(c, p * h, 0, p * h * 0.85, -h, ink.dark, 8);
      line(c, p * h, 0, p * h * 0.85, -h, '#8792ad', 4.5);
    }
    line(c, -0.4 * h, -h, -0.56 * h, -h * 1.95, ink.dark, 8);
    line(c, -0.4 * h, -h, -0.56 * h, -h * 1.95, '#8792ad', 4.5);
    at(c, -0.52 * h, -h * 1.72, { turn: -9 }, () =>
      box(c, -5, -h * 0.3, 11, h * 0.62, 5, color, ink.dark, EDGE),
    );
    box(c, -h * 0.5, -h - 5, h, 12, 6, color, ink.dark, EDGE);
  });
}
/** A computer; `screen` draws on it (0, 0 is the middle, w wide, 0.6 w high). */
export function computer(
  c: C,
  x: number,
  y: number,
  w: number,
  screen?: (c: C) => void,
): void {
  const h = w * 0.6;
  shape(
    c,
    [
      [x - w * 0.1, y - w * 0.2],
      [x + w * 0.1, y - w * 0.2],
      [x + w * 0.18, y],
      [x - w * 0.18, y],
    ],
    '#6d7898',
    ink.dark,
    EDGE,
  );
  const top = y - w * 0.14 - h;
  box(c, x - w / 2 - 8, top - 8, w + 16, h + 16, 9, '#39436e', ink.dark, EDGE);
  box(c, x - w / 2, top, w, h, 4, '#10183a');
  if (screen) {
    c.save();
    c.beginPath();
    c.rect(x - w / 2, top, w, h);
    c.clip();
    c.translate(x, top + h / 2);
    screen(c);
    c.restore();
  }
}

// ---- outside

/** A tree: `round`, `tall` (eucalyptus) or `palm`. It moves a little with `t`. */
export function tree(
  c: C,
  x: number,
  y: number,
  h: number,
  how: { kind?: 'round' | 'tall' | 'palm'; t?: number; color?: string } = {},
): void {
  const { kind = 'round', t = 0 } = how;
  const green = how.color ?? (kind === 'tall' ? '#7fa65a' : '#4f9450');
  shadow(c, x, y, h * 0.24, h * 0.05);
  const sway = Math.sin(t * 1.3 + x) * h * 0.008;
  const trunk = (w: number, high: number, color: string) => {
    c.beginPath();
    c.moveTo(x - w, y);
    c.quadraticCurveTo(
      x - w * 0.5,
      y - high * 0.5,
      x - w * 0.4 + sway,
      y - high,
    );
    c.lineTo(x + w * 0.4 + sway, y - high);
    c.quadraticCurveTo(x + w * 0.5, y - high * 0.5, x + w, y);
    c.closePath();
    c.fillStyle = color;
    c.strokeStyle = shade(color, -0.45);
    c.lineWidth = EDGE;
    c.stroke();
    c.fill();
  };
  if (kind === 'palm') {
    trunk(h * 0.035, h * 0.8, '#a67c52');
    for (let i = 0; i < 7; i += 1) {
      const a = Math.PI * (1.02 + (i / 6) * 0.96) + sway * 0.02,
        px = x + sway + Math.cos(a) * h * 0.34,
        py = y - h * 0.8 + Math.sin(a) * h * 0.22 + h * 0.12;
      c.beginPath();
      c.moveTo(x + sway, y - h * 0.8);
      c.quadraticCurveTo(
        x + sway + Math.cos(a) * h * 0.2,
        y - h * 0.95 + Math.sin(a) * h * 0.12,
        px,
        py,
      );
      c.quadraticCurveTo(
        x + sway + Math.cos(a) * h * 0.16,
        y - h * 0.86 + Math.sin(a) * h * 0.08,
        x + sway,
        y - h * 0.77,
      );
      c.fillStyle = i % 2 ? green : shade(green, -0.14);
      c.fill();
      c.strokeStyle = shade(green, -0.4);
      c.lineWidth = 1.6;
      c.stroke();
    }
    return;
  }
  trunk(
    h * (kind === 'tall' ? 0.022 : 0.045),
    h * 0.6,
    kind === 'tall' ? '#d8cbb4' : '#85603f',
  );
  const leaves =
    kind === 'tall'
      ? [
          [-0.07, 0.66, 0.1],
          [0.09, 0.74, 0.11],
          [-0.05, 0.84, 0.1],
          [0.03, 0.93, 0.08],
          [0.12, 0.6, 0.07],
        ]
      : [
          [-0.17, 0.56, 0.15],
          [0.18, 0.56, 0.15],
          [-0.1, 0.74, 0.17],
          [0.11, 0.75, 0.17],
          [0, 0.6, 0.18],
          [0, 0.86, 0.13],
        ];
  c.beginPath();
  for (const [a, b, r] of leaves as [number, number, number][]) {
    c.moveTo(x + (a + r) * h + sway * 2 * b, y - b * h);
    c.arc(x + a * h + sway * 2 * b, y - b * h, r * h, 0, Math.PI * 2);
  }
  c.strokeStyle = shade(green, -0.42);
  c.lineWidth = EDGE * 2;
  c.stroke();
  c.fillStyle = green;
  c.fill();
  c.fillStyle = shade(green, 0.16);
  for (const [a, b, r] of leaves as [number, number, number][]) {
    c.beginPath();
    c.arc(
      x + (a - r * 0.25) * h + sway * 2 * b,
      y - (b + r * 0.28) * h,
      r * h * 0.55,
      0,
      Math.PI * 2,
    );
    c.fill();
  }
}
/**
 * A block of the campus: sand-coloured walls, pointed arches, flat roof. x, y is
 * the ground at its lower left corner. `lit` 0..1 puts light in the windows.
 */
export function building(
  c: C,
  x: number,
  y: number,
  w: number,
  h: number,
  how: {
    color?: string;
    floors?: number;
    bays?: number;
    name?: string;
    lit?: number;
    door?: boolean;
  } = {},
): void {
  const { color = '#e6cf9f', floors = 3, lit = 0, door = true } = how;
  const bays = how.bays ?? Math.max(3, Math.round(w / (h * 0.3)));
  shadow(c, x + w / 2, y, w * 0.56, h * 0.05);
  box(c, x, y - h, w, h, 3, color, ink.dark, EDGE);
  c.fillStyle = shade(color, -0.1);
  c.fillRect(x + w * 0.82, y - h + 1.5, w * 0.18 - 1.5, h - 3);
  // Edge of the roof.
  box(
    c,
    x - 6,
    y - h - h * 0.035,
    w + 12,
    h * 0.065,
    3,
    shade(color, -0.24),
    ink.dark,
    EDGE,
  );
  const glass = mix('#2f4a4c', '#ffd67a', lit),
    bay = w / bays,
    floor = (h * 0.93) / floors;
  const middle = Math.floor(bays / 2);
  for (let i = 0; i < bays; i += 1) {
    const mx = x + bay * (i + 0.5),
      bw = bay * 0.52;
    if (i % 2 === middle % 2 && floors > 1) {
      // An arch through the upper floors.
      const foot = y - (door && i === middle ? 0 : floor * 0.62),
        top = y - h * 0.9;
      const arch = (g: number) => {
        c.beginPath();
        c.moveTo(mx - bw / 2 - g, foot);
        c.lineTo(mx - bw / 2 - g, top + h * 0.17);
        c.quadraticCurveTo(mx - bw / 2 - g, top + h * 0.05, mx, top - g);
        c.quadraticCurveTo(
          mx + bw / 2 + g,
          top + h * 0.05,
          mx + bw / 2 + g,
          top + h * 0.17,
        );
        c.lineTo(mx + bw / 2 + g, foot);
        c.closePath();
      };
      arch(3.5);
      c.fillStyle = '#b7785a';
      c.fill();
      arch(0);
      c.fillStyle = glass;
      c.fill();
      c.strokeStyle = shade(glass, 0.3);
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(mx, top + 4);
      c.lineTo(mx, foot);
      for (let f = 1; f < floors; f += 1) {
        c.moveTo(mx - bw / 2, y - floor * f - 3);
        c.lineTo(mx + bw / 2, y - floor * f - 3);
      }
      c.stroke();
      if (door && i === middle)
        box(
          c,
          mx - bw * 0.34,
          y - floor * 0.6,
          bw * 0.68,
          floor * 0.6,
          2,
          '#3b2a22',
          '#b7785a',
          2,
        );
      continue;
    }
    for (let f = 0; f < floors; f += 1) {
      const top = y - floor * (f + 1) + floor * 0.26;
      box(
        c,
        mx - bw / 2 - 2.5,
        top - 2.5,
        bw + 5,
        floor * 0.48 + 5,
        2,
        '#b7785a',
      );
      box(c, mx - bw / 2, top, bw, floor * 0.48, 1, glass);
      shape(
        c,
        [
          [mx - bw / 2, top + floor * 0.48],
          [mx - bw / 2, top + floor * 0.2],
          [mx, top],
          [mx + bw * 0.24, top],
        ],
        'rgba(255,255,255,.13)',
      );
    }
  }
  if (how.name) {
    const s = Math.max(18, h * 0.12);
    box(
      c,
      x + w * 0.5 - s * 1.9,
      y - h - s * 1.9,
      s * 3.8,
      s * 1.55,
      5,
      '#1b2560',
      ink.white,
      2.5,
    );
    text(c, how.name, x + w * 0.5, y - h - s * 1.1, {
      size: s,
      color: ink.white,
    });
  }
}
/** A car from the side, `w` px long; wheels turn with `way` (px driven). */
export function car(
  c: C,
  x: number,
  y: number,
  w: number,
  how: { color?: string; flip?: boolean; way?: number; lights?: number } = {},
): void {
  const { color = ink.red, way = 0, lights = 0 } = how;
  shadow(c, x, y, w * 0.54, w * 0.055);
  at(c, x, y, { flip: how.flip ?? false }, () => {
    if (lights) glow(c, w * 0.52, -w * 0.14, w * 0.3, '#ffe9a8', lights);
    const h = w * 0.36;
    c.beginPath();
    c.moveTo(-w * 0.49, -h * 0.3);
    c.quadraticCurveTo(-w * 0.5, -h * 0.62, -w * 0.4, -h * 0.64);
    c.quadraticCurveTo(-w * 0.32, -h * 0.98, -w * 0.18, -h);
    c.lineTo(w * 0.06, -h);
    c.quadraticCurveTo(w * 0.17, -h * 0.96, w * 0.25, -h * 0.66);
    c.quadraticCurveTo(w * 0.47, -h * 0.62, w * 0.49, -h * 0.4);
    c.lineTo(w * 0.5, -h * 0.2);
    c.lineTo(-w * 0.49, -h * 0.2);
    c.closePath();
    c.lineJoin = 'round';
    c.strokeStyle = ink.dark;
    c.lineWidth = EDGE * 2;
    c.stroke();
    c.fillStyle = color;
    c.fill();
    c.fillStyle = shade(color, -0.2);
    c.fillRect(-w * 0.485, -h * 0.36, w * 0.97, h * 0.16);
    c.fillStyle = shade(color, 0.3);
    c.fillRect(-w * 0.38, -h * 0.6, w * 0.8, h * 0.05);
    const glass = '#bfe3ee';
    shape(
      c,
      [
        [-w * 0.33, -h * 0.64],
        [-w * 0.24, -h * 0.9],
        [-w * 0.09, -h * 0.91],
        [-w * 0.09, -h * 0.64],
      ],
      glass,
      ink.dark,
      2,
    );
    shape(
      c,
      [
        [-w * 0.05, -h * 0.64],
        [-w * 0.05, -h * 0.91],
        [w * 0.05, -h * 0.91],
        [w * 0.17, -h * 0.64],
      ],
      glass,
      ink.dark,
      2,
    );
    box(
      c,
      w * 0.44,
      -h * 0.55,
      w * 0.05,
      h * 0.13,
      3,
      '#fff3c0',
      ink.dark,
      1.6,
    );
    box(
      c,
      -w * 0.49,
      -h * 0.55,
      w * 0.035,
      h * 0.15,
      2,
      '#ff8a75',
      ink.dark,
      1.6,
    );
    box(c, 0, -h * 0.52, w * 0.05, h * 0.06, 2, shade(color, -0.4));
    for (const p of [-0.29, 0.3]) wheel(c, p * w, -w * 0.075, w * 0.075, way);
  });
}
function wheel(c: C, x: number, y: number, r: number, way: number, spokes = 5) {
  circle(c, x, y, r, '#2a2f45', ink.dark, EDGE);
  circle(c, x, y, r * 0.6, '#d5dbe8');
  for (let i = 0; i < spokes; i += 1) {
    const a = (i / spokes) * Math.PI * 2 + way / r;
    line(
      c,
      x,
      y,
      x + Math.cos(a) * r * 0.55,
      y + Math.sin(a) * r * 0.55,
      '#7a849f',
      Math.max(1.5, r * 0.12),
    );
  }
  circle(c, x, y, r * 0.17, '#4a5578');
}
/** A car or a motorbike from above; `turn` 0 faces right. */
export function carAbove(
  c: C,
  x: number,
  y: number,
  long: number,
  how: { color?: string; turn?: number; kind?: 'car' | 'bike' | 'cart' } = {},
): void {
  const { color = ink.red, turn = 0, kind = 'car' } = how;
  c.save();
  c.translate(long * 0.03, long * 0.045);
  at(c, x, y, { turn }, () =>
    box(
      c,
      -long / 2,
      -long * (kind === 'bike' ? 0.1 : 0.22),
      long,
      long * (kind === 'bike' ? 0.2 : 0.44),
      long * 0.1,
      'rgba(12,16,44,.24)',
    ),
  );
  c.restore();
  at(c, x, y, { turn }, () => {
    if (kind === 'bike') {
      for (const s of [-1, 1])
        box(
          c,
          s * long * 0.36 - long * 0.13,
          -long * 0.045,
          long * 0.26,
          long * 0.09,
          long * 0.045,
          '#2a2f45',
          ink.dark,
          2,
        );
      line(
        c,
        long * 0.24,
        -long * 0.2,
        long * 0.24,
        long * 0.2,
        ink.dark,
        long * 0.06,
      );
      line(
        c,
        long * 0.24,
        -long * 0.19,
        long * 0.24,
        long * 0.19,
        '#aeb7cc',
        long * 0.03,
      );
      oval(c, long * 0.08, 0, long * 0.17, long * 0.1, color, ink.dark, EDGE);
      oval(
        c,
        long * 0.05,
        -long * 0.03,
        long * 0.08,
        long * 0.03,
        shade(color, 0.35),
      );
      box(
        c,
        -long * 0.38,
        -long * 0.075,
        long * 0.34,
        long * 0.15,
        long * 0.06,
        '#33384d',
        ink.dark,
        EDGE,
      );
      circle(c, long * 0.35, 0, long * 0.05, '#fff3c0', ink.dark, 2);
      return;
    }
    const w = long * 0.43;
    if (kind === 'cart') {
      box(c, -long / 2, -w / 2, long, w, 5, '#b9804f', ink.dark, EDGE);
      for (let i = 1; i < 6; i += 1)
        line(
          c,
          -long / 2 + (i * long) / 6,
          -w / 2 + 3,
          -long / 2 + (i * long) / 6,
          w / 2 - 3,
          shade('#b9804f', -0.25),
          2,
        );
      return;
    }
    for (const a of [-0.31, 0.3])
      for (const s of [-1, 1])
        box(
          c,
          a * long - long * 0.07,
          s * w * 0.47 - 4,
          long * 0.14,
          8,
          3,
          '#2a2f45',
        );
    box(c, -long / 2, -w / 2, long, w, long * 0.11, color, ink.dark, EDGE);
    box(
      c,
      -long * 0.46,
      -w * 0.4,
      long * 0.92,
      w * 0.18,
      long * 0.04,
      shade(color, 0.2),
    );
    box(
      c,
      -long * 0.3,
      -w * 0.4,
      long * 0.5,
      w * 0.8,
      long * 0.07,
      '#33486a',
      ink.dark,
      2,
    );
    box(
      c,
      -long * 0.2,
      -w * 0.33,
      long * 0.27,
      w * 0.66,
      long * 0.04,
      shade(color, 0.08),
    );
    for (const s of [-1, 1])
      box(c, long * 0.45, s * w * 0.33 - 4, long * 0.04, 8, 3, '#fff3c0');
  });
}
/** A motorbike from the side. Points for the rider: `bikeSeat`. */
export function bike(
  c: C,
  x: number,
  y: number,
  w: number,
  how: {
    color?: string;
    flip?: boolean;
    way?: number;
    smoke?: number;
    lean?: number;
  } = {},
): void {
  const { color = ink.red, way = 0, smoke = 0 } = how;
  shadow(c, x, y, w * 0.52, w * 0.06);
  at(c, x, y, { flip: how.flip ?? false, turn: how.lean ?? 0 }, () => {
    const r = w * 0.17;
    if (smoke > 0)
      for (let i = 0; i < 4; i += 1) {
        const k = loop(way * 0.01 + i / 4, 1);
        circle(
          c,
          -w * (0.5 + 0.28 * k),
          -w * (0.14 + 0.16 * k),
          w * (0.03 + 0.05 * k),
          `rgba(120,124,140,${0.5 * smoke * (1 - k)})`,
        );
      }
    const bar = (a: Point, b: Point, wide: number, tone: string) => {
      line(c, ...a, ...b, ink.dark, wide + 4);
      line(c, ...a, ...b, tone, wide);
    };
    bar([-w * 0.33, -r], [-w * 0.05, -w * 0.2], w * 0.03, '#8d97b0');
    bar([w * 0.33, -r], [w * 0.22, -w * 0.46], w * 0.028, '#c4ccdc');
    wheel(c, -w * 0.33, -r, r, way, 9);
    wheel(c, w * 0.33, -r, r, way, 9);
    c.lineWidth = w * 0.035;
    c.strokeStyle = shade(color, -0.1);
    c.beginPath();
    c.arc(w * 0.33, -r, r * 1.16, Math.PI * 1.15, Math.PI * 1.75);
    c.stroke();
    // Engine and exhaust.
    bar([-w * 0.02, -w * 0.1], [-w * 0.46, -w * 0.13], w * 0.035, '#c4ccdc');
    box(
      c,
      -w * 0.09,
      -w * 0.25,
      w * 0.2,
      w * 0.17,
      5,
      '#6d7898',
      ink.dark,
      EDGE,
    );
    for (let i = 0; i < 3; i += 1)
      line(
        c,
        -w * 0.07,
        -w * (0.21 - i * 0.035),
        w * 0.09,
        -w * (0.21 - i * 0.035),
        '#a9b2c8',
        2,
      );
    // Seat, side, tank.
    shape(
      c,
      [
        [-w * 0.42, -w * 0.37],
        [-w * 0.06, -w * 0.35],
        [-w * 0.08, -w * 0.25],
        [-w * 0.32, -w * 0.29],
      ],
      shade(color, -0.12),
      ink.dark,
      EDGE,
    );
    box(
      c,
      -w * 0.43,
      -w * 0.42,
      w * 0.41,
      w * 0.065,
      w * 0.03,
      '#2f344b',
      ink.dark,
      EDGE,
    );
    c.beginPath();
    c.moveTo(-w * 0.05, -w * 0.36);
    c.quadraticCurveTo(-w * 0.03, -w * 0.47, w * 0.1, -w * 0.465);
    c.quadraticCurveTo(w * 0.2, -w * 0.46, w * 0.2, -w * 0.36);
    c.quadraticCurveTo(w * 0.08, -w * 0.3, -w * 0.05, -w * 0.36);
    c.closePath();
    c.fillStyle = color;
    c.fill();
    c.strokeStyle = ink.dark;
    c.lineWidth = EDGE;
    c.stroke();
    oval(c, w * 0.07, -w * 0.42, w * 0.08, w * 0.018, shade(color, 0.4));
    // Handlebar and lamp.
    bar([w * 0.22, -w * 0.46], [w * 0.14, -w * 0.56], w * 0.024, '#3a4260');
    circle(c, w * 0.27, -w * 0.43, w * 0.05, '#fff3c0', ink.dark, EDGE);
  });
}
/** Hips, hands and feet of somebody who sits on `bike(c, x, y, w)`. */
export const bikeSeat = (
  x: number,
  y: number,
  w: number,
  flip = false,
): {
  hip: Point;
  hands: { right: Point; left: Point };
  feet: { right: Point; left: Point };
} => {
  const p = (a: number, b: number): Point => [
    x + (flip ? -a : a) * w,
    y + b * w,
  ];
  return {
    hip: p(-0.13, -0.47),
    hands: { right: p(0.14, -0.57), left: p(0.16, -0.57) },
    feet: { right: p(0.02, -0.08), left: p(0.04, -0.09) },
  };
};
/** The light of a torch or a lamp: a cone from x, y; `to` is its direction (degrees). */
export function beam(
  c: C,
  x: number,
  y: number,
  to: number,
  long: number,
  how: { wide?: number; color?: string; alpha?: number } = {},
): void {
  const { wide = 20, color = '#ffe7a0', alpha = 0.6 } = how;
  at(c, x, y, { turn: to }, () => {
    const g = c.createRadialGradient(0, 0, 4, 0, 0, long);
    g.addColorStop(0, clear(color, alpha));
    g.addColorStop(0.7, clear(color, alpha * 0.45));
    g.addColorStop(1, clear(color, 0));
    c.fillStyle = g;
    const a = (wide * Math.PI) / 180;
    c.beginPath();
    c.moveTo(0, 0);
    c.arc(0, 0, long, -a, a);
    c.closePath();
    c.fill();
  });
}
/** A torch in the hand, for `inRight`. */
export function torch(c: C, long: number): void {
  box(
    c,
    -long * 0.3,
    -long * 0.12,
    long * 0.8,
    long * 0.24,
    3,
    '#39436e',
    ink.dark,
    EDGE,
  );
  shape(
    c,
    [
      [long * 0.5, -long * 0.12],
      [long * 0.75, -long * 0.22],
      [long * 0.75, long * 0.22],
      [long * 0.5, long * 0.12],
    ],
    '#ffc94a',
    ink.dark,
    EDGE,
  );
}
/** A megaphone in the hand, for `inRight`. */
export function megaphone(c: C, long: number): void {
  box(
    c,
    -long * 0.2,
    -long * 0.1,
    long * 0.3,
    long * 0.2,
    3,
    '#39436e',
    ink.dark,
    EDGE,
  );
  shape(
    c,
    [
      [long * 0.1, -long * 0.12],
      [long * 0.85, -long * 0.42],
      [long * 0.85, long * 0.42],
      [long * 0.1, long * 0.12],
    ],
    '#fdf6e6',
    ink.dark,
    EDGE,
  );
  oval(c, long * 0.85, 0, long * 0.1, long * 0.42, ink.red, ink.dark, EDGE);
}
