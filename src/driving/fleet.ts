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
import type { Loose, LooseVehicles } from './around';
import { boxOf, boxOnBox } from './boxes';
import { isDead } from './burn';
import { driver } from './hook';
import { LIES, Motion } from './motion';
import type { Contact, Pose } from './motion';
import type { VehicleModel } from './model';
import { SPECS } from './specs';
import type { VehicleSpec } from './specs';
import type { Box2 } from './walls';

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
  /** Gone because its owner has driven home (evening.ts), not because somebody drives it. */
  away?: boolean;
  /** A motorbike that has fallen leans so far (rad). */
  lean?: number;
}

/** One that slides because something has pushed it. */
export interface Awake extends Loose {
  id: string;
  motion: Motion;
  /** One of the two: still a picture in a row, or a real one. */
  parked: Parked | undefined;
  real: Vehicle | undefined;
  /** Seconds since it was pushed by the driver, and since it stands. */
  age: number;
  still: number;
  /** Seconds until it tells the next hit. */
  quiet: number;
  /** The hardest push since the last look: change of its speed (m/s), where, which way, by whom. */
  felt: number;
  x: number;
  z: number;
  nx: number;
  nz: number;
  by: string | undefined;
  /** The page of a friend says where it goes, and nothing here moves it. */
  led?: Led | undefined;
}
interface Led extends Pose {
  lean: number;
  /** Seconds until it is there. */
  left: number;
  /** It stays there. */
  rests: boolean;
}
/** News of a sliding one come so often (s); it glides over the gap. */
const GLIDES = 0.28;
/** Further than this it is simply put there (m). */
const LEAPS = 12;
/** Without news for so long it stays where it is (s). */
const UNLED = 3;
/** Not more than these slide at once; the next one stands like a wall. */
export const MOST = 6;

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
/** A motorbike that lies is no higher than a step, so nobody on foot is stopped (m). */
const LOW = 0.27;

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

const there: Box2 = { x: 0, z: 0, yaw: 0, hx: 0, hz: 0 };
const touch: Contact = { nx: 0, nz: 0, depth: 0, px: 0, pz: 0, what: '' };
const boxAt = (
  spec: VehicleSpec,
  at: { x: number; z: number; yaw: number },
): Box2 => ({
  x: at.x,
  z: at.z,
  yaw: at.yaw,
  hx: spec.half[0],
  hz: spec.half[1],
});

const same = (a: number, b: number) =>
  Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 0.02;
const leanOf = (at: Motion | Parked): number =>
  'down' in at ? at.down : (at.lean ?? 0);

export class Fleet implements LooseVehicles {
  readonly parked: Parked[] = [];
  readonly real: Vehicle[] = [];
  /** Those friends drive; ride.ts of the rooms moves and draws them. */
  readonly friends: Vehicle[] = [];
  private readonly owner = new Map<number, Parked[]>();
  readonly awake: Awake[] = [];
  /** Motorbikes that lie and rest. */
  readonly low: Loose[] = [];
  driven: Loose | undefined;
  /** Parked ones that were pushed: how they move, and where they stood at the start. */
  readonly moved = new Map<Parked, Motion>();
  private readonly starts = new Map<Parked, Pose>();
  /** Boxes have come or gone since the last step of the world. */
  private stale = false;
  /** Brings the picture of a piece of furniture back. */
  private readonly undo = new Map<Parked, () => void>();
  /** A box of its own that only waits while the vehicle is away. */
  private readonly empty = new Map<Parked, number>();
  /** Boxes that stand on the campus, vehicles or not. */
  private readonly things = new Set<number>();
  /** Boxes of the campus that are switched off, and those made here. */
  private readonly off: number[] = [];
  private readonly own = new Map<number, RAPIER.RigidBody>();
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
    lean = 0,
  ) {
    const { R, world } = this;
    this.stale = true;
    const high = Math.abs(lean) > LIES ? LOW / 2 : spec.height / 2 - 0.05;
    const up = Math.abs(lean) > LIES ? high : spec.height / 2 + 0.05;
    const body = world.createRigidBody(
      R.RigidBodyDesc.fixed()
        .setTranslation(p.x, p.y + up, p.z)
        .setRotation({
          x: 0,
          y: Math.sin(p.yaw / 2),
          z: 0,
          w: Math.cos(p.yaw / 2),
        }),
    );
    const wide = spec.kind === 'bike' ? 0.27 : spec.half[1];
    const c = world.createCollider(
      R.ColliderDesc.cuboid(spec.half[0], high, wide).setCollisionGroups(
        FURNITURE_GROUPS,
      ),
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
    this.unbox(p);
    const v = this.add(p.kind, p, p.colour);
    v.home = p.id;
    v.stand = p.kind === 'bike' ? 1 : 0;
    v.motion.down = v.motion.lean = p.lean ?? 0;
    this.unlist(p.id);
    const a = this.awake.find((q) => q.parked === p);
    if (a) {
      // It slides on as a real one.
      const m = v.motion;
      m.vx = a.motion.vx;
      m.vz = a.motion.vz;
      m.spin = a.motion.spin;
      a.id = v.id;
      a.motion = m;
      a.parked = undefined;
      a.real = v;
    }
    return v;
  }
  /** Its owner drives home: neither picture nor box until `back`. Then `fresh`. */
  sendAway(p: Parked): void {
    if (p.gone || p.field === undefined) return;
    p.gone = p.away = true;
    parkedField.current?.take(p.field);
    this.unbox(p);
  }
  /** Does nothing else stand on the parking place of this one? */
  placeFree(p: Parked): boolean {
    const mine = boxAt(SPECS[p.kind], p);
    return (
      !this.onStart(p.id).length &&
      !this.real.some((v) => {
        boxOf(v.motion, there);
        return boxOnBox(mine, there, touch);
      })
    );
  }
  private ownBox(p: Parked): void {
    const made = this.box(SPECS[p.kind], p, p.lean);
    this.owner.set(made.handle, [p]);
    this.own.set(made.handle, made.body);
  }
  private handleOf(p: Parked): number | undefined {
    for (const [handle, list] of this.owner)
      if (list.includes(p)) return handle;
    return undefined;
  }
  /** Switches a box of the campus off. */
  private shut(handle: number): void {
    this.world.getCollider(handle)?.setEnabled(false);
    this.off.push(handle);
    this.owner.delete(handle);
    this.stale = true;
  }
  split(handle: number): boolean {
    const list = this.owner.get(handle);
    if (!list || list.length < 2) return false;
    this.shut(handle);
    for (const p of list) if (!p.gone) this.ownBox(p);
    return true;
  }
  /** Nothing stands where it stood; the others of its row keep a box each. */
  private unbox(p: Parked): void {
    let handle = this.handleOf(p);
    if (handle === undefined) return;
    if (this.split(handle)) handle = this.handleOf(p);
    // It was gone already when the row was split.
    if (handle === undefined) return;
    const mine = this.own.get(handle);
    if (mine) {
      this.world.removeRigidBody(mine);
      this.own.delete(handle);
      this.owner.delete(handle);
      this.stale = true;
    } else {
      this.shut(handle);
      this.empty.set(p, handle);
    }
  }
  /** A step, if boxes have come or gone: only then are they found. */
  fresh(): void {
    if (this.stale) this.world.step();
    this.stale = false;
  }

  // ---- pushed ----

  private unlist(id: string): void {
    const i = this.low.findIndex((b) => b.id === id);
    if (i >= 0) this.low.splice(i, 1);
  }

  wake(id: string): Awake | undefined {
    const known = this.awake.find((a) => a.id === id);
    if (known) return known;
    if (this.awake.length >= MOST) return undefined;
    const real = this.real.find((v) => v.id === id && v.body);
    const parked = real
      ? undefined
      : this.parked.find(
          (p) => p.id === id && p.field !== undefined && !p.gone,
        );
    let motion = real?.motion;
    if (real) this.open(real);
    else if (parked) {
      const { x, y, z, yaw } = parked;
      motion = this.moved.get(parked);
      if (!motion) {
        this.starts.set(parked, { x, y, z, yaw });
        this.moved.set(parked, (motion = new Motion(SPECS[parked.kind])));
        motion.put({ x, y, z, yaw });
      }
      this.unbox(parked);
    }
    if (!motion) return undefined;
    this.unlist(id);
    motion.hits.length = 0;
    const a: Awake = {
      id,
      motion,
      parked,
      real,
      age: 0,
      still: 0,
      quiet: 0,
      felt: 0,
      x: 0,
      z: 0,
      nx: 0,
      nz: 0,
      by: undefined,
    };
    this.awake.push(a);
    return a;
  }

  /** It stands or lies where it is now, with a box again. Then `fresh`. */
  sleep(a: Awake): void {
    const i = this.awake.indexOf(a);
    if (i >= 0) this.awake.splice(i, 1);
    const m = a.motion;
    m.vx = m.vz = m.spin = 0;
    m.lean = m.down;
    m.nod = 0;
    if (a.real) {
      this.settle(a.real);
      return;
    }
    this.show(a);
    this.ownBox(a.parked!);
    if (m.lies) this.low.push(a);
  }

  /**
   * The page of a friend says where this one is (`name`: its parking place).
   * @returns false when too many slide just now: try again.
   */
  lead(name: string, to: Pose & { lean: number }, rests: boolean): boolean {
    const real = this.real.find((v) => v.home === name);
    // At the wheel of this player it goes where he drives.
    if (real && real.motion === this.driven?.motion) return true;
    const id = real?.id ?? name;
    let a = this.awake.find((b) => b.id === id);
    if (a && !a.led) return true;
    const at =
      real?.motion ?? this.parked.find((p) => p.id === name && !p.gone);
    if (!at) return true;
    const far = Math.hypot(to.x - at.x, to.z - at.z);
    if (!a && far < 0.04 && same(to.yaw, at.yaw) && same(to.lean, leanOf(at)))
      return true;
    a ??= this.wake(id);
    if (!a) return this.awake.length < MOST;
    const { x, y, z, yaw, lean } = to;
    a.led = { x, y, z, yaw, lean, left: far > LEAPS ? 0 : GLIDES, rests };
    return true;
  }
  /** One that is led goes on; true when it is where it stays. */
  glide(a: Awake, dt: number): boolean {
    const { led, motion: m } = a;
    if (!led || dt <= 0) return false;
    const k = led.left <= dt ? 1 : dt / led.left;
    led.left -= dt;
    const dx = (led.x - m.x) * k,
      dz = (led.z - m.z) * k;
    m.x += dx;
    m.y += (led.y - m.y) * k;
    m.z += dz;
    m.vx = dx / dt;
    m.vz = dz / dt;
    const turn = led.yaw - m.yaw;
    m.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * k;
    m.lean += (led.lean - m.lean) * k;
    if (k < 1) return false;
    m.down = led.lean;
    if (!led.rests && led.left > -UNLED) return false;
    a.led = undefined;
    return true;
  }

  /** The picture of a parked one goes to where it slides now. */
  show(a: Awake): void {
    const { motion: m, parked: p } = a;
    if (!p) return;
    p.x = m.x;
    p.y = m.y;
    p.z = m.z;
    p.yaw = m.yaw;
    p.lean = m.down;
    parkedField.current?.move(
      p.field!,
      m.x,
      m.z,
      m.yaw,
      m.lean + m.bank,
      m.y + m.heave,
      m.nod + m.slope,
    );
  }

  gave(k: Contact, jx: number, jz: number, v: Motion): void {
    if (this.driven?.id === k.id) {
      this.driven!.motion.give(k.px, k.pz, jx, jz);
      return;
    }
    const a = this.awake.find((b) => b.id === k.id);
    if (!a) return;
    // From here on it is the push of this player.
    a.led = undefined;
    a.motion.give(k.px, k.pz, jx, jz);
    const j = Math.hypot(jx, jz);
    if (v === this.driven?.motion) a.age = 0;
    const felt = j / a.motion.spec.mass;
    if (felt <= a.felt) return;
    a.felt = felt;
    a.x = k.px;
    a.z = k.pz;
    a.nx = jx / (j || 1);
    a.nz = jz / (j || 1);
    a.by = this.nameFor(v);
  }
  /** The name that stays (`Vehicle.home`) of whoever moves so. */
  private nameFor(m: Motion): string | undefined {
    const v = this.real.find((r) => r.motion === m);
    return v ? (v.home ?? v.id) : this.awake.find((a) => a.motion === m)?.id;
  }

  /** Where one that was pushed stood at the start. */
  startOf(p: Parked): Readonly<Pose> | undefined {
    return this.starts.get(p);
  }
  /** Those that were pushed onto the parking place `id`. */
  onStart(id: string): Parked[] {
    const p = this.parked.find((q) => q.id === id);
    if (!p) return [];
    const mine = boxAt(SPECS[p.kind], this.starts.get(p) ?? p);
    return [...this.moved.keys()].filter(
      (q) =>
        q !== p && !q.gone && boxOnBox(mine, boxAt(SPECS[q.kind], q), touch),
    );
  }
  /** Is the parking place of this one free again? */
  freeStart(p: Parked): boolean {
    const at = this.starts.get(p);
    if (!at) return true;
    const mine = boxAt(SPECS[p.kind], at);
    return (
      !this.onStart(p.id).length &&
      !this.real.some((v) => {
        boxOf(v.motion, there);
        return boxOnBox(mine, there, touch);
      })
    );
  }

  /**
   * The parking place `id` has its vehicle again: one that was pushed away, or one
   * somebody drove; that real one is gone already.
   */
  back(id: string): void {
    const p = this.parked.find((q) => q.id === id);
    if (!p || (!p.gone && !this.moved.has(p))) return;
    const i = this.awake.findIndex((a) => a.parked === p);
    if (i >= 0) this.awake.splice(i, 1);
    this.unlist(id);
    if (!p.gone) this.unbox(p);
    const at = this.starts.get(p);
    if (at) Object.assign(p, at);
    this.starts.delete(p);
    this.moved.delete(p);
    p.lean = 0;
    p.gone = p.away = false;
    this.stale = true;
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
    let n = this.own.size;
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
    // It gets its box when it stands.
    if (this.awake.some((a) => a.real === v)) return;
    this.open(v);
    const m = v.motion;
    const made = this.box(v.spec, m, m.down);
    v.body = made.body;
    v.handle = made.handle;
    if (Math.abs(m.down) > LIES) this.low.push({ id: v.id, motion: m });
  }
  /** Somebody takes it: no box, on its wheels, and it slides no more. */
  free(v: Vehicle): void {
    this.open(v);
    const i = this.awake.findIndex((a) => a.real === v);
    if (i >= 0) {
      this.awake.splice(i, 1);
      v.motion.vx = v.motion.vz = v.motion.spin = 0;
    }
    v.motion.down = 0;
  }
  private open(v: Vehicle): void {
    this.unlist(v.id);
    if (!v.body) return;
    this.world.removeRigidBody(v.body);
    this.stale = true;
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
    for (const v of this.real)
      if (!isDead(v.motion)) add(v.id, v.spec, v.motion, v);
    return out;
  }

  /** @param world still there? Otherwise there is nothing to take out of it. */
  dispose(world: boolean): void {
    if (world) {
      for (const handle of this.off)
        this.world.getCollider(handle)?.setEnabled(true);
      for (const v of this.real) this.free(v);
      for (const b of this.own.values()) this.world.removeRigidBody(b);
    }
    for (const v of this.real) v.model?.dispose();
    this.undo.forEach((u) => u());
    vehiclesHome();
  }
}
