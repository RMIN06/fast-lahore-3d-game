import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { shake } from '../fx/screen';
import { fxPlay } from '../fx/sound';
import { lifted, liftWhole, readyToLift } from '../realism/lift';
import type { Lift } from '../realism/lift';
import { flat } from '../state/flat';
import { physicsRef } from '../state/minigame-store';
import { usePlayerStore } from '../state/player-store';
import { FURNITURE_GROUPS } from '../systems/furniture-colliders';
import type { GroundAt, Motion } from './motion';
import { driver } from './hook';
import type { DrivePart, DriveView, MakePart } from './parts';
import { Tumble } from './tumble';

// Small loose things: dustbins, cones, plant pots, menu boards, garden chairs. A vehicle throws
// them away and drives on; it never stops at them. Benches, stone urns, marble tables, kerbs,
// walls and trees stay hard, slim poles have their own rules (poles.ts).

type Noise = 'tin' | 'plastic' | 'clay';
interface Kind {
  name: string;
  /** Size of the box: along its x, along its z, height (m). */
  w: number;
  d: number;
  h: number;
  kg: number;
  noise: Noise;
  /** Lids, wheels and handles reach so far out of the box (m). */
  more?: number;
}
/** The boxes of the campus have no names; their sizes tell what stands in them. */
const KINDS: readonly Kind[] = [
  { name: 'bin', w: 0.62, d: 0.72, h: 1, kg: 14, noise: 'plastic' },
  { name: 'bin', w: 0.6, d: 0.75, h: 1, kg: 14, noise: 'plastic' },
  { name: 'bin', w: 0.6, d: 0.7, h: 1, kg: 14, noise: 'plastic' },
  { name: 'round bin', w: 0.55, d: 0.55, h: 1, kg: 11, noise: 'tin' },
  { name: 'cone', w: 0.38, d: 0.38, h: 0.72, kg: 3, noise: 'plastic' },
  { name: 'clay pot', w: 0.6, d: 0.6, h: 0.9, kg: 32, noise: 'clay' },
  { name: 'pot', w: 0.5, d: 0.5, h: 0.8, kg: 16, noise: 'clay' },
  { name: 'plant pot', w: 0.5, d: 0.5, h: 0.6, kg: 12, noise: 'clay' },
  { name: 'plant pot', w: 0.55, d: 0.55, h: 0.7, kg: 14, noise: 'clay' },
  { name: 'board', w: 0.7, d: 0.6, h: 1, kg: 8, noise: 'plastic', more: 0.2 },
  { name: 'post', w: 0.3, d: 0.3, h: 1.12, kg: 9, noise: 'tin', more: 0.12 },
  { name: 'barrow', w: 1.3, d: 0.7, h: 0.7, kg: 20, noise: 'tin', more: 0.3 },
];
const CHAIR: Kind = {
  name: 'chair',
  w: 0.46,
  d: 0.54,
  h: 0.88,
  kg: 4,
  noise: 'plastic',
};
/** A table of the cafe, and the chairs round it: one on each side, so far from its middle (m). */
const TABLE = { w: 1, d: 1, h: 0.8 },
  SITS = 0.74,
  LEGS = 0.38;

/** It stands again after this time, when nobody is so near (s, m). */
const LIES = 300,
  FAR = 45;
/** Nothing flies faster (m/s). */
const FASTEST = 15;
/** A person so near to the place of a chair sits on it (m). */
const SEAT = 0.5;

const same = (a: number, b: number) => Math.abs(a - b) < 0.004;

export interface LightBox {
  id: string;
  x: number;
  /** Its foot. */
  y: number;
  z: number;
  yaw: number;
  w: number;
  d: number;
  h: number;
}
export interface LightPlace extends LightBox {
  kind: Kind;
  /** A chair: its table, and on which side of it. */
  side?: number;
}

/** Which of the boxes of the campus are light things; the chairs have none, their tables have. */
export function lightOf(boxes: readonly LightBox[]): LightPlace[] {
  const out: LightPlace[] = [];
  for (const b of boxes) {
    const is = (k: { w: number; d: number; h: number }) =>
      same(b.w, k.w) && same(b.d, k.d) && same(b.h, k.h);
    const kind = KINDS.find(is);
    if (kind) out.push({ ...b, kind });
    if (!is(TABLE)) continue;
    for (let side = 0; side < 4; side += 1) {
      const a = b.yaw + (side * Math.PI) / 2;
      out.push({
        id: `${b.id}/${side}`,
        x: b.x + Math.cos(a) * SITS,
        y: b.y,
        z: b.z - Math.sin(a) * SITS,
        yaw: a + Math.PI / 2,
        w: CHAIR.w,
        d: CHAIR.d,
        h: CHAIR.h,
        kind: CHAIR,
        side,
      });
    }
  }
  return out;
}

interface Thing extends LightPlace {
  box: RAPIER.Collider | undefined;
  body: Tumble;
  /** Middle, while it stands at its place. */
  from: { x: number; y: number; z: number; yaw: number };
  lift: Lift | undefined;
  /** What it looks like, moved by `move`. */
  shown: THREE.Group;
  move: THREE.Matrix4;
  plants: number[];
  /** It is not at its place. */
  away: boolean;
  age: number;
  quiet: number;
}

const byBox = new Map<number, Thing>();
/** What vehicles have run into since the last picture. */
const touched: { thing: Thing; v: Motion }[] = [];

export const light = {
  /** Is this box a light thing? Then it gives way, and flies in this picture. */
  touch(handle: number, v: Motion): boolean {
    const thing = byBox.get(handle);
    if (!thing) return false;
    if (!touched.some((t) => t.thing === thing)) touched.push({ thing, v });
    return true;
  },
};

const UP = new THREE.Vector3(0, 1, 0);

class Light implements DrivePart {
  private readonly things: Thing[];
  private readonly root = new THREE.Group();
  private readonly floor: GroundAt = { y: 0, kind: 'road' };
  /** Boxes have come or gone: the physics world has to be told. */
  private stale = false;
  private readonly grown = flat.plants;
  /** The big meshes are ready to give something away quickly. */
  private ready = false;
  private readonly here = { x: 0, y: 0, z: 0 };
  private readonly there = { x: 0, y: 0, z: 0 };
  private readonly back = new THREE.Matrix4();
  private readonly mendAll = () => {
    for (const t of this.things) this.mend(t);
  };

  constructor(private readonly d: DriveView) {
    this.root.name = 'light-things';
    d.effects.root.add(this.root);
    const boxes: LightBox[] = [];
    const { colliders } = driver.rig!;
    for (const [id, c] of colliders) {
      if (!id.startsWith('solid:')) continue;
      const half = c.halfExtents();
      if (!half) continue;
      const { x, y, z } = c.translation(),
        q = c.rotation();
      boxes.push({
        id,
        x,
        y: y - half.y,
        z,
        yaw: 2 * Math.atan2(q.y, q.w),
        w: half.x * 2,
        d: half.z * 2,
        h: half.y * 2,
      });
    }
    byBox.clear();
    this.things = lightOf(boxes).map((p) => {
      const box = p.side === undefined ? colliders.get(p.id) : undefined;
      const shown = new THREE.Group();
      shown.matrixAutoUpdate = false;
      const thing: Thing = {
        ...p,
        box,
        body: new Tumble([p.w / 2, p.h / 2, p.d / 2]),
        from: { x: p.x, y: p.y + p.h / 2, z: p.z, yaw: p.yaw },
        lift: undefined,
        shown,
        move: shown.matrix,
        plants: [],
        away: false,
        age: 0,
        quiet: 0,
      };
      this.stand(thing);
      if (box) {
        // As furniture: the wheels look for the ground below it, not for its top.
        box.setCollisionGroups(FURNITURE_GROUPS);
        byBox.set(box.handle, thing);
      }
      return thing;
    });
    lifted.add(this.mendAll);
  }

  private stand(t: Thing): void {
    const { body, from } = t;
    body.x = from.x;
    body.y = from.y;
    body.z = from.z;
    body.q.setFromAxisAngle(UP, from.yaw);
  }

  // ---- a hit ----

  /** Every vehicle that moves: yours, those that slide, those of friends. */
  private vehicles(meet: (v: Motion) => void): void {
    const { car, fleet } = this.d;
    if (car) meet(car.motion);
    for (const b of fleet.awake) if (b.motion !== car?.motion) meet(b.motion);
    for (const f of fleet.friends) meet(f.motion);
  }

  /** Is it in the way of the vehicle? Then `side` tells how deep, and at which side. */
  private inside(t: Thing, v: Motion): boolean {
    const { body } = t,
      { spec } = v;
    const dx = body.x - v.x,
      dz = body.z - v.z;
    if (Math.abs(dx) > 4 || Math.abs(dz) > 4) return false;
    // Over the roof, or on another floor.
    if (body.y > v.y + spec.height * 0.9 || body.y < v.y - 0.6) return false;
    const cos = Math.cos(v.yaw),
      sin = Math.sin(v.yaw),
      a = dx * cos - dz * sin - spec.mid,
      b = dx * sin + dz * cos,
      r = Math.min(t.w, t.d) / 2;
    const da = spec.half[0] + r - Math.abs(a),
      db = spec.half[1] + r - Math.abs(b);
    if (da <= 0 || db <= 0) return false;
    // At the nose and the tail it goes on before the vehicle, not to the side.
    const ends = da < db * 1.6;
    const way = Math.sign(ends ? a : b) || 1;
    side.deep = ends ? da : db;
    side.nx = ends ? cos * way : sin * way;
    side.nz = ends ? -sin * way : cos * way;
    side.off = ends ? b / spec.half[1] : 0;
    side.sx = sin;
    side.sz = cos;
    return true;
  }

  private hit(t: Thing, v: Motion): void {
    const { body } = t;
    if (!this.inside(t, v)) return;
    const ux = v.vx + v.spin * (body.z - v.z),
      uz = v.vz - v.spin * (body.x - v.x),
      speed = Math.min(FASTEST, Math.hypot(ux, uz)),
      into = ux * side.nx + uz * side.nz;
    if (into < 0.12) return;
    if (!t.away && !this.raise(t)) return;
    const own = this.d.car?.motion === v;
    t.age = 0;
    // Each thing flies in its own way, the same one on every computer.
    const dice = Math.abs(Math.sin(t.from.x * 12.9898 + t.from.z * 78.233));
    const k = speed / (Math.hypot(ux, uz) || 1),
      fast = speed > 2;
    body.vx = ux * k * 1.12 + side.sx * side.off * speed * 0.3;
    body.vz = uz * k * 1.12 + side.sz * side.off * speed * 0.3;
    body.vy = fast ? Math.min(4.6, 0.7 + speed * (0.2 + 0.1 * dice)) : 0;
    const roll = Math.min(10, speed * (fast ? 0.75 + 0.4 * dice : 0.9)),
      long = Math.hypot(body.vx, body.vz) || 1;
    body.wx = (body.vz / long) * roll;
    body.wz = (-body.vx / long) * roll;
    body.wy = (dice - 0.5) * Math.min(8, speed);
    body.wake();
    // Tonnes against kilograms: hardly anything for a car, a jerk for a motorbike.
    const kg = v.spec.mass * 1000,
      lost = t.kind.kg / (kg + t.kind.kg);
    if (!this.isFriend(v)) {
      v.vx *= 1 - lost;
      v.vz *= 1 - lost;
    }
    this.noise(t, speed);
    if (own) shake(Math.min(0.03, 0.004 + speed * 0.0022), 0.2);
  }
  private isFriend(v: Motion): boolean {
    for (const f of this.d.fleet.friends) if (f.motion === v) return true;
    return false;
  }

  private noise(t: Thing, speed: number): void {
    if (t.quiet > 0) return;
    t.quiet = 0.25;
    const at: [number, number, number] = [t.body.x, t.body.y, t.body.z],
      gain = Math.min(1, 0.25 + speed / 14);
    const { noise, kg } = t.kind;
    if (noise === 'tin') fxPlay('fx-drive-clank', { at, gain });
    else
      fxPlay('fx-drive-bump', {
        at,
        gain,
        rate: 1.55 - Math.min(0.5, kg / 40),
      });
    if (noise === 'clay' && speed > 4)
      fxPlay('fx-drive-crunch', { at, gain: gain * 0.45, rate: 1.3 });
  }

  private campus(): THREE.Object3D | undefined {
    let top: THREE.Object3D = this.d.effects.root;
    while (top.parent) top = top.parent;
    return top.getObjectByName('realistic-world');
  }
  /** Out of the big meshes of the campus, together with the plant in it. */
  private raise(t: Thing): boolean {
    const world = this.campus();
    if (!world) return false;
    const more = 0.1 + (t.kind.more ?? 0),
      cos = Math.cos(t.yaw),
      sin = Math.sin(t.yaw);
    const high = t.y + t.h + 0.35;
    if (t.side === undefined) {
      const r = Math.hypot(t.w, t.d) / 2 + more * 1.5;
      const box = new THREE.Box3(
        new THREE.Vector3(t.x - r, t.y - 0.05, t.z - r),
        new THREE.Vector3(t.x + r, high, t.z + r),
      );
      t.lift = liftWhole(world, box, (p) => {
        const dx = p.x - t.x,
          dz = p.z - t.z;
        return (
          p.y > t.y - 0.05 &&
          p.y < high &&
          Math.abs(dx * cos - dz * sin) < t.w / 2 + more &&
          Math.abs(dx * sin + dz * cos) < t.d / 2 + more
        );
      }).get(0);
    } else this.raiseChair(t, world, high);
    t.plants = flat.plants.flatMap((p, i) =>
      t.box &&
      Math.hypot(p.x - t.x, p.z - t.z) < 0.35 &&
      (p.y ?? 0) > t.y - 0.1 &&
      (p.y ?? 0) < high
        ? [i]
        : [],
    );
    if (!t.lift && !t.plants.length) return false;
    for (const m of t.lift?.meshes ?? []) {
      m.frustumCulled = true;
      t.shown.add(m);
    }
    this.stand(t);
    this.root.add(t.shown);
    t.away = true;
    if (t.box) {
      t.box.setEnabled(false);
      this.stale = true;
    }
    return true;
  }
  /** The chair on this side of the table; what lies on the table and its legs stay. */
  private raiseChair(t: Thing, world: THREE.Object3D, high: number): void {
    const a = t.yaw - Math.PI / 2,
      x = t.x - Math.cos(a) * SITS,
      z = t.z + Math.sin(a) * SITS,
      cos = Math.cos(a),
      sin = Math.sin(a);
    const box = new THREE.Box3(
      new THREE.Vector3(x - 1.35, t.y - 0.05, z - 1.35),
      new THREE.Vector3(x + 1.35, high, z + 1.35),
    );
    t.lift = liftWhole(
      world,
      box,
      (p) =>
        p.y > t.y - 0.05 && p.y < high && Math.hypot(p.x - x, p.z - z) < 1.35,
      (p) => {
        const dx = p.x - x,
          dz = p.z - z,
          far = dx * cos - dz * sin,
          beside = dx * sin + dz * cos;
        const leg =
          Math.abs(Math.abs(far) - LEGS) < 0.03 &&
          Math.abs(Math.abs(beside) - LEGS) < 0.03;
        return far > Math.abs(beside) && Math.hypot(far, beside) > 0.4 && !leg
          ? 0
          : undefined;
      },
    ).get(0);
    if (!t.lift) return;
    // Now one knows where exactly it stands.
    const all = new THREE.Box3();
    for (const m of t.lift.meshes) {
      m.geometry.computeBoundingBox();
      all.union(m.geometry.boundingBox!);
    }
    t.from.x = (all.min.x + all.max.x) / 2;
    t.from.z = (all.min.z + all.max.z) / 2;
  }

  // ---- every picture ----

  update(dt: number, d: DriveView): void {
    if (flat.plants !== this.grown) return; // another campus: this visit is over
    // While somebody gets in and drives off.
    if (!this.ready && (d.car || d.fleet.friends.length)) {
      const world = this.campus();
      this.ready = !world || !readyToLift(world);
    }
    for (const { thing, v } of touched) this.hit(thing, v);
    touched.length = 0;
    this.meeting.length = 0;
    this.vehicles(this.remember);
    for (const t of this.things) {
      // Chairs have no box, and what is in the air has none now.
      if (!t.box || t.body.awake)
        for (const v of this.meeting)
          if (t.body.awake) this.carry(t, v);
          else if (t.away || !this.taken(t)) this.hit(t, v);
      if (!t.box || !this.meetsFriend(t)) continue;
      for (const f of d.fleet.friends) this.hit(t, f.motion);
    }
    if (this.stale) this.tellPhysics();
    let moved = false;
    for (const t of this.things) {
      t.quiet -= dt;
      if (!t.away) continue;
      if (t.body.awake) {
        this.fly(t, dt);
        moved = true;
      } else this.wait(t, dt);
    }
    if (this.stale) this.tellPhysics();
    if (moved) flat.stir();
  }
  private readonly meeting: Motion[] = [];
  private readonly remember = (v: Motion) => void this.meeting.push(v);
  /** Friends' vehicles do not ask the physics world: they are looked at here. */
  private meetsFriend(t: Thing): boolean {
    return !t.body.awake && this.d.fleet.friends.length > 0;
  }
  private tellPhysics(): void {
    this.stale = false;
    physicsRef.current?.world.step();
  }

  /** Somebody sits there. */
  private taken(t: Thing): boolean {
    if (t.side === undefined) return false;
    for (const p of this.d.people)
      if (
        Math.hypot(p.x - t.from.x, p.z - t.from.z) < SEAT &&
        Math.abs(p.y - t.y) < 1
      )
        return true;
    return false;
  }

  /** Before the bumper: it is pushed on. */
  private carry(t: Thing, v: Motion): void {
    if (!this.inside(t, v)) return;
    const { body } = t;
    const u =
        (v.vx + v.spin * (body.z - v.z)) * side.nx +
        (v.vz - v.spin * (body.x - v.x)) * side.nz,
      has = body.vx * side.nx + body.vz * side.nz;
    const go = Math.min(0.12, side.deep);
    // With a wall behind it, it stays under the bumper: it never holds the vehicle.
    if (!this.open(t, side.nx * go, side.nz * go)) return;
    body.x += side.nx * go;
    body.z += side.nz * go;
    if (has < u) {
      body.vx += (u - has) * side.nx;
      body.vz += (u - has) * side.nz;
    }
  }

  private open(t: Thing, dx: number, dz: number): boolean {
    const { here, there } = this,
      { body } = t;
    here.x = body.x;
    here.z = body.z;
    there.x = body.x + dx;
    there.z = body.z + dz;
    // `open` looks 0.7 m higher than it is told.
    here.y = there.y = Math.max(this.floor.y + 0.02, body.y - 0.7);
    return this.d.around.open(here, there);
  }

  private fly(t: Thing, dt: number): void {
    const { body } = t;
    const { around } = this.d;
    const at = around.ground(body.x, body.z, body.y + 0.3, this.floor)
      ? this.floor.y
      : t.y;
    const dx = body.vx * dt,
      dz = body.vz * dt;
    if (Math.hypot(dx, dz) > 0.002 && !this.open(t, dx, dz)) {
      // Off the wall, with less of it.
      if (this.open(t, dx, 0)) body.vz *= -0.35;
      else if (this.open(t, 0, dz)) body.vx *= -0.35;
      else {
        body.vx *= -0.35;
        body.vz *= -0.35;
      }
      body.wx *= 0.6;
      body.wz *= 0.6;
      this.noise(t, 4);
    }
    body.step(dt, at);
    if (body.landed > 1.3 && t.quiet <= 0) {
      t.quiet = 0.2;
      fxPlay(t.kind.noise === 'tin' ? 'fx-drive-clank' : 'fx-drive-thud', {
        at: [body.x, body.y, body.z],
        gain: Math.min(0.8, body.landed / 7),
        rate: 1.25,
      });
    }
    body.landed = 0;
    this.show(t);
    if (body.awake || !t.box) return;
    // It lies: whoever walks there goes round it, and the next vehicle meets it here.
    t.box.setTranslation(body);
    t.box.setRotation(body.q);
    t.box.setEnabled(true);
    this.stale = true;
  }

  private show(t: Thing): void {
    const { body, from, move } = t;
    // From its place to where it is.
    this.back.makeRotationY(-from.yaw);
    this.back.multiply(shift.makeTranslation(-from.x, -from.y, -from.z));
    move.makeRotationFromQuaternion(body.q);
    move.setPosition(body.x, body.y, body.z);
    move.multiply(this.back);
    t.shown.matrixWorldNeedsUpdate = true;
    for (const i of t.plants) flat.carry(i, move.elements);
  }

  private wait(t: Thing, dt: number): void {
    t.age += dt;
    if (t.age > 4 && this.taken(t)) return this.mend(t);
    if (t.age < LIES) return;
    const [x, , z] = usePlayerStore.getState().position;
    if (
      Math.hypot(x - t.x, z - t.z) > FAR &&
      Math.hypot(x - t.body.x, z - t.body.z) > FAR
    )
      this.mend(t);
  }

  private mend(t: Thing): void {
    if (!t.away) return;
    t.away = false;
    t.body.awake = false;
    this.stand(t);
    for (const i of t.plants) flat.carry(i, undefined);
    t.plants = [];
    this.root.remove(t.shown);
    t.shown.clear();
    t.lift?.back();
    t.lift = undefined;
    if (!t.box) return;
    t.box.setTranslation(t.from);
    t.box.setRotation(t.body.q);
    t.box.setEnabled(true);
    this.stale = true;
  }

  home(id?: string): void {
    if (id === undefined) this.mendAll();
  }
  dispose(): void {
    this.mendAll();
    lifted.delete(this.mendAll);
    byBox.clear();
    touched.length = 0;
    this.root.removeFromParent();
  }
}

/** The side of the vehicle a thing is at: used again for each. */
const side = { deep: 0, nx: 0, nz: 0, off: 0, sx: 0, sz: 0 };
const shift = new THREE.Matrix4();

export const lights: MakePart = (d) => new Light(d);
