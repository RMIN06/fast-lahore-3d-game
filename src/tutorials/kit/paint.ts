// Colours and the small moves of the brush that everything else is made of.

export type C = CanvasRenderingContext2D;
export type Point = readonly [x: number, y: number];

/** Colours that go well together; use them before you mix your own. */
export const ink = {
  dark: '#1b2147',
  line: '#26304f',
  white: '#fffaf0',
  paper: '#fbf6e9',
  grey: '#8b93a7',
  red: '#e0483c',
  orange: '#f2913d',
  yellow: '#ffc94a',
  green: '#3fae6a',
  teal: '#1aa6b4',
  blue: '#2f66c8',
  purple: '#7a5bb5',
  pink: '#e58aa0',
  brown: '#8a5a3b',
  grass: '#6fae58',
  sand: '#d9b98a',
  brick: '#b8583f',
} as const;

const mixed = new Map<string, string>();
const parts = (hex: string) => {
  const n = parseInt(
    hex.length === 4
      ? hex.replace(/[0-9a-f]/gi, '$&$&').slice(1)
      : hex.slice(1),
    16,
  );
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const;
};
/** `#rrggbb` mixed with another colour, 0..1. */
export function mix(a: string, b: string, k: number): string {
  const step = Math.round(k * 32);
  const name = a + b + step;
  let made = mixed.get(name);
  if (!made) {
    const p = parts(a),
      q = parts(b);
    made = `#${p
      .map((v, i) =>
        Math.round(v + ((q[i]! - v) * step) / 32)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')}`;
    // Colours that fade with the time would fill it slowly.
    if (mixed.size > 4000) mixed.clear();
    mixed.set(name, made);
  }
  return made;
}
/** Darker below 0, lighter above: `shade('#3f8', -0.3)`. */
export const shade = (color: string, k: number): string =>
  k < 0 ? mix(color, '#141a3a', -k) : mix(color, '#fff6df', k);
/** The same colour, see-through. */
export function clear(color: string, alpha: number): string {
  const [r, g, b] = parts(color);
  return `rgba(${r},${g},${b},${Math.round(alpha * 100) / 100})`;
}

export interface Placed {
  /** Degrees, clockwise. */
  turn?: number;
  size?: number;
  alpha?: number;
  /** Mirrored left to right. */
  flip?: boolean;
}
/** Draws something at a place, turned and sized; everything is put back after it. */
export function at(
  c: C,
  x: number,
  y: number,
  how: Placed,
  draw: (c: C) => void,
): void {
  const { turn = 0, size = 1, alpha = 1, flip } = how;
  if (size === 0 || alpha <= 0) return;
  c.save();
  c.translate(x, y);
  if (turn) c.rotate((turn * Math.PI) / 180);
  c.scale(flip ? -size : size, size);
  if (alpha < 1) c.globalAlpha *= alpha;
  draw(c);
  c.restore();
}

/** Looks closer at a point of the stage: it moves to the middle, `zoom` times as big. */
export function lookAt(
  c: C,
  x: number,
  y: number,
  zoom: number,
  draw: (c: C) => void,
): void {
  c.save();
  c.translate(480, 270);
  c.scale(zoom, zoom);
  c.translate(-x, -y);
  draw(c);
  c.restore();
}

export function circle(
  c: C,
  x: number,
  y: number,
  r: number,
  fill?: string,
  line?: string,
  width = 2,
): void {
  c.beginPath();
  c.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
  ink2(c, fill, line, width);
}
export function oval(
  c: C,
  x: number,
  y: number,
  rx: number,
  ry: number,
  fill?: string,
  line?: string,
  width = 2,
  turn = 0,
): void {
  c.beginPath();
  c.ellipse(
    x,
    y,
    Math.max(0, rx),
    Math.max(0, ry),
    (turn * Math.PI) / 180,
    0,
    Math.PI * 2,
  );
  ink2(c, fill, line, width);
}
/** A rectangle with round corners; x, y is the upper left corner. */
export function box(
  c: C,
  x: number,
  y: number,
  w: number,
  h: number,
  r = 0,
  fill?: string,
  line?: string,
  width = 2,
): void {
  c.beginPath();
  c.roundRect(x, y, w, h, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  ink2(c, fill, line, width);
}
/** A shape with corners. */
export function shape(
  c: C,
  points: readonly Point[],
  fill?: string,
  line?: string,
  width = 2,
): void {
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  ink2(c, fill, line, width);
}
export function line(
  c: C,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  width = 3,
): void {
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.lineCap = 'round';
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}
function ink2(c: C, fill?: string, stroke?: string, width = 2) {
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (stroke) {
    c.lineJoin = 'round';
    c.strokeStyle = stroke;
    c.lineWidth = width;
    c.stroke();
  }
}

/** The soft dark spot under everything that stands on the ground. */
export function shadow(
  c: C,
  x: number,
  y: number,
  rx: number,
  ry = rx * 0.24,
  alpha = 0.22,
): void {
  c.fillStyle = `rgba(16,20,48,${alpha * 0.5})`;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  c.fill();
  c.beginPath();
  c.ellipse(x, y, rx * 0.74, ry * 0.7, 0, 0, Math.PI * 2);
  c.fill();
}

/** Soft light: a lamp, the sun, something that shines. */
export function glow(
  c: C,
  x: number,
  y: number,
  r: number,
  color: string,
  alpha = 0.8,
): void {
  if (alpha <= 0 || r <= 0) return;
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, clear(color, alpha));
  g.addColorStop(0.35, clear(color, alpha * 0.4));
  g.addColorStop(1, clear(color, 0));
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}

/** From one colour above to another below. */
export function wash(
  c: C,
  x: number,
  y: number,
  w: number,
  h: number,
  top: string,
  bottom: string,
): void {
  const g = c.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  c.fillStyle = g;
  c.fillRect(x, y, w, h);
}

export const SIGN =
  "Bahnschrift, 'DIN Alternate', 'Roboto Condensed', 'Arial Narrow', sans-serif";
export interface Lettering {
  /** Height of the letters (px). Never under 18 on the stage. */
  size?: number;
  color?: string;
  align?: 'left' | 'center' | 'right';
  weight?: number;
  /** A line round the letters, so that they can be read on every ground. */
  edge?: string;
}
/** Words; x, y is the middle of the line (or its left or right end). */
export function text(
  c: C,
  words: string,
  x: number,
  y: number,
  how: Lettering = {},
): void {
  const { size = 24, color = ink.dark, align = 'center', weight = 700 } = how;
  c.font = `${weight} ${size}px ${SIGN}`;
  c.textAlign = align;
  c.textBaseline = 'middle';
  if (how.edge) {
    c.lineJoin = 'round';
    c.strokeStyle = how.edge;
    c.lineWidth = size * 0.24;
    c.strokeText(words, x, y);
  }
  c.fillStyle = color;
  c.fillText(words, x, y);
}
/** How wide the words are (px). */
export function wide(c: C, words: string, size = 24, weight = 700): number {
  c.font = `${weight} ${size}px ${SIGN}`;
  return c.measureText(words).width || 0;
}
/** Words on a small plate; x, y is its middle. */
export function label(
  c: C,
  words: string,
  x: number,
  y: number,
  how: Lettering & { back?: string; show?: number } = {},
): void {
  const { size = 22, back = ink.dark, color = ink.white, show = 1 } = how;
  if (show <= 0) return;
  at(c, x, y, { size: show, alpha: clamp1(show * 1.6) }, () => {
    const w = wide(c, words, size, how.weight) + size * 1.1,
      h = size * 1.65;
    box(c, -w / 2, -h / 2 + 3, w, h, h / 2, 'rgba(12,16,44,.28)');
    box(c, -w / 2, -h / 2, w, h, h / 2, back);
    text(c, words, 0, size * 0.06, {
      size,
      color,
      ...(how.weight ? { weight: how.weight } : {}),
    });
  });
}
const clamp1 = (v: number) => Math.max(0, Math.min(1, v));
