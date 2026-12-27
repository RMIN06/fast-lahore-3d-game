import { FRAME_MS } from './packet';

// When to play each piece of a voice. Pieces come unevenly, from the line and
// from a page that is busy drawing; a short wait before the first one hides
// that. Times are seconds of the sound clock, at the moment a piece is ready.
//
// Words are never cut to catch up: only the silence between them gets shorter.

export const FRAME = FRAME_MS / 1000;
export const MIN_WAIT = 0.18;
export const MAX_WAIT = 0.6;
/** A piece that comes too late makes the wait this much longer. */
const STEP = 0.08;
/** So much more than the wait may lie ahead before silence is left out. */
const SLACK = 0.06;
/** Silence longer than this is a pause of the speaker and not a slow line. */
const PAUSE = 0.8;
/** Nobody hears a friend later than this: then a whole part is left out once. */
export const MOST = 1.6;
/** A start needs a moment, or its first samples are lost. */
const SOON = 0.01;

export class Jitter {
  wait = MIN_WAIT;
  /** When everything placed so far has been played. */
  end = -Infinity;
  private dropping = false;

  /** When the next piece is to be heard; undefined: leave it out. */
  place(now: number, quiet = false): number | undefined {
    const ahead = this.end - now;
    let at = this.end;
    if (ahead < SOON) {
      this.wait =
        -ahead > PAUSE
          ? Math.max(MIN_WAIT, this.wait - STEP / 4)
          : Math.min(MAX_WAIT, this.wait + STEP);
      at = now + this.wait;
      this.dropping = false;
    } else {
      if (ahead > MOST) this.dropping = true;
      else if (ahead <= this.wait) this.dropping = false;
      if (this.dropping || (quiet && ahead > this.wait + SLACK))
        return undefined;
    }
    this.end = at + FRAME;
    return at;
  }
}
