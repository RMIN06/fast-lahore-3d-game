import {
  BufferAttribute,
  CanvasTexture,
  DoubleSide,
  Euler,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Vector3,
} from 'three';
import type { Object3D } from 'three';
import type { Vec3 } from '../types';

// Loose sheets: they burst out of a folder, sail down in curves and lie on the
// floor. One draw call, nothing allocated while they fly.

const COUNT = 48;
const LIES = 14;

interface Sheet {
  p: Vector3;
  v: Vector3;
  turn: Euler;
  spin: Vector3;
  floor: number;
  /** Seconds since it left the folder; below 0: not there. */
  age: number;
  sway: number;
  down: boolean;
}

export class Papers {
  readonly mesh: InstancedMesh;
  private readonly sheets: Sheet[] = [];
  private next = 0;
  private busy = false;
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly s = new Vector3();
  private readonly map: CanvasTexture | null = null;

  constructor(
    parent: Object3D,
    private readonly random: () => number,
  ) {
    const g = new PlaneGeometry(0.21, 0.297, 1, 3);
    // A page is never quite flat.
    const at = g.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < at.count; i += 1)
      at.setZ(i, 0.018 * Math.sin((at.getY(i) / 0.297) * 5));
    g.computeVertexNormals();
    g.rotateX(-Math.PI / 2);
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 90;
      const x = c.getContext('2d')!;
      x.fillStyle = '#f8f6ef';
      x.fillRect(0, 0, 64, 90);
      x.fillStyle = '#5c6690';
      for (let y = 10; y < 84; y += 6) x.fillRect(8, y, y % 4 ? 46 : 30, 1.6);
      this.map = new CanvasTexture(c);
      this.map.colorSpace = SRGBColorSpace;
    }
    this.mesh = new InstancedMesh(
      g,
      new MeshStandardMaterial({
        map: this.map,
        side: DoubleSide,
        roughness: 0.9,
      }),
      COUNT,
    );
    this.mesh.name = 'papers';
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.visible = false;
    for (let i = 0; i < COUNT; i += 1)
      this.sheets.push({
        p: new Vector3(),
        v: new Vector3(),
        turn: new Euler(),
        spin: new Vector3(),
        floor: 0,
        age: -1,
        sway: 0,
        down: false,
      });
    parent.add(this.mesh);
  }

  /** `vx, vz`: how fast the folder was going. */
  burst(at: Vec3, floor: number, n: number, vx: number, vz: number, up = 2.6) {
    const r = this.random;
    for (let i = 0; i < n; i += 1) {
      const s = this.sheets[this.next]!;
      this.next = (this.next + 1) % COUNT;
      s.p.set(
        at[0] + (r() - 0.5) * 0.3,
        at[1] + (r() - 0.5) * 0.3,
        at[2] + (r() - 0.5) * 0.3,
      );
      const a = r() * Math.PI * 2,
        out = 0.4 + r() * 1.5;
      s.v.set(
        vx * (0.3 + r() * 0.5) + Math.cos(a) * out,
        up * (0.45 + r() * 0.8),
        vz * (0.3 + r() * 0.5) + Math.sin(a) * out,
      );
      s.turn.set(r() * 6, r() * 6, r() * 6);
      s.spin.set((r() - 0.5) * 12, (r() - 0.5) * 8, (r() - 0.5) * 12);
      s.floor = floor + 0.014 + r() * 0.01;
      s.age = 0;
      s.sway = r() * 6;
      s.down = false;
    }
    this.busy = this.mesh.visible = true;
  }

  update(dt: number) {
    if (!this.busy) return;
    let any = false;
    for (let i = 0; i < COUNT; i += 1) {
      const s = this.sheets[i]!;
      if (s.age >= 0) {
        s.age += dt;
        any = true;
        if (s.age > LIES) s.age = -1;
        else if (!s.down) {
          // Air holds a sheet: it sinks slowly and swings from side to side.
          const drag = Math.exp(-dt * 2.4);
          s.v.x *= drag;
          s.v.z *= drag;
          s.v.y = Math.max(-0.85, s.v.y - 7.5 * dt);
          const fall = s.v.y < -0.3 ? 1 : 0;
          s.p.x += (s.v.x + Math.sin(s.age * 5 + s.sway) * 0.5 * fall) * dt;
          s.p.z += (s.v.z + Math.cos(s.age * 4.3 + s.sway) * 0.4 * fall) * dt;
          s.p.y += s.v.y * dt;
          const calm = Math.exp(-dt * 1.3);
          s.spin.multiplyScalar(calm);
          s.turn.x += s.spin.x * dt;
          s.turn.y += s.spin.y * dt;
          s.turn.z += s.spin.z * dt;
          if (s.p.y < s.floor) {
            s.p.y = s.floor;
            s.turn.x = Math.round(s.turn.x / Math.PI) * Math.PI;
            s.turn.z = Math.round(s.turn.z / Math.PI) * Math.PI;
            s.down = true;
          }
        }
      }
      const size = s.age < 0 ? 0 : Math.min(1, s.age * 12, (LIES - s.age) * 2);
      this.s.setScalar(Math.max(0, size));
      this.q.setFromEuler(s.turn);
      this.m.compose(s.p, this.q, this.s);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (!any) this.busy = this.mesh.visible = false;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshStandardMaterial).dispose();
    this.map?.dispose();
    this.mesh.dispose();
  }
}
