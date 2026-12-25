import {
  BoxGeometry,
  CanvasTexture,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import { PAGES } from './rules';
import { fist } from './umbrella';

// The assignment in the left hand: a clear file with its pages. Every page the
// rain has taken is grey pulp behind the dry ones, and the ink runs as the bag
// gets wetter, so one sees how it stands without looking at the numbers.

const W = 220,
  H = 300;

function draw(c: CanvasRenderingContext2D, pages: number, wet: number): void {
  c.fillStyle = '#8f8a7c';
  c.fillRect(0, 0, W, H);
  // Wet ones behind, crooked and grey.
  for (let i = 0; i < PAGES; i += 1) {
    const dry = i >= PAGES - pages;
    c.save();
    c.translate(W / 2 + (dry ? i - 2 : i % 2 ? 5 : -5), H / 2 + (4 - i) * 3);
    c.rotate(dry ? (i - 2) * 0.008 : (i % 2 ? 1 : -1) * 0.045);
    c.fillStyle = dry ? '#fbfaf4' : '#a9a390';
    c.fillRect(-W * 0.45, -H * 0.46, W * 0.9, H * 0.92);
    c.strokeStyle = 'rgba(60,60,60,.28)';
    c.strokeRect(-W * 0.45, -H * 0.46, W * 0.9, H * 0.92);
    c.restore();
  }
  const run = Math.max(0, wet - 0.15);
  c.fillStyle = pages ? '#22335c' : 'rgba(34,51,92,.35)';
  c.font = 'bold 25px sans-serif';
  c.textAlign = 'center';
  c.fillText('Assignment 3', W / 2, 58);
  c.font = '15px sans-serif';
  c.fillText('Due today, 5 pm', W / 2, 82);
  for (let i = 0; i < 11; i += 1) {
    const y = 108 + i * 15.5,
      long = 150 - ((i * 37) % 48);
    c.globalAlpha = 0.75 - run * 0.4;
    c.fillRect(34, y, long, 3);
    // Ink that runs down.
    if (run > 0) {
      c.globalAlpha = 0.28;
      for (let k = 0; k < 5; k += 1)
        c.fillRect(36 + ((k * 41 + i * 23) % long), y, 3, 46 * run);
    }
  }
  c.globalAlpha = 1;
  // Water that has crept in from the edges.
  c.fillStyle = `rgba(96,98,88,${0.5 * wet})`;
  c.beginPath();
  c.moveTo(0, H);
  for (let x = 0; x <= W; x += 11)
    c.lineTo(x, H - wet * 190 * (0.72 + 0.28 * Math.sin(x * 0.09 + 1)));
  c.lineTo(W, H);
  c.fill();
}

export class Folder {
  readonly group = new Group();
  private readonly paper: Mesh<PlaneGeometry, MeshStandardMaterial>;
  private readonly canvas: HTMLCanvasElement | undefined;
  private readonly picture: CanvasTexture | undefined;
  private shown = '';

  constructor(skin: string, sleeve: string) {
    // Unit tests have no page.
    if (typeof document !== 'undefined') {
      this.canvas = document.createElement('canvas');
      this.canvas.width = W;
      this.canvas.height = H;
      this.picture = new CanvasTexture(this.canvas);
      this.picture.colorSpace = SRGBColorSpace;
    }
    this.paper = new Mesh(
      new PlaneGeometry(0.2, 0.273),
      new MeshStandardMaterial({
        roughness: 0.5,
        ...(this.picture ? { map: this.picture } : {}),
      }),
    );
    this.paper.position.z = 0.004;
    const sheet = new Mesh(
      new BoxGeometry(0.222, 0.3, 0.006),
      new MeshStandardMaterial({ color: '#35506b', roughness: 0.35 }),
    );
    // The clear front of the file: it only shines.
    const clear = new Mesh(
      new PlaneGeometry(0.218, 0.296),
      new MeshStandardMaterial({
        color: '#dfeaf0',
        transparent: true,
        opacity: 0.13,
        roughness: 0.08,
        metalness: 0.1,
      }),
    );
    clear.position.z = 0.0065;
    const hand = fist(skin, sleeve, true);
    hand.rotation.set(0.15, 0.3, 1.25);
    hand.position.set(-0.092, -0.128, 0.006);
    this.group.add(sheet, this.paper, clear, hand);
    this.group.name = 'own-folder';
  }

  /** Draws it again only when something has changed. */
  show(pages: number, wet: number): void {
    const at = `${pages} ${Math.round(wet * 12)}`;
    if (at === this.shown) return;
    this.shown = at;
    const c = this.canvas?.getContext('2d');
    if (!c || !this.picture) return;
    draw(c, pages, wet);
    this.picture.needsUpdate = true;
  }
  dispose(): void {
    this.picture?.dispose();
  }
}
