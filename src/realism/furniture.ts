import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import details from '../../data/details/furniture.json';
import { ROOM_STYLES } from './rooms-style';
import type { FurnitureItem, FurnitureKind } from '../systems/fixtures';
import { loadOnce } from '../systems/load-once';
import type { Around } from './rooms-cull/around';
import type { GlassLook } from './rooms-doors';
import { roomUniforms } from './rooms-materials';
import { gltfLoader } from './world';
import { loadFile } from '../world/downloads';

/**
 * Furniture drawn from public/world/furniture.glb (made by art/furniture.py).
 * All surfaces of one model are merged into one mesh: colour and baked corner
 * shading sit in the vertex colours, roughness, metal and the fine pattern
 * (wood grain, weave, book spines, screens…) in a second attribute. So a kind
 * costs one draw call per detail level, two if it has leaves.
 */

export type Lod = 'near' | 'far';
export interface FurniturePart {
  geometry: THREE.BufferGeometry;
  /** Leaves are seen from both sides. */
  leaf: boolean;
}

interface Surface {
  color: string;
  rough: number;
  metal: number;
  tint?: number;
  detail?: string;
  leaf?: boolean;
}
const SURFACES = details.surfaces as Record<string, Surface>;
/** Pattern numbers used by the shader below. */
const DETAIL = [
  'none',
  'grain',
  'speckle',
  'brushed',
  'weave',
  'holes',
  'book',
  'book_row',
  'screen',
  'keys',
  'print',
  'mat',
  'glow',
  'spin',
  'mirror',
];

const models = new Map<string, FurniturePart[]>();
/** Shadow size on the floor per model: centre x, z and width, depth. */
const footprints = new Map<string, [number, number, number, number]>();

/** Joins the surfaces of one model; `leaf` picks leaves or everything else. */
function merge(meshes: THREE.Mesh[], spin: boolean): THREE.BufferGeometry {
  let count = 0,
    indices = 0;
  for (const m of meshes) {
    count += m.geometry.getAttribute('position').count;
    indices += m.geometry.index!.count;
  }
  const position = new Float32Array(count * 3),
    normal = new Float32Array(count * 3),
    uv = new Float32Array(count * 2),
    color = new Float32Array(count * 3),
    surf = new Uint8Array(count * 4),
    index = new (count > 65535 ? Uint32Array : Uint16Array)(indices);
  const base = new THREE.Color();
  let v = 0,
    i = 0;
  for (const m of meshes) {
    const name = (m.material as THREE.Material).name;
    const s = SURFACES[name];
    if (!s) throw new Error(`furniture.glb uses unknown surface "${name}"`);
    base.set(s.color);
    const g = m.geometry;
    const p = g.getAttribute('position'),
      n = g.getAttribute('normal'),
      t = g.getAttribute('uv'),
      c = g.getAttribute('color');
    const look = [
      s.rough * 255,
      s.metal * 255,
      DETAIL.indexOf(spin ? 'spin' : (s.detail ?? 'none')),
      (s.tint ?? 0) * 255,
    ];
    for (let k = 0; k < g.index!.count; k += 1)
      index[i++] = g.index!.getX(k) + v;
    for (let k = 0; k < p.count; k += 1, v += 1) {
      position.set([p.getX(k), p.getY(k), p.getZ(k)], v * 3);
      normal.set([n.getX(k), n.getY(k), n.getZ(k)], v * 3);
      uv.set([t.getX(k), t.getY(k)], v * 2);
      color.set(
        [c.getX(k) * base.r, c.getY(k) * base.g, c.getZ(k) * base.b],
        v * 3,
      );
      surf.set(look, v * 4);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setAttribute('color', new THREE.BufferAttribute(color, 3));
  out.setAttribute('surf', new THREE.BufferAttribute(surf, 4, true));
  out.setIndex(new THREE.BufferAttribute(index, 1));
  return out;
}

/** Shadow box of a model: what stands on the floor. */
function setFootprint(name: string, parts: FurniturePart[]): void {
  const box = new THREE.Box3().makeEmpty(),
    p = new THREE.Vector3();
  for (const { geometry, leaf } of parts) {
    const at = geometry.getAttribute('position');
    for (let k = 0; !leaf && k < at.count; k += 1)
      if (at.getY(k) < 0.6 && at.getY(k) > -0.3)
        box.expandByPoint(p.fromBufferAttribute(at, k));
  }
  if (!box.isEmpty() && box.min.y < 0.12)
    footprints.set(name, [
      (box.min.x + box.max.x) / 2,
      (box.min.z + box.max.z) / 2,
      box.max.x - box.min.x,
      box.max.z - box.min.z,
    ]);
}

/** Names in vehicles.glb of the vehicles parked indoors. */
const VEHICLES: Partial<Record<FurnitureKind, string>> = {
  car_hatch: 'hatch',
  car_sedan: 'sedan',
  car_van: 'van',
  car_suv: 'suv',
  bike: 'bike',
};
const isVehicle = (kind: FurnitureKind) => kind in VEHICLES;

/**
 * A model of vehicles.glb as furniture: nose along -Z like everything here.
 * Its uv sets hold roughness, metalness and how much a corner takes the paint.
 */
function vehiclePart(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const uv = source.getAttribute('uv'),
    paint = source.getAttribute('uv1'),
    from = source.getAttribute('color'),
    n = uv.count;
  const surf = new Uint8Array(n * 4),
    color = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 1) {
    surf.set(
      [uv.getX(i) * 255, (1 - uv.getY(i)) * 255, 0, paint.getX(i) * 255],
      i * 4,
    );
    color.set([from.getX(i), from.getY(i), from.getZ(i)], i * 3);
  }
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv'])
    g.setAttribute(name, source.getAttribute(name));
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  g.setAttribute('surf', new THREE.BufferAttribute(surf, 4, true));
  g.setIndex(source.index);
  return g.rotateY(Math.PI / 2);
}

/** The outdoor world loads the same file, so this costs no extra download. */
const loadVehicles = loadOnce(async () => {
  const found = new Map<string, FurniturePart[]>();
  const { scene } = await gltfLoader.parseAsync(
    await loadFile('world/vehicles.glb'),
    '',
  );
  for (const [kind, name] of Object.entries(VEHICLES))
    for (const end of ['', '_far']) {
      const mesh = scene.getObjectByName(name + end);
      if (!(mesh instanceof THREE.Mesh))
        throw new Error(`vehicles.glb has no mesh "${name}${end}"`);
      const parts = [
        {
          leaf: false,
          geometry: vehiclePart(mesh.geometry as THREE.BufferGeometry),
        },
      ];
      found.set(kind + end, parts);
    }
  // All or nothing, so a car never has only one of its two models.
  for (const [name, parts] of found) {
    models.set(name, parts);
    if (!name.endsWith('_far')) setFootprint(name, parts);
  }
});

/**
 * Loads the models; calls share one download. Rejects when furniture.glb fails
 * twice, and the next call tries again. Without vehicles.glb only the parked
 * vehicles are missing.
 */
export async function loadFurniture(): Promise<void> {
  await Promise.all([
    loadCatalogue(),
    loadVehicles().catch((e: unknown) =>
      console.warn('Parked vehicles are not available', e),
    ),
  ]);
}

const loadCatalogue = loadOnce(() =>
  loadFile('world/furniture.glb')
    .then((data) => gltfLoader.parseAsync(data, ''))
    .then((gltf) => {
      for (const node of gltf.scene.children) {
        const meshes: THREE.Mesh[] = [];
        node.traverse((o) => o instanceof THREE.Mesh && meshes.push(o));
        const isLeaf = (m: THREE.Mesh) =>
          Boolean(SURFACES[(m.material as THREE.Material).name]?.leaf);
        const parts: FurniturePart[] = [];
        for (const leaf of [false, true]) {
          const mine = meshes.filter((m) => isLeaf(m) === leaf);
          if (mine.length)
            parts.push({
              leaf,
              geometry: merge(mine, node.name.startsWith('fan_ceiling')),
            });
        }
        models.set(node.name, parts);
        if (!node.name.endsWith('_far')) setFootprint(node.name, parts);
        meshes.forEach((m) => m.geometry.dispose());
      }
    }),
);

/**
 * Geometry of one model (after loadFurniture). `far` has under about 150 triangles.
 * @example for (const { geometry } of furnitureParts('chair_bent', 'near')) …
 */
export function furnitureParts(kind: FurnitureKind, lod: Lod): FurniturePart[] {
  const parts = models.get(lod === 'far' ? `${kind}_far` : kind);
  if (!parts) throw new Error(`furniture.glb has no model "${kind}" (${lod})`);
  return parts;
}

// ---------------------------------------------------------------- material

/** One small tiling image: r wood grain, g cloth weave, b speckle, a brushed metal. */
function detailTexture(): THREE.DataTexture {
  const N = 512,
    data = new Uint8Array(N * N * 4);
  const table = new Float32Array(4096);
  let seed = 7;
  for (let i = 0; i < table.length; i += 1)
    table[i] = (seed = (seed * 16807) % 2147483647) / 2147483647;
  const noise = (x: number, y: number, px: number, py: number, o: number) => {
    const i = Math.floor(x),
      j = Math.floor(y);
    const a = x - i,
      b = y - j,
      u = a * a * (3 - 2 * a),
      w = b * b * (3 - 2 * b);
    const h = (p: number, q: number) =>
      table[((p % px) * 57 + (q % py) * 131 + o * 977) & 4095]!;
    return (
      (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - w) +
      (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * w
    );
  };
  for (let y = 0, k = 0; y < N; y += 1)
    for (let x = 0; x < N; x += 1, k += 4) {
      const u = x / N,
        v = y / N;
      // Grain: growth rings bent by slow noise, with fine pores along the length.
      const bend =
        noise(u * 3, v * 5, 3, 5, 1) * 0.6 +
        noise(u * 6, v * 16, 6, 16, 2) * 0.25;
      const ring = 0.5 + 0.5 * Math.sin((v * 9 + bend * 2.2) * Math.PI * 2);
      const pore = noise(u * 14, v * 170, 14, 170, 3);
      const fine = noise(u * 30, v * 256, 30, 256, 4);
      const grain =
        0.5 + (ring - 0.5) * 0.34 + (pore - 0.5) * 0.4 + (fine - 0.5) * 0.24;
      // Weave: over and under threads, 32 per tile.
      const tx = u * 32,
        ty = v * 32;
      const over = (Math.floor(tx) + Math.floor(ty)) % 2 === 0;
      const across = Math.sin((over ? tx : ty) * Math.PI) ** 2,
        along = Math.sin((over ? ty : tx) * Math.PI) ** 2;
      const weave =
        0.32 +
        0.5 * Math.abs(across) ** 0.5 * (0.6 + 0.4 * along) +
        (noise(u * 128, v * 128, 128, 128, 5) - 0.5) * 0.25;
      const speck =
        noise(u * 24, v * 24, 24, 24, 6) * 0.4 +
        noise(u * 90, v * 90, 90, 90, 7) * 0.35 +
        noise(u * 256, v * 256, 256, 256, 8) * 0.25;
      const brush =
        noise(u * 5, v * 256, 5, 256, 9) * 0.6 +
        noise(u * 12, v * 128, 12, 128, 10) * 0.4;
      data[k] = grain * 255;
      data[k + 1] = Math.min(1, weave) * 255;
      data[k + 2] = speck * 255;
      data[k + 3] = brush * 255;
    }
  const t = new THREE.DataTexture(data, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

const shared = {
  uDetail: { value: undefined as THREE.Texture | undefined },
  uClock: { value: 0 },
};
/** Seconds, for ceiling fans. */
export const furnitureClock = shared.uClock;

/** Light in the middle of a usual room of this campus (see rooms-light.ts): there furniture looks as the scene lights it. */
export const USUAL = { lamp: 0.85, day: 0.2 };

const VERTEX_HEAD = /* glsl */ `
#include <common>
attribute vec4 surf;
// Lamp light and daylight of the place it stands at; at which distance it changes to (-) or from (+) the full model.
attribute vec3 aRoom;
uniform float uClock;
uniform vec3 uPanel, uDayL;
varying vec3 vRoom;
varying float vFade;
varying vec2 vFuv;
flat varying vec4 vSurf;
flat varying float vSeed;
float fSeed() {
  #ifdef USE_INSTANCING
    return fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 437.585);
  #else
    return 0.5;
  #endif
}
vec3 fSpin(vec3 p) {
  if (int(surf.z * 255.0 + 0.5) != 13) return p;
  float a = uClock * 9.0 + fSeed() * 6.28, c = cos(a), s = sin(a);
  return vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c);
}`;

const VERTEX_COLOR = /* glsl */ `
vColor = color;
vFuv = uv; vSurf = surf; vSeed = fSeed();
#ifdef USE_INSTANCING_COLOR
  vColor *= mix(vec3(0.93 + 0.14 * vSeed), instanceColor.xyz, surf.w);
#endif
vRoom = vec3(1.0); vFade = 0.0;
#ifdef USE_INSTANCING
  if (aRoom.x + aRoom.y > 0.0) {
    // Against the same light in the middle of a usual room, whose strength the lamps of the scene already have.
    vec3 usual = uPanel * ${USUAL.lamp.toFixed(2)} + uDayL * ${USUAL.day.toFixed(2)};
    vRoom = clamp((uPanel * aRoom.x + uDayL * aRoom.y) / max(dot(usual, vec3(0.333)), 1e-4), 0.35, 1.7);
    // Less light comes down between the legs of tables and chairs.
    vRoom *= mix(0.72, 1.0, position.y < 0.0 ? 1.0 : smoothstep(-0.02, 0.55, position.y));
  }
  if (aRoom.z != 0.0) {
    float away = distance(cameraPosition.xz, (modelMatrix * instanceMatrix[3]).xz);
    vFade = clamp(away - abs(aRoom.z) + 1.0, 0.0, 1.0);
    vFade = aRoom.z > 0.0 ? vFade : vFade - 1.0;
  }
#endif`;

const FRAGMENT_HEAD = /* glsl */ `
#include <common>
varying vec3 vRoom;
varying float vFade;
uniform sampler2D uDetail;
uniform float uSeen;
varying vec2 vFuv;
flat varying vec4 vSurf;
flat varying float vSeed;
/** What a wall mirror shows: the light map fitted into a room in front of it, so it slides past as you walk. */
vec3 fMirrorRay(vec3 at, vec3 n, vec3 r) {
  vec3 side = normalize(vec3(n.z, 0.0, -n.x));
  vec3 d = vec3(dot(r, side), r.y, max(dot(r, n), 0.02));
  // 5 m deep, 2.9 m high; along the wall the room repeats, folded so there is no seam.
  float up = d.y > 0.0 ? 1.4 / max(d.y, 1e-3) : 1.5 / max(-d.y, 1e-3);
  vec3 hit = d * min(5.0 / d.z, up);
  float s = (dot(at, side) + hit.x) / 9.0;
  hit.x = (abs(fract(s) - 0.5) * 2.0 - 0.5) * 4.5;
  hit.z -= 2.5;
  return normalize(side * hit.x + n * hit.z + vec3(0.0, hit.y, 0.0));
}
float fHash(float n) { return fract(sin(n * 91.345) * 47453.545); }`;

const FRAGMENT_DETAIL = /* glsl */ `
#include <color_fragment>
if (vFade != 0.0) {
  // The full model goes in the same points in which the simple one comes.
  float grid = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (vFade > 0.0 ? grid < vFade : grid >= vFade + 1.0) discard;
}
float fRough = vSurf.x;
vec3 fGlow = vec3(0.0);
{
  int id = int(vSurf.z * 255.0 + 0.5);
  vec2 k = id == 1 ? vec2(1.1, 1.9) : id == 3 ? vec2(1.0, 3.0) : id == 4 ? vec2(6.5) : id == 11 ? vec2(3.0) : vec2(3.2);
  vec4 t = texture2D(uDetail, vFuv * k + vSeed * 3.7);
  if (id == 1) { float g = t.r; diffuseColor.rgb *= mix(vec3(0.66, 0.6, 0.54), vec3(1.26, 1.28, 1.3), g); fRough += (0.5 - g) * 0.22; }
  else if (id == 2) { diffuseColor.rgb *= 0.86 + 0.28 * t.b; fRough += (t.b - 0.5) * 0.18; }
  else if (id == 3) { diffuseColor.rgb *= 0.88 + 0.24 * t.a; fRough += (t.a - 0.5) * 0.2; }
  else if (id == 4) { diffuseColor.rgb *= 0.62 + 0.62 * t.g; }
  else if (id == 11) { diffuseColor.rgb *= 0.7 + 0.6 * t.b; }
  else if (id == 5) {
    vec2 c = vFuv / 0.0125; c.x += 0.5 * mod(floor(c.y), 2.0);
    float hole = smoothstep(0.31, 0.25, length(fract(c) - 0.5));
    float px = max(fwidth(c.x), fwidth(c.y));
    diffuseColor.rgb *= 1.0 - 0.82 * mix(hole, 0.23, smoothstep(0.35, 0.9, px));
  } else if (id == 6) {
    float s = vFuv.x, y = vFuv.y, e = fwidth(y) + 0.004;
    float band = 0.0;
    if (s < 0.4) band = smoothstep(e, 0.0, abs(abs(y - 0.5) - 0.36) - 0.008) + smoothstep(e, 0.0, abs(abs(y - 0.5) - 0.31) - 0.004);
    else if (s < 0.75) band = 0.75 * smoothstep(e, 0.0, abs(y - 0.66) - 0.13) * (0.75 + 0.25 * step(0.4, fHash(floor(y * 60.0) + s)));
    else band = 0.6 * smoothstep(e, 0.0, abs(y - 0.55) - 0.24) * step(0.45, fHash(floor(y * 46.0) + s * 3.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.54, 0.36) * (0.35 + dot(vColor, vec3(0.6))), clamp(band, 0.0, 1.0) * 0.7);
    diffuseColor.rgb *= 0.9 + 0.2 * t.b;
  } else if (id == 7) {
    // Far bookshelves: stripes stand for books.
    float b = vFuv.x / 0.036 + vSeed * 40.0, n = floor(b), h = fHash(n + floor(vSeed * 97.0));
    float g = floor(n / 6.0), q = fHash(g * 3.1 + vSeed);
    float tone = fHash(n * 1.7) < 0.6 ? q : h;
    vec3 col = tone < 0.16 ? vec3(0.15, 0.02, 0.025) : tone < 0.32 ? vec3(0.018, 0.045, 0.11) : tone < 0.46 ? vec3(0.035, 0.09, 0.045)
      : tone < 0.6 ? vec3(0.2, 0.11, 0.035) : tone < 0.72 ? vec3(0.02, 0.02, 0.025) : tone < 0.86 ? vec3(0.33, 0.3, 0.23) : vec3(0.25, 0.05, 0.02);
    float top = 0.68 + 0.27 * fHash(g + 5.0) + 0.05 * h;
    float lit = step(vFuv.y, top) * (0.55 + 0.45 * smoothstep(0.0, 0.25, fract(b)) * smoothstep(1.0, 0.75, fract(b))) * step(0.08, fHash(g * 7.7 + vSeed));
    vec3 row = mix(vec3(0.05, 0.035, 0.02), col * (0.8 + 0.5 * h), lit);
    float px = smoothstep(0.35, 1.2, fwidth(b));
    diffuseColor.rgb = vColor * mix(row, vec3(0.085, 0.065, 0.05), px);
  } else if (id == 8) {
    // Computer screens: an editor, a page or a wallpaper; some are asleep.
    vec2 u = vFuv; vec3 c = vec3(0.004, 0.005, 0.007);
    if (vSeed < 0.3) {
      c = vec3(0.012, 0.014, 0.02);
      vec2 g = vec2(u.x * 46.0, (1.0 - u.y) * 24.0); float line = floor(g.y);
      float ind = floor(fHash(line + vSeed * 9.0) * 4.0) * 2.0 + 5.0, len = ind + 5.0 + 24.0 * fHash(line * 2.3 + vSeed);
      float on = step(ind, g.x) * step(g.x, len) * step(0.3, fract(g.y)) * step(fract(g.y), 0.72) * step(0.22, fHash(line * 5.1)) * step(0.25, fHash(floor(g.x / 3.0) + line));
      c += on * mix(vec3(0.12, 0.35, 0.6), mix(vec3(0.55, 0.3, 0.12), vec3(0.4, 0.42, 0.4), step(0.6, fHash(floor(g.x / 5.0) + line * 3.0))), step(0.4, fHash(floor(g.x / 5.0) - line)));
      c = mix(c, vec3(0.03, 0.035, 0.05), step(u.x, 0.09)); c = mix(c, vec3(0.02, 0.12, 0.3), step(u.y, 0.045));
    } else if (vSeed < 0.55) {
      c = vec3(0.62, 0.64, 0.66);
      c = mix(c, vec3(0.04, 0.1, 0.24), step(0.86, u.y));
      float row = floor((u.y) * 26.0);
      c = mix(c, vec3(0.12), step(0.3, fract(u.y * 26.0)) * step(fract(u.y * 26.0), 0.65) * step(0.12, u.x) * step(u.x, 0.45 + 0.4 * fHash(row)) * step(u.y, 0.78) * 0.8);
      c = mix(c, vec3(0.2, 0.33, 0.45), step(0.68, u.x) * step(u.x, 0.9) * step(0.5, u.y) * step(u.y, 0.76));
    } else if (vSeed < 0.85) {
      c = mix(vec3(0.01, 0.05, 0.16), vec3(0.06, 0.26, 0.46), u.y) + vec3(0.1, 0.2, 0.26) * smoothstep(0.5, 0.0, length(u - vec2(0.62, 0.45)));
      c = mix(c, vec3(0.015, 0.02, 0.03), step(u.y, 0.055));
      vec2 ic = fract(u * vec2(14.0, 8.0)) - 0.5; c = mix(c, vec3(0.5, 0.5, 0.42), step(max(abs(ic.x), abs(ic.y)), 0.22) * step(u.x, 0.072) * step(0.4, u.y));
    }
    fGlow = c * 0.9;
  } else if (id == 9) {
    vec2 g = vFuv * vec2(19.0, 5.6), f = abs(fract(g) - 0.5);
    float key = smoothstep(0.47, 0.4, max(f.x, f.y)); float px = smoothstep(0.3, 0.8, max(fwidth(g.x), fwidth(g.y)));
    diffuseColor.rgb *= mix(mix(0.25, 1.5, key), 1.0, px);
  } else if (id == 10) {
    vec2 u = vFuv; float row = floor(u.y * 17.0), n = fHash(row + floor(vColor.r * 40.0) + floor(vColor.b * 90.0));
    float on = step(0.35, fract(u.y * 17.0)) * step(fract(u.y * 17.0), 0.7) * step(0.12, u.x) * step(u.x, 0.5 + 0.38 * n) * step(0.08, u.y) * step(u.y, 0.74);
    float head = step(0.8, u.y) * step(u.y, 0.91) * step(0.18, u.x) * step(u.x, 0.82);
    float px = smoothstep(0.35, 1.0, fwidth(u.y * 17.0));
    diffuseColor.rgb *= 1.0 - 0.62 * mix(on, 0.16, px) - 0.75 * head;
  } else if (id == 12) fGlow = diffuseColor.rgb * 2.2;
}`;

/** Mirrors take their picture from the environment map again; no extra render pass. */
const FRAGMENT_MIRROR = /* glsl */ `
#include <lights_fragment_maps>
#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV ) && defined( RE_IndirectSpecular )
if (int(vSurf.z * 255.0 + 0.5) == 14) {
  vec3 out3 = inverseTransformDirection(geometryNormal, viewMatrix);
  vec3 at3 = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz;
  // Ground edge: a 14 mm bevel bends the picture.
  vec2 e = abs(vFuv) - vec2(0.376, 0.416);
  vec2 bevel = step(vec2(0.0), e) * sign(vFuv) * 0.24;
  vec3 ray = fMirrorRay(at3, out3, inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix));
  ray = normalize(ray + normalize(vec3(out3.z, 0.0, -out3.x)) * bevel.x + vec3(0.0, bevel.y, 0.0));
  radiance = textureCubeUV(envMap, envMapRotation * ray, 0.0).rgb * envMapIntensity * 1.7;
}
#endif`;

export interface FurnitureMaterials {
  /** Index 0 solid, 1 leaves. */
  list: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  /** Share of the light that reaches the viewer's eye, 0..1. */
  seen: { value: number };
  dispose: () => void;
}

/** The two materials that draw all furniture; give rooms their own reflections with `envMap`. */
export function furnitureMaterials(
  envMap: THREE.Texture | null = null,
  seen: FurnitureMaterials['seen'] = { value: 1 },
): FurnitureMaterials {
  shared.uDetail.value ??= detailTexture();
  const make = (leaf: boolean) => {
    const m = new THREE.MeshStandardMaterial({
      name: leaf ? 'furniture-leaf' : 'furniture',
      vertexColors: true,
      envMap,
      side: leaf ? THREE.DoubleSide : THREE.FrontSide,
    });
    // Keep the shared sun and haze values of the default hook (atmosphere.ts).
    const base = THREE.Material.prototype.onBeforeCompile;
    m.onBeforeCompile = (s, renderer) => {
      base.call(m, s, renderer);
      Object.assign(s.uniforms, shared, {
        uSeen: seen,
        uPanel: roomUniforms.uPanel,
        uDayL: roomUniforms.uDayL,
      });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', VERTEX_HEAD)
        .replace('#include <color_vertex>', VERTEX_COLOR)
        .replace(
          '#include <beginnormal_vertex>',
          '#include <beginnormal_vertex>\nobjectNormal = fSpin(objectNormal);',
        )
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\ntransformed = fSpin(transformed);',
        );
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', FRAGMENT_HEAD)
        .replace('#include <color_fragment>', FRAGMENT_DETAIL)
        .replace(
          '#include <roughnessmap_fragment>',
          'float roughnessFactor = clamp(fRough, 0.03, 1.0);',
        )
        .replace(
          '#include <metalnessmap_fragment>',
          'float metalnessFactor = vSurf.y;',
        )
        .replace('#include <lights_fragment_maps>', FRAGMENT_MIRROR)
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\ntotalEmissiveRadiance += fGlow;',
        )
        .replace(
          '#include <opaque_fragment>',
          'outgoingLight = ((outgoingLight - totalEmissiveRadiance) * vRoom + totalEmissiveRadiance) * uSeen;\n#include <opaque_fragment>',
        );
    };
    m.customProgramCacheKey = () => 'furniture';
    return m;
  };
  const list: FurnitureMaterials['list'] = [make(false), make(true)];
  return { list, seen, dispose: () => list.forEach((m) => m.dispose()) };
}

/** Soft shadows on the floor end here, and fade before that (m). */
const SHADOW_REACH = 18;
/** So far the soft shade reaches past the thing itself (m). */
const SHADOW_RIM = 0.5;

function shadowMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'furniture-shadow',
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    vertexShader: `varying vec2 vP; varying vec2 vS; varying float vK;
      void main() { vec4 at = modelMatrix * instanceMatrix[3];
        vK = 1.0 - smoothstep(${SHADOW_REACH - 5}.0, ${SHADOW_REACH - 1}.0, distance(at.xz, cameraPosition.xz)); vP = position.xz * 2.0; vS = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[2].xyz));
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 vP; varying vec2 vS; varying float vK;
      void main() { vec2 e = (1.0 - abs(vP)) * vS * 0.5;
        // Dark right under it, and around it a soft wide shade: the light a table takes from the floor.
        vec2 k = smoothstep(vec2(${(SHADOW_RIM - 0.17).toFixed(2)}), vec2(${(SHADOW_RIM + 0.17).toFixed(2)}), e), w = smoothstep(vec2(0.0), vec2(${(SHADOW_RIM * 1.7).toFixed(2)}), e);
        float a = 1.0 - (1.0 - k.x * k.y * 0.46) * (1.0 - w.x * w.y * 0.26);
        gl_FragColor = vec4(0.03, 0.025, 0.02, a * vK); }`,
  });
}

// ---------------------------------------------------------------- drawing

/** Where the picture is taken from. */
export interface Viewpoint {
  x: number;
  y: number;
  z: number;
  /** Set when inside a block. */
  buildingId?: string | undefined;
  floorId?: string | undefined;
  spaceId?: string | undefined;
  /** "building:floor" of an open hall below that is seen from a gallery. */
  below?: string | undefined;
}
export interface RoomDoor {
  spaceId: string;
  x: number;
  z: number;
}

const OUTDOOR = 'outdoor';
/** What a gallery shows of the hall below it: where people sit. */
const BELOW = new Set<FurnitureKind>(['table_cafe', 'chair_cafe']);
/** Further away the floor hides it (m). */
const BELOW_FAR = 25;
/** Drawn before walls and floors: what a table hides of them is not worked out. */
const FURNITURE_ORDER = -3;
const LARGE = new Set<FurnitureKind>([
  'bookshelf',
  'counter_library',
  'reception',
  'counter_office',
  'counter_cafe',
  'counter_food',
  'counter_books',
  'desk_fastfood',
  'freezer_ice',
  'copier',
  'screen_wood',
  'stall_wood',
  'fridge',
  'cabinet_medical',
  'table_tennis',
  'plant_palm_box',
  'plant_palm_drum',
  'plant_palm_pot',
  'plant_pothos_drum',
  'plant_pothos_pot',
  'notice_board',
  'table_stage',
  'bench_park',
]);
/** No soft shadow: flat on the floor, or its own floor-to-wall box. */
const NO_SHADOW = new Set<FurnitureKind>([
  'mat_prayer',
  'bay_lines',
  'door_leaf',
  'cubicle',
  'stall_wood',
  'panel_office',
]);
const {
  near: NEAR,
  nearLarge: NEAR_LARGE,
  nearVehicle: NEAR_VEHICLE,
  far: FAR,
  farVehicle: FAR_VEHICLE,
  door: DOOR,
} = details.lod;

/** Hangs so high that the pane over a shut door shows it. */
const HIGH = new Set<FurnitureKind>(['fan_ceiling', 'projector', 'wall_clock']);
/** Seen through a door, the full model is only worth it close by (m). */
const NEAR_OTHER = 7;
/** Furniture of other floors and of the next block is drawn up to here (m). */
const OTHER_FLOOR = 28;
const nearOf = (kind: FurnitureKind) =>
  isVehicle(kind) ? NEAR_VEHICLE : LARGE.has(kind) ? NEAR_LARGE : NEAR;

/** What FurnitureField has to know about the rooms its pieces stand in (`roomsOf` in rooms-cull/places.ts). */
export interface RoomsOf {
  /** Number of the cell in `planFloor`, or -1. */
  cellOf(item: FurnitureItem): number;
  /** Lamp light and daylight at a piece of furniture, written to `out[at]` and `out[at + 1]`. */
  lightAt(
    item: FurnitureItem,
    cell: number,
    out: Float32Array,
    at: number,
  ): void;
}

interface Gap {
  kind: FurnitureKind;
  x: number;
  z: number;
}
const gaps = new Set<Gap>();
let gapChanges = 0;
/**
 * Leaves the piece of furniture at this place out of the picture while a
 * mini-game puts its own there. Returns the function that brings it back.
 */
export function takeAway(kind: FurnitureKind, x: number, z: number) {
  const gap = { kind, x, z };
  gaps.add(gap);
  gapChanges += 1;
  return () => {
    if (gaps.delete(gap)) gapChanges += 1;
  };
}
const isAway = ({ model, position: [x, , z] }: FurnitureItem) => {
  for (const g of gaps)
    if (g.kind === model && Math.hypot(g.x - x, g.z - z) < 0.3) return true;
  return false;
};

interface Pool {
  meshes: THREE.InstancedMesh[];
  matrix: THREE.InstancedBufferAttribute;
  color: THREE.InstancedBufferAttribute;
  /** Light of the room where it stands, and the distance of the change between the two models. */
  room: THREE.InstancedBufferAttribute;
  used: number;
  /** So many of them are drawn with the other model as well, while one goes over into the other. */
  twice: number;
  /** Radius of the model round its own origin, and the ball round all that is drawn of it. */
  reach: number;
  ball: THREE.Sphere;
}
/** So few far pieces are drawn with the full model when that is drawn anyway: a call less. */
const FEW = 4;

/**
 * Draws the furniture around the viewer: the floor they are on, their own room
 * in full, other rooms through nearby doorways. Instance lists are rebuilt a few
 * times per second at most, into buffers made once.
 */
export class FurnitureField {
  readonly group = new THREE.Group();
  private readonly pools = new Map<FurnitureKind, Record<Lod, Pool>>();
  private readonly scopes = new Map<
    string,
    {
      from: number;
      to: number;
      buildingId?: string;
      floorId?: string;
      lit: boolean;
    }
  >();
  /** Cell of its floor in which each piece stands, -1 = none. */
  private readonly cells: Int16Array;
  /** Lamp light and daylight there; filled when a floor is drawn first. */
  private readonly light: Float32Array;
  private readonly items: FurnitureItem[];
  private readonly matrices: Float32Array;
  private readonly colors: Float32Array;
  private readonly shadows: THREE.InstancedMesh;
  private readonly shadowMatrices: Float32Array;
  private readonly doors: Map<string, RoomDoor>;
  private readonly last = { x: NaN, y: NaN, z: NaN, key: '' };
  private readonly hidden = new Set<FurnitureKind>();
  private dirty = true;
  private gapChanges = 0;
  /** The update in which each item was drawn last, to answer `shows`. */
  private readonly drawnIn: Uint32Array;
  private readonly indexOf = new Map<FurnitureItem, number>();
  private updates = 1;
  /** For the report and tests: what was drawn last. */
  readonly stats = { calls: 0, triangles: 0, items: 0 };

  constructor(
    items: readonly FurnitureItem[],
    doors: readonly RoomDoor[],
    private readonly indoor: FurnitureMaterials,
    private readonly outdoor: FurnitureMaterials,
    private readonly rooms?: RoomsOf,
  ) {
    this.group.name = 'furniture';
    this.doors = new Map(doors.map((d) => [d.spaceId, d]));
    const scopeOf = (i: FurnitureItem) =>
      i.buildingId ? `${i.buildingId}:${i.floorId}` : OUTDOOR;
    this.items = items
      .filter((i) => !isVehicle(i.model) || models.has(i.model))
      .sort((a, b) => scopeOf(a).localeCompare(scopeOf(b)));
    const n = this.items.length;
    this.matrices = new Float32Array(n * 16);
    this.light = new Float32Array(n * 2);
    this.cells = new Int16Array(n).fill(-1);
    this.drawnIn = new Uint32Array(n);
    this.items.forEach((item, i) => this.indexOf.set(item, i));
    this.colors = new Float32Array(n * 3).fill(1);
    this.shadowMatrices = new Float32Array(n * 16);
    const m = new THREE.Matrix4(),
      c = new THREE.Color(),
      q = new THREE.Quaternion(),
      p = new THREE.Vector3(),
      s = new THREE.Vector3(1, 1, 1),
      up = new THREE.Vector3(0, 1, 0);
    const most = new Map<FurnitureKind, number>();
    let count = new Map<FurnitureKind, number>();
    this.items.forEach((item, i) => {
      const key = scopeOf(item);
      const scope = this.scopes.get(key);
      if (scope) scope.to = i + 1;
      else {
        this.scopes.set(key, {
          from: i,
          to: i + 1,
          lit: false,
          ...(item.buildingId && item.floorId
            ? { buildingId: item.buildingId, floorId: item.floorId }
            : {}),
        });
        count = new Map();
      }
      count.set(item.model, (count.get(item.model) ?? 0) + 1);
      most.set(
        item.model,
        Math.max(most.get(item.model) ?? 0, count.get(item.model)!),
      );
      q.setFromAxisAngle(up, item.yaw);
      m.compose(p.set(...item.position), q, s).toArray(this.matrices, i * 16);
      if (rooms && item.buildingId) this.cells[i] = rooms.cellOf(item);
      // A little lighter or darker each, so rows do not look copied.
      const tone =
        0.92 + 0.16 * (Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1);
      if (item.tint)
        c.set(item.tint)
          .multiplyScalar(tone)
          .toArray(this.colors, i * 3);
      const foot = footprints.get(item.model);
      if (foot && item.buildingId && !NO_SHADOW.has(item.model)) {
        const [cx, cz, w, d] = foot;
        const cos = Math.cos(item.yaw),
          sin = Math.sin(item.yaw);
        p.set(
          item.position[0] + cx * cos + cz * sin,
          item.position[1] + 0.022,
          item.position[2] - cx * sin + cz * cos,
        );
        m.compose(
          p,
          q,
          new THREE.Vector3(w + SHADOW_RIM * 2, 1, d + SHADOW_RIM * 2),
        ).toArray(this.shadowMatrices, i * 16);
      }
    });
    for (const [kind, max] of most) {
      const outside =
        kind === 'bench_park' || kind === 'rack_bike' || kind === 'mat_prayer';
      const material = outside ? this.outdoor : this.indoor;
      // Two floors or two buildings can be in view, hence the head room.
      this.pools.set(kind, {
        near: this.pool(kind, 'near', Math.min(max + 8, 220), material),
        far: this.pool(kind, 'far', max + Math.min(max, 160), material),
      });
    }
    this.shadows = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      shadowMaterial(),
      700,
    );
    this.shadows.name = 'furniture:shadows';
    this.shadows.frustumCulled = false;
    this.shadows.count = 0;
    this.group.add(this.shadows);
  }

  private pool(
    kind: FurnitureKind,
    lod: Lod,
    size: number,
    material: FurnitureMaterials,
  ): Pool {
    const matrix = new THREE.InstancedBufferAttribute(
        new Float32Array(size * 16),
        16,
      ),
      color = new THREE.InstancedBufferAttribute(new Float32Array(size * 3), 3),
      room = new THREE.InstancedBufferAttribute(new Float32Array(size * 3), 3);
    room.setUsage(THREE.DynamicDrawUsage);
    matrix.setUsage(THREE.DynamicDrawUsage);
    color.setUsage(THREE.DynamicDrawUsage);
    const outside = material === this.outdoor,
      ball = new THREE.Sphere();
    let reach = 0;
    const meshes = furnitureParts(kind, lod).map(
      ({ geometry: model, leaf }) => {
        // The model itself is used elsewhere too; this is the same one with a light for each piece.
        const geometry = new THREE.BufferGeometry();
        for (const [name, a] of Object.entries(model.attributes))
          geometry.setAttribute(name, a);
        geometry.setIndex(model.index);
        geometry.setAttribute('aRoom', room);
        const mesh = new THREE.InstancedMesh(
          geometry,
          material.list[leaf ? 1 : 0],
          0,
        );
        mesh.instanceMatrix = matrix;
        mesh.instanceColor = color;
        mesh.name = `furniture:${kind}:${lod}`;
        mesh.renderOrder = FURNITURE_ORDER;
        mesh.boundingSphere = ball; // kept by `update`
        geometry.computeBoundingSphere();
        const { center, radius } = geometry.boundingSphere!;
        reach = Math.max(reach, center.length() + radius);
        mesh.receiveShadow = true;
        mesh.castShadow = outside && kind !== 'mat_prayer';
        mesh.visible = false;
        this.group.add(mesh);
        return mesh;
      },
    );
    return { meshes, matrix, color, room, used: 0, twice: 0, reach, ball };
  }

  /** Round everything the pool draws, so that what is behind the viewer costs nothing. */
  private enclose({ matrix: { array: m }, used, reach, ball }: Pool): void {
    const low = [Infinity, Infinity, Infinity],
      high = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < used; i += 1)
      for (let k = 0; k < 3; k += 1) {
        const at = m[i * 16 + 12 + k]!;
        low[k] = Math.min(low[k]!, at);
        high[k] = Math.max(high[k]!, at);
      }
    ball.center.set(
      (low[0]! + high[0]!) / 2,
      (low[1]! + high[1]!) / 2,
      (low[2]! + high[2]!) / 2,
    );
    ball.radius =
      Math.hypot(high[0]! - low[0]!, high[1]! - low[1]!, high[2]! - low[2]!) /
        2 +
      reach;
  }

  /** Moves a few far pieces over to the full model, if that is drawn anyway. */
  private gather({ near, far }: Record<Lod, Pool>): void {
    if (
      !near.used ||
      !far.used ||
      far.used > FEW ||
      far.twice ||
      near.used + far.used > near.matrix.count
    )
      return;
    const { used } = far;
    for (const [to, from, size] of [
      [near.matrix.array, far.matrix.array, 16],
      [near.color.array, far.color.array, 3],
      [near.room.array, far.room.array, 3],
    ] as const)
      for (let k = 0; k < used * size; k += 1)
        to[near.used * size + k] = from[k]!;
    near.used += used;
    far.used = 0;
  }

  /** Leaves one kind out, e.g. while a mini-game brings its own table. */
  hide(kind: FurnitureKind, hide: boolean): void {
    if (this.hidden.has(kind) === hide) return;
    if (hide) this.hidden.add(kind);
    else this.hidden.delete(kind);
    this.dirty = true;
  }

  /** Is this very piece in the picture now? People do not sit on what is not there. */
  shows(item: FurnitureItem): boolean {
    const i = this.indexOf.get(item);
    return i !== undefined && this.drawnIn[i] === this.updates;
  }

  /** `turn`: the distance at which it changes from one model to the other, 0 = never. */
  private push(i: number, lod: Lod, turn = 0): boolean {
    const pool = this.pools.get(this.items[i]!.model)![lod];
    if (pool.used >= pool.matrix.count) return false;
    const m = pool.matrix.array,
      c = pool.color.array,
      r = pool.room.array,
      e = pool.used * 3;
    r[e] = this.light[i * 2]!;
    r[e + 1] = this.light[i * 2 + 1]!;
    r[e + 2] = lod === 'near' ? turn : -turn;
    if (turn) pool.twice += 1;
    for (let k = 0, a = pool.used * 16, b = i * 16; k < 16; k += 1)
      m[a + k] = this.matrices[b + k]!;
    for (let k = 0, a = pool.used * 3, b = i * 3; k < 3; k += 1)
      c[a + k] = this.colors[b + k]!;
    pool.used += 1;
    this.drawnIn[i] = this.updates;
    return true;
  }

  private scan(
    key: string,
    view: Viewpoint,
    indoors: boolean,
    below = false,
    /** Seen through a passage: only what stands in the corridor and right behind it. */
    beyond = false,
  ): void {
    const scope = this.scopes.get(key);
    if (!scope) return;
    this.lightUp(scope);
    for (let i = scope.from; i < scope.to; i += 1) {
      const item = this.items[i]!;
      if (this.hidden.has(item.model)) continue;
      if (gaps.size && isAway(item)) continue;
      const d = Math.hypot(
        item.position[0] - view.x,
        item.position[2] - view.z,
      );
      if (below) {
        // Tables and chairs of the hall under a gallery, all in the simple shape.
        if (item.open && BELOW.has(item.model) && d < BELOW_FAR)
          this.push(i, 'far');
        continue;
      }
      const own = item.spaceId === view.spaceId;
      const vehicle = isVehicle(item.model);
      let near = nearOf(item.model);
      if (key === OUTDOOR) {
        if (d > FAR) continue;
      } else if (own) {
        // Parking floors are long and open: cars and bay lines show to the end.
        if (d > (vehicle || item.model === 'bay_lines' ? FAR_VEHICLE : FAR))
          continue;
      } else if (item.open && indoors) {
        // A room without a front wall is seen from the whole hall.
        const far = vehicle || item.model === 'bay_lines' ? FAR_VEHICLE : FAR;
        if (d > (view.spaceId ? DOOR : far)) continue;
      } else if (item.spaceId) {
        // Another room: seen only through its doorway.
        const door = this.doors.get(item.spaceId);
        const reach = view.spaceId || beyond ? DOOR / 2 : DOOR;
        if (!door || Math.hypot(door.x - view.x, door.z - view.z) > reach)
          continue;
        near = Math.min(near, NEAR_OTHER);
      } else {
        // Hall or corridor, looked at from a room.
        if (d > (indoors && view.spaceId ? DOOR : FAR)) continue;
      }
      this.place(i, d, near);
    }
  }

  /** The same for somebody inside: what stands in the rooms that show from there, on every floor. */
  private scanSeen(view: Viewpoint, around: Around): void {
    for (const scope of this.scopes.values()) {
      const { buildingId, floorId } = scope;
      if (!buildingId || !floorId || !around.floorShows(buildingId, floorId))
        continue;
      this.lightUp(scope);
      const here = buildingId === view.buildingId && floorId === view.floorId;
      for (let i = scope.from; i < scope.to; i += 1) {
        const cell = this.cells[i]!;
        const item = this.items[i]!;
        if (
          cell >= 0 &&
          !around.shows(buildingId, floorId, cell, HIGH.has(item.model))
        )
          continue;
        if (this.hidden.has(item.model)) continue;
        if (gaps.size && isAway(item)) continue;
        const d = Math.hypot(
          item.position[0] - view.x,
          item.position[2] - view.z,
        );
        const long = isVehicle(item.model) || item.model === 'bay_lines';
        if (d > (!here ? OTHER_FLOOR : long ? FAR_VEHICLE : FAR)) continue;
        const near = nearOf(item.model);
        this.place(
          i,
          d,
          here && item.spaceId === view.spaceId
            ? near
            : Math.min(near, NEAR_OTHER),
        );
      }
    }
  }

  /** The full model near by, the simple one further away, both where one goes over into the other. */
  private place(i: number, d: number, near: number): void {
    // The list stays as it is for half a metre of walking, hence the spare.
    if (d > near + 0.6) this.push(i, 'far');
    else if (d < near - 1.6) {
      if (!this.push(i, 'near')) this.push(i, 'far');
    } else if (this.push(i, 'near', near)) this.push(i, 'far', near);
    else this.push(i, 'far');
    if (
      d >= SHADOW_REACH ||
      this.shadows.count >= this.shadows.instanceMatrix.count ||
      !this.shadowMatrices[i * 16 + 15]
    )
      return;
    const shade = this.shadows.instanceMatrix.array;
    for (let k = 0, a = this.shadows.count * 16, b = i * 16; k < 16; k += 1)
      shade[a + k] = this.shadowMatrices[b + k]!;
    this.shadows.count += 1;
  }

  /** Works out once how bright it is where each piece of a floor stands. */
  private lightUp(scope: { from: number; to: number; lit: boolean }): void {
    if (scope.lit) return;
    scope.lit = true;
    if (!this.rooms) return;
    for (let i = scope.from; i < scope.to; i += 1)
      if (this.cells[i]! >= 0)
        this.rooms.lightAt(this.items[i]!, this.cells[i]!, this.light, i * 2);
  }

  /** Call every frame; does nothing until the viewer has moved half a metre or changed room. */
  update(
    view: Viewpoint,
    nearby: readonly string[],
    through: readonly string[] = [],
    /** What shows from there; `changed` when other rooms do than at the last call. */
    around?: Around,
    changed = false,
  ): void {
    const key = view.buildingId
      ? `${view.buildingId}:${view.floorId}:${view.spaceId ?? ''}:${view.below ?? ''}:${through[0] ?? ''}`
      : nearby.join();
    const { last } = this;
    if (
      !this.dirty &&
      !changed &&
      this.gapChanges === gapChanges &&
      key === last.key &&
      Math.abs(view.x - last.x) +
        Math.abs(view.z - last.z) +
        Math.abs(view.y - last.y) <
        0.5
    )
      return;
    this.dirty = false;
    this.gapChanges = gapChanges;
    Object.assign(last, { x: view.x, y: view.y, z: view.z, key });
    for (const { near, far } of this.pools.values())
      near.used = far.used = near.twice = far.twice = 0;
    this.shadows.count = 0;
    this.updates += 1;
    if (view.buildingId && around?.own) this.scanSeen(view, around);
    else if (view.buildingId) {
      this.scan(`${view.buildingId}:${view.floorId}`, view, true);
      if (view.below) this.scan(view.below, view, true, true);
      for (const scope of through) this.scan(scope, view, true, false, true);
    } else {
      for (const scope of nearby) this.scan(scope, view, false);
      this.scan(OUTDOOR, view, false);
    }
    this.shadows.instanceMatrix.needsUpdate = true;
    this.shadows.visible = this.shadows.count > 0;
    const { stats } = this;
    stats.calls = this.shadows.visible ? 1 : 0;
    stats.triangles = this.shadows.count * 2;
    stats.items = 0;
    for (const lods of this.pools.values()) {
      this.gather(lods);
      for (const pool of [lods.near, lods.far]) {
        for (const mesh of pool.meshes) {
          mesh.count = pool.used;
          mesh.visible = pool.used > 0;
          if (!pool.used) continue;
          stats.calls += 1;
          stats.triangles += (mesh.geometry.index!.count / 3) * pool.used;
        }
        if (!pool.used) continue;
        this.enclose(pool);
        stats.items += pool.used;
        pool.matrix.clearUpdateRanges();
        pool.matrix.addUpdateRange(0, pool.used * 16);
        pool.matrix.needsUpdate = true;
        pool.color.clearUpdateRanges();
        pool.color.addUpdateRange(0, pool.used * 3);
        pool.color.needsUpdate = true;
        pool.room.clearUpdateRanges();
        pool.room.addUpdateRange(0, pool.used * 3);
        pool.room.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    this.shadows.geometry.dispose();
    (this.shadows.material as THREE.Material).dispose();
    this.group.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      o.geometry.dispose();
      o.dispose();
    });
  }
}

export interface DoorSpot {
  id: string;
  position: readonly [number, number, number];
  yaw: number;
  buildingId: string;
  floorId: string;
  spaceId?: string;
}

/** A plain box of a door leaf made in code, turned by `turn` round its middle. */
function leafBox(
  [x0, x1]: [number, number],
  [y0, y1]: [number, number],
  [z0, z1]: [number, number],
  tone: string,
  surf: readonly [number, number, (typeof DETAIL)[number]],
  turn = 0,
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  if (turn) g.rotateZ(turn);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const n = g.getAttribute('position').count,
    color = new THREE.Color(tone);
  const colors = new Float32Array(n * 3),
    look = new Uint8Array(n * 4);
  for (let i = 0; i < n; i += 1) {
    color.toArray(colors, i * 3);
    look.set([surf[0], surf[1], DETAIL.indexOf(surf[2]), 0], i * 4);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.setAttribute('surf', new THREE.BufferAttribute(look, 4, true));
  return g;
}

/** Carved wooden leaf: a lattice of diamonds above, two panels with a diamond in a raised frame below. Sized like `door_leaf`. */
function carvedLeaf(): THREE.BufferGeometry {
  const w = 0.69,
    h = 2.1,
    dark = '#4a2413',
    wood = '#7a4322',
    pale = '#96592f';
  const grain = [120, 0, 'grain'] as const;
  const parts = [
    leafBox([0.003, w], [0.008, h - 0.006], [-0.018, 0.018], dark, grain),
  ];
  for (const s of [-1, 1]) {
    const z = (d: number): [number, number] =>
      s > 0 ? [0.018, 0.018 + d] : [-0.018 - d, -0.018];
    const add = (
      x: [number, number],
      y: [number, number],
      d: number,
      tone: string,
      turn = 0,
    ) => parts.push(leafBox(x, y, z(d), tone, grain, turn));
    const frame = (
      [x0, x1]: [number, number],
      [y0, y1]: [number, number],
      t: number,
      d: number,
      tone: string,
    ) => {
      add([x0, x0 + t], [y0, y1], d, tone);
      add([x1 - t, x1], [y0, y1], d, tone);
      add([x0 + t, x1 - t], [y0, y0 + t], d, tone);
      add([x0 + t, x1 - t], [y1 - t, y1], d, tone);
    };
    frame([0.003, w], [0.008, h - 0.006], 0.085, 0.014, wood);
    add([0.088, w - 0.085], [0.56, 0.62], 0.014, wood);
    add([0.088, w - 0.085], [1.12, 1.18], 0.014, wood);
    const mid = 0.346;
    // Lattice: crossed bars, all inside the frame.
    for (let i = 0; i < 4; i += 1)
      for (const turn of [-1, 1])
        for (const x of [mid - 0.125, mid + 0.125]) {
          const y = 1.305 + i * 0.205;
          add(
            [x - 0.156, x + 0.156],
            [y - 0.011, y + 0.011],
            0.01,
            pale,
            turn * 0.68,
          );
        }
    for (const [y0, y1] of [
      [0.125, 0.53],
      [0.65, 1.09],
    ] as const) {
      frame([0.115, w - 0.112], [y0, y1], 0.022, 0.011, pale);
      const y = (y0 + y1) / 2;
      add([mid - 0.12, mid + 0.12], [y - 0.12, y + 0.12], 0.007, wood, 0.785);
      add([mid - 0.075, mid + 0.075], [y - 0.075, y + 0.075], 0.013, pale);
      add(
        [mid - 0.045, mid + 0.045],
        [y - 0.045, y + 0.045],
        0.019,
        wood,
        0.785,
      );
    }
    // Handle.
    const at = s * 0.05;
    parts.push(
      leafBox(
        [w - 0.052, w - 0.03],
        [0.86, 1.1],
        [at - 0.01, at + 0.01],
        '#b08a4a',
        [80, 255, 'brushed'],
      ),
    );
  }
  const all = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  return all;
}

type Span = [number, number];
/** One bar or handle of a glass leaf, black or brushed steel. */
function leafPart(
  [x0, x1]: Span,
  [y0, y1]: Span,
  [z0, z1]: Span,
  steel = false,
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate(
      (x0 + x1) / 2,
      (y0 + y1) / 2,
      (z0 + z1) / 2,
    ),
    n = g.getAttribute('position').count,
    color = new THREE.Color(steel ? '#b4b7ba' : '#17181a'),
    look = steel
      ? [80, 255, DETAIL.indexOf('brushed'), 0]
      : [110, 70, DETAIL.indexOf('none'), 0];
  const colors = new Float32Array(n * 3),
    surf = new Uint8Array(n * 4);
  for (let i = 0; i < n; i += 1) {
    color.toArray(colors, i * 3);
    surf.set(look, i * 4);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.setAttribute('surf', new THREE.BufferAttribute(surf, 4, true));
  return g;
}

/** Frosted sheet without a frame, same size and hinge as `glassLeaf`: steel shoes and a long upright handle on both sides. */
function frostedLeaf(): Record<'frame' | 'pane', THREE.BufferGeometry> {
  const w = 0.69,
    h = 2.1,
    t: Span = [-0.016, 0.016];
  const parts = [
    leafPart([0.003, w], [0.008, 0.075], t, true),
    leafPart([0.003, w], [h - 0.05, h - 0.006], t, true),
    ...[-1, 1].flatMap((s) => {
      const at = s * 0.06;
      return [
        leafPart(
          [w - 0.1, w - 0.072],
          [0.55, 1.65],
          [at - 0.014, at + 0.014],
          true,
        ),
        ...[0.7, 1.5].map((y) =>
          leafPart(
            [w - 0.095, w - 0.077],
            [y - 0.009, y + 0.009],
            s > 0 ? [0, at] : [at, 0],
            true,
          ),
        ),
      ];
    }),
  ];
  const frame = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  const pane = new THREE.PlaneGeometry(w - 0.006, h - 0.1).translate(
    w / 2,
    h / 2,
    0,
  );
  return { frame, pane };
}

/** Black-framed glass leaf, placed and sized like the model `door_leaf`: hinge at the origin, 0.69 x 2.1 m along +X. */
export function glassLeaf(
  w = 0.69,
  h = 2.1,
): Record<'frame' | 'pane', THREE.BufferGeometry> {
  const part = leafPart;
  const t: [number, number] = [-0.021, 0.021],
    across: [number, number] = [0.07, w - 0.07];
  const parts = [
    part([0.003, 0.07], [0.008, h - 0.006], t),
    part([w - 0.07, w], [0.008, h - 0.006], t),
    part(across, [0.008, 0.16], t),
    part(across, [0.96, 1.03], t),
    part(across, [h - 0.08, h - 0.006], t),
    ...[-1, 1].flatMap((s) => {
      const at = s * 0.058;
      return [
        // The long push handle lies straight across the leaf, on a post at each end.
        part([0.1, w - 0.1], [1.05, 1.08], [at - 0.014, at + 0.014], true),
        ...[0.13, w - 0.13].map((x) =>
          part(
            [x - 0.01, x + 0.01],
            [1.0, 1.06],
            s > 0 ? [0.02, at + 0.01] : [at - 0.01, -0.02],
            true,
          ),
        ),
      ];
    }),
  ];
  const frame = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  const pane = new THREE.PlaneGeometry(w - 0.14, h - 0.24).translate(
    w / 2,
    (h + 0.08) / 2,
    0,
  );
  return { frame, pane };
}

/** Double doors with swinging leaves, on the viewer's floor only. */
export class DoorField {
  readonly group = new THREE.Group();
  private readonly meshes: Record<Lod, THREE.InstancedMesh>;
  /** Doors in a glass front: frames and their see-through panes, by look. */
  private readonly glazed: Partial<
    Record<GlassLook, Record<'frame' | 'pane', THREE.InstancedMesh>>
  > = {};
  /** The carved doors of `carvedDoors` in data/details/interiors.json. */
  private readonly carved: THREE.InstancedMesh | undefined;
  private readonly carvedIds: ReadonlySet<string>;
  private readonly shown: DoorSpot[] = [];
  private readonly openness: Float32Array;
  private readonly last = { x: NaN, z: NaN, key: '' };
  private readonly a = new THREE.Matrix4();
  private readonly b = new THREE.Matrix4();

  constructor(
    private readonly doors: readonly DoorSpot[],
    private readonly width: number,
    height: number,
    material: FurnitureMaterials,
    /** Doors with glass leaves, by id. */
    private readonly glass: ReadonlyMap<string, GlassLook> = new Map(),
  ) {
    this.group.name = 'doors';
    this.openness = new Float32Array(doors.length).fill(-1);
    // The model is a 0.69 x 2.1 m leaf; fit it to the real opening.
    this.scale = new THREE.Matrix4().makeScale(
      (width / 2 - 0.004) / 0.69,
      height / 2.1,
      1,
    );
    const make = (lod: Lod) => {
      const mesh = new THREE.InstancedMesh(
        furnitureParts('door_leaf', lod)[0]!.geometry,
        material.list[0],
        120,
      );
      mesh.name = `doors:${lod}`;
      mesh.renderOrder = FURNITURE_ORDER;
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      return mesh;
    };
    this.meshes = { near: make('near'), far: make('far') };
    const solid = material.list[0];
    this.carvedIds = new Set(
      doors
        .filter(
          (d) =>
            d.spaceId &&
            ROOM_STYLES.carvedDoors[d.buildingId]?.space === d.spaceId,
        )
        .map((d) => d.id),
    );
    if (this.carvedIds.size) {
      const mesh = new THREE.InstancedMesh(
        carvedLeaf(),
        solid,
        this.carvedIds.size * 2,
      );
      mesh.name = 'doors:carved';
      mesh.count = 0;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.carved = mesh;
    }
    const add = (
      name: string,
      geometry: THREE.BufferGeometry,
      look: THREE.Material,
      count: number,
    ) => {
      const mesh = new THREE.InstancedMesh(geometry, look, count * 2);
      mesh.name = `doors:${name}`;
      mesh.count = 0;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      return mesh;
    };
    for (const look of ['clear', 'frosted'] as const) {
      const count = [...glass.values()].filter((l) => l === look).length;
      if (!count) continue;
      const { frame, pane } = look === 'clear' ? glassLeaf() : frostedLeaf();
      const meshes = {
        frame: add(`${look}-frame`, frame, solid, count),
        pane: add(
          `${look}-pane`,
          pane,
          new THREE.MeshStandardMaterial({
            name: `door-${look}`,
            color: look === 'clear' ? '#0c1112' : '#a3c6b6',
            roughness: look === 'clear' ? 0.06 : 0.45,
            transparent: true,
            opacity: look === 'clear' ? 0.3 : 0.94,
            depthWrite: false,
            side: THREE.DoubleSide,
            envMap: solid.envMap,
            envMapIntensity: solid.envMapIntensity,
          }),
          count,
        ),
      };
      // Reflections in the panes darken with the hall round them.
      meshes.pane.onBeforeRender = (_r, _s, _c, _g, own) => {
        (own as THREE.MeshStandardMaterial).envMapIntensity =
          solid.envMapIntensity * material.seen.value;
      };
      this.glazed[look] = meshes;
    }
  }
  private readonly scale: THREE.Matrix4;

  update(
    view: Viewpoint,
    nearby: readonly string[],
    openOf: (id: string) => number,
    through: readonly string[] = [],
    around?: Around,
    changed = false,
  ): void {
    const { last, shown } = this;
    const key = view.buildingId
      ? `${view.buildingId}:${view.floorId}:${through[0] ?? ''}`
      : nearby.join();
    let dirty = false;
    if (
      changed ||
      key !== last.key ||
      Math.abs(view.x - last.x) + Math.abs(view.z - last.z) > 1
    ) {
      Object.assign(last, { x: view.x, z: view.z, key });
      shown.length = 0;
      for (const d of this.doors) {
        const own =
          d.buildingId === view.buildingId && d.floorId === view.floorId;
        const here = view.buildingId
          ? own ||
            (around?.own
              ? around.floorShows(d.buildingId, d.floorId)
              : through.length > 0 &&
                through.includes(`${d.buildingId}:${d.floorId}`))
          : nearby.includes(`${d.buildingId}:${d.floorId}`);
        if (
          here &&
          shown.length < 60 &&
          Math.hypot(d.position[0] - view.x, d.position[2] - view.z) <
            (own || !around?.own ? FAR : OTHER_FLOOR)
        )
          shown.push(d);
      }
      dirty = true;
    }
    for (let i = 0; i < shown.length; i += 1) {
      const open = openOf(shown[i]!.id);
      if (this.openness[i] !== open) dirty = true;
      this.openness[i] = open;
    }
    if (!dirty) return;
    const { near, far } = this.meshes,
      { glazed, carved } = this;
    near.count = far.count = 0;
    if (carved) carved.count = 0;
    for (const g of [glazed.clear, glazed.frosted])
      if (g) g.frame.count = g.pane.count = 0;
    for (let i = 0; i < shown.length; i += 1) {
      const d = shown[i]!;
      const look = this.glass.get(d.id),
        own = look && glazed[look],
        pane = own?.pane;
      const mesh = own
        ? own.frame
        : carved && this.carvedIds.has(d.id)
          ? carved
          : Math.hypot(d.position[0] - view.x, d.position[2] - view.z) < 9
            ? near
            : far;
      for (const side of [-1, 1]) {
        // Frame, hinge at one side, swing into the room (+Z of the frame).
        this.a
          .makeRotationY(d.yaw)
          .setPosition(d.position[0], d.position[1], d.position[2]);
        this.a.multiply(this.b.makeTranslation((side * this.width) / 2, 0, 0));
        this.a.multiply(
          this.b.makeRotationY(
            (side * Math.PI * this.openness[i]!) / 2 + (side > 0 ? Math.PI : 0),
          ),
        );
        this.a.multiply(this.scale);
        mesh.setMatrixAt(mesh.count, this.a);
        mesh.count += 1;
        if (!pane) continue;
        pane.setMatrixAt(pane.count, this.a);
        pane.count += 1;
      }
    }
    for (const mesh of [
      near,
      far,
      carved,
      glazed.clear?.frame,
      glazed.clear?.pane,
      glazed.frosted?.frame,
      glazed.frosted?.pane,
    ]) {
      if (!mesh) continue;
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    this.meshes.near.dispose();
    this.meshes.far.dispose();
    this.carved?.geometry.dispose();
    this.carved?.dispose();
    for (const { frame, pane } of Object.values(this.glazed)) {
      for (const mesh of [frame, pane]) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
      // The frame shares the material of all furniture.
      (pane.material as THREE.Material).dispose();
    }
  }
}
