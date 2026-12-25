import {
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import type { Question } from '../rounds';
import type { ClassStage } from './stage';

// What the projector throws on the pulled-down screen in the class quiz: the
// question, its answers and the time, big enough for the last row.

const W = 1024,
  H = 639;
const SIGN = "Bahnschrift, 'DIN Alternate', 'Roboto Condensed', sans-serif";
/** The bar for the time is drawn in so many steps. */
const STEPS = 60;

export interface Slide {
  question: Pick<Question, 'text' | 'options' | 'answer'>;
  index: number;
  count: number;
  /** Share of the time that is left. */
  left: number;
  /** After the answer: what was chosen (−1: nothing). */
  picked?: number | undefined;
}

export class Projector {
  private readonly g: CanvasRenderingContext2D | undefined;
  private readonly texture: CanvasTexture | undefined;
  private key = '';

  constructor(
    stage: ClassStage,
    private readonly title = 'CLASS QUIZ',
  ) {
    if (typeof document === 'undefined') return;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    this.g = c.getContext('2d', { alpha: false })!;
    this.texture = stage.own(new CanvasTexture(c));
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 8;
    const s = stage.room.screen;
    const m = new Mesh(
      stage.own(new PlaneGeometry(s.width, s.height)),
      stage.own(new MeshBasicMaterial({ map: this.texture, color: 0xeeeeee })),
    );
    m.position.set(s.x, s.y, s.z + 0.012);
    m.name = 'quiz-slide';
    stage.frame.add(m);
  }

  show({ question: q, index, count, left, picked }: Slide) {
    const bar = Math.ceil(left * STEPS);
    const key = `${index}|${picked ?? ''}|${bar}`;
    const { g } = this;
    if (!g || key === this.key) return;
    this.key = key;
    const paper = g.createLinearGradient(0, 0, W, H);
    paper.addColorStop(0, '#fbf8ef');
    paper.addColorStop(1, '#ece7d8');
    g.fillStyle = paper;
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#1d3f94';
    g.fillRect(0, 0, W, 78);
    g.fillStyle = '#ffffff';
    g.textBaseline = 'middle';
    g.font = `600 36px ${SIGN}`;
    g.fillText(this.title, 40, 41);
    g.textAlign = 'right';
    g.fillText(`${index + 1} / ${count}`, W - 40, 41);
    g.textAlign = 'left';
    // ---- the time
    g.fillStyle = '#cfd3df';
    g.fillRect(0, 78, W, 12);
    g.fillStyle = left < 0.25 ? '#c5372c' : '#e2a52b';
    g.fillRect(0, 78, (W * bar) / STEPS, 12);
    // ---- the question
    g.fillStyle = '#1b2148';
    let size = 60;
    let lines: string[];
    do {
      g.font = `700 ${size}px ${SIGN}`;
      lines = wrap(g, q.text, W - 90);
      size -= 4;
    } while (lines.length > 3 && size > 30);
    const lead = (size + 4) * 1.14;
    lines.forEach((l, i) =>
      g.fillText(l, 44, 215 + (i - (lines.length - 1) / 2) * lead),
    );
    // ---- the answers, two and two
    const high = q.options.length > 4 ? 84 : 118;
    q.options.forEach((o, i) => {
      const x = 40 + (i % 2) * 478,
        y = 344 + Math.floor(i / 2) * (high + 18);
      const right = picked !== undefined && i === q.answer,
        wrong = picked === i && !right;
      g.fillStyle = right ? '#1f8a5b' : wrong ? '#c5372c' : '#ffffff';
      g.beginPath();
      g.roundRect(x, y, 462, high, 16);
      g.fill();
      g.lineWidth = 3;
      g.strokeStyle = right || wrong ? '#00000030' : '#b9bfd6';
      g.stroke();
      const light = right || wrong;
      g.fillStyle = light ? '#ffffff' : '#1d3f94';
      g.font = `700 44px ${SIGN}`;
      g.fillText(
        right ? '✓' : wrong ? '✗' : String(i + 1),
        x + 24,
        y + high / 2,
      );
      g.fillStyle = light ? '#ffffff' : '#262b4c';
      let s = 40;
      do g.font = `600 ${s}px ${SIGN}`;
      while (g.measureText(o).width > 366 && (s -= 2) > 30);
      const rows = wrap(g, o, 366).slice(0, 3);
      if (rows.length > 2) g.font = `600 24px ${SIGN}`;
      rows.forEach((l, k) =>
        g.fillText(
          l,
          x + 78,
          y + high / 2 + 1 + (k - (rows.length - 1) / 2) * (s + 4),
        ),
      );
    });
    g.textBaseline = 'alphabetic';
    this.texture!.needsUpdate = true;
  }
}

function wrap(g: CanvasRenderingContext2D, text: string, width: number) {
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
