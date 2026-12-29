import * as THREE from 'three';
import green from '../../data/details/green.json';
import type { P2, PlantKind, PlantSpot } from './manifest';

// Fallen leaves on every kind of ground, and grass that people have walked down. One
// picture of the campus from above says where: red = leaves, green = trodden.

/** Radius of the crown at scale 1 (m) and how many leaves it drops. */
const DROPS: Partial<Record<PlantKind, readonly [number, number]>> = {
  shade: [5.6, 0.8],
  avenue: [5.6, 0.75],
  mango: [5.6, 1],
  eucalyptus: [5, 0.7],
  pine: [3.6, 0.45],
  blossom: [3, 0.5],
  weeping: [3, 0.6],
  ashoka: [1.6, 0.4],
};
/** Places under crowns with leaves: x, z, radius (m), amount 0 ... 1. */
export const dropsOf = (plants: readonly PlantSpot[]): number[][] =>
  plants.flatMap((p) => {
    const d = DROPS[p.kind];
    return d ? [[p.x, p.z, d[0] * (p.s ?? 1), d[1]]] : [];
  });

/** One texel is about 0.3 m on this campus. */
const SIZE = 1024;
const empty = () => {
  const t = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  t.needsUpdate = true;
  return t;
};
/** Shared by all ground materials; filled as soon as the plants are known. */
export const litter = {
  uLitter: { value: empty() as THREE.Texture },
  /** Corner x, z and one over the side length (1/m). */
  uLitterAt: { value: new THREE.Vector3(0, 0, 1) },
};

/** Draws the picture. The browser only. */
export function strewLeaves(
  plants: readonly PlantSpot[],
  lawns: readonly P2[][],
): void {
  const drops = dropsOf(plants);
  if (!drops.length) return;
  const x0 = Math.min(...drops.map((d) => d[0]!)) - 12,
    z0 = Math.min(...drops.map((d) => d[1]!)) - 12,
    side =
      Math.max(
        Math.max(...drops.map((d) => d[0]!)) - x0,
        Math.max(...drops.map((d) => d[1]!)) - z0,
      ) + 12;
  const el = document.createElement('canvas');
  el.width = el.height = SIZE;
  const c = el.getContext('2d')!;
  c.fillStyle = '#000';
  c.fillRect(0, 0, SIZE, SIZE);
  c.setTransform(SIZE / side, 0, 0, SIZE / side, 0, 0);
  c.translate(-x0, -z0);
  c.globalCompositeOperation = 'lighter';
  c.lineJoin = c.lineCap = 'round';
  // The mower and the wind leave a rim of leaves, and feet cut the corners.
  for (const lawn of lawns) {
    c.beginPath();
    for (const [x, z] of lawn) c.lineTo(x, z);
    c.closePath();
    for (const [wide, colour] of [
      [1.6, 'rgb(26,22,0)'],
      [0.7, 'rgb(48,40,0)'],
    ] as const) {
      c.lineWidth = wide;
      c.strokeStyle = colour;
      c.stroke();
    }
  }
  for (const { w, line } of green.wear.tracks)
    for (const [wide, light] of [
      [2.2, 45],
      [1.4, 65],
      [0.7, 80],
    ] as const) {
      c.lineWidth = w * wide;
      c.strokeStyle = `rgb(0,${light},0)`;
      c.beginPath();
      for (const [x, z] of line) c.lineTo(x!, z!);
      c.stroke();
    }
  for (const [x, z, r, much] of drops as [number, number, number, number][]) {
    const g = c.createRadialGradient(x, z, 0, x, z, r * 1.25);
    g.addColorStop(0, `rgba(230,60,0,${much * 0.6})`);
    g.addColorStop(0.5, `rgba(200,20,0,${much * 0.5})`);
    g.addColorStop(1, 'rgba(120,0,0,0)');
    c.fillStyle = g;
    c.fillRect(x - r * 1.3, z - r * 1.3, r * 2.6, r * 2.6);
  }
  const t = new THREE.CanvasTexture(el);
  t.flipY = false;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  litter.uLitter.value.dispose();
  litter.uLitter.value = t;
  litter.uLitterAt.value.set(x0, z0, 1 / side);
}

/** `litterAt`: leaves and wear at a point of the ground. Works in both shaders. */
export const LITTER_GLSL = /* glsl */ `
uniform sampler2D uLitter; uniform vec3 uLitterAt;
vec2 litterAt(vec2 p) { return textureLod(uLitter, (p - uLitterAt.xy) * uLitterAt.z, 0.0).rg; }`;

/**
 * Single leaves in two layers of cells, each leaf turned, bent and coloured by chance.
 * Beyond some metres, where a leaf is less than a pixel, their mean colour stays.
 */
export const LEAVES_GLSL = /* glsl */ `
vec3 strewn(vec3 ground, vec2 p, float much) {
  float px = max(fwidth(p.x), fwidth(p.y));
  much *= 0.55 + 2.3 * nFbm(p * 0.55 + 13.0);
  if (much < 0.03) return ground;
  float far = smoothstep(0.02, 0.085, px);
  vec3 mean = vec3(0.23, 0.15, 0.055);
  if (far < 1.0) for (int i = 0; i < 2; i++) {
    float cell = i == 0 ? 0.24 : 0.15;
    vec2 q = p / cell + float(i) * 7.3, id = floor(q), f = fract(q) - 0.5;
    float a = nHash(id + 1.7), b = nHash(id + 5.1), c = nHash(id + 9.4), d = nHash(id + 3.3);
    if (a > min(0.8, much)) continue;
    f -= (vec2(b, c) - 0.5) * 0.45;
    float t = d * 6.2831853, s = sin(t), k = cos(t);
    f = vec2(f.x * k - f.y * s, f.x * s + f.y * k) * cell;
    float len = 0.042 + 0.042 * b;
    f.y += f.x * f.x * (c - 0.5) * 12.0;
    float along = clamp(abs(f.x) / len, 0.0, 1.0);
    float edge = len * 0.36 * (1.0 - along * along) - abs(f.y);
    float in01 = smoothstep(-px * 0.6, px * 0.6 + 0.001, edge) * (1.0 - far);
    vec3 leaf = mix(vec3(0.33, 0.20, 0.06), vec3(0.15, 0.075, 0.03), b);
    leaf = mix(leaf, vec3(0.50, 0.38, 0.07), step(0.72, c));
    leaf = mix(leaf, vec3(0.13, 0.17, 0.04), step(0.9, d));
    leaf *= 0.8 + 0.4 * smoothstep(0.0, 0.003, abs(f.y));
    // Its small shade lies beside it.
    ground *= 1.0 - 0.35 * smoothstep(-0.012, 0.0, edge) * (1.0 - far);
    ground = mix(ground, leaf, in01);
  }
  return mix(ground, mean, far * min(0.45, much * 0.26));
}`;
