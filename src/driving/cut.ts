import * as THREE from 'three';
import type { VehicleSpec } from './specs';

// The models of public/world/vehicles.glb are one solid piece each. For driving
// they are taken apart when they are loaded: wheels, glass, lamps and the
// driver's door become pieces of their own. What a corner belongs to shows in
// its colour and its place (art/vehicles.py).

export const PARTS = [
  'body',
  'glass',
  'head',
  'tail',
  'back',
  'wheelL',
  'wheelR',
  'door',
  'doorGlass',
  // The rear wheels: the front ones are drawn there as well.
  'spare',
] as const;
export type Part = (typeof PARTS)[number];

/** Numbers of art/vehicles.py that say where windows and doors are. */
interface Build {
  /** Base and top of the cabin: front, its curve, back, its curve. */
  base: readonly [number, number, number, number];
  top: readonly [number, number, number, number];
  /** Front window: shares of the way back at the base and at the top, front and rear edge. */
  window: readonly [number, number, number, number];
  /** Seams of the front door. */
  door: readonly [number, number];
  /** Shoulder line there, and the edge of the roof. */
  belt: number;
  roof: number;
}
export const BUILD: Readonly<Partial<Record<VehicleSpec['kind'], Build>>> = {
  hatch: {
    base: [1.0, 0.27, -1.7, 0.09],
    top: [0.36, 0.13, -1.5, 0.06],
    window: [0.055, 0.085, 0.475, 0.475],
    door: [0.68, -0.18],
    belt: 0.9,
    roof: 1.38,
  },
  sedan: {
    base: [1.18, 0.33, -1.62, 0.26],
    top: [0.38, 0.15, -0.88, 0.12],
    window: [0.05, 0.1, 0.425, 0.36],
    door: [0.8, -0.14],
    belt: 0.91,
    roof: 1.34,
  },
  van: {
    base: [1.33, 0.22, -1.64, 0.05],
    top: [0.8, 0.12, -1.55, 0.04],
    window: [0.05, 0.05, 0.385, 0.285],
    door: [0.86, 0.06],
    belt: 0.95,
    roof: 1.62,
  },
  suv: {
    base: [1.1, 0.28, -2.05, 0.12],
    top: [0.46, 0.14, -1.66, 0.07],
    window: [0.05, 0.085, 0.37, 0.4],
    door: [0.8, -0.18],
    belt: 1.0,
    roof: 1.53,
  },
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** A triangle by its middle, its colour, how metallic it is and where it looks. */
export interface Face {
  x: number;
  y: number;
  z: number;
  r: number;
  g: number;
  b: number;
  metal: number;
  nx: number;
}

export function partOf(spec: VehicleSpec, f: Face): Part {
  const half = spec.half[1];
  const side = Math.abs(f.z);
  for (const at of [spec.front, spec.rear])
    if (
      Math.hypot(f.x - at, f.y - spec.wheel) < spec.wheel * 1.004 &&
      side > spec.track - spec.tyre * 0.62 &&
      side < spec.track + spec.tyre * 0.62 &&
      f.y < spec.wheel * 2
    )
      return at !== spec.front ? 'spare' : f.z > 0 ? 'wheelR' : 'wheelL';
  const glass = f.metal > 0.84 && f.metal < 0.96 && f.r < 0.14;
  const lens = f.metal > 0.68 && f.metal < 0.82 && f.r > 0.45;
  if (lens && f.y < 1.05) return f.x > 0 ? 'head' : 'back';
  if (f.r > 0.3 && f.g < 0.06 && f.metal < 0.2 && f.x < 0) return 'tail';
  const mirror = glass && Math.abs(f.nx) > 0.8 && side > half * 0.88;
  const build = BUILD[spec.kind];
  if (build && f.z > half * 0.6) {
    const { belt, roof, door, base, top, window } = build;
    const up = Math.min(1, Math.max(0, (f.y - belt) / (roof - belt)));
    if (f.y <= belt + 0.012) {
      if (f.z > half * 0.84 && f.x < door[0] && f.x > door[1]) return 'door';
    } else if (f.y < roof + 0.02 && !mirror && side < half * 1.0) {
      const line = (low: number, high: number) =>
        mix(
          mix(base[0] - base[1], base[2] + base[3], low),
          mix(top[0] - top[1], top[2] + top[3], high),
          up,
        );
      if (
        f.x < line(window[0], window[1]) + 0.004 &&
        f.x > line(window[2], window[3]) - 0.004
      )
        return glass ? 'doorGlass' : 'door';
    }
  }
  return glass && !mirror ? 'glass' : 'body';
}

/** Longest edge of the skin (m): a dent needs corners to push in. */
const FINE = 0.3;

/**
 * Splits every edge longer than `longest`. Two pieces that share an edge split it
 * in the same place, also where their corners are not the same ones, so no gap opens.
 */
export function finer(g: THREE.BufferGeometry, longest = FINE): void {
  const names = Object.keys(g.attributes);
  const data = names.map((n) => Array.from(g.attributes[n]!.array));
  const size = names.map((n) => g.attributes[n]!.itemSize);
  const at = data[names.indexOf('position')]!;
  let faces = Array.from(g.index!.array);
  let count = at.length / 3;
  for (let round = 0; round < 5; round += 1) {
    const middles = new Map<string, number>();
    const split = (a: number, b: number): number | undefined => {
      const long = Math.hypot(
        at[a * 3]! - at[b * 3]!,
        at[a * 3 + 1]! - at[b * 3 + 1]!,
        at[a * 3 + 2]! - at[b * 3 + 2]!,
      );
      if (long <= longest) return undefined;
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      const known = middles.get(key);
      if (known !== undefined) return known;
      data.forEach((d, i) => {
        const n = size[i]!;
        for (let k = 0; k < n; k += 1)
          d.push((d[a * n + k]! + d[b * n + k]!) / 2);
      });
      middles.set(key, count);
      return count++;
    };
    const next: number[] = [];
    for (let i = 0; i < faces.length; i += 3) {
      let a = faces[i]!,
        b = faces[i + 1]!,
        c = faces[i + 2]!;
      let ab = split(a, b),
        bc = split(b, c),
        ca = split(c, a);
      // Turn it until its first edge is split, and the last one only with it.
      for (
        let k = 0;
        k < 2 && (ab === undefined || (ca !== undefined && bc === undefined));
        k += 1
      ) {
        [a, b, c] = [b, c, a];
        [ab, bc, ca] = [bc, ca, ab];
      }
      if (ab === undefined) next.push(a, b, c);
      else if (bc === undefined) next.push(a, ab, c, ab, b, c);
      else if (ca === undefined) next.push(ab, b, bc, a, ab, bc, a, bc, c);
      else next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
    }
    faces = next;
    if (!middles.size) break;
  }
  names.forEach((name, i) =>
    g.setAttribute(
      name,
      new THREE.BufferAttribute(new Float32Array(data[i]!), size[i]!),
    ),
  );
  g.setIndex(faces);
}

/** Takes the model apart. The pieces keep their places; the source is used up. */
export function* takeApart(
  spec: VehicleSpec,
  source: THREE.BufferGeometry,
): Generator<undefined, Map<Part, THREE.BufferGeometry>> {
  const position = source.getAttribute('position'),
    normal = source.getAttribute('normal'),
    color = source.getAttribute('color'),
    look = source.getAttribute('aLook');
  const index = source.getIndex();
  const count = index ? index.count : position.count;
  const lists = new Map<Part, number[]>();
  const face: Face = { x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, metal: 0, nx: 0 };
  for (let i = 0; i < count; i += 3) {
    if (i % 768 === 0) yield;
    const v = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k));
    const mean = (
      a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
      k: number,
    ) => v.reduce((s, n) => s + a.getComponent(n, k), 0) / 3;
    face.x = mean(position, 0);
    face.y = mean(position, 1);
    face.z = mean(position, 2);
    face.r = mean(color, 0);
    face.g = mean(color, 1);
    face.b = mean(color, 2);
    face.metal = mean(look, 1);
    face.nx = mean(normal, 0);
    const part = partOf(spec, face);
    const list = lists.get(part);
    if (list) list.push(...v);
    else lists.set(part, [...v]);
  }
  const out = new Map<Part, THREE.BufferGeometry>();
  for (const [part, corners] of lists) {
    if (part === 'spare') continue;
    yield;
    const g = new THREE.BufferGeometry();
    // Only the corners it needs.
    const place = new Map<number, number>();
    const mine: number[] = [];
    for (const c of corners) {
      let at = place.get(c);
      if (at === undefined) {
        at = place.size;
        place.set(c, at);
      }
      mine.push(at);
    }
    const from = [...place.keys()];
    for (const [name, a, size] of [
      ['position', position, 3],
      ['normal', normal, 3],
      // Four numbers in the file: the paint of vehicles.ts counts on that.
      ['color', color, color.itemSize],
      ['aLook', look, 3],
    ] as const) {
      const data = new Float32Array(from.length * size);
      from.forEach((c, i) => {
        for (let k = 0; k < size; k += 1)
          data[i * size + k] = a.getComponent(c, k);
      });
      g.setAttribute(name, new THREE.BufferAttribute(data, size));
    }
    g.setIndex(mine);
    yield;
    if (part === 'body' || part === 'door') finer(g);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    out.set(part, g);
  }
  source.dispose();
  return out;
}
