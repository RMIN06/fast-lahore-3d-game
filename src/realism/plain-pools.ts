import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
} from 'three';
import { pools } from '../fx/water';
import { poolAt } from '../fx/water-shape';
import type { Pool } from '../fx/water-shape';
import { drawnGroundAt } from '../world/footing';

const AROUND = 40;

/** The edge of a pool, as corners around its middle: the same numbers that say where it is deep. */
export function poolEdge(pool: Pool): [number, number][] {
  return Array.from({ length: AROUND }, (_, i) => {
    const a = (i / AROUND) * Math.PI * 2;
    let r = pool.r * 1.5;
    while (
      r > 0.1 &&
      poolAt(pool.x + Math.cos(a) * r, pool.z + Math.sin(a) * r, pool) <
        pool.full / 2
    )
      r -= 0.05;
    return [pool.x + Math.cos(a) * r, pool.z + Math.sin(a) * r];
  });
}

/**
 * The pools a game puts on the ground, as plain dark water. Only until the look of rain is
 * built (state/rain-look.ts): a player must see a puddle that counts.
 */
export class PlainPools {
  readonly group = new Group();
  private readonly water = new MeshStandardMaterial({
    color: '#2b3336',
    roughness: 0.08,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  private shown: readonly Pool[] = [];

  update(plain: boolean): void {
    const list = plain ? pools.list : [];
    if (list === this.shown || (!list.length && !this.shown.length)) return;
    this.shown = list;
    this.clear();
    for (const pool of list) {
      const y = drawnGroundAt(pool.x, pool.z) + 0.012,
        at = [pool.x, y, pool.z],
        index: number[] = [];
      poolEdge(pool).forEach(([x, z], i) => {
        at.push(x, y, z);
        index.push(0, ((i + 1) % AROUND) + 1, i + 1);
      });
      const shape = new BufferGeometry();
      shape.setAttribute(
        'position',
        new BufferAttribute(new Float32Array(at), 3),
      );
      shape.setIndex(index);
      shape.computeVertexNormals();
      const mesh = new Mesh(shape, this.water);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }
  private clear() {
    for (const mesh of this.group.children) (mesh as Mesh).geometry.dispose();
    this.group.clear();
  }
  dispose(): void {
    this.clear();
    this.water.dispose();
  }
}
