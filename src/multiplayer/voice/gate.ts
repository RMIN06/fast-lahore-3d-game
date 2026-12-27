// "Always open" sends only while there is something to hear.

/**
 * Loudness (root mean square, 1 = full) that counts as a voice.
 * ponytail: one fixed level; the browser evens out the microphone before it.
 * Follow the noise of the room if quiet microphones do not open it.
 */
export const OPEN_AT = 0.01;
/** Pieces of 20 ms it stays open after the last sound: 0.6 s, or ends of words are cut. */
export const HOLD_FRAMES = 30;
/** Pieces from before it opened that go along: the soft beginning of a word. */
export const LEAD_FRAMES = 8;

export class Gate {
  private left = 0;

  open(samples: Float32Array): boolean {
    let sum = 0;
    for (const s of samples) sum += s * s;
    if (Math.sqrt(sum / samples.length) >= OPEN_AT) {
      this.left = HOLD_FRAMES;
      return true;
    }
    this.left -= 1;
    return this.left >= 0;
  }
}
