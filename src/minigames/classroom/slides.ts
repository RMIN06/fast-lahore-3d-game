import {
  BoxGeometry,
  CanvasTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import type { ClassStage } from './stage';
import type { TalkTopic } from './talks';

// The slides: one canvas for the pulled-down screen and the laptop on the
// lectern. Redrawn only when something on them changes.

const W = 960,
  H = 599;
const SIGN = "Bahnschrift, 'DIN Alternate', 'Roboto Condensed', sans-serif";

export class Slides {
  private readonly g: CanvasRenderingContext2D | undefined;
  private readonly texture: CanvasTexture | undefined;
  private shown = '';

  constructor(
    stage: ClassStage,
    private readonly topics: readonly TalkTopic[],
  ) {
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      this.g = c.getContext('2d', { alpha: false }) ?? undefined;
      this.texture = stage.own(new CanvasTexture(c));
      this.texture.colorSpace = SRGBColorSpace;
      this.texture.anisotropy = 8;
    }
    const { room } = stage;
    const light = (level: number) =>
      stage.own(
        new MeshBasicMaterial({
          map: this.texture ?? null,
          color: level,
        }),
      );
    const s = room.screen;
    const big = new Mesh(
      stage.own(new PlaneGeometry(s.width, s.height)),
      light(0xe8e8e8),
    );
    big.position.set(s.x, s.y, s.z + 0.012);
    big.name = 'slides';
    stage.frame.add(big);

    // Laptop on the lectern, open towards the speaker.
    const laptop = new Group();
    const shell = stage.own(
      new MeshStandardMaterial({
        color: '#9aa1ab',
        roughness: 0.4,
        metalness: 0.7,
      }),
    );
    const base = new Mesh(stage.own(new BoxGeometry(0.31, 0.014, 0.21)), shell);
    const lid = new Mesh(stage.own(new BoxGeometry(0.31, 0.2, 0.007)), shell);
    lid.position.set(0, 0.1, 0.125);
    lid.rotation.x = 0.28;
    const view = new Mesh(
      stage.own(new PlaneGeometry(0.29, 0.18)),
      light(0xffffff),
    );
    view.position.set(0, 0, -0.0045);
    view.rotation.y = Math.PI;
    lid.add(view);
    const keys = new Mesh(
      stage.own(new PlaneGeometry(0.27, 0.1)),
      stage.own(new MeshStandardMaterial({ color: '#23262c', roughness: 0.8 })),
    );
    keys.rotation.x = -Math.PI / 2;
    keys.position.set(0, 0.0078, 0.035);
    laptop.add(base, lid, keys);
    laptop.position.set(room.lectern.x, 1.165, room.lectern.z - 0.02);
    stage.frame.add(laptop);
  }

  /** `points`: how many lines are there already; `hung`: the picture hangs. */
  show(topic: number, slide: number, points: number, hung: boolean, beat = 0) {
    const key = `${topic}:${slide}:${points}:${hung ? `h${beat}` : ''}`;
    if (key === this.shown) return;
    this.shown = key;
    const { g } = this;
    if (!g) return;
    const t = this.topics[topic]!,
      s = t.slides[slide]!;
    g.fillStyle = '#f6f2e8';
    g.fillRect(0, 0, W, H);
    g.fillStyle = t.color;
    if (slide === 0) {
      g.fillRect(0, 0, W, 330);
      g.fillStyle = '#ffffff';
      this.wrap(g, s.title, 60, 130, W - 120, 78, 700);
    } else {
      g.fillRect(0, 0, 26, H);
      g.fillStyle = '#1b2148';
      this.wrap(g, s.title, 74, 104, W - 130, 62, 700);
      g.fillStyle = t.color;
      g.fillRect(74, 134, 120, 7);
    }
    const top = slide === 0 ? 410 : 226;
    for (let i = 0; i < Math.min(points, s.points.length); i += 1) {
      const y = top + i * (slide === 0 ? 58 : 98);
      g.fillStyle = t.color;
      g.beginPath();
      g.arc(92, y - 13, 11, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#262b4c';
      g.font = `500 ${slide === 0 ? 38 : 46}px ${SIGN}`;
      g.fillText(s.points[i]!, 124, y);
    }
    g.fillStyle = '#8c8fa3';
    g.font = `500 24px ${SIGN}`;
    g.textAlign = 'right';
    g.fillText(`${slide + 1} / ${t.slides.length}`, W - 34, H - 24);
    g.textAlign = 'left';
    if (hung) {
      // Torn picture and the box that nobody wants to see.
      for (let i = 0; i < 9; i += 1) {
        const y = (i * 83 + beat * 29) % H;
        g.drawImage(g.canvas, 0, y, W, 16, ((i * 37) % 60) - 30, y, W, 16);
      }
      g.fillStyle = '#ffffffb0';
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#ffffff';
      g.fillRect(230, 190, 500, 210);
      g.strokeStyle = '#8c8fa3';
      g.lineWidth = 3;
      g.strokeRect(230, 190, 500, 210);
      g.fillStyle = '#1b2148';
      g.font = `600 40px ${SIGN}`;
      g.fillText('Slides (Not Responding)', 262, 262);
      g.font = `400 28px ${SIGN}`;
      g.fillText('Please wait' + '.'.repeat(1 + (beat % 3)), 262, 318);
      g.fillStyle = t.color;
      g.fillRect(262, 350, 436 * (0.2 + ((beat * 7) % 60) / 100), 12);
    }
    this.texture!.needsUpdate = true;
  }

  private wrap(
    g: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    width: number,
    size: number,
    weight: number,
  ) {
    g.font = `${weight} ${size}px ${SIGN}`;
    let line = '',
      at = y;
    for (const word of text.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (g.measureText(next).width > width && line) {
        g.fillText(line, x, at);
        at += size * 1.12;
        line = word;
      } else line = next;
    }
    g.fillText(line, x, at);
  }
}
