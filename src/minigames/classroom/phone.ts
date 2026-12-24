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
import type { Drop, Parathas, Slab } from './parathas';
import type { ClassStage } from './stage';

// The phone in the player's hand and "Paratha Stack" on its screen. Drawn on a
// small canvas; nothing is drawn while the phone is away.

const W = 288,
  H = 576;
/** The phone (m). */
const WIDE = 0.074,
  TALL = 0.152;
const SLAB = 25;
/** The pile stands above the thumbs. */
const FLOOR = 120;
const SIGN = "Bahnschrift, 'DIN Alternate', 'Roboto Condensed', sans-serif";

interface Pop {
  text: string;
  x: number;
  y: number;
  t: number;
  color: string;
}

export interface PhoneNews {
  points: number;
  nerve: number;
  /** 0..1 on the way to the next step of the bonus. */
  toNext: number;
  /** Somebody calls. */
  calling: string | undefined;
}

export class PhoneProp {
  readonly root = new Group();
  private readonly g: CanvasRenderingContext2D | undefined;
  private readonly texture: CanvasTexture | undefined;
  private readonly pops: Pop[] = [];
  private flash = 0;
  private clock = 0;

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
        new MeshBasicMaterial({
          map: this.texture ?? null,
          toneMapped: false,
        }),
      ),
    );
    screen.position.set(-0.004, 0.09, 0.0242);
    screen.name = 'phone-screen';
    this.root.add(screen);
    this.root.name = 'phone';
  }

  /** A drop has landed: letters fly up. */
  landed(game: Parathas, drop: Drop, points: number) {
    if (this.pops.length > 5) this.pops.shift();
    const top = game.pile[game.pile.length - 1]!;
    this.flash = drop === 'perfect' ? 1 : 0;
    this.pops.push({
      text:
        drop === 'miss'
          ? 'Gir gaya!'
          : drop === 'perfect'
            ? `Garam! +${points}`
            : `+${points}`,
      x: top.x * W,
      y: this.rowY(game, game.pile.length) - 14,
      t: 0,
      color:
        drop === 'miss' ? '#ff8f7a' : drop === 'perfect' ? '#ffe08a' : '#fff',
    });
  }

  private rowY(game: Parathas, row: number) {
    return H - FLOOR - (row - game.lift) * SLAB;
  }

  draw(dt: number, game: Parathas, news: PhoneNews) {
    this.clock += dt;
    this.flash = Math.max(0, this.flash - dt * 3.5);
    for (let i = this.pops.length - 1; i >= 0; i -= 1) {
      const p = this.pops[i]!;
      p.t += dt;
      if (p.t > 0.9) this.pops.splice(i, 1);
    }
    const { g } = this;
    if (!g) return;
    // Kitchen wall in the evening, a warm lamp above the stove.
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#1b2350');
    sky.addColorStop(0.62, '#5a2f3d');
    sky.addColorStop(1, '#a4512f');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);
    g.fillStyle = `rgba(255, 214, 130, ${0.1 + this.flash * 0.32})`;
    g.beginPath();
    g.arc(W / 2, this.rowY(game, game.pile.length), 150, 0, Math.PI * 2);
    g.fill();
    // Tawa and stove.
    const base = this.rowY(game, 0) + SLAB / 2;
    g.fillStyle = '#15161c';
    g.fillRect(0, base + 20, W, H);
    g.fillStyle = '#2b2d35';
    g.beginPath();
    g.ellipse(W / 2, base + 12, W * 0.43, 15, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#f08a35';
    for (let i = -3; i <= 3; i += 1) {
      const f = 7 + Math.sin(this.clock * 13 + i * 2.1) * 3;
      g.beginPath();
      g.moveTo(W / 2 + i * 24 - 6, base + 36);
      g.lineTo(W / 2 + i * 24, base + 36 - f * 1.6);
      g.lineTo(W / 2 + i * 24 + 6, base + 36);
      g.fill();
    }
    for (let i = 1; i < game.pile.length; i += 1) {
      const y = this.rowY(game, i);
      if (y > -30 && y < H + 30)
        this.slab(
          g,
          game.pile[i]!,
          y,
          i === game.pile.length - 1 ? game.thump : 0,
        );
    }
    for (let i = 0; i < game.crumbs.length; i += 1) {
      const c = game.crumbs[i]!;
      g.save();
      g.translate(c.x * W, this.rowY(game, c.y));
      g.rotate(c.turn);
      this.slab(g, { x: 0, w: c.w, tone: c.tone }, 0, 0);
      g.restore();
    }
    if (game.broken <= 0) {
      const y = this.rowY(game, game.pile.length) - 12;
      this.slab(g, game.now, y, 0);
      // Steam.
      g.strokeStyle = '#ffffff50';
      g.lineWidth = 2;
      g.beginPath();
      for (let i = -1; i <= 1; i += 1) {
        const x = game.now.x * W + i * 16;
        g.moveTo(x, y - 15);
        g.quadraticCurveTo(
          x + Math.sin(this.clock * 6 + i) * 7,
          y - 26,
          x,
          y - 36,
        );
      }
      g.stroke();
    }
    g.textAlign = 'center';
    for (let i = 0; i < this.pops.length; i += 1) {
      const p = this.pops[i]!;
      g.globalAlpha = Math.min(1, (0.9 - p.t) * 3);
      g.font = `600 27px ${SIGN}`;
      g.fillStyle = p.color;
      g.fillText(p.text, Math.min(W - 62, Math.max(62, p.x)), p.y - p.t * 46);
    }
    g.globalAlpha = 1;
    this.top(g, game, news);
    if (news.calling) this.call(g, news.calling);
    this.texture!.needsUpdate = true;
  }

  private slab(g: CanvasRenderingContext2D, s: Slab, y: number, thump: number) {
    const w = s.w * W * (1 + thump * 0.05),
      h = (SLAB - 5) * (1 - thump * 0.25);
    const x = s.x * W - w / 2,
      r = Math.min(9, w / 2);
    const warm = 0.75 + s.tone * 0.25;
    g.fillStyle = `rgb(${Math.round(232 * warm)}, ${Math.round(168 * warm)}, ${Math.round(78 * warm)})`;
    g.beginPath();
    g.roundRect(x, y - h / 2, w, h, r);
    g.fill();
    g.fillStyle = '#fbe0a2a0';
    g.beginPath();
    g.roundRect(x + 3, y - h / 2 + 2, Math.max(1, w - 6), h * 0.32, r / 2);
    g.fill();
    // Brown spots from the tawa.
    g.fillStyle = '#8a451dbb';
    for (let i = 0; i < 4; i += 1) {
      const k = (i + 0.5 + Math.sin(s.tone * 30 + i * 5) * 0.3) / 4;
      if (w > 26) g.fillRect(x + 6 + k * (w - 16), y + 1 + ((i * 7) % 5), 7, 3);
    }
  }

  private top(g: CanvasRenderingContext2D, game: Parathas, news: PhoneNews) {
    g.fillStyle = '#0c1130c8';
    g.fillRect(0, 0, W, 104);
    g.textAlign = 'left';
    g.fillStyle = '#f3eee4';
    g.font = `600 46px ${SIGN}`;
    g.fillText(String(news.points), 16, 52);
    g.font = `600 17px ${SIGN}`;
    g.fillStyle = '#b9bfdc';
    g.fillText(`Pile ${game.height}`, 17, 80);
    const hot = news.nerve >= 4;
    g.textAlign = 'right';
    g.fillStyle = hot ? '#ffb35c' : '#7fe3e0';
    g.font = `700 ${news.nerve > 1 ? 44 : 34}px ${SIGN}`;
    g.fillText(`×${news.nerve}`, W - 16, 52);
    g.font = `600 15px ${SIGN}`;
    g.fillText('NERVE', W - 17, 80);
    g.fillStyle = '#ffffff26';
    g.fillRect(0, 98, W, 6);
    g.fillStyle = hot ? '#ffb35c' : '#7fe3e0';
    g.fillRect(0, 98, W * news.toNext, 6);
  }

  private call(g: CanvasRenderingContext2D, who: string) {
    const x = Math.sin(this.clock * 60) * 3;
    g.fillStyle = '#0f7a4d';
    g.beginPath();
    g.roundRect(12 + x, 190, W - 24, 150, 18);
    g.fill();
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    g.font = `600 22px ${SIGN}`;
    g.fillText('Incoming call', W / 2 + x, 226);
    g.font = `700 40px ${SIGN}`;
    g.fillText(who, W / 2 + x, 272);
    g.font = `600 22px ${SIGN}`;
    g.fillStyle = '#ffe08a';
    g.fillText('E = reject, quick!', W / 2 + x, 314);
  }
}
