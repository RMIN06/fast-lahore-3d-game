// What the player does on the phone in "Don't get caught": course registration
// closes with the bell, and five courses have to be saved. The bar only moves
// while a thumb is on the screen, and it stops at every notch: there the page
// asks for an arrow, so a held key alone saves nothing. A course that is left
// alone slips back.

export const COURSES = [
  'Operating Systems',
  'Linear Algebra',
  'Databases',
  'Technical Writing',
  'Digital Logic',
] as const;

/** Seconds of holding for one course, without the arrows. */
export const COURSE_SECONDS = [2.3, 2.8, 3.3, 3.8, 4.2] as const;
/** Arrows that each course asks for. */
export const ASKS = [1, 2, 2, 3, 3] as const;
/** The page needs this long to open again, each time the phone comes out (s). */
export const WAKE = 0.4;
/** The page waits this long before it slips back (s), and how fast (share per s). */
const PATIENCE = 2.5,
  SLIP = 0.05;

export const ARROWS = ['up', 'right', 'down', 'left'] as const;
export type Arrow = (typeof ARROWS)[number];
export type PageEvent = 'key' | 'saved' | 'ask' | 'right' | 'wrong';

export class Registration {
  /** Courses that are safe. */
  done = 0;
  /** Of the present course, 0..1. */
  part = 0;
  /** The page waits for this arrow; `left` 1 … 0 of its time. */
  ask: { arrow: Arrow; left: number } | undefined;
  /** Seconds that the page has been open without a break. */
  open = 0;
  /** Notches of the present course that are behind the bar. */
  private passed = 0;
  private away = 0;
  private typed = 0;

  /**
   * `slow`: several who register together have more to type.
   * `answer`: so long the page waits for an arrow (s).
   */
  constructor(
    private readonly slow = 1,
    private readonly answer = 1.5,
    private readonly random: () => number = Math.random,
  ) {}

  get complete(): boolean {
    return this.done >= COURSES.length;
  }
  /** 0..1 of everything. */
  get share(): number {
    return (this.done + this.part) / COURSES.length;
  }
  /** Seconds of holding that are still needed, without the arrows. */
  get left(): number {
    let sum = 0;
    for (let i = this.done; i < COURSES.length; i += 1)
      sum +=
        this.slow * COURSE_SECONDS[i]! * (i === this.done ? 1 - this.part : 1);
    return sum;
  }
  /** Where the bar of a course stops, 0..1. */
  notch(i: number, course = this.done) {
    return (i + 1) / ((ASKS[course] ?? 0) + 1);
  }

  /**
   * One step of time. `arrow`: pressed in this moment. An arrow that is wrong
   * or late throws the bar back to the notch before.
   */
  update(dt: number, holding: boolean, arrow?: Arrow): PageEvent | undefined {
    if (this.complete) return undefined;
    if (!holding) {
      this.open = 0;
      // Nobody has to remember an arrow: a new one comes.
      this.ask = undefined;
      this.away += dt;
      if (this.away > PATIENCE) {
        this.part = Math.max(0, this.part - SLIP * dt);
        while (this.passed && this.part < this.notch(this.passed - 1))
          this.passed -= 1;
      }
      return undefined;
    }
    this.away = 0;
    this.open += dt;
    if (this.open < WAKE) return undefined;
    const { ask } = this;
    if (ask) {
      ask.left -= dt / this.answer;
      if (arrow === ask.arrow) {
        this.ask = undefined;
        this.passed += 1;
        return 'right';
      }
      if (!arrow && ask.left > 0) return undefined;
      this.ask = undefined;
      this.passed = Math.max(0, this.passed - 1);
      this.part = this.passed ? this.notch(this.passed - 1) : 0;
      return 'wrong';
    }
    this.part += dt / (this.slow * COURSE_SECONDS[this.done]!);
    this.typed += dt;
    if (this.part >= 1) {
      this.part = 0;
      this.passed = 0;
      this.done += 1;
      return 'saved';
    }
    if (
      this.passed < ASKS[this.done]! &&
      this.part >= this.notch(this.passed)
    ) {
      this.part = this.notch(this.passed);
      this.ask = {
        arrow: ARROWS[Math.floor(this.random() * ARROWS.length)]!,
        left: 1,
      };
      return 'ask';
    }
    if (this.typed < 0.17) return undefined;
    this.typed = 0;
    return 'key';
  }

  /** A friend has saved up to this course; what was typed counts for the next. */
  skipTo(done: number) {
    const { part } = this;
    this.done = done;
    this.ask = undefined;
    this.passed = 0;
    while (
      this.passed < (ASKS[done] ?? 0) &&
      part > this.notch(this.passed) + 1e-6
    )
      this.passed += 1;
  }

  /** Caught: the open course is gone, and the last one that was safe. */
  lose() {
    this.part = 0;
    this.passed = 0;
    this.ask = undefined;
    this.done = Math.max(0, this.done - 1);
  }
}
