import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { EntranceDoor } from '../systems/entrance-doors';
import { glassLeaf } from './furniture';

/** One leaf of a main door, in metres; `depth` is how far behind the facade line it hangs. */
export const LEAF = { width: 1.2, height: 2.16, depth: 0.135 } as const;

/** Frame, handles and see-through pane in one mesh; how clear a part is stands in its vertex colour. */
function leaf(): THREE.BufferGeometry {
  const { frame, pane } = glassLeaf(LEAF.width - 0.006, LEAF.height);
  // The pane comes last, so that the handle behind it shows through.
  const back = pane.clone();
  back.index!.array.reverse();
  const n = back.getAttribute('normal').array;
  for (let i = 0; i < n.length; i += 1) n[i] = -n[i]!;
  const parts = [frame, pane, back].map((g, i) => {
    const count = g.getAttribute('position').count,
      from = i ? undefined : g.getAttribute('color'),
      colour = new Float32Array(count * 4);
    for (let k = 0; k < count; k += 1)
      colour.set(
        from
          ? [from.getX(k), from.getY(k), from.getZ(k), 1]
          : [0.004, 0.006, 0.006, 0.34],
        k * 4,
      );
    const out = new THREE.BufferGeometry();
    out.setIndex(g.index);
    out.setAttribute('position', g.getAttribute('position'));
    out.setAttribute('normal', g.getAttribute('normal'));
    out.setAttribute('color', new THREE.BufferAttribute(colour, 4));
    return out;
  });
  const merged = mergeGeometries(parts);
  [frame, pane, back].forEach((g) => g.dispose());
  return merged;
}

/** All moving main doors of the campus in one draw call, and none while they are out of view. */
export class GlassDoorField {
  readonly mesh: THREE.InstancedMesh;
  private readonly a = new THREE.Matrix4();
  private readonly b = new THREE.Matrix4();

  constructor(private readonly doors: readonly EntranceDoor[]) {
    this.mesh = new THREE.InstancedMesh(
      leaf(),
      new THREE.MeshStandardMaterial({
        name: 'main-door',
        vertexColors: true,
        transparent: true,
        roughness: 0.28,
        metalness: 0.25,
      }),
      doors.length * 2,
    );
    this.mesh.name = 'glass-doors';
    this.mesh.count = 0;
    this.mesh.receiveShadow = true;
  }

  /** Hangs the leaves of the doors whose hall is in view; the others cost nothing. */
  update(
    openness: ArrayLike<number>,
    seen: Pick<ReadonlySet<string>, 'has'>,
  ): void {
    const { mesh, a, b } = this;
    let n = 0;
    for (let i = 0; i < this.doors.length; i += 1) {
      const d = this.doors[i]!;
      if (!seen.has(d.buildingId)) continue;
      // Starts and stops softly.
      const t = openness[i]!,
        turn = (t * t * (3 - 2 * t) * Math.PI) / 2;
      for (let side = -1; side <= 1; side += 2) {
        a.makeRotationY(d.yaw).setPosition(
          d.position[0],
          d.position[1] + 0.014,
          d.position[2],
        );
        a.multiply(b.makeTranslation(side * LEAF.width, 0, LEAF.depth));
        a.multiply(b.makeRotationY(side * turn + (side > 0 ? Math.PI : 0)));
        mesh.setMatrixAt(n, a);
        n += 1;
      }
    }
    mesh.count = n;
    mesh.visible = n > 0;
    mesh.instanceMatrix.needsUpdate = true;
    if (n) mesh.computeBoundingSphere();
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
