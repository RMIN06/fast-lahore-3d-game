// Paper, big letters and movement of the opening film "Proxy!". Everything is drawn on a
// canvas of 1280 by 720 that lies in the middle of the window; colours go to its edges.
// Used by the page and by the worker of the roll call (roll-worker.ts): no DOM here.

export const W = 1280,
  H = 720;
export const INK = '#1c1033',
  CREAM = '#fff6e5',
  GOLD = '#ffb020',
  PINK = '#ff4f79',
  TEAL = '#17b3a6',
  SKY = '#4aa8ff',
  VIOLET = '#8a4dff';

export type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type Picture = ImageBitmap | HTMLCanvasElement | HTMLImageElement;

export const clamp = (x: number, a = 0, b = 1): number =>
  Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
export const soft = (k: number): number => {
  const x = clamp(k);
  return x * x * (3 - 2 * x);
};
/** Comes in fast and goes a little too far. */
export const pop = (k: number): number => {
  const x = clamp(k) - 1;
  return 1 + 2.4 * x * x * x + 1.4 * x * x;
};
export const yawTo = (a: readonly number[], b: readonly number[]): number =>
  Math.atan2(-(b[0]! - a[0]!), -(b[2]! - a[2]!));

/** Begins a picture: empty, and the 1280 by 720 in the middle of the window. */
export function clean(g: Pen, width: number, height: number): void {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, width, height);
  const z = Math.min(width / W, height / H);
  g.setTransform(z, 0, 0, z, (width - W * z) / 2, (height - H * z) / 2);
}
/** The whole window in one colour, whatever its shape. */
export function flood(g: Pen, colour: string): void {
  g.fillStyle = colour;
  g.fillRect(-W * 2, -H * 2, W * 5, H * 5);
}

export interface Type {
  size: number;
  fill?: string;
  edge?: string;
  wide?: number;
  align?: CanvasTextAlign;
  turn?: number;
  drop?: string;
  /** Weight of Figtree; without it the big letters. */
  font?: string;
  scale?: number;
}
export function say(g: Pen, text: string, x: number, y: number, o: Type): void {
  g.save();
  g.translate(x, y);
  g.rotate(o.turn ?? 0);
  g.scale(o.scale ?? 1, o.scale ?? 1);
  g.font = o.font
    ? `${o.font} ${o.size}px Figtree`
    : `${o.size}px "Protest Strike"`;
  g.textAlign = o.align ?? 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  if (o.drop) {
    const k = o.size * 0.055;
    g.fillStyle = g.strokeStyle = o.drop;
    g.lineWidth = o.wide ?? 0;
    if (o.wide) g.strokeText(text, k, k);
    g.fillText(text, k, k);
  }
  if (o.edge) {
    g.strokeStyle = o.edge;
    g.lineWidth = o.wide ?? o.size * 0.16;
    g.strokeText(text, 0, 0);
  }
  g.fillStyle = o.fill ?? CREAM;
  g.fillText(text, 0, 0);
  g.restore();
}

/** Paper behind a card: colour, rays and dots. */
export function paperOf(
  g: Pen,
  a: string,
  b: string,
  t: number,
  cx: number,
  cy: number,
): void {
  flood(g, a);
  g.fillStyle = b;
  g.beginPath();
  for (let i = 0; i < 14; i += 1) {
    const w = (i / 14) * 6.2832 + t * 0.25;
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(w) * 2600, cy + Math.sin(w) * 2600);
    g.lineTo(cx + Math.cos(w + 0.224) * 2600, cy + Math.sin(w + 0.224) * 2600);
  }
  g.fill();
  g.fillStyle = 'rgba(28,16,51,.16)';
  g.beginPath();
  for (let y = 0; y < 20; y += 1)
    for (let x = -12; x < 46; x += 1) {
      const r = Math.min(13, (y / 14) * 13) * 0.75,
        px = x * 40 + (y % 2) * 20,
        py = H - 260 + y * 20;
      g.moveTo(px + r, py);
      g.arc(px, py, r, 0, 7);
    }
  g.fill();
}

/** Somebody cut out of a picture, with a paper edge, and the same mouth open (cards.json). */
export interface Cut {
  image: Picture;
  /** Where its upper left corner lies in the 1280 by 720. */
  at: readonly [number, number];
  /** Its size there. */
  size: readonly [number, number];
  mouth?: {
    image: Picture;
    at: readonly [number, number];
    size: readonly [number, number];
  };
}
/** A cut-out slides in and grows a little. `open`: the mouth. */
export function slide(
  g: Pen,
  c: Cut,
  u: number,
  open: boolean,
  x = -90,
  from = -900,
  zoom = 1.12,
): void {
  const z = zoom + u * 0.035;
  g.save();
  g.translate(W / 2 + mix(from, x, pop(u / 0.22)), H / 2 + 40);
  g.scale(z, z);
  g.translate(-W / 2, -H / 2);
  g.drawImage(c.image, c.at[0], c.at[1], c.size[0], c.size[1]);
  const m = c.mouth;
  if (open && m) g.drawImage(m.image, m.at[0], m.at[1], m.size[0], m.size[1]);
  g.restore();
}

/** Lines of a drawn picture that is torn past: speed, without a blur of the whole screen. */
export function rush(g: Pen, t: number, power: number): void {
  if (power <= 0.01) return;
  // A new pattern 24 times a second, as if drawn by hand.
  const n = Math.floor(t * 24);
  g.fillStyle = `rgba(255,246,229,${(0.5 * Math.min(1, power)).toFixed(3)})`;
  g.beginPath();
  for (let i = 0; i < 34; i += 1) {
    const r1 = chance(n * 41 + i),
      r2 = chance(n * 17 + i * 3 + 5),
      a = ((i + r1) / 34) * 6.2832,
      from = 520 + 330 * r2,
      wide = 0.0035 + 0.007 * r1 * power;
    g.moveTo(W / 2 + Math.cos(a) * from, H / 2 + Math.sin(a) * from * 0.72);
    g.lineTo(
      W / 2 + Math.cos(a - wide) * 1700,
      H / 2 + Math.sin(a - wide) * 1700 * 0.72,
    );
    g.lineTo(
      W / 2 + Math.cos(a + wide) * 1700,
      H / 2 + Math.sin(a + wide) * 1700 * 0.72,
    );
  }
  g.fill();
}
/** A fixed "random" number for a whole number. */
export const chance = (n: number): number => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};
