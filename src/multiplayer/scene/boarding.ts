import {
  partsIn,
  partsOut,
  secondsIn,
  secondsOut,
} from '../../driving/approach';
import type { VehicleSpec } from '../../driving/specs';

// Getting in and out of a friend, on the screens of the others. Over the line
// comes only "stands at the door" and then "sits": the movement between them is
// made here.

/** Whoever stood this near to the vehicle has got in on foot; else he sits at once (m). */
export const AT_DOOR = 3;

interface Place {
  x: number;
  y: number;
  z: number;
}
export const atDoor = (foot: Place | undefined, car: Place): foot is Place =>
  foot !== undefined &&
  Math.hypot(foot.x - car.x, foot.z - car.z) < AT_DOOR &&
  Math.abs(foot.y - car.y) < 1.5;

export class Boarding {
  /** 0 stands beside the door, 1 sits. */
  k: number;
  way: 'in' | 'sits' | 'out';

  /** @param onFoot he was seen beside the door. */
  constructor(
    private readonly spec: VehicleSpec,
    onFoot: boolean,
  ) {
    this.k = onFoot ? 0 : 1;
    this.way = onFoot ? 'in' : 'sits';
  }

  /** @param speed of the vehicle: it drives already, so quickly. */
  step(dt: number, speed = 0): void {
    if (this.way === 'in') {
      const quick = Math.abs(speed) > 0.8 ? 3 : 1;
      this.k = Math.min(1, this.k + (dt * quick) / secondsIn(this.spec));
      if (this.k === 1) this.way = 'sits';
    } else if (this.way === 'out')
      this.k = Math.max(0, this.k - dt / secondsOut(this.spec));
  }
  out(): void {
    this.way = 'out';
  }
  /** He stands on his own feet again. */
  get over(): boolean {
    return this.way === 'out' && this.k <= 0;
  }
  /** Door and stand of the driver. */
  get parts(): { door: number; stand: number } {
    if (this.way === 'sits') return { door: 0, stand: 0 };
    return this.way === 'in'
      ? partsIn(this.spec, this.k)
      : partsOut(this.spec, 1 - this.k);
  }
}
