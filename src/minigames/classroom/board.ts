import {
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import type { Classroom } from './room';

// Handwriting on the free part of the whiteboard. The words appear under the
// marker while the teacher writes; `pen` says where the tip is, in the room's
// frame, so that the hand can follow it.

const PER_METRE = 512;
const LINES = 4;
/** Letters per second. */
const PACE = 6.5;
const WIPE = 1.7;
/** Uploads to the graphics card per second at most. */
const REFRESH = 1 / 14;
const INKS = ['#1d3f94', '#1c1c22', '#a3221f', '#1d3f94'];
export const HAND =
  "'Segoe Print', 'Ink Free', 'Bradley Hand', 'Comic Sans MS', cursive";

export class BoardWriting {
  readonly mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  readonly pen = { x: 0, y: 0 };
  /** The marker touches the board now. */
  down = false;
  /** Set for one frame when a stroke begins (for the sound). */
  stroke = false;
  wiping = 0;
  /** All of `ask` is written; the board waits. */
  rest = false;
  private once = false;
  private pace = PACE;
  private readonly canvas: HTMLCanvasElement | undefined;
  private readonly g: CanvasRenderingContext2D | undefined;
  private readonly texture: CanvasTexture | undefined;
  private page = 0;
  private line = 0;
  /** Letters written of this line. */
  private done = 0;
  private drawn = 0;
  private clock = 0;
  private readonly w: number;
  private readonly h: number;
  private widths: number[] = [];
  private size = 40;

  constructor(
    private readonly room: Classroom,
    private pages: readonly (readonly string[])[],
  ) {
    const { board: b } = room;
    this.w = b.x1 - b.x0;
    this.h = b.y1 - b.y0;
    if (typeof document !== 'undefined') {
      this.canvas = document.createElement('canvas');
      this.canvas.width = Math.round(this.w * PER_METRE);
      this.canvas.height = Math.round(this.h * PER_METRE);
      this.g = this.canvas.getContext('2d') ?? undefined;
      this.texture = new CanvasTexture(this.canvas);
      this.texture.colorSpace = SRGBColorSpace;
      this.texture.anisotropy = 4;
    }
    this.mesh = new Mesh(
      new PlaneGeometry(this.w, this.h),
      new MeshBasicMaterial({
        map: this.texture ?? null,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    this.mesh.name = 'board-writing';
    this.mesh.position.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.z);
    this.begin();
  }

  private get text() {
    return this.pages[this.page]![this.line] ?? '';
  }

  /** Measures the next line. */
  private begin() {
    const { g, text } = this;
    this.done = this.drawn = 0;
    const longest = this.pages[this.page]!.reduce(
      (n, l) => Math.max(n, l.length),
      8,
    );
    this.size = Math.min(
      (this.h * PER_METRE) / LINES / 1.75,
      (this.w * PER_METRE * 0.92) / longest / 0.56,
    );
    if (g) g.font = `${this.size}px ${HAND}`;
    this.widths = Array.from({ length: text.length + 1 }, (_, i) =>
      g ? g.measureText(text.slice(0, i)).width : i * this.size * 0.5,
    );
    this.aim();
  }

  /**
   * Wipes the board and writes only these lines, in about `seconds`; then the
   * board stays as it is (`rest`).
   */
  ask(lines: readonly string[], seconds: number) {
    const letters = lines.reduce((n, l) => n + l.length, 0);
    this.pages = [lines];
    this.page = 0;
    this.once = true;
    this.rest = false;
    this.pace = Math.max(PACE, letters / seconds);
    const used = this.line > 0 || this.drawn > 0;
    this.line = 0;
    if (used || this.wiping > 0) this.wiping = WIPE * 0.6;
    else this.begin();
  }

  /** Where the tip is for the letters written so far. */
  private aim() {
    const { board: b } = this.room;
    const i = Math.min(Math.floor(this.done), this.text.length);
    const k = this.done - i;
    const a = this.widths[i] ?? 0,
      z = this.widths[i + 1] ?? a;
    const px = this.w * PER_METRE * 0.03 + a + (z - a) * k;
    // Small loops of the hand: two strokes per letter.
    const loop = Math.sin(this.done * Math.PI * 2 * 1.5);
    this.pen.x = b.x0 + px / PER_METRE;
    this.pen.y =
      b.y1 -
      ((this.line + 0.62) * this.h) / LINES +
      (loop * 0.32 * this.size) / PER_METRE;
  }

  /** Writes on for `dt` seconds. */
  write(dt: number) {
    this.stroke = false;
    if (this.rest) return;
    this.clock += dt;
    if (this.wiping > 0) {
      this.wipe(dt);
      return;
    }
    const before = Math.floor(this.done);
    const { text } = this;
    // Gaps between words go quicker; the marker is lifted there.
    const space = text[before] === ' ';
    this.done += dt * this.pace * (space ? 1.8 : 1);
    this.down = !space;
    if (Math.floor(this.done) !== before && !space) this.stroke = true;
    this.aim();
    if (this.done >= text.length) {
      this.draw(text.length);
      this.down = false;
      this.line += 1;
      if (this.line >= Math.min(LINES, this.pages[this.page]!.length)) {
        if (this.once) this.rest = true;
        else {
          this.wiping = WIPE;
          this.line = 0;
        }
      } else this.begin();
    } else if (this.clock >= REFRESH) {
      this.clock = 0;
      this.draw(this.done);
    }
  }

  private draw(upTo: number) {
    const { g, canvas } = this;
    if (!g || !canvas || upTo <= this.drawn) return;
    const x0 = this.w * PER_METRE * 0.03;
    const at = (n: number) => {
      const i = Math.floor(n);
      const a = this.widths[i] ?? 0;
      return a + ((this.widths[i + 1] ?? a) - a) * (n - i);
    };
    const top = (this.line * canvas.height) / LINES,
      high = canvas.height / LINES;
    g.save();
    g.beginPath();
    // A little overlap; the ink is opaque, so nothing gets darker.
    g.rect(
      x0 + at(this.drawn) - (this.drawn ? 1 : 12),
      top - high * 0.1,
      at(upTo) - at(this.drawn) + 14 * Number(upTo >= this.text.length) + 13,
      high * 1.2,
    );
    g.clip();
    g.font = `${this.size}px ${HAND}`;
    g.fillStyle = INKS[(this.page + (this.line ? 1 : 0)) % INKS.length]!;
    g.textBaseline = 'alphabetic';
    g.fillText(this.text, x0, top + high * 0.72);
    g.restore();
    this.drawn = upTo;
    this.texture!.needsUpdate = true;
  }

  private wipe(dt: number) {
    const { board: b } = this.room;
    this.wiping = Math.max(0, this.wiping - dt);
    const k = 1 - this.wiping / WIPE;
    this.down = true;
    this.pen.x = b.x0 + this.w * k;
    this.pen.y = (b.y0 + b.y1) / 2 + Math.sin(k * Math.PI * 7) * this.h * 0.3;
    const { g, canvas } = this;
    if (g && canvas && (this.clock >= REFRESH || !this.wiping)) {
      this.clock = 0;
      g.clearRect(0, 0, canvas.width * k + 1, canvas.height);
      this.texture!.needsUpdate = true;
    }
    if (this.wiping <= 0) {
      this.page = (this.page + 1) % this.pages.length;
      this.line = 0;
      this.down = false;
      this.begin();
    }
  }

  /** Puts some lines there at once, as if written before. */
  fill(lines: number) {
    for (
      let i = 0;
      i < lines && i < this.pages[this.page]!.length - 1;
      i += 1
    ) {
      this.draw(this.text.length);
      this.line += 1;
      this.begin();
    }
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.texture?.dispose();
  }
}

/**
 * Breaks a sentence into lines for the board: as few letters in the longest line
 * as possible, so that the writing is as large as possible.
 */
export function boardLines(text: string, most = LINES): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const wrap = (width: number) => {
    const out: string[] = [];
    for (const w of words) {
      const last = out[out.length - 1];
      if (last !== undefined && last.length + 1 + w.length <= width)
        out[out.length - 1] = `${last} ${w}`;
      else out.push(w);
    }
    return out;
  };
  let width = words.reduce((n, w) => Math.max(n, w.length), 8);
  while (wrap(width).length > most) width += 1;
  return wrap(width);
}
