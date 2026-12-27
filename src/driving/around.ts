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
import { boxOnCircle, boxOnLine } from './walls';
import type { Box2, Line } from './walls';
import { plainContact } from './motion';
import type { Contact, GroundAt, Motion, Surroundings } from './motion';
import type { ExitWorld, Spot } from './exit';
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

const FEW = 24;
const GROUND = groundJson as GroundMap;
/** Below this one is in a basement: no lawns, no paving. */
const CELLAR = -1;

export class Around implements Surroundings, ExitWorld {
  wet = 0;
  readonly people: Person[] = [];
  /** Names a parked vehicle by its collider. */
  nameOf: (handle: number, x: number, z: number) => string = () => '';
  /** Something that stands on the campus (bench, trunk, hedge), no wall of a building. */
  isThing: (handle: number) => boolean = () => false;
  private readonly down: RAPIER.Ray;
  private readonly flat: RAPIER.Ray;
  private readonly near: Line[] = [];
  private nearX = 1e9;
  private nearZ = 0;
  private readonly found: RAPIER.Collider[] = [];
  private readonly at = { x: 0, y: 0, z: 0 };
  private readonly turn = { x: 0, y: 0, z: 0, w: 1 };
  private readonly box: Box2 = { x: 0, z: 0, yaw: 0, hx: 0, hz: 0 };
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

    if (Math.hypot(v.x - this.nearX, v.z - this.nearZ) > 3)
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
      if (soft.isSoft(c.handle, v)) continue;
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
      o.what = furniture ? this.nameOf(c.handle, o.px, o.pz) : '';
      if (!o.what && (furniture || this.isThing(c.handle))) o.kind = 'thing';
      n += 1;
    }
    return n;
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
      if (Math.hypot(l.a[0] + dx * t - x, l.a[1] + dz * t - z) < 7)
        this.near.push(l);
    }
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
