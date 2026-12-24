import * as THREE from 'three';
import type { EntranceDoor } from '../systems/entrance-doors';
import { glassLeaf } from './furniture';

/** One leaf of a main door, in metres; `depth` is how far behind the facade line it hangs. */
export const LEAF = { width: 1.2, height: 2.16, depth: 0.135 } as const;

/** All moving main doors of the campus: one draw call for the frames, one for the panes. */
export class GlassDoorField {
  readonly group = new THREE.Group();
  private readonly frame: THREE.InstancedMesh;
  private readonly pane: THREE.InstancedMesh;
  private readonly a = new THREE.Matrix4();
  private readonly b = new THREE.Matrix4();

  constructor(private readonly doors: readonly EntranceDoor[]) {
    this.group.name = 'glass-doors';
    const { frame, pane } = glassLeaf(LEAF.width - 0.006, LEAF.height);
    const add = (geometry: THREE.BufferGeometry, look: THREE.Material) => {
      const mesh = new THREE.InstancedMesh(geometry, look, doors.length * 2);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      return mesh;
    };
    this.frame = add(
      frame,
      new THREE.MeshStandardMaterial({
        name: 'main-door-frame',
        vertexColors: true,
        roughness: 0.4,
        metalness: 0.25,
      }),
    );
    this.pane = add(
      pane,
      new THREE.MeshStandardMaterial({
        name: 'main-door-glass',
        color: '#0c1112',
        roughness: 0.06,
        metalness: 0.3,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
  }

  /** Hangs the leaves of the doors whose hall is in view; the others cost nothing. */
  update(openness: ArrayLike<number>, seen: ReadonlySet<string>): void {
    const { frame, pane, a, b } = this;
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
        frame.setMatrixAt(n, a);
        pane.setMatrixAt(n, a);
        n += 1;
      }
    }
    for (let k = 0; k < 2; k += 1) {
      const mesh = k ? pane : frame;
      mesh.count = n;
      mesh.visible = n > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const mesh of [this.frame, this.pane]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
  }
}
