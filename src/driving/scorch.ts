import * as THREE from 'three';
import type { Pieces } from '../realism/cull/pieces';
import { driveEvents } from './events';
import type { Blast } from './events';
import type { DriveView, MakePart } from './parts';

// What a blast leaves behind: soot on the ground, on walls and on stalls near by. The faces
// that are there are drawn once more, dark, so the soot lies exactly on what stands there.

/** How far the soot reaches (m), and how high above it a wall is as black as so far away. */
export const REACH = 6,
  UP = 0.65;
/** Seconds till it is washed off, and how long that takes. */
export const STAYS = 240,
  FADES = 12;
/** So many blasts are seen at the same time; the oldest goes first. */
export const MOST = 6;
/** Work in one picture (ms): the smoke is still thick while the soot comes. */
const MOMENT = 1.5;
/** Triangles looked at between two looks at the clock. */
const STEP = 300;

type Faces = THREE.BufferGeometry;

/** The faces round a place that look at it: corners seen from there, three numbers each. */
export function* facesRound(
  meshes: readonly THREE.Mesh[],
  x: number,
  y: number,
  z: number,
  reach = REACH,
): Generator<undefined, number[]> {
  const out: number[] = [];
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()],
    [a, b, c] = p as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  const e = new THREE.Vector3(),
    f = new THREE.Vector3();
  const apart = (axis: 'x' | 'y' | 'z') =>
    Math.min(a[axis], b[axis], c[axis]) > reach ||
    Math.max(a[axis], b[axis], c[axis]) < -reach;
  for (const mesh of meshes) {
    const g: Faces = mesh.geometry,
      { index } = g,
      pos = g.getAttribute('position'),
      pieces = g.userData.pieces as Pieces | undefined;
    const move = mesh.matrixWorld;
    const runs: [number, number][] = [];
    if (pieces && pieces.index === index) {
      const { boxes, starts } = pieces;
      for (let i = 0; i + 1 < starts.length; i += 1) {
        const k = i * 6;
        if (
          boxes[k]! <= x + reach &&
          boxes[k + 3]! >= x - reach &&
          boxes[k + 1]! <= y + reach &&
          boxes[k + 4]! >= y - reach &&
          boxes[k + 2]! <= z + reach &&
          boxes[k + 5]! >= z - reach
        )
          runs.push([starts[i]!, starts[i + 1]!]);
      }
    } else runs.push([0, index?.count ?? pos.count]);
    let n = 0;
    for (const [from, to] of runs)
      for (let i = from; i + 2 < to; i += 3) {
        if ((n += 1) % STEP === 0) yield;
        p.forEach((q, k) => {
          q.fromBufferAttribute(pos, index ? index.getX(i + k) : i + k);
          q.applyMatrix4(move);
          q.set(q.x - x, q.y - y, q.z - z);
        });
        if (apart('x') || apart('y') || apart('z')) continue;
        // The back of a wall stays clean.
        e.subVectors(b, a).cross(f.subVectors(c, a));
        if (e.lengthSq() < 1e-10 || e.dot(a) >= 0) continue;
        out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      }
    yield;
  }
  return out;
}

const SOOT = {
  vertexShader: /* glsl */ `
    varying vec3 vAt;
    void main() {
      vAt = position;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform float ink;
    uniform float seed;
    varying vec3 vAt;
    float hash(vec3 p) {
      p = fract(p * 0.3183099 + 0.1);
      p *= 17.0;
      return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
    }
    float cloud(vec3 p) {
      vec3 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x),
            mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
        mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
            mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
    }
    void main() {
      float far = length(vAt * vec3(1.0, ${UP.toFixed(2)}, 1.0)) / ${REACH.toFixed(1)};
      // Tongues that run away from the middle, and spots.
      vec3 way = normalize(vAt + vec3(1e-4));
      float tongues = cloud(way * 7.0 + seed),
        spots = cloud(vAt * 1.7 + seed) * 0.65 + cloud(vAt * 6.0 + seed) * 0.35;
      float edge = 0.5 + 0.42 * tongues;
      float black = 1.0 - smoothstep(edge * 0.3, edge, far + 0.22 * (spots - 0.5));
      float a = black * (0.68 + 0.3 * spots) * ink;
      if (a < 0.01) discard;
      gl_FragColor = vec4(mix(vec3(0.028, 0.022, 0.018), vec3(0.0), black), a);
    }`,
} as const;

interface Mark {
  mesh: THREE.Mesh<Faces, THREE.ShaderMaterial>;
  age: number;
}

/** Glass has cracks of its own, leaves burn away, and what nobody draws gets no soot. */
const takes = (o: THREE.Object3D): o is THREE.Mesh => {
  if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh)
    return false;
  if (!o.layers.mask) return false;
  const m = o.material as THREE.Material | THREE.Material[];
  return (
    !Array.isArray(m) &&
    !m.transparent &&
    !m.alphaTest &&
    !/^(glass|window|water)/.test(m.name)
  );
};

class Scorch {
  private readonly root = new THREE.Group();
  private readonly marks: Mark[] = [];
  private readonly jobs: {
    at: THREE.Vector3;
    work: ReturnType<typeof facesRound>;
  }[] = [];
  private readonly off: () => void;
  /** Pictures in which an empty mark is drawn: the program is ready before the first blast. */
  private warm = 3;
  private first: THREE.Mesh | undefined;

  constructor(private readonly d: DriveView) {
    this.root.name = 'scorch';
    d.effects.root.add(this.root);
    this.off = driveEvents.onBlast((b) => this.blast(b));
  }

  private material(seed: number): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      name: 'scorch',
      ...SOOT,
      uniforms: { ink: { value: 0 }, seed: { value: seed } },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    });
  }

  private blast({ x, y, z }: Blast): void {
    let top: THREE.Object3D = this.d.effects.root;
    while (top.parent) top = top.parent;
    const meshes: THREE.Mesh[] = [];
    const box = new THREE.Box3(),
      ball = new THREE.Sphere(new THREE.Vector3(x, y, z), REACH);
    top.getObjectByName('realistic-world')?.traverseVisible((o) => {
      if (!takes(o)) return;
      const g: Faces = o.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      box.copy(g.boundingBox!).applyMatrix4(o.matrixWorld);
      if (box.intersectsSphere(ball)) meshes.push(o);
    });
    const at = new THREE.Vector3(x, y + 0.5, z);
    this.jobs.push({ at, work: facesRound(meshes, at.x, at.y, at.z) });
  }

  private lay(at: THREE.Vector3, corners: readonly number[]): void {
    if (!corners.length) return;
    const g = new THREE.BufferGeometry().setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(corners), 3),
    );
    const mesh = new THREE.Mesh(g, this.material((at.x * 7 + at.z * 3) % 50));
    mesh.position.copy(at);
    // Over the ground, under tyre marks, glass and smoke.
    mesh.renderOrder = 1;
    this.root.add(mesh);
    this.marks.push({ mesh, age: 0 });
    if (this.marks.length > MOST) this.drop(0);
  }

  private drop(i: number): void {
    const [m] = this.marks.splice(i, 1);
    if (!m) return;
    this.root.remove(m.mesh);
    m.mesh.geometry.dispose();
    m.mesh.material.dispose();
  }

  update(dt: number): void {
    if (this.d.car && this.warm > 0) {
      if (!this.first) {
        this.first = new THREE.Mesh(
          new THREE.BufferGeometry().setAttribute(
            'position',
            new THREE.BufferAttribute(new Float32Array(9), 3),
          ),
          this.material(0),
        );
        this.first.frustumCulled = false;
        this.root.add(this.first);
      } else if ((this.warm -= 1) === 0) this.first.visible = false;
    }
    const job = this.jobs[0];
    if (job) {
      const end = performance.now() + MOMENT;
      do {
        const next = job.work.next();
        if (!next.done) continue;
        this.jobs.shift();
        this.lay(job.at, next.value);
        break;
      } while (performance.now() < end);
    }
    for (let i = this.marks.length - 1; i >= 0; i -= 1) {
      const m = this.marks[i]!;
      m.age += dt;
      m.mesh.material.uniforms.ink!.value = Math.min(
        1,
        m.age / 0.3,
        (STAYS + FADES - m.age) / FADES,
      );
      if (m.age >= STAYS + FADES) this.drop(i);
    }
  }

  home(id?: string): void {
    if (id !== undefined) return;
    this.jobs.length = 0;
    while (this.marks.length) this.drop(0);
  }

  dispose(): void {
    this.off();
    this.home();
    this.first?.geometry.dispose();
    (this.first?.material as THREE.Material | undefined)?.dispose();
    this.root.removeFromParent();
  }
}

export const scorch: MakePart = (d) => new Scorch(d);
