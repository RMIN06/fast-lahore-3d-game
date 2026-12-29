import { MathUtils } from 'three';
import { Athlete, Steps } from '../sports/athlete';

// How a student runs through a corridor: short quick steps under the body, the
// heel folds up behind and the knee comes through. The players on the courts
// take the long strides of a sprint (Steps in athlete.ts); seen from close
// behind, in a corridor, those legs open like scissors.

const { clamp, lerp } = MathUtils;
const smooth = (t: number) => t * t * (3 - 2 * t);
const GRAVITY = 9.81;

/** One stride at this speed; `run`: 0 walks, 1 runs. Lengths in metres. */
export function strideAt(speed: number, run: number, scale = 1) {
  /** Seconds from one step of a foot to its next. */
  const cycle =
    lerp(
      clamp(1.12 - 0.16 * speed, 0.76, 1.1),
      clamp(0.76 - 0.034 * speed, 0.56, 0.7),
      run,
    ) * Math.sqrt(scale);
  const way = Math.max(speed * cycle, 0.01);
  /** The part of it that the foot stands on the floor. */
  const duty = lerp(
    0.6,
    clamp(((0.5 + 0.04 * speed) * scale) / way, 0.2, 0.5),
    run,
  );
  const ground = way * duty;
  return { cycle, duty, front: ground * lerp(0.45, 0.39, run), ground };
}

/** Feet of somebody who is late. A foot on the floor never moves. */
export class LateSteps extends Steps {
  /** How high the body flies between two steps (m). */
  hop = 0;
  /** Place, turn and height of the feet in the world. */
  private readonly footX = [0, 0];
  private readonly footZ = [0, 0];
  private readonly footTurn = [0, 0];
  private readonly footUp = [0, 0];
  /** Where the foot left the floor, seen from the body; and how it was bent. */
  private readonly rx = [0, 0];
  private readonly rz = [0, 0];
  private readonly rt = [0, 0];
  private readonly rp = [0, 0];
  private readonly air = [false, false];
  /** A step to the side of somebody who stands: 0…1. */
  private readonly aside = [1, 1];
  private force = 0;
  private onWay = false;

  constructor(private readonly size: number) {
    super(size);
    this.full = false;
  }

  override reset(
    px: number,
    pz: number,
    yaw: number,
    width: number,
    stagger: number,
  ) {
    super.reset(px, pz, yaw, width, stagger);
    for (const s of [0, 1] as const) {
      const dx = (s ? 1 : -1) * width * this.size,
        dz = (s ? stagger : -stagger) * this.size * 0.5;
      this.footX[s] = px + Math.cos(yaw) * dx + Math.sin(yaw) * dz;
      this.footZ[s] = pz - Math.sin(yaw) * dx + Math.cos(yaw) * dz;
      this.footTurn[s] = yaw;
      this.footUp[s] = 0;
      this.air[s] = false;
      this.aside[s] = 1;
    }
    this.hop = 0;
  }

  private lift(s: 0 | 1, px: number, pz: number) {
    this.air[s] = true;
    this.rx[s] = this.footX[s]! - px;
    this.rz[s] = this.footZ[s]! - pz;
    this.rt[s] = this.footTurn[s]!;
    this.rp[s] = this.pitch[s];
  }

  override update(
    dt: number,
    px: number,
    pz: number,
    yaw: number,
    vx: number,
    vz: number,
    width: number,
    stagger: number,
    splay: number,
  ) {
    const speed = Math.hypot(vx, vz);
    const cos = Math.cos(yaw),
      sin = Math.sin(yaw);
    const { size } = this;
    this.landed = 0;
    this.run +=
      (smooth(clamp((speed - 2.1) / 1.3, 0, 1)) - this.run) *
      Math.min(1, dt * 9);
    const { run } = this;
    const moving = speed > 0.22;
    this.force +=
      ((moving ? Math.min(1, speed / 1.5) : 0) - this.force) *
      Math.min(1, dt * 7);
    const { cycle, duty, front } = strideAt(speed, run, size);
    const ux = moving ? vx / speed : 0,
      uz = moving ? vz / speed : 0;
    if (moving && !this.onWay) {
      // Set off with the foot that is further behind.
      const behind = (s: 0 | 1) =>
        (this.footX[s]! - px) * ux + (this.footZ[s]! - pz) * uz;
      const s = behind(1) < behind(0) ? 1 : 0;
      this.phase = (duty - s * 0.5 + 1) % 1;
    }
    this.onWay = moving;
    if (moving) this.phase = (this.phase + dt / cycle) % 1;
    /** 1 straight ahead, −1 backwards. */
    const ahead = moving ? -(ux * sin + uz * cos) : 1;
    // Who runs sets the feet nearly on one line; sideways they do not cross.
    const wide =
      width *
      size *
      lerp(1, 0.62, run) *
      (1 - 0.45 * Math.min(1, speed / 3) * Math.abs(uz * sin - ux * cos));
    for (const s of [0, 1] as const) {
      const o = s ? 1 : -1;
      const dx = o * wide,
        dz = (s ? stagger : -stagger) * size * 0.5 * (moving ? 0.3 : 1);
      // Under the hip, seen from the body.
      const hx = cos * dx + sin * dz,
        hz = -sin * dx + cos * dz;
      const want = yaw - o * splay * (1 - 0.5 * run);
      if (moving) {
        this.aside[s] = 1;
        const lp = (this.phase + s * 0.5) % 1;
        if (lp < duty) {
          if (this.air[s]) {
            // It came down a part of this frame ago, and stays there.
            this.air[s] = false;
            this.landed = 1 + run;
            const ago = front - speed * Math.min(lp * cycle, dt);
            this.footX[s] = px + hx + ux * ago;
            this.footZ[s] = pz + hz + uz * ago;
            this.footTurn[s] = want;
          }
          this.footUp[s] = 0;
          // Flat at once, then up on the ball of the foot.
          const e = clamp((lp / duty - 0.5) / 0.5, 0, 1);
          const flat = Math.min(0, this.pitch[s]) * Math.exp(-dt * 30);
          this.pitch[s] = flat + e * e * (0.55 + 0.4 * run) * this.force;
        } else {
          if (!this.air[s]) this.lift(s, px, pz);
          const u = (lp - duty) / (1 - duty),
            u2 = u * u,
            u3 = u2 * u;
          const k = u2 * (3 - 2 * u);
          // Seen from the body: a little on, through under the hip, and at the
          // end already back towards the floor that comes.
          const pace = speed * (1 - duty) * cycle;
          const on =
            -(u3 - 2 * u2 + u) * Math.min(pace * 0.6, 0.85 * size) -
            (u3 - u2) * Math.min(pace * 0.6, 0.85 * size);
          this.footX[s] =
            px + this.rx[s]! * (1 - k) + (hx + ux * front) * k + ux * on;
          this.footZ[s] =
            pz + this.rz[s]! * (1 - k) + (hz + uz * front) * k + uz * on;
          this.footTurn[s] = this.rt[s]! + (want - this.rt[s]!) * k;
          const high = lerp(0.07, 0.1 + 0.034 * speed, run) * size;
          this.footUp[s] =
            Math.sin(Math.PI * u ** lerp(1, 0.78, run)) *
            high *
            Math.min(1, speed);
          const back = Math.max(0, ahead);
          const walks = (1 - u) * (1 - u) * 0.6 - u2 * 0.2 * back;
          // The sole looks back while the heel is up, and is level again in time.
          const top = 0.75 + 0.6 * back;
          const runs =
            u < 0.32
              ? lerp(this.rp[s]!, top, smooth(u / 0.32))
              : lerp(top, -0.1 * back, smooth((u - 0.32) / 0.68));
          this.pitch[s] = lerp(walks, runs, run);
        }
      } else this.shuffle(s, dt, px, pz, px + hx, pz + hz, want);
    }
    // In the air between two steps: as high as the time allows.
    const flight = 0.5 - duty,
      f = flight > 0 && moving ? ((this.phase % 0.5) - duty) / flight : 0;
    this.hop =
      f > 0
        ? 4 * f * (1 - f) * ((GRAVITY * (flight * cycle) ** 2) / 8) * run
        : 0;
    for (const s of [0, 1] as const) {
      const x = this.footX[s]! - px,
        z = this.footZ[s]! - pz;
      this.at[s].set(
        cos * x - sin * z,
        this.footUp[s]! - this.hop,
        sin * x + cos * z,
      );
      this.yaw[s] = this.footTurn[s]! - yaw;
    }
    // The arm goes with the leg of the other side, the hips sink on each step.
    // Short steps turn the chest less than a sprint does.
    this.swing =
      Math.cos((this.phase - lerp(0.05, -0.07, run)) * Math.PI * 2) *
      (1 - 0.3 * run) *
      this.force;
    this.bob =
      -(0.5 + 0.5 * Math.cos((this.phase - duty / 2) * Math.PI * 4)) *
      (0.012 + 0.028 * run) *
      this.force;
  }

  /** Standing: one foot after the other goes under the hips. */
  private shuffle(
    s: 0 | 1,
    dt: number,
    px: number,
    pz: number,
    hx: number,
    hz: number,
    want: number,
  ) {
    const other = s ? 0 : 1;
    this.pitch[s] *= 1 - Math.min(1, dt * 12);
    const far =
      Math.hypot(this.footX[s]! - hx, this.footZ[s]! - hz) / this.size;
    if (
      this.aside[s] === 1 &&
      (this.air[s] ||
        (this.aside[other] === 1 &&
          !this.air[other] &&
          (far > 0.075 || Math.abs(this.footTurn[s]! - want) > 0.3)))
    ) {
      this.lift(s, px, pz);
      this.aside[s] = 0;
    }
    if (this.aside[s] === 1) {
      this.footUp[s] = 0;
      return;
    }
    const a = (this.aside[s] = Math.min(1, this.aside[s]! + dt / 0.24));
    const k = smooth(a);
    this.footX[s] = px + this.rx[s]! * (1 - k) + (hx - px) * k;
    this.footZ[s] = pz + this.rz[s]! * (1 - k) + (hz - pz) * k;
    this.footTurn[s] = this.rt[s]! + (want - this.rt[s]!) * k;
    this.footUp[s] = Math.sin(Math.PI * a) * 0.05 * this.size;
    if (a === 1) this.air[s] = false;
  }
}

/** The one who is late: an athlete with the feet of a student. */
export class LateRunner extends Athlete {
  override readonly steps: LateSteps = new LateSteps(this.solver.scale);

  /** Between two steps both feet are off the floor. */
  override update(dt: number) {
    super.update(dt);
    const { step } = this.posture;
    this.root.position.y += this.steps.hop * (1 - Math.max(step[0], step[1]));
  }
}
