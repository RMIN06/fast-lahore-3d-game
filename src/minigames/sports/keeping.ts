import { Vector3 } from 'three';
import type { Object3D } from 'three';
import type { Athlete, Motion } from './athlete';
import { Flight, STEP } from './flight';
import { CATCH, PICK_UP, SAVE_LOW } from './motion';

// Helpers for people who go after a ball: where they can reach it, and holding
// it once they have it.

const N = 60;
const EVERY = 24;
/** Seconds between two remembered places of the planned path. */
const GAP = EVERY * STEP;
const local = new Vector3();

/** The way a ball will take, looked up every tenth of a second. */
export class Path {
  readonly at = new Float32Array(N * 3);
  readonly gap = GAP;
  count = 0;
  private readonly probe: Flight;

  constructor(ball: Flight) {
    this.probe = new Flight(ball.spec);
  }

  /** `each` lets the planned ball meet fences and nets as the real one will. */
  plan(ball: Flight, each?: (f: Flight) => void) {
    const { probe, at } = this;
    probe.spec = ball.spec;
    probe.copy(ball);
    this.count = N;
    for (let i = 0; i < N; i += 1) {
      at[i * 3] = probe.x;
      at[i * 3 + 1] = probe.y;
      at[i * 3 + 2] = probe.z;
      for (let k = 0; k < EVERY; k += 1) {
        probe.step(STEP);
        each?.(probe);
      }
    }
  }

  /**
   * First moment somebody at (x, z) running `speed` can get to the ball while it
   * is lower than `high`. Returns the index into the path (the last one when
   * nobody gets there in time).
   */
  meet(
    x: number,
    z: number,
    speed: number,
    high: number,
    ready = 0.25,
  ): number {
    const { at } = this;
    for (let i = 0; i < this.count; i += 1) {
      if (at[i * 3 + 1]! > high) continue;
      const d = Math.hypot(at[i * 3]! - x, at[i * 3 + 2]! - z);
      if (d / speed + ready <= i * GAP) return i;
    }
    return this.count - 1;
  }
}

/** Where to stand so that a motion's own meeting point is at (x, z). */
export function standFor(
  who: Athlete,
  motion: Motion,
  x: number,
  z: number,
  yaw: number,
  out: Vector3,
) {
  who.meetPoint(motion, local);
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  return out.set(
    x - (c * local.x + s * local.z),
    who.at.y,
    z - (-s * local.x + c * local.z),
  );
}

/** Catching motion for a ball at this height above the ground. */
export const catchFor = (height: number): Motion =>
  height < 0.35 ? PICK_UP : height < 0.85 ? SAVE_LOW : CATCH;

/** Keeps a ball in one or both hands. */
export function carry(who: Athlete, both: boolean, ball: Flight, out: Vector3) {
  who.palm(1, out);
  if (both) out.lerp(who.palm(0, local), 0.5);
  ball.place(out.x, out.y, out.z);
}

/** A few loose pieces that fly, bounce and come to rest (stumps, bails). */
export class Debris {
  private readonly items: {
    o: Object3D;
    home: Vector3;
    turn: [number, number, number];
    v: Vector3;
    w: [number, number, number];
    r: [number, number, number];
    low: number;
    live: boolean;
  }[] = [];

  /** `low`: height of the piece's middle when it lies on the ground (local). */
  add(o: Object3D, low: number) {
    this.items.push({
      o,
      home: o.position.clone(),
      turn: [o.rotation.x, o.rotation.y, o.rotation.z],
      v: new Vector3(),
      w: [0, 0, 0],
      r: [0, 0, 0],
      low,
      live: false,
    });
  }
  reset() {
    for (const i of this.items) {
      i.live = false;
      i.o.position.copy(i.home);
      i.r = [...i.turn];
      i.o.rotation.set(...i.turn);
    }
  }
  knock(
    k: number,
    vx: number,
    vy: number,
    vz: number,
    wx: number,
    wy: number,
    wz: number,
  ) {
    const i = this.items[k];
    if (!i) return;
    i.live = true;
    i.v.set(vx, vy, vz);
    i.w = [wx, wy, wz];
  }
  update(dt: number) {
    for (let n = 0; n < this.items.length; n += 1) {
      const i = this.items[n]!;
      if (!i.live) continue;
      i.v.y -= 9.81 * dt;
      i.o.position.addScaledVector(i.v, dt);
      for (let k = 0; k < 3; k += 1) i.r[k] = i.r[k]! + i.w[k]! * dt;
      if (i.o.position.y < i.low) {
        i.o.position.y = i.low;
        const hard = -i.v.y;
        i.v.y = hard > 0.8 ? hard * 0.32 : 0;
        const keep = hard > 0.8 ? 0.6 : Math.exp(-6 * dt);
        i.v.x *= keep;
        i.v.z *= keep;
        for (let k = 0; k < 3; k += 1) i.w[k] = i.w[k]! * keep;
        if (hard <= 0.8 && Math.hypot(i.v.x, i.v.z) < 0.05) i.live = false;
      }
      i.o.rotation.set(i.r[0], i.r[1], i.r[2]);
    }
  }
}
