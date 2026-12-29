import * as THREE from 'three';
import type { RoomLight } from './rooms-light';
import { lightAt } from './rooms-light';

/**
 * Small mesh writer for the room shells: every vertex carries its own light and the
 * numbers the room shaders need (see rooms-materials.ts). Not thread-safe.
 *
 * @example
 * const m = new RoomMesh();
 * m.grid([0, 0, 0], [4, 0, 0], [0, 0, 3], [0, 1, 0], 1, (a, b) => [a * 4, b * 3, 4, 3], INFO, MORE, light);
 * const geometry = m.geometry();
 */
export type V3 = readonly [number, number, number];
export type V4 = readonly [number, number, number, number];
/** Light at a point, or a fixed [lamp, daylight] pair. */
export type LightSource = RoomLight | readonly [number, number];

const scratch: [number, number] = [0, 0];
const ZERO: V4 = [0, 0, 0, 0];

export class RoomMesh {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly box: number[] = [];
  private readonly info: number[] = [];
  private readonly more: number[] = [];
  private readonly light: number[] = [];
  private readonly index: number[] = [];

  get triangles(): number {
    return this.index.length / 3;
  }

  /** Corners in the list of triangles so far. */
  get corners(): number {
    return this.index.length;
  }

  vertex(
    p: V3,
    n: V3,
    box: V4,
    info: V4,
    more: V4,
    light: LightSource,
  ): number {
    this.position.push(p[0], p[1], p[2]);
    this.normal.push(n[0], n[1], n[2]);
    this.box.push(...box);
    this.info.push(...info);
    this.more.push(...more);
    // Sampled a little in front of the surface, so lamps in the same plane do not count.
    const l =
      'lamps' in light
        ? lightAt(
            light,
            p[0] + n[0] * 0.02,
            p[1] + n[1] * 0.02,
            p[2] + n[2] * 0.02,
            n[0],
            n[1],
            n[2],
            scratch,
          )
        : light;
    this.light.push(l[0], l[1]);
    return this.position.length / 3 - 1;
  }

  /** Two triangles over four corners in order; turned so they face along `n`. */
  face(a: number, b: number, c: number, d: number, flip: boolean): void {
    if (flip) this.index.push(a, c, b, a, d, c);
    else this.index.push(a, b, c, a, c, d);
  }

  triangle(a: number, b: number, c: number, flip: boolean): void {
    if (flip) this.index.push(a, c, b);
    else this.index.push(a, b, c);
  }

  /** Whether corners running along `ea` then `eb` face away from `n`. */
  static flipped(ea: V3, eb: V3, n: V3): boolean {
    const x = ea[1] * eb[2] - ea[2] * eb[1],
      y = ea[2] * eb[0] - ea[0] * eb[2],
      z = ea[0] * eb[1] - ea[1] * eb[0];
    return x * n[0] + y * n[1] + z * n[2] < 0;
  }

  /** Flat patch from `o` along `ea` and `eb`, split every `step` metres so the light can vary. */
  grid(
    o: V3,
    ea: V3,
    eb: V3,
    n: V3,
    step: number,
    box: (a: number, b: number) => V4,
    info: V4,
    more: V4,
    light: LightSource,
  ): void {
    const la = Math.hypot(...ea),
      lb = Math.hypot(...eb);
    if (la < 0.002 || lb < 0.002) return;
    const na = Math.max(1, Math.round(la / step)),
      nb = Math.max(1, Math.round(lb / step));
    const flip = RoomMesh.flipped(ea, eb, n);
    const first = this.position.length / 3;
    for (let j = 0; j <= nb; j += 1)
      for (let i = 0; i <= na; i += 1) {
        const a = i / na,
          b = j / nb;
        this.vertex(
          [
            o[0] + ea[0] * a + eb[0] * b,
            o[1] + ea[1] * a + eb[1] * b,
            o[2] + ea[2] * a + eb[2] * b,
          ],
          n,
          box(a, b),
          info,
          more,
          light,
        );
      }
    for (let j = 0; j < nb; j += 1)
      for (let i = 0; i < na; i += 1) {
        const k = first + j * (na + 1) + i;
        this.face(k, k + 1, k + na + 2, k + na + 1, flip);
      }
  }

  /** Flat triangle, split like `grid`; `box` gets the place itself. */
  patch(
    [p, q, r]: readonly [V3, V3, V3],
    n: V3,
    step: number,
    box: (at: V3) => V4,
    info: V4,
    more: V4,
    light: LightSource,
  ): void {
    const ea: V3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]],
      eb: V3 = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    const k = Math.max(
      1,
      Math.round(Math.max(Math.hypot(...ea), Math.hypot(...eb)) / step),
    );
    const flip = RoomMesh.flipped(ea, eb, n),
      rows: number[][] = [];
    for (let j = 0; j <= k; j += 1) {
      rows.push([]);
      for (let i = 0; i <= k - j; i += 1) {
        const at: V3 = [
          p[0] + (ea[0] * i + eb[0] * j) / k,
          p[1] + (ea[1] * i + eb[1] * j) / k,
          p[2] + (ea[2] * i + eb[2] * j) / k,
        ];
        rows[j]!.push(this.vertex(at, n, box(at), info, more, light));
      }
    }
    for (let j = 0; j < k; j += 1)
      for (let i = 0; i < k - j; i += 1) {
        this.triangle(rows[j]![i]!, rows[j]![i + 1]!, rows[j + 1]![i]!, flip);
        if (i < k - j - 1)
          this.triangle(
            rows[j]![i + 1]!,
            rows[j + 1]![i + 1]!,
            rows[j + 1]![i]!,
            flip,
          );
      }
  }

  /** One four-cornered face with its own texture place. */
  quad(
    corners: readonly [V3, V3, V3, V3],
    n: V3,
    boxes: readonly [V4, V4, V4, V4],
    info: V4,
    light: LightSource,
    more: V4 = ZERO,
  ): void {
    const [a, b, , d] = corners;
    const flip = RoomMesh.flipped(
      [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      [d[0] - a[0], d[1] - a[1], d[2] - a[2]],
      n,
    );
    const k = corners.map((c, i) =>
      this.vertex(c, n, boxes[i]!, info, more, light),
    );
    this.face(k[0]!, k[1]!, k[2]!, k[3]!, flip);
  }

  geometry(): THREE.BufferGeometry | undefined {
    if (!this.index.length) return undefined;
    const g = new THREE.BufferGeometry();
    const set = (name: string, data: number[], size: number) =>
      g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
    set('position', this.position, 3);
    set('normal', this.normal, 3);
    set('aBox', this.box, 4);
    set('aInfo', this.info, 4);
    set('aMore', this.more, 4);
    set('aLight', this.light, 2);
    g.setIndex(this.index);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/** Finish of small parts: linear colour, gloss 0..1 and surface pattern. */
export interface Finish {
  color: readonly [number, number, number];
  gloss: number;
  pattern: number;
}
export const PATTERN = {
  plain: 0,
  wood: 1,
  stone: 2,
  glow: 3,
  metal: 4,
} as const;
export const finish = (
  hex: string,
  gloss = 0,
  pattern: number = PATTERN.plain,
  strength = 1,
): Finish => {
  const c = new THREE.Color(hex);
  return {
    color: [c.r * strength, c.g * strength, c.b * strength],
    gloss,
    pattern,
  };
};

/** Axis-aligned box in building coordinates; `skip` names faces nobody sees. */
export function boxOf(
  m: RoomMesh,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
  f: Finish,
  light: LightSource,
  skip = '',
): void {
  if (x1 - x0 < 0.0005 || y1 - y0 < 0.0005 || z1 - z0 < 0.0005) return;
  const info: V4 = [...f.color, 0];
  const w = x1 - x0,
    h = y1 - y0,
    d = z1 - z0;
  // Grain runs along the longest edge.
  const long = Math.max(w, h, d);
  const uv = (p: V3): V4 => {
    const [a, b] =
      long === w
        ? [p[0], p[1] + p[2]]
        : long === h
          ? [p[1], p[0] + p[2]]
          : [p[2], p[0] + p[1]];
    return [a, b, f.gloss, f.pattern];
  };
  const add = (a: V3, b: V3, c: V3, e: V3, n: V3) =>
    m.quad([a, b, c, e], n, [uv(a), uv(b), uv(c), uv(e)], info, light);
  if (!skip.includes('x'))
    add([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
  if (!skip.includes('X'))
    add([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0]);
  if (!skip.includes('y'))
    add([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]);
  if (!skip.includes('Y'))
    add([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0]);
  if (!skip.includes('z'))
    add([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1]);
  if (!skip.includes('Z'))
    add([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
}

/** Bar with a rectangular section between two points in a plane of constant z (stairs) or any direction. */
export function barOf(
  m: RoomMesh,
  a: V3,
  b: V3,
  width: number,
  height: number,
  f: Finish,
  light: LightSource,
): void {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const L = d.length();
  if (L < 0.01) return;
  d.divideScalar(L);
  const side = new THREE.Vector3(-d.z, 0, d.x).normalize(),
    up = new THREE.Vector3().crossVectors(side, d).normalize();
  if (up.y < 0) up.negate();
  const info: V4 = [...f.color, 0];
  const at = (t: number, s: number, h: number): V3 => {
    const o = t ? b : a;
    return [
      o[0] + side.x * s + up.x * h,
      o[1] + side.y * s + up.y * h,
      o[2] + side.z * s + up.z * h,
    ];
  };
  const w = width / 2,
    h = height / 2;
  for (const [s0, h0, s1, h1, n] of [
    [-w, h, w, h, up.toArray()],
    [-w, -h, w, -h, up.clone().negate().toArray()],
    [w, -h, w, h, side.toArray()],
    [-w, -h, -w, h, side.clone().negate().toArray()],
  ] as [number, number, number, number, V3][])
    m.quad(
      [at(0, s0, h0), at(1, s0, h0), at(1, s1, h1), at(0, s1, h1)],
      n,
      [
        [0, 0, f.gloss, f.pattern],
        [L, 0, f.gloss, f.pattern],
        [L, width, f.gloss, f.pattern],
        [0, width, f.gloss, f.pattern],
      ],
      info,
      light,
    );
  const ends = d.toArray() as unknown as V3;
  for (const t of [0, 1])
    m.quad(
      [at(t, -w, -h), at(t, w, -h), at(t, w, h), at(t, -w, h)],
      t ? ends : [-ends[0], -ends[1], -ends[2]],
      [
        [0, 0, f.gloss, 0],
        [0, 0, f.gloss, 0],
        [0, 0, f.gloss, 0],
        [0, 0, f.gloss, 0],
      ],
      info,
      light,
    );
}

/** Round bar between two points; smooth sides, open ends. */
export function tubeOf(
  m: RoomMesh,
  a: V3,
  b: V3,
  radius: number,
  f: Finish,
  light: LightSource,
  sides = 8,
): void {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const L = d.length();
  if (L < 0.01) return;
  d.divideScalar(L);
  const side = new THREE.Vector3(-d.z, 0, d.x);
  // Upright bars have no level direction of their own.
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
  side.normalize();
  const up = new THREE.Vector3().crossVectors(side, d).normalize();
  const flip = RoomMesh.flipped(d.toArray(), up.toArray(), side.toArray());
  const info: V4 = [...f.color, 0];
  let last = 0;
  for (let i = 0; i <= sides; i += 1) {
    const q = (i / sides) * Math.PI * 2,
      c = Math.cos(q),
      s = Math.sin(q);
    const n: V3 = [
      side.x * c + up.x * s,
      side.y * c + up.y * s,
      side.z * c + up.z * s,
    ];
    const [p0, p1] = [a, b].map((o, k) =>
      m.vertex(
        [o[0] + n[0] * radius, o[1] + n[1] * radius, o[2] + n[2] * radius],
        n,
        [k * L, q * radius, f.gloss, f.pattern],
        info,
        [0, 0, 0, 0],
        light,
      ),
    ) as [number, number];
    if (i) m.face(last, last + 1, p1, p0, flip);
    last = p0;
  }
}

/** Small ball, such as the top of a steel post. */
export function ballOf(
  m: RoomMesh,
  c: V3,
  radius: number,
  f: Finish,
  light: LightSource,
): void {
  const rows = 4,
    around = 8,
    info: V4 = [...f.color, 0];
  let first = -1;
  for (let j = 0; j <= rows; j += 1)
    for (let i = 0; i <= around; i += 1) {
      const t = (j / rows) * Math.PI,
        q = (i / around) * Math.PI * 2;
      const n: V3 = [
        Math.sin(t) * Math.cos(q),
        Math.cos(t),
        Math.sin(t) * Math.sin(q),
      ];
      const id = m.vertex(
        [c[0] + n[0] * radius, c[1] + n[1] * radius, c[2] + n[2] * radius],
        n,
        [q * radius, t * radius, f.gloss, f.pattern],
        info,
        [0, 0, 0, 0],
        light,
      );
      if (first < 0) first = id;
    }
  for (let j = 0; j < rows; j += 1)
    for (let i = 0; i < around; i += 1) {
      const k = first + j * (around + 1) + i;
      m.face(k, k + 1, k + around + 2, k + around + 1, false);
    }
}
