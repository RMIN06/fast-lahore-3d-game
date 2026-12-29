import * as THREE from 'three';
import { air } from './atmosphere';

// The dark at the foot of things: where a wall, a hedge, a bench or a post meets the ground, less of the
// sky reaches the floor. Worked out once from the places in the data, kept in one small picture of the
// campus from above, read once by the ground.

/** Metres per texel, and free ground round everything that stands (m). */
const CELL = 0.25,
  ROUND = 3;
/** Texels to each side over which one pass spreads the shade; there are two. */
const SPREAD = 2;

export interface Standing {
  x: number;
  z: number;
  /** Width, depth and turn, as in the manifests. */
  w: number;
  d: number;
  r: number;
}
export interface FootMap {
  x: number;
  z: number;
  wide: number;
  deep: number;
  data: Uint8Array<ArrayBuffer>;
}

/** Leaves out the boxes of parked vehicles, one each or a row of motorbikes: those are not wider than a car. */
export function withoutVehicles<T extends Standing>(
  things: readonly T[],
  vehicles: readonly { x: number; z: number }[],
): T[] {
  return things.filter(({ x, z, w, d, r }) => {
    if (Math.min(w, d) > 2.6) return true;
    const c = Math.cos(r),
      s = Math.sin(r);
    return !vehicles.some((v) => {
      const dx = v.x - x,
        dz = v.z - z;
      return (
        Math.abs(dx * c - dz * s) < w / 2 && Math.abs(dx * s + dz * c) < d / 2
      );
    });
  });
}

type Point = readonly [number, number];

/** Fills a polygon (texels) row by row. */
function fill(map: FootMap, polygon: readonly Point[]): void {
  const pts = polygon.map(
    ([x, z]) => [(x - map.x) / CELL, (z - map.z) / CELL] as const,
  );
  const rows = pts.map((p) => p[1]);
  const from = Math.max(0, Math.ceil(Math.min(...rows) - 0.5)),
    to = Math.min(map.deep - 1, Math.floor(Math.max(...rows) - 0.5));
  for (let j = from; j <= to; j += 1) {
    const cuts: number[] = [];
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length]!;
      if (a[1] > j + 0.5 !== b[1] > j + 0.5)
        cuts.push(a[0] + ((j + 0.5 - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    });
    cuts.sort((a, b) => a - b);
    for (let k = 0; k + 1 < cuts.length; k += 2)
      map.data.fill(
        255,
        j * map.wide + Math.max(0, Math.round(cuts[k]!)),
        j * map.wide + Math.min(map.wide, Math.round(cuts[k + 1]!)),
      );
  }
}

/** One pass of an even blur along a line of texels, by a running sum. */
function blur(
  data: Uint8Array,
  lines: number,
  length: number,
  line: number,
  step: number,
): void {
  const kept = new Uint8Array(length),
    size = SPREAD * 2 + 1;
  for (let l = 0; l < lines; l += 1) {
    const at = l * line;
    let sum = 0,
      any = 0;
    for (let i = 0; i < length; i += 1) any |= kept[i] = data[at + i * step]!;
    if (!any) continue;
    for (let i = 0; i < SPREAD; i += 1) sum += kept[i]!;
    for (let i = 0; i < length; i += 1) {
      sum += (kept[i + SPREAD] ?? 0) - (kept[i - SPREAD - 1] ?? 0);
      data[at + i * step] = sum / size;
    }
  }
}

/** 255 under whatever stands there, about half at its edge, 0 from a metre away. */
export function footMap(
  outlines: readonly (readonly Point[])[],
  things: readonly Standing[],
): FootMap {
  const boxes = things.map(({ x, z, w, d, r }) => {
    const c = Math.cos(r),
      s = Math.sin(r),
      // Thin legs and posts still cover a texel.
      a = Math.max(w, CELL * 1.2) / 2,
      b = Math.max(d, CELL * 1.2) / 2;
    return (
      [
        [-a, -b],
        [a, -b],
        [a, b],
        [-a, b],
      ] as const
    ).map(([u, v]) => [x + u * c + v * s, z - u * s + v * c] as const);
  });
  const all = [...outlines, ...boxes];
  let x0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    z1 = -Infinity;
  for (const shape of all)
    for (const [x, z] of shape) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
  if (!all.length) x0 = x1 = z0 = z1 = 0;
  const wide = Math.ceil((x1 - x0 + 2 * ROUND) / CELL),
    deep = Math.ceil((z1 - z0 + 2 * ROUND) / CELL);
  const map: FootMap = {
    x: x0 - ROUND,
    z: z0 - ROUND,
    wide,
    deep,
    data: new Uint8Array(wide * deep),
  };
  for (const shape of all) fill(map, shape);
  for (let i = 0; i < 2; i += 1) {
    blur(map.data, deep, wide, wide, 1);
    blur(map.data, wide, deep, 1, wide);
  }
  return map;
}

/** Hands the picture to the shaders of the ground. */
export function setFootShade(map: FootMap): void {
  air.uFoot.value?.dispose();
  const t = new THREE.DataTexture(
    map.data,
    map.wide,
    map.deep,
    THREE.RedFormat,
  );
  t.unpackAlignment = 1;
  // Smaller copies for the ground far away: without them a small chip reads all over the picture.
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  air.uFoot.value = t;
  air.uFootAt.value.set(
    map.x,
    map.z,
    1 / (map.wide * CELL),
    1 / (map.deep * CELL),
  );
}

/** For the ground, after its colour is known; needs `vW`. */
export const FOOT_PARS = 'uniform sampler2D uFoot; uniform vec4 uFootAt;';
export const FOOT_GLSL = /* glsl */ `
    {
      float footDark = texture2D(uFoot, (vW.xz - uFootAt.xy) * uFootAt.zw).r;
      diffuseColor.rgb *= 1.0 - 0.62 * smoothstep(0.0, 0.72, footDark) * smoothstep(1.2, 0.8, vW.y);
    }`;
