import type { WorldHud } from '../../types';

/**
 * Four small jobs at the breaker boxes of "Campus after dark". Number keys
 * choose, E presses the big switch. Pure rules, a seeded `random` decides the
 * numbers. Nothing here is a lesson for real electricity: the box says so too.
 */
export type Panel = NonNullable<WorldHud['panel']>;
export type Answer = 'good' | 'bad' | 'done' | undefined;
export interface Puzzle {
  view(): Panel;
  /** Number key, from 0. */
  choose(i: number): Answer;
  /** The E key. */
  press(): Answer;
  /** Returns what happened by itself: a lamp of the memory game lights up. */
  update(dt: number): 'blink' | undefined;
  /** Keys that solve it from here (for tests). */
  solution(): number[];
}
export const PUZZLES = ['loads', 'fuses', 'needle', 'memory'] as const;
export type PuzzleId = (typeof PUZZLES)[number];

const FOOT = 'Number keys: choose · walk away to close';

function shuffle<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Switch on from the smallest load to the biggest. */
class Loads implements Puzzle {
  private readonly loads: { name: string; watts: number }[];
  private readonly on = new Set<number>();
  private wrong = -1;
  constructor(random: () => number) {
    const watts = shuffle([200, 450, 700, 900, 1200, 1600, 2100], random).slice(
      0,
      4,
    );
    this.loads = shuffle(
      ['Path lamps', 'Hall lights', 'Ceiling fans', 'Water cooler'],
      random,
    ).map((name, i) => ({ name, watts: watts[i]! }));
  }
  private next() {
    let best = -1;
    this.loads.forEach((l, i) => {
      if (!this.on.has(i) && (best < 0 || l.watts < this.loads[best]!.watts))
        best = i;
    });
    return best;
  }
  choose(i: number): Answer {
    if (i >= this.loads.length || this.on.has(i)) return undefined;
    if (i !== this.next()) {
      this.on.clear();
      this.wrong = i;
      return 'bad';
    }
    this.wrong = -1;
    this.on.add(i);
    return this.on.size === this.loads.length ? 'done' : 'good';
  }
  press(): Answer {
    return undefined;
  }
  update() {
    return undefined;
  }
  solution() {
    return this.loads
      .map((l, i) => ({ i, w: l.watts }))
      .filter(({ i }) => !this.on.has(i))
      .sort((a, b) => a.w - b.w)
      .map(({ i }) => i);
  }
  view(): Panel {
    return {
      title: 'Breaker 1 · Loads',
      text: 'Too much at once and it trips again.\nSwitch on from the smallest load to the biggest.',
      options: this.loads.map((l, i) => ({
        label: `${l.name} · ${l.watts} W`,
        ...(this.on.has(i)
          ? { state: 'on' as const }
          : this.wrong === i
            ? { state: 'bad' as const }
            : {}),
      })),
      foot: FOOT,
    };
  }
}

const FUSES = [5, 10, 16, 25, 32] as const;
/** Three empty holders: the smallest fuse that still holds. */
class Fuses implements Puzzle {
  private readonly needs: { name: string; amps: number }[];
  private at = 0;
  private wrong = -1;
  constructor(random: () => number) {
    const names = shuffle(
      ['Reading room', 'Computer lab', 'Corridor', 'Stairs', 'Office'],
      random,
    );
    this.needs = shuffle([0, 1, 2, 3, 4], random)
      .slice(0, 3)
      .map((f, i) => ({
        name: names[i]!,
        // Between the fuse below and this one, never on the edge.
        amps: FUSES[f]! - 1 - Math.floor(random() * 3),
      }));
  }
  private right() {
    return FUSES.findIndex((f) => f >= this.needs[this.at]!.amps);
  }
  choose(i: number): Answer {
    if (i >= FUSES.length) return undefined;
    if (i !== this.right()) {
      this.wrong = i;
      return 'bad';
    }
    this.wrong = -1;
    this.at += 1;
    return this.at === this.needs.length ? 'done' : 'good';
  }
  press(): Answer {
    return undefined;
  }
  update() {
    return undefined;
  }
  solution() {
    return this.needs
      .slice(this.at)
      .map(({ amps }) => FUSES.findIndex((f) => f >= amps));
  }
  view(): Panel {
    const need = this.needs[Math.min(this.at, this.needs.length - 1)]!;
    return {
      title: `Breaker 2 · Fuses ${Math.min(this.at + 1, 3)} of 3`,
      text: `${need.name} draws ${need.amps} A.\nTake the smallest fuse that can carry it.`,
      options: FUSES.map((f, i) => ({
        label: `${f} A`,
        ...(this.wrong === i ? { state: 'bad' as const } : {}),
      })),
      foot: FOOT,
    };
  }
}

/** Stop the needle in the green part, three times. */
class Needle implements Puzzle {
  private t = 0;
  private hits = 0;
  private from = 0.4;
  private wide = 0.24;
  constructor(private readonly random: () => number) {
    this.next();
  }
  private next() {
    this.wide = [0.24, 0.18, 0.14][this.hits] ?? 0.14;
    this.from = 0.08 + this.random() * (0.84 - this.wide);
  }
  private at() {
    // Back and forth, a little faster each time.
    const k = (this.t * (0.42 + 0.1 * this.hits)) % 2;
    const x = k < 1 ? k : 2 - k;
    return 0.5 - 0.5 * Math.cos(Math.PI * x);
  }
  choose(): Answer {
    return undefined;
  }
  press(): Answer {
    const at = this.at();
    if (at < this.from || at > this.from + this.wide) {
      this.hits = 0;
      this.next();
      return 'bad';
    }
    this.hits += 1;
    if (this.hits === 3) return 'done';
    this.next();
    return 'good';
  }
  update(dt: number) {
    this.t += dt;
    return undefined;
  }
  solution() {
    const at = this.at();
    return at > this.from + 0.02 && at < this.from + this.wide - 0.02
      ? [0]
      : [];
  }
  view(): Panel {
    return {
      title: `Breaker 3 · Voltage ${Math.min(this.hits + 1, 3)} of 3`,
      text: 'The voltage swings. Press when the needle is in the green.',
      options: [],
      needle: { at: this.at(), from: this.from, to: this.from + this.wide },
      foot: 'E: press now · walk away to close',
    };
  }
}

const SHOW_S = 0.55,
  GAP_S = 0.22;
/** Lamps blink in a row; repeat it. */
class Memory implements Puzzle {
  private readonly row: number[];
  private long = 3;
  private typed = 0;
  private clock = -0.8;
  private lit = -1;
  private wrong = -1;
  private pressed = 0;
  constructor(random: () => number) {
    this.row = [];
    while (this.row.length < 5) {
      const n = Math.floor(random() * 4);
      if (n !== this.row.at(-1)) this.row.push(n);
    }
  }
  private get showing() {
    return this.clock < this.long * (SHOW_S + GAP_S);
  }
  private again() {
    this.typed = 0;
    this.clock = -0.9;
    this.lit = -1;
  }
  choose(i: number): Answer {
    if (this.showing || i > 3) return undefined;
    this.lit = i;
    this.pressed = 0.25;
    if (i !== this.row[this.typed]) {
      this.wrong = i;
      this.again();
      return 'bad';
    }
    this.wrong = -1;
    this.typed += 1;
    if (this.typed < this.long) return 'good';
    if (this.long === this.row.length) return 'done';
    this.long += 1;
    this.again();
    return 'good';
  }
  press(): Answer {
    if (!this.showing) this.again();
    return undefined;
  }
  update(dt: number): 'blink' | undefined {
    this.clock += dt;
    this.pressed -= dt;
    if (!this.showing) {
      if (this.pressed <= 0) this.lit = -1;
      return undefined;
    }
    const before = this.lit;
    const step = Math.floor(this.clock / (SHOW_S + GAP_S));
    const on = this.clock >= 0 && this.clock % (SHOW_S + GAP_S) < SHOW_S;
    this.lit = on ? this.row[step]! : -1;
    if (on) this.wrong = -1;
    return this.lit >= 0 && this.lit !== before ? 'blink' : undefined;
  }
  solution() {
    return this.showing ? [] : this.row.slice(this.typed, this.long);
  }
  view(): Panel {
    return {
      title: `Breaker 4 · Memory ${this.long - 2} of 3`,
      text: this.showing
        ? 'Watch the lamps …'
        : `Now you: the same ${this.long} lamps in the same order.`,
      options: ['Red', 'Yellow', 'Blue', 'Green'].map((label, i) => ({
        label,
        ...(this.lit === i
          ? { state: 'lit' as const }
          : this.wrong === i
            ? { state: 'bad' as const }
            : {}),
      })),
      foot: 'Number keys: lamps · E: show again · walk away to close',
    };
  }
}

export function newPuzzle(id: PuzzleId, random: () => number): Puzzle {
  if (id === 'loads') return new Loads(random);
  if (id === 'fuses') return new Fuses(random);
  if (id === 'needle') return new Needle(random);
  return new Memory(random);
}

/** Three stars: quick, with at most two sparks. */
export const starsOf = (seconds: number, mistakes: number): 1 | 2 | 3 =>
  seconds <= 300 && mistakes <= 2 ? 3 : seconds <= 480 && mistakes <= 6 ? 2 : 1;
