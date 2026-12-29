import type { Why } from './cunning';
import type { Tell } from './teachers';

// Why somebody was caught in "Don't get caught", in plain words: what was
// heard, when the hand let go, and what had been noticed before. Every catch
// must be readable afterwards as the player's own fault.

export type Source = 'eyes' | 'light' | 'noise' | 'cr' | 'friend';
export type Sound = Tell | 'lamp';

const HEARD: Record<Sound, string> = {
  cough: 'The cough came',
  pause: 'The marker stopped',
  cap: 'The marker clicked shut',
  watch: 'The marker stopped',
  lamp: 'The lamp flickered',
};
const BEFORE: Record<Exclude<Source, 'eyes'>, string> = {
  light: 'the light of the phone',
  noise: 'a wrong arrow',
  cr: 'the CR',
  friend: 'a friend who was caught',
};
const s = (seconds: number) => `${Math.max(0.1, seconds).toFixed(1)} s`;

export interface Report {
  /** One line for the result. */
  short: string;
  lines: string[];
  hint: string;
}

export class Blame {
  /** Seconds of the lesson; the other times are in the same clock. */
  now = 0;
  private signAt = -Infinity;
  private sound: Sound = 'pause';
  private lookAt = -Infinity;
  private why: Why | 'half' | 'walk' = 'turn';
  private outAt = -Infinity;
  private goneAt = -Infinity;
  private readonly noticed: Record<Source, number> = {
    eyes: 0,
    light: 0,
    noise: 0,
    cr: 0,
    friend: 0,
  };

  /** A sound before a look. */
  sign(sound: Sound) {
    this.signAt = this.now;
    this.sound = sound;
  }
  look(why: Why | 'half' | 'walk') {
    this.lookAt = this.now;
    this.why = why;
  }
  hand(out: boolean) {
    if (out) this.outAt = this.now;
    else this.goneAt = this.now;
  }
  /** Suspicion that came from here. */
  add(source: Source, amount: number) {
    this.noticed[source] += amount;
  }
  /** Suspicion has fallen: what is old counts less. */
  fade(share: number) {
    for (const k of Object.keys(this.noticed) as Source[])
      this.noticed[k] *= share;
  }

  report(who: string): Report {
    const { now, signAt, lookAt, outAt, goneAt, why } = this;
    const holding = outAt > goneAt;
    const early = holding && outAt > signAt + 0.05;
    const lines: string[] = [];
    let short: string, hint: string;
    if (early && why === 'walk') {
      short = `${who} was still between the rows`;
      lines.push(
        `You took the phone out ${s(now - outAt)} before, and ${who} was still among you.`,
      );
      hint = 'The walk is over when you hear the marker again.';
    } else if (early && why === 'wall') {
      short = `${who} stood at the wall`;
      lines.push(
        `You took the phone out ${s(now - outAt)} before, but nobody was writing at the board.`,
      );
      hint = 'After the lamp flickers, wait until the marker writes again.';
    } else if (early) {
      short = `${who} had not turned away yet`;
      lines.push(
        `You took the phone out ${s(now - outAt)} before. ${who} was still looking.`,
      );
      hint = 'Wait until the marker writes again.';
    } else {
      short =
        why === 'light'
          ? `${who} saw the light of your phone`
          : why === 'noise'
            ? `${who} heard the wrong key`
            : why === 'cr'
              ? 'The CR told on you'
              : why === 'call'
                ? 'The whole class heard your phone ring'
                : why === 'trap'
                  ? `${who} had learned your rhythm`
                  : why === 'again'
                    ? `${who} looked twice`
                    : why === 'walk'
                      ? `${who} walked between the rows`
                      : why === 'wall'
                        ? `${who} stood at the wall`
                        : `${who} turned round`;
      lines.push(
        `${HEARD[this.sound]} ${s(now - signAt)} before you were seen.`,
        holding
          ? 'You never let go of the phone.'
          : `You let go ${s(goneAt - signAt)} after the sound. That was too late.`,
      );
      hint =
        why === 'light'
          ? 'Hide the phone when somebody whispers: the light goes in two seconds.'
          : why === 'noise'
            ? 'Two wrong arrows close together are heard at the board.'
            : why === 'cr'
              ? 'A chair creaks before the CR turns round.'
              : why === 'call'
                ? 'Press E before it has rung for three seconds.'
                : why === 'trap'
                  ? 'You always came out at the same moment. Change it.'
                  : why === 'again'
                    ? 'After a look, listen for the second one.'
                    : why === 'wall'
                      ? 'When the lamp flickers, let go at once.'
                      : 'Let go at the first sound. A shoe that turns never lies.';
    }
    if (now - lookAt < 60) {
      const before = (Object.keys(BEFORE) as (keyof typeof BEFORE)[])
        // What the title says already is not said twice.
        .filter((k) => k !== why && this.noticed[k] > 0.12)
        .sort((a, b) => this.noticed[b] - this.noticed[a])
        .map((k) => BEFORE[k]);
      if (before.length)
        lines.push(`Suspicious before that: ${before.join(', ')}.`);
    }
    return { short, lines, hint };
  }
}
