import type RAPIER from '@dimforge/rapier3d-compat';
import type { Rapier, World } from './physics';

// Kinematic capsule player (M4). Rapier's character controller sweeps the
// capsule through the world, so fast movement cannot tunnel through walls.

export interface PlayerConfig {
  radius: number;
  /** Total capsule height (m). */
  height: number;
  /** First-person eye height above the feet (m). */
  eyeHeight: number;
  walkSpeed: number;
  sprintSpeed: number;
  jumpSpeed: number;
  gravity: number;
  stepHeight: number;
  stepMinWidth: number;
  maxSlopeDeg: number;
  snapDistance: number;
}

// Eye height from GAMEPLAY_SPEC §3 (male default; female 1.58 arrives with M6
// avatars). Speeds and jump are project decisions recorded in DECISIONS.md.
export const DEFAULT_PLAYER: PlayerConfig = {
  radius: 0.3,
  height: 1.75,
  eyeHeight: 1.65,
  walkSpeed: 1.6,
  sprintSpeed: 4.8,
  jumpSpeed: 3.6,
  gravity: 9.81,
  stepHeight: 0.3,
  stepMinWidth: 0.2,
  maxSlopeDeg: 40,
  // 0 disables Rapier's snap-to-ground: in rapier3d-compat 0.21 it makes a
  // resting capsule sink through a cuboid ground (reproduced in tests).
  snapDistance: 0,
};

/** Speeds a game gives the player (m/s). */
export interface Pace {
  walk: number;
  sprint: number;
}

/** Speed the keys ask for: the game's own, else that of the campus. */
export const speedOf = (
  config: Pick<PlayerConfig, 'walkSpeed' | 'sprintSpeed'>,
  sprint: boolean,
  pace?: Pace,
) =>
  sprint
    ? (pace?.sprint ?? config.sprintSpeed)
    : (pace?.walk ?? config.walkSpeed);

export interface MoveInput {
  /** -1..1 forward/back and right/left in the camera's frame. */
  forward: number;
  right: number;
  sprint: boolean;
  jump: boolean;
  /** Camera yaw: rotation about +Y; 0 faces -Z (north). */
  yaw: number;
  /** Other speeds than those of the campus (a game). */
  pace?: Pace | undefined;
}

export type Vec3 = [number, number, number];

/**
 * How the walk over the campus gathers speed, brakes and turns: by feel, after
 * the way big open-world games answer the keys. A game with a pace of its own
 * (`MoveInput.pace`) keeps the old way: full speed at once.
 */
export const WALK_FEEL = {
  /** Share of the wanted speed that is there in the first step. */
  kick: 0.25,
  /** Seconds from standing to walking pace, and to a full run. */
  toWalk: 0.25,
  toRun: 0.45,
  /** Gathering speed: this share of what is missing per second, and a little more. */
  eager: 4,
  /** Braking: this share of the speed per second, and at least so much (m/s²). */
  brake: 7,
  brakeLeast: 3.5,
  /** The way one goes turns so fast (rad/s): at walking pace or slower, and at a full run. */
  turnWalk: 11,
  turnRun: 5.5,
  /** In a bend of a quarter turn so much of the pace is lost. */
  bend: 0.3,
  /**
   * Whoever still has to turn hard (rad) after so long (s) is circling round
   * something near: within `tighten` seconds more they slow down to a share
   * `tight` less and turn twice as fast, so that every spot can be reached.
   */
  hard: 0.6,
  circling: 0.25,
  tighten: 0.2,
  tight: 0.5,
  /** Further round than this (rad) is a turn back: the foot is planted (m/s²), then one pushes off. */
  back: 2.3,
  plant: 30,
  /** Slower than this nobody has a way of their own (m/s). */
  still: 0.05,
} as const;

/** A jump pressed so long before the feet are down again is still made, and so long after a ledge (s). */
const JUMP_EARLY = 0.12,
  JUMP_LATE = 0.1;
/** Whoever walks down a slope or a step stays on the ground if it is at most so far below (m). */
const STAYS_DOWN = 0.3;
/** Distance that Rapier's controller keeps from everything (m). */
const SKIN = 0.02;

/** Of the speed against a wall so much is left after a step of the physics. */
const WALL_KEEPS = 0.88;
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

/**
 * Speed over the ground with weight in it. The first step comes at once, the
 * rest is gathered; whoever lets go of the keys brakes on a short way; the way
 * bends at speed instead of jumping, more slowly the faster one is; straight
 * back is a planted foot and a push. Pure numbers, nothing allocated.
 *
 * @example
 * const walk = new FreeWalk(1.6, 4.8);
 * walk.step(1 / 60, 0, -1, 4.8); // north, at a run
 * walk.vz; // about -1.5: already under way
 */
export class FreeWalk {
  /** Speed along x and z (m/s). */
  vx = 0;
  vz = 0;
  /** Braking on a planted foot to turn back. */
  planting = false;
  /** Seconds of turning hard without a break. */
  private turning = 0;

  constructor(
    private readonly walk: number,
    private readonly sprint: number,
  ) {}

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  /** What is left after a wall, a teleport or a game: this speed, from now on. */
  set(vx: number, vz: number): void {
    this.vx = vx;
    this.vz = vz;
    this.planting = false;
    this.turning = 0;
  }

  /**
   * `dx`, `dz`: the way the keys ask for, of length 1, or both 0 for none.
   * `speed`: how fast they ask to go (m/s).
   */
  step(dt: number, dx: number, dz: number, speed: number): void {
    const F = WALK_FEEL;
    const v = Math.hypot(this.vx, this.vz);
    if ((dx === 0 && dz === 0) || speed <= 0) {
      this.planting = false;
      this.turning = 0;
      const left = Math.max(0, v - (v * F.brake + F.brakeLeast) * dt);
      const k = v > 0 ? left / v : 0;
      this.vx *= k;
      this.vz *= k;
      return;
    }
    const moving = v > F.still;
    let hx = moving ? this.vx / v : dx,
      hz = moving ? this.vz / v : dz;
    let now = moving ? v : 0;
    const cos = hx * dx + hz * dz;
    const angle = Math.atan2(hx * dz - hz * dx, cos);
    const round = Math.abs(angle);
    this.turning = now > 0.3 && round > F.hard ? this.turning + dt : 0;
    const tight = clamp01((this.turning - F.circling) / F.tighten);
    if (now > 0.3 && (round > F.back || (this.planting && cos < 0))) {
      // Straight back: the old way is braked away before the new one begins.
      this.planting = true;
      now = Math.max(0, now - F.plant * dt);
    } else {
      this.planting = false;
      const pace = clamp01((speed - this.walk) / (this.sprint - this.walk));
      if (now < 0.3) {
        hx = dx;
        hz = dz;
      } else {
        const fast = clamp01((now - this.walk) / (this.sprint - this.walk));
        const most =
          (F.turnWalk + (F.turnRun - F.turnWalk) * fast) * (1 + tight) * dt;
        const turn = Math.min(Math.max(angle, -most), most);
        const c = Math.cos(turn),
          s = Math.sin(turn);
        const x = hx * c - hz * s;
        hz = hz * c + hx * s;
        hx = x;
      }
      const goal =
        speed *
        (1 - (F.bend + F.tight * tight) * Math.min(1, round / (Math.PI / 2)));
      if (now < goal) {
        const time = F.toWalk + (F.toRun - F.toWalk) * pace;
        // So much more that the wanted speed is reached, not only approached.
        const more = (speed * (1 - F.kick)) / (Math.exp(F.eager * time) - 1);
        now = Math.max(now, Math.min(goal, speed * F.kick));
        now = Math.min(goal, now + F.eager * (goal - now + more) * dt);
      } else
        now = Math.max(
          goal,
          now - (F.brake * (now - goal) + F.brakeLeast) * dt,
        );
    }
    this.vx = hx * now;
    this.vz = hz * now;
  }
}

/**
 * The body turns to the way it goes at most so fast (rad/s), and so eagerly
 * (1/s); round on a planted foot it is quicker.
 */
const FACE_MOST = 10,
  FACE_EAGER = 14,
  FACE_PLANTED = 15;
/**
 * Where the body looks a moment later, on the short way round to `to`. The
 * hips follow the way; head and shoulders are ahead of them (the rig does that).
 */
export const faceWay = (
  from: number,
  to: number,
  dt: number,
  planted = false,
): number => {
  const off = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  const turn =
    off * (1 - Math.exp(-(planted ? FACE_EAGER * 2 : FACE_EAGER) * dt));
  const most = (planted ? FACE_PLANTED : FACE_MOST) * dt;
  return from + Math.min(Math.max(turn, -most), most);
};

/** A body gathers its turn, and slows it down, at most so fast (rad/s²). */
const FACE_GRIP = 130;
/** `faceWay` for a body with weight: it remembers how fast it is turning. */
export class Facing {
  /** rad/s */
  spin = 0;

  step(from: number, to: number, dt: number, planted = false): number {
    if (dt <= 0) return from;
    const off = Math.atan2(Math.sin(to - from), Math.cos(to - from));
    // No faster than it can still be stopped in time.
    const most = Math.sqrt(1.6 * FACE_GRIP * Math.abs(off));
    const want = (faceWay(from, to, dt, planted) - from) / dt;
    const goal = Math.min(Math.max(want, -most), most);
    const change = FACE_GRIP * dt;
    this.spin += Math.min(Math.max(goal - this.spin, -change), change);
    return from + this.spin * dt;
  }
}

const DOWN = { x: 0, y: -1, z: 0 };

export class PlayerController {
  readonly config: PlayerConfig;
  readonly collider: RAPIER.Collider;
  private readonly body: RAPIER.RigidBody;
  private readonly controller: RAPIER.KinematicCharacterController;
  private verticalSpeed = 0;
  grounded = false;
  /** Since the last press of jump, and since the feet were on the ground (s). */
  private sinceJump = 9;
  private sinceGround = 9;
  /** Speed over the ground of the free walk. */
  readonly walk: FreeWalk;
  /** Way the last step wanted to go (m), and how much of it was made that way. */
  asked = 0;
  made = 0;
  /** Feet before the last step, for the pictures between two steps. */
  private readonly before: Vec3 = [0, 0, 0];

  constructor(
    R: Rapier,
    private readonly world: World,
    feet: Vec3,
    config: PlayerConfig = DEFAULT_PLAYER,
  ) {
    this.config = config;
    this.walk = new FreeWalk(config.walkSpeed, config.sprintSpeed);
    this.before[0] = feet[0];
    this.before[1] = feet[1];
    this.before[2] = feet[2];
    const half = config.height / 2;
    this.body = world.createRigidBody(
      R.RigidBodyDesc.kinematicPositionBased().setTranslation(
        feet[0],
        feet[1] + half,
        feet[2],
      ),
    );
    this.collider = world.createCollider(
      R.ColliderDesc.capsule(half - config.radius, config.radius),
      this.body,
    );
    this.controller = world.createCharacterController(SKIN);
    this.controller.enableAutostep(
      config.stepHeight,
      config.stepMinWidth,
      false,
    );
    this.controller.setMaxSlopeClimbAngle((config.maxSlopeDeg * Math.PI) / 180);
    this.controller.setMinSlopeSlideAngle(
      ((config.maxSlopeDeg + 5) * Math.PI) / 180,
    );
    if (config.snapDistance > 0)
      this.controller.enableSnapToGround(config.snapDistance);
    // Scene queries only see colliders after a step; without this the first
    // movement query finds no ground and the capsule falls through it.
    world.step();
  }

  /** Move instantly (spawn, continue, debug teleport); clears falling speed. */
  teleport(feet: Vec3): void {
    const p = {
      x: feet[0],
      y: feet[1] + this.config.height / 2,
      z: feet[2],
    };
    this.body.setTranslation(p, true);
    this.body.setNextKinematicTranslation(p);
    this.verticalSpeed = 0;
    this.grounded = false;
    this.sinceJump = this.sinceGround = 9;
    this.walk.set(0, 0);
    this.before[0] = feet[0];
    this.before[1] = feet[1];
    this.before[2] = feet[2];
    this.world.step();
  }

  /** Feet position (bottom of the capsule). */
  feet(): Vec3 {
    const t = this.body.translation();
    return [t.x, t.y - this.config.height / 2, t.z];
  }

  /**
   * Feet for a picture between two steps: `share` of the way from where they
   * were before the last step (see `FixedStepper.share`). Written into `out`.
   */
  feetAt(share: number, out: Vec3): Vec3 {
    const t = this.body.translation();
    const b = this.before;
    const k = share < 0 ? 0 : share > 1 ? 1 : share;
    out[0] = b[0] + (t.x - b[0]) * k;
    out[1] = b[1] + (t.y - this.config.height / 2 - b[1]) * k;
    out[2] = b[2] + (t.z - b[2]) * k;
    return out;
  }

  /** No step in this picture (seated, carried): nothing lies between two steps. */
  rest(): void {
    const t = this.body.translation();
    this.before[0] = t.x;
    this.before[1] = t.y - this.config.height / 2;
    this.before[2] = t.z;
    this.walk.set(0, 0);
  }

  /** Advance by `dt` seconds. Call with a fixed step (see FixedStepper). */
  step(dt: number, input: MoveInput): void {
    const c = this.config;
    const length = Math.hypot(input.forward, input.right);
    const speed = speedOf(c, input.sprint, input.pace);
    const f = length > 0 ? input.forward / length : 0,
      r = length > 0 ? input.right / length : 0;
    const sin = Math.sin(input.yaw),
      cos = Math.cos(input.yaw);
    // forward = (-sin, 0, -cos), right = (cos, 0, -sin) for a yaw about +Y.
    const wx = -sin * f + cos * r,
      wz = -cos * f - sin * r;
    const { walk } = this;
    // A game with its own pace has all of it at once, as it always had.
    if (input.pace) walk.set(wx * speed, wz * speed);
    else walk.step(dt, wx, wz, speed);
    const dx = walk.vx * dt;
    const dz = walk.vz * dt;

    // Upward speed from a jump must survive the first airborne step, during
    // which Rapier may still report the capsule as grounded.
    this.sinceJump = input.jump ? 0 : this.sinceJump + dt;
    // A rail brushed on the way up is no ground to jump from.
    this.sinceGround =
      this.grounded && this.verticalSpeed <= 0 ? 0 : this.sinceGround + dt;
    if (
      this.sinceJump < JUMP_EARLY &&
      this.sinceGround < JUMP_LATE &&
      this.verticalSpeed <= 0
    ) {
      this.verticalSpeed = c.jumpSpeed;
      this.sinceJump = this.sinceGround = 9;
    }
    const stays = this.grounded && this.verticalSpeed <= 0;
    this.verticalSpeed -= c.gravity * dt;

    this.controller.computeColliderMovement(this.collider, {
      x: dx,
      y: this.verticalSpeed * dt,
      z: dz,
    });
    const move = this.controller.computedMovement();
    this.grounded = this.controller.computedGrounded();
    // Down a stair or a kerb the feet follow the ground instead of hopping from
    // step to step (Rapier's own snap sinks in, see `snapDistance`).
    if (stays && !this.grounded) {
      const at = this.body.translation();
      const hit = this.world.castShape(
        { x: at.x + move.x, y: at.y + move.y, z: at.z + move.z },
        this.body.rotation(),
        DOWN,
        this.collider.shape,
        0,
        STAYS_DOWN + SKIN,
        false,
        undefined,
        undefined,
        this.collider,
      );
      // Ground, and not the wall one walks along.
      if (hit && Math.abs(hit.normal1.y) > 0.5) {
        move.y -= Math.max(0, hit.time_of_impact - SKIN);
        this.grounded = true;
      }
    }
    if (this.grounded && this.verticalSpeed < 0) this.verticalSpeed = 0;
    const asked = Math.hypot(dx, dz);
    this.asked = asked;
    this.made = asked > 0 ? (move.x * dx + move.z * dz) / asked : 0;
    // Against a wall the speed wears off; a step of the stairs, met for one
    // moment, takes almost nothing (and needs the push to be climbed).
    if (!input.pace && asked > 1e-7 && this.made < asked * 0.3)
      walk.set(walk.vx * WALL_KEEPS, walk.vz * WALL_KEEPS);
    const t = this.body.translation();
    this.before[0] = t.x;
    this.before[1] = t.y - c.height / 2;
    this.before[2] = t.z;
    this.body.setNextKinematicTranslation({
      x: t.x + move.x,
      y: t.y + move.y,
      z: t.z + move.z,
    });
    this.world.timestep = dt;
    this.world.step();
  }
}

/** Fixed-timestep accumulator so physics never depends on frame rate. */
export class FixedStepper {
  private accumulator = 0;
  constructor(
    readonly dt = 1 / 60,
    private readonly maxSteps = 5,
  ) {}

  /** How far the time of this picture is past the last step, 0..1 of a step. */
  get share(): number {
    return this.accumulator / this.dt;
  }

  /** Returns how many fixed steps to run for this frame's elapsed time. */
  advance(elapsed: number): number {
    this.accumulator = Math.min(
      this.accumulator + elapsed,
      this.dt * this.maxSteps,
    );
    const steps = Math.floor(this.accumulator / this.dt);
    this.accumulator -= steps * this.dt;
    return steps;
  }
}

/**
 * Collision-aware third-person arm: distance (m) the camera can sit behind the
 * pivot before hitting world geometry, minus a small margin.
 */
export function cameraArmLength(
  R: Rapier,
  world: World,
  pivot: Vec3,
  back: Vec3,
  maxLength: number,
  exclude: RAPIER.Collider,
  margin = 0.25,
): number {
  const ray = new R.Ray(
    { x: pivot[0], y: pivot[1], z: pivot[2] },
    { x: back[0], y: back[1], z: back[2] },
  );
  const hit = world.castRay(
    ray,
    maxLength,
    true,
    undefined,
    undefined,
    exclude,
  );
  return hit ? Math.max(0.3, hit.timeOfImpact - margin) : maxLength;
}

/** Capsule and eye heights per avatar body (GAMEPLAY_SPEC §3: eyes 1.65 m / 1.58 m). */
export function playerConfigFor(body: 'male' | 'female'): PlayerConfig {
  const eyeHeight = body === 'female' ? 1.58 : 1.65;
  return { ...DEFAULT_PLAYER, eyeHeight, height: eyeHeight + 0.1 };
}
