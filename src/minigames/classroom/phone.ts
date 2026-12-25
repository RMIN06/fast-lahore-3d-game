import {
  CanvasTexture,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Shape,
} from 'three';
import { COURSES } from './courses';
import type { Registration } from './courses';
import type { ClassStage } from './stage';

// The phone in the player's hand and the page of the course registration on
// it. Drawn on a small canvas; nothing is drawn while the phone is away.

const W = 288,
  H = 576;
/** The phone (m). */
const WIDE = 0.074,
  TALL = 0.152;
const SIGN = "Bahnschrift, 'DIN Alternate', 'Roboto Condensed', sans-serif";
const INK = '#12202c',
  GREEN = '#0f8a5f',
  RED = '#b3261e';

export interface PhoneNews {
  /** Seconds until the page closes. */
  left: number;
  /** The thumb is on the screen. */
  holding: boolean;
  /** Somebody calls. */
  calling: string | undefined;
}

export class PhoneProp {
  readonly root = new Group();
  private readonly g: CanvasRenderingContext2D | undefined;
  private readonly texture: CanvasTexture | undefined;
  private flash = 0;
  private clock = 0;
  private since = 1;

  constructor(stage: ClassStage) {
    const r = 0.009,
      w = WIDE / 2,
      h = TALL / 2;
    const s = new Shape();
    s.moveTo(-w + r, -h);
    s.lineTo(w - r, -h);
    s.quadraticCurveTo(w, -h, w, -h + r);
    s.lineTo(w, h - r);
    s.quadraticCurveTo(w, h, w - r, h);
    s.lineTo(-w + r, h);
    s.quadraticCurveTo(-w, h, -w, h - r);
    s.lineTo(-w, -h + r);
    s.quadraticCurveTo(-w, -h, -w + r, -h);
    const body = new Mesh(
      stage.own(
        new ExtrudeGeometry(s, {
          depth: 0.0066,
          bevelThickness: 0.0009,
          bevelSize: 0.0009,
          bevelSegments: 2,
          curveSegments: 6,
        }),
      ),
      stage.own(
        new MeshStandardMaterial({
          color: '#23262e',
          roughness: 0.35,
          metalness: 0.5,
        }),
      ),
    );
    body.position.set(-0.004, 0.09, 0.016);
    this.root.add(body);
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      this.g = canvas.getContext('2d', { alpha: false }) ?? undefined;
      this.texture = stage.own(new CanvasTexture(canvas));
      this.texture.colorSpace = SRGBColorSpace;
      this.texture.generateMipmaps = false;
      this.texture.minFilter = 1006; // linear
    }
    const screen = new Mesh(
      stage.own(new PlaneGeometry(WIDE - 0.005, TALL - 0.005)),
      stage.own(
        new MeshBasicMaterial({ map: this.texture ?? null, toneMapped: false }),
      ),
    );
    screen.position.set(-0.004, 0.09, 0.0242);
    screen.name = 'phone-screen';
    this.root.add(screen);
    this.root.name = 'phone';
  }

  /** A course is safe: the page lights up. */
  saved() {
    this.flash = 1;
  }

  draw(dt: number, page: Registration, news: PhoneNews) {
    this.clock += dt;
    this.since += dt;
    this.flash = Math.max(0, this.flash - dt * 1.6);
    const { g } = this;
    // Twenty pictures a second are enough for a page with a bar.
    if (!g || this.since < 0.05) return;
    this.since = 0;
    g.fillStyle = this.flash > 0 ? '#d9f7e6' : '#eef3f4';
    g.fillRect(0, 0, W, H);
    this.head(g, news.left);
    COURSES.forEach((name, i) => this.row(g, page, name, i));
    this.foot(g, page, news.holding);
    if (news.calling) this.call(g, news.calling);
    this.texture!.needsUpdate = true;
  }

  private head(g: CanvasRenderingContext2D, left: number) {
    g.fillStyle = INK;
    g.fillRect(0, 0, W, 92);
    g.textAlign = 'left';
    g.fillStyle = '#ffffff';
    g.font = `600 25px ${SIGN}`;
    g.fillText('Registration', 16, 38);
    g.fillStyle = '#9fb4c0';
    g.font = `600 17px ${SIGN}`;
    g.fillText('closes with the bell', 16, 66);
    const late = left < 15;
    g.textAlign = 'right';
    g.fillStyle = late ? '#ff8a7e' : '#ffffff';
    g.font = `700 36px ${SIGN}`;
    g.fillText(String(Math.max(0, Math.ceil(left))), W - 16, 54);
  }

  private row(
    g: CanvasRenderingContext2D,
    page: Registration,
    name: string,
    i: number,
  ) {
    const y = 104 + i * 62;
    const safe = i < page.done,
      now = i === page.done;
    g.fillStyle = safe ? '#c9efd9' : now ? '#ffffff' : '#dfe7ea';
    g.beginPath();
    g.roundRect(10, y, W - 20, 54, 9);
    g.fill();
    if (now) {
      g.strokeStyle = INK;
      g.lineWidth = 2.5;
      g.stroke();
      if (page.part > 0) {
        g.fillStyle = '#ffd27a';
        g.beginPath();
        g.roundRect(12, y + 2, (W - 24) * page.part, 50, 8);
        g.fill();
      }
    }
    g.textAlign = 'left';
    g.fillStyle = safe ? GREEN : now ? INK : '#8a9aa3';
    g.font = `600 22px ${SIGN}`;
    g.fillText(name, 50, y + 35);
    g.lineWidth = 4;
    g.strokeStyle = g.fillStyle;
    g.beginPath();
    if (safe) {
      g.moveTo(20, y + 28);
      g.lineTo(28, y + 36);
      g.lineTo(41, y + 19);
    } else g.arc(30, y + 27, 8, 0, Math.PI * 2);
    g.stroke();
  }

  private foot(
    g: CanvasRenderingContext2D,
    page: Registration,
    holding: boolean,
  ) {
    const y = 428;
    g.fillStyle = page.complete ? GREEN : holding ? '#d18b12' : INK;
    g.beginPath();
    g.roundRect(10, y, W - 20, 76, 12);
    g.fill();
    g.textAlign = 'center';
    g.fillStyle = '#ffffff';
    g.font = `600 27px ${SIGN}`;
    g.fillText(
      page.complete
        ? 'All five saved'
        : holding
          ? 'Saving' + '.'.repeat(1 + (Math.floor(this.clock * 3) % 3))
          : 'Hold to save',
      W / 2,
      y + 47,
    );
  }

  private call(g: CanvasRenderingContext2D, who: string) {
    const x = Math.sin(this.clock * 60) * 3;
    g.fillStyle = RED;
    g.beginPath();
    g.roundRect(12 + x, 180, W - 24, 160, 18);
    g.fill();
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    g.font = `600 22px ${SIGN}`;
    g.fillText('Incoming call', W / 2 + x, 218);
    g.font = `700 42px ${SIGN}`;
    g.fillText(who, W / 2 + x, 268);
    g.font = `600 25px ${SIGN}`;
    g.fillText('Press E', W / 2 + x, 314);
  }
}
