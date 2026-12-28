import { Vector3 } from 'three';
import { HAND_ON_HEART, SHAKE_HANDS } from '../sports/motion-cricket';
import { clamp } from '../sports/stage';
import type { Stage } from '../sports/stage';
import type { Man } from './man';

// Before the first ball: both walk to the middle of the free-throw circle from
// two sides, one brings the ball, they greet and step apart. A click skips it.

export const WALK = 6.2;
const PACE = 1.7;
/** Half the distance of two people who shake hands, and after that (m). */
const CLOSE = 0.42,
  APART = 0.95;
const p = new Vector3();
const smooth = (k: number) => {
  const c = clamp(k, 0, 1);
  return c * c * (3 - 2 * c);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export class Entrance {
  t = 0;
  /** Men shake hands, others greet with the hand on the heart. */
  men: boolean;
  private met = false;
  private apart = false;

  constructor(
    private readonly stage: Stage,
    /** The place where they meet, along the court. */
    private readonly a: number,
  ) {
    this.men = stage.avatar.body === 'male';
  }

  begin(you: Man, them: Man) {
    const { stage, a } = this;
    this.t = 0;
    this.met = this.apart = false;
    for (const [man, side] of [
      [you, -1],
      [them, 1],
    ] as const) {
      man.reset();
      stage.p(a - 2.2, side * 5.4, 0, p);
      man.who.place(
        p.x,
        stage.court.y,
        p.z,
        stage.yawTo(a - 2.2, side * 5.4, a, 0),
      );
      man.h.pose = side < 0 ? 'carry' : 'free';
    }
  }
  get over() {
    return this.t > WALK;
  }

  /** Returns true in the moment they greet. */
  update(dt: number, you: Man, them: Man): boolean {
    const { stage, a } = this;
    this.t += dt;
    let near = true,
      greets = false;
    for (const [man, side] of [
      [you, -1],
      [them, 1],
    ] as const) {
      const { who } = man;
      stage.p(a, side * (this.apart ? APART : CLOSE), 0, p);
      const left = who.go(dt, p.x, p.z, PACE, 5);
      if (left > 0.12) near = false;
      who.look.set(0, 0, 0);
      const o = (man === you ? them : you).at;
      who.look.set(o.x, stage.court.y + 1.6, o.z);
      if (left > 0.7) who.face(dt, Math.atan2(-who.vx, -who.vz), 4);
      else who.face(dt, Math.atan2(-(o.x - who.at.x), -(o.z - who.at.z)), 4);
    }
    if (near && !this.met) {
      this.met = greets = true;
      const { men } = this;
      for (const m of [you, them]) {
        m.h.pose = 'free';
        m.h.act(men ? SHAKE_HANDS : HAND_ON_HEART);
      }
    }
    if (this.met && !you.who.busy && !this.apart) {
      this.apart = true;
      this.t = Math.max(this.t, WALK - 1);
    }
    return greets;
  }
  /** The ball waits on the ground between the greeting and the check. */
  get holds() {
    return !this.met;
  }

  /** From low beside them to in front of both. */
  view(at: Vector3, look: Vector3) {
    const { stage, a } = this;
    const k = smooth(this.t / (WALK - 1.6));
    stage.p(mix(a - 5.6, a - 3.4, k), mix(-3.4, -0.5, k), mix(0.7, 1.5, k), at);
    stage.p(mix(a - 1.4, a + 1, k), mix(-1.6, 0, k), mix(1.25, 1.2, k), look);
  }
}
