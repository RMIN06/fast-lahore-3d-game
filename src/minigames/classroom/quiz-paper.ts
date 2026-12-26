import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Group,
  Mesh,
  MeshStandardMaterial,
  SRGBColorSpace,
} from 'three';
import { rng } from '../../systems/npc';
import { HAND } from './board';
import type { Answers, QuizQuestion } from './quiz-rules';
import type { ClassStage } from './stage';

// The player's quiz paper: one real sheet, printed on both sides, that can be
// turned over. Ticks, scribbles and the teacher's red pen are drawn stroke by
// stroke on it. Places on it are shares of the sheet: x to the right, y down.

/** A4 (m). */
export const WIDE = 0.21,
  TALL = 0.297;
export const PER_PAGE = 5;
const W = 1024,
  H = 1448;
/** First question, and from one to the next (px). */
const TOP = 196,
  BLOCK = 246;
const PRINT = "Cambria, Georgia, 'Times New Roman', serif";
const INK = '#1c2f9e',
  RED = '#c3202b',
  PENCIL = '#77746e';
const BOX = 32;
const COLUMNS = [104, 548] as const;

export interface Place {
  page: 0 | 1;
  x: number;
  y: number;
}

const pageOf = (question: number) => Math.floor(question / PER_PAGE) as 0 | 1;
const px = (question: number, option: number) => ({
  x: COLUMNS[option % 2]!,
  y: TOP + (question % PER_PAGE) * BLOCK + 104 + Math.floor(option / 2) * 50,
});

/** The middle of a box that can be ticked. */
export function boxAt(question: number, option: number): Place {
  const p = px(question, option);
  return {
    page: pageOf(question),
    x: (p.x + BOX / 2) / W,
    y: (p.y + BOX / 2) / H,
  };
}
/** Where the pen waits for a question: left of its first word. */
export const startOf = (question: number): Place => ({
  page: pageOf(question),
  x: 70 / W,
  y: (TOP + (question % PER_PAGE) * BLOCK + 62) / H,
});
/** The question and the box under the pen; its words count as well. */
export function under(
  page: 0 | 1,
  x: number,
  y: number,
): { question: number; option: number } | undefined {
  const row = Math.floor((y * H - TOP) / BLOCK);
  if (row < 0 || row >= PER_PAGE) return undefined;
  const down = y * H - TOP - row * BLOCK - 104;
  const line = Math.floor((down + 9) / 50);
  if (line < 0 || line > 1) return undefined;
  const column = x * W >= COLUMNS[1] - 34 ? 1 : 0;
  if (x * W < COLUMNS[0] - 40) return undefined;
  return { question: page * PER_PAGE + row, option: line * 2 + column };
}

/** A line that a hand has drawn: points in pixels, drawn up to a share. */
type Stroke = readonly (readonly [number, number])[];
const tickOf = (x: number, y: number, size: number, seed: number): Stroke => {
  const r = rng(seed);
  const j = () => (r() - 0.5) * size * 0.14;
  return [
    [x - size * 0.42 + j(), y - size * 0.05 + j()],
    [x - size * 0.2 + j(), y + size * 0.2 + j()],
    [x - size * 0.06, y + size * 0.42 + j()],
    [x + size * 0.18 + j(), y - size * 0.1 + j()],
    [x + size * 0.66 + j(), y - size * 0.72 + j()],
  ];
};
const scribbleOf = (x: number, y: number, seed: number): Stroke => {
  const r = rng(seed);
  return Array.from(
    { length: 15 },
    (_, i) =>
      [
        x + (i % 2 ? 1 : -1) * (15 + r() * 7),
        y - 15 + i * 2.1 + r() * 3,
      ] as const,
  );
};
const ringOf = (
  x: number,
  y: number,
  rx: number,
  ry: number,
  seed: number,
): Stroke => {
  const r = rng(seed);
  const from = -2.2 + r() * 0.5;
  return Array.from({ length: 26 }, (_, i) => {
    const a = from + (i / 23) * Math.PI * 2;
    const k = 1 + (i / 25) * 0.09 + (r() - 0.5) * 0.02;
    return [x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k] as const;
  });
};
const crossOf = (x: number, y: number, s: number): Stroke[] => [
  [
    [x - s * 0.5, y - s * 0.46],
    [x, y + s * 0.03],
    [x + s * 0.52, y + s * 0.5],
  ],
  [
    [x + s * 0.5, y - s * 0.52],
    [x + s * 0.04, y - s * 0.02],
    [x - s * 0.5, y + s * 0.48],
  ],
];

/** Draws the first part of a stroke, with round soft corners. */
function draw(
  g: CanvasRenderingContext2D,
  s: Stroke,
  share: number,
  width: number,
  color: string,
) {
  if (share <= 0) return;
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(s[0]![0], s[0]![1]);
  const upTo = share * (s.length - 1);
  for (let i = 1; i < s.length; i += 1) {
    const [ax, ay] = s[i - 1]!,
      [bx, by] = s[i]!;
    const k = Math.min(1, upTo - (i - 1));
    if (k <= 0) break;
    const x = ax + (bx - ax) * k,
      y = ay + (by - ay) * k;
    if (k < 1 || i === s.length - 1) g.lineTo(x, y);
    else g.quadraticCurveTo(ax + (bx - ax) * 0.6, ay + (by - ay) * 0.6, x, y);
  }
  g.stroke();
}

function lines(g: CanvasRenderingContext2D, text: string, width: number) {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > width) {
      out.push(line);
      line = word;
    } else line = next;
  }
  return [...out, line];
}

export interface Head {
  set: string;
  name: string;
  roll: string;
}

/** Strokes that are being drawn now: 0..1, or 1 when nothing moves. */
interface Moving {
  question: number;
  /** The tick of the player, or the red mark. */
  tick: number;
}

const COLS = 20;

export class QuizPaper {
  readonly root = new Group();
  /** 0: first page up, 1: turned over. */
  over = 0;
  /** So many questions have been marked in red. */
  marked = 0;
  /** The number at the top, drawn when all is marked (0..1). */
  total = 0;
  readonly moving: Moving = { question: -1, tick: 1 };
  /** Before the start the back says only that one has to wait. */
  covered = true;
  private readonly sides: {
    g: CanvasRenderingContext2D;
    print: HTMLCanvasElement;
    texture: CanvasTexture;
    dirty: boolean;
  }[] = [];
  private readonly shape = new BufferGeometry();
  private bent = -1;

  constructor(
    stage: ClassStage,
    private readonly answers: Answers,
    private readonly head: Head,
  ) {
    this.root.name = 'quiz-paper';
    const { shape } = this;
    const n = (COLS + 1) * 2;
    shape.setAttribute(
      'position',
      new BufferAttribute(new Float32Array(n * 3), 3),
    );
    const front = new Float32Array(n * 2),
      back = new Float32Array(n * 2),
      index: number[] = [];
    for (let i = 0; i <= COLS; i += 1)
      for (const j of [0, 1]) {
        const at = i * 2 + j;
        front[at * 2] = i / COLS;
        back[at * 2] = 1 - i / COLS;
        front[at * 2 + 1] = back[at * 2 + 1] = 1 - j;
        if (i < COLS && !j)
          index.push(at, at + 1, at + 2, at + 1, at + 3, at + 2);
      }
    shape.setAttribute('uv', new BufferAttribute(front, 2));
    shape.setIndex(index);
    const other = new BufferGeometry();
    other.setAttribute('position', shape.getAttribute('position'));
    other.setAttribute('uv', new BufferAttribute(back, 2));
    other.setIndex(index);
    stage.own(shape);
    stage.own(other);
    this.bend(0);
    for (const page of [0, 1] as const) {
      const map = this.side(stage, page);
      const m = new Mesh(
        page ? other : shape,
        stage.own(
          new MeshStandardMaterial({
            map: map ?? null,
            // Pure white shines over its own words where the picture glows.
            color: '#cfceca',
            roughness: 0.94,
            ...(page ? { side: BackSide } : {}),
          }),
        ),
      );
      m.castShadow = page === 0;
      m.receiveShadow = true;
      // It bends out of the box that was measured when it was flat.
      m.frustumCulled = false;
      this.root.add(m);
    }
  }

  private side(stage: ClassStage, page: 0 | 1) {
    if (typeof document === 'undefined') return undefined;
    const print = document.createElement('canvas'),
      c = document.createElement('canvas');
    print.width = c.width = W;
    print.height = c.height = H;
    this.print(print.getContext('2d')!, page);
    const texture = stage.own(new CanvasTexture(c));
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 8;
    this.sides.push({ g: c.getContext('2d')!, print, texture, dirty: true });
    this.redraw();
    return texture;
  }

  // ------------------------------------------------------------ what it says

  /** The printed part: never changes. */
  private print(g: CanvasRenderingContext2D, page: 0 | 1) {
    const { questions } = this.answers;
    g.fillStyle = '#f9f7f0';
    g.fillRect(0, 0, W, H);
    // Grey specks of a tired photocopier.
    const r = rng(40 + page);
    g.fillStyle = '#00000014';
    for (let i = 0; i < 260; i += 1)
      g.fillRect(r() * W, r() * H, 1 + r() * 2.2, 1 + r() * 2.2);
    g.fillStyle = '#23222a';
    g.textBaseline = 'alphabetic';
    if (page === 0) {
      g.font = `700 46px ${PRINT}`;
      g.fillText('Class quiz', 60, 76);
      g.font = `italic 27px ${PRINT}`;
      g.fillText(this.head.set, 292, 74);
      g.font = `27px ${PRINT}`;
      g.fillText('Name', 60, 138);
      g.fillText('Roll no.', 470, 138);
      g.fillRect(136, 144, 310, 1.6);
      g.fillRect(568, 144, 220, 1.6);
      g.fillRect(60, 170, W - 120, 3);
      g.fillStyle = INK;
      g.font = `34px ${HAND}`;
      g.fillText(this.head.name, 146, 136, 296);
      g.fillText(this.head.roll, 578, 136, 208);
    } else {
      g.font = `italic 27px ${PRINT}`;
      g.fillText('Page 2', 60, 108);
      g.fillText('Look at your own paper, not at the fan.', 440, 108);
      g.fillRect(60, 130, W - 120, 3);
    }
    questions
      .slice(page * PER_PAGE, (page + 1) * PER_PAGE)
      .forEach((q, i) => this.question(g, q, page * PER_PAGE + i));
  }

  private question(g: CanvasRenderingContext2D, q: QuizQuestion, n: number) {
    const y = TOP + (n % PER_PAGE) * BLOCK;
    g.fillStyle = '#23222a';
    g.font = `700 36px ${PRINT}`;
    g.fillText(`${n + 1}.`, 34 + (n < 9 ? 14 : -4), y + 42);
    g.font = `600 36px ${PRINT}`;
    const said = lines(g, q.text, 800).slice(0, 2);
    said.forEach((l, i) =>
      g.fillText(l, 92, y + (said.length > 1 ? 36 : 56) + i * 43),
    );
    q.options.forEach((o, k) => {
      const p = px(n, k);
      g.lineWidth = 2.6;
      g.strokeStyle = '#23222a';
      g.strokeRect(p.x, p.y, BOX, BOX);
      g.font = `22px ${PRINT}`;
      g.fillStyle = '#6c6a72';
      g.fillText(String(k + 1), p.x - 20, p.y + 24);
      g.fillStyle = '#23222a';
      g.font = `34px ${PRINT}`;
      g.fillText(o, p.x + BOX + 16, p.y + 28, 370);
    });
  }

  /** What was written has changed. */
  touch(question?: number) {
    this.sides.forEach((s, i) => {
      if (question === undefined || pageOf(question) === i) s.dirty = true;
    });
  }

  /** Draws the sides that have changed. */
  redraw() {
    this.sides.forEach((s, page) => {
      if (!s.dirty) return;
      s.dirty = false;
      this.write(s.g, s.print, page as 0 | 1);
      s.texture.needsUpdate = true;
    });
  }

  private write(
    g: CanvasRenderingContext2D,
    print: HTMLCanvasElement,
    page: 0 | 1,
  ) {
    const { answers: a, moving, marked } = this;
    if (page && this.covered) {
      g.fillStyle = '#f9f7f0';
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#23222a';
      g.textAlign = 'center';
      g.font = `700 74px ${PRINT}`;
      g.fillText('Do not turn over', W / 2, 560);
      g.font = `italic 40px ${PRINT}`;
      g.fillText('until you hear “Start”.', W / 2, 640);
      g.textAlign = 'left';
      return;
    }
    g.drawImage(print, 0, 0);
    for (let n = page * PER_PAGE; n < (page + 1) * PER_PAGE; n += 1) {
      const q = a.questions[n];
      if (!q) continue;
      const now = moving.question === n ? moving.tick : 1;
      for (const k of a.ruled[n]!) {
        const p = px(n, k);
        const wave = Array.from(
          { length: 9 },
          (_, i) => [p.x - 6 + i * 26, p.y + 17 + (i % 2 ? 4 : -4)] as const,
        );
        draw(g, wave, 1, 3, PENCIL);
      }
      for (const k of a.struck[n]!) {
        const p = px(n, k);
        draw(g, scribbleOf(p.x + 16, p.y + 16, n * 9 + k), 1, 4, INK);
      }
      const t = a.tick[n];
      if (t !== undefined) {
        const p = px(n, t);
        const again = a.struck[n]!.includes(t);
        draw(
          g,
          tickOf(p.x + 16 + (again ? 6 : 0), p.y + 14, again ? 74 : 50, n + 3),
          marked > n || this.marked ? 1 : now,
          6,
          INK,
        );
      }
      if (n < marked) this.mark(g, q, n, n === marked - 1 ? now : 1);
    }
    if (page === 0 && this.total > 0) this.number(g);
  }

  /** The red pen of the teacher. */
  private mark(
    g: CanvasRenderingContext2D,
    q: QuizQuestion,
    n: number,
    share: number,
  ) {
    const y = TOP + (n % PER_PAGE) * BLOCK;
    const right = this.answers.tick[n] === q.answer;
    if (right) {
      draw(g, tickOf(944, y + 58, 74, n + 50), share, 9, RED);
      return;
    }
    const [a, b] = crossOf(944, y + 52, 58);
    draw(g, a!, share * 2, 9, RED);
    draw(g, b!, share * 2 - 0.7, 9, RED);
    const p = px(n, q.answer);
    g.font = `34px ${PRINT}`;
    const wide = Math.min(370, g.measureText(q.options[q.answer]!).width) + 62;
    draw(
      g,
      ringOf(p.x + wide / 2 - 4, p.y + 16, wide / 2 + 12, 29, n + 90),
      share * 2 - 0.9,
      4.5,
      RED,
    );
    if (share < 0.8) return;
    g.fillStyle = RED;
    g.font = `27px ${HAND}`;
    g.fillText(q.explain, 104, y + 232, 860);
  }

  private number(g: CanvasRenderingContext2D) {
    const { total, answers: a } = this;
    g.save();
    g.translate(892, 92);
    g.rotate(-0.09);
    draw(g, ringOf(0, 0, 92, 68, 5), total * 1.7, 7, RED);
    if (total > 0.55) {
      g.fillStyle = RED;
      g.textAlign = 'center';
      g.font = `700 66px ${HAND}`;
      g.fillText(`${a.right}/${a.questions.length}`, 0, 24, 160);
    }
    g.restore();
  }

  // ---------------------------------------------------------------- the sheet

  /** Lays the sheet as `over` says, with a curl while it turns. */
  bend(over = this.over) {
    if (Math.abs(over - this.bent) < 1e-4) return;
    this.bent = over;
    const p = this.shape.getAttribute('position') as BufferAttribute;
    const step = WIDE / COLS;
    const shift = WIDE * over * over * (3 - 2 * over);
    let x = -WIDE / 2 + shift,
      y = 0;
    for (let i = 0; i <= COLS; i += 1) {
      for (const j of [0, 1]) p.setXYZ(i * 2 + j, x, y, (j - 0.5) * TALL);
      // The free edge goes first, the edge at the fold follows.
      const k = Math.min(
        1,
        Math.max(0, over * 1.7 - 0.7 * (1 - (i + 0.5) / COLS)),
      );
      const a = Math.PI * k * k * (3 - 2 * k);
      x += Math.cos(a) * step;
      y += Math.sin(a) * step;
    }
    p.needsUpdate = true;
    if (over > 0 && over < 1) this.shape.computeVertexNormals();
    else this.flat();
    this.root.children.forEach((m) => {
      if (m instanceof Mesh && m.geometry !== this.shape)
        m.geometry.setAttribute('normal', this.shape.getAttribute('normal'));
    });
  }

  private flat() {
    const up = this.over > 0.5 ? -1 : 1;
    const n = (COLS + 1) * 2;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 1) a[i * 3 + 1] = up;
    this.shape.setAttribute('normal', new BufferAttribute(a, 3));
  }
}
