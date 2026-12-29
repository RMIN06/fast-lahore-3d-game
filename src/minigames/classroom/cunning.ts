import type { Step } from './mind';
import type { Habits, Tell } from './teachers';

// The teacher's head in "Don't get caught". Other than the simple plan of
// mind.ts it bluffs, looks again, and learns: who always takes the phone out at
// the same moment is waited for. One law holds for all of it, and a test
// watches over it: whatever can see the phone has a sound at least `sign`
// seconds before, and only a sign that is meant has the shoe that turns.

export type Range = readonly [from: number, to: number];
export const within = ([a, b]: Range, random: () => number) =>
  a + (b - a) * random();

/** Why the teacher looks; told to the player afterwards. */
export type Why =
  | 'turn'
  | 'again'
  | 'trap'
  | 'light'
  | 'noise'
  | 'cr'
  | 'call'
  | 'wall'
  | 'question';
export type Move = Step & { why?: Why };

export interface Nature extends Habits {
  /** Shortest and longest sign before what comes by surprise (s). */
  sign: Range;
  /** Chance of a third look after the second. */
  third: number;
  /** Looks at the beginning without any trick. */
  kind: number;
}

/** The least that is always left between a sound and the eyes (s). */
export const FAIR = 0.45;
/** So many times out at the same moment, and it is a habit. */
export const SAME = 3;
/** Moments this close are the same (s). */
const ALIKE = 0.2;

/** Remembers when the phone comes out after the teacher has turned back. */
export class Rhythm {
  private readonly after: number[] = [];

  /** The phone came out so long after the turn. True: this is a habit now. */
  learn(seconds: number): boolean {
    this.after.push(seconds);
    if (this.after.length > SAME) this.after.shift();
    return this.habit !== undefined;
  }
  /** The moment at which the phone always comes out (s). */
  get habit(): number | undefined {
    const { after } = this;
    if (after.length < SAME) return undefined;
    const mean = after.reduce((n, s) => n + s, 0) / after.length;
    return after.every((s) => Math.abs(s - mean) <= ALIKE) ? mean : undefined;
  }
  forget() {
    this.after.length = 0;
  }
}

/** Numbers drawn for every round, used or not: friends keep the same teacher. */
const DRAWS = 20;

export class Cunning {
  private readonly plan: Move[] = [];
  private readonly luck = new Float64Array(DRAWS);
  private drawn = 0;
  /** Looks so far. */
  looks = 0;

  constructor(
    private readonly nature: Nature,
    private readonly random: () => number,
  ) {}

  /**
   * The next thing to do. `progress`: how much of the class is over (0..1);
   * `suspicion`: how much was noticed (0..1). Both make the teacher restless.
   */
  next(progress: number, suspicion = 0): Move {
    if (!this.plan.length) this.round(progress, suspicion);
    return this.plan.shift()!;
  }

  /** Something was noticed: a look, right after its sign. */
  alarm(why: Why) {
    this.plan.length = 0;
    this.looks += 1;
    this.sign(FAIR + 0.1);
    this.plan.push({ do: 'look', seconds: 2.6, quick: true, why });
  }

  /**
   * The teacher has turned to the board, and knows when the phone comes out:
   * the sign falls just after that moment.
   */
  trap(habit: number) {
    this.plan.length = 0;
    this.looks += 1;
    this.plan.push({ do: 'write', seconds: habit + 0.35 });
    this.sign(this.nature.sign[0]);
    this.plan.push({ do: 'look', seconds: 2.2, quick: true, why: 'trap' });
  }

  private one() {
    return this.luck[this.drawn++]!;
  }
  private in([a, b]: Range) {
    return a + (b - a) * this.one();
  }
  private sign(seconds: number, tell: Tell = 'pause', honest = true) {
    this.plan.push({
      do: 'tell',
      tell,
      seconds: Math.max(FAIR, seconds),
      honest,
    });
  }

  /** From writing to being back at the board. */
  private round(progress: number, suspicion: number) {
    const { nature: n, plan, luck } = this;
    for (let i = 0; i < DRAWS; i += 1) luck[i] = this.random();
    this.drawn = 0;
    const k = Math.min(1, Math.max(0, progress));
    const [slow, fast] = n.write;
    const hurry = 1 - 0.22 * suspicion;
    const long =
      hurry *
      this.in([
        slow[0] + (fast[0] - slow[0]) * k,
        slow[1] + (fast[1] - slow[1]) * k,
      ]);
    // Everything is drawn, whether it is used or not.
    const bluff = this.one(),
      bluffTell = this.one(),
      bluffFor = this.in(n.lead),
      rest = 0.35 + 0.35 * this.one(),
      half = this.one(),
      halfSign = this.in(n.sign),
      halfRest = 0.3 + 0.4 * this.one(),
      tell = this.one(),
      lead = this.in(n.lead),
      walk = this.one(),
      look = this.in(n.look),
      again = this.one(),
      gap = this.in([0.7, 2.4]),
      sign2 = this.in(n.sign),
      look2 = this.in(n.look) * 0.65,
      third = this.one(),
      sign3 = this.in(n.sign);
    const say = (u: number) => n.tells[Math.floor(u * n.tells.length)]!;
    const simple = this.looks < n.kind;

    plan.push({ do: 'write', seconds: long });
    if (!simple && bluff < n.bluff) {
      this.sign(bluffFor, say(bluffTell), false);
      plan.push({ do: 'write', seconds: long * rest });
    }
    if (!simple && half < n.half) {
      this.sign(halfSign);
      plan.push({ do: 'half', why: 'turn' });
      plan.push({ do: 'write', seconds: long * halfRest });
    }
    this.sign(lead, say(tell));
    this.looks += 1;
    if (!simple && walk < n.walk) {
      plan.push({ do: 'walk', why: 'turn' });
      return;
    }
    plan.push({ do: 'look', seconds: look, quick: false, why: 'turn' });
    if (simple || again >= n.again + 0.25 * suspicion) return;
    plan.push({ do: 'write', seconds: gap });
    this.sign(sign2);
    plan.push({ do: 'look', seconds: look2, quick: true, why: 'again' });
    if (third >= n.third) return;
    plan.push({ do: 'write', seconds: 0.6 + gap * 0.3 });
    this.sign(sign3);
    plan.push({ do: 'look', seconds: 1.2, quick: true, why: 'again' });
  }
}
