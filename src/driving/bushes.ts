import { Color, Vector3 } from 'three';
import { fxPlay, fxWant } from '../fx/sound';
import { shake } from '../fx/screen';
import { Puffs } from '../minigames/board/puffs';
import { air } from '../realism/atmosphere';
import { flat } from '../state/flat';
import type { Look } from '../state/flat';
import { FURNITURE_GROUPS } from '../systems/furniture-colliders';
import { driveEvents } from './events';
import type { Crash } from './events';
import { nearestPoint } from './fleet';
import { driver } from './hook';
import type { Motion } from './motion';
import type { DriveView, MakePart } from './parts';
import { soft, softBoxes, under } from './soft';
import type { BoxAt } from './soft';
import { SPECS } from './specs';

// Hedges and flowers that give way: they take speed, lie down and throw leaves.
// soft.ts knows the hedges, state/flat.ts what lies; realism/plants.ts draws it.

/** Speed a hedge takes, once (m/s). */
const COSTS = { car: 1.5, bike: 3 };
/** It never stops a vehicle that is in it already (m/s). */
const ROLLS = 0.6;
const LEAVES = 12;
/** A flower falls this far beside the tyre (m). */
const BESIDE = 0.2;
/** Longer than this in one picture, and somebody has put it there (m). */
const JUMP = 4;
const STRIDE = 0.35;
const INK = new Color('#5f7a34');

/** Takes the speed of one hedge; tells how much it was. */
export function brake(v: Motion): number {
  const speed = v.speed;
  const left = Math.max(
    Math.min(speed, ROLLS),
    speed - (v.spec.kind === 'bike' ? COSTS.bike : COSTS.car),
  );
  if (left >= speed) return 0;
  v.vx *= left / speed;
  v.vz *= left / speed;
  return speed - left;
}

/** Finds the hedges among the boxes of the campus. */
function findHedges(): void {
  const { colliders } = driver.rig!;
  const boxes: BoxAt[] = [];
  for (const [id, c] of colliders) {
    if (!id.startsWith('solid:')) continue;
    const half = c.halfExtents();
    if (!half) continue;
    const at = c.translation(),
      q = c.rotation();
    const yaw = 2 * Math.atan2(q.y, q.w);
    boxes.push({ id, x: at.x, z: at.z, hx: half.x, hz: half.z, yaw });
  }
  const found = new Map<number, readonly number[]>();
  for (const [id, plants] of softBoxes(boxes, flat.plants)) {
    const c = colliders.get(id)!;
    // As furniture: the wheels look for the ground below it, not for its top.
    c.setCollisionGroups(FURNITURE_GROUPS);
    found.set(c.handle, plants);
    plants.forEach(flat.fence);
  }
  soft.set(found);
}

export const bushes: MakePart = ({ effects }) => {
  findHedges();
  const leaves = new Puffs(LEAVES * 3, INK, 0.8);
  effects.root.add(leaves.points);

  const leaf = {
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 1,
    from: 0.1,
    to: 0.1,
    thick: 0.9,
  };
  const look: Look = { x: 0, z: 0, dx: 0, dz: 1 };
  const eye = new Vector3(),
    dir = new Vector3();
  let wanted = false,
    quiet = 0,
    own: Motion | undefined;
  /** Where each vehicle was in the last picture. */
  const lasts = new WeakMap<Motion, { x: number; z: number }>();
  const crash: Crash = {
    vehicle: '',
    driven: true,
    speed: 0,
    x: 0,
    y: 0,
    z: 0,
    nx: 0,
    nz: 0,
    what: 'bush',
    other: undefined,
  };

  const throwLeaves = (n: number, v: Motion, high: number) => {
    const way = Math.sign(v.ahead) || 1,
      [hx, hz] = v.spec.half;
    for (let i = 0; i < n; i += 1) {
      const side = (Math.random() * 2 - 1) * hz;
      leaf.x = v.worldX(way * hx, side);
      leaf.z = v.worldZ(way * hx, side);
      leaf.y = v.y + high * (0.3 + 0.7 * Math.random());
      leaf.vx = v.vx * 0.35 + (Math.random() - 0.5) * 2.6;
      leaf.vz = v.vz * 0.35 + (Math.random() - 0.5) * 2.6;
      leaf.vy = 0.5 + Math.random() * 1.3;
      leaf.life = 0.6 + Math.random() * 0.6;
      leaf.from = 0.08 + Math.random() * 0.08;
      leaf.to = leaf.from + 0.12;
      leaves.emit(leaf);
    }
  };
  const rustle = (v: Motion, gain: number) =>
    fxPlay('fx-bush-rustle', { at: [v.x, v.y + 0.5, v.z], gain });

  /** The hedges somebody drives through now. */
  const hedges = (d: DriveView) => {
    for (const p of soft.passes) {
      const { v } = p;
      const yaw = Math.atan2(-v.vz, v.vx);
      for (const i of p.plants)
        if (!flat.isFlat(i) && under(v, flat.plants[i]!, 0.35))
          flat.lay(i, yaw);
      if (!p.fresh) continue;
      p.fresh = false;
      const speed = v.speed;
      const lost = brake(v);
      if (!lost) continue;
      throwLeaves(LEAVES, v, 0.9);
      rustle(v, Math.min(1, 0.45 + speed / 16));
      quiet = 0.35;
      const { car } = d;
      if (car?.motion !== v) continue;
      shake(0.012, 0.22);
      const way = Math.sign(v.ahead) || 1;
      crash.vehicle = car.home ?? car.id;
      // Only what the hedge has taken: leaves make no dents.
      crash.speed = lost;
      crash.x = v.worldX(way * v.spec.half[0], 0);
      crash.y = v.y;
      crash.z = v.worldZ(way * v.spec.half[0], 0);
      crash.nx = -v.vx / (v.speed || 1);
      crash.nz = -v.vz / (v.speed || 1);
      driveEvents.crash(crash);
    }
  };

  /** Flowers and low palms under the wheels, all along the way since the last picture. */
  const flowers = (v: Motion, friend = false) => {
    let last = lasts.get(v);
    const known = last !== undefined;
    if (!last) lasts.set(v, (last = { x: v.x, z: v.z }));
    const dx = v.x - last.x,
      dz = v.z - last.z,
      far = Math.hypot(dx, dz);
    const same = known && far < JUMP;
    if (same && far < 0.02) return;
    last.x = v.x;
    last.z = v.z;
    if (!same || v.airborne) return;
    const { spec } = v;
    const yaw = Math.atan2(-dz, dx),
      half = spec.tyre / 2 + BESIDE,
      n = Math.ceil(far / STRIDE);
    let fell = 0;
    for (let w = 0; w < 4; w += 1) {
      if (!spec.track && w % 2) continue;
      const ax = w < 2 ? spec.front : spec.rear,
        az = w % 2 ? spec.track : -spec.track;
      const x = v.worldX(ax, az),
        z = v.worldZ(ax, az);
      for (let k = 0; k < n; k += 1)
        fell += flat.flatten(
          x - (dx * k) / n,
          z - (dz * k) / n,
          half,
          yaw,
          friend ? v.y : v.under[w],
        );
    }
    // Your own goes through hedges with `soft`; that of a friend only lays them down.
    if (friend)
      for (const at of [spec.half[0], 0, -spec.half[0]])
        fell += flat.flatten(
          v.worldX(at, 0),
          v.worldZ(at, 0),
          spec.half[1] + BESIDE,
          yaw,
          v.y,
          true,
        );
    if (!fell) return;
    throwLeaves(Math.min(4, fell + 1), v, 0.35);
    if (quiet <= 0) {
      quiet = 0.3;
      rustle(v, 0.35);
    }
  };

  let seen: DriveView;
  /** A vehicle that stands on it keeps it down. */
  const held = (i: number): boolean => {
    const { x, z } = flat.plants[i]!;
    const on = (
      spec: (typeof SPECS)[keyof typeof SPECS],
      at: { x: number; z: number; yaw: number },
    ) => {
      if (Math.abs(at.x - x) > 4 || Math.abs(at.z - z) > 4) return false;
      const [px, pz] = nearestPoint(spec, at, x, z);
      return Math.hypot(px - x, pz - z) < 0.6;
    };
    return (
      seen.fleet.real.some((r) => on(r.spec, r.motion)) ||
      seen.fleet.parked.some((p) => !p.gone && on(SPECS[p.kind], p))
    );
  };

  return {
    update(dt, d) {
      seen = d;
      if (d.car && !wanted) {
        wanted = true;
        fxWant('bush');
      }
      quiet -= dt;
      hedges(d);
      soft.update(dt);
      // Who gets in again begins a new way.
      if (own && own !== d.car?.motion) lasts.delete(own);
      own = d.car?.motion;
      if (own) flowers(own);
      for (const v of d.fleet.friends) flowers(v.motion, true);
      if (flat.lying) {
        d.camera.getWorldPosition(eye);
        d.camera.getWorldDirection(dir);
        const flatWay = Math.hypot(dir.x, dir.z) || 1;
        look.x = eye.x;
        look.z = eye.z;
        look.dx = dir.x / flatWay;
        look.dz = dir.z / flatWay;
        flat.update(dt, look, held);
      }
      if (!leaves.points.visible) return;
      (leaves.points.material.uniforms.uInk!.value as Color)
        .copy(INK)
        .multiplyScalar(0.12 + 0.88 * air.uDay.value);
      leaves.update(dt);
    },
    home(id) {
      // One vehicle that goes home leaves its way through the garden behind.
      if (id === undefined) flat.home();
    },
    dispose() {
      flat.home();
      soft.clear();
      leaves.dispose();
    },
  };
};
