import { Quaternion, Vector3 } from 'three';
import { PersonRig } from './people';
import type { PersonAsset, PersonId } from './people';
import type { ClipSet } from './people-clips';
import type { PersonStyle } from './people-motion';

// Test helper: somebody walks or runs in the game's own rig, and what the legs
// do is measured: do the feet stay where they stand, how far do the knees bend,
// how much do the hips go up and down. Used by people-run.test.ts and for pictures.

/** The recorded pictures of a gait look the same from here on (s). */
const WARM = 3;
const HZ = 120;
/** The sole is on the ground when its lowest point is no higher than this (m). */
export const ON_GROUND = 0.012;
/** Seen from the body, a standing foot goes back at least this share of the speed. */
const STANDS = 0.3;
/** From the joints to the ends of the sole: behind the ankle, before the ball (m). */
const HEEL = 0.045,
  TOE = 0.05;
const DEG = 180 / Math.PI;

export interface Legs {
  /** Hips from their lowest to their highest (m). */
  bounce: number;
  /** Most bent knee while the foot stands (degrees; 0 is straight). */
  knee: number;
  /** Furthest forward and back of the thigh against the plumb line (degrees). */
  forward: number;
  back: number;
  /** Share of the cycle in which one foot stands. */
  duty: number;
  /** Mean and fastest speed of the point that carries the weight (m/s). */
  slide: number;
  fastest: number;
  /** Lowest heel of a standing foot (m): 0 for a sole that comes down flat. */
  heel: number;
  /** Lowest point of a sole at any time (m); below 0 it goes into the ground. */
  sunk: number;
  /** Steps a second. */
  steps: number;
}

export class Walker {
  readonly rig: PersonRig;
  private readonly turn = new Quaternion();
  private readonly at = new Vector3();
  constructor(
    id: PersonId,
    readonly asset: PersonAsset,
    readonly clips: ClipSet,
    style: Partial<PersonStyle> = {},
    seed = 0.4,
  ) {
    this.rig = new PersonRig(id, seed);
    this.rig.attach(asset, clips);
    this.rig.level = 0;
    Object.assign(this.rig.motion!.style, style);
  }

  go(speed: number, seconds: number, hz = HZ): void {
    for (let i = 0; i < seconds * hz; i += 1) this.step(speed, 1 / hz);
  }
  step(speed: number, dt = 1 / HZ): void {
    const state = speed > 3 ? 'run' : speed > 0.05 ? 'walk' : 'idle';
    this.rig.move({ state, distance: speed * dt, dt });
  }

  joint(name: string): Vector3 {
    const p = new Vector3();
    this.rig.joint(name, p);
    return p;
  }
  /** Heel and toe of a shoe. */
  sole(side: 'l' | 'r'): [Vector3, Vector3] {
    return [this.under(`foot_${side}`, HEEL), this.under(`ball_${side}`, -TOE)];
  }
  private under(name: string, z: number): Vector3 {
    const i = this.clips.skeleton.names.indexOf(name);
    const { turns } = this.rig as unknown as { turns: Float32Array };
    this.turn.fromArray(turns, i * 4);
    this.at
      .set(0, -this.asset.joints[i * 3 + 1]!, z)
      .applyQuaternion(this.turn);
    return this.joint(name).add(this.at);
  }

  /** What the legs do at this speed, over some seconds. */
  measure(speed: number, seconds = 4): Legs {
    this.go(speed, WARM);
    const out: Legs = {
      bounce: 0,
      knee: 0,
      forward: 0,
      back: 0,
      duty: 0,
      slide: 0,
      fastest: 0,
      heel: 1,
      sunk: 1,
      steps: (2 * speed) / this.rig.motion!.stride(),
    };
    let low = 9,
      high = 0,
      stood = 0,
      slid = 0;
    const last: (Vector3[] | undefined)[] = [undefined, undefined];
    const frames = seconds * HZ;
    for (let f = 0; f < frames; f += 1) {
      this.step(speed);
      const hips = this.joint('pelvis').y;
      low = Math.min(low, hips);
      high = Math.max(high, hips);
      (['l', 'r'] as const).forEach((side, k) => {
        const [hip, knee, ankle] = ['thigh', 'calf', 'foot'].map((b) =>
          this.joint(`${b}_${side}`),
        ) as [Vector3, Vector3, Vector3];
        const thigh = knee.clone().sub(hip),
          shin = ankle.clone().sub(knee);
        const swing = Math.atan2(-thigh.z, -thigh.y) * DEG;
        out.forward = Math.max(out.forward, swing);
        out.back = Math.max(out.back, -swing);
        const sole = this.sole(side);
        const down = sole[0].y < sole[1].y ? 0 : 1;
        const y = sole[down]!.y;
        out.sunk = Math.min(out.sunk, y);
        const before = last[k];
        last[k] = sole;
        if (!before || y > ON_GROUND) return;
        // A free foot that brushes past just over the ground does not stand: it
        // overtakes the body. Forward is -z.
        const along = (sole[down]!.z - before[down]!.z) * HZ;
        if (along < STANDS * speed) return;
        stood += 1;
        out.knee = Math.max(out.knee, thigh.angleTo(shin) * DEG);
        out.heel = Math.min(out.heel, sole[0].y);
        // A foot that stands goes back by the way of the body.
        const v = Math.hypot(
          (sole[down]!.x - before[down]!.x) * HZ,
          along - speed,
        );
        slid += v;
        out.fastest = Math.max(out.fastest, v);
      });
    }
    out.bounce = high - low;
    out.duty = stood / frames / 2;
    out.slide = slid / Math.max(stood, 1);
    return out;
  }
}
