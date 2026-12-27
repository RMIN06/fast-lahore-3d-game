import { FONT } from '../free/tag';
import { panStage, teaIn, TIME } from './rules';
import type { Counter } from './rules';

// Where everything stands on the counter, from where one looks at it, and the
// signs. The first part is plain numbers, so that a test can put every sign
// through the lens and measure its letters.

export const TOP = 0.9;
export const AT = {
  oil: [-0.74, -0.01],
  griddle: [-0.3, -0.01],
  pans: [
    [0.14, -0.01],
    [0.52, -0.01],
  ],
  ice: [0.98, -0.03],
  milk: [-0.02, 0.28],
  leaves: [0.225, 0.28],
  sugar: [0.47, 0.28],
  cash: [
    [0.76, 0.28],
    [0.9, 0.28],
    [1.04, 0.28],
    [1.18, 0.28],
  ],
  bin: [-0.62, 0.3],
  /** Raw samosas, and the board with the dough. */
  tray: [-0.83, 0.28],
  dough: [-0.28, 0.283],
  shelf: (i: number) => [-0.8 + i * 0.235, -0.3] as const,
} as const;
export const SHELF_TOP = TOP + 0.075;
/** The ledge on the customers' side: here stands what they were given. */
export const LEDGE = { y: TOP + 0.115, z: -0.5, deep: 0.2 } as const;
/** Where customers stand, to the right of the middle (m). */
export const PLACE_X = [-0.86, -0.26, 0.34, 0.94] as const,
  PLACE_Z = -0.86;
/** The first, second and third thing somebody was given: to the right of them (m). */
export const LEDGE_X = [0, -0.2, 0.2] as const;
/** The card over a customer. */
export const CARD = { y: 2.03, z: PLACE_Z + 0.12, wide: 0.56 } as const;

/** Kitchen side, a little right of the middle: the panel covers the right edge. */
export const LENS = {
  at: [0.44, 2.03, 1.34],
  look: [0.44, 1.23, -0.6],
  fov: 62,
  /** Half the width that narrow windows still see, as a tangent. */
  width: 1.02,
} as const;

type XYZ = readonly [number, number, number];
/** Through the lens: −1…1 across and up the picture, and how far away (m). */
export function seen(p: XYZ, aspect: number): XYZ {
  const { at, look } = LENS;
  const dx = p[0] - at[0],
    dy = p[1] - at[1],
    ahead = at[2] - p[2],
    down = Math.atan2(at[1] - look[1], at[2] - look[2]);
  const deep = ahead * Math.cos(down) - dy * Math.sin(down),
    up = dy * Math.cos(down) + ahead * Math.sin(down),
    tall = tallOf(aspect);
  return [dx / deep / (tall * aspect), up / deep / tall, deep];
}
const tallOf = (aspect: number) =>
  Math.max(Math.tan((LENS.fov * Math.PI) / 360), LENS.width / aspect);
/** How many pixels a metre has there. */
export const pixels = (deep: number, high: number, aspect: number) =>
  high / 2 / tallOf(aspect) / deep;

// -------------------------------------------------------------------- signs

export interface Sign {
  id: string;
  key: string;
  word: string;
  at: XYZ;
  /** Size of the letters (m); capitals are 0.7 of it high. */
  size: number;
}
const FRONT = 0.4,
  STOVE = 0.175,
  NEAR = 0.044,
  FAR = 0.051;
const front = (
  id: string,
  key: string,
  word: string,
  x: number,
  z: number = FRONT,
): Sign => ({ id, key, word, at: [x, TOP + 0.02, z], size: NEAR });
const stove = (id: string, key: string, word: string, x: number): Sign => ({
  id,
  key,
  word,
  at: [x, TOP + 0.02, STOVE],
  size: FAR,
});
export const SIGNS: readonly Sign[] = [
  stove('samosa', 'A', 'samosa', AT.oil[0]),
  stove('paratha', 'S', 'paratha', AT.griddle[0]),
  stove('pan0', 'R', 'light', AT.pans[0][0]),
  stove('pan1', 'T', 'light', AT.pans[1][0]),
  stove('drink', 'D', 'cold', AT.ice[0]),
  front('milk', 'Q', 'milk', AT.milk[0]),
  front('leaves', 'W', 'leaves', AT.leaves[0]),
  front('sugar', 'E', 'sugar', AT.sugar[0]),
  // The number stands on the money itself.
  front('cash10', 'U', '', AT.cash[0][0]),
  front('cash20', 'I', '', AT.cash[1][0]),
  front('cash50', 'O', '', AT.cash[2][0]),
  front('cash100', 'P', '', AT.cash[3][0]),
  front('bin', 'X', 'bin', AT.bin[0]),
];
/** Parts of a sign, in sizes of its letters. */
const PAD = 0.3,
  CAP = 1.15,
  GAP = 0.28,
  LETTER = 0.61,
  HIGH = 1.5;
/** Width and height of a sign (m). */
export const signSize = (s: {
  word: string;
  size: number;
}): readonly [number, number] => [
  s.size *
    (PAD * 2 + CAP + (s.word ? GAP + LETTER * Math.max(3, s.word.length) : 0)),
  s.size * HIGH,
];

/** Can this be used now? Only then its sign is bright. */
export function usable(c: Counter, id: string): boolean {
  const { menu } = c.day;
  switch (id) {
    case 'samosa':
      return c.oil
        ? c.oil.t >= TIME.samosa && c.oil.t < TIME.samosaBurnt
        : menu.includes('samosa');
    case 'paratha':
      return c.griddle
        ? c.griddle.t >= TIME.side && c.griddle.t < TIME.sideBurnt
        : menu.includes('paratha');
    case 'pan0':
    case 'pan1': {
      const p = c.pans[id === 'pan0' ? 0 : 1];
      return p.lit
        ? panStage(p) === 'ready' && Boolean(teaIn(p))
        : p.milk && p.leaves > 0;
    }
    case 'drink':
      return c.shelf.includes(undefined);
    case 'milk':
    case 'leaves':
    case 'sugar': {
      const i = c.open;
      if (i === undefined) return false;
      const p = c.pans[i]!;
      return id === 'milk' ? !p.milk : id === 'sugar' ? !p.sugar : p.leaves < 2;
    }
    case 'bin':
      return (
        c.pans.some((p) => panStage(p) === 'burnt' || (p.lit && !teaIn(p))) ||
        (c.oil?.t ?? 0) >= TIME.samosaBurnt ||
        (c.griddle?.t ?? 0) >= TIME.sideBurnt
      );
    default:
      return c.paying !== undefined;
  }
}

/** Letters on the canvas (px). */
const INK = 54;
export const signCanvas = (s: {
  word: string;
  size: number;
}): readonly [number, number] => {
  const [w, h] = signSize(s);
  return [Math.ceil((w / s.size) * INK), Math.ceil((h / s.size) * INK)];
};
const fits = (g: CanvasRenderingContext2D, word: string, most: number) => {
  let size = INK;
  do g.font = `700 ${size}px ${FONT}`;
  while (g.measureText(word).width > most && (size -= 1) > INK * 0.7);
};
/** Bright: a cap with its word. Otherwise a small quiet cap (`word` empty). */
export function drawSign(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  key: string,
  word: string,
  bright: boolean,
  lit: boolean,
) {
  const size = bright || lit ? INK : INK * 0.72,
    cap = CAP * size,
    room = w - (2 * PAD + CAP + GAP) * INK;
  g.globalAlpha = bright || lit ? 1 : 0.8;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let left = (w - cap) / 2;
  if (word) {
    left = PAD * INK;
    g.beginPath();
    g.roundRect(2, 2, w - 4, h - 4, h * 0.28);
    g.fillStyle = lit ? '#ffc978' : bright ? '#7a2418' : '#0c1130d0';
    g.fill();
    g.lineWidth = 4;
    g.strokeStyle = lit ? '#fff3d6' : bright ? '#f3cf7a' : '#f3eee466';
    g.stroke();
  }
  // A key as on the keyboard: a cap on its darker side.
  const top = (h - cap) / 2 - 2;
  g.beginPath();
  g.roundRect(left, top + 6, cap, cap, cap * 0.2);
  g.fillStyle = bright || lit ? '#a8804a' : '#6b6f78';
  g.fill();
  g.beginPath();
  g.roundRect(left, top, cap, cap - 2, cap * 0.2);
  g.fillStyle = bright || lit ? '#fff6e0' : '#c9ccd2';
  g.fill();
  g.lineWidth = 3;
  g.strokeStyle = '#1c1210';
  g.stroke();
  g.fillStyle = '#1c1210';
  g.font = `800 ${size * 0.98}px ${FONT}`;
  g.fillText(key, left + cap / 2, top + cap * 0.53);
  if (word) {
    g.textAlign = 'left';
    g.fillStyle = lit ? '#1c1210' : '#fff6e0';
    fits(g, word, room);
    g.fillText(word, left + cap + GAP * INK, h * 0.53);
  }
  g.globalAlpha = 1;
}

// ----------------------------------------------------- how far something is

/** The label on a pot, the griddle or the oil: a ring that fills, and a word. */
export const LABEL = { size: 0.0515, letters: 8 } as const;
export const labelSize = (): readonly [number, number] => [
  LABEL.size * (PAD * 2 + CAP + GAP + LETTER * LABEL.letters),
  LABEL.size * 1.36,
];
export const LABEL_AT: readonly XYZ[] = [
  [AT.pans[0][0], TOP + 0.098, 0.115],
  [AT.pans[1][0], TOP + 0.098, 0.115],
  [AT.oil[0], TOP + 0.098, 0.15],
  [AT.griddle[0], TOP + 0.098, 0.15],
];
export const labelCanvas = (): readonly [number, number] => {
  const [w, h] = labelSize();
  return [Math.ceil((w / LABEL.size) * INK), Math.ceil((h / LABEL.size) * INK)];
};
export type Tone = 'plain' | 'now' | 'spoilt';
const BACK: Record<Tone, string> = {
  plain: '#fdf9eef2',
  now: '#2f9e4c',
  spoilt: '#c8261a',
};
/** `share`: how far the ring has gone; below 0 there is no ring. */
export function drawLabel(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  word: string,
  share: number,
  tone: Tone,
) {
  g.font = `800 ${INK}px ${FONT}`;
  const text = Math.min(g.measureText(word).width, LETTER * 1.1 * 8 * INK),
    ring = share < 0 ? 0 : (CAP + GAP) * INK,
    wide = Math.min(w - 4, text + ring + PAD * 2.4 * INK),
    left = (w - wide) / 2;
  g.beginPath();
  g.roundRect(left, 3, wide, h - 6, h / 2 - 3);
  g.fillStyle = BACK[tone];
  g.fill();
  g.lineWidth = 4;
  g.strokeStyle = tone === 'plain' ? '#2a1c14' : '#ffffff';
  g.stroke();
  const ink = tone === 'plain' ? '#2a1c14' : '#ffffff';
  if (ring) {
    const r = INK * 0.4,
      x = left + PAD * INK + r + 4,
      y = h / 2;
    g.lineWidth = INK * 0.2;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.strokeStyle = tone === 'plain' ? '#2a1c1433' : '#ffffff55';
    g.stroke();
    g.beginPath();
    g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * share);
    g.strokeStyle = tone === 'plain' ? '#e0862a' : '#ffffff';
    g.stroke();
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = ink;
  g.fillText(word, left + (wide + ring) / 2, h * 0.54, text);
}
