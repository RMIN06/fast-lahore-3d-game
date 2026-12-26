// The rules of the demo day without a picture: hands that turn, press and pull,
// the way of the judges, and what it was worth.

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Seconds until the judges stand before the table. */
export const TIME = 74;
/** What it costs to touch a wire that is on. */
export const SHOCK = 6;

/** A screw: circles with the mouse, clockwise, until it sits. */
export class Screw {
  static readonly turns = 2.5;
  /** Radians so far. */
  turned = 0;
  private last: number | undefined;
  /** `x` right and `y` up from the screw. Gives the teeth that clicked. */
  drag(x: number, y: number): number {
    // Right on the head there is no direction.
    if (Math.hypot(x, y) < 0.003) return 0;
    const a = Math.atan2(y, x);
    const d = this.last === undefined ? 0 : wrap(a - this.last);
    this.last = a;
    const before = Math.floor(this.turned / TOOTH);
    // Clockwise is a falling angle; the other way it slips a little.
    this.turned = Math.max(0, this.turned + (d < 0 ? -d : -d * 0.25));
    return Math.max(0, Math.floor(this.turned / TOOTH) - before);
  }
  release() {
    this.last = undefined;
  }
  get share() {
    return Math.min(1, this.turned / (Screw.turns * Math.PI * 2));
  }
  get done() {
    return this.share >= 1;
  }
}
const TOOTH = Math.PI / 5;

/** A knob or valve: turn it until the pointer stands on the mark, let go. */
export class Knob {
  /** So near to the mark is right (rad). */
  static readonly near = 0.17;
  private last: number | undefined;
  constructor(
    /** Angle from the mark: 0 is right. */
    public off: number,
  ) {}
  drag(x: number, y: number): number {
    if (Math.hypot(x, y) < 0.003) return 0;
    const a = Math.atan2(y, x);
    const d = this.last === undefined ? 0 : wrap(a - this.last);
    this.last = a;
    this.off = Math.max(-3.1, Math.min(3.1, this.off + d));
    return Math.abs(d);
  }
  get right() {
    return Math.abs(this.off) < Knob.near;
  }
  release(): boolean {
    this.last = undefined;
    return this.right;
  }
}

/** Something that must be pushed in: not too short, not too long. */
export class Push {
  static readonly from = 0.62;
  static readonly to = 0.9;
  value = 0;
  private down = false;
  update(dt: number) {
    if (this.down) this.value = Math.min(1, this.value + dt * 0.95);
    else this.value = Math.max(0, this.value - dt * 2.4);
  }
  press() {
    this.down = true;
  }
  release(): boolean {
    this.down = false;
    return this.value >= Push.from && this.value <= Push.to;
  }
}

/** Tape from one end of a crack to the other; it only grows. */
export class Tape {
  share = 0;
  /** `t`: where the mouse is along the crack, `aside`: beside it (m). */
  drag(t: number, aside: number): boolean {
    if (aside > 0.045 || t > this.share + 0.3 || t <= this.share) return false;
    this.share = Math.min(1, t);
    return true;
  }
  get done() {
    return this.share >= 0.97;
  }
}

/** One stop of the judges; x and z in the frame of your table, −z is the hall. */
export interface Stop {
  x: number;
  z: number;
  /** Where they look. */
  lookX: number;
  lookZ: number;
  /** Seconds when they arrive, and how long they stay. */
  at: number;
  stay: number;
}
/** Far table, the middle of the hall, next table, you: nearer every time. */
export const STOPS: readonly Stop[] = [
  { x: 4, z: -1.5, lookX: 4, lookZ: 0, at: 9, stay: 15 },
  { x: 0.4, z: -5.2, lookX: 0, lookZ: 0, at: 30, stay: 10 },
  { x: -4, z: -1.5, lookX: -4, lookZ: 0, at: 48, stay: 19 },
  { x: 0, z: -1.55, lookX: 0, lookZ: 0, at: 74, stay: 99 },
];
export const DOOR = { x: 7.5, z: -7.5 };

/** On the way to stop `leg` (k 0..1), or standing there (k = 1). */
export function legAt(t: number): { leg: number; k: number; stands: boolean } {
  let left = 0;
  for (let i = 0; i < STOPS.length; i += 1) {
    const s = STOPS[i]!;
    if (t < s.at)
      return {
        leg: i,
        k: Math.max(0, (t - left) / (s.at - left)),
        stands: false,
      };
    left = s.at + s.stay;
    if (t <= left) return { leg: i, k: 1, stands: true };
  }
  return { leg: STOPS.length - 1, k: 1, stands: true };
}

/** Two points for every repaired part, up to two for the answer, one for no spark. */
export const pointsOf = (
  repaired: number,
  answer: number,
  sparks: number,
): number => repaired * 2 + answer + (sparks === 0 ? 1 : 0);
