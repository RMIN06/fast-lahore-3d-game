// Dev and tests only: ways a person goes, picture by picture, to look at bodies in slow steps.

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
};

/** As PlayerRig: the speed comes at once, the body turns to it in a moment. */
export class Track {
  readonly at: Mark = { x: 0, y: 0, z: 0, yaw: 0, speed: 0, vx: 0, vz: 0 };
  t = 0;
  constructor(
    private readonly plan: Plan,
    /** How fast speed can change (m/s²); the player's changes at once. */
    private readonly grip = Infinity,
    private readonly ground: (x: number, z: number) => number = () => 0,
  ) {}

  step(dt: number): Mark {
    this.t += dt;
    const { at } = this;
    const { speed, way, turn = way } = this.plan(this.t);
    const wx = -Math.sin(way) * speed,
      wz = -Math.cos(way) * speed;
    const ax = wx - at.vx,
      az = wz - at.vz;
    const k = Math.min(
      1,
      (this.grip * dt) / Math.max(Math.hypot(ax, az), 1e-9),
    );
    at.vx += ax * k;
    at.vz += az * k;
    at.speed = Math.hypot(at.vx, at.vz);
    at.x += at.vx * dt;
    at.z += at.vz * dt;
    at.y = this.ground(at.x, at.z);
    at.yaw +=
      Math.atan2(Math.sin(turn - at.yaw), Math.cos(turn - at.yaw)) *
      Math.min(1, dt * 12);
    return at;
  }
}
