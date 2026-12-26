import type RAPIER from '@dimforge/rapier3d-compat';
import type { Rapier, World } from '../../systems/physics';
import type { Vec3 } from '../types';
import { outOf } from './block';
import { heightAt, netOf } from './wreck/heap';
import type { Heap } from './wreck/heap';
import type { Block } from './wreck/show';

// What carries somebody who climbs over the ruins: one smooth net and nothing
// else. The pieces are only drawn, and what stood here no longer stops anybody.

/** Where the net is lower than this it is the lawn, and what grows there stays (m). */
const FOOT = 0.1,
  /** Between two places that are tried (m). */
  GRID = 0.7,
  /** A walker is 0.3 m wide to each side; from any place the next tried one is not 0.5 m away. */
  WIDE = 0.8,
  TALL = 1.9,
  /** So far above the net nothing may be (m): less is not felt. */
  OVER = 0.05;

/**
 * Puts the net into the world. Everything that would touch a walker anywhere on
 * it is switched off, whatever it is; the result brings all of it back.
 */
export function openRuins(
  R: Rapier,
  world: World,
  block: Block,
  heap: Heap,
  player: RAPIER.Collider,
): () => void {
  const shut = new Set<RAPIER.Collider>();
  const upright = { x: 0, y: 0, z: 0, w: 1 },
    body = new R.Capsule(TALL / 2 - WIDE, WIDE);
  const x1 = heap.x + (heap.nx - 1) * heap.step,
    z1 = heap.z + (heap.nz - 1) * heap.step;
  for (let z = heap.z; z <= z1; z += GRID)
    for (let x = heap.x; x <= x1; x += GRID) {
      const y = heightAt(heap, x, z);
      if (y < FOOT) continue;
      const at = outOf(block, x, y + OVER + TALL / 2, z);
      world.intersectionsWithShape(
        { x: at[0], y: at[1], z: at[2] },
        upright,
        body,
        (c) => {
          shut.add(c);
          return true;
        },
        undefined,
        undefined,
        player,
      );
    }
  shut.forEach((c) => c.setEnabled(false));
  const { points, index } = netOf(heap, (x, y, z) => outOf(block, x, y, z));
  const net = world.createCollider(
    R.ColliderDesc.trimesh(points, index).setFriction(0.9),
  );
  world.step();
  return () => {
    world.removeCollider(net, false);
    shut.forEach((c) => c.isValid() && c.setEnabled(true));
  };
}

/** For the cup: not far from the front, nearly flat, and no piece over it. */
export function cupPlace(block: Block, heap: Heap): Vec3 {
  const [x0, x1, z0] = block.plan.room;
  /** How far the pieces around stick out of the net there. */
  const buried = (x: number, z: number) => {
    const i = Math.round((x - heap.x) / heap.step),
      k = Math.round((z - heap.z) / heap.step);
    let most = 0;
    for (let a = -1; a <= 1; a += 1)
      for (let b = -1; b <= 1; b += 1) {
        const c = (k + b) * heap.nx + i + a;
        most = Math.max(most, (heap.raw[c] ?? 0) - (heap.high[c] ?? 0));
      }
    return most;
  };
  let best = Infinity,
    cx = (x0 + x1) / 2,
    cz = z0 + 9;
  for (let x = x0 + 14; x < x1 - 14; x += 0.5)
    for (let z = z0 + 5; z < z0 + 15; z += 0.5) {
      const y = heightAt(heap, x, z),
        tilt =
          Math.abs(heightAt(heap, x + 1, z) - heightAt(heap, x - 1, z)) +
          Math.abs(heightAt(heap, x, z + 1) - heightAt(heap, x, z - 1));
      const bad =
        tilt * 3 +
        Math.abs(x - (x0 + x1) / 2) * 0.05 -
        y * 0.15 +
        buried(x, z) * 4;
      if (bad < best) {
        best = bad;
        cx = x;
        cz = z;
      }
    }
  return outOf(block, cx, heightAt(heap, cx, cz), cz);
}
