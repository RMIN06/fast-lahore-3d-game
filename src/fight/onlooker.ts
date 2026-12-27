import { Mover } from './mover';
import type { Person } from './rules';

/** The others make room and look on. */
export const LOOKS = 8,
  ROOM = 3;
const WALKS = 1.4;

export class Onlooker extends Mover {
  private leaves = false;

  /** `x`, `z`: the middle of the fight; undefined: it is over. */
  update(
    dt: number,
    plan: Person,
    x: number | undefined,
    z: number | undefined,
  ): void {
    this.begin();
    if (x === undefined || z === undefined || !plan.still || plan.prays)
      this.leaves = true;
    if (this.leaves) {
      this.goHome([...plan.at], plan.sits, dt);
      return;
    }
    const dx = this.x - x!,
      dz = this.z - z!,
      d = Math.hypot(dx, dz) || 1;
    if (d < ROOM) {
      const step = Math.min(WALKS * dt, ROOM + 0.02 - d);
      if (this.shift((dx / d) * step, (dz / d) * step)) {
        this.moved = step;
        this.state = 'walk';
        this.yaw = Math.atan2(-dx, -dz);
        return;
      }
    }
    this.face(x!, z!);
  }
}
