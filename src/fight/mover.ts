import type { ActName } from '../realism/acts';
import type { AnimState } from '../systems/character';
import type { Vec3 } from '../systems/npc';
import type { Bout } from './hook';
import type { Blow } from './rules';
import { yawTo } from './rules';

// Somebody who leaves the plan of the day for a while and walks back to it. The
// plan itself is never changed: what comes out is the way from it (`Bout`).

/** What is around a fight. */
export interface Ring {
  /** Can somebody go from there to here? No walls, no empty air. */
  free(x: number, y: number, z: number, fromX: number, fromZ: number): boolean;
  /** Height of the walking map here. */
  height(x: number, y: number, z: number): number;
  way(from: Vec3, to: Vec3): readonly Vec3[] | undefined;
  /** Is this place in the picture? */
  seen(x: number, y: number, z: number): boolean;
  /** A blow of the opponent reaches the player. */
  strike(blow: Blow, x: number, z: number): void;
  sound(name: string, x: number, y: number, z: number, gain?: number): void;
}

const smooth = (t: number) => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};
/** One step back, as the clips StepBack and Stagger have it: seconds. */
export const STEP = { whole: 0.6, from: 0.08, to: 0.48, way: 0.55 };
export const stepShare = (t: number): number =>
  smooth((t - STEP.from) / (STEP.to - STEP.from));

const WALK = 1.5,
  HURRY = 3.2;
/** Longer ways home follow the walking map. */
const LONG = 2.5;
const LOOK_AGAIN = 1;

export class Mover {
  yaw: number;
  moved = 0;
  state: AnimState = 'idle';
  act: ActName | undefined;
  actTime: number | undefined;
  /** Back at the plan: nothing of this is needed any more. */
  home = false;
  private route: readonly Vec3[] = [];
  private corner = 0;
  private asked = Infinity;
  private readonly bout: Bout = {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    state: 'idle',
    moved: 0,
    act: undefined,
    actTime: undefined,
  };

  constructor(
    readonly id: string,
    public x: number,
    public y: number,
    public z: number,
    yaw: number,
    protected readonly ring: Ring,
  ) {
    this.yaw = yaw;
  }

  /** At the beginning of every picture. */
  protected begin(): void {
    this.moved = 0;
    this.state = 'idle';
    this.act = undefined;
    this.actTime = undefined;
  }

  protected show(act: ActName, time: number): void {
    this.state = 'idle';
    this.act = act;
    this.actTime = time;
  }

  face(x: number, z: number): void {
    if (Math.hypot(x - this.x, z - this.z) > 0.05)
      this.yaw = yawTo(this.x, this.z, x, z);
  }

  /** Moves by this much if there is ground and no wall; false: stays. */
  shift(dx: number, dz: number): boolean {
    const x = this.x + dx,
      z = this.z + dz;
    if (!this.ring.free(x, this.y, z, this.x, this.z)) return false;
    this.x = x;
    this.z = z;
    this.y = this.ring.height(x, this.y, z);
    return true;
  }

  /** Straight towards a point; true when there. */
  protected go(x: number, z: number, pace: number, dt: number): boolean {
    const dx = x - this.x,
      dz = z - this.z,
      d = Math.hypot(dx, dz);
    if (d < 0.02) return true;
    const step = Math.min(d, pace * dt);
    this.yaw = Math.atan2(-dx, -dz);
    this.x += (dx / d) * step;
    this.z += (dz / d) * step;
    this.moved += step;
    this.state = pace > 2.4 ? 'run' : 'walk';
    return step >= d;
  }

  /** Along the walking map, looked up again now and then; true when there. */
  protected travel(to: Vec3, pace: number, dt: number): boolean {
    const d = Math.hypot(to[0] - this.x, to[2] - this.z);
    this.asked += dt;
    if (d < LONG) {
      this.route = [];
      this.asked = Infinity;
      const there = this.go(to[0], to[2], pace, dt);
      this.y += (to[1] - this.y) * Math.min(1, dt * 6);
      if (there) this.y = to[1];
      return there;
    }
    if (this.asked > LOOK_AGAIN) {
      this.asked = 0;
      this.route = this.ring.way([this.x, this.y, this.z], to) ?? [to];
      this.corner = 0;
    }
    let left = pace * dt;
    while (left > 1e-6 && this.corner < this.route.length) {
      const p = this.route[this.corner]!;
      const part = Math.hypot(p[0] - this.x, p[2] - this.z);
      if (part < 0.05) {
        this.y = p[1];
        this.corner += 1;
        continue;
      }
      const step = Math.min(part, left);
      this.y += (p[1] - this.y) * (step / part);
      this.go(p[0], p[2], pace, step / pace);
      left -= step;
    }
    return false;
  }

  /** Back to where the plan is by now, faster when that is far. */
  protected goHome(plan: Vec3, sits: boolean, dt: number): void {
    const d = Math.hypot(plan[0] - this.x, plan[2] - this.z);
    const there = this.travel(plan, d > 6 ? HURRY : WALK * 1.3, dt);
    // The last bit before a chair belongs to sitting down.
    if (there || d < 0.06 || (sits && d < 0.5)) this.home = true;
  }

  /** Beside the plan, for Npcs.tsx. */
  beside(plan: readonly [number, number, number]): Bout {
    const out = this.bout;
    out.x = this.x - plan[0];
    out.y = this.y - plan[1];
    out.z = this.z - plan[2];
    out.yaw = this.yaw;
    out.state = this.state;
    out.moved = this.moved;
    out.act = this.act;
    out.actTime = this.actTime;
    return out;
  }
}
