import * as THREE from 'three';
import layers from './plants-layers.json';
import { seeded } from './plants-lod';

export type V3 = THREE.Vector3;
export const v3 = (x = 0, y = 0, z = 0): V3 => new THREE.Vector3(x, y, z);
export const UP = v3(0, 1, 0);
export const TAU = Math.PI * 2;
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export type RGB = readonly [number, number, number];
export const WHITE: RGB = [1, 1, 1];

/** Tile number of a name in the leaf sheets (art/leaves.py). */
export const layer = (name: string): number => {
  const i = layers.names.indexOf(name);
  if (i < 0) throw new Error(`No leaf tile "${name}"`);
  return i;
};

/**
 * How a surface answers light. A LEAF card fades out when seen edge-on, so nobody
 * notices it is flat; a SHELL (fronds, hedge walls) is lit like a leaf but never fades.
 */
export const WOOD = 0,
  LEAF = 1,
  PETAL = 2,
  SHELL = 3;

export interface Shade {
  /** Light direction the leaf mass shows at a point. */
  normal: (p: V3) => V3;
  /** 0 deep inside the crown, 1 on its lit skin. */
  open: (p: V3) => number;
}

export interface Look {
  layer: number;
  tint?: RGB;
  /** Wind travel in metres. */
  sway?: number;
  kind?: number;
  /** Part of the tile: u0, v0, u1, v1. */
  uv?: readonly [number, number, number, number];
}

/**
 * Collects vertices for one plant. Woody parts come first in the index, then the
 * leaf pieces in random order, so drawing fewer indices thins the crown evenly.
 */
export class Mesher {
  private pos: number[] = [];
  private nor: number[] = [];
  private tex: number[] = [];
  private tint: number[] = [];
  private aux: number[] = [];
  private solid: number[] = [];
  private pieces: number[][] = [];
  readonly rnd: () => number;

  constructor(seed: number) {
    this.rnd = seeded(seed);
  }
  span(a: number, b: number): number {
    return a + (b - a) * this.rnd();
  }
  /** Random direction. */
  dir(): V3 {
    const y = this.span(-1, 1),
      a = this.span(0, TAU),
      r = Math.sqrt(1 - y * y);
    return v3(Math.cos(a) * r, y, Math.sin(a) * r);
  }

  vertex(p: V3, n: V3, u: number, v: number, open: number, look: Look): number {
    const t = look.tint ?? WHITE;
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.tex.push(u, v);
    this.tint.push(t[0], t[1], t[2], clamp(open));
    this.aux.push(
      look.layer,
      clamp((look.sway ?? 0) / 0.5) * 255,
      look.kind ?? WOOD,
      0,
    );
    return this.pos.length / 3 - 1;
  }
  private faces(list: number[], loose: boolean) {
    if (loose) this.pieces.push(list);
    else this.solid.push(...list);
  }

  /** A flat leaf card. `right` and `up` are half extents. */
  card(c: V3, right: V3, up: V3, look: Look, shade: Shade, loose = true): void {
    const [u0, v0, u1, v1] = look.uv ?? [0, 0, 1, 1],
      flip = this.rnd() < 0.5 && !look.uv,
      ids: number[] = [];
    for (const [i, j] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      const p = c.clone().addScaledVector(right, i).addScaledVector(up, j);
      // Lower corners hang further from the twig, so they swing more.
      const l = { ...look, sway: (look.sway ?? 0) * (j < 0 ? 1.25 : 0.75) };
      const s = flip ? -i : i;
      ids.push(
        this.vertex(
          p,
          shade.normal(p),
          s < 0 ? u0 : u1,
          j < 0 ? v0 : v1,
          shade.open(p),
          l,
        ),
      );
    }
    const [a, b, d, e] = ids as [number, number, number, number];
    this.faces([a, b, d, a, d, e], loose);
  }

  /** A band along `path`; `half(i)` gives the sideways half vector at each point. */
  band(
    path: V3[],
    half: (i: number) => V3,
    look: Look,
    shade: Shade,
    vAt: (i: number) => number,
    loose = true,
  ): void {
    const [u0, , u1] = look.uv ?? [0, 0, 1, 1],
      ids: number[] = [],
      list: number[] = [],
      sway = look.sway ?? 0;
    path.forEach((p, i) => {
      const h = half(i),
        l = { ...look, sway: sway * (i / (path.length - 1)) ** 1.5 };
      for (const s of [-1, 1]) {
        const q = p.clone().addScaledVector(h, s);
        ids.push(
          this.vertex(
            q,
            shade.normal(q),
            s < 0 ? u0 : u1,
            vAt(i),
            shade.open(q),
            l,
          ),
        );
      }
    });
    for (let i = 0; i + 3 < ids.length; i += 2)
      list.push(
        ids[i]!,
        ids[i + 1]!,
        ids[i + 3]!,
        ids[i]!,
        ids[i + 3]!,
        ids[i + 2]!,
      );
    this.faces(list, loose);
  }

  /** Free-form grid of points: rows of equal length. */
  grid(
    rows: { p: V3; n: V3; u: number; v: number; open: number }[][],
    look: Look,
    loose = false,
  ): void {
    const ids = rows.map((r) =>
        r.map((q) => this.vertex(q.p, q.n, q.u, q.v, q.open, look)),
      ),
      list: number[] = [];
    for (let i = 0; i + 1 < ids.length; i++)
      for (let j = 0; j + 1 < ids[i]!.length; j++) {
        const a = ids[i]![j]!,
          b = ids[i]![j + 1]!,
          c = ids[i + 1]![j + 1]!,
          d = ids[i + 1]![j]!;
        list.push(a, b, c, a, c, d);
      }
    this.faces(list, loose);
  }

  /** A round branch through `path`. Texture runs once around per `around` and `along` times per metre. */
  tube(
    path: V3[],
    radius: number[],
    sides: number,
    look: Look,
    around = 1,
    along = 0.6,
    open: (p: V3) => number = () => 1,
  ): void {
    let dist = 0;
    const rows = path.map((p, i) => {
      const d = path[Math.min(i + 1, path.length - 1)]!.clone()
        .sub(path[Math.max(i - 1, 0)]!)
        .normalize();
      const a = Math.abs(d.y) > 0.95 ? v3(1, 0, 0) : UP,
        x = v3().crossVectors(d, a).normalize(),
        y = v3().crossVectors(x, d);
      if (i) dist += p.distanceTo(path[i - 1]!);
      return Array.from({ length: sides + 1 }, (_, k) => {
        const t = (k / sides) * TAU,
          n = x
            .clone()
            .multiplyScalar(Math.cos(t))
            .addScaledVector(y, Math.sin(t));
        return {
          p: p.clone().addScaledVector(n, radius[i]!),
          n,
          u: (k / sides) * around,
          v: dist * along,
          open: open(p),
        };
      });
    });
    this.grid(rows, look);
  }

  /** A turned shape around the vertical axis: [radius, height] pairs from bottom to top. */
  lathe(
    profile: readonly (readonly [number, number])[],
    sides: number,
    look: Look,
    around: number,
    along: number,
    open: (y: number) => number = () => 1,
    at = v3(),
  ): void {
    const rows = profile.map(([r, y], i) => {
      const [r0, y0] = profile[Math.max(0, i - 1)]!,
        [r1, y1] = profile[Math.min(profile.length - 1, i + 1)]!;
      const slope = v3(y1 - y0, r0 - r1, 0).normalize();
      return Array.from({ length: sides + 1 }, (_, k) => {
        const t = (k / sides) * TAU,
          c = Math.cos(t),
          s = -Math.sin(t);
        return {
          p: v3(c * r, y, s * r).add(at),
          n: v3(c * slope.x, slope.y, s * slope.x),
          u: (k / sides) * around,
          v: y * along,
          open: open(y),
        };
      });
    });
    this.grid(rows, look);
  }

  /** A shallow dome that shows a round flower from every side; `cup` closes it below into a rounded rose. */
  bloom(
    c: V3,
    facing: V3,
    r: number,
    cell: number,
    tint: RGB = WHITE,
    sway = 0.02,
    cup = false,
  ): void {
    const f = facing.clone().normalize(),
      x = v3()
        .crossVectors(f, Math.abs(f.y) > 0.9 ? v3(1, 0, 0) : UP)
        .normalize(),
      y = v3().crossVectors(x, f);
    const cu = ((cell % 4) + 0.5) / 4,
      cv = 1 - (Math.floor(cell / 4) + 0.5) / 4,
      look: Look = { layer: layer('blooms'), tint, sway, kind: PETAL };
    const top = this.vertex(
        c.clone().addScaledVector(f, r * 0.42),
        f,
        cu,
        cv,
        1,
        look,
      ),
      ids: number[] = [],
      list: number[] = [],
      n = 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU,
        d = x
          .clone()
          .multiplyScalar(Math.cos(a))
          .addScaledVector(y, Math.sin(a));
      ids.push(
        this.vertex(
          c.clone().addScaledVector(d, r * (cup ? 0.92 : 1.2)),
          f.clone().addScaledVector(d, 0.9).normalize(),
          cu + Math.cos(a) * 0.122,
          cv + Math.sin(a) * 0.122,
          0.8,
          look,
        ),
      );
    }
    for (let i = 0; i < n; i++) list.push(top, ids[i]!, ids[(i + 1) % n]!);
    if (cup) {
      const foot = this.vertex(
        c.clone().addScaledVector(f, -r * 0.85),
        f.clone().negate(),
        cu,
        cv,
        0.6,
        look,
      );
      for (let i = 0; i < n; i++) list.push(foot, ids[(i + 1) % n]!, ids[i]!);
    }
    this.faces(list, true);
  }

  /** Average colour over the surface (linear), leaving flowers out. */
  private mean(index: number[]): RGB {
    const sum = [0, 0, 0],
      a = v3(),
      b = v3(),
      c = v3(),
      at = (o: V3, i: number) =>
        o.set(this.pos[i * 3]!, this.pos[i * 3 + 1]!, this.pos[i * 3 + 2]!);
    let total = 0;
    for (let i = 0; i < index.length; i += 3) {
      const k = index[i]!,
        kind = this.aux[k * 4 + 2]!;
      if (kind === PETAL) continue;
      const area = at(b, index[i + 1]!)
          .sub(at(a, k))
          .cross(at(c, index[i + 2]!).sub(a))
          .length(),
        tile = layers.mean[this.aux[k * 4]!]!;
      for (let j = 0; j < 3; j++)
        sum[j]! += area * tile[j]! * this.tint[k * 4 + j]!;
      total += area;
    }
    return sum.map((v) => v / Math.max(total, 1e-9)) as unknown as RGB;
  }

  get triangles(): number {
    return (
      (this.solid.length + this.pieces.reduce((s, p) => s + p.length, 0)) / 3
    );
  }

  /** userData.solid = indices that are always drawn. */
  build(): THREE.BufferGeometry {
    for (let i = this.pieces.length - 1; i > 0; i--) {
      const j = Math.floor(this.rnd() * (i + 1));
      [this.pieces[i], this.pieces[j]] = [this.pieces[j]!, this.pieces[i]!];
    }
    // Leaves look up the sun's shadow a bit towards the sun, so the flat shadow card of their own plant draws no line across them.
    let wide = 0;
    for (let i = 0; i < this.pos.length; i += 3)
      wide = Math.max(wide, Math.hypot(this.pos[i]!, this.pos[i + 2]!));
    // Every piece by its own amount, which breaks the border into dapples.
    for (const piece of [this.solid, ...this.pieces]) {
      const far = clamp((wide * this.span(0.35, 1.05)) / 5) * 255;
      for (const v of piece)
        if (this.aux[v * 4 + 2] !== WOOD) this.aux[v * 4 + 3] = far;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute(
      'normal',
      new THREE.BufferAttribute(
        Int8Array.from(this.nor, (v) => Math.round(clamp(v, -1, 1) * 127)),
        3,
        true,
      ),
    );
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.tex, 2));
    // Colours reach 2 so a tint can also brighten.
    g.setAttribute(
      'tint',
      new THREE.BufferAttribute(
        Uint8Array.from(this.tint, (v, i) =>
          Math.round(clamp(i % 4 === 3 ? v : v / 2) * 255),
        ),
        4,
        true,
      ),
    );
    g.setAttribute(
      'aux',
      new THREE.BufferAttribute(Uint8Array.from(this.aux), 4, false),
    );
    const index = this.solid.concat(...this.pieces);
    g.setIndex(
      this.pos.length / 3 > 65535
        ? new THREE.Uint32BufferAttribute(index, 1)
        : new THREE.Uint16BufferAttribute(index, 1),
    );
    g.userData.solid = this.solid.length;
    g.userData.mean = this.mean(index);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}
