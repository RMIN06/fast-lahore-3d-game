import * as THREE from 'three';
import { FAST_NOISE_GLSL } from './atmosphere';
import { LAWN_GLSL } from './lawn';
import type { P2, Walk } from './manifest';
import { patch, time } from './materials';
import { seeded } from './plants-lod';

export interface GrassMesh extends THREE.Mesh<THREE.InstancedBufferGeometry> {
  /** Number of tufts drawn around the camera; 0 hides the grass. Setting geometry.instanceCount works too. */
  setCount: (n: number) => void;
}

const LAWN_Y = 0.17;

/** Square that holds all lawns: left, top, side length. */
export function lawnSquare(lawns: readonly P2[][]): {
  x: number;
  z: number;
  size: number;
} {
  const xs = lawns.flatMap((b) => b.map((p) => p[0])),
    zs = lawns.flatMap((b) => b.map((p) => p[1]));
  if (!xs.length) return { x: 0, z: 0, size: 1 };
  const x = Math.min(...xs) - 1,
    z = Math.min(...zs) - 1;
  return { x, z, size: Math.max(Math.max(...xs) - x, Math.max(...zs) - z) + 1 };
}

/** How far the tufts reach from the middle of their field (m): more tufts, a wider and denser carpet. */
export const grassRadius = (count: number): number =>
  4.5 + 9 * Math.sqrt(Math.min(1, count / 130_000));

/** Cells along one side of the coarse map that answers "is there a lawn near here?". */
const COARSE = 64;

function lawnMask(
  lawns: readonly P2[][],
  sq: { x: number; z: number; size: number },
  low: readonly Walk[],
): { texture: THREE.Texture; coarse: Uint8Array } {
  const N = 1024,
    el = document.createElement('canvas');
  el.width = el.height = N;
  const c = el.getContext('2d', { willReadFrequently: true })!;
  const draw = (beds: readonly P2[][], color: string) => {
    c.fillStyle = color;
    for (const bed of beds) {
      c.beginPath();
      for (const [x, z] of bed)
        c.lineTo(((x - sq.x) / sq.size) * N, ((z - sq.z) / sq.size) * N);
      c.fill();
    }
  };
  // Red: lawn. Green: lower ground.
  draw(lawns, '#f00');
  c.globalCompositeOperation = 'lighter';
  draw(
    low.map((l) => l.polygon),
    '#0f0',
  );
  const rgba = c.getImageData(0, 0, N, N).data,
    one = new Uint8Array(N * N),
    two = new Uint8Array(N * N * 2);
  for (let i = 0; i < one.length; i++) {
    const a = rgba[i * 4 + 3]! / 255;
    one[i] = two[i * 2] = rgba[i * 4]! * a;
    two[i * 2 + 1] = rgba[i * 4 + 1]! * a;
  }
  const t = new THREE.DataTexture(two, N, N, THREE.RGFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  const coarse = new Uint8Array(COARSE * COARSE),
    k = N / COARSE;
  for (let i = 0; i < one.length; i++)
    if (one[i])
      coarse[Math.floor(i / N / k) * COARSE + Math.floor((i % N) / k)] = 1;
  return { texture: t, coarse };
}

/**
 * Short mown grass around the camera. Each instance is a tuft of four one-triangle blades.
 * Tufts shrink and take the colour of the ground texture with distance, so no ring shows.
 */
export function makeGrass(
  lawns: P2[][],
  count: number,
  low: readonly Walk[] = [],
): GrassMesh {
  let mask: ReturnType<typeof lawnMask> | undefined;
  const sq = lawnSquare(lawns),
    rnd = seeded(77),
    geo = new THREE.InstancedBufferGeometry(),
    pos: number[] = [];
  // x: across the blade, y: up, z: which blade.
  for (let b = 0; b < 4; b++) pos.push(-1, 0, b, 1, 0, b, 0, 1, b);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = rnd();
  geo.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
  geo.instanceCount = count;
  const mat = new THREE.MeshStandardMaterial({
      roughness: 0.9,
      side: THREE.DoubleSide,
    }),
    radius = { value: grassRadius(count) };
  mat.defines = { ...mat.defines, FEW_SHADOW_READS: '' }; // see shadow-reads.ts
  patch(mat, 'grass', (s) => {
    s.uniforms.uTime = time;
    s.uniforms.uMask = { value: (mask ??= lawnMask(lawns, sq, low)).texture };
    s.uniforms.uRadius = radius;
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nattribute vec4 seed; uniform float uTime, uRadius; uniform sampler2D uMask; varying vec3 vBlade; varying float vGlow;\n${FAST_NOISE_GLSL}\n${LAWN_GLSL}`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        'vec3 objectNormal = vec3(0.0, 1.0, 0.0);',
      )
      .replace(
        '#include <begin_vertex>',
        `
        // The field sits a little ahead of the viewer; tufts stay fixed to the ground.
        vec2 ahead = -vec2(viewMatrix[0][2], viewMatrix[2][2]);
        vec2 mid = cameraPosition.xz + ahead * uRadius * 0.6;
        float field = uRadius * 2.0;
        vec2 base = seed.xy * field;
        base += floor((mid - base) / field + 0.5) * field;
        vec2 off = abs(base - mid) / uRadius;
        float near = 1.0 - smoothstep(0.55, 1.0, max(off.x, off.y));
        float dist = length(base - cameraPosition.xz);
        vec2 mask = texture2D(uMask, (base - vec2(${sq.x.toFixed(2)}, ${sq.z.toFixed(2)})) / ${sq.size.toFixed(2)}).rg;
        float in01 = smoothstep(0.5, 0.75, mask.r);
        vec3 lawn = lawnState(base);
        float b = position.z, straw = step(0.94, fract(seed.w * 7.31));
        float r1 = fract(seed.z * 13.7 + b * 0.37), r2 = fract(seed.w * 17.3 + b * 0.61);
        float ang = (seed.z + b * 0.27) * 6.2831853, lean = mix(0.25, 1.05, r1) + straw * 2.5;
        float hgt = mix(0.022, 0.050, r2) * mix(1.0, 0.75, lawn.x) * (1.0 - lawn.y) * in01 * near;
        hgt *= 1.0 + 0.5 * smoothstep(0.55, 0.75, nValue(base * 2.7));
        vec2 dirv = vec2(cos(ang), sin(ang));
        float gust = sin(uTime * 1.6 + base.x * 0.5 + base.y * 0.35) * 0.12;
        // Far blades get wider, so the carpet keeps its density with fewer of them.
        float wide = (0.0022 + 0.0009 * dist) * step(0.001, hgt) * mix(0.6, 1.0, near);
        vec3 transformed = vec3(base.x, ${LAWN_Y} + step(0.5, mask.g) * ${(low[0]?.y ?? 0).toFixed(2)}, base.y);
        transformed.xz += (vec2(r1, r2) - 0.5) * 0.09 + vec2(-dirv.y, dirv.x) * position.x * wide + dirv * position.y * hgt * (lean + gust);
        transformed.y += position.y * hgt * mix(1.0, 0.25, straw) + 0.004 * straw * hgt / 0.05;
        vec3 fresh = LAWN_MEAN * mix(vec3(0.80, 0.86, 0.75), vec3(1.35, 1.25, 1.30), r2);
        vec3 ground = LAWN_MEAN * mix(vec3(1.0), LAWN_DRY, lawn.x) * lawn.z;
        vec3 blade = fresh * mix(vec3(1.0), LAWN_DRY, clamp(lawn.x + (r1 - 0.6) * 0.5, 0.0, 1.0)) * lawn.z * mix(0.55, 1.35, position.y);
        blade = mix(blade, vec3(0.36, 0.29, 0.15), straw * 0.8);
        vBlade = mix(blade, ground, smoothstep(0.25, 1.0, dist / (uRadius * 1.5)));
        vGlow = position.y * near;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vBlade; varying float vGlow;',
      )
      .replace('#include <map_fragment>', 'diffuseColor.rgb = vBlade;')
      .replace(
        '#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\nnormal = normalize(vNormal);',
      )
      .replace(
        '#include <lights_fragment_begin>',
        `#include <lights_fragment_begin>
        #if NUM_DIR_LIGHTS > 0
        { // Low sun shines through the tips.
          vec3 sunV = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
          float back = pow(saturate(dot(-normalize(vViewPosition), sunV)), 3.0);
          reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 1.15, 0.3) * directLight.color * back * vGlow * 0.12;
        }
        #endif`,
      )
      // Blades stand upright in truth but are lit as flat ground: without this they mirror the pale sky at low angles.
      .replace(
        '#include <lights_fragment_end>',
        '#include <lights_fragment_end>\nreflectedLight.directSpecular = vec3(0.0);\nreflectedLight.indirectSpecular *= 0.15;',
      );
  });
  const mesh = new THREE.Mesh(geo, mat) as unknown as GrassMesh;
  mesh.name = 'grass';
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.visible = lawns.length > 0;
  mesh.setCount = (n) => {
    geo.instanceCount = Math.min(count, Math.max(0, Math.round(n)));
    mesh.visible = lawns.length > 0 && geo.instanceCount > 0;
  };
  /** Does the field of tufts in front of this camera touch a lawn? Same square as in the vertex shader. */
  const onLawn = (camera: THREE.Camera): boolean => {
    if (!mask) return true;
    const p = camera.matrixWorld.elements,
      v = camera.matrixWorldInverse.elements,
      r = radius.value,
      cell = sq.size / COARSE;
    const x = p[12]! - v[2]! * r * 0.6 - sq.x,
      z = p[14]! - v[10]! * r * 0.6 - sq.z,
      to = (n: number) => Math.min(COARSE - 1, Math.floor(n / cell));
    for (let j = Math.max(0, to(z - r)); j <= to(z + r); j++)
      for (let i = Math.max(0, to(x - r)); i <= to(x + r); i++)
        if (mask.coarse[j * COARSE + i]) return true;
    return false;
  };
  let keep = 0;
  mesh.onBeforeRender = (_r, _s, camera, _g, used) => {
    keep = geo.instanceCount;
    radius.value = grassRadius(keep);
    // Passes with a foreign material cannot place the blades; away from the lawns every blade has no height.
    if (used !== mat || !onLawn(camera)) geo.instanceCount = 0;
  };
  mesh.onAfterRender = () => {
    geo.instanceCount = keep;
  };
  return mesh;
}
