// Handwriting: letters as single strokes, and the rules of a pen that follows
// them. x runs from 0, y from 0 (line) up to 1 (tall letters); small letters
// are 0.55 high. All shapes are own work.

export type Point = readonly [x: number, y: number];
export type Stroke = readonly Point[];

/** Part of an ellipse as points; angles in turns, 0 right, 0.25 up. */
const arc = (
  x: number,
  y: number,
  rx: number,
  ry: number,
  from: number,
  to: number,
): Point[] => {
  const n = Math.max(3, Math.ceil(Math.abs(to - from) * 18));
  return Array.from({ length: n + 1 }, (_, i): Point => {
    const a = (from + ((to - from) * i) / n) * Math.PI * 2;
    return [x + Math.cos(a) * rx, y + Math.sin(a) * ry];
  });
};
const round = (from = 0.12, to = 1.12) => arc(0.24, 0.27, 0.22, 0.27, from, to);

export const GLYPHS: Record<string, { w: number; strokes: Stroke[] }> = {
  a: {
    w: 0.52,
    strokes: [
      round(),
      [
        [0.46, 0.55],
        [0.46, 0.08],
        [0.54, 0],
      ],
    ],
  },
  b: {
    w: 0.5,
    strokes: [
      [
        [0.04, 1],
        [0.04, 0],
      ],
      arc(0.25, 0.27, 0.21, 0.27, 0.5, -0.5),
    ],
  },
  c: { w: 0.44, strokes: [arc(0.24, 0.27, 0.22, 0.27, 0.13, 0.87)] },
  d: {
    w: 0.52,
    strokes: [
      round(),
      [
        [0.46, 1],
        [0.46, 0],
      ],
    ],
  },
  e: {
    w: 0.48,
    strokes: [
      [[0.03, 0.29], [0.45, 0.29], ...arc(0.24, 0.27, 0.22, 0.27, 0.02, 0.86)],
    ],
  },
  f: {
    w: 0.36,
    strokes: [
      [...arc(0.27, 0.82, 0.13, 0.17, 0.08, 0.5), [0.14, 0]],
      [
        [0, 0.52],
        [0.32, 0.52],
      ],
    ],
  },
  g: {
    w: 0.52,
    strokes: [
      round(),
      [[0.46, 0.55], [0.46, -0.1], ...arc(0.26, -0.12, 0.2, 0.2, 1, 0.58)],
    ],
  },
  h: {
    w: 0.5,
    strokes: [
      [
        [0.04, 1],
        [0.04, 0],
      ],
      [[0.04, 0.3], ...arc(0.24, 0.32, 0.2, 0.22, 0.45, 0), [0.44, 0]],
    ],
  },
  i: {
    w: 0.2,
    strokes: [
      [
        [0.1, 0.55],
        [0.1, 0],
      ],
      [
        [0.08, 0.76],
        [0.13, 0.8],
      ],
    ],
  },
  k: {
    w: 0.46,
    strokes: [
      [
        [0.04, 1],
        [0.04, 0],
      ],
      [
        [0.4, 0.55],
        [0.05, 0.22],
        [0.42, 0],
      ],
    ],
  },
  l: {
    w: 0.2,
    strokes: [
      [
        [0.08, 1],
        [0.08, 0.1],
        [0.17, 0],
      ],
    ],
  },
  m: {
    w: 0.78,
    strokes: [
      [
        [0.04, 0.55],
        [0.04, 0],
      ],
      [[0.04, 0.32], ...arc(0.21, 0.36, 0.17, 0.19, 0.45, 0), [0.38, 0]],
      [[0.38, 0.32], ...arc(0.55, 0.36, 0.17, 0.19, 0.45, 0), [0.72, 0]],
    ],
  },
  n: {
    w: 0.5,
    strokes: [
      [
        [0.04, 0.55],
        [0.04, 0],
      ],
      [[0.04, 0.3], ...arc(0.24, 0.32, 0.2, 0.22, 0.45, 0), [0.44, 0]],
    ],
  },
  o: { w: 0.5, strokes: [arc(0.24, 0.27, 0.22, 0.27, 0.25, 1.25)] },
  p: {
    w: 0.5,
    strokes: [
      [
        [0.04, 0.55],
        [0.04, -0.35],
      ],
      arc(0.25, 0.27, 0.21, 0.27, 0.5, -0.5),
    ],
  },
  r: {
    w: 0.36,
    strokes: [
      [
        [0.04, 0.55],
        [0.04, 0],
      ],
      [[0.04, 0.28], ...arc(0.22, 0.34, 0.17, 0.2, 0.42, 0.12)],
    ],
  },
  s: {
    w: 0.42,
    strokes: [
      [
        ...arc(0.22, 0.41, 0.17, 0.14, 0.08, 0.7),
        ...arc(0.2, 0.14, 0.18, 0.14, 0.2, -0.42),
      ],
    ],
  },
  t: {
    w: 0.36,
    strokes: [
      [[0.15, 0.85], [0.15, 0.12], ...arc(0.25, 0.1, 0.1, 0.1, 0.52, 0.8)],
      [
        [0, 0.55],
        [0.31, 0.55],
      ],
    ],
  },
  u: {
    w: 0.5,
    strokes: [
      [[0.04, 0.55], ...arc(0.24, 0.2, 0.2, 0.2, 0.5, 1), [0.44, 0.55]],
      [
        [0.44, 0.3],
        [0.44, 0],
      ],
    ],
  },
  v: {
    w: 0.46,
    strokes: [
      [
        [0.02, 0.55],
        [0.22, 0],
        [0.42, 0.55],
      ],
    ],
  },
  w: {
    w: 0.68,
    strokes: [
      [
        [0.02, 0.55],
        [0.17, 0],
        [0.33, 0.45],
        [0.49, 0],
        [0.64, 0.55],
      ],
    ],
  },
  x: {
    w: 0.46,
    strokes: [
      [
        [0.04, 0.55],
        [0.42, 0],
      ],
      [
        [0.42, 0.55],
        [0.04, 0],
      ],
    ],
  },
  y: {
    w: 0.46,
    strokes: [
      [
        [0.04, 0.55],
        [0.23, 0.05],
      ],
      [
        [0.44, 0.55],
        [0.12, -0.35],
      ],
    ],
  },
  C: { w: 0.66, strokes: [arc(0.36, 0.5, 0.33, 0.5, 0.12, 0.88)] },
  D: {
    w: 0.66,
    strokes: [
      [
        [0.05, 1],
        [0.05, 0],
      ],
      [[0.05, 1], ...arc(0.18, 0.5, 0.42, 0.5, 0.25, -0.25), [0.05, 0]],
    ],
  },
  F: {
    w: 0.54,
    strokes: [
      [
        [0.05, 1],
        [0.05, 0],
      ],
      [
        [0.05, 1],
        [0.5, 1],
      ],
      [
        [0.05, 0.54],
        [0.42, 0.54],
      ],
    ],
  },
  I: {
    w: 0.22,
    strokes: [
      [
        [0.1, 1],
        [0.1, 0],
      ],
    ],
  },
  L: {
    w: 0.5,
    strokes: [
      [
        [0.05, 1],
        [0.05, 0],
        [0.46, 0],
      ],
    ],
  },
  O: { w: 0.76, strokes: [arc(0.37, 0.5, 0.34, 0.5, 0.25, 1.25)] },
  '0': { w: 0.56, strokes: [arc(0.27, 0.5, 0.24, 0.5, 0.25, 1.25)] },
  '1': {
    w: 0.36,
    strokes: [
      [
        [0.03, 0.74],
        [0.22, 1],
        [0.22, 0],
      ],
    ],
  },
  '2': {
    w: 0.54,
    strokes: [
      [...arc(0.26, 0.74, 0.22, 0.26, 0.42, -0.08), [0.03, 0], [0.5, 0]],
    ],
  },
  '3': {
    w: 0.54,
    strokes: [
      [
        ...arc(0.24, 0.76, 0.21, 0.24, 0.4, -0.2),
        ...arc(0.23, 0.27, 0.25, 0.27, 0.2, -0.4),
      ],
    ],
  },
  '5': {
    w: 0.54,
    strokes: [
      [
        [0.45, 1],
        [0.1, 1],
        [0.07, 0.55],
        ...arc(0.23, 0.32, 0.25, 0.32, 0.34, -0.38),
      ],
    ],
  },
  '9': {
    w: 0.54,
    strokes: [
      [...arc(0.26, 0.72, 0.21, 0.28, 0.02, 1), [0.47, 0.72], [0.4, 0]],
    ],
  },
  '³': {
    w: 0.32,
    strokes: [
      [
        ...arc(0.14, 1.02, 0.11, 0.12, 0.4, -0.2),
        ...arc(0.13, 0.77, 0.13, 0.13, 0.2, -0.4),
      ],
    ],
  },
  '²': {
    w: 0.32,
    strokes: [
      [...arc(0.15, 0.99, 0.12, 0.14, 0.42, -0.08), [0.03, 0.62], [0.29, 0.62]],
    ],
  },
  '+': {
    w: 0.5,
    strokes: [
      [
        [0.23, 0.56],
        [0.23, 0.12],
      ],
      [
        [0.03, 0.34],
        [0.44, 0.34],
      ],
    ],
  },
};
const SPACE = 0.3,
  GAP = 0.12,
  STEP = 0.05;

/** A word as strokes with evenly spaced points, from x = 0. */
export function word(text: string): { strokes: Point[][]; width: number } {
  const strokes: Point[][] = [];
  let at = 0;
  for (const c of text) {
    const glyph = GLYPHS[c];
    if (!glyph) {
      at += SPACE;
      continue;
    }
    for (const s of glyph.strokes) {
      const out: Point[] = [[s[0]![0] + at, s[0]![1]]];
      let [x, y] = s[0]!,
        need = STEP;
      for (let i = 1; i < s.length; i += 1) {
        const [tx, ty] = s[i]!;
        let left = Math.hypot(tx - x, ty - y);
        while (left >= need) {
          x += ((tx - x) * need) / left;
          y += ((ty - y) * need) / left;
          out.push([x + at, y]);
          left = Math.hypot(tx - x, ty - y);
          need = STEP;
        }
        need -= left;
        x = tx;
        y = ty;
      }
      const end = s.at(-1)!;
      const last = out.at(-1)!;
      if (Math.hypot(last[0] - at - end[0], last[1] - end[1]) > 0.004)
        out.push([end[0] + at, end[1]]);
      strokes.push(out);
    }
    at += glyph.w + GAP;
  }
  return { strokes, width: at - GAP };
}

/** How far beside a letter the mouse may be (letter heights). */
export const NEAR = 0.27;
/** So far ahead on a letter the pen may jump at once. */
const AHEAD = 7;

/** Follows a word with the pen: always forwards, never stuck. */
export class Tracer {
  readonly strokes: Point[][];
  readonly width: number;
  stroke = 0;
  /** Last point that has ink. */
  at = 0;
  /** Sum and number of the distances, for the neatness. */
  private off = 0;
  private seen = 0;

  constructor(text: string) {
    ({ strokes: this.strokes, width: this.width } = word(text));
  }
  get done(): boolean {
    return this.stroke >= this.strokes.length;
  }
  /** Where the pen has to go on; undefined at the end. */
  get next(): Point | undefined {
    return this.strokes[this.stroke]?.[this.at];
  }
  /** 0..1 of the whole word. */
  get share(): number {
    let all = 0,
      have = 0;
    this.strokes.forEach((s, i) => {
      all += s.length;
      have += i < this.stroke ? s.length : i === this.stroke ? this.at : 0;
    });
    return all ? have / all : 1;
  }
  /** 1 is a teacher's hand, 0 a doctor's. */
  get neat(): number {
    return this.seen
      ? Math.max(0, Math.min(1, 1.25 - (this.off / this.seen / NEAR) * 1.6))
      : 1;
  }
  /**
   * The pen touches the paper at x, y. Gives the piece of the letter that gets
   * ink now, or nothing when the pen is too far away or stands still.
   */
  touch(x: number, y: number): { line: Point[]; end: boolean } | undefined {
    const s = this.strokes[this.stroke];
    if (!s) return undefined;
    let best = -1,
      least = NEAR;
    for (let i = this.at; i < Math.min(s.length, this.at + AHEAD); i += 1) {
      const d = Math.hypot(s[i]![0] - x, s[i]![1] - y);
      // Of equally near points the later one: the hand moves on.
      if (d <= least + 0.004) [best, least] = [i, Math.min(least, d)];
    }
    if (best < 0) return undefined;
    this.off += least;
    this.seen += 1;
    // Close to the end of a stroke is its end.
    if (best >= s.length - 2) best = s.length - 1;
    if (best === this.at) return undefined;
    const line = s.slice(this.at, best + 1);
    const end = best === s.length - 1;
    if (end) {
      this.stroke += 1;
      this.at = 0;
    } else this.at = best;
    return { line, end };
  }
}
