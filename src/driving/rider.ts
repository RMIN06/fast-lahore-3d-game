import { SkinnedMesh, Vector3 } from 'three';
import type { MeshStandardMaterial, Object3D } from 'three';
import { newPosture } from '../minigames/sports/body';
import type { Feet } from '../minigames/sports/body';
import { Players } from '../minigames/sports/players';
import type { Figure } from '../minigames/sports/players';
import type { Avatar } from '../systems/save';
import { wheelPlace } from './cabin';
import { catchesDash } from './dash';
import type { Motion } from './motion';
import {
  besideDoor,
  facingDoor,
  otherDoor,
  partsIn,
  partsOut,
} from './approach';
import { BUILD } from './cut';
import { SPECS } from './specs';
import type { VehicleSpec } from './specs';

// The player at the wheel: hands on the rim or the bars, feet on pedals, pegs or
// the ground, and the way in and out. All places are in the frame of the vehicle
// (x to the nose, y up, z to its right); the same for every body, tall or small.

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
/** Hips of somebody who stands (m, of a 1.75 m person). */
const STANDS = 0.947;
/** How far a door opens (rad, model.ts), and its inner handle from the hinge (m). */
const DOOR = 1.05,
  HANDLE = 0.52;

const clamp = (v: number, a = 0, b = 1) => Math.min(Math.max(v, a), b);
const soft = (k: number) => {
  const t = clamp(k);
  return t * t * (3 - 2 * t);
};
/** 0..1 while k goes from a to b. */
const part = (k: number, a: number, b: number) => soft((k - a) / (b - a));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** What the hands and feet aim at, reused every picture. */
interface Pose {
  /** Feet of the figure and the way it looks (three.js yaw in the vehicle). */
  x: number;
  z: number;
  yaw: number;
  /** Hips over the ground (m) and how far they lean. */
  hips: number;
  lean: number;
  spine: number;
  bend: number;
  turn: number;
  hands: [Vector3, Vector3];
  reach: [number, number];
  feet: [Vector3, Vector3];
  toes: [number, number];
  /** How far each foot has come from the ground to the floor of the car. */
  sat: [number, number];
}

const FORWARD = -Math.PI / 2;

/** How many can be taken along. */
export const seatsOf = (spec: VehicleSpec): number =>
  spec.kind === 'bike' ? 1 : 3;
/** Hips of a passenger: 1 beside the driver (or behind, on a motorbike), 2 and 3 on the back seat. */
export function placeOf(
  { kind, seat: [x, y, z] }: VehicleSpec,
  seat: number,
): readonly [number, number, number] {
  if (kind === 'bike') return [x - 0.42, y + 0.05, 0];
  if (seat === 1) return [x, y, -z];
  return [x - 0.84, y + 0.03, seat === 2 ? -z : z];
}

/** The vehicle for the one on that seat: with the seat and the door of their own. */
export function seatSpec(spec: VehicleSpec, seat: number): VehicleSpec {
  const own = placeOf(spec, seat);
  const [x, , z] = own;
  const side = z < 0 ? -1 : 1;
  return {
    ...spec,
    seat: own,
    door:
      spec.kind === 'bike'
        ? [spec.door[0] - 0.42, spec.door[1]]
        : [spec.door[0] + x - spec.seat[0], side * Math.abs(spec.door[1])],
  };
}

export class Rider {
  private readonly players = new Players();
  readonly figure: Figure;
  private readonly posture = newPosture();
  private readonly walk: Feet = {
    at: [V(-0.11), V(0.11)],
    yaw: [0, 0],
    pitch: [0, 0],
  };
  private readonly look = V(0, 0, -1);
  private readonly pose: Pose = {
    x: 0,
    z: 0,
    yaw: FORWARD,
    hips: STANDS,
    lean: 0,
    spine: 0,
    bend: 0,
    turn: 0,
    hands: [V(), V()],
    reach: [1, 1],
    feet: [V(), V()],
    toes: [0, 0],
    sat: [1, 1],
  };
  /** 1: a foot on the ground beside a motorbike that stands. */
  private foot = 1;
  private gaze = 0;

  constructor(avatar: Avatar) {
    this.figure = this.players.figure({
      id: 'driver',
      body: avatar.body,
      shirt: avatar.outfitColor,
      avatar,
    });
    this.figure.group.visible = false;
  }

  private inside = false;
  /** @param inside only the hands and legs are seen: the eyes are in the head. */
  show(on: boolean, inside: boolean): void {
    this.figure.group.visible = on;
    this.inside = inside;
    const head = this.figure.solver.joints.get('head')?.bone;
    head?.scale.setScalar(inside ? 0.001 : 1);
  }

  /** Hands and knees take a little light from the dials: with a material of their own. */
  private cloth: MeshStandardMaterial | undefined;
  private dress(): void {
    this.figure.group.traverse((o) => {
      if (this.cloth || !(o instanceof SkinnedMesh)) return;
      const shared = o.material as MeshStandardMaterial;
      const own = shared.clone();
      // The clone leaves these two behind.
      own.onBeforeCompile = shared.onBeforeCompile;
      own.customProgramCacheKey = shared.customProgramCacheKey;
      o.material = this.cloth = catchesDash(own);
    });
  }

  /** Between the eyes, in the world. */
  eyes(yaw: number, out: Vector3): Vector3 | undefined {
    const head = this.figure.solver.joints.get('head')?.bone;
    if (!head) return undefined;
    head.updateWorldMatrix(true, false);
    out.setFromMatrixPosition(head.matrixWorld);
    out.x += Math.cos(yaw) * 0.11;
    out.z -= Math.sin(yaw) * 0.11;
    out.y += 0.1;
    return out;
  }

  sit(to: Object3D): void {
    if (this.figure.group.parent !== to) to.add(this.figure.group);
  }

  /**
   * @param k 0 stands beside the door, 1 sits. @param stand of the motorbike.
   */
  update(
    spec: VehicleSpec,
    m: Motion,
    k: number,
    stand: number,
    glance: number,
    dt: number,
  ): void {
    if (!this.cloth) this.dress();
    if (spec.kind === 'bike') this.onBike(spec, m, k, dt);
    else this.inCar(spec, m, k);
    this.gaze += (glance - this.gaze) * Math.min(1, dt * 6);
    this.apply(k, stand);
    this.figure.tick?.(dt);
  }

  private beside:
    | { spec: VehicleSpec; seat: number; other: boolean; own: VehicleSpec }
    | undefined;
  /**
   * A friend who is taken along: hands on the knees, feet on the floor or the pegs.
   * @param k 0 stands beside the door, 1 sits. @param other by the door on the other side.
   */
  along(
    spec: VehicleSpec,
    m: Motion,
    seat: number,
    glance: number,
    dt: number,
    k = 1,
    other = false,
  ): void {
    if (!this.cloth) this.dress();
    if (
      this.beside?.spec !== spec ||
      this.beside.seat !== seat ||
      this.beside.other !== other
    ) {
      const own = seatSpec(spec, seat);
      this.beside = { spec, seat, other, own: other ? otherDoor(own) : own };
    }
    const { own } = this.beside;
    const [x, y, z] = own.seat;
    const p = this.pose;
    const bike = spec.kind === 'bike';
    if (bike) this.onBike(own, m, k, dt);
    else this.inCar(own, m, k);
    const front = !bike && seat === 1;
    const late = part(k, 0.7, 1);
    for (const side of [0, 1] as const) {
      const out = side ? 1 : -1;
      this.knee.set(x + 0.34, y + 0.17, z + out * 0.13);
      p.hands[side].lerp(this.knee, bike ? late : this.grab[side]);
      if (bike)
        p.feet[side].lerp(this.knee.set(x + 0.32, 0.32, out * 0.17), late);
      else p.feet[side].x -= (front ? 0 : 0.2) * p.sat[side];
      p.toes[side] *= 1 - late;
    }
    this.gaze += (glance - this.gaze) * Math.min(1, dt * 6);
    this.apply(k, 0);
    this.figure.tick?.(dt);
  }
  private readonly knee = V();
  /** How far each hand has come from the door to where it stays. */
  private readonly grab: [number, number] = [1, 1];
  private lastK = 0;

  private inCar(spec: VehicleSpec, m: Motion, k: number): void {
    const p = this.pose;
    const [sx, sy, sz] = spec.seat;
    const [dx, dz] = spec.door;
    // In from the right side of the car, or from the left: all the other way round.
    const out = dz < 0 ? -1 : 1;
    const [bx, bz] = besideDoor(spec);
    // Body first, sideways; it turns to the front while it goes down.
    const go = part(k, 0.12, 0.82),
      down = part(k, 0.2, 0.78),
      turn = part(k, 0.3, 0.95);
    p.x = mix(bx, sx, go);
    p.z = mix(bz, sz, go);
    p.yaw = mix(facingDoor(spec) - (out < 0 ? 2 * Math.PI : 0), FORWARD, turn);
    p.hips = mix(STANDS, sy, down);
    const duck = Math.sin(Math.PI * part(k, 0.08, 0.9));
    p.lean = mix(0, -0.2, down) + 0.3 * duck;
    p.spine = mix(0, 0.06, down) + 0.45 * duck;
    p.bend = -m.lean * 0.6;
    p.turn = 0;
    const floor = spec.kind === 'suv' ? 0.33 : 0.25;
    // The foot nearer to the car goes in first, the other one last.
    const first = part(k, 0.15, 0.6),
      last = part(k, 0.55, 1);
    for (const s of [0, 1] as const) {
      const leads = (s === 0) === out > 0;
      const f = leads ? first : last;
      p.sat[s] = f;
      p.feet[s].set(
        mix(
          bx + (s ? out : -out) * 0.11,
          sx + (s ? 0.62 + m.gas * 0.03 : 0.6),
          f,
        ),
        mix(0, floor + 0.05 + s * 0.01, f) +
          (leads ? 0.3 : 0.26) * Math.sin(Math.PI * f),
        mix(bz, sz + (s ? 0.1 : -0.12), f),
      );
    }
    p.toes[0] = -0.45 * p.sat[0];
    p.toes[1] = (-0.5 + m.gas * 0.22) * p.sat[1];
    // Ten to two on the wheel, and round with it as far as arms go.
    const w = wheelPlace(spec);
    const round = clamp(-m.steer * 4.2, -0.95, 0.95);
    // The hand on the side of the door pulls it shut, or pushes it open, and goes with it.
    const swings =
      DOOR * (k < this.lastK ? partsOut(spec, 1 - k) : partsIn(spec, k)).door;
    this.lastK = k;
    const hinge = BUILD[spec.kind]!.door[0] + sx - SPECS[spec.kind].seat[0];
    for (const s of [0, 1] as const) {
      const a = (s ? 1.2 : -1.2) + round;
      const y = Math.cos(a) * w.r,
        z = Math.sin(a) * w.r;
      const h = p.hands[s];
      h.set(
        w.x + y * Math.sin(w.tilt) - 0.012,
        w.y + y * Math.cos(w.tilt),
        w.z + z,
      );
      // Before that: one on the door, one on the roof.
      const door = (s === 1) === out > 0;
      const grab = (this.grab[s] = door ? part(k, 0.87, 1) : part(k, 0.7, 1));
      const pull = door ? part(k, 0.58, 0.72) : 0;
      const hx = door ? dx + 0.05 : sx + 0.15,
        hy = door ? 0.98 : Math.min(1.4, spec.height - 0.06),
        hz = out * (door ? Math.abs(dz) - 0.3 : spec.half[1] - 0.06);
      h.set(
        mix(mix(hx, hinge - HANDLE * Math.cos(swings), pull), h.x, grab),
        mix(mix(hy, sy + 0.24, pull), h.y, grab),
        mix(
          mix(
            hz,
            out * (spec.half[1] - 0.13 + HANDLE * Math.sin(swings)),
            pull,
          ),
          h.z,
          grab,
        ),
      );
      p.reach[s] = Math.max(
        grab,
        part(k, 0, 0.12) * (1 - part(k, 0.5, 0.65)) * (door ? 1 : 0.9),
      );
    }
  }

  private onBike(spec: VehicleSpec, m: Motion, k: number, dt: number): void {
    const p = this.pose;
    const [sx, sy] = spec.seat;
    const [dx, dz] = spec.door;
    const slow = Math.abs(m.ahead) < 1.1 && !m.airborne;
    this.foot += ((slow ? 1 : 0) - this.foot) * Math.min(1, dt * 7);
    const over = part(k, 0.12, 0.85);
    p.x = mix(dx, sx, over);
    p.z = mix(dz * 0.85, 0, over);
    // Beside it, looking half to the front; then along.
    p.yaw = mix(FORWARD - 0.75, FORWARD, part(k, 0.1, 0.7));
    p.hips = mix(STANDS, sy, over) + 0.05 * Math.sin(Math.PI * over);
    // Whoever looks through these eyes sits up: else the bars slip out of the picture.
    const calm = this.inside ? 0 : clamp(Math.abs(m.ahead) / 14);
    p.lean = mix(0.05, 0.1 + 0.08 * calm, over);
    p.spine = mix(
      0.1,
      0.2 + 0.16 * calm + m.gas * 0.03 - m.braking * 0.06,
      over,
    );
    // The body stays a little more upright than the bike.
    p.bend = m.lean * 0.18 * over;
    p.turn = 0;
    const left = p.feet[0],
      right = p.feet[1];
    left.set(
      mix(-0.02, 0.1, this.foot),
      mix(0.3, 0, this.foot),
      mix(-0.17, -0.34, this.foot),
    );
    left.x = mix(dx + 0.1, left.x, over);
    left.z = mix(dz * 0.9, left.z, part(k, 0.6, 1));
    left.y *= part(k, 0.6, 1);
    // The right leg swings over the seat behind.
    const swing = part(k, 0.15, 0.72);
    right.set(-0.02, 0.3, 0.17);
    const lift = Math.sin(Math.PI * clamp(swing * 1.02));
    right.x = mix(dx - 0.12, -0.02, swing) - 0.55 * lift;
    right.y = mix(0, 0.3, swing) + 0.92 * lift;
    right.z = mix(dz * 0.95, 0.17, swing);
    p.toes[0] = mix(0.05, 0, this.foot);
    p.toes[1] = 0.05 + 0.5 * lift;
    // Both hands at the grips, which turn with the fork.
    const bars = m.steer * 0.8,
      c = Math.cos(bars),
      s = Math.sin(bars);
    for (const side of [0, 1] as const) {
      const z = side ? 0.32 : -0.32,
        x = -0.145;
      p.hands[side].set(0.36 + x * c + z * s, 1.015, -x * s + z * c);
      p.reach[side] = side ? part(k, 0.05, 0.5) : part(k, 0, 0.18);
    }
  }

  private apply(k: number, stand: number): void {
    const p = this.pose,
      q = this.posture;
    const { group, solver } = this.figure;
    const size = solver.scale;
    group.position.set(p.x, 0, p.z);
    // Beside a leaning motorbike the ground is not where its frame has it.
    if (stand > 0)
      group.position.y = -p.z * Math.sin(stand * 0.131) * (1 - k) * -1;
    group.rotation.y = p.yaw;
    const cos = Math.cos(p.yaw),
      sin = Math.sin(p.yaw);
    const local = (v: Vector3, out: Vector3) => {
      const dx = v.x - p.x,
        dz = v.z - p.z;
      out.set(dx * cos - dz * sin, v.y, dx * sin + dz * cos).divideScalar(size);
    };
    q.hip.set(0, p.hips / size - STANDS, 0);
    q.hipTurn.set(p.lean, 0, 0);
    q.spine.set(p.spine, p.turn, p.bend);
    for (const s of [0, 1] as const) {
      local(p.hands[s], q.hands[s]);
      local(p.feet[s], q.feet[s]);
      q.reach[s] = p.reach[s];
      q.curl[s] = 0.25 + 0.65 * p.reach[s];
      q.step[s] = 1;
      q.toeDown[s] = p.toes[s];
      q.elbows[s].set(s ? 0.5 : -0.5, -1, 0.35);
      q.twist[s] = 0.9 * p.reach[s];
      q.wrist[s] = 0;
    }
    this.look.set(-Math.sin(this.gaze), -0.06, -Math.cos(this.gaze));
    solver.solve(q, this.walk, this.look, 0, 0);
  }

  dispose(): void {
    this.figure.group.removeFromParent();
    this.cloth?.dispose();
    this.players.dispose();
  }
}
