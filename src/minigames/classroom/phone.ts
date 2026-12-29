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
import { ASKS, COURSES, WAKE } from './courses';
import type { Arrow, Registration } from './courses';
import { BRIGHT } from './exposure';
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

const TURN: Record<Arrow, number> = {
  up: 0,
  right: Math.PI / 2,
  down: Math.PI,
  left: -Math.PI / 2,
};

export interface PhoneNews {
  /** Seconds until the page closes. */
  left: number;
  /** The thumb is on the screen. */
  holding: boolean;
  /** How bright the phone makes the desk, 0..1: at 1 it is seen. */
  light: number;
  /** Somebody calls. */
  calling: string | undefined;
}

export class PhoneProp {
  readonly root = new Group();
  private readonly g: CanvasRenderingContext2D | undefined;
  private readonly texture: CanvasTexture | undefined;
  private flash = 0;
  private shock = 0;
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

  /** A wrong arrow: the page shakes. */
  wrong() {
    this.shock = 1;
  }
  /** A course is safe: the page lights up. */
  saved() {
    this.flash = 1;
  }

  draw(dt: number, page: Registration, news: PhoneNews) {
    this.clock += dt;
    this.since += dt;
    this.flash = Math.max(0, this.flash - dt * 1.6);
    this.shock = Math.max(0, this.shock - dt * 2.2);
    const { g } = this;
    // Twenty pictures a second are enough for a page with a bar.
    if (!g || this.since < 0.05) return;
    this.since = 0;
    g.fillStyle = this.flash > 0 ? '#d9f7e6' : '#eef3f4';
    g.fillRect(0, 0, W, H);
    g.save();
    if (this.shock) g.translate(Math.sin(this.clock * 70) * 9 * this.shock, 0);
    this.head(g, news.left, news.light);
    COURSES.forEach((name, i) => this.row(g, page, name, i));
    if (page.ask) this.ask(g, page.ask.arrow, page.ask.left);
    else this.foot(g, page, news.holding);
    g.restore();
    if (news.calling) this.call(g, news.calling);
    this.texture!.needsUpdate = true;
  }

  private head(g: CanvasRenderingContext2D, left: number, light: number) {
    g.fillStyle = INK;
    g.fillRect(0, 0, W, 92);
    g.textAlign = 'left';
    g.fillStyle = '#ffffff';
    g.font = `600 25px ${SIGN}`;
    g.fillText('Registration', 16, 38);
    g.fillStyle = '#9fb4c0';
    g.font = `600 17px ${SIGN}`;
    // How much of its light is on the wall: full means seen.
    g.fillText('Light', 16, 70);
    g.fillStyle = '#33485a';
    g.fillRect(62, 56, 136, 16);
    g.fillStyle = light > BRIGHT ? '#ff8a7e' : '#ffd27a';
    g.fillRect(62, 56, 136 * Math.min(1, light), 16);
    g.fillStyle = '#ffffff';
    g.fillRect(62 + 136 * BRIGHT, 52, 3, 24);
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
      // Here the page will ask for an arrow.
      g.fillStyle = INK;
      for (let n = 0; n < ASKS[i]!; n += 1)
        g.fillRect(10 + (W - 24) * page.notch(n), y + 38, 4, 16);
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
        : holding && page.open < WAKE
          ? 'Opening'
          : holding
            ? 'Saving' + '.'.repeat(1 + (Math.floor(this.clock * 3) % 3))
            : 'Hold to save',
      W / 2,
      y + 47,
    );
  }

  /** The page waits for this arrow. */
  private ask(g: CanvasRenderingContext2D, arrow: Arrow, left: number) {
    const x = W / 2,
      y = 488;
    g.fillStyle = INK;
    g.beginPath();
    g.roundRect(6, 422, W - 12, 146, 12);
    g.fill();
    g.fillStyle = left < 0.35 ? '#ff8a7e' : '#ffd27a';
    g.fillRect(18, 550, (W - 36) * Math.max(0, left), 10);
    g.save();
    g.translate(x, y);
    g.rotate(TURN[arrow]);
    g.beginPath();
    g.moveTo(0, -54);
    g.lineTo(52, 4);
    g.lineTo(21, 4);
    g.lineTo(21, 52);
    g.lineTo(-21, 52);
    g.lineTo(-21, 4);
    g.lineTo(-52, 4);
    g.closePath();
    g.fill();
    g.restore();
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
