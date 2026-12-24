import type { InputAction, InputState, Look } from '../systems/input-map';

// Two small helpers several mini-games share.

/** Yaw (three.js) that faces from a to b. */
export const yawTo = (a: readonly number[], b: readonly number[]) =>
  Math.atan2(-(b[0]! - a[0]!), -(b[2]! - a[2]!));

/** What a charged shot was at the moment the button was let go. */
export interface Shot extends Look {
  /** 0.15..1 */
  power: number;
  /** Seconds between letting go and the end of this frame. */
  ago: number;
}

/**
 * Hold the primary button to charge (0..1 over `seconds`); release fires.
 *
 * `fire` works with the real moments of the events and is the one to use.
 * `update` counts whole frames; it stays until every game has moved over.
 */
export class Charger {
  private held = 0;
  private holding = false;
  /** Game time before which nothing charges. */
  private from = -Infinity;
  constructor(
    private readonly seconds = 1,
    private readonly action: InputAction = 'primary',
  ) {}

  /** Charging begins now: what was held or let go before does not count. */
  reset(input: InputState): void {
    this.from = input.time;
    this.held = 0;
    this.holding = false;
  }

  /**
   * Call it every frame. Returns the shot when the button was let go, with the
   * view of that moment. While `can` is false the shot waits, up to `keep`
   * seconds: a click just before the ball arrives still kicks.
   */
  fire(input: InputState, can = true, keep = 0): Shot | undefined {
    const { seconds, action } = this;
    this.holding = input.isHeld(action);
    this.held = Math.min(
      seconds,
      input.heldFor(action),
      Math.max(0, input.time - this.from),
    );
    if (!can) return undefined;
    const end = input.released(action, keep);
    if (!end) return undefined;
    const since = input.time - end.ago - this.from;
    if (since <= 0) return undefined;
    const held = Math.min(seconds, end.held, since);
    return {
      power: Math.max(0.15, held / seconds),
      ago: end.ago,
      yaw: end.yaw,
      pitch: end.pitch,
    };
  }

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
