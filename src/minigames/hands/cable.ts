import {
  BufferAttribute,
  BufferGeometry,
  CubicBezierCurve3,
  DynamicDrawUsage,
  Mesh,
  Vector3,
} from 'three';
import type { Material } from 'three';

/**
 * A cable that one can pull at: a tube along a soft curve between two ends.
 * `bend` writes the new shape into the same memory, so it may run every frame.
 */
export class Cable {
  readonly mesh: Mesh;
  readonly curve = new CubicBezierCurve3();
  private readonly at: BufferAttribute;
  private readonly normal: BufferAttribute;
  private readonly p = new Vector3();
  private readonly t = new Vector3();
  private readonly a = new Vector3();
  private readonly b = new Vector3();

  constructor(
    private readonly radius: number,
    material: Material,
    private readonly long = 24,
    private readonly round = 8,
  ) {
    const g = new BufferGeometry(),
      n = (long + 1) * (round + 1);
    this.at = new BufferAttribute(new Float32Array(n * 3), 3);
    this.normal = new BufferAttribute(new Float32Array(n * 3), 3);
    this.at.setUsage(DynamicDrawUsage);
    this.normal.setUsage(DynamicDrawUsage);
    const uv = new Float32Array(n * 2),
      index: number[] = [];
    for (let i = 0; i <= long; i += 1)
      for (let k = 0; k <= round; k += 1) {
        const v = i * (round + 1) + k;
        uv[v * 2] = k / round;
        uv[v * 2 + 1] = i / long;
        if (i < long && k < round)
          index.push(
            v,
            v + 1,
            v + round + 1,
            v + 1,
            v + round + 2,
            v + round + 1,
          );
      }
    g.setAttribute('position', this.at);
    g.setAttribute('normal', this.normal);
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    g.setIndex(index);
    this.mesh = new Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
  }

  /**
   * @param out0 Where it leaves the first end, times how stiff it is (m); `out1` the same at the other end.
   * @param sag How far its middle hangs down (m).
   */
  bend(from: Vector3, out0: Vector3, to: Vector3, out1: Vector3, sag = 0) {
    const { curve, p, t, a, b, round } = this;
    curve.v0.copy(from);
    curve.v1.copy(from).add(out0);
    curve.v2.copy(to).add(out1);
    curve.v3.copy(to);
    curve.v1.y -= sag;
    curve.v2.y -= sag;
    // A frame that is carried along, so the tube never twists shut.
    curve.getTangent(0, t);
    a.set(Math.abs(t.y) > 0.9 ? 1 : 0, Math.abs(t.y) > 0.9 ? 0 : 1, 0);
    for (let i = 0; i <= this.long; i += 1) {
      const s = i / this.long;
      curve.getPoint(s, p);
      curve.getTangent(s, t);
      a.addScaledVector(t, -a.dot(t)).normalize();
      b.crossVectors(t, a);
      for (let k = 0; k <= round; k += 1) {
        const w = (k / round) * Math.PI * 2,
          c = Math.cos(w),
          d = Math.sin(w),
          v = i * (round + 1) + k;
        const x = a.x * c + b.x * d,
          y = a.y * c + b.y * d,
          z = a.z * c + b.z * d;
        this.normal.setXYZ(v, x, y, z);
        this.at.setXYZ(
          v,
          p.x + x * this.radius,
          p.y + y * this.radius,
          p.z + z * this.radius,
        );
      }
    }
    this.at.needsUpdate = true;
    this.normal.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.removeFromParent();
  }
}
