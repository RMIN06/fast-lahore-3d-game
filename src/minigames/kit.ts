// Two small helpers several mini-games share.

/** Yaw (three.js) that faces from a to b. */
export const yawTo = (a: readonly number[], b: readonly number[]) =>
  Math.atan2(-(b[0]! - a[0]!), -(b[2]! - a[2]!));

/** Hold the primary button to charge (0..1 over `seconds`); release fires. */
export class Charger {
  private held = 0;
  private holding = false;
  constructor(private readonly seconds = 1) {}
  /** Returns the charge when released this frame. */
  update(dt: number, down: boolean): number | undefined {
    if (down) {
      this.holding = true;
      this.held = Math.min(this.seconds, this.held + dt);
      return undefined;
    }
    if (!this.holding) return undefined;
    const value = Math.max(0.15, this.held / this.seconds);
    this.holding = false;
    this.held = 0;
    return value;
  }
  get value() {
    return this.holding ? this.held / this.seconds : 0;
  }
}
