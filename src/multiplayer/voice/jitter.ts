import { FRAME_MS } from './packet';

// When to play each piece of a voice. Packets come unevenly; a short wait
// before the first one hides that. Times are seconds of the sound clock.

export const FRAME = FRAME_MS / 1000;
export const MIN_WAIT = 0.12;
export const MAX_WAIT = 0.2;
/** A bundle that comes too late makes the wait this much longer. */
const STEP = 0.02;
/** Pieces of a bundle and a little hurry may lie this far ahead of the wait. */
const SLACK = 0.1;
/** Silence longer than this is a pause of the speaker and not a slow line. */
const PAUSE = 0.35;
/** A larger hole in the count is not worth its silence. */
const HOLE = 10;

export class Jitter {
  wait = MIN_WAIT;
  /** When everything placed so far has been played. */
  end = -Infinity;
  private last = 0;
  private dropping = false;

  /** When the piece is to be heard; undefined: do not play it. */
  place(seq: number, now: number): number | undefined {
    const paused = now - this.end > PAUSE;
    const step = (seq - this.last) & 0xffff;
    if (!paused && (step === 0 || step > 0x7fff)) return undefined;
    this.last = seq;

    let at = this.end + (step <= HOLE ? step - 1 : 0) * FRAME;
    if (paused || at < now) {
      this.wait = paused
        ? Math.max(MIN_WAIT, this.wait - STEP / 4)
        : Math.min(MAX_WAIT, this.wait + STEP);
      at = now + this.wait;
      this.dropping = false;
    } else if (at - now > this.wait + SLACK) this.dropping = true;
    else if (at - now <= this.wait) this.dropping = false;
    // Left out without a hole: what comes next moves up.
    if (this.dropping) return undefined;
    this.end = at + FRAME;
    return at;
  }
}
