// What lands on one's own eyes: powder that fades, egg that runs down, cream
// that has to be wiped off by hand. Drawn on a small canvas over the picture.

export const GLASS_W = 640,
  GLASS_H = 360;

interface Run {
  x: number;
  y: number;
  r: number;
  v: number;
  to: number;
  dye: string;
}

export class Glass {
  readonly canvas: HTMLCanvasElement | undefined;
  private readonly g: CanvasRenderingContext2D | null = null;
  private readonly runs: Run[] = [];
  private fade = 0;
  /** Cream stays until it is wiped. */
  creamy = false;

  constructor(
    drawn: boolean,
    private readonly random: () => number,
  ) {
    if (!drawn) return;
    this.canvas = document.createElement('canvas');
    this.canvas.width = GLASS_W;
    this.canvas.height = GLASS_H;
    this.g = this.canvas.getContext('2d', { willReadFrequently: true });
  }

  powder(dye: string): void {
    const { g, random } = this;
    if (!g) return;
    const x = GLASS_W * (0.15 + random() * 0.7),
      y = GLASS_H * (0.15 + random() * 0.6);
    for (let i = 0; i < 90; i += 1) {
      const a = random() * 6.283,
        far = random() ** 1.6 * 190,
        r = 3 + random() * 34 * (1 - far / 230);
      const px = x + Math.cos(a) * far,
        py = y + Math.sin(a) * far;
      const soft = g.createRadialGradient(px, py, 0, px, py, r);
      soft.addColorStop(0, `${dye}66`);
      soft.addColorStop(1, `${dye}00`);
      g.fillStyle = soft;
      g.fillRect(px - r, py - r, r * 2, r * 2);
    }
    this.fade = 3.5;
  }
  egg(): void {
    const { g, random } = this;
    if (!g) return;
    const x = GLASS_W * (0.25 + random() * 0.5),
      y = GLASS_H * (0.2 + random() * 0.3);
    g.fillStyle = 'rgba(255,252,240,.5)';
    this.blob(x, y, 74, 12);
    g.fillStyle = 'rgba(255,178,22,.9)';
    this.blob(x + 8, y + 4, 34, 9);
    g.fillStyle = 'rgba(255,240,190,.75)';
    g.beginPath();
    g.ellipse(x - 2, y - 8, 8, 5, -0.5, 0, 7);
    g.fill();
    // Bits of shell.
    for (let i = 0; i < 7; i += 1) {
      g.fillStyle = '#efd8ba';
      const a = random() * 6.283,
        d = 30 + random() * 60;
      g.beginPath();
      g.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
      g.lineTo(x + Math.cos(a) * d + 9 * random(), y + Math.sin(a) * d + 8);
      g.lineTo(x + Math.cos(a) * d - 7, y + Math.sin(a) * d + 6 * random());
      g.fill();
    }
    for (let i = 0; i < 6; i += 1)
      this.runs.push({
        x: x + (random() - 0.5) * 100,
        y: y + 20 + random() * 30,
        r: 4 + random() * 6,
        v: 26 + random() * 46,
        to: y + 90 + random() * 200,
        dye: i % 2 ? 'rgba(255,186,40,.5)' : 'rgba(255,250,235,.35)',
      });
    this.fade = 5;
  }
  cream(): void {
    const { g, random } = this;
    if (!g) return;
    g.clearRect(0, 0, GLASS_W, GLASS_H);
    for (let i = 0; i < 190; i += 1) {
      const x = random() * GLASS_W,
        y = random() * GLASS_H,
        r = 26 + random() * 46;
      const s = 236 + Math.floor(random() * 19);
      g.fillStyle =
        i % 11 === 0 ? 'rgb(255,198,214)' : `rgb(${s},${s - 6},${s - 18})`;
      this.blob(x, y, r, 9);
      g.fillStyle = 'rgba(150,120,90,.10)';
      g.beginPath();
      g.ellipse(x + 3, y + r * 0.62, r * 0.8, r * 0.18, 0, 0, 7);
      g.fill();
    }
    for (let i = 0; i < 5; i += 1) {
      g.fillStyle = '#b5122a';
      g.beginPath();
      g.arc(random() * GLASS_W, random() * GLASS_H, 9, 0, 7);
      g.fill();
    }
    this.creamy = true;
    this.fade = 0;
  }
  private blob(x: number, y: number, r: number, points: number): void {
    const { g, random } = this;
    if (!g) return;
    g.beginPath();
    let first: [number, number] | undefined,
      px = 0,
      py = 0;
    for (let i = 0; i <= points; i += 1) {
      const a = (i / points) * Math.PI * 2,
        far = r * (0.75 + random() * 0.4);
      const [nx, ny] =
        i === points && first
          ? first
          : [x + Math.cos(a) * far, y + Math.sin(a) * far];
      if (!first) {
        first = [nx, ny];
        g.moveTo(nx, ny);
      } else
        g.quadraticCurveTo(
          px + (nx - px) * 0.5 + (px - x) * 0.25,
          py + (ny - py) * 0.5 + (py - y) * 0.25,
          nx,
          ny,
        );
      [px, py] = [nx, ny];
    }
    g.fill();
  }
  /** A hand goes over the eyes. */
  wipe(x: number, y: number, r = 62): void {
    const { g } = this;
    if (!g) return;
    g.globalCompositeOperation = 'destination-out';
    const soft = g.createRadialGradient(x, y, r * 0.55, x, y, r);
    soft.addColorStop(0, 'rgba(0,0,0,.92)');
    soft.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = soft;
    g.fillRect(x - r, y - r, r * 2, r * 2);
    g.globalCompositeOperation = 'source-over';
  }
  /** Share of the picture that is still covered. */
  covered(): number {
    const { g } = this;
    if (!g) return 0;
    const { data } = g.getImageData(0, 0, GLASS_W, GLASS_H);
    let n = 0,
      all = 0;
    for (let y = 8; y < GLASS_H; y += 16)
      for (let x = 8; x < GLASS_W; x += 16) {
        all += 1;
        if (data[(y * GLASS_W + x) * 4 + 3]! > 90) n += 1;
      }
    return n / all;
  }
  /** Something is on it. */
  get used(): boolean {
    return this.creamy || this.fade > 0;
  }
  update(dt: number): void {
    const { g } = this;
    if (!g || !this.used) return;
    for (let i = this.runs.length - 1; i >= 0; i -= 1) {
      const r = this.runs[i]!;
      const y = r.y + r.v * dt;
      g.strokeStyle = r.dye;
      g.lineWidth = r.r;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(r.x, r.y);
      g.lineTo(r.x, y);
      g.stroke();
      r.y = y;
      if (y > r.to) this.runs.splice(i, 1);
    }
    if (this.creamy) return;
    this.fade -= dt;
    if (this.fade <= 0) {
      this.clear();
      return;
    }
    if (this.fade > 2.4) return;
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = `rgba(0,0,0,${Math.min(0.5, dt * 2.2)})`;
    g.fillRect(0, 0, GLASS_W, GLASS_H);
    g.globalCompositeOperation = 'source-over';
  }
  clear(): void {
    this.g?.clearRect(0, 0, GLASS_W, GLASS_H);
    this.runs.length = 0;
    this.creamy = false;
    this.fade = 0;
  }
}
