// The way from page to page: one looks through an arch, and it opens until one stands in
// the picture behind it. The picture itself is cut to the arch, so nothing is drawn twice.

/** A window in pixels of the screen. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The pointed arch of the menu in a box of 1 x 1. */
const CURVE = [
  [0, 0.343],
  [0, 0.2255, 0.0778, 0.1732, 0.2056, 0.1275],
  [0.3333, 0.0833, 0.4444, 0.0556, 0.5, 0],
  [0.5556, 0.0556, 0.6667, 0.0833, 0.7944, 0.1275],
  [0.9222, 0.1732, 1, 0.2255, 1, 0.343],
] as const;

/** Its outline as an SVG path in a rectangle. */
export function archPath({ x, y, w, h }: Rect): string {
  const at = (numbers: readonly number[]) =>
    numbers.map((n, i) => (i % 2 ? y + n * h : x + n * w).toFixed(1)).join(' ');
  const [start, ...curves] = CURVE;
  return `M${at([0, 1])} L${at(start)} ${curves.map((c) => `C${at(c)}`).join(' ')} L${at([1, 1])} Z`;
}

/** So wide that the whole window lies inside. */
export const openArch = (w: number, h: number): Rect => ({
  x: -0.15 * w,
  y: -1.05 * h,
  w: 1.3 * w,
  h: 2.3 * h,
});

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Sizes grow by the same factor in every moment, as when one walks nearer. */
const grow = (a: number, b: number, t: number) => a * (b / a) ** t;

export function between(a: Rect, b: Rect, t: number): Rect {
  const w = grow(a.w, b.w, t),
    h = grow(a.h, b.h, t);
  // The middle of the picture moves as fast as the size changes.
  const k = a.w === b.w ? t : (w - a.w) / (b.w - a.w);
  const cx = mix(a.x + a.w / 2, b.x + b.w / 2, k),
    top = mix(a.y, b.y, k);
  return { x: cx - w / 2, y: top, w, h };
}

/** Where the picture of the page lies while its arch is `rect`: it always fills what one sees. */
export function pictureIn(rect: Rect, screen: { w: number; h: number }) {
  const left = Math.max(0, rect.x),
    top = Math.max(0, rect.y),
    right = Math.min(screen.w, rect.x + rect.w),
    bottom = Math.min(screen.h, rect.y + rect.h);
  const s = Math.max((right - left) / screen.w, (bottom - top) / screen.h);
  return {
    s,
    x: (left + right - screen.w * s) / 2,
    y: (top + bottom - screen.h * s) / 2,
  };
}
