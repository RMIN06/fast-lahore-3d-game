import type { Fact } from './data';

// The rules of the exam week without a picture: the clock of the night, tired
// eyes, what one still knows in the morning, and the marks.

/** The night in the library: from nine in the evening to six in the morning. */
export const NIGHT = { from: 21, hours: 9 };
/** Real seconds of one hour of the night. */
export const HOUR = 6.4;
export const GLASSES = 3;

export const clockText = (hour: number): string => {
  const h = Math.floor(hour) % 24,
    m = Math.floor((hour % 1) * 60);
  return `${String(h).padStart(2, '0')}:${String(m - (m % 5)).padStart(2, '0')}`;
};

/** Eyes that want to close. */
export class Drowsy {
  /** 0 wide awake … 1 asleep. */
  value = 0;
  /** How strongly they close (1/s); chai makes it less for a while. */
  private calm = 0;

  /** True at the moment when one falls asleep. */
  update(dt: number, tired: number): boolean {
    this.calm = Math.max(0, this.calm - dt);
    const pull = (0.045 + 0.15 * tired) * (this.calm > 0 ? 0.25 : 1);
    // The heavier the lids, the faster they come down.
    this.value += dt * pull * (0.7 + this.value * 1.3);
    if (this.value < 1) return false;
    this.value = 1;
    return true;
  }
  /** The eyes are closing: now the head can go up. */
  get sleepy(): boolean {
    return this.value >= 0.4;
  }
  /** Head up! Counts only when the eyes are closing. */
  jerk(): boolean {
    if (!this.sleepy) return false;
    this.value = Math.max(0.08, this.value - 0.6);
    return true;
  }
  chai() {
    this.value = 0;
    this.calm = 11;
  }
  /** How far the lids are down, 0..1. */
  get lids(): number {
    const v = Math.max(0, (this.value - 0.34) / 0.66);
    return v * v * (3 - 2 * v);
  }
}

export interface Night {
  /** Numbers of the facts that were read. */
  read: number[];
  glasses: number;
  /** Hours of sleep, and how good it was (0..1). */
  slept: number;
  deep: number;
}

/** 0 falls asleep over the paper … 1 fresh. */
export const energyOf = ({ slept, deep, glasses }: Night): number =>
  Math.min(1, 0.12 + (slept / 5) * (0.55 + 0.45 * deep) + glasses * 0.05);
/** 0 calm … 1: the pen dances. */
export const shakeOf = ({ glasses }: Night): number =>
  Math.max(0, glasses - 1) / (GLASSES - 1);

/**
 * Three questions of the six facts. Every second person has bad luck: one of
 * them is always something that was not read, if there is any.
 */
export function questionsOf(
  facts: readonly Fact[],
  read: readonly number[],
  random: () => number,
): number[] {
  const mix = (list: number[]) => {
    for (let i = list.length - 1; i > 0; i -= 1) {
      const k = Math.floor(random() * (i + 1));
      [list[i], list[k]] = [list[k]!, list[i]!];
    }
    return list;
  };
  const all = facts.map((_, i) => i);
  const known = mix(all.filter((i) => read.includes(i))),
    open = mix(all.filter((i) => !read.includes(i)));
  const asked = known.slice(0, open.length ? 2 : 3);
  while (asked.length < 3) asked.push((open.shift() ?? known[asked.length])!);
  return mix(asked);
}

export interface Answer {
  /** Undefined: nothing was written. */
  right: boolean | undefined;
  /** 0..1 of the word that is on the paper. */
  done: number;
  neat: number;
}
/** Out of ten: three for each answer, one for the handwriting. */
export function markOf(answers: readonly Answer[]): number {
  let mark = 0,
    neat = 0,
    n = 0;
  for (const a of answers) {
    if (a.right && a.done > 0.6) mark += a.done >= 0.99 ? 3 : 2;
    if (a.done > 0.5) {
      neat += a.neat;
      n += 1;
    }
  }
  return mark + (n === 3 && neat / n > 0.45 ? 1 : 0);
}

/** Seconds of the exam; whoever comes late has less. */
export const EXAM = 44;
export const LATE = 9;

/** The hall door: open (1) until one is near, then it closes. */
export function doorOpen(left: number, inTime: number): number {
  // `left`: metres to the door; it is just open enough for a good runner.
  if (left > 16) return 1;
  const gap = 0.24 + 0.5 * inTime;
  return Math.max(0.12, gap + (1 - gap) * Math.max(0, (left - 4) / 12));
}
