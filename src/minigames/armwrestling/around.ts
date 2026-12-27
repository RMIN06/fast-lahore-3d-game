import * as THREE from 'three';
import type { Place, Watchers } from '../sports/watchers';
import { TABLE } from './wrestlers';

// What is round the two at the table: glasses of tea that jump when a hand
// comes down, and the friends, who lean in and hop.

const TOP = TABLE.table.h;
/** On the table, away from arms and hands. */
const GLASSES = [
  [-0.55, -0.12],
  [0.54, -0.02],
] as const;

/** Two small glasses of chai in one mesh. */
export class Glasses {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

  constructor(parent: THREE.Object3D) {
    const at: number[] = [],
      colour: number[] = [],
      normal: number[] = [];
    const tea = new THREE.Color('#a5642f'),
      glass = new THREE.Color('#dfe9ea');
    const lathe = (
      rows: readonly (readonly [number, number])[],
      c: THREE.Color,
      x: number,
      z: number,
    ) => {
      const g = new THREE.LatheGeometry(
        rows.map(([r, y]) => new THREE.Vector2(r, y)),
        16,
      ).toNonIndexed();
      g.translate(x, TOP, z);
      at.push(...g.getAttribute('position').array);
      normal.push(...g.getAttribute('normal').array);
      for (let i = g.getAttribute('position').count; i > 0; i -= 1)
        colour.push(c.r, c.g, c.b);
      g.dispose();
    };
    for (const [x, z] of GLASSES) {
      lathe(
        [
          [0, 0.003],
          [0.024, 0.003],
          [0.026, 0.006],
          [0.031, 0.062],
          [0, 0.062],
        ],
        tea,
        x,
        z,
      );
      lathe(
        [
          [0.031, 0.062],
          [0.033, 0.084],
          [0.031, 0.084],
          [0.029, 0.062],
        ],
        glass,
        x,
        z,
      );
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
    this.mesh = new THREE.Mesh(
      g,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.2,
        side: THREE.DoubleSide,
      }),
    );
    this.mesh.name = 'arm-glasses';
    this.mesh.castShadow = true;
    parent.add(this.mesh);
  }

  /** @param jump 0..1 */
  hop(jump: number) {
    this.mesh.position.y = 0.015 * jump;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.removeFromParent();
  }
}

/**
 * Who would stand right behind the other one's head moves aside; the rest look
 * over the sign from behind it. `root`: the frame of the table.
 */
export function aside(places: Place[], root: THREE.Object3D): Place[] {
  const v = new THREE.Vector3();
  return places.map((p) => {
    root.worldToLocal(v.set(p.x, p.y, p.z));
    if (v.z > -0.5 || v.x < 0.4) return p;
    v.x = Math.max(v.x, 1.15);
    v.z = Math.min(v.z, -1.2);
    root.localToWorld(v);
    return { ...p, x: v.x, z: v.z };
  });
}

/** They lean in as an arm goes down and hop when it is there. After `Watchers.update`. */
export function lively(crowd: Watchers, near: number, time: number) {
  for (const { rig, place, habit, act, wait } of crowd.people) {
    const { group } = rig;
    group.rotation.order = 'YXZ';
    group.rotation.x = -0.08 * near * (0.5 + 0.5 * habit);
    const hops = act?.endsWith('cheer') && wait <= 0;
    group.position.y =
      place.y + (hops ? 0.09 * Math.abs(Math.sin(time * 7 + habit * 6)) : 0);
  }
}
