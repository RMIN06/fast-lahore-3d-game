// A line of a poem as beats: the words between stars are said on the duff.
// Time 0 is the first of the four beats of a line; then the hall has four beats
// to answer. No drawing and no sound in here.

export interface Word {
  text: string;
  /** Letters that carry the beat, from and to. */
  big?: readonly [from: number, to: number];
  /** Number of the beat, or where between two beats the word is said. */
  at: number;
}
export const BEATS = 4;

export function wordsOf(line: string): Word[] {
  let beat = -1;
  const words = line.split(' ').map((token): Word => {
    const from = token.indexOf('*');
    if (from < 0) return { text: token, at: Number.NaN };
    const to = token.indexOf('*', from + 1);
    beat += 1;
    return { text: token.replaceAll('*', ''), big: [from, to - 1], at: beat };
  });
  // Small words lie evenly between the big ones.
  for (let i = 0; i < words.length; i += 1) {
    if (!Number.isNaN(words[i]!.at)) continue;
    let k = i;
    while (words[k] && Number.isNaN(words[k]!.at)) k += 1;
    const before = i ? words[i - 1]!.at : -(k - i + 1) * 0.5,
      after = words[k]?.at ?? before + (k - i + 1) * 0.5;
    for (let n = i; n < k; n += 1)
      words[n]!.at = before + ((after - before) * (n - i + 1)) / (k - i + 1);
    i = k;
  }
  return words;
}

/** So near (s) is on the beat, and so near still counts. */
export const ON = 0.11,
  NEAR = 0.21;
export type Said = 'wait' | 'on' | 'near' | 'missed';

/** Listens to one line. `t` is seconds since its first beat. */
export class Line {
  readonly said: Said[] = Array.from({ length: BEATS }, () => 'wait');
  /** Pressed where nothing was to be said. */
  extra = 0;
  constructor(readonly beat: number) {}

  press(t: number): Said | 'extra' {
    let best = -1,
      least = NEAR;
    for (let i = 0; i < BEATS; i += 1) {
      const off = Math.abs(t - i * this.beat);
      if (this.said[i] === 'wait' && off <= least) [best, least] = [i, off];
    }
    if (best < 0) {
      this.extra += 1;
      return 'extra';
    }
    return (this.said[best] = least <= ON ? 'on' : 'near');
  }
  /** Beats that have gone by without a word; gives how many are new. */
  late(t: number): number {
    let n = 0;
    for (let i = 0; i < BEATS; i += 1)
      if (this.said[i] === 'wait' && t > i * this.beat + NEAR) {
        this.said[i] = 'missed';
        n += 1;
      }
    return n;
  }
  get over(): boolean {
    return this.said.every((s) => s !== 'wait');
  }
  /** 0..1 */
  get worth(): number {
    let sum = 0;
    for (const s of this.said) sum += s === 'on' ? 1 : s === 'near' ? 0.7 : 0;
    return Math.max(0, sum / BEATS - this.extra * 0.12);
  }
}
export type Answer = 'wah' | 'hm' | 'paper';
export const answerTo = (worth: number): Answer =>
  worth >= 0.6 ? 'wah' : worth >= 0.4 ? 'hm' : 'paper';

/** What the hall thinks, 0..1. */
export class Mood {
  now = 0.45;
  wahs = 0;
  row = 0;
  best = 0;
  hits = 0;
  hear(worth: number): Answer {
    const a = answerTo(worth);
    if (a === 'wah') {
      this.wahs += 1;
      this.row += 1;
      this.best = Math.max(this.best, this.row);
      this.now += 0.05 + 0.02 * Math.min(4, this.row);
    } else {
      this.row = 0;
      this.now -= a === 'hm' ? 0.03 : 0.1;
    }
    this.now = Math.max(0.04, Math.min(1, this.now));
    return a;
  }
  hit(): void {
    this.hits += 1;
    this.now = Math.max(0.04, this.now - 0.04);
  }
  get stars(): 1 | 2 | 3 {
    return this.now >= 0.75 ? 3 : this.now >= 0.42 ? 2 : 1;
  }
}

/** Half the width of a head, with the paper (m). */
const HEAD = 0.34;
export interface Ball {
  /** Where it will come down, across the stage. */
  x: number;
  /** A shoe comes low: ducking does not help. */
  low: boolean;
}
export const meets = (b: Ball, x: number, duck: number): boolean =>
  Math.abs(b.x - x) < HEAD && (b.low || duck < 0.55);
