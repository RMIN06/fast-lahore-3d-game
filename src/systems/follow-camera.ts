import { Spring } from './bodies/spring';
import type { Vec3 } from './player-controller';

// The eye behind the player. It follows on soft springs that never swing
// (critically damped), so a step of the stairs, a start or a stop is not a jerk
// of the whole picture; it looks a little ahead to the side one runs to, stands
// further back and sees wider at speed, and comes in softly before a wall.
// Where one looks is never smoothed: the mouse turns the view at once.
// Pure numbers, nothing allocated; unit tested.

export const CAMERA_FEEL = {
  /** Behind the shoulder (m), and so much further at a full run. */
  arm: 3.5,
  armRun: 0.45,
  /** To the right of the head (m). */
  shoulder: 0.35,
  /** Wider lens at a full run (degrees); in first person half of it. */
  widen: 4,
  /** The view is this many seconds of the speed to the side ahead, at most so far (m). */
  ahead: 0.1,
  aheadMost: 0.4,
  /** Half of a jerk is gone after (s): over the ground, in height, in first person. */
  follow: 0.035,
  height: 0.09,
  eyes: 0.04,
  /** The arm comes in before a wall and goes out again (s, half of the way). */
  armIn: 0.03,
  armOut: 0.2,
  /** For a moment the arm may be so much longer than the free way (m): the margin of the ray. */
  slack: 0.1,
  /** Pace and look-ahead change so slowly (s, half of the way). */
  pace: 0.22,
  /** Further than this in one picture is another place, not a way (m). */
  elsewhere: 2,
} as const;

const half = (seconds: number, dt: number) =>
  1 - Math.exp((-Math.LN2 * dt) / seconds);
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

export class FollowCamera {
  /** Where the eye thinks the feet are. */
  readonly at: Vec3 = [0, 0, 0];
  /** Length of the arm and of the shoulder now (m). */
  arm: number = CAMERA_FEEL.arm;
  shoulder: number = CAMERA_FEEL.shoulder;
  /** Wider lens now (degrees), and how far the view is ahead to the right (m). */
  widen = 0;
  ahead = 0;
  /** 0 at walking pace and slower, 1 at a full run. */
  pace = 0;

  private readonly x = new Spring();
  private readonly y = new Spring();
  private readonly z = new Spring();
  private readonly side = new Spring();
  private readonly fast = new Spring();
  private fresh = true;

  /** Next time the eye is where the feet are, at once. */
  forget(): void {
    this.fresh = true;
  }

  /**
   * Follow the feet. `yaw`: where the view looks; `walk`, `sprint`: the speeds
   * between which the view grows; `first`: seen with the player's own eyes.
   */
  follow(
    feet: Readonly<Vec3>,
    yaw: number,
    dt: number,
    walk: number,
    sprint: number,
    first = false,
    grounded = true,
  ): void {
    const F = CAMERA_FEEL;
    const { x, y, z, at } = this;
    const wasX = x.x,
      wasZ = z.x;
    const began = this.fresh;
    const far =
      Math.abs(feet[0] - x.x) + Math.abs(feet[2] - z.x) > F.elsewhere ||
      Math.abs(feet[1] - y.x) > F.elsewhere;
    if (this.fresh || far || dt <= 0) {
      x.set(feet[0]);
      y.set(feet[1]);
      z.set(feet[2]);
      this.side.set(0);
      this.fast.set(0);
      if (this.fresh || far) {
        this.arm = F.arm;
        this.shoulder = F.shoulder;
      }
      this.fresh = false;
    } else if (first) {
      // One's own eyes go with the head; only the edges of steps are rounded.
      x.set(feet[0]);
      z.set(feet[2]);
      y.to(feet[1], grounded ? F.eyes : F.eyes / 3, dt);
    } else {
      x.to(feet[0], F.follow, dt);
      z.to(feet[2], F.follow, dt);
      y.to(feet[1], F.height, dt);
    }
    at[0] = x.x;
    at[1] = y.x;
    at[2] = z.x;
    // Speed of the eye itself: no jerk of one step is in it.
    const here = !began && !far && dt > 0;
    const vx = here ? (x.x - wasX) / dt : 0,
      vz = here ? (z.x - wasZ) / dt : 0;
    const speed = Math.hypot(vx, vz);
    this.pace = clamp(
      this.fast.to(
        clamp((speed - walk) / Math.max(sprint - walk, 0.1), 0, 1),
        F.pace,
        dt,
      ),
      0,
      1,
    );
    this.widen = F.widen * this.pace;
    const right = first ? 0 : vx * Math.cos(yaw) - vz * Math.sin(yaw);
    this.ahead = this.side.to(
      clamp(right * F.ahead, -F.aheadMost, F.aheadMost),
      F.pace,
      dt,
    );
  }

  /**
   * The arm for this picture. `free`: how long it may be before it meets
   * something. In quickly, never through a wall; out slowly. `zoom`: so many
   * times the usual length.
   */
  reach(free: number, dt: number, zoom = 1): number {
    const F = CAMERA_FEEL;
    const goal = Math.min(free, (F.arm + F.armRun * this.pace) * zoom);
    this.arm +=
      (goal - this.arm) * half(goal < this.arm ? F.armIn : F.armOut, dt);
    if (this.arm > goal + F.slack) this.arm = goal + F.slack;
    return this.arm;
  }

  /** The shoulder for this picture; `free`: the room beside the head (m). */
  beside(free: number, dt: number): number {
    const F = CAMERA_FEEL;
    const goal = clamp(free, 0, F.shoulder);
    this.shoulder +=
      (goal - this.shoulder) *
      half(goal < this.shoulder ? F.armIn : F.armOut, dt);
    if (this.shoulder > goal + F.slack) this.shoulder = goal + F.slack;
    return this.shoulder;
  }
}
