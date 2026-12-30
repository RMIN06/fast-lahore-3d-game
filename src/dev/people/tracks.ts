// Dev and tests only: ways a person goes, picture by picture, to look at bodies in slow steps.
import { Facing, FreeWalk } from '../../systems/player-controller';

export interface Mark {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Ground speed (m/s). */
  speed: number;
  /** Speed along x and z. */
  vx: number;
  vz: number;
}

/** Wanted speed (m/s) and way (rad) at a moment; `turn`: where the body looks when it is not the way it goes. */
type Plan = (t: number) => { speed: number; way: number; turn?: number };

const line =
  (speed: (t: number) => number): Plan =>
  (t) => ({
    speed: speed(t),
    way: 0,
  });
export const TRACKS: Record<string, Plan> = {
  stand: line(() => 0),
  walk: line(() => 1.6),
  jog: line(() => 3.2),
  sprint: line(() => 6.5),
  /** Stands, walks, stands. */
  stopgo: line((t) => (t > 1 && t < 3.2 ? 1.6 : 0)),
  /** Stands, runs, brakes. */
  dash: line((t) => (t > 1 && t < 3 ? 4.8 : 0)),
  /** Walks, runs, walks. */
  pace: line((t) => (t > 1.5 && t < 3.5 ? 4.8 : 1.6)),
  /** Runs round a circle. */
  curve: (t) => ({ speed: 4.8, way: Math.max(0, t - 1) * 1.3 }),
  /** Runs, then all at once to the side, and back again. */
  zigzag: (t) => ({
    speed: 4.8,
    way: t % 1.6 < 0.8 ? 0.6 : -0.6,
  }),
  /** Turns on the spot. */
  turn: (t) => ({ speed: 0, way: t < 1 ? 0 : t < 3 ? 1.6 : -1.2 }),
  /** Runs, a quarter turn to the left, later one to the right: A and D at a run. */
  sides: (t) => ({ speed: 4.8, way: t < 1.5 ? 0 : t < 2.6 ? 1.57 : 0 }),
  /** Runs, and straight back. */
  back: (t) => ({ speed: t < 0.5 ? 0 : 4.8, way: t < 2 ? 0 : Math.PI }),
  /** Walks a square. */
  square: (t) => ({ speed: 1.6, way: Math.floor(t / 1.2) * 1.57 }),
};

/**
 * As PlayerRig: speed and way come as the keys of the free walk give them
 * (FreeWalk), and the body turns to the way it goes. With a `grip` the speed
 * changes at that rate instead and the body turns in a moment, as in a game
 * that has a pace of its own.
 */
export class Track {
  readonly at: Mark = { x: 0, y: 0, z: 0, yaw: 0, speed: 0, vx: 0, vz: 0 };
  t = 0;
  private readonly walk = new FreeWalk(1.6, 4.8);
  private readonly facing = new Facing();
  constructor(
    private readonly plan: Plan,
    /** How fast speed can change (m/s²); without it: as the player's free walk. */
    private readonly grip = Infinity,
    private readonly ground: (x: number, z: number) => number = () => 0,
  ) {}

  step(dt: number): Mark {
    this.t += dt;
    const { at } = this;
    const { speed, way, turn = way } = this.plan(this.t);
    const free = this.grip === Infinity;
    if (free) {
      const on = speed > 0 ? 1 : 0;
      this.walk.step(dt, -Math.sin(way) * on, -Math.cos(way) * on, speed);
      at.vx = this.walk.vx;
      at.vz = this.walk.vz;
    } else {
      const ax = -Math.sin(way) * speed - at.vx,
        az = -Math.cos(way) * speed - at.vz;
      const k = Math.min(
        1,
        (this.grip * dt) / Math.max(Math.hypot(ax, az), 1e-9),
      );
      at.vx += ax * k;
      at.vz += az * k;
    }
    at.speed = Math.hypot(at.vx, at.vz);
    at.x += at.vx * dt;
    at.z += at.vz * dt;
    at.y = this.ground(at.x, at.z);
    if (free && (at.speed > 0.3 || this.walk.planting))
      at.yaw = this.facing.step(
        at.yaw,
        this.walk.planting ? way : Math.atan2(-at.vx, -at.vz),
        dt,
        this.walk.planting,
      );
    else
      at.yaw +=
        Math.atan2(Math.sin(turn - at.yaw), Math.cos(turn - at.yaw)) *
        Math.min(1, dt * 12);
    return at;
  }
}
