import { Meter } from '../state/health-store';
import { hash, rng } from '../systems/npc';
import type { Vec3 } from '../systems/npc';
import { Mover, STEP, stepShare } from './mover';
import type { Ring } from './mover';
import { BLOWS, GIVES_UP, meets, SITS, STRENGTH, WARNING } from './rules';
import type { Blow } from './rules';

// The man who was hit: he steps back, fights or runs for a guard, always the
// same one in the same way. Nobody dies and nobody lies still: at the end of his
// strength he sits on the ground for a while, holds his arm, gets up and leaves.

export type Mood = 'back' | 'fight' | 'run';
const own = (id: string, what: string) => rng(hash(`${what}:${id}`))();
/** Half of them step back, 35 % fight, 15 % run for a guard. */
export function moodOf(id: string): Mood {
  const r = own(id, 'fight');
  return r < 0.5 ? 'back' : r < 0.85 ? 'fight' : 'run';
}
export const strengthOf = (id: string): number =>
  Math.round(STRENGTH[0] + own(id, 'strength') * (STRENGTH[1] - STRENGTH[0]));

/** How long the clips are (s); art/acts_fight.py has the same numbers. */
export const HURT = 0.45;
/** Down to the ground, and up again. */
export const DOWN = 0.9,
  UP = 1.5;
const LIES = DOWN + SITS + UP;

/** He stands this far from the player to hit (m), and comes after nobody further than that. */
const NEAR = 0.84,
  CHASE = 12;
const COMES = 1.7,
  FLEES = 4.4,
  FLEES_FOR = 18;
/** Who steps back wants this much room (m), and goes no further than so many steps. */
const ROOM = 2.3,
  STEPS = 12;
/** Between two blows of his (s): from, and up to so much more. */
const WAITS = 0.65,
  WAITS_MORE = 0.9;
/** With his hands up after the fight, before he goes (s). */
const LOWERS = 1.6;

type Phase =
  | 'hurt'
  | 'ready'
  | 'warn'
  | 'blow'
  | 'hands'
  | 'step'
  | 'flee'
  | 'down'
  | 'leave';

export class Opponent extends Mover {
  readonly meter: Meter;
  readonly mood: Mood;
  phase: Phase = 'ready';
  /** He has given up, or it is over: he hits nobody any more. */
  tame = false;
  private t = 0;
  private waits = WAITS;
  private next: Blow = 'punch';
  private landed = false;
  private steps = 0;
  private stepX = 0;
  private stepZ = 0;
  private stepWay = 0;
  private stepped = 0;
  private fled = 0;
  private over = false;
  private readonly r: () => number;

  constructor(
    id: string,
    at: Vec3 | readonly [number, number, number],
    yaw: number,
    ring: Ring,
    mood = moodOf(id),
    strength = strengthOf(id),
  ) {
    super(id, at[0], at[1], at[2], yaw, ring);
    this.mood = mood;
    this.meter = new Meter(strength);
    this.r = rng(hash(`blows:${id}`));
  }

  /** Sits on the ground, or is on the way home. */
  get out(): boolean {
    return this.phase === 'down' || this.phase === 'leave';
  }
  /** Shows that a blow comes. */
  get warns(): boolean {
    return this.phase === 'warn';
  }

  private to(phase: Phase): void {
    this.phase = phase;
    this.t = 0;
  }

  /** A blow of the player has met him; false: it does not count. */
  hit(blow: Blow, fromX: number, fromZ: number): boolean {
    if (this.out || this.over) return false;
    const rule = BLOWS[blow];
    this.face(fromX, fromZ);
    if (this.meter.hurt(rule.theirs)) {
      this.tame = true;
      this.to('down');
      return true;
    }
    if (this.meter.value <= GIVES_UP) this.tame = true;
    this.to('hurt');
    this.push(fromX, fromZ, rule.back);
    return true;
  }

  private push(fromX: number, fromZ: number, way: number): void {
    const dx = this.x - fromX,
      dz = this.z - fromZ,
      d = Math.hypot(dx, dz);
    this.stepX = d > 0.01 ? dx / d : Math.sin(this.yaw);
    this.stepZ = d > 0.01 ? dz / d : Math.cos(this.yaw);
    this.stepWay = way;
    this.stepped = 0;
  }
  /** The feet go back as the clip has it. */
  private slide(): void {
    const share = stepShare(this.t) * this.stepWay;
    const more = share - this.stepped;
    this.stepped = share;
    if (more > 0) this.shift(this.stepX * more, this.stepZ * more);
  }

  /** It is over: hands down, and back to the day. */
  end(): void {
    if (this.over) return;
    this.over = this.tame = true;
    if (!this.out && this.phase !== 'hurt') this.to('hands');
  }

  private settle(): void {
    if (this.tame || this.mood === 'back') this.to('hands');
    else if (this.mood === 'run') this.to('flee');
    else {
      this.waits = WAITS * 0.6 + this.r() * WAITS_MORE;
      this.to('ready');
    }
  }

  /** `plan`: where his day has him by now. */
  update(
    dt: number,
    me: { x: number; y: number; z: number },
    plan: Vec3,
    planSits: boolean,
  ): void {
    this.begin();
    this.t += dt;
    const d = Math.hypot(me.x - this.x, me.z - this.z);
    switch (this.phase) {
      case 'hurt': {
        const far = this.stepWay > 0.3;
        this.slide();
        this.show(far ? 'fight.stagger' : 'fight.hit', this.t);
        if (this.t >= (far ? STEP.whole : HURT)) this.settle();
        return;
      }
      case 'ready':
        this.face(me.x, me.z);
        if (this.tame) return this.settle();
        if (d > CHASE || Math.abs(me.y - this.y) > 1.2) {
          this.show('fight.ready', this.t);
          return;
        }
        if (d > NEAR + 0.12) {
          const pace = d > 3 ? COMES * 1.8 : COMES;
          const step = Math.min(pace * dt, d - NEAR);
          const x = this.x,
            z = this.z;
          if (this.shift(((me.x - x) / d) * step, ((me.z - z) / d) * step)) {
            this.moved = step;
            this.state = pace > 2.4 ? 'run' : 'walk';
          } else this.show('fight.ready', this.t);
          this.t = Math.min(this.t, this.waits * 0.6);
          return;
        }
        this.show('fight.ready', this.t);
        if (this.t > this.waits) {
          this.next = this.r() < 0.3 ? 'kick' : 'punch';
          this.ring.sound('fx-fight-breath', this.x, this.y + 1.5, this.z, 0.8);
          this.to('warn');
        }
        return;
      case 'warn':
        this.face(me.x, me.z);
        if (this.tame) return this.settle();
        this.show('fight.warn', this.t);
        if (this.t >= WARNING) {
          this.landed = false;
          this.ring.sound('fx-fight-cloth', this.x, this.y + 1.2, this.z);
          this.to('blow');
        }
        return;
      case 'blow': {
        // From here on he looks where he looked: who jumps aside is past it.
        const rule = BLOWS[this.next];
        this.show(this.next === 'kick' ? 'fight.kick' : 'fight.cross', this.t);
        if (!this.landed && this.t >= rule.hits) {
          this.landed = true;
          if (
            !this.over &&
            Math.abs(me.y - this.y) < 1 &&
            meets(rule, this.x, this.z, this.yaw, me.x, me.z)
          )
            this.ring.strike(this.next, this.x, this.z);
        }
        if (this.t >= rule.whole) {
          this.waits = WAITS + this.r() * WAITS_MORE;
          if (this.tame) this.settle();
          else this.to('ready');
        }
        return;
      }
      case 'hands':
        this.face(me.x, me.z);
        this.show('fight.hands', this.t);
        if (this.over) {
          if (this.t > LOWERS) this.to('leave');
        } else if (d < ROOM && this.steps < STEPS && this.t > 0.12) {
          const bx = (this.x - me.x) / (d || 1),
            bz = (this.z - me.z) / (d || 1);
          if (
            this.ring.free(
              this.x + bx * STEP.way,
              this.y,
              this.z + bz * STEP.way,
              this.x,
              this.z,
            )
          ) {
            this.steps += 1;
            this.push(me.x, me.z, STEP.way);
            this.to('step');
          }
        }
        return;
      case 'step':
        this.slide();
        this.show('fight.stepback', this.t);
        if (this.t >= STEP.whole) this.to('hands');
        return;
      case 'flee': {
        if (this.over) return this.to('leave');
        if (this.fled > FLEES_FOR) {
          this.face(me.x, me.z);
          return;
        }
        const step = FLEES * dt;
        const away = Math.atan2(this.x - me.x, this.z - me.z);
        // Along the wall when it is in the way.
        for (const side of [0, 0.5, -0.5, 1.1, -1.1]) {
          const ux = Math.sin(away + side),
            uz = Math.cos(away + side);
          if (
            !this.ring.free(
              this.x + ux * 0.6,
              this.y,
              this.z + uz * 0.6,
              this.x,
              this.z,
            ) ||
            !this.shift(ux * step, uz * step)
          )
            continue;
          this.yaw = Math.atan2(-ux, -uz);
          this.moved = step;
          this.state = 'run';
          this.fled += step;
          return;
        }
        // In a corner: hands up.
        this.tame = true;
        this.to('hands');
        return;
      }
      case 'down':
        this.show('fight.down', this.t);
        if (this.t >= LIES) this.to('leave');
        return;
      case 'leave':
        this.goHome(plan, planSits, dt);
        return;
    }
  }
}
