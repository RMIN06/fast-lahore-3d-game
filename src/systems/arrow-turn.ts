// Turning with the arrow keys (setting "Arrow keys turn"): a steady speed that
// starts and stops softly. The angle is worked out exactly from the time that
// passed, so it is the same at 30 and at 144 frames a second.

/** Full turning speed (rad/s): half way round in about a second and a half. */
export const TURN_SPEED = 2.1;
/** How quickly the speed follows the key (1/s). */
const EASE = 14;
/** Below this speed (rad/s) the turn is over. */
const STOPPED = 0.01;

export class ArrowTurn {
  private rate = 0;

  /** True until the turn has come to rest. */
  get turning(): boolean {
    return this.rate !== 0;
  }

  /**
   * How far to turn in the next `dt` seconds.
   * @param direction +1 left, -1 right, 0 no key.
   */
  step(direction: number, dt: number): number {
    const goal = direction * TURN_SPEED;
    const off = this.rate - goal;
    const left = Math.exp(-EASE * dt);
    this.rate = goal + off * left;
    if (goal === 0 && Math.abs(this.rate) < STOPPED) this.rate = 0;
    return goal * dt + (off * (1 - left)) / EASE;
  }

  stop(): void {
    this.rate = 0;
  }
}
