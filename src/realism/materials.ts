import * as THREE from 'three';
import { air, FAST_NOISE_GLSL } from './atmosphere';
import { facadeMaterial, roomsBehind } from './facade-materials';
import { FOOT_GLSL, FOOT_PARS } from './foot-shade';
import { GRAIN_M } from './grain';
import { LAWN_GLSL } from './lawn';
import { LEAVES_GLSL, litter, LITTER_GLSL } from './litter';
import { picture } from './pictures';
import { powered } from './power';

export const time = { value: 0 };

type Patch = (s: THREE.WebGLProgramParametersWithUniforms) => void;

/** Adds a world position varying plus custom fragment code to a standard material. */
export function patch(
  mat: THREE.MeshStandardMaterial,
  key: string,
  fn: Patch,
): void {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, air, { uTime: time });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvW = cameraPosition + mvPosition.xyz * mat3(viewMatrix);',
      );
    s.fragmentShader = s.fragmentShader.replace(
      '#include <common>',
      `#include <common>\nvarying vec3 vW; uniform float uTime;\n#ifndef USE_FOG\nuniform vec3 uSunDir;\n#endif\n${FAST_NOISE_GLSL}`,
    );
    fn(s);
  };
  mat.customProgramCacheKey = () => key;
}

const inject = (s: { fragmentShader: string }, chunk: string, code: string) => {
  s.fragmentShader = s.fragmentShader.replace(
    `#include <${chunk}>`,
    `#include <${chunk}>\n${code}`,
  );
};

/**
 * Grains, pits and specks of the last few metres before the eye (grain.ts), and gloss that is not
 * the same everywhere: ground is a little polished where feet pass. Must come before other looks.
 */
const fine =
  (wall: boolean): Patch =>
  (s) => {
    inject(s, 'common', 'uniform sampler2D uGrain;');
    inject(
      s,
      'map_fragment',
      `
    vec4 fGrain = texture2D(uGrain, ${wall ? 'vec2(vW.x * 0.76 + vW.z * 0.65, vW.y)' : 'vW.xz'} / ${GRAIN_M.toFixed(3)}) - 0.5;
    float fNear = smoothstep(9.0, 1.5, distance(vW, cameraPosition));
    fGrain *= fNear;
    diffuseColor.rgb *= 1.0 + fGrain.b * ${wall ? '0.7' : '0.85'};`,
    );
    inject(
      s,
      'roughnessmap_fragment',
      `roughnessFactor = clamp(roughnessFactor * ${wall ? '1.0' : 'mix(1.0, 0.72, smoothstep(0.42, 0.66, nValue(vW.xz * 0.45) * 0.7 + nValue(vW.xz * 2.3) * 0.3))'} + fGrain.a * 0.35, 0.05, 1.0);`,
    );
    s.fragmentShader = s.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      THREE.ShaderChunk.normal_fragment_maps.replace(
        'mapN.xy *= normalScale;',
        'mapN.xy = mapN.xy * normalScale + fGrain.xy * vec2(1.0, -1.0);',
      ),
    );
  };

/** Large-scale noise breaks up texture tiling; walls also get damp, dusty feet. */
const weather =
  (amount: number, wall: boolean): Patch =>
  (s) => {
    // Not written into the shader: materials that differ in nothing else share one.
    s.uniforms.uStains = { value: amount };
    inject(s, 'common', 'uniform float uStains;');
    inject(
      s,
      'map_fragment',
      `
    vec2 wUv = ${wall ? 'vec2(vW.x + vW.z, vW.y)' : 'vW.xz'};
    float wN = nFbm(wUv * 0.35) + 0.5 * nFbm(wUv * 1.9);
    diffuseColor.rgb *= 1.0 + (wN - 0.72) * uStains;
    ${
      wall
        ? `float damp = smoothstep(1.3, 0.0, vW.y + nFbm(vec2(wUv.x * 1.3, 3.0)) * 0.9);
    float streak = smoothstep(0.55, 0.8, nFbm(vec2(wUv.x * 3.1, vW.y * 0.16)));
    diffuseColor.rgb *= 1.0 - 0.3 * damp - 0.13 * streak;`
        : ''
    }`,
    );
  };

type Row = [
  set: string,
  tint: number,
  amount: number,
  wall: boolean,
  normal: number,
];
const SETS: Record<string, Row> = {
  brick: ['campus_brick', 0xffffff, 0.45, true, 1],
  brick_dark: ['campus_brick', 0xc4b4ac, 0.45, true, 1],
  plaster: ['white_plaster_02', 0xf6f3ec, 0.3, false, 0.6],
  marble: ['marble_01', 0xfaf6ee, 0.15, true, 0.4],
  grass: ['lawn', 0xffffff, 0, false, 0.8],
  soil: ['forrest_ground_01', 0xc8b098, 0.4, false, 1],
  stone: ['concrete_pavers_02', 0xe8dccb, 0.4, false, 0.8],
  paver: ['concrete_pavers_02', 0x9d9d99, 0.6, false, 1],
  path: ['herringbone', 0xeadac8, 0.35, false, 1],
  tile_path: ['path_tiles', 0xffffff, 0.35, false, 0.6],
  zigzag: ['zigzag_pavers', 0xfff0df, 0.22, false, 0.6],
  zigzag_red: ['zigzag_pavers', 0xf2bfae, 0.3, false, 0.6],
  bark: ['bark_brown_02', 0xffffff, 0.3, true, 1],
  deadwood: ['bark_brown_02', 0xffeedd, 0.35, false, 0.8],
  path_edge: ['brick_rows', 0xdcc6b4, 0.3, false, 0.8],
  path_blocks: ['path_blocks', 0xdcc6b4, 0.3, false, 0.9],
  cement: ['white_plaster_02', 0xb9b4aa, 0.5, true, 0.7],
  old_wall: ['white_plaster_02', 0xb3ada2, 0.45, true, 0.9],
  terrace: ['white_plaster_02', 0xffffff, 0.12, false, 0.12],
  concrete: ['white_plaster_02', 0xd1d7e3, 0.5, false, 0.7], // bluish tint: the plaster picture is yellow, the yard grey
  bare: ['forrest_ground_01', 0xe6d2b4, 0.3, false, 0.8],
  grass_dry: ['forrest_ground_01', 0xffffff, 0.35, false, 1],
  carpark: ['zigzag_pavers', 0xfff0df, 0.28, false, 0.6],
  clay: ['white_plaster_02', 0xe6d2b4, 0.4, false, 0.6],
  concrete_pale: ['white_plaster_02', 0xe6dcc9, 0.5, false, 0.7],
};

/** Extra looks on top of a texture set. `vMapUv` is in metres / tile, turned with the site. */
const EXTRA: Record<string, string> = {
  // The 2.5 m grey boundary wall: top courses of old brick gone black, faint dark runs down the pale plaster below them.
  old_wall: `
    float ol = vW.x * 0.75 + vW.z * 0.66, od = nFbm(vec2(ol * 4.0, vW.y * 0.5)), os = nFbm(vec2(ol * 0.7, vW.y * 1.1 + 4.0));
    vec2 ob = vec2(ol / 0.23, vW.y / 0.085); ob.x += 0.5 * mod(floor(ob.y), 2.0);
    vec2 oj = abs(fract(ob) - 0.5), ow = fwidth(ob) + 0.02;
    float joint = max(smoothstep(0.46 - ow.x, 0.47, oj.x), smoothstep(0.42 - ow.y, 0.45, oj.y));
    vec3 oc = mix(vec3(0.125, 0.098, 0.08) * (0.6 + 0.8 * nHash(floor(ob))), vec3(0.17, 0.155, 0.14), joint * 0.5);
    float top = smoothstep(1.72, 1.86, vW.y + (os - 0.5) * 0.5);
    diffuseColor.rgb *= 1.0 - 0.3 * smoothstep(0.42, 0.75, od) * smoothstep(0.5, 1.8, vW.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, oc, top);`,
  // Mown lawn (art/lawn.py): dry patches and trodden soil in the same places as the grass blades (plants-grass.ts).
  grass: `
    vec3 lawn = lawnState(vW.xz);
    diffuseColor.rgb *= mix(vec3(1.0), LAWN_DRY, lawn.x) * lawn.z;
    diffuseColor.rgb *= mix(vec3(1.0), LAWN_CLOVER, lawnClover(vW.xz) * (1.0 - lawn.x) * 0.8);
    diffuseColor.rgb = mix(diffuseColor.rgb, LAWN_SOIL * (0.7 + 0.6 * lawn.z * diffuseColor.g / 0.163), lawn.y);`,
  // Zigzag pavers like the road, greyer from dust and tyres, with oil spots where cars stand.
  carpark: `
    float co = nFbm(vW.xz * 1.15 + 31.0), cg = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
    diffuseColor.rgb = mix(diffuseColor.rgb, cg * vec3(1.13, 1.0, 0.84), 0.5) * (0.92 + 0.26 * nFbm(vW.xz * 0.17 + 5.0));
    diffuseColor.rgb *= 1.0 - 0.3 * smoothstep(0.66, 0.82, co);`,
  // Swept yard concrete: casting joints every 3 m and soft stains.
  concrete_pale: `
    vec2 pj = 0.5 - abs(fract(vMapUv) - 0.5);
    diffuseColor.rgb *= mix(0.74, 1.0, smoothstep(0.0012, 0.0045, min(pj.x, pj.y)));
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.8, 0.78, 0.75), smoothstep(0.5, 0.75, nFbm(vW.xz * 0.7 + 3.0)));`,
  // Sports ground: grass in lush and straw-coloured patches, trodden earth between; the blades (plants-grass.ts) know the same places.
  grass_dry: `
    vec3 field = fieldState(vW.xz);
    vec3 fGrass = texture2D(uLawn, mat2(0.8, -0.6, 0.6, 0.8) * vW.xz / 2.3).rgb * mix(vec3(1.0), LAWN_DRY, field.x) * field.z;
    float fSoil = dot(diffuseColor.rgb, vec3(0.32, 0.5, 0.18));
    diffuseColor.rgb = mix(fGrass, LAWN_SOIL * (0.55 + 1.6 * fSoil), field.y);`,
  // Large cream, beige and tan marble tiles (0.62 m, every other row shifted) with thin joints.
  terrace: `
    vec2 tt = vMapUv / 0.62; float tw = max(fwidth(tt.x), fwidth(tt.y)); tt.x += 0.5 * mod(floor(tt.y), 2.0);
    float th = nHash(floor(tt) + 0.5), tv = nHash(floor(tt) + 9.5); vec2 te = 0.5 - abs(fract(tt) - 0.5);
    vec3 tc = mix(vec3(0.62, 0.49, 0.36), vec3(0.82, 0.70, 0.53), smoothstep(0.05, 0.6, th));
    tc = mix(tc, vec3(0.58, 0.41, 0.23), step(0.93, th));
    // Veins: thin dark ridges of warped noise, different in every tile.
    vec2 tp = vMapUv * 2.4 + tv * 37.0;
    float ridge = abs(nFbm(tp + nFbm(tp * 0.7) * 1.8) - 0.5);
    float fine = abs(nFbm(tp * 2.7 + 5.0) - 0.5);
    tc *= 1.0 - vec3(0.12, 0.15, 0.19) * smoothstep(0.014, 0.0, ridge) * step(0.45, tv) - vec3(0.07, 0.09, 0.11) * smoothstep(0.16, 0.0, ridge) - 0.07 * smoothstep(0.02, 0.0, fine);
    tc *= 0.93 + 0.14 * nFbm(vMapUv * 7.0);
    diffuseColor.rgb = tc * mix(1.0, mix(0.6, 1.0, smoothstep(0.002, 0.009 + tw, min(te.x, te.y))), smoothstep(0.35, 0.05, tw));`,
  // Sand to salmon-pink square tiles laid diagonally with thin pale joints, on the lattice of the texture's bump map; no tile repeats.
  tile_path: `
    vec2 pt = vec2(vMapUv.x + vMapUv.y, vMapUv.x - vMapUv.y) * 5.0;
    vec2 pi = floor(pt), pe = 0.5 - abs(fract(pt) - 0.5); float ph = nHash(pi + 0.5), pk = nHash(pi + 7.5);
    vec3 pc = mix(vec3(0.45, 0.285, 0.155), vec3(0.55, 0.375, 0.215), ph);
    pc = mix(pc, vec3(0.39, 0.24, 0.13), smoothstep(0.72, 1.0, pk) * 0.8);
    pc *= 0.84 + 0.3 * nFbm(vW.xz * 5.0) + 0.05 * (nHash(floor(vW.xz * 130.0)) - 0.5);
    float pw = max(fwidth(pt.x), fwidth(pt.y));
    diffuseColor.rgb = pc * mix(1.0, mix(1.1, 1.0, smoothstep(0.006, 0.022 + pw, min(pe.x, pe.y))), smoothstep(0.5, 0.06, pw));`,
  // The brick of the garden behind Gate-5: a dusty pink, paler where feet pass.
  path_blocks: `
    float pb = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
    diffuseColor.rgb = mix(diffuseColor.rgb, pb * vec3(1.24, 1.0, 0.74), 0.8) * (1.5 + 0.22 * nFbm(vW.xz * 0.8 + 3.0));`,
  // The straight row at the edge of paths and kerbs: a touch redder than the path.
  path_edge: `
    float pe2 = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
    diffuseColor.rgb = mix(diffuseColor.rgb, pe2 * vec3(1.32, 0.98, 0.76), 0.6) * 1.26;`,
  // The shortcut to the open cafe: grey-beige, darker in the damp shade.
  path: `
    float pg = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
    diffuseColor.rgb = mix(diffuseColor.rgb, pg * vec3(1.23, 1.06, 0.81), 0.8) * (1.05 + 0.35 * nFbm(vW.xz * 0.6 + 9.0));`,
  // Old poured concrete, pale and swept: panel joints every 3 m, soft stains and pale worn spots.
  concrete: `
    vec2 cj = 0.5 - abs(fract(vMapUv) - 0.5);
    diffuseColor.rgb *= mix(0.72, 1.0, smoothstep(0.0015, 0.005, min(cj.x, cj.y)));
    float cs = nFbm(vW.xz * 0.9 + 7.0);
    diffuseColor.rgb *= mix(vec3(1.05, 1.04, 1.02), vec3(0.85, 0.84, 0.83), smoothstep(0.5, 0.78, cs));`,
  // Worn patch in a lawn: uv is the offset from its centre in radii, the rim is ragged. Dusty grey-brown like LAWN_SOIL.
  // The glTF export writes v as 1 - v, so the centre arrives here as (0, 1).
  bare: `
    float be = length(vec2(vMapUv.x, 1.0 - vMapUv.y)) + (nFbm(vW.xz * 2.3) - 0.5) * 1.3 + (nHash(floor(vW.xz * 70.0)) - 0.5) * 0.35;
    if (be > 0.72) discard;
    vec3 bt = texture2D(map, vW.xz / 2.5).rgb * diffuse;
    diffuseColor.rgb = mix(bt, dot(bt, vec3(0.3, 0.55, 0.15)) * vec3(1.23, 0.97, 0.66), 0.8) * (0.85 + 0.35 * nFbm(vW.xz * 3.0));`,
};

/** Brightens sets whose photos were shot darker than the campus surfaces. */
const GAIN: Record<string, number> = {
  concrete: 2.2,
  bare: 1.7,
  paving: 2.3,
  plaster: 1.5,
  stone: 1.5,
  paver: 1.2,
  clay: 1.6,
  concrete_pale: 1.45,
  cement: 1.6,
  old_wall: 1.9,
  deadwood: 3,
  zigzag_red: 1.15,
};

const TILES: Record<
  string,
  { size: number; mean: [number, number, number]; code: string }
> = {
  // Grey-blue star mosaic with brick-red dots, on the portal side panels.
  mosaic: {
    size: 0.16,
    mean: [0.19, 0.2, 0.25],
    code: `
    float star = max(abs(c.x) + abs(c.y), max(abs(c.x), abs(c.y)) * 1.35);
    col = mix(vec3(0.42, 0.13, 0.08), vec3(0.24, 0.29, 0.38), smoothstep(0.15, 0.19, star));
    col = mix(col, vec3(0.1, 0.12, 0.2), smoothstep(0.42, 0.47, star));`,
  },
  // Turquoise and cream checker in the arch corners.
  tile_check: {
    size: 0.17,
    mean: [0.24, 0.42, 0.42],
    code: `
    float k = mod(id.x + id.y, 2.0);
    col = mix(vec3(0.03, 0.3, 0.36), vec3(0.55, 0.62, 0.52), k * step(0.12, length(c)));`,
  },
  // Cobalt border with small white and light-blue flowers.
  tile_cobalt: {
    size: 0.2,
    mean: [0.05, 0.11, 0.36],
    code: `
    float an = atan(c.y, c.x); float petal = length(c) / (0.27 + 0.11 * cos(an * 4.0));
    col = mix(vec3(0.24, 0.42, 0.66), vec3(0.015, 0.05, 0.3), smoothstep(0.85, 1.0, petal));
    col = mix(vec3(0.7, 0.72, 0.7), col, smoothstep(0.06, 0.09, length(c)));`,
  },
};

/** Wire patterns: cell size and wire width in metres, colour, turned by 45 degrees or not. */
const WIRE: Record<
  string,
  [cell: number, wire: number, color: number, turned: boolean]
> = {
  fence: [0.052, 0.0042, 0xa3a7aa, true],
  goal_net: [0.11, 0.006, 0xe4e4de, false],
};

/** Chain-link or net on a plain quad. Each wire is box-filtered over the pixel, so far away it melts into an even veil. */
function wireMaterial(
  name: string,
  [cell, wire, color, turned]: (typeof WIRE)[string],
): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    name,
    color,
    roughness: 0.5,
    metalness: turned ? 0.55 : 0,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  m.forceSinglePass = true;
  // The clear 1 px map plus alphaTest only matter in the shadow pass: no solid shadow from the quad.
  m.map = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  m.map.needsUpdate = true;
  m.alphaTest = 0.004;
  m.defines = { ...m.defines, USE_UV: '' };
  patch(m, `wire-${name}`, (s) => {
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
      float wireCover(float x, float w) {
        float f = max(fwidth(x), 1e-4), a = x - 0.5 * f, b = x + 0.5 * f;
        return clamp((floor(b) * w + min(fract(b), w) - floor(a) * w - min(fract(a), w)) / f, 0.0, 1.0);
      }`,
      )
      .replace(
        '#include <map_fragment>',
        `
      vec2 wp = ${turned ? 'vec2(vUv.x + vUv.y, vUv.x - vUv.y) * 0.7071' : 'vUv'} / ${cell.toFixed(4)};
      float wa = wireCover(wp.x, ${(wire / cell).toFixed(4)}), wb = wireCover(wp.y, ${(wire / cell).toFixed(4)});
      diffuseColor.a = 1.0 - (1.0 - wa) * (1.0 - wb);`,
      );
  });
  return m;
}

/** One plain colour each: colour, roughness, metalness. */
const FLAT: Record<string, [number, number, number]> = {
  turf_light: [0x9bb53a, 0.95, 0],
  turf_dark: [0x4a6b40, 0.95, 0],
  solar: [0xb9bec2, 0.35, 0.3],
  blue: [0x1b4fb0, 0.5, 0],
  maroon: [0x6e2028, 0.6, 0],
  window: [0x5c4a36, 0.4, 0.45],
  sign: [0x14145c, 0.35, 0],
  white: [0xe9e8e2, 0.5, 0],
  bench: [0x2f6a5e, 0.55, 0],
  dome: [0xeeece4, 0.6, 0],
  stone_dark: [0x2e2b28, 0.5, 0],
  terracotta: [0xb4603f, 0.8, 0],
  court: [0x1d4a38, 0.5, 0],
  line: [0xecebe4, 0.6, 0],
  metal: [0x8c8f92, 0.4, 0.8],
  rust: [0x7d4a30, 0.8, 0.3],
  cream: [0xeae2cf, 0.7, 0],
  canopy: [0x24664f, 0.6, 0],
  cloth: [0xe4dccb, 0.9, 0],
  yellow: [0xd9a514, 0.6, 0],
  galv: [0xb6babc, 0.5, 0.35],
  pipe_teal: [0x2f8f8a, 0.55, 0.1],
  net_green: [0x27a552, 0.7, 0],
  net_orange: [0xd98a3a, 0.8, 0],
  rubber: [0x17171a, 0.85, 0],
  asphalt: [0x5a5a5c, 0.95, 0],
  wood: [0x6e4a32, 0.5, 0],
  net: [0xe6e6e2, 0.8, 0],
  line_red: [0xb03c36, 0.6, 0],
};

/** The material of a plain colour, of black cast iron (lamp posts, gates) and of paint coloured by the mesh itself. */
export function plainLook(
  name: string,
): THREE.MeshStandardMaterial | undefined {
  if (name === 'paint')
    return new THREE.MeshStandardMaterial({
      name,
      vertexColors: true,
      roughness: 0.62,
    });
  const look = name === 'iron' ? ([0x101011, 0.34, 0.35] as const) : FLAT[name];
  if (!look) return undefined;
  const [color, roughness, metalness] = look;
  return new THREE.MeshStandardMaterial({ name, color, roughness, metalness });
}

const SOFT = /^(grass|grass_dry|soil|bare)$/;
/** Ground on which fallen leaves lie (litter.ts). */
const STREWN =
  /^(grass|grass_dry|soil|bare|path|path_blocks|path_edge|tile_path|concrete|concrete_pale|carpark|zigzag|zigzag_red|paver|stone)$/;

/** `stains`: strength of the large light and dark patches, when it differs from the row in SETS. */
export function worldMaterial(
  name: string,
  aniso: number,
  stains?: number,
): THREE.MeshStandardMaterial {
  const wire = WIRE[name];
  if (wire) return wireMaterial(name, wire);
  if (name === 'turf_light' || name === 'turf_dark') {
    // Artificial grass: short shiny plastic blades with dark gaps, sand in the pile, faint seams from the rolls.
    const m = new THREE.MeshStandardMaterial({
      name,
      color: name === 'turf_light' ? 0x869b35 : 0x46583c,
      roughness: 0.62,
      envMapIntensity: 0.6,
      normalMap: picture('lawn', 'n', aniso),
      normalScale: new THREE.Vector2(0.9, 0.9),
    });
    m.defines = { ...m.defines, SOFT_GROUND: '' };
    patch(m, 'turf', (s) => {
      // The blades of the lawn picture, at 40 % of their size; their own colour is taken out.
      s.uniforms.uLawn = { value: picture('lawn', 'c', aniso) };
      inject(s, 'common', 'uniform sampler2D uLawn;');
      inject(
        s,
        'map_fragment',
        `
      vec2 tAt = vW.xz / 1.2;
      vec3 tBlade = texture2D(uLawn, tAt).rgb / vec3(0.118, 0.163, 0.036);
      float tPile = dot(tBlade, vec3(0.3, 0.6, 0.1)), tn = nFbm(vW.xz * 5.0), tw = nFbm(vW.xz * 0.6 + 9.0);
      // Which way the pile lies changes in soft patches where people run.
      float tLie = nValue(vW.xz * 1.7 + 3.0);
      diffuseColor.rgb *= mix(1.0, tPile, 0.85) * (1.0 + (tn - 0.47) * 0.32 + (tw - 0.47) * 0.4 + (tLie - 0.5) * 0.12);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * tBlade / max(tPile, 0.05), 0.3);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.40, 0.24), smoothstep(0.56, 0.8, tw) * 0.13);`,
      );
      s.fragmentShader = s.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        THREE.ShaderChunk.normal_fragment_maps.replace(
          'texture2D( normalMap, vNormalMapUv )',
          'texture2D( normalMap, tAt )',
        ),
      );
      inject(
        s,
        'lights_fragment_end',
        'reflectedLight.directSpecular *= 0.3;\nreflectedLight.indirectSpecular *= 0.3;',
      );
    });
    return m;
  }
  const row = SETS[name];
  if (row) {
    const [set, tint, usual, wall, n] = row,
      amount = stains ?? usual;
    const m = new THREE.MeshStandardMaterial({
      name,
      map: picture(set, 'c', aniso),
      normalMap: picture(set, 'n', aniso),
      roughnessMap: picture(set, 'm', aniso),
      color: new THREE.Color(tint).multiplyScalar(GAIN[name] ?? 1),
      normalScale: new THREE.Vector2(n, n),
    });
    m.aoMap = m.roughnessMap;
    const extra = EXTRA[name];
    // Loose ground drinks the water: no puddles there (wet.ts).
    if (SOFT.test(name)) m.defines = { ...m.defines, SOFT_GROUND: '' };
    // Grass all over: bumps of the lawn picture, no gloss and shade of single twigs.
    if (name === 'grass_dry')
      Object.assign(m, {
        normalMap: picture('lawn', 'n', aniso),
        roughnessMap: null,
        aoMap: null,
        roughness: 0.92,
      });
    if (name === 'terrace')
      Object.assign(m, {
        roughnessMap: null,
        aoMap: null,
        roughness: 0.55,
        envMapIntensity: 0.55,
      });
    // The driver builds each shader for half a second: what looks alike is built once.
    const strewn = STREWN.test(name);
    const kind = extra
      ? name
      : !amount
        ? 'even'
        : wall
          ? 'wall'
          : strewn
            ? `strewn${SOFT.test(name) ? '-soft' : ''}`
            : 'ground';
    patch(m, `w-${kind}`, (s) => {
      if (name === 'grass' || name === 'grass_dry') {
        inject(s, 'packing', LAWN_GLSL);
        if (name === 'grass_dry') {
          s.uniforms.uLawn = { value: picture('lawn', 'c', aniso) };
          inject(s, 'common', 'uniform sampler2D uLawn;');
        }
        // A lawn does not mirror the sky at low angles as a flat floor would; same as the blades.
        inject(
          s,
          'lights_fragment_end',
          'reflectedLight.directSpecular *= 0.1;\nreflectedLight.indirectSpecular *= 0.15;',
        );
      }
      if (strewn) {
        Object.assign(s.uniforms, litter);
        // The lawns bring `litterAt` themselves.
        inject(
          s,
          'packing',
          name === 'grass' || name === 'grass_dry'
            ? LEAVES_GLSL
            : LITTER_GLSL + LEAVES_GLSL,
        );
        inject(
          s,
          'map_fragment',
          'diffuseColor.rgb = strewn(diffuseColor.rgb, vW.xz, litterAt(vW.xz).x);',
        );
      }
      // Injected first, it stands last: the looks below set the colour, this one varies it.
      if (!SOFT.test(name)) fine(wall)(s);
      if (extra) inject(s, 'map_fragment', extra);
      if (amount) weather(amount, wall)(s);
      if (!wall && kind !== 'even') {
        inject(s, 'common', FOOT_PARS);
        inject(s, 'map_fragment', FOOT_GLSL);
      }
    });
    return m;
  }
  if (name === 'edging') {
    // Red bricks standing side by side along path borders: u runs across (0..1), v along in metres.
    const m = new THREE.MeshStandardMaterial({
      name,
      color: 0x93452f,
      roughness: 0.9,
    });
    m.defines = { ...m.defines, USE_UV: '' };
    patch(m, 'edging', (s) =>
      inject(
        s,
        'map_fragment',
        `
      float ev = vUv.y / 0.078, eh = nHash(vec2(floor(ev), floor(vUv.x + 5.0))), ew = fwidth(ev);
      vec3 ec = diffuseColor.rgb * mix(0.72, 1.22, eh) * mix(vec3(0.95, 0.9, 1.0), vec3(1.1, 1.0, 0.86), nHash(vec2(floor(ev), 3.0)));
      ec *= 0.8 + 0.5 * nFbm(vW.xz * 9.0);
      float ej = min(0.5 - abs(fract(ev) - 0.5), (0.5 - abs(fract(vUv.x) - 0.5)) * 3.2);
      ec = mix(vec3(0.2, 0.15, 0.12), ec, smoothstep(0.03, 0.12, ej));
      // Average colour once a brick is thinner than a pixel.
      diffuseColor.rgb = mix(ec, diffuseColor.rgb * 0.84, smoothstep(0.35, 1.0, ew)) * (0.8 + 0.4 * nFbm(vW.xz * 0.7));
      // u above 50 marks old bands in the yard: walked flat, dusty and pale.
      diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(0.6, 0.3, 0.1)) * vec3(1.6, 1.4, 1.22), step(50.0, vUv.x) * (0.6 + 0.3 * nFbm(vW.xz * 1.7)));`,
      ),
    );
    return m;
  }
  if (name === 'court_green' || name === 'court_blue') {
    // Sun-bleached court paint, rubbed through to the concrete where people play.
    const m = new THREE.MeshStandardMaterial({
      name,
      color: name === 'court_green' ? 0x2f6a68 : 0x3f78c4,
      roughness: 0.82,
    });
    patch(m, 'court-paint', (s) =>
      inject(
        s,
        'map_fragment',
        `
      float cw = nFbm(vW.xz * 0.8), cf = nFbm(vW.xz * 6.0 + 3.0), cg = nHash(floor(vW.xz * 60.0));
      diffuseColor.rgb *= 0.72 + 0.5 * cw + 0.12 * (cg - 0.5);
      float rub = smoothstep(0.5, 0.95, cw * 0.72 + cf * 0.42 + 0.08 * cg);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.28, 0.24) * (0.8 + 0.4 * cf), rub * 0.75);`,
      ),
    );
    return m;
  }
  if (name === 'signs') {
    const map = picture('cafe-signs', 'c', aniso);
    map.flipY = false; // real picture, glTF UVs
    return new THREE.MeshStandardMaterial({ name, map, roughness: 0.55 });
  }
  const facade = facadeMaterial(name, {
    patch,
    brick: () => worldMaterial('brick', aniso, 0.18),
  });
  if (facade) return facade;
  if (name === 'glass') {
    const m = new THREE.MeshStandardMaterial({
      name,
      color: 0x0b1114,
      roughness: 0.06,
      metalness: 0.55,
      envMapIntensity: 1.5,
    });
    // Behind some of these panes somebody works late as well.
    patch(m, 'glass-late', (s) => {
      roomsBehind(s, 0.58);
      powered(s);
    });
    return m;
  }
  if (name === 'lamp') {
    const m = new THREE.MeshStandardMaterial({
      name,
      color: 0xffe0b0,
      emissive: 0xffb060,
      emissiveIntensity: 1.6,
    });
    patch(m, 'powered', powered);
    return m;
  }
  if (name === 'plain') {
    // All plain colours of a part in one mesh (plain.ts): its corners say how rough and metallic.
    const m = new THREE.MeshStandardMaterial({ name, vertexColors: true });
    patch(m, 'plain', (s) => {
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute vec4 surface; varying vec2 vSurface;',
        )
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvSurface = surface.xy;',
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec2 vSurface;',
        )
        .replace(
          '#include <roughnessmap_fragment>',
          'float roughnessFactor = vSurface.x;',
        )
        .replace(
          '#include <metalnessmap_fragment>',
          'float metalnessFactor = vSurface.y;',
        );
    });
    return m;
  }
  if (name === 'tile_band') {
    // Glazed turquoise tiles with a raised cross-and-diamond pattern.
    const m = new THREE.MeshStandardMaterial({
      name,
      color: 0x2aa3bd,
      roughness: 0.28,
    });
    patch(m, 'band', (s) =>
      inject(
        s,
        'map_fragment',
        `
      vec2 b = abs(fract(vec2(vW.x * 0.95 + vW.z * 0.32, vW.y) / 0.22) - 0.5);
      float line = min(abs(b.x - b.y), abs(b.x + b.y - 0.42)) * 1.4;
      float rimT = 0.5 - max(b.x, b.y);
      diffuseColor.rgb *= mix(1.25, 0.32, smoothstep(0.045, 0.09, line)) ;
      diffuseColor.rgb = mix(vec3(0.03, 0.16, 0.22), diffuseColor.rgb, smoothstep(0.01, 0.035, rimT));`,
      ),
    );
    return m;
  }
  const tiles = TILES[name];
  if (tiles) {
    // Glazed wall tiles: `a` runs along the wall, `b` up it, both counted in tiles.
    const m = new THREE.MeshStandardMaterial({ name, roughness: 0.3 });
    patch(m, `tiles-${name}`, (s) =>
      inject(
        s,
        'map_fragment',
        `
      vec2 t = vec2(vW.x * 0.95 + vW.z * 0.32, vW.y) / ${tiles.size.toFixed(3)};
      vec2 c = fract(t) - 0.5; vec2 id = floor(t); vec3 col;
      ${tiles.code}
      col = mix(vec3(0.35, 0.36, 0.36), col, smoothstep(0.0, 0.04, 0.5 - max(abs(c.x), abs(c.y))));
      // Far away the pattern is smaller than a pixel: fade to its average colour.
      diffuseColor.rgb = mix(col, vec3(${tiles.mean.join(',')}), smoothstep(0.25, 0.9, max(fwidth(t.x), fwidth(t.y))));`,
      ),
    );
    return m;
  }
  const plain = plainLook(name);
  if (plain) return plain;
  if (name === 'tile_blue' || name === 'pool_floor') {
    const m = new THREE.MeshStandardMaterial({
      name,
      color: name === 'tile_blue' ? 0x1f5fd0 : 0x86a4ea,
      roughness: 0.25,
    });
    // Tiles with grout, lit by moving water caustics.
    patch(m, 'tile', (s) =>
      inject(
        s,
        'map_fragment',
        `
      vec2 g = abs(fract(vW.xz / 0.12) - 0.5);
      diffuseColor.rgb *= mix(0.75, 1.15, nHash(floor(vW.xz / 0.12)));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.62, 0.62), smoothstep(0.45, 0.48, max(g.x, g.y)));
      vec2 cp = vW.xz * 2.6; float cv = 0.0;
      for (int i = 0; i < 3; i++) { float fi = float(i);
        cp += vec2(sin(cp.y * 1.3 + uTime * (0.9 + fi * 0.2)), cos(cp.x * 1.2 - uTime * (0.8 + fi * 0.15))) * 0.6;
        cv += pow(1.0 - abs(sin(cp.x + fi) * cos(cp.y - fi)), 7.0); }
      diffuseColor.rgb *= 1.0 + cv * vec3(0.9, 1.1, 1.0);`,
      ),
    );
    return m;
  }
  return new THREE.MeshStandardMaterial({
    name,
    color: 0x15110f,
    roughness: 0.45,
    metalness: 0.4,
  });
}

const sun = 'normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz)';

/** Leaves: glow when lit from behind, and sway in the wind. */
export function leafMaterial(
  map: THREE.Texture,
  color: number,
  sway: number,
): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    map,
    color,
    alphaTest: 0.4,
    side: THREE.DoubleSide,
    roughness: 0.62,
    envMapIntensity: 0.6,
  });
  patch(m, `leaf${sway}`, (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        { vec3 o = vec3(0.0);
          #ifdef USE_INSTANCING
            o = instanceMatrix[3].xyz;
          #endif
          float w = uTime * 1.3 + o.x * 0.6 + o.z * 0.4 + position.x * 0.8 + position.y * 0.5;
          transformed += vec3(sin(w), sin(w * 1.7) * 0.4, cos(w * 1.1)) * ${sway.toFixed(3)} * uv.y; }`,
      );
    // Card normals are bent outwards from the crown, so ignore the back-face flip.
    s.fragmentShader = s.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal = normalize(vNormal);',
    );
    inject(
      s,
      'lights_fragment_end',
      `
      { float back = pow(saturate(dot(-normalize(vViewPosition), ${sun})), 3.0);
        reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.3, 1.1, 0.35) * (back * 0.8 + 0.06); }`,
    );
  });
  return m;
}
