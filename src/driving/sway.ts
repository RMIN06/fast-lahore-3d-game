// What a ride does to the eyes: the weight of the camera behind the car and of
// the head inside it. Plain numbers, no three.js: camera.ts puts them to use.

const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const clamp = (v: number, most: number) => Math.min(most, Math.max(-most, v));

/** What it needs of a vehicle (motion.ts). */
export interface Moves {
  yaw: number;
  /** Turning (rad/s, left is positive). */
  spin: number;
  /** Speed along the nose (m/s). */
  ahead: number;
  heave: number;
  reversing: boolean;
}

/** So long it must go backwards before one looks back (s), and this fast (m/s). */
const BACK_AFTER = 0.45,
  BACK_FROM = 0.5;

export class Sway {
  /** Speeding up (m/s²) and the pull to the left in a curve (m/s²), as the body feels them. */
  push = 0;
  pull = 0;
  /** Where the view goes before the nose: into the curve (rad, left is positive). */
  into = 0;
  /** Up and down of the eyes after bumps (m), and the nod that comes with it (rad). */
  bob = 0;
  nod = 0;
  /** 0..1: one looks back, because it goes backwards. */
  back = 0;
  private lag = 0;
  private lead = 0;
  private bobV = 0;
  private nodV = 0;
  private last = 0;
  private lastYaw = 0;
  private backFor = 0;

  begin(m: Moves): void {
    this.push = this.pull = this.into = this.bob = this.nod = this.back = 0;
    this.lag = this.lead = this.bobV = this.nodV = this.backFor = 0;
    this.last = m.ahead;
    this.lastYaw = m.yaw;
  }

  /** A wheel has hit something: `power` in m/s. */
  kick(power: number): void {
    const p = Math.min(1.6, power);
    this.bobV += 0.42 * p;
    this.nodV -= 0.2 * p;
  }

  /** @param calm the player wants no shaking. */
  step(m: Moves, dt: number, calm = false): void {
    if (dt <= 0) return;
    const push = clamp((m.ahead - this.last) / dt, 14);
    this.last = m.ahead;
    this.push += (push - this.push) * ease(5, dt);
    this.pull += (clamp(m.spin * m.ahead, 12) - this.pull) * ease(6, dt);

    // The camera is heavy: it comes a moment late, and then looks on into the curve.
    let turned = m.yaw - this.lastYaw;
    turned = Math.atan2(Math.sin(turned), Math.cos(turned));
    this.lastYaw = m.yaw;
    // Put somewhere else at once: nothing to be late for.
    if (Math.abs(turned) < 0.5) this.lag += turned * 0.6;
    this.lag = clamp(this.lag * Math.exp(-3.6 * dt), 0.24);
    const fast = Math.min(1, Math.max(0, m.ahead - 1.5) / 5);
    this.lead += (clamp(m.spin * 0.34, 0.3) * fast - this.lead) * ease(2.4, dt);
    this.into = this.lead - this.lag;

    const n = Math.min(4, Math.ceil(dt / 0.012));
    const s = dt / n;
    for (let i = 0; i < n; i += 1) {
      this.bobV += (-210 * this.bob - 13 * this.bobV) * s;
      this.bob += this.bobV * s;
      this.nodV += (-170 * this.nod - 12 * this.nodV) * s;
      this.nod += this.nodV * s;
    }
    this.bob = clamp(this.bob, 0.06);
    this.nod = clamp(this.nod, 0.03);
    if (calm) this.bob = this.nod = this.bobV = this.nodV = 0;

    this.backFor =
      m.reversing && m.ahead < -BACK_FROM
        ? this.backFor + dt
        : m.ahead > 0.2
          ? 0
          : Math.max(0, this.backFor - dt * 0.7);
    const want = this.backFor > BACK_AFTER ? 1 : 0;
    this.backFor = Math.min(this.backFor, BACK_AFTER + 0.8);
    this.back += (want - this.back) * ease(want ? 4.5 : 6, dt);
  }
}
