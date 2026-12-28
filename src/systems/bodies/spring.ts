// Soft following without overshoot (critically damped). Exact for any step, so it
// looks the same at 30 and at 144 pictures a second. Pure maths, unit tested.

/** How fast the offset of a spring with this half-life goes (1/s): 4 ln 2 / 2. */
const RATE = 2 * Math.LN2;
export const rateOf = (halfLife: number): number =>
  RATE / Math.max(halfLife, 1e-5);

export class Spring {
  /** Change per second. */
  v = 0;
  constructor(public x = 0) {}

  /** Towards `goal`; half of the way is done in about `halfLife` seconds. */
  to(goal: number, halfLife: number, dt: number): number {
    const y = rateOf(halfLife);
    const off = this.x - goal;
    const j = this.v + off * y;
    const e = Math.exp(-y * dt);
    this.x = goal + e * (off + j * dt);
    this.v = e * (this.v - j * y * dt);
    return this.x;
  }

  set(x: number): void {
    this.x = x;
    this.v = 0;
  }
}

/** Smooth from 0 to 1, still at both ends. */
export const smooth = (t: number): number => {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return x * x * (3 - 2 * x);
};
