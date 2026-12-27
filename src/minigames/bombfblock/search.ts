// Searching instead of following: when the arrow helps, how fast a box beeps,
// which boxes are hidden this time. Plain numbers, nothing of the picture.

/** So near, the arrow has done its work (m). */
export const NEAR = 18,
  /** And so far away it comes back (m). */
  LEFT = 26,
  /** Seconds of searching without a find before it helps again. */
  HELP = 30;
const SLOW = 1.5,
  FAST = 0.5,
  CLOSE = 3;

/** Seconds between two beeps: faster and faster on the last metres. */
export function beepPause(away: number): number {
  const k = Math.min(1, Math.max(0, (away - CLOSE) / (NEAR - CLOSE)));
  return FAST + (SLOW - FAST) * k;
}

/** What the arrow points at: the area of the box, the box itself, or nothing. */
export type Pointer = 'area' | 'box' | 'none';

/** The search for one box. */
export class Search {
  /** Seconds spent near it. */
  looked = 0;
  private close = false;
  /** `led`: this one keeps its arrow to the end (the first box of a round). */
  constructor(public led = false) {}
  update(dt: number, away: number): void {
    this.close = away < (this.close ? LEFT : NEAR);
    if (this.close) this.looked += dt;
  }
  get helped(): boolean {
    return this.looked >= HELP;
  }
  /** In the area, without an arrow: eyes and ears only. */
  get alone(): boolean {
    return this.close && !this.led && !this.helped;
  }
  get pointer(): Pointer {
    if (this.led || this.helped) return 'box';
    return this.close ? 'none' : 'area';
  }
}

/** `n` of the list, others every time. */
export function pick<T>(
  list: readonly T[],
  n: number,
  random: () => number,
): T[] {
  const all = [...list];
  for (let i = 0; i < Math.min(n, all.length); i += 1) {
    const k = i + Math.floor(random() * (all.length - i));
    [all[i], all[k]] = [all[k]!, all[i]!];
  }
  return all.slice(0, n);
}
