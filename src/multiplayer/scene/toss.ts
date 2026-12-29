import type { Camera, Object3D } from 'three';
import { onFoot } from '../../driving/bump';
import type { OnFoot, Push } from '../../driving/bump';
import { driver } from '../../driving/hook';
import { fighting } from '../../fight/hook';
import { fxPlay } from '../../fx/sound';
import { physicsRef, useMiniGameStore } from '../../state/minigame-store';
import { usePlayerStore } from '../../state/player-store';
import { useTaskStore } from '../../state/task-store';
import { knockAt, newMoment, planKnock } from '../../systems/bodies/knock';
import type { Knock, KnockMoment, KnockPlan } from '../../systems/bodies/knock';
import type { CharacterRig } from '../../world/character-mesh';
import { FIRST_DELAY_MS } from '../net/track';
import type { Note } from '../net/notes';
import { useRoomStore, wire } from '../store';

// The vehicle of a friend runs into another friend: he is thrown up a little,
// lands, and stands up again. The page of the driver sees it and says it; every
// page then plays the same push. Whoever was hit moves his own player, and the
// others follow him again as soon as he stands.

type Toss = Extract<Note, { k: 'toss' }>;
interface Point {
  x: number;
  z: number;
}

/** Nothing hits him again so soon after he stands: after a step, after a fall (s). */
const REST_STEP = 0.3,
  REST_FALL = 3;
/** His own news comes later than the picture of the push; so long it is waited for (s). */
const WAITS = 1.4;
/** He is where the news says, nearly (m). */
const NEAR = 0.4;
/** Farther than this from the push somebody has put him elsewhere (m). */
const ELSEWHERE = 14;
/** The driver must be near whom he hits (m). */
const REACH = 25;

const restOf = (plan: KnockPlan) =>
  plan.seconds + (plan.kind === 'stumble' ? REST_STEP : REST_FALL);

/** A friend as he is drawn while he flies: from the place of the push until his own news has come. */
export class Flight {
  readonly plan: KnockPlan;
  readonly at = newMoment();
  private t = 0;
  /** What is left of the way back to his own place, once he stands (m). */
  private offX = 0;
  private offZ = 0;
  private back = false;

  constructor(
    knock: Knock,
    private readonly x: number,
    private readonly z: number,
  ) {
    this.plan = planKnock(knock);
  }
  get flies() {
    return this.t < this.plan.seconds;
  }
  /** Moves `p`, his own place as the news tells it, to where he is drawn; false when it is over. */
  step(dt: number, p: Point): boolean {
    this.t += dt;
    const { plan, at } = this;
    knockAt(plan, this.t, at);
    const x = this.x + at.x,
      z = this.z + at.z;
    if (Math.hypot(p.x - this.x, p.z - this.z) > ELSEWHERE) return false;
    if (!this.back) {
      this.offX = x - p.x;
      this.offZ = z - p.z;
      this.back =
        !this.flies &&
        (Math.hypot(this.offX, this.offZ) < NEAR ||
          this.t > plan.seconds + WAITS);
    } else {
      const k = Math.exp(-4 * dt);
      this.offX *= k;
      this.offZ *= k;
      if (Math.hypot(this.offX, this.offZ) < 0.02) return false;
    }
    p.x += this.offX;
    p.z += this.offZ;
    return true;
  }
}

/** Your own body: the keys of walking wait, the way goes round walls as always. */
class OwnFlight {
  private readonly plan: KnockPlan;
  private readonly at = newMoment();
  private readonly part: NonNullable<typeof fighting.own>;
  private t = 0;
  private x = 0;
  private z = 0;

  constructor(knock: Knock, yaw: number) {
    this.plan = planKnock(knock);
    this.part = { time: 0, yaw, still: true, move: undefined };
    fighting.own = this.part;
  }
  /** False when he stands again. */
  step(dt: number, look: number, camera: Camera): boolean {
    const { at, part } = this;
    // A fight, a chair or a car has taken the body.
    if (fighting.own !== part || !free()) return false;
    this.t += dt;
    knockAt(this.plan, this.t, at);
    if (at.done) return false;
    const vx = (at.x - this.x) / Math.max(dt, 1e-3),
      vz = (at.z - this.z) / Math.max(dt, 1e-3);
    this.x = at.x;
    this.z = at.z;
    const speed = Math.hypot(vx, vz);
    const sin = Math.sin(look),
      cos = Math.cos(look);
    part.move =
      speed > 0.02
        ? {
            forward: (-vx * sin - vz * cos) / speed,
            right: (vx * cos - vz * sin) / speed,
            speed,
          }
        : undefined;
    if (usePlayerStore.getState().mode === 'first') {
      // The eyes go along, but the picture does not turn over.
      camera.position.y += Math.max(height(at), -0.75);
      camera.rotateZ(0.16 * at.tuck * at.free);
    }
    return true;
  }
  end() {
    if (fighting.own === this.part) fighting.own = undefined;
  }
}
const STANDING = newMoment().centre;
/** How far the body is above where it would be if it stood (m). */
const height = (at: KnockMoment) =>
  at.free ? (at.centre - STANDING) * at.free : at.y;

/** On his own feet, with nothing else to do. */
const free = () => {
  const { active } = useMiniGameStore.getState();
  return !driver.seat && !useTaskStore.getState().seated && !active;
};

/** The body of `feature/feel-bodies` turns and lifts itself; without it, it is only lifted. */
type Knockable = Omit<CharacterRig, 'knock' | 'knocked'> & {
  knock?: (knock: Knock) => unknown;
  readonly knocked?: number;
};
const throwBody = (rig: Knockable | undefined, knock: Knock) =>
  rig?.knock?.(knock);
/** Seconds until he stands again. */
export const knockedOf = (rig: Knockable) => rig.knocked ?? 0;

export interface Body {
  id: string;
  rig: CharacterRig;
  feet: readonly [number, number, number];
}

/** All pushes of the room. */
export class Tosses {
  private readonly flights = new Map<string, Flight>();
  /** Until when nobody hits him again (s of `clock`). */
  private readonly rests = new Map<string, number>();
  private readonly waiting: { at: number; note: Toss; from: string }[] = [];
  private own: OwnFlight | undefined;
  private clock = 0;
  private readonly stop: () => void;

  constructor(
    /** Friends who are drawn on their own feet, and play no match. */
    private readonly bodies: () => Iterable<Body>,
    private readonly placeOf: (id: string) => Readonly<Point> | undefined,
    private readonly own3d: () => Object3D | undefined,
    /** So much later than its news a friend is drawn here (ms). */
    private readonly delayOf: (id: string) => number | undefined = () =>
      undefined,
  ) {
    onFoot.list = () => this.near();
    onFoot.hit = (id, push) => this.hit(id, push);
    this.stop = wire.onNote((from, note) => {
      // The vehicle of the driver is drawn so much later here.
      if (note.k === 'toss')
        this.waiting.push({
          at: performance.now() + (this.delayOf(from) ?? FIRST_DELAY_MS),
          note,
          from,
        });
    });
  }

  private readonly found: OnFoot[] = [];
  private near(): readonly OnFoot[] {
    const { found } = this;
    let n = 0;
    for (const { id, feet } of this.bodies()) {
      if (this.resting(id)) continue;
      const p = (found[n++] ??= { id, x: 0, y: 0, z: 0 });
      p.id = id;
      [p.x, p.y, p.z] = feet;
    }
    found.length = n;
    return found;
  }
  private resting = (id: string) => (this.rests.get(id) ?? 0) > this.clock;

  /** Your vehicle has run into him. */
  private hit(id: string, push: Push) {
    const body = [...this.bodies()].find((b) => b.id === id);
    if (!body) return;
    const short = (v: number) => Math.round(v * 100) / 100;
    const note: Toss = {
      k: 'toss',
      to: id,
      x: short(body.feet[0]),
      z: short(body.feet[2]),
      vx: short(push.vx),
      vz: short(push.vz),
      seed: short(Math.random()),
    };
    wire.sendNote(note);
    this.begin(note);
  }

  private begin(note: Toss) {
    const { to } = note;
    if (to === useRoomStore.getState().you) return this.beginOwn(note);
    const body = [...this.bodies()].find((b) => b.id === to);
    if (!body || this.resting(to)) return;
    const flight = new Flight(note, note.x, note.z);
    this.flights.set(to, flight);
    this.rests.set(to, this.clock + restOf(flight.plan));
    throwBody(body.rig, note);
    this.sound(flight.plan, [note.x, body.feet[1] + 0.8, note.z]);
  }
  private beginOwn(note: Toss) {
    const { player } = physicsRef.current ?? {};
    const body = this.own3d();
    if (!player || !body || this.own || this.resting(note.to)) return;
    if (!free() || fighting.own) return;
    const plan = planKnock(note);
    this.rests.set(note.to, this.clock + restOf(plan));
    this.own = new OwnFlight(note, body.rotation.y);
    throwBody(body.userData['rig'] as CharacterRig | undefined, note);
    const [x, y, z] = player.feet();
    this.sound(plan, [x, y + 0.8, z]);
  }
  private sound(plan: KnockPlan, at: [number, number, number]) {
    if (plan.kind === 'stumble') return;
    fxPlay('fx-drive-bump', { at, gain: 0.35 });
    fxPlay('fx-drive-thud', {
      at,
      gain: 0.3 + 0.08 * plan.speed,
      delay: plan.air,
    });
  }

  /** Before the friends are drawn. */
  update(dt: number, camera: Camera) {
    this.clock += dt;
    const now = performance.now();
    while (this.waiting[0] && this.waiting[0].at <= now) {
      const { note, from } = this.waiting.shift()!;
      const at = this.placeOf(from);
      if (at && Math.hypot(at.x - note.x, at.z - note.z) < REACH)
        this.begin(note);
    }
    if (this.own) {
      const look = physicsRef.current?.player.yaw() ?? 0;
      if (!this.own.step(dt, look, camera)) {
        this.own.end();
        this.own = undefined;
      }
    }
  }

  /** Puts `p` where he is drawn; true while he flies or gets up. */
  place(id: string, dt: number, p: Point): boolean {
    const flight = this.flights.get(id);
    if (!flight) return false;
    if (!flight.step(dt, p)) this.flights.delete(id);
    return flight.flies;
  }
  /** Lifts a body that cannot do it by itself. */
  lift(id: string, rig: Knockable) {
    const at = this.flights.get(id)?.at;
    if (at && !rig.knock) rig.group.position.y += Math.max(0, height(at));
  }
  /** He sits down, drives, or is gone. */
  forget(id: string) {
    this.flights.delete(id);
  }

  dispose() {
    this.stop();
    this.own?.end();
    onFoot.list = onFoot.hit = undefined;
  }
}
