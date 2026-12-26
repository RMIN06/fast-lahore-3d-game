import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Mesh,
  MeshStandardMaterial,
} from 'three';
import type { ClassStage } from './stage';
import type { TeacherActor } from './teacher';

// Modesty in the dark. Hard light and a bright door draw the shape of a body
// much more sharply than daylight. So a woman who teaches wears a wide cloak
// in these scenes: from the neck down there is only cloth that hangs.

const ROUND = 72;
/** The joint of the head is as high as the mouth; the cloth begins below (m). */
const COLLAR = 0.11;
/** Height as a part of the neck's, half width, half depth (m), folds. */
const CUT = [
  [1.0, 0.07, 0.07, 0],
  [0.985, 0.15, 0.1, 0],
  [0.95, 0.22, 0.135, 0.01],
  [0.88, 0.262, 0.172, 0.02],
  [0.74, 0.292, 0.212, 0.035],
  [0.55, 0.32, 0.252, 0.05],
  [0.3, 0.348, 0.29, 0.062],
  [0.035, 0.372, 0.318, 0.07],
] as const;

function shape(): BufferGeometry {
  const position: number[] = [],
    index: number[] = [];
  for (const [y, w, d, fold] of CUT)
    for (let i = 0; i <= ROUND; i += 1) {
      const a = (i / ROUND) * Math.PI * 2;
      // Deep and shallow folds in turn, none of them follows the body.
      const f =
        1 + fold * (0.65 * Math.cos(a * 9 + 0.6) + 0.35 * Math.cos(a * 14));
      position.push(Math.sin(a) * w * f, y, Math.cos(a) * d * f);
    }
  const row = ROUND + 1;
  for (let r = 0; r + 1 < CUT.length; r += 1)
    for (let i = 0; i < ROUND; i += 1) {
      const p = r * row + i;
      index.push(p, p + row, p + 1, p + 1, p + row, p + row + 1);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export class Cloak {
  readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  private who: TeacherActor | undefined;

  constructor(stage: ClassStage) {
    this.mesh = new Mesh(
      stage.own(shape()),
      stage.own(new MeshStandardMaterial({ roughness: 1, metalness: 0 })),
    );
    this.mesh.name = 'cloak';
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    stage.onEnd(() => this.off());
  }

  /** Black in the dark; `lit` = in the colour of the dress. Men stay as they are. */
  on(t: TeacherActor, lit = false) {
    if (t.who.body !== 'female') return;
    this.who = t;
    t.body.root.add(this.mesh);
    this.mesh.material.color.copy(
      lit ? new Color(t.who.shirt).multiplyScalar(0.8) : BLACK,
    );
    this.mesh.visible = true;
    this.update();
  }
  off() {
    this.mesh.visible = false;
    this.mesh.removeFromParent();
    this.who = undefined;
  }
  /** Hangs from the neck, wherever the neck is. */
  update() {
    const at = this.who?.body.solver.joints.get('head')?.at;
    if (!at) return;
    this.mesh.position.set(at.x * 0.6, 0, at.z * 0.6);
    this.mesh.scale.y = at.y - COLLAR;
  }
}

const BLACK = new Color(0x020202);
