import { at, ink, shade } from './paint';
import type { C } from './paint';
import { clamp, lerp } from './time';

// A big hand for everything that is done with the fingers: a striker, a chess
// piece, a cable, a phone. Fingers are numbers, so two shapes can be mixed.

/** Thumb, pointing, middle, ring and little finger: 0 straight .. 1 shut. */
export type Fingers = readonly [number, number, number, number, number];
export const fingers = {
  open: [0, 0, 0, 0, 0],
  rest: [0.35, 0.22, 0.28, 0.33, 0.4],
  fist: [1, 1, 1, 1, 1],
  point: [0.85, 0, 1, 1, 1],
  pinch: [0.8, 0.46, 0.55, 0.66, 0.76],
  grip: [0.75, 0.62, 0.62, 0.64, 0.66],
  /** Ready to flick: mix it with `point` in a tenth of a second. */
  flick: [0.7, 0.72, 0.95, 1, 1],
} satisfies Record<string, Fingers>;
export const blendFingers = (a: Fingers, b: Fingers, k: number): Fingers => [
  lerp(a[0], b[0], k),
  lerp(a[1], b[1], k),
  lerp(a[2], b[2], k),
  lerp(a[3], b[3], k),
  lerp(a[4], b[4], k),
];

export interface Hand {
  /** The wrist. */
  x: number;
  y: number;
  /** Wrist to finger tip (px): 90 to 200. */
  size: number;
  /** Where the fingers point: 0 right, 90 down, 270 up. */
  turn?: number;
  shape?: Fingers;
  /** A left hand; the right one is drawn otherwise. */
  left?: boolean;
  /** The inner side is seen. */
  palm?: boolean;
  skin?: string;
  /** Colour of the sleeve, and how much of the arm is seen (1 = as long as the hand). */
  sleeve?: string;
  arm?: number;
  /** Drawn under the thumb and over the palm: what it holds. x along the fingers. */
  hold?: (c: C) => void;
}
const LONG = [0.4, 0.45, 0.42, 0.33],
  ROW = [-0.158, -0.052, 0.054, 0.152];

/** @example hand(c, { x: 300, y: 400, size: 140, turn: -60, shape: fingers.point }) */
export function hand(c: C, h: Hand): void {
  const { shape = fingers.rest, skin = '#d39a6c', sleeve = ink.teal } = h,
    s = h.size;
  const edge = Math.max(1.6, s * 0.016),
    dark = shade(skin, -0.45);
  const tube = (
    x0: number,
    y0: number,
    r0: number,
    x1: number,
    y1: number,
    r1: number,
    fill: string,
    lined = true,
  ) => {
    const a = Math.atan2(y1 - y0, x1 - x0);
    c.beginPath();
    c.arc(x0 * s, y0 * s, r0 * s, a + Math.PI / 2, a - Math.PI / 2);
    c.arc(x1 * s, y1 * s, r1 * s, a - Math.PI / 2, a + Math.PI / 2);
    c.closePath();
    if (lined) {
      c.lineJoin = 'round';
      c.strokeStyle = dark;
      c.lineWidth = edge * 2;
      c.stroke();
    }
    c.fillStyle = fill;
    c.fill();
  };
  at(c, h.x, h.y, { turn: h.turn ?? 0 }, () => {
    if (h.left !== Boolean(h.palm)) c.scale(1, -1);
    // The arm in its sleeve.
    const long = h.arm ?? 0.9;
    if (long > 0) {
      c.beginPath();
      c.moveTo(-0.06 * s, -0.135 * s);
      c.lineTo(-(long + 0.06) * s, -0.2 * s);
      c.lineTo(-(long + 0.06) * s, 0.2 * s);
      c.lineTo(-0.06 * s, 0.135 * s);
      c.closePath();
      c.lineJoin = 'round';
      c.strokeStyle = shade(sleeve, -0.45);
      c.lineWidth = edge * 2;
      c.stroke();
      c.fillStyle = sleeve;
      c.fill();
      c.beginPath();
      c.moveTo(-0.06 * s, -0.1 * s);
      c.lineTo(-(long + 0.06) * s, -0.15 * s);
      c.lineTo(-(long + 0.06) * s, -0.04 * s);
      c.lineTo(-0.06 * s, -0.02 * s);
      c.closePath();
      c.fillStyle = shade(sleeve, 0.14);
      c.fill();
    }
    const tips = () => {
      for (let i = 0; i < 4; i += 1) {
        const k = clamp(shape[i + 1]!),
          l = LONG[i]! * 0.5,
          y = ROW[i]!,
          fan = (i - 1.4) * 0.05 * (1 - k);
        const x1 = 0.5 + l * Math.cos(k * 1.35),
          y1 = y + fan * 0.5,
          x2 = x1 + l * Math.cos(k * 2.85),
          y2 = y1 + fan * 0.6;
        const tone = h.palm ? skin : shade(skin, -0.05 - 0.12 * k);
        tube(x1, y1, 0.05, x2, y2, 0.042, tone);
        if (!h.palm && k < 0.35) {
          // A nail.
          c.beginPath();
          c.ellipse(
            (x2 + 0.012) * s,
            y2 * s,
            0.026 * s,
            0.024 * s,
            0,
            0,
            Math.PI * 2,
          );
          c.fillStyle = shade(skin, 0.42);
          c.fill();
        }
      }
    };
    const roots = () => {
      for (let i = 0; i < 4; i += 1) {
        const k = clamp(shape[i + 1]!),
          l = LONG[i]! * 0.5,
          y = ROW[i]!,
          fan = (i - 1.4) * 0.05 * (1 - k);
        const x1 = 0.5 + l * Math.cos(k * 1.35);
        tube(0.44, y, 0.056, x1, y + fan * 0.5, 0.05, skin);
        tube(
          0.46,
          y - 0.014,
          0.022,
          x1,
          y + fan * 0.5 - 0.014,
          0.02,
          shade(skin, 0.15),
          false,
        );
      }
    };
    const palm = () => {
      c.beginPath();
      c.moveTo(-0.08 * s, -0.1 * s);
      c.quadraticCurveTo(0.1 * s, -0.17 * s, 0.2 * s, -0.2 * s);
      c.quadraticCurveTo(0.42 * s, -0.235 * s, 0.5 * s, -0.19 * s);
      c.quadraticCurveTo(0.56 * s, 0, 0.5 * s, 0.2 * s);
      c.quadraticCurveTo(0.24 * s, 0.24 * s, -0.08 * s, 0.1 * s);
      c.closePath();
      c.strokeStyle = dark;
      c.lineWidth = edge * 2;
      c.lineJoin = 'round';
      c.stroke();
      c.fillStyle = skin;
      c.fill();
      c.beginPath();
      c.ellipse(0.2 * s, -0.07 * s, 0.22 * s, 0.07 * s, -0.08, 0, Math.PI * 2);
      c.fillStyle = shade(skin, 0.13);
      c.fill();
    };
    const thumb = () => {
      const k = clamp(shape[0]);
      const a = lerp(-1.0, -0.12, k),
        b = lerp(-0.62, 0.42, k);
      const x1 = 0.14 + Math.cos(a) * 0.24,
        y1 = -0.13 + Math.sin(a) * 0.2 - 0.03,
        x2 = x1 + Math.cos(b) * 0.17,
        y2 = y1 + Math.sin(b) * 0.17;
      c.beginPath();
      tube(0.12, -0.1, 0.075, x1, y1, 0.058, skin);
      tube(x1, y1, 0.056, x2, y2, 0.047, skin);
      tube(0.12, -0.1, 0.07, x1, y1, 0.05, skin, false);
      tube(0.16, -0.125, 0.024, x1, y1 - 0.012, 0.02, shade(skin, 0.15), false);
      if (!h.palm) {
        c.beginPath();
        c.ellipse(
          (x2 + Math.cos(b) * 0.012) * s,
          (y2 + Math.sin(b) * 0.012) * s,
          0.028 * s,
          0.024 * s,
          b,
          0,
          Math.PI * 2,
        );
        c.fillStyle = shade(skin, 0.42);
        c.fill();
      }
    };
    if (h.palm) {
      palm();
      roots();
      h.hold?.(c);
      tips();
      thumb();
    } else {
      thumb();
      h.hold?.(c);
      tips();
      roots();
      palm();
    }
    if (long > 0) {
      // The cuff.
      c.beginPath();
      c.roundRect(-0.13 * s, -0.155 * s, 0.09 * s, 0.31 * s, 0.03 * s);
      c.strokeStyle = shade(sleeve, -0.45);
      c.lineWidth = edge * 2;
      c.stroke();
      c.fillStyle = shade(sleeve, 0.22);
      c.fill();
    }
  });
}
