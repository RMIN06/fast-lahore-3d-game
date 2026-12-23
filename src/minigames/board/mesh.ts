import * as THREE from 'three';

// Small mesh builder for turned (lathe) work with sharp edges where the wood
// has them, and baked shading in the grooves. Sizes are millimetres here and
// become metres in the finished geometry.

export type P = readonly [radius: number, height: number];

/** A smooth curve through the points (Catmull-Rom), `n` steps between each two. */
export function curve(points: readonly P[], n = 3): P[] {
  const at = (i: number) =>
    points[Math.max(0, Math.min(points.length - 1, i))]!;
  const out: P[] = [points[0]!];
  for (let i = 0; i < points.length - 1; i += 1)
    for (let k = 1; k <= n; k += 1) {
      const t = k / n;
      const mix = (c: 0 | 1) => {
        const [a, b, d, e] = [
          at(i - 1)[c],
          at(i)[c],
          at(i + 1)[c],
          at(i + 2)[c],
        ];
        return (
          0.5 *
          (2 * b +
            (d - a) * t +
            (2 * a - 5 * b + 4 * d - e) * t * t +
            (3 * b - a - 3 * d + e) * t ** 3)
        );
      };
      out.push([Math.max(0, mix(0)), mix(1)]);
    }
  return out;
}

/** A round moulding: part of a circle, angles in degrees (0 = outwards, 90 = up). */
export const arc = (
  r: number,
  y: number,
  size: number,
  from: number,
  to: number,
  n: number,
  flat = 1,
): P[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return [
      Math.max(0, r + Math.cos(a) * size),
      y + Math.sin(a) * size * flat,
    ] as const;
  });

export class Mesh {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  /** Baked shade (0 dark .. 1 open) and surface (0 wood, 1 felt). */
  readonly part: number[] = [];
  readonly index: number[] = [];

  get count() {
    return this.position.length / 3;
  }

  vertex(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    shade = 1,
    felt = 0,
  ) {
    this.position.push(x / 1000, y / 1000, z / 1000);
    this.normal.push(nx, ny, nz);
    this.part.push(shade, felt);
    return this.count - 1;
  }

  /**
   * Turn a profile about the vertical axis. Every run is smooth in itself; where
   * two runs meet there is an edge.
   * @param bend Moves a point by its angle, e.g. to scallop a rim: returns [radius, height].
   */
  turn(
    runs: readonly (readonly P[])[],
    segments: number,
    felt = 0,
    bend?: (p: P, angle: number) => P,
  ) {
    const all = runs.flat();
    for (const run of runs) {
      const start = this.count;
      run.forEach((p, i) => {
        const a = run[Math.max(0, i - 1)]!,
          b = run[Math.min(run.length - 1, i + 1)]!;
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        // Outwards is to the right of the way up.
        const nr = (b[1] - a[1]) / l,
          ny = -(b[0] - a[0]) / l;
        const shade = openness(all, p, nr, ny);
        for (let k = 0; k <= segments; k += 1) {
          const t = (k / segments) * Math.PI * 2;
          const [r, y] = bend ? bend(p, t) : p;
          this.vertex(
            Math.sin(t) * r,
            y,
            Math.cos(t) * r,
            Math.sin(t) * nr,
            ny,
            Math.cos(t) * nr,
            shade,
            felt,
          );
        }
      });
      const row = segments + 1;
      for (let i = 0; i < run.length - 1; i += 1)
        for (let k = 0; k < segments; k += 1) {
          const a = start + i * row + k,
            b = a + row;
          if (run[i]![0] > 1e-6) this.index.push(a, a + 1, b + 1);
          if (run[i + 1]![0] > 1e-6) this.index.push(a, b + 1, b);
        }
    }
    return this;
  }

  /** A flat-sided polygon (counter-clockwise from outside), with its own normal. */
  face(
    points: readonly (readonly [number, number, number])[],
    shade: number | number[] = 1,
  ) {
    const [a, b, c] = [points[0]!, points[1]!, points[2]!];
    const u = [0, 1, 2].map((i) => b[i]! - a[i]!),
      v = [0, 1, 2].map((i) => c[i]! - a[i]!);
    const n = [
      u[1]! * v[2]! - u[2]! * v[1]!,
      u[2]! * v[0]! - u[0]! * v[2]!,
      u[0]! * v[1]! - u[1]! * v[0]!,
    ];
    const l = Math.hypot(...n) || 1;
    const first = this.count;
    points.forEach((p, i) =>
      this.vertex(
        ...p,
        n[0]! / l,
        n[1]! / l,
        n[2]! / l,
        typeof shade === 'number' ? shade : shade[i],
      ),
    );
    for (let i = 1; i < points.length - 1; i += 1)
      this.index.push(first, first + i, first + i + 1);
    return this;
  }

  /** Recompute normals of the vertices from `first` on (after bending). */
  smooth(first = 0) {
    const sum = new Map<string, [number, number, number]>();
    const key = (i: number) => {
      const p = this.position;
      return `${Math.round(p[i * 3]! * 1e5)},${Math.round(p[i * 3 + 1]! * 1e5)},${Math.round(p[i * 3 + 2]! * 1e5)}`;
    };
    const a = new THREE.Vector3(),
      b = new THREE.Vector3(),
      c = new THREE.Vector3();
    for (let t = 0; t < this.index.length; t += 3) {
      const ids = [this.index[t]!, this.index[t + 1]!, this.index[t + 2]!];
      if (ids[0]! < first) continue;
      a.fromArray(this.position, ids[0]! * 3);
      b.fromArray(this.position, ids[1]! * 3).sub(a);
      c.fromArray(this.position, ids[2]! * 3).sub(a);
      b.cross(c);
      for (const i of ids) {
        const n = sum.get(key(i)) ?? [0, 0, 0];
        n[0] += b.x;
        n[1] += b.y;
        n[2] += b.z;
        sum.set(key(i), n);
      }
    }
    for (let i = first; i < this.count; i += 1) {
      const n = sum.get(key(i));
      if (!n) continue;
      const l = Math.hypot(...n) || 1;
      this.normal.splice(i * 3, 3, n[0] / l, n[1] / l, n[2] / l);
    }
    return this;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(this.position, 3),
    );
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('part', new THREE.Float32BufferAttribute(this.part, 2));
    g.setIndex(this.index);
    g.computeBoundingSphere();
    return g;
  }
}

/** How much of the room a point of the profile sees: grooves and undercuts are darker. */
function openness(profile: readonly P[], p: P, nr: number, ny: number): number {
  let hidden = 0;
  for (const q of profile) {
    const dr = q[0] - p[0],
      dy = q[1] - p[1],
      d = Math.hypot(dr, dy);
    if (d < 0.4 || d > 16) continue;
    const facing = (dr * nr + dy * ny) / d;
    if (facing > 0.12) hidden = Math.max(hidden, facing * (1 - d / 16));
  }
  return 1 - hidden * 0.72;
}

/** A flat square board with a small bevel, resting on y = 0 (metres in, metres out). */
export function slab(
  half: number,
  thick: number,
  bevel: number,
): THREE.BufferGeometry {
  const m = new Mesh();
  const h = half * 1000,
    t = thick * 1000,
    b = bevel * 1000;
  const at = (r: number, y: number) =>
    [
      [-r, y, r],
      [r, y, r],
      [r, y, -r],
      [-r, y, -r],
    ] as [number, number, number][];
  m.face(at(h - b, t));
  const [bottom, side, top] = [at(h, 0), at(h, t - b), at(h - b, t)];
  for (let i = 0; i < 4; i += 1) {
    const j = (i + 1) % 4;
    m.face([bottom[i]!, bottom[j]!, side[j]!, side[i]!], [0.45, 0.45, 1, 1]);
    m.face([side[i]!, side[j]!, top[j]!, top[i]!]);
  }
  return m.build();
}

const bytes = (text: string): ArrayBuffer => {
  const raw = atob(text.replace(/\s/g, ''));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out.buffer;
};

/** Adds a carved part written by chess/sculpt.py. */
export function addCarving(
  mesh: Mesh,
  carved: {
    positions: string;
    normals: string;
    shade: string;
    indices: string;
  },
  lift = 0,
) {
  const p = new Int16Array(bytes(carved.positions)),
    n = new Int8Array(bytes(carved.normals)),
    s = new Uint8Array(bytes(carved.shade)),
    index = new Uint16Array(bytes(carved.indices));
  const first = mesh.count;
  for (let i = 0; i < s.length; i += 1)
    mesh.vertex(
      p[i * 3]! / 400,
      p[i * 3 + 1]! / 400 + lift,
      p[i * 3 + 2]! / 400,
      n[i * 3]! / 127,
      n[i * 3 + 1]! / 127,
      n[i * 3 + 2]! / 127,
      s[i]! / 255,
    );
  index.forEach((i) => mesh.index.push(first + i));
}
