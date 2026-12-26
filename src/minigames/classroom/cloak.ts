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

const ROUND = 168;
const ROWS = 30;
/** The joint of the head is as high as the mouth; the cloth begins below (m). */
const COLLAR = 0.11;
/** Height as a part of the neck's, half width, half depth (m), folds. */
const CUT = [
  [1.0, 0.07, 0.07, 0],
  [0.985, 0.15, 0.1, 0],
  [0.95, 0.22, 0.135, 0.004],
  [0.88, 0.262, 0.172, 0.014],
  [0.74, 0.292, 0.212, 0.032],
  [0.55, 0.32, 0.252, 0.055],
  [0.3, 0.348, 0.29, 0.082],
  [0.035, 0.372, 0.318, 0.108],
] as const;
/** Long folds: how many go round, how strong, where they start, how they drift. */
const FOLDS = [
  [7, 0.4, 0.6, 0.5],
  [11, 0.32, 2.1, -0.7],
  [17, 0.2, 4.4, 0.9],
  [27, 0.08, 1.3, -0.4],
] as const;

/** The cut at this height (0 at the hem, 1 at the neck). */
function cut(y: number): readonly [w: number, d: number, fold: number] {
  let i = 1;
  while (i < CUT.length - 1 && CUT[i]![0] > y) i += 1;
  const p = CUT[i - 1]!,
    q = CUT[i]!;
  const k = Math.min(1, Math.max(0, (p[0] - y) / (p[0] - q[0])));
  const mix = (n: 1 | 2 | 3) => p[n] + (q[n] - p[n]) * k;
  return [mix(1), mix(2), mix(3)];
}

function shape(): BufferGeometry {
  const position: number[] = [],
    color: number[] = [],
    index: number[] = [];
  const hem = CUT[CUT.length - 1]![0];
  for (let r = 0; r <= ROWS; r += 1) {
    // Close together on the shoulders, wide apart further down.
    const down = (r / ROWS) ** 1.6,
      y = 1 - (1 - hem) * down;
    const [w, d, fold] = cut(y);
    for (let i = 0; i <= ROUND; i += 1) {
      const a = (i / ROUND) * Math.PI * 2;
      let f = 0;
      for (const [n, much, from, drift] of FOLDS)
        f += much * Math.cos(a * n + from + drift * down);
      // The two edges lie over each other in front (−z), and hang straight.
      const front = Math.abs(a - Math.PI);
      const edge = Math.max(0, 1 - front / 0.2);
      f *= 1 - 0.8 * edge;
      // Only outwards: no fold comes nearer to the body than the cut.
      const out = 1 + fold * (0.7 + f) + 0.02 * edge * down;
      position.push(
        Math.sin(a) * w * out,
        y + (r === ROWS ? 0.006 * f : 0),
        Math.cos(a) * d * out,
      );
      // Less light reaches into the valleys; a band runs down the edge.
      const deep = 1 - 0.55 * Math.min(1, fold * 11) * Math.max(0, 0.35 - f);
      const band =
        (front > 0.055 && front < 0.115) || r >= ROWS - 1 || r === 1 ? 0.45 : 1;
      const c = Math.min(1, deep) * band;
      color.push(c, c, c);
    }
  }
  const row = ROUND + 1;
  for (let r = 0; r < ROWS; r += 1)
    for (let i = 0; i < ROUND; i += 1) {
      const p = r * row + i;
      index.push(p, p + row, p + 1, p + 1, p + row, p + row + 1);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('color', new Float32BufferAttribute(color, 3));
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
      stage.own(
        new MeshStandardMaterial({
          roughness: 1,
          metalness: 0,
          vertexColors: true,
        }),
      ),
    );
    this.mesh.name = 'cloak';
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    stage.onEnd(() => this.off());
  }

  /** Black in the dark; `lit` = a deep shade of the dress. Men stay as they are. */
  on(t: TeacherActor, lit = false) {
    if (t.who.body !== 'female') return;
    this.who = t;
    t.body.root.add(this.mesh);
    this.mesh.material.color.copy(
      lit ? new Color(t.who.shirt).multiplyScalar(0.5) : BLACK,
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
