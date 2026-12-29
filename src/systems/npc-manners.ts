import { hash } from './npc';

// How people behave towards the player and each other when somebody comes too near:
// they see you coming, step aside when you run at them, are pushed half a step when you
// run into them and say so, and look after a car that goes by fast. Pure rules on plain
// numbers; src/game/Npcs.tsx draws what comes out. Nothing here changes the plan of the
// day: it is a small way beside it, and they come back.

/** Somebody who is drawn, as far as this needs to know. */
export interface Bystander {
  id: string;
  /** Feet, where the plan of the day has them. */
  at: readonly [number, number, number];
  /** Praying, or on a chair: they stay where they are. */
  stays: boolean;
  /** Praying: they do not even look. */
  prays: boolean;
}

/** Whoever comes: the player on foot. */
export interface Comer {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
}

/** A car or motorbike that somebody may look after. */
export type Passing = Comer;

/** What a bystander does now, on top of the plan. */
export interface Manner {
  /** Away from the plan (m). */
  x: number;
  z: number;
  /** Way made beside the plan since the last call (m). */
  moved: number;
  /** Look this way; undefined: as they were. */
  yaw: number | undefined;
  /** Whom the eyes follow. */
  eyes: 'player' | 'car' | undefined;
}

interface Own extends Manner {
  toX: number;
  toZ: number;
  phase: 'rest' | 'aside' | 'pushed' | 'back';
  t: number;
  /** Clock of the last thing said, and until when the eyes stay on somebody. */
  said: number;
  looks: number;
  sees: 'player' | 'car' | undefined;
  /** Faces the player until then. */
  faces: number;
  seen: number;
}

/** Faster than this somebody runs (m/s); slower than the other one they stand. */
export const RUNS = 3,
  MOVES = 0.4;
/** Nobody comes nearer to the middle of somebody than this (m). */
export const BODY = 0.5;
/** People step out of the way of a runner this far (m), of a walker so far. */
const CLEAR_RUN = 0.95,
  CLEAR_WALK = 0.68;
/** They see a runner coming so early, and a walker (s). */
const EARLY_RUN = 1.05,
  EARLY_WALK = 0.75;
/** Fastest and usual way beside the plan (m/s). */
const QUICK = 2.5,
  EASY = 1.35,
  HOME = 1.1;
/** Run into: thrown back so far (m), so fast (m/s). */
const PUSH = 0.42,
  THROWN = 2.8;
/** The same person complains again after this long (s). */
const AGAIN = 9;
/** Eyes: a runner is noticed from here (m), and a car above this speed (m/s) from there. */
const SEE_RUNNER = 9,
  SEE_CAR = 17,
  CAR_FAST = 7.5;
/** They look after it for this long (s). */
const AFTER_CAR = 2.6,
  AFTER_BUMP = 3.2;

const turnTo = (dx: number, dz: number) => Math.atan2(-dx, -dz);

export class Manners {
  private readonly people = new Map<string, Own>();
  private clock = 0;
  /** Told once when the player runs into somebody. */
  onBump: (id: string, x: number, y: number, z: number) => void = () =>
    undefined;
  /** Can somebody stand there, coming from here? */
  free: (
    x: number,
    y: number,
    z: number,
    fromX: number,
    fromZ: number,
  ) => boolean = () => true;

  of(id: string): Manner | undefined {
    return this.people.get(id);
  }

  /** `player` is undefined while nobody walks there: in a car, in a game, in the free camera. */
  update(
    dt: number,
    people: Iterable<Bystander>,
    player: Comer | undefined,
    car: Passing | undefined,
  ): void {
    this.clock += dt;
    const speed = player ? Math.hypot(player.vx, player.vz) : 0;
    const fast = car ? Math.hypot(car.vx, car.vz) : 0;
    for (const p of people) {
      let a = this.people.get(p.id);
      const x = p.at[0] + (a?.x ?? 0),
        y = p.at[1],
        z = p.at[2] + (a?.z ?? 0);
      if (a) a.moved = 0;
      if (car && fast > CAR_FAST && !p.prays && Math.abs(car.y - y) < 3) {
        const d = Math.hypot(car.x - x, car.z - z);
        // Not everybody turns the head for every car.
        if (d < SEE_CAR * (0.55 + 0.45 * habit(p.id))) {
          a ??= this.start(p.id);
          a.sees = 'car';
          a.looks = this.clock + AFTER_CAR;
        }
      }
      if (player && !p.prays && Math.abs(player.y - y) < 1.3) {
        const dx = x - player.x,
          dz = z - player.z;
        const d = Math.hypot(dx, dz);
        if (d < SEE_RUNNER) {
          const towards =
            speed > MOVES && (player.vx * dx + player.vz * dz) / speed / d;
          if (speed > RUNS && towards && towards > 0.8) {
            a ??= this.start(p.id);
            if (a.sees !== 'car' || a.looks < this.clock) {
              a.sees = 'player';
              a.looks = this.clock + 0.9;
            }
          }
          if (!p.stays && d < 6) a = this.meet(p, a, x, y, z, player, speed);
        }
      }
      if (a) this.on(p, a, dt, player, car);
    }
    for (const [id, a] of this.people)
      if (this.clock - a.seen > 1) this.people.delete(id);
  }

  /** Is the player about to walk into them, or in them already? */
  private meet(
    p: Bystander,
    a: Own | undefined,
    x: number,
    y: number,
    z: number,
    player: Comer,
    speed: number,
  ): Own | undefined {
    const dx = x - player.x,
      dz = z - player.z;
    const d = Math.hypot(dx, dz) || 1e-3;
    const runs = speed > RUNS;
    if (d < BODY) {
      if (runs && a?.phase !== 'pushed') {
        a ??= this.start(p.id);
        // Mostly the way the player ran, a little to the side they were hit on.
        const ux = (player.vx / speed) * 0.75 + (dx / d) * 0.5,
          uz = (player.vz / speed) * 0.75 + (dz / d) * 0.5;
        const l = Math.hypot(ux, uz) || 1;
        this.go(p, a, x + (ux / l) * PUSH, y, z + (uz / l) * PUSH, x, z);
        a.phase = 'pushed';
        a.t = 0;
        a.faces = this.clock + AFTER_BUMP;
        a.sees = 'player';
        a.looks = this.clock + AFTER_BUMP;
        if (this.clock - a.said > AGAIN) {
          a.said = this.clock;
          this.onBump(p.id, x, y, z);
        }
        return a;
      }
      if (a?.phase === 'pushed') return a;
    }
    if (a?.phase === 'aside' && a.t < 0.35) return a;
    if (speed < MOVES) {
      // Somebody stands in them: half a step away, no more.
      if (d >= BODY - 0.04) return a;
      a ??= this.start(p.id);
      const k = (BODY + 0.1) / d;
      this.go(p, a, player.x + dx * k, y, player.z + dz * k, x, z);
      a.phase = 'aside';
      a.t = 0;
      return a;
    }
    const ux = player.vx / speed,
      uz = player.vz / speed;
    const ahead = dx * ux + dz * uz,
      side = dx * -uz + dz * ux;
    const clear = runs ? CLEAR_RUN : CLEAR_WALK;
    if (
      ahead < -0.2 ||
      ahead > BODY + speed * (runs ? EARLY_RUN : EARLY_WALK) ||
      Math.abs(side) > clear - 0.12
    )
      return a;
    a ??= this.start(p.id);
    // To the side they are on already; the other one when a wall is there.
    const first = side >= 0 ? 1 : -1;
    for (const way of [first, -first]) {
      if (way !== first && ahead < 0.9) continue;
      const shift = way * clear - side;
      if (this.go(p, a, x - uz * shift, y, z + ux * shift, x, z)) {
        a.phase = 'aside';
        a.t = 0;
        return a;
      }
    }
    // No room on either side: back off, as far as it goes.
    if (this.go(p, a, x + ux * 0.5, y, z + uz * 0.5, x, z)) {
      a.phase = 'aside';
      a.t = 0;
    }
    return a;
  }

  private go(
    p: Bystander,
    a: Own,
    toX: number,
    y: number,
    toZ: number,
    fromX: number,
    fromZ: number,
  ): boolean {
    if (!this.free(toX, y, toZ, fromX, fromZ)) return false;
    a.toX = toX - p.at[0];
    a.toZ = toZ - p.at[2];
    return true;
  }

  private start(id: string): Own {
    const a: Own = {
      x: 0,
      z: 0,
      moved: 0,
      yaw: undefined,
      eyes: undefined,
      toX: 0,
      toZ: 0,
      phase: 'rest',
      t: 0,
      said: -Infinity,
      looks: 0,
      sees: undefined,
      faces: 0,
      seen: this.clock,
    };
    this.people.set(id, a);
    return a;
  }

  private on(
    p: Bystander,
    a: Own,
    dt: number,
    player: Comer | undefined,
    car: Passing | undefined,
  ): void {
    a.t += dt;
    a.eyes =
      a.looks > this.clock && (a.sees === 'car' ? car : player)
        ? a.sees
        : undefined;
    a.yaw =
      a.faces > this.clock && player
        ? turnTo(player.x - p.at[0] - a.x, player.z - p.at[2] - a.z)
        : undefined;
    if (p.stays) a.phase = 'back';
    if (a.phase !== 'rest') {
      const back = a.phase === 'back';
      const dx = (back ? 0 : a.toX) - a.x,
        dz = (back ? 0 : a.toZ) - a.z;
      const d = Math.hypot(dx, dz);
      const running = player && Math.hypot(player.vx, player.vz) > RUNS;
      const pace =
        a.phase === 'pushed'
          ? THROWN * Math.max(0.35, 1 - a.t * 2)
          : back
            ? HOME
            : running
              ? QUICK
              : EASY;
      const step = Math.min(d, pace * dt);
      if (d > 1e-4) {
        a.x += (dx / d) * step;
        a.z += (dz / d) * step;
        a.moved = step;
      }
      if (d - step < 0.01) {
        if (back) {
          a.phase = 'rest';
          a.x = a.z = 0;
        } else if (
          a.t > 0.7 &&
          (!player ||
            Math.hypot(
              p.at[0] - player.x + a.x / 2,
              p.at[2] - player.z + a.z / 2,
            ) > 1.5)
        ) {
          a.phase = 'back';
          a.t = 0;
        }
      }
    }
    a.seen =
      a.phase === 'rest' && a.looks < this.clock && this.clock - a.said > AGAIN
        ? a.seen
        : this.clock;
  }

  clear(): void {
    this.people.clear();
  }
}

/** 0..1, the same for the same person. */
const habits = new Map<string, number>();
function habit(id: string): number {
  let h = habits.get(id);
  if (h === undefined) {
    if (habits.size > 1000) habits.clear();
    habits.set(id, (h = (hash(`manner:${id}`) % 1000) / 1000));
  }
  return h;
}

/**
 * How fast somebody moves whose place is told only now and then (the player's, ten
 * times a second), and where they are in between.
 */
export class Movement {
  /** Written over every time. */
  readonly now: Comer = { x: 0, y: 0, z: 0, vx: 0, vz: 0 };
  private lastX = 0;
  private lastY = 0;
  private lastZ = 0;
  private since = 0;
  private known = false;

  update(dt: number, x: number, y: number, z: number): Comer {
    const { now } = this;
    this.since += dt;
    const dx = x - this.lastX,
      dz = z - this.lastZ;
    const far = Math.hypot(dx, dz);
    if (!this.known || far > 3 || Math.abs(y - this.lastY) > 3) {
      // Put somewhere else.
      now.vx = now.vz = 0;
      this.known = true;
    } else if (far > 0.004) {
      const k = this.since > 0 ? 0.6 / this.since : 0;
      now.vx = now.vx * 0.4 + dx * k;
      now.vz = now.vz * 0.4 + dz * k;
    } else if (this.since > 0.2) now.vx = now.vz = 0;
    else {
      // No news yet: they went on.
      now.x = this.lastX + now.vx * this.since;
      now.z = this.lastZ + now.vz * this.since;
      return now;
    }
    this.lastX = now.x = x;
    this.lastY = now.y = y;
    this.lastZ = now.z = z;
    this.since = 0;
    return now;
  }
}
