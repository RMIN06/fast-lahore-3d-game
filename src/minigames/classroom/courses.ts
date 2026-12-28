// What the player does on the phone in "Don't get caught": course registration
// closes with the bell, and five courses have to be saved. The bar only moves
// while a thumb is on the screen; a course that is left alone slips back.

export const COURSES = [
  'Operating Systems',
  'Linear Algebra',
  'Databases',
  'Technical Writing',
  'Digital Logic',
] as const;

/** Seconds of holding for one course. */
export const COURSE_SECONDS = [5, 5.6, 6.2, 6.8, 7.4] as const;
/** The page waits this long before it slips back (s), and how fast (share per s). */
const PATIENCE = 2.5,
  SLIP = 0.05;

export class Registration {
  /** Courses that are safe. */
  done = 0;
  /** Of the present course, 0..1. */
  part = 0;
  private away = 0;
  private typed = 0;

  /** `slow`: several who register together have more to type. */
  constructor(private readonly slow = 1) {}

  get complete(): boolean {
    return this.done >= COURSES.length;
  }
  /** 0..1 of everything. */
  get share(): number {
    return (this.done + this.part) / COURSES.length;
  }
  /** Seconds of holding that are still needed. */
  get left(): number {
    let sum = 0;
    for (let i = this.done; i < COURSES.length; i += 1)
      sum +=
        this.slow * COURSE_SECONDS[i]! * (i === this.done ? 1 - this.part : 1);
    return sum;
  }

  /** One step of time; 'saved' at the moment a course is safe. */
  update(dt: number, holding: boolean): 'key' | 'saved' | undefined {
    if (this.complete) return undefined;
    if (!holding) {
      this.away += dt;
      if (this.away > PATIENCE) this.part = Math.max(0, this.part - SLIP * dt);
      return undefined;
    }
    this.away = 0;
    this.part += dt / (this.slow * COURSE_SECONDS[this.done]!);
    this.typed += dt;
    if (this.part >= 1) {
      this.part = 0;
      this.done += 1;
      return 'saved';
    }
    if (this.typed < 0.17) return undefined;
    this.typed = 0;
    return 'key';
  }

  /** Caught: the open course is gone, and the last one that was safe. */
  lose() {
    this.part = 0;
    this.done = Math.max(0, this.done - 1);
  }
}
