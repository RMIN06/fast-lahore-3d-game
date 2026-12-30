import type RAPIER from '@dimforge/rapier3d-compat';
import groundJson from '../../data/details/ground.json';
import type { Rapier, World } from '../systems/physics';
import { drawnGroundAt } from '../world/footing';
import { groundTypeAt, HARD, PLANTED } from '../world/ground-map';
import type { GroundMap } from '../world/ground-map';
import {
  FURNITURE_GROUPS,
  PAST_FURNITURE,
} from '../systems/furniture-colliders';
import { boxOf, boxOnBox } from './boxes';
import { boxOnCircle, boxOnLine } from './walls';
import type { Box2, Line } from './walls';
import { climb, plainContact } from './motion';
import type { Contact, GroundAt, Motion, Surroundings } from './motion';
import type { ExitWorld, Spot } from './exit';
import { light } from './light';
import { soft } from './soft';
import type { VehicleSpec } from './specs';

// The campus as a vehicle meets it: rays down for the ground, a box for the
// body against everything in the physics world, and the lines of walls.ts.

/** Somebody who stands or walks near the vehicle. */
export interface Person {
  x: number;
  y: number;
  z: number;
  r: number;
}

/** A vehicle that the physics world does not know: it slides, or lies on its side. */
export interface Loose {
  readonly id: string;
  readonly motion: Motion;
}
/** Who looks after them: fleet.ts. */
export interface LooseVehicles {
  /** Those that slide now. */
  readonly awake: readonly Loose[];
  /** Motorbikes that lie and rest: a vehicle pushes them on. */
  readonly low: readonly Loose[];
  /** The one with somebody at the wheel. */
  readonly driven: Loose | undefined;
  /** A row that shares one box gets one for each; false when it is none. */
  split(handle: number): boolean;
  /** Its box goes and it slides; undefined: too many slide already. */
  wake(id: string): Loose | undefined;
  gave(k: Contact, jx: number, jz: number, v: Motion): void;
}

/** A softer touch does not move what is parked (m/s); one that lies is moved by nearly any. */
const WAKE = 1.2,
  WAKE_LOW = 0.3;
const FEW = 24;
/** Lines this near are kept, until the vehicle is so far from where they were looked for (m). */
const NEAR = 16,
  AGAIN = 10;
const GROUND = groundJson as GroundMap;
/** Below this one is in a basement: no lawns, no paving. */
const CELLAR = -1;
/** Nothing higher over the wheels than this is a step of a stair (m); the point looked at lies so far behind its front. */
const CLIMBS = 1.6,
  INTO = 0.12;

export class Around implements Surroundings, ExitWorld {
  wet = 0;
  readonly people: Person[] = [];
  /** Names a parked vehicle by its collider. */
  nameOf: (handle: number, x: number, z: number) => string = () => '';
  /** Something that stands on the campus (bench, trunk, hedge), no wall of a building. */
  isThing: (handle: number) => boolean = () => false;
  /** Vehicles that can be pushed; without it all of them stand like walls. */
  loose: LooseVehicles | undefined;
  private readonly down: RAPIER.Ray;
  private readonly flat: RAPIER.Ray;
  private readonly near: Line[] = [];
  private nearX = 1e9;
  private nearZ = 0;
  private readonly found: RAPIER.Collider[] = [];
  private readonly at = { x: 0, y: 0, z: 0 };
  private readonly turn = { x: 0, y: 0, z: 0, w: 1 };
  private readonly box: Box2 = { x: 0, z: 0, yaw: 0, hx: 0, hz: 0 };
  private readonly other: Box2 = { x: 0, z: 0, yaw: 0, hx: 0, hz: 0 };
  private readonly shapes = new Map<VehicleSpec, RAPIER.Cuboid>();
  private person: RAPIER.Capsule;

  constructor(
    private readonly R: Rapier,
    private readonly world: World,
    /** The capsule of the player, who is inside. */
    private readonly player: RAPIER.Collider | undefined,
    private readonly lines: readonly Line[],
  ) {
    this.down = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.flat = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
    this.person = new R.Capsule(0.55, 0.28);
  }

  ground(x: number, z: number, from: number, out: GroundAt): boolean {
    const o = this.down.origin;
    o.x = x;
    o.y = from;
    o.z = z;
    // Not on top of cars, bikes and tables.
    const hit = this.world.castRay(
      this.down,
      9,
      true,
      undefined,
      PAST_FURNITURE,
      this.player,
    );
    if (!hit) return false;
    out.y = from - hit.timeOfImpact;
    if (out.y < CELLAR) out.kind = 'floor';
    else {
      const what = groundTypeAt(GROUND, x, z);
      out.kind = what === HARD ? 'road' : what === PLANTED ? 'dirt' : 'grass';
      // The paving is drawn a little above the flat ground of the physics.
      const drawn = drawnGroundAt(x, z);
      if (drawn > out.y && drawn - out.y < 0.12) out.y = drawn;
    }
    return true;
  }

  contacts(v: Motion, out: Contact[]): number {
    const { spec } = v;
    const { box, at, turn, found } = this;
    let n = 0;
    for (const o of out) plainContact(o);
    box.hx = spec.half[0];
    box.hz = spec.half[1];
    box.yaw = v.yaw;
    box.x = v.x + Math.cos(v.yaw) * spec.mid;
    box.z = v.z - Math.sin(v.yaw) * spec.mid;

    if (Math.hypot(v.x - this.nearX, v.z - this.nearZ) > AGAIN)
      this.gather(v.x, v.z);
    for (const l of this.near)
      if (
        n < out.length &&
        v.y > l.y0 &&
        v.y < l.y1 &&
        boxOnLine(box, l.a[0], l.a[1], l.b[0], l.b[1], out[n]!)
      )
        n += 1;
    for (const p of this.people)
      if (
        n < out.length &&
        Math.abs(p.y - v.y) < 1.4 &&
        boxOnCircle(box, p.x, p.z, p.r, out[n]!)
      )
        out[n++]!.what = 'person';
    n = this.sliding(v, out, n);

    let shape = this.shapes.get(spec);
    const half = (spec.height - spec.clear) / 2;
    if (!shape) {
      shape = new this.R.Cuboid(spec.half[0], half, spec.half[1]);
      this.shapes.set(spec, shape);
    }
    // Along the slope, so that a ramp does not touch the bumper.
    at.x = box.x;
    at.y = v.y + spec.clear + half + 0.02;
    at.z = box.z;
    const c1 = Math.cos(v.yaw / 2),
      s1 = Math.sin(v.yaw / 2),
      c2 = Math.cos(v.slope / 2),
      s2 = Math.sin(v.slope / 2);
    turn.x = s1 * s2;
    turn.y = s1 * c2;
    turn.z = c1 * s2;
    turn.w = c1 * c2;
    found.length = 0;
    this.world.intersectionsWithShape(
      at,
      turn,
      shape,
      (c) => {
        found.push(c);
        return found.length < FEW;
      },
      undefined,
      undefined,
      this.player,
    );
    for (const c of found) {
      if (n >= out.length) break;
      if (!c.isEnabled()) continue;
      if (soft.isSoft(c.handle, v) || light.touch(c.handle, v)) continue;
      const k = c.contactShape(shape, at, turn, 0.01);
      if (!k || k.distance > 0) continue;
      const { x, y, z } = k.normal1;
      const flat = Math.hypot(x, z);
      // Ground, ceilings and gentle slopes are no walls.
      if (flat < 0.6) continue;
      const o = out[n]!;
      o.nx = x / flat;
      o.nz = z / flat;
      // A thin wall may push through to its far side: always back to where we are.
      if (
        Math.abs(y) < 0.3 &&
        o.nx * (box.x - k.point1.x) + o.nz * (box.z - k.point1.z) < 0
      ) {
        o.nx = -o.nx;
        o.nz = -o.nz;
      }
      o.depth = Math.min(0.25, -k.distance / flat);
      o.px = k.point1.x;
      o.pz = k.point1.z;
      const furniture = c.collisionGroups() === FURNITURE_GROUPS;
      // The front of a stair step that the wheels will climb in a moment.
      if (!furniture && this.isStep(v, k.point1)) continue;
      const hedge = soft.isHedge(c.handle);
      o.what = furniture && !hedge ? this.nameOf(c.handle, o.px, o.pz) : '';
      if (hedge) o.kind = 'bush';
      else if (!o.what && (furniture || this.isThing(c.handle)))
        o.kind = 'thing';
      if (o.what && this.loose && closing(v, o) >= WAKE) {
        if (this.loose.split(c.handle)) {
          // Which one of the row is it? Ask again with a box for each.
          this.world.step();
          return this.contacts(v, out);
        }
        const other = this.loose.wake(o.what);
        if (other) {
          o.id = other.id;
          weigh(o, other.motion);
        }
      }
      n += 1;
    }
    return n;
  }

  /** Is this point of the campus no higher than ground the wheels can get to from here? */
  private isStep(v: Motion, p: { x: number; y: number; z: number }): boolean {
    if (p.y > v.y + CLIMBS) return false;
    const cos = Math.cos(v.yaw),
      sin = Math.sin(v.yaw),
      dx = p.x - v.x,
      dz = p.z - v.z,
      ahead = dx * cos - dz * sin,
      side = dx * sin + dz * cos,
      { spec } = v,
      front = ahead > spec.mid;
    // From the nearest axle straight on, and a little into the step.
    const axle = front ? spec.front : spec.rear,
      far = front ? ahead + INTO : ahead - INTO;
    if (front ? far < axle : far > axle) return false;
    const y = climb(
      this.look,
      v.x + cos * axle + sin * side,
      v.z - sin * axle + cos * side,
      v.y + v.slope * axle,
      v.x + cos * far + sin * side,
      v.z - sin * far + cos * side,
    );
    return y !== undefined && p.y < y + 0.03;
  }
  private readonly look = (x: number, z: number, from: number, out: GroundAt) =>
    this.ground(x, z, from, out);

  /** The vehicles that slide or lie: box against box, without the physics world. */
  private sliding(v: Motion, out: Contact[], n: number): number {
    const { loose, box, other } = this;
    if (!loose) return n;
    const meets = (b: Loose): boolean => {
      const m = b.motion;
      if (m === v || n >= out.length || Math.abs(m.y - v.y) > 1.4) return false;
      if (Math.abs(m.x - v.x) > 6 || Math.abs(m.z - v.z) > 6) return false;
      boxOf(m, other);
      if (!boxOnBox(box, other, out[n]!)) return false;
      plainContact(out[n]!);
      out[n]!.what = b.id;
      return true;
    };
    for (const b of loose.awake)
      if (meets(b)) {
        out[n]!.id = b.id;
        weigh(out[n++]!, b.motion);
      }
    if (loose.driven && meets(loose.driven)) {
      out[n]!.id = loose.driven.id;
      weigh(out[n++]!, loose.driven.motion);
    }
    for (let i = loose.low.length - 1; i >= 0; i -= 1) {
      const b = loose.low[i]!;
      if (!meets(b) || closing(v, out[n]!) < WAKE_LOW || !loose.wake(b.id))
        continue;
      out[n]!.id = b.id;
      weigh(out[n++]!, b.motion);
    }
    return n;
  }

  gave(k: Contact, jx: number, jz: number, v: Motion): void {
    this.loose?.gave(k, jx, jz, v);
  }

  private gather(x: number, z: number): void {
    this.nearX = x;
    this.nearZ = z;
    this.near.length = 0;
    for (const l of this.lines) {
      const dx = l.b[0] - l.a[0],
        dz = l.b[1] - l.a[1];
      const t = Math.min(
        1,
        Math.max(
          0,
          ((x - l.a[0]) * dx + (z - l.a[1]) * dz) / (dx * dx + dz * dz || 1),
        ),
      );
      if (Math.hypot(l.a[0] + dx * t - x, l.a[1] + dz * t - z) < NEAR)
        this.near.push(l);
    }
  }

  /** Free way behind the bumper (m), at most `most`: walls, people, vehicles. */
  behind(v: Motion, most: number): number {
    const { origin, dir } = this.flat;
    const [hx, hz] = v.spec.half;
    dir.x = -Math.cos(v.yaw);
    dir.y = 0;
    dir.z = Math.sin(v.yaw);
    origin.y = v.y + 0.45;
    let least = most;
    for (const side of [0, 0.85, -0.85]) {
      const x = v.worldX(v.spec.mid - hx, side * hz),
        z = v.worldZ(v.spec.mid - hx, side * hz);
      // From a little inside, so that what touches the bumper is seen as well.
      origin.x = x - dir.x * 0.3;
      origin.z = z - dir.z * 0.3;
      const hit = this.world.castRay(
        this.flat,
        least + 0.3,
        true,
        undefined,
        undefined,
        this.player,
      );
      if (hit) least = Math.max(0, hit.timeOfImpact - 0.3);
    }
    const near = (x: number, z: number, r: number) => {
      const dx = x - v.x,
        dz = z - v.z;
      const far = dx * dir.x + dz * dir.z - (hx - v.spec.mid),
        beside = Math.abs(dx * dir.z - dz * dir.x);
      if (far > -0.3 && beside < hz + r)
        least = Math.min(least, Math.max(0, far - r));
    };
    for (const p of this.people)
      if (Math.abs(p.y - v.y) < 1.4) near(p.x, p.z, p.r);
    if (this.loose)
      for (const b of [this.loose.awake, this.loose.low])
        for (const { motion: m } of b)
          if (m !== v && Math.abs(m.y - v.y) < 1.4) near(m.x, m.z, 0.8);
    return least;
  }

  // ---- where one gets out ----

  floor(x: number, z: number, y: number): number | undefined {
    const o = this.down.origin;
    o.x = x;
    o.y = y + 0.8;
    o.z = z;
    const hit = this.world.castRay(
      this.down,
      1.6,
      true,
      undefined,
      PAST_FURNITURE,
      this.player,
    );
    if (!hit || hit.timeOfImpact < 0.05) return undefined;
    const top = y + 0.8 - hit.timeOfImpact;
    return Math.abs(top - y) < 0.5 ? top : undefined;
  }
  free(x: number, y: number, z: number): boolean {
    for (const p of this.people)
      if (Math.abs(p.y - y) < 1 && Math.hypot(p.x - x, p.z - z) < 0.6)
        return false;
    this.at.x = x;
    this.at.y = y + 0.94;
    this.at.z = z;
    return !this.world.intersectionWithShape(
      this.at,
      { x: 0, y: 0, z: 0, w: 1 },
      this.person,
      undefined,
      undefined,
      this.player,
    );
  }
  open(from: Spot, to: Spot): boolean {
    const dx = to.x - from.x,
      dz = to.z - from.z,
      d = Math.hypot(dx, dz) || 1;
    // A line of walls.ts in between: the other side of a wall or an edge.
    for (const l of this.lines)
      if (
        from.y > l.y0 &&
        from.y < l.y1 &&
        crosses(from.x, from.z, to.x, to.z, l)
      )
        return false;
    const { origin, dir } = this.flat;
    origin.x = from.x;
    origin.y = Math.max(from.y, to.y) + 0.7;
    origin.z = from.z;
    dir.x = dx / d;
    dir.y = 0;
    dir.z = dz / d;
    return !this.world.castRay(
      this.flat,
      d + 0.2,
      true,
      undefined,
      undefined,
      this.player,
    );
  }
}

/** How fast the vehicle comes nearer to what it touches there (m/s). */
function closing(v: Motion, k: Contact): number {
  return -(
    (v.vx + v.spin * (k.pz - v.z)) * k.nx +
    (v.vz - v.spin * (k.px - v.x)) * k.nz
  );
}
/** The other one gives way there, unless something behind it holds it. */
function weigh(k: Contact, m: Motion): void {
  if (m.backedBy(-k.nx, -k.nz)) return;
  k.mass = m.weight(k.px, k.pz, k.nx, k.nz);
  k.vx = m.vx + m.spin * (k.pz - m.z);
  k.vz = m.vz - m.spin * (k.px - m.x);
}

function crosses(ax: number, az: number, bx: number, bz: number, l: Line) {
  const side = (
    px: number,
    pz: number,
    qx: number,
    qz: number,
    x: number,
    z: number,
  ) => (qx - px) * (z - pz) - (qz - pz) * (x - px);
  const [cx, cz] = l.a,
    [dx, dz] = l.b;
  return (
    side(ax, az, bx, bz, cx, cz) * side(ax, az, bx, bz, dx, dz) < 0 &&
    side(cx, cz, dx, dz, ax, az) * side(cx, cz, dx, dz, bx, bz) < 0
  );
}
