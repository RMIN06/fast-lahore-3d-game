import type { Cue } from './calls';

// The rules of being on air: the meter, the right button at the right moment,
// and how many people listen. No clock of its own: `t` is the time of the line.

/** A press this early before the pause still counts (s). */
export const EARLY = 0.45;
/** … and this late after it began. */
export const LATE = 1.9;
/** Quicker than this is worth more. */
const SHARP = 0.75;

export type Press = 'sharp' | 'hit' | 'wrong' | 'spare';

export class Air {
  /** 0..1: how much the campus likes the show. */
  meter = 0.34;
  /** Right buttons in a row. */
  combo = 0;
  bestCombo = 0;
  hits = 0;
  misses = 0;
  /** Buttons pressed for no reason since the last right one. */
  private spare = 0;
  private moment: { cue: Cue; at: number; tried: number } | undefined;

  /** Right buttons (even) and slips (odd), for friends in the same show. */
  readonly facts: number[] = [];
  private tell(good: boolean) {
    this.facts.push(this.facts.length * 2 + (good ? 0 : 1));
  }
  /** One audience: it hears the friends too, only less. True: that was good. */
  friend(fact: number): boolean {
    const good = fact % 2 === 0;
    this.move(good ? 0.02 : -0.015);
    return good;
  }

  private move(by: number) {
    // Never empty: somebody always listens. Never quite full before the end.
    this.meter = Math.min(1, Math.max(0.08, this.meter + by));
  }

  /** The caller will pause at `at` for this button. */
  expect(cue: Cue, at: number): void {
    this.moment = { cue, at, tried: 0 };
  }
  /** The button that is wanted now. */
  wanted(t: number): Cue | undefined {
    const m = this.moment;
    return m && t >= m.at - EARLY && t <= m.at + LATE ? m.cue : undefined;
  }
  get open(): boolean {
    return this.moment !== undefined;
  }

  press(cue: Cue, t: number): Press {
    const m = this.moment;
    if (!m || t < m.at - EARLY || t > m.at + LATE) {
      this.spare += 1;
      // One joke for free; a finger that never rests is not funny.
      if (this.spare > 1) this.move(-0.025);
      this.combo = this.spare > 2 ? 0 : this.combo;
      return 'spare';
    }
    if (cue !== m.cue) {
      m.tried += 1;
      this.combo = 0;
      this.move(-0.04);
      this.tell(false);
      return 'wrong';
    }
    this.moment = undefined;
    this.spare = 0;
    this.hits += 1;
    this.tell(true);
    this.combo += 1;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    const sharp = t >= m.at - 0.2 && t <= m.at + SHARP && !m.tried;
    this.move((sharp ? 0.085 : 0.055) + 0.008 * Math.min(4, this.combo - 1));
    return sharp ? 'sharp' : 'hit';
  }

  /** True once when a pause has passed without its sound. */
  missed(t: number): boolean {
    const m = this.moment;
    if (!m || t <= m.at + LATE) return false;
    this.moment = undefined;
    this.combo = 0;
    this.misses += 1;
    this.tell(false);
    this.move(-0.045);
    return true;
  }
  /** The line is over; nothing more is waited for. */
  drop(): void {
    this.moment = undefined;
  }

  /** An answer given by the player (or only silence). */
  answered(self: boolean): void {
    this.move(self ? 0.022 : -0.03);
  }
  forbidden(): void {
    this.combo = 0;
    this.tell(false);
    this.move(-0.18);
  }

  get listeners(): number {
    return Math.round(11 + 420 * this.meter ** 1.7);
  }
  /** People on the grass in front of the window. */
  get crowd(): number {
    return 3 + Math.round(7 * this.meter);
  }
  get stars(): number {
    return this.meter > 0.82 ? 3 : this.meter > 0.5 ? 2 : 1;
  }
}
