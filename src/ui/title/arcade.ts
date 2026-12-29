import type { Rect } from './arch';
import { scales, SHEET } from './stage';

/** Middle of the chosen arch on the sheet, its neighbours beside it. */
export const MIDDLE = 1180;
export const APART = [0, 326, 536];
export const SIZE = [1.2, 0.74, 0.5];
export const HEIGHT = [214, 160, 150];

/** Where the window of the chosen arch comes to rest, in pixels of the screen. */
export function frontWindow(): Rect {
  const { words: k } = scales();
  const w = 360 * SIZE[0]!,
    h = 612 * SIZE[0]!;
  return {
    x: window.innerWidth - (SHEET.width - MIDDLE + w / 2) * k,
    y: window.innerHeight - (SHEET.height - HEIGHT[0]! - 640 + h) * k,
    w: w * k,
    h: h * k,
  };
}
