import type RAPIER from '@dimforge/rapier3d-compat';
import { CONE } from '../systems/interaction';
import type { Interactable } from '../systems/interaction';
import { campusFurniture } from '../systems/fixtures';
import { FURNITURE_GROUPS } from '../systems/furniture-colliders';
import type { Rapier, World } from '../systems/physics';
import type { Vec3 } from '../systems/player-controller';
import { PAINT, parkedField, vehiclesHome } from '../realism/vehicles';
import type { VehicleKind } from '../realism/manifest';
import { takeAway } from '../realism/furniture';
import { loadedCampus } from '../world/campus';
import { interiorLayouts } from '../world/interiors';
import { driver } from './hook';
import { Motion } from './motion';
import type { VehicleModel } from './model';
import { SPECS } from './specs';
import type { VehicleSpec } from './specs';

// Every vehicle of the campus: those that only stand there (drawn by
// realism/vehicles.ts and furniture.ts) and those somebody has driven.

export interface Parked {
  id: string;
  kind: VehicleKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  colour: number;
  /** Number in the list of the field; undefined in a basement. */
  field?: number;
  /** Name of the piece of furniture in a basement. */
  model?: string;
  gone: boolean;
}

/** One that is real: driven now, or left where somebody got out. */
export interface Vehicle {
  id: string;
  /** The parking place it came from (`Parked.id`); undefined: a game has placed it. */
  home?: string | undefined;
  spec: VehicleSpec;
  motion: Motion;
  colour: number;
  model: VehicleModel | undefined;
  /** Its box while nobody drives it. */
  body: RAPIER.RigidBody | undefined;
  handle: number;
  engine: boolean;
  lights: boolean;
  /** 0 up … 1 on the stand. */
  stand: number;
  /** 0 shut … 1 open. */
  door: number;
  /** Seconds the alarm still goes on. */
  alarm: number;
}

const KIND: Readonly<Record<string, VehicleKind>> = {
  car_hatch: 'hatch',
  car_sedan: 'sedan',
  car_van: 'van',
  car_suv: 'suv',
  bike: 'bike',
};
const REACH = 2.2;

/** The point of the box round a vehicle that is nearest to (x, z). */
export function nearestPoint(
  spec: VehicleSpec,
  v: { x: number; z: number; yaw: number },
  x: number,
  z: number,
): [number, number] {
  const cos = Math.cos(v.yaw),
    sin = Math.sin(v.yaw);
  const [hx, hz] = spec.half;
  const ax = Math.min(Math.max((x - v.x) * cos - (z - v.z) * sin, -hx), hx),
    az = Math.min(Math.max((x - v.x) * sin + (z - v.z) * cos, -hz), hz);
  return [v.x + cos * ax + sin * az, v.z - sin * ax + cos * az];
}

/**
 * The place of a vehicle that E means: the nearest one, or, for somebody who stands
 * beside it and looks along it, the part that is before the eyes.
 */
export function placeInView(
  spec: VehicleSpec,
  v: { x: number; z: number; yaw: number },
  feet: Vec3,
  yaw: number,
): [number, number] {
  const best = nearestPoint(spec, v, feet[0], feet[2]);
  const off = (p: readonly [number, number]) => {
    const dx = p[0] - feet[0],
      dz = p[1] - feet[2],
      d = Math.hypot(dx, dz);
    if (d < 0.35) return 0;
    if (d > REACH - 0.05) return 9;
    return Math.acos(
      Math.min(1, Math.max(-1, (-dx * Math.sin(yaw) - dz * Math.cos(yaw)) / d)),
    );
  };
  let least = off(best);
  if (least < CONE * 0.9) return best;
  let out = best;
  // Points before the eyes, pulled onto the vehicle.
  for (let far = 0.6; far < REACH; far += 0.3) {
    const p = nearestPoint(
      spec,
      v,
      feet[0] - Math.sin(yaw) * far,
      feet[2] - Math.cos(yaw) * far,
    );
    const a = off(p);
    if (a < least - 0.02) {
      least = a;
      out = p;
    }
  }
  return least < CONE ? out : best;
}

export class Fleet {
  readonly parked: Parked[] = [];
  readonly real: Vehicle[] = [];
  private readonly owner = new Map<number, Parked[]>();
  private readonly bodies: RAPIER.RigidBody[] = [];
  /** Brings the picture of a piece of furniture back. */
  private readonly undo = new Map<Parked, () => void>();
  /** A box of its own that only waits while the vehicle is away. */
  private readonly empty = new Map<Parked, number>();
  /** Boxes that stand on the campus, vehicles or not. */
  private readonly things = new Set<number>();
  /** Boxes of the campus that are switched off, and those made here. */
  private readonly off: number[] = [];
  private readonly own = new Set<number>();
  private count = 0;

  constructor(
    private readonly R: Rapier,
    private readonly world: World,
  ) {
    parkedField.current?.spots.forEach((s, i) =>
      this.parked.push({
        id: `yard:${i}`,
        kind: s.kind,
        x: s.x,
        y: s.y ?? 0.05,
        z: s.z,
        yaw: s.r,
        colour: PAINT[s.colour],
        field: i,
        gone: false,
      }),
    );
    const { campus } = loadedCampus;
    campusFurniture(campus, interiorLayouts(campus)).forEach((f, i) => {
      const kind = KIND[f.model];
      if (!kind || !f.buildingId) return;
      this.parked.push({
        id: `cellar:${i}`,
        kind,
        x: f.position[0],
        y: f.position[1],
        z: f.position[2],
        // Furniture looks along −z, vehicles along +x.
        yaw: f.yaw + Math.PI / 2,
        colour:
          typeof f.tint === 'string' ? parseInt(f.tint.slice(1), 16) : 0xa3a6a8,
        model: f.model,
        gone: false,
      });
    });
    this.findBoxes();
  }

  /** The boxes that stand for parked vehicles; a row of motorbikes shares one. */
  private findBoxes(): void {
    const { colliders } = driver.rig!;
    const yard = this.parked.filter((p) => p.field !== undefined);
    for (const [id, c] of colliders) {
      if (!id.startsWith('solid:')) continue;
      this.things.add(c.handle);
      const size = c.halfExtents();
      if (!size || size.y < 0.4 || size.y > 1.1) continue;
      const at = c.translation(),
        q = c.rotation();
      const turn = 2 * Math.atan2(q.y, q.w),
        cos = Math.cos(turn),
        sin = Math.sin(turn);
      const mine = yard.filter((p) => {
        const dx = p.x - at.x,
          dz = p.z - at.z;
        if (Math.abs(dx) > 8 || Math.abs(dz) > 8) return false;
        return (
          Math.abs(dx * cos - dz * sin) < size.x &&
          Math.abs(dx * sin + dz * cos) < size.z &&
          Math.min(size.x, size.z) < 1.3
        );
      });
      if (!mine.length) continue;
      this.owner.set(c.handle, mine);
      // As furniture: the wheels do not climb it, and the look for E goes past it.
      c.setCollisionGroups(FURNITURE_GROUPS);
    }
  }

  private box(
    spec: VehicleSpec,
    p: { x: number; y: number; z: number; yaw: number },
  ) {
    const { R, world } = this;
    const body = world.createRigidBody(
      R.RigidBodyDesc.fixed()
        .setTranslation(p.x, p.y + spec.height / 2 + 0.05, p.z)
        .setRotation({
          x: 0,
          y: Math.sin(p.yaw / 2),
          z: 0,
          w: Math.cos(p.yaw / 2),
        }),
    );
    const wide = spec.kind === 'bike' ? 0.27 : spec.half[1];
    const c = world.createCollider(
      R.ColliderDesc.cuboid(
        spec.half[0],
        spec.height / 2 - 0.05,
        wide,
      ).setCollisionGroups(FURNITURE_GROUPS),
      body,
    );
    return { body, handle: c.handle };
  }

  /** A parked one becomes real; its picture there and its box go. */
  take(p: Parked): Vehicle {
    p.gone = true;
    if (p.field !== undefined) parkedField.current?.take(p.field);
    else if (p.model) {
      this.undo.set(
        p,
        takeAway(p.model as Parameters<typeof takeAway>[0], p.x, p.z),
      );
      driver.rig?.clearFurniture(p.model, p.x, p.z);
    }
    for (const [handle, list] of this.owner) {
      if (!list.includes(p)) continue;
      this.world.getCollider(handle)?.setEnabled(false);
      if (!this.own.has(handle)) this.off.push(handle);
      this.owner.delete(handle);
      if (list.length === 1) this.empty.set(p, handle);
      // The others of the row each get their own.
      for (const other of list)
        if (other !== p && !other.gone) this.ownBox(other);
    }
    const v = this.add(p.kind, p, p.colour);
    v.home = p.id;
    v.stand = p.kind === 'bike' ? 1 : 0;
    return v;
  }
  private ownBox(p: Parked): void {
    const made = this.box(SPECS[p.kind], p);
    this.bodies.push(made.body);
    this.owner.set(made.handle, [p]);
    this.own.add(made.handle);
  }

  /** The parking place `id` has its vehicle again; the real one is gone already. */
  back(id: string): void {
    const p = this.parked.find((q) => q.id === id);
    if (!p?.gone) return;
    p.gone = false;
    if (p.field !== undefined) parkedField.current?.back(p.field);
    this.undo.get(p)?.();
    this.undo.delete(p);
    const handle = this.empty.get(p);
    this.empty.delete(p);
    if (handle === undefined) return this.ownBox(p);
    this.world.getCollider(handle)?.setEnabled(true);
    this.owner.set(handle, [p]);
  }

  readonly isThing = (handle: number): boolean => this.things.has(handle);

  /** Boxes made here for the vehicles of the campus, not for those of a game. */
  boxes(): { bodies: number; colliders: number } {
    let n = this.bodies.length;
    for (const v of this.real) if (v.body && v.home !== undefined) n += 1;
    return { bodies: n, colliders: n };
  }

  add(
    kind: VehicleKind,
    at: { x: number; y: number; z: number; yaw: number },
    colour: number,
  ): Vehicle {
    const spec = SPECS[kind];
    const motion = new Motion(spec);
    motion.put(at);
    const v: Vehicle = {
      id: `real:${this.count++}`,
      spec,
      motion,
      colour,
      model: undefined,
      body: undefined,
      handle: -1,
      engine: false,
      lights: false,
      stand: 0,
      door: 0,
      alarm: 0,
    };
    this.real.push(v);
    return v;
  }

  /** Nobody drives it: it stands there like a wall. */
  settle(v: Vehicle): void {
    this.free(v);
    const m = v.motion;
    const made = this.box(v.spec, m);
    v.body = made.body;
    v.handle = made.handle;
  }
  free(v: Vehicle): void {
    if (v.body) this.world.removeRigidBody(v.body);
    v.body = undefined;
    v.handle = -1;
  }
  remove(v: Vehicle): void {
    this.free(v);
    v.model?.dispose();
    const i = this.real.indexOf(v);
    if (i >= 0) this.real.splice(i, 1);
  }

  /** Who stands behind a collider: the id of a parked or left vehicle. */
  readonly nameOf = (handle: number, x: number, z: number): string => {
    for (const v of this.real) if (v.handle === handle) return v.id;
    const list = this.owner.get(handle);
    if (list) {
      let best = list[0]!,
        d = 1e9;
      for (const p of list) {
        const e = Math.hypot(p.x - x, p.z - z);
        if (e < d && !p.gone) {
          d = e;
          best = p;
        }
      }
      return best.id;
    }
    // In a basement the boxes come and go with the floor.
    for (const p of this.parked)
      if (p.model && !p.gone && Math.hypot(p.x - x, p.z - z) < 2.5) {
        const [px, pz] = nearestPoint(SPECS[p.kind], p, x, z);
        if (Math.hypot(px - x, pz - z) < 0.2) return p.id;
      }
    return '';
  };

  /** What E would get into, for the look of the player (interaction.ts). */
  near(
    feet: Vec3,
    use: (v: Parked | Vehicle) => void,
    yaw?: number,
  ): Interactable[] {
    const out: Interactable[] = [];
    const add = (
      id: string,
      spec: VehicleSpec,
      at: { x: number; y: number; z: number; yaw: number },
      v: Parked | Vehicle,
    ) => {
      if (
        Math.abs(at.x - feet[0]) > 5 ||
        Math.abs(at.z - feet[2]) > 5 ||
        Math.abs(at.y - feet[1]) > 1.2
      )
        return;
      let [x, z] = nearestPoint(spec, at, feet[0], feet[2]);
      if (Math.hypot(x - feet[0], z - feet[2]) > REACH) return;
      if (yaw !== undefined) [x, z] = placeInView(spec, at, feet, yaw);
      out.push({
        id: `drive:${id}`,
        type: 'fixture',
        position: [x, feet[1], z],
        height: 0.85,
        label: spec.name,
        verb: spec.kind === 'bike' ? 'Ride' : 'Drive',
        use: () => use(v),
      });
    };
    for (const p of this.parked) if (!p.gone) add(p.id, SPECS[p.kind], p, p);
    for (const v of this.real) add(v.id, v.spec, v.motion, v);
    return out;
  }

  /** @param world still there? Otherwise there is nothing to take out of it. */
  dispose(world: boolean): void {
    if (world) {
      for (const handle of this.off)
        this.world.getCollider(handle)?.setEnabled(true);
      for (const v of this.real) this.free(v);
      for (const b of this.bodies) this.world.removeRigidBody(b);
    }
    for (const v of this.real) v.model?.dispose();
    this.undo.forEach((u) => u());
    vehiclesHome();
  }
}
