/**
 * The work at the switch boxes of "Campus after dark": torn cables that go back
 * into the clamp of their own colour, burnt fuses, a heavy lever, the cord of a
 * generator. Pure rules; what the hands do with them is drawn elsewhere.
 * Nothing here is a lesson for real electricity: the box says so too.
 */

export const COLOURS = ['red', 'yellow', 'blue', 'green'] as const;
export type Colour = (typeof COLOURS)[number];
export type Did = 'good' | 'bad' | undefined;

const shuffled = <T>(list: readonly T[], random: () => number): T[] => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.min(i, Math.floor(random() * (i + 1)));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
};

/** Loose ends below, clamps above, both in another order. */
export class Cables {
  readonly ends: readonly Colour[];
  readonly clamps: readonly Colour[];
  /** Clamp of each end that is in. */
  readonly in: (number | undefined)[];
  hand: number | undefined;

  constructor(n: number, random: () => number) {
    const all = COLOURS.slice(0, n);
    this.ends = shuffled(all, random);
    let clamps = shuffled(all, random);
    // At least one cable has to cross another.
    if (clamps.every((c, i) => c === this.ends[i]))
      clamps = [...clamps.slice(1), clamps[0]!];
    this.clamps = clamps;
    this.in = all.map(() => undefined);
  }
  get left() {
    return this.in.filter((c) => c === undefined).length;
  }
  get done() {
    return this.left === 0;
  }
  used(clamp: number) {
    return this.in.includes(clamp);
  }
  take(end: number): boolean {
    if (this.hand !== undefined || this.in[end] !== undefined) return false;
    if (end < 0 || end >= this.ends.length) return false;
    this.hand = end;
    return true;
  }
  drop() {
    this.hand = undefined;
  }
  /** Wrong colour: a spark, and the cable jumps out of the hand. */
  put(clamp: number): Did {
    const end = this.hand;
    if (end === undefined || this.used(clamp) || !this.clamps[clamp])
      return undefined;
    this.hand = undefined;
    if (this.ends[end] !== this.clamps[clamp]) return 'bad';
    this.in[end] = clamp;
    return 'good';
  }
  /** What to do next: an end to take, or the clamp for the one in the hand. */
  next(): { end?: number; clamp?: number } {
    if (this.hand !== undefined)
      return { clamp: this.clamps.indexOf(this.ends[this.hand]!) };
    const end = this.in.indexOf(undefined);
    return end < 0 ? {} : { end };
  }
}

/** Four fuse holders, some burnt black; new fuses lie below. */
export class Fuses {
  readonly holders: ('good' | 'burnt' | 'empty')[];
  /** Fuse in the hand. */
  hand: 'burnt' | 'new' | undefined;
  /** New ones still in the tray. */
  tray: number;

  constructor(random: () => number, n = 4, burnt = 3) {
    const which = new Set(
      shuffled(
        Array.from({ length: n }, (_, i) => i),
        random,
      ).slice(0, burnt),
    );
    this.holders = Array.from({ length: n }, (_, i) =>
      which.has(i) ? 'burnt' : 'good',
    );
    this.tray = burnt;
  }
  get left() {
    return this.holders.filter((h) => h !== 'good').length;
  }
  get done() {
    return this.left === 0 && !this.hand;
  }
  /** A holder is touched: takes a burnt fuse out or puts a new one in. */
  touch(i: number): Did {
    const now = this.holders[i];
    if (!now) return undefined;
    if (!this.hand) {
      if (now === 'burnt') {
        this.holders[i] = 'empty';
        this.hand = 'burnt';
        return 'good';
      }
      // A good one stays where it is: it tickles.
      return now === 'good' ? 'bad' : undefined;
    }
    if (this.hand === 'new' && now === 'empty') {
      this.holders[i] = 'good';
      this.hand = undefined;
      return 'good';
    }
    return undefined;
  }
  /** The tray: a burnt fuse goes away, a new one comes. */
  reach(): Did {
    if (this.hand === 'burnt') {
      this.hand = undefined;
      return 'good';
    }
    if (!this.hand && this.tray > 0 && this.holders.includes('empty')) {
      this.hand = 'new';
      this.tray -= 1;
      return 'good';
    }
    return undefined;
  }
  drop() {
    if (this.hand === 'new') this.tray += 1;
    this.hand = undefined;
  }
  /** What to touch next: a holder, or -1 for the tray. */
  next(): number {
    if (this.hand === 'burnt') return -1;
    if (this.hand === 'new') return this.holders.indexOf('empty');
    if (this.holders.includes('empty')) return -1;
    return this.holders.indexOf('burnt');
  }
}

/** Rusty and heavy: it moves while one pulls and creeps back when one stops. */
export class Lever {
  /** 0 up and off .. 1 home. */
  p = 0;
  home = false;
  /** 0..1: how hard it is right now. */
  load = 0;
  constructor(private readonly weight = 1) {}
  /** @returns true at the moment it falls home. */
  update(dt: number, pulls: boolean): boolean {
    if (this.home) return false;
    if (!pulls) {
      this.load = 0;
      this.p = Math.max(0, this.p - dt * 0.45);
      return false;
    }
    // Rust holds it in the middle; behind that it goes by itself.
    const stuck = Math.exp(-(((this.p - 0.42) / 0.16) ** 2));
    this.load = 0.35 + 0.65 * stuck;
    this.p +=
      (dt * (0.62 - 0.44 * stuck + (this.p > 0.7 ? 1.4 : 0))) / this.weight;
    if (this.p < 0.97) return false;
    this.p = 1;
    this.home = true;
    this.load = 0;
    return true;
  }
}

export type Kicked = 'pull' | 'cough' | 'start' | 'weak' | undefined;
/** Pulls that bring the wheel up to speed. */
const EACH = 0.36;
/** The generator: pull the cord right out, let it run back, pull again. */
export class Cord {
  /** How far out it is, 0..1. */
  p = 0;
  /** How fast the wheel turns; at 1 it runs. */
  wheel = 0;
  runs = false;
  pulls = 0;
  private full = false;
  private armed = true;
  /** `each`: how much one pull brings; several who pull need more pulls. */
  constructor(private readonly each = EACH) {}
  /** A pull, your own or a friend's. */
  kick(): Kicked {
    this.pulls += 1;
    this.wheel += this.each;
    if (this.wheel >= 1) {
      this.wheel = 1;
      this.runs = true;
      return 'start';
    }
    return this.pulls > 1 ? 'cough' : 'pull';
  }
  update(dt: number, pulls: boolean): Kicked {
    if (this.runs) {
      this.p = Math.max(0, this.p - dt * 2.4);
      return undefined;
    }
    this.wheel = Math.max(0, this.wheel - dt * 0.05);
    if (!pulls) {
      this.p = Math.max(0, this.p - dt * 2.4);
      // Only a cord that has run back catches the wheel again.
      if (this.p < 0.12) {
        this.armed = true;
        this.full = false;
      }
      return undefined;
    }
    const before = this.p;
    this.p = Math.min(1, this.p + dt * 2.7);
    if (this.p < 1 || this.full) return undefined;
    this.full = true;
    if (!this.armed || before === 1) return 'weak';
    this.armed = false;
    return this.kick();
  }
}

/** Three stars: quick, with at most two sparks. */
export const starsOf = (seconds: number, sparks: number): 1 | 2 | 3 =>
  seconds <= 330 && sparks <= 2 ? 3 : seconds <= 540 && sparks <= 6 ? 2 : 1;
