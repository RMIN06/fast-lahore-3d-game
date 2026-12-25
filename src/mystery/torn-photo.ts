import * as THREE from 'three';
import { SHARP } from './hunt';
import { placePicture } from './pictures';
import { jitter } from './props';

/**
 * The torn photo as four real pieces of paper. On the front of each is one
 * place, blurred at first; the four backs together are one big picture, the
 * place of the box. Pieces 0 and 1 are the upper ones, 2 and 3 the lower ones.
 */
export const PIECE_W = 0.2,
  PIECE_H = 0.15;
/** Canvas of the paper itself, and how far the torn teeth reach over it. */
const W = 512,
  H = 384,
  OVER = 22;
const FULL_W = W + OVER * 2,
  FULL_H = H + OVER * 2;
const FADE_S = 1.3;
/** Pixels across the picture at each step of clearness. */
const COARSE = [11, 24, 62, W] as const;

type Ink = CanvasRenderingContext2D;
const canvasOf = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

const loads = new Map<string, Promise<HTMLImageElement | undefined>>();
/** Every picture is fetched once; without it the paper stays grey. */
export function loadPicture(id: string): Promise<HTMLImageElement | undefined> {
  let load = loads.get(id);
  if (!load)
    loads.set(
      id,
      (load = new Promise((resolve) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => {
          loads.delete(id);
          resolve(undefined);
        };
        image.src = placePicture(id);
      })),
    );
  return load;
}

/** A picture as an unripe print: few large patches, washed out. */
export function blurred(
  image: CanvasImageSource,
  level: number,
): HTMLCanvasElement {
  const out = canvasOf(W, H),
    ink = out.getContext('2d')!;
  const across = COARSE[Math.min(SHARP, level)]!;
  ink.imageSmoothingEnabled = true;
  ink.imageSmoothingQuality = 'high';
  if (level >= SHARP) {
    ink.drawImage(image, 0, 0, W, H);
    return out;
  }
  // Down in halves, up in doubles: soft, without squares.
  let from: CanvasImageSource = image,
    w: number = W;
  while (w / 2 > across) {
    w = Math.round(w / 2);
    const next = canvasOf(w, Math.round((w * H) / W));
    next.getContext('2d')!.drawImage(from, 0, 0, next.width, next.height);
    from = next;
  }
  const small = canvasOf(across, Math.round((across * H) / W));
  small.getContext('2d')!.drawImage(from, 0, 0, small.width, small.height);
  from = small;
  w = across;
  while (w * 2 < W) {
    w *= 2;
    const next = canvasOf(w, Math.round((w * H) / W));
    const n = next.getContext('2d')!;
    n.imageSmoothingQuality = 'high';
    n.drawImage(from, 0, 0, next.width, next.height);
    from = next;
  }
  ink.drawImage(from, 0, 0, W, H);
  ink.fillStyle = `rgba(236,224,196,${[0.34, 0.22, 0.1][level]!})`;
  ink.fillRect(0, 0, W, H);
  return out;
}

const col = (i: number) => i % 2,
  row = (i: number) => i >> 1;
/** Teeth of a tear: `k` 0 the upright one, 1 the level one; `t` 0..1 along it. */
const tear = (k: number, t: number): number => {
  const mid = Math.min(1, Math.abs(t - 0.5) * 9, t * 14, (1 - t) * 14);
  return (
    mid *
    (9 * Math.sin(t * 17 + k * 2.1) +
      5 * Math.sin(t * 43 + k * 4) +
      5 * (jitter(Math.floor(t * 74), 30 + k) - 0.5))
  );
};

/** The outline of piece `i`, seen from its front, in canvas pixels. */
function outline(ink: Ink, i: number) {
  const N = 56;
  const left = OVER,
    top = OVER,
    right = OVER + W,
    bottom = OVER + H;
  // The upright tear is on the inner side, the level one at the inner end.
  const side = (t: number) => {
    const all = (row(i) + t) / 2;
    return (col(i) ? left : right) + tear(0, all);
  };
  const end = (t: number) => {
    const all = (col(i) + t) / 2;
    return (row(i) ? top : bottom) + tear(1, all);
  };
  ink.beginPath();
  // Round the outer corner first, then along both tears.
  if (!col(i) && !row(i)) {
    ink.moveTo(left, bottom + tear(1, 0));
    ink.lineTo(left, top);
    for (let k = 0; k <= N; k += 1) ink.lineTo(side(k / N), top + (H * k) / N);
    for (let k = N; k >= 0; k -= 1) ink.lineTo(left + (W * k) / N, end(k / N));
  } else if (col(i) && !row(i)) {
    ink.moveTo(right, bottom);
    ink.lineTo(right, top);
    for (let k = 0; k <= N; k += 1) ink.lineTo(side(k / N), top + (H * k) / N);
    for (let k = 0; k <= N; k += 1) ink.lineTo(left + (W * k) / N, end(k / N));
  } else if (!col(i)) {
    ink.moveTo(left, bottom);
    for (let k = 0; k <= N; k += 1) ink.lineTo(left + (W * k) / N, end(k / N));
    for (let k = 0; k <= N; k += 1) ink.lineTo(side(k / N), top + (H * k) / N);
  } else {
    ink.moveTo(right, bottom);
    for (let k = N; k >= 0; k -= 1) ink.lineTo(left + (W * k) / N, end(k / N));
    for (let k = 0; k <= N; k += 1) ink.lineTo(side(k / N), top + (H * k) / N);
  }
  ink.closePath();
}

const RIM = 20;
/** Paper, picture, torn rim. `draw` paints the picture into the paper's own box. */
function paint(
  ink: Ink,
  i: number,
  mirrored: boolean,
  draw: (ink: Ink) => void,
) {
  ink.clearRect(0, 0, FULL_W, FULL_H);
  ink.save();
  if (mirrored) {
    ink.translate(FULL_W, 0);
    ink.scale(-1, 1);
  }
  outline(ink, i);
  ink.restore();
  ink.save();
  ink.clip();
  ink.fillStyle = '#f3ecdb';
  ink.fillRect(0, 0, FULL_W, FULL_H);
  // Column as one sees it from this side.
  const c = mirrored ? 1 - col(i) : col(i);
  const x = OVER + (c ? 0 : RIM),
    y = OVER + (row(i) ? 0 : RIM),
    w = W - RIM,
    h = H - RIM;
  ink.save();
  ink.beginPath();
  ink.rect(c ? 0 : x, row(i) ? 0 : y, w + OVER, h + OVER);
  ink.clip();
  draw(ink);
  ink.restore();
  // The white inside of the paper shows along the tears.
  ink.save();
  if (mirrored) {
    ink.translate(FULL_W, 0);
    ink.scale(-1, 1);
  }
  outline(ink, i);
  ink.strokeStyle = '#fbf7ec';
  ink.lineWidth = 9;
  ink.stroke();
  ink.strokeStyle = 'rgba(120,96,60,.35)';
  ink.lineWidth = 1.5;
  ink.stroke();
  ink.restore();
  ink.restore();
}

/** A number written with a red pen, in a ring, near the outer corner. */
function write(ink: Ink, i: number, digit: number) {
  const x = col(i) ? FULL_W - OVER - 74 : OVER + 74,
    y = row(i) ? FULL_H - OVER - 70 : OVER + 74;
  ink.save();
  ink.translate(x, y);
  ink.rotate(-0.08 + 0.05 * i);
  ink.fillStyle = 'rgba(250,245,230,.86)';
  ink.beginPath();
  ink.ellipse(0, 0, 45, 42, 0, 0, 7);
  ink.fill();
  ink.strokeStyle = '#c4261d';
  ink.lineWidth = 5;
  ink.lineCap = 'round';
  ink.beginPath();
  ink.ellipse(1, 0, 42, 39, 0.2, 0.3, 6.75);
  ink.stroke();
  ink.fillStyle = '#c4261d';
  ink.font = 'italic 700 62px Georgia, serif';
  ink.textAlign = 'center';
  ink.textBaseline = 'middle';
  ink.fillText(String(digit), -2, 4);
  ink.restore();
}

/** One side of one piece: its canvas and the picture that ripens on it. */
class Side {
  readonly texture: THREE.CanvasTexture;
  private readonly ink: Ink;
  private shown: HTMLCanvasElement | undefined;
  private next: HTMLCanvasElement | undefined;
  private fade = 1;
  private drawn = -1;

  constructor(
    private readonly piece: number,
    private readonly mirrored: boolean,
    private readonly digit?: number,
  ) {
    const canvas = canvasOf(FULL_W, FULL_H);
    this.ink = canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.draw();
  }

  show(picture: HTMLCanvasElement, slowly: boolean) {
    if (slowly && this.next) this.shown = this.next;
    this.next = picture;
    this.fade = slowly && this.shown ? 0 : 1;
    this.drawn = -1;
  }

  update(dt: number) {
    if (this.fade < 1) this.fade = Math.min(1, this.fade + dt / FADE_S);
    // Twenty pictures for a change are enough.
    const step = Math.round(this.fade * 20);
    if (step === this.drawn) return;
    this.drawn = step;
    this.draw();
  }

  private draw() {
    const { ink, piece, mirrored } = this;
    paint(ink, piece, mirrored, () => {
      ink.fillStyle = '#b9ae98';
      ink.fillRect(0, 0, FULL_W, FULL_H);
      const put = (picture: HTMLCanvasElement, alpha: number) => {
        ink.globalAlpha = alpha;
        if (this.mirrored) {
          // A quarter of the big picture, a little over its edge.
          const c = 1 - col(piece),
            r = row(piece);
          ink.drawImage(picture, OVER - c * W, OVER - r * H, W * 2, H * 2);
        } else ink.drawImage(picture, 0, 0, FULL_W, FULL_H);
        ink.globalAlpha = 1;
      };
      if (this.shown && this.fade < 1) put(this.shown, 1);
      if (this.next) put(this.next, this.fade);
    });
    if (this.digit !== undefined) write(ink, piece, this.digit);
    this.texture.needsUpdate = true;
  }
}

/** Slightly bent paper; `way` −1 for the back, which lies on the same curve. */
function sheet(way: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(
    (PIECE_W * FULL_W) / W,
    (PIECE_H * FULL_H) / H,
    10,
    6,
  );
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i += 1) {
    const x = p.getX(i) / (PIECE_W / 2),
      y = p.getY(i) / (PIECE_H / 2);
    p.setZ(i, way * (-0.006 * x * x + 0.003 * y * y * x * way));
  }
  g.computeVertexNormals();
  return g;
}

export class TornPhoto {
  readonly pieces: THREE.Group[] = [];
  private readonly fronts: Side[] = [];
  private readonly backs: Side[] = [];
  private readonly shapes = [sheet(1), sheet(-1)] as const;
  private readonly materials: THREE.MeshStandardMaterial[] = [];
  private readonly levels = [-1, -1, -1, -1, -1];
  private gone = false;

  constructor(
    private readonly places: readonly string[],
    private readonly box: string,
    digits: readonly number[],
  ) {
    for (let i = 0; i < 4; i += 1) {
      const piece = new THREE.Group();
      piece.name = `mystery-piece-${i}`;
      const front = new Side(i, false, digits[i]),
        back = new Side(i, true);
      this.fronts.push(front);
      this.backs.push(back);
      for (const [k, side] of [front, back].entries()) {
        const material = new THREE.MeshStandardMaterial({
          map: side.texture,
          emissiveMap: side.texture,
          emissive: '#ffffff',
          emissiveIntensity: 0.3,
          roughness: 0.42,
          alphaTest: 0.5,
        });
        this.materials.push(material);
        const mesh = new THREE.Mesh(this.shapes[k]!, material);
        if (k) mesh.rotation.y = Math.PI;
        piece.add(mesh);
      }
      this.pieces.push(piece);
    }
  }

  /** Place `i` (4: the back) as clear as `level`; `slowly` when one looks at it. */
  clear(i: number, level: number, slowly: boolean) {
    if (this.levels[i] === level) return;
    this.levels[i] = level;
    void loadPicture(i > 3 ? this.box : this.places[i]!).then((image) => {
      if (!image || this.gone || this.levels[i] !== level) return;
      const picture = blurred(image, level);
      if (i > 3) this.backs.forEach((b) => b.show(picture, slowly));
      else this.fronts[i]!.show(picture, slowly);
    });
  }

  /** 0..1: the paper gets warm in the hand. */
  glow(k: number) {
    for (const m of this.materials) {
      m.emissiveIntensity = 0.3 + 0.5 * k;
      m.emissive.setRGB(1, 1 - 0.13 * k, 1 - 0.42 * k);
    }
  }

  update(dt: number) {
    for (const s of this.fronts) s.update(dt);
    for (const s of this.backs) s.update(dt);
  }

  dispose() {
    this.gone = true;
    for (const p of this.pieces) p.removeFromParent();
    for (const s of [...this.fronts, ...this.backs]) s.texture.dispose();
    for (const m of this.materials) m.dispose();
    for (const g of this.shapes) g.dispose();
  }
}

/** Middle of piece `i` in the whole photo, seen from the front. */
export const placeInWhole = (i: number, out: THREE.Vector3): THREE.Vector3 =>
  out.set(
    ((col(i) ? 1 : -1) * PIECE_W) / 2,
    ((row(i) ? -1 : 1) * PIECE_H) / 2,
    0,
  );
