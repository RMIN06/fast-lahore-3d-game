import * as THREE from 'three';
import { air, HAZE_GLSL, LAMP_GLSL, LAMP_POWER, TORCH_GLSL } from './atmosphere';
import { CLEAR_VIEW, clearView } from './clear-view';
import type { LeafCut } from './leaves-out';
import { patch } from './materials';
import info from './plants-layers.json';
import { breathe } from '../systems/slices';
import { fetched } from '../world/downloads';
import { addDetail, smallFile } from './pictures';

const TILE = 512,
  COLS = 4,
  LAYERS = info.names.length,
  /** Clipped hedges and their loose leaves are duller than the leaves of trees. */
  DULL = ['hedge', 'sprig'].map((n) => info.names.indexOf(n));

function sheet(size: number, srgb: boolean): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(
    new Uint8Array(size * size * 4 * LAYERS),
    size,
    size,
    LAYERS,
  );
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The numbers of one tile of a picture, at the size of a layer whatever the picture's own. */
type Tiles = (layer: number, size: number) => Uint8ClampedArray;

/** Opens a picture beside the main thread. */
async function tilesOf(data: ArrayBuffer): Promise<Tiles> {
  const picture = await createImageBitmap(new Blob([data]));
  const el = document.createElement('canvas');
  const c = el.getContext('2d', { willReadFrequently: true })!;
  c.imageSmoothingQuality = 'high';
  const tile = picture.width / COLS;
  return (layer, size) => {
    if (el.width !== size) el.width = el.height = size;
    c.clearRect(0, 0, size, size);
    c.drawImage(
      picture,
      (layer % COLS) * tile,
      Math.floor(layer / COLS) * tile,
      tile,
      tile,
      0,
      0,
      size,
      size,
    );
    return c.getImageData(0, 0, size, size).data;
  };
}

export interface LeafSheets {
  color: THREE.DataArrayTexture;
  normal: THREE.DataArrayTexture;
  /** The first, softer version is in; the full one follows as a detail (pictures.ts). */
  ready: Promise<void>;
}
let sheets: LeafSheets | undefined;

/** Writes colours and holes, or bumps, into one layer. Rows are flipped: v = 1 is the top of a tile. */
function fill(
  t: THREE.DataArrayTexture,
  layer: number,
  rgb: Tiles,
  alpha?: Tiles,
): void {
  const size = t.image.width,
    row = size * 4,
    out = t.image.data as unknown as Uint8Array,
    from = rgb(layer, size),
    holes = alpha?.(layer, size);
  // Bumps keep two numbers; the shader works out the third.
  for (let i = 0; i < from.length; i += 4) {
    if (holes) from[i + 3] = holes[i]!;
    else from[i + 2] = 255;
  }
  for (let y = 0; y < size; y++)
    out.set(
      from.subarray(y * row, (y + 1) * row),
      (layer * size + (size - 1 - y)) * row,
    );
}

/** Leaf tiles as texture layers, so each tile repeats and blurs on its own. Loaded once per page. */
export function leafSheets(): LeafSheets {
  if (sheets) return sheets;
  const color = sheet(TILE, true),
    normal = sheet(TILE / 2, false);
  const bumps = normal.image.data as unknown as Uint8Array;
  for (let i = 0; i < bumps.length; i += 4) bumps.set([128, 128, 255, 255], i);
  normal.needsUpdate = true;
  /** Layer by layer; during play each goes to the graphics chip by itself, so no frame waits long. */
  const all = async (
    t: THREE.DataArrayTexture,
    files: ArrayBuffer[],
    gl?: THREE.WebGLRenderer,
    rest: () => number = () => 0,
  ) => {
    const [rgb, alpha] = await Promise.all(files.map(tilesOf));
    const late: number[] = [];
    for (let layer = 0; layer < LAYERS; layer++) {
      await breathe();
      fill(t, layer, rgb!, alpha);
      late.push(layer);
      while (gl && rest() && late.length) {
        t.addLayerUpdate(late.shift()!);
        t.needsUpdate = true;
        gl.initTexture(t);
        await new Promise((done) => setTimeout(done, rest()));
      }
    }
    if (!late.length) return;
    if (late.length < LAYERS) late.forEach((layer) => t.addLayerUpdate(layer));
    t.needsUpdate = true;
  };
  const ready = Promise.all(
    ['leaf-c', 'leaf-a'].map((name) => fetched(smallFile(name))),
  )
    .then((files) => all(color, files))
    .then(() => {
      addDetail({
        files: ['world/tex/leaf-c.webp', 'world/tex/leaf-a.webp'],
        use: (gl, files, rest) => all(color, files, gl, rest),
      });
      addDetail({
        files: ['world/tex/leaf-n.webp'],
        use: (gl, files, rest) => all(normal, files, gl, rest),
      });
    });
  ready.catch(() => {
    sheets = undefined;
  }); // the next game tries again
  return (sheets = { color, normal, ready });
}

/**
 * Soft leaf edges through the multisample mask. The colour is written unblended and the
 * target keeps its own alpha, so nothing behind the page shines through.
 */
function softEdges(m: THREE.Material): void {
  m.defines = {
    ...m.defines,
    LIT_THROUGH: '',
    FEW_SHADOW_READS: '', // see shadow-reads.ts
    LAMP_SHARE: '(0.75 * hollow)', // see atmosphere.ts
  };
  m.alphaTest = 0.4;
  m.alphaToCoverage = true;
  m.blending = THREE.CustomBlending;
  m.blendSrc = THREE.OneFactor;
  m.blendDst = THREE.ZeroFactor;
  m.blendSrcAlpha = THREE.ZeroFactor;
  m.blendDstAlpha = THREE.OneFactor;
}

/** Sun through leaves, darkness inside the crown. `leafy` 0..1, `hollow` = openness. */
const LEAF_LIGHT = /* glsl */ `
  {
    float occ = smoothstep(0.12, 0.85, hollow);
    reflectedLight.directDiffuse *= occ;
    reflectedLight.directSpecular *= occ * occ * mix(1.0, 0.6, leafy);
    #if NUM_DIR_LIGHTS > 0
      vec3 leafL = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
      float into = saturate(dot(-normalize(vViewPosition), leafL)), thru = saturate(-dot(normal, leafL)) * 0.35 + pow(into, 4.0) * 0.55 + 0.06;
      // Bent normals would mirror the sun from the shaded side: no gloss when looking into the light.
      reflectedLight.directSpecular *= mix(1.0, 1.0 - 0.95 * smoothstep(0.2, 0.7, into), leafy);
      reflectedLight.directDiffuse += diffuseColor.rgb * throughTint * directLight.color * (thru * leafy * occ * RECIPROCAL_PI * 2.5);
      // Light handed on from leaf to leaf: the underside of a crown glows a little by day instead of going black.
      reflectedLight.directDiffuse += diffuseColor.rgb * throughTint * directionalLights[0].color * (mix(0.08, 0.24, hollow) * leafy * RECIPROCAL_PI);
    #endif
  }`;
const LEAF_AMBIENT = /* glsl */ `
  reflectedLight.indirectDiffuse *= mix(0.4, 1.0, hollow);
  reflectedLight.indirectSpecular *= hollow * hollow * mix(0.8, 0.4, leafy);`;

const add = (src: string, chunk: string, code: string) =>
  src.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`);

/**
 * What a corner of a leaf passes on: the light of the sky and of the lamps, the haze before it and how
 * wet it is. All of it changes slowly over a card, so no pixel has to work it out again.
 */
const CORNER_PARS = /* glsl */ `
flat varying vec2 vPart; // tile, kind of surface
varying vec2 vPuv; varying vec4 vTint; // colour, openness
varying vec4 vSky; // light from all around, and the share of it that is mirrored
varying float vRough;
#ifdef USE_FOG
varying vec4 vHaze;
#endif`;
const CORNER_USES = /* glsl */ `
#include <lights_pars_begin>
vec3 vFogWorld;
#ifdef USE_FOG
uniform vec3 fogColor, uSunColor; uniform float fogDensity, uDay; uniform vec4 uWeather, uLamps[8];
#endif
#ifdef USE_ENVMAP
  #define ENVMAP_TYPE_CUBE_UV
  // three.js tells only the fragment shader how large the picture of the sky is.
  #define CUBEUV_MAX_MIP (log2(float(textureSize(envMap, 0).y)) - 2.0)
  #define CUBEUV_TEXEL_WIDTH (1.0 / float(textureSize(envMap, 0).x))
  #define CUBEUV_TEXEL_HEIGHT (1.0 / float(textureSize(envMap, 0).y))
  #include <envmap_common_pars_fragment>
  #include <cube_uv_reflection_fragment>
  #include <envmap_physical_pars_fragment>
#endif`;
const CORNER_LIGHT = /* glsl */ `
{
  float part = aux.z, leafy = step(0.5, part), hollow = tint.a;
  vec3 n = normalize(vNormal), lampN = inverseTransformDirection(n, viewMatrix);
  vFogWorld = cameraPosition + mvPosition.xyz * mat3(viewMatrix);
  // Twigs count as wood everywhere, but 0.25 tells them from the trunk (clear-view.ts).
  vPart = vec2(aux.x, part < 0.5 && aux.y > 2.5 ? 0.25 : part); vPuv = uv; vTint = vec4(tint.rgb * 2.0, hollow);
  #ifdef USE_INSTANCING_COLOR
  // The colour of a single plant is meant for its leaves: wood takes only the usual small differences.
  vTint.rgb *= part < 0.5 ? min(instanceColor, vec3(1.3)) : instanceColor;
  #endif
  vRough = part < 0.5 ? 0.85 : (part > 1.5 && part < 2.5 ? 0.8 : (${DULL.map((n) => `aux.x == ${n}.0`).join(' || ')} ? 0.82 : 0.58));
  #ifdef USE_FOG
  float wetUp = smoothstep(0.6, 0.96, lampN.y) * uWeather.z; // rain, as in atmosphere.ts
  vTint.rgb *= 1.0 - 0.5 * wetUp;
  vRough = mix(vRough, 0.34, wetUp * 0.85);
  #endif
  vec3 light = ambientLightColor;
  #if NUM_HEMI_LIGHTS > 0
  for (int i = 0; i < NUM_HEMI_LIGHTS; i++) light += getHemisphereLightIrradiance(hemisphereLights[i], n);
  #endif
  // The mirrored share as in three.js, for a surface that mirrors 4 %.
  vec4 r = vRough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float edge = min(r.x * r.x, exp2(-9.28 * saturate(dot(n, normalize(vViewPosition))))) * r.x + r.y;
  vec2 ab = vec2(-1.04, 1.04) * edge + r.zw;
  float once = 0.04 * ab.x + ab.y, rest = 1.0 - ab.x - ab.y, gloss = once * (1.0 + 0.0857 * rest / (1.0 - 0.0857 * rest));
  #ifdef USE_ENVMAP
  light += getIBLIrradiance(n) * (1.0 - gloss);
  #endif
  float share = mix(0.4, 1.0, hollow);
  vSky = vec4(light * share, gloss * hollow * hollow * mix(0.8, 0.4, leafy) / share);
  #ifdef USE_FOG
  if (uDay < 0.7) {
    ${LAMP_GLSL}
    vSky.rgb += vec3(1.0, 0.72, 0.43) * lampSum * (0.75 * hollow * ${LAMP_POWER.toFixed(1)} * PI); // little of it gets into a crown
  }
  ${HAZE_GLSL}
  vHaze = vec4(hazeColor, clamp(hazeAmount, 0.0, 0.94));
  #endif
}`;

const WIND = /* glsl */ `
vec3 windPush(vec3 local, vec3 root, float reachM) {
  float ph = root.x * 0.35 + root.z * 0.27;
  float gust = 0.55 + 0.45 * sin(uTime * 0.45 + ph);
  float big = sin(uTime * 1.05 + ph) + 0.5 * sin(uTime * 1.9 + ph * 1.7 + local.y * 0.4);
  float leaf = uTime * 3.1 + local.x * 2.0 + local.y * 3.0 + local.z * 2.4;
  return vec3(big * 0.45 + sin(leaf) * 0.25, sin(leaf * 1.3) * 0.2, cos(uTime * 0.9 + ph) * 0.4 + cos(leaf * 0.9) * 0.25) * gust * reachM;
}`;

/** Reads a leaf tile a little sharper than usual, with alpha corrected per mip level: far leaves neither vanish nor clot. */
const LEAF_AT = /* glsl */ `
uniform mediump sampler2DArray uLeafC; uniform mediump sampler2DArray uLeafN; uniform vec4 uCover[${LAYERS}];
vec4 leafAt(vec2 uv, float tile) {
  const float sharper = 0.9;
  vec2 dx = dFdx(uv) * ${TILE}.0, dy = dFdy(uv) * ${TILE}.0;
  float mip = clamp(0.5 * log2(max(dot(dx, dx), dot(dy, dy)) + 1e-6) - sharper, 0.0, 4.0);
  vec4 t = texture(uLeafC, vec3(uv, tile), -sharper), k = uCover[int(tile)];
  t.a *= mip < 1.0 ? mix(1.0, k.x, mip) : (mip < 2.0 ? mix(k.x, k.y, mip - 1.0) : (mip < 3.0 ? mix(k.y, k.z, mip - 2.0) : mix(k.z, k.w, mip - 3.0)));
  return t;
}`;
const leafUniforms = () => {
  const { color, normal } = leafSheets();
  return {
    uLeafC: { value: color },
    uLeafN: { value: normal },
    uCover: { value: info.cover.map((c) => new THREE.Vector4().fromArray(c)) },
  };
};

/** The inside of the building the player is in or looks into: branches that reach into it are not drawn. */
export const room = {
  uRoomAt: { value: new THREE.Vector4() }, // corner x, z and the direction of u
  uRoomSize: { value: new THREE.Vector4(1, -1, 1, -1) }, // u0, u1, v0, v1; nothing is inside this one
  uRoomTop: { value: 0 },
};

/** Sets that box, or clears it. */
export function setRoom(r?: LeafCut): void {
  if (r) room.uRoomAt.value.set(...r.origin, ...r.u);
  room.uRoomSize.value.set(...(r?.size ?? ([1, -1, 1, -1] as const)));
  room.uRoomTop.value = r?.top ?? 0;
}

export const ROOM_CUT = `
{
  vec2 q = vW.xz - uRoomAt.xy; q = vec2(dot(q, uRoomAt.zw), dot(q, vec2(-uRoomAt.w, uRoomAt.z)));
  if (vW.y < uRoomTop && q.x > uRoomSize.x && q.x < uRoomSize.y && q.y > uRoomSize.z && q.y < uRoomSize.w) discard;
}`;

/**
 * Every close or middle plant pixel. The same light as three.js gives its standard material, written out
 * for one sun and rough surfaces: leaves lie in many layers, and the general shader was half their cost.
 */
const LEAF_PIXEL = /* glsl */ `
#include <common>
#include <packing>
#include <lights_pars_begin>
varying vec3 vViewPosition, vNormal;
${CORNER_PARS}
${LEAF_AT}
#include <shadowmap_pars_fragment>
uniform vec4 uRoomAt, uRoomSize; uniform float uRoomTop; uniform vec2 uClear;
#ifdef USE_FOG
uniform float uDay; uniform vec4 uTorch, uTorchDir; uniform sampler2D uTorchMap; uniform mat4 uTorchAt; uniform float uTorchShade;
#endif
#define vW (cameraPosition - vViewPosition * mat3(viewMatrix))
void main() {${CLEAR_VIEW}
  if (uRoomTop > 0.0) ${ROOM_CUT}
  float tile = vPart.x, part = vPart.y, leafy = step(0.5, part), hollow = vTint.a;
  vec4 leaf = leafAt(vPuv, tile);
  vec3 posDx = dFdx(vViewPosition), posDy = dFdy(vViewPosition), eye = normalize(vViewPosition);
  if (part > 0.5 && part < 1.5) leaf.a *= smoothstep(0.05, 0.30, abs(dot(normalize(cross(posDx, posDy)), eye)));
  float seen = smoothstep(0.4, 0.4 + fwidth(leaf.a), leaf.a);
  if (seen == 0.0) discard;
  vec3 color = leaf.rgb * vTint.rgb * RECIPROCAL_PI, normal = normalize(vNormal);
  // Leaf normals are bent outwards from the crown on purpose: ignore which side faces us.
  if (leafy < 0.5 && !gl_FrontFacing) normal = -normal;
  vec2 bump = texture(uLeafN, vec3(vPuv, tile)).xy * 2.0 - 1.0, uvDx = dFdx(vPuv), uvDy = dFdy(vPuv);
  float det = sign(uvDx.y * uvDy.x - uvDx.x * uvDy.y);
  vec3 T = (posDx * uvDy.y - posDy * uvDx.y) * det, B = (posDy * uvDx.x - posDx * uvDy.x) * det;
  float len = max(dot(T, T), dot(B, B));
  if (len > 0.0) normal = normalize(normal + (T * bump.x + B * bump.y) * inversesqrt(len) * mix(0.9, 0.75, leafy));
  vec3 light = vSky.rgb, gloss = vSky.rgb * (vSky.a * RECIPROCAL_PI);
  #if NUM_DIR_LIGHTS > 0
  {
    vec3 sunDir = directionalLights[0].direction, sun = directionalLights[0].color, way = normalize(sunDir + eye);
    float lit = 1.0, facing = dot(normal, sunDir), into = saturate(-dot(eye, sunDir)), occ = smoothstep(0.12, 0.85, hollow);
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    if (receiveShadow) lit = getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, directionalLightShadows[0].shadowIntensity, directionalLightShadows[0].shadowBias, directionalLightShadows[0].shadowRadius, vDirectionalShadowCoord[0]);
    #endif
    float direct = saturate(facing) * occ * lit, through = saturate(-facing) * 0.35 + into * into * into * into * 0.55 + 0.06;
    vec3 throughTint = part > 1.5 && part < 2.5 ? vec3(1.1, 0.9, 0.9) : vec3(1.15, 1.3, 0.35);
    // Sun through leaves, and light handed on from leaf to leaf: the underside of a crown glows a little by day.
    light += sun * (direct + throughTint * (leafy * (through * occ * lit * 2.5 + mix(0.08, 0.24, hollow))));
    float a = vRough * vRough, a2 = a * a, nh = saturate(dot(normal, way)), vh = saturate(dot(eye, way)), d = nh * nh * (a2 - 1.0) + 1.0;
    float shine = (0.04 + 0.96 * exp2((-5.55473 * vh - 6.98316) * vh)) * a2 * RECIPROCAL_PI / (d * d);
    shine *= 0.5 / max(mix(2.0 * saturate(facing) * saturate(dot(normal, eye)), saturate(facing) + saturate(dot(normal, eye)), a), 1e-3);
    // Bent normals would mirror the sun from the shaded side: no gloss when looking into the light.
    gloss += sun * (direct * occ * shine * mix(1.0, 0.6 - 0.57 * smoothstep(0.2, 0.7, into), leafy));
  }
  #endif
  #ifdef USE_FOG
  if (uDay < 0.7 && uTorch.w > 0.0) {
    vec3 vFogWorld = vW, lampN = inverseTransformDirection(normal, viewMatrix);
    ${TORCH_GLSL}
    light += torchLight * PI;
  }
  #endif
  gl_FragColor = vec4(color * light + gloss, seen);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #ifdef USE_FOG
  gl_FragColor.rgb = mix(gl_FragColor.rgb, vHaze.rgb, vHaze.a);
  #endif
}`;

let plantMat: THREE.MeshStandardMaterial | undefined;

/** One material for every close and middle plant model: wood, leaves, petals and pots. */
export function plantMaterial(): THREE.MeshStandardMaterial {
  if (plantMat) return plantMat;
  const m = (plantMat = new THREE.MeshStandardMaterial({
    side: THREE.DoubleSide,
    roughness: 1,
  }));
  softEdges(m);
  patch(m, 'plant', (s) => {
    Object.assign(s.uniforms, leafUniforms(), room, clearView);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 tint; attribute vec4 aux; uniform float uTime; uniform vec3 uSunDir;
${CORNER_PARS}
${WIND}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
{
  vec3 root = vec3(0.0);
  #ifdef USE_INSTANCING
    root = instanceMatrix[3].xyz;
  #endif
  if (aux.y > 0.0) transformed += windPush(position, root, aux.y / 255.0 * 0.5);
}`,
      )
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\n#ifdef USE_SHADOWMAP\nworldPosition.xyz += uSunDir * (aux.w / 255.0 * 5.0);\n#endif',
      );
    s.vertexShader = s.vertexShader
      .replace('#include <fog_pars_vertex>', CORNER_USES)
      .replace('#include <fog_vertex>', CORNER_LIGHT);
    s.fragmentShader = LEAF_PIXEL;
  });
  return m;
}

/** Shared GLSL of the far pictures: which two of the baked views to show and how to blend them. */
const VIEWS = /* glsl */ `
attribute vec4 iPos;   // x, y, z, turn
attribute vec4 iSize;  // half width, height, lower crown edge, crown centre (shares of the height)
attribute vec4 iRect;  // u, v, width and height of one view in the atlas
attribute vec4 iTint;  // colour, number of views
varying vec2 vA; varying vec2 vB; varying float vBlend;
void pickViews(vec2 dir, vec2 q) {
  float n = iTint.w, t = (atan(dir.x, dir.y) - iPos.w) / 6.2831853 * n;
  float k = floor(t), f = t - k;
  vec2 cell = vec2(q.x * 0.5 + 0.5, q.y) * iRect.zw;
  vA = iRect.xy + cell + vec2(mod(k, n) * iRect.z, 0.0);
  vB = iRect.xy + cell + vec2(mod(k + 1.0, n) * iRect.z, 0.0);
  vBlend = smoothstep(0.35, 0.65, f);
}`;
const SAMPLE = /* glsl */ `
uniform sampler2D uAtlas; varying vec2 vA; varying vec2 vB; varying float vBlend;
vec4 farTexel() {
  vec4 a = texture2D(uAtlas, vA, -0.6), b = texture2D(uAtlas, vB, -0.6);
  float w = mix(a.a, b.a, vBlend);
  vec3 c = mix(a.rgb * a.a, b.rgb * b.a, vBlend) / max(w, 1e-3);
  return vec4(c * c, w * 0.85);
}`;

export interface FarMaterials {
  far: THREE.MeshStandardMaterial;
  shadow: THREE.ShaderMaterial;
  atlas: { value: THREE.Texture | null };
}

/** Far plants: one card each that turns to the viewer, and one that turns to the sun for shadows. */
export function farMaterials(): FarMaterials {
  const atlas: { value: THREE.Texture | null } = { value: null };
  const far = new THREE.MeshStandardMaterial({
    side: THREE.DoubleSide,
    roughness: 0.8,
  });
  softEdges(far);
  patch(far, 'plant-far', (s) => {
    s.uniforms.uAtlas = atlas;
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\n${VIEWS}\nuniform vec3 uSunDir; varying vec3 vRight; varying vec3 vUpV; varying vec3 vFront; varying vec2 vQ; varying vec3 vTintF; varying float vAbove;`,
      )
      .replace(
        '#include <begin_vertex>',
        `
vec2 eye = cameraPosition.xz - iPos.xz;
eye /= max(length(eye), 1e-3);
vec3 rightW = vec3(eye.y, 0.0, -eye.x);
vec3 transformed = iPos.xyz + rightW * position.x * iSize.x + vec3(0.0, position.y * iSize.y, 0.0);
pickViews(eye, position.xy);
vQ = vec2(position.x, (position.y - iSize.w) / max(iSize.w - iSize.z, 1.0 - iSize.w));
vRight = (viewMatrix * vec4(rightW, 0.0)).xyz;
vUpV = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
vFront = (viewMatrix * vec4(eye.x, 0.0, eye.y, 0.0)).xyz;
vTintF = iTint.rgb;
vAbove = position.y - iSize.z;`,
      )
      // The card stands in the middle of the crown: look up shadows on its sunny side.
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\n#ifdef USE_SHADOWMAP\nworldPosition.xyz += uSunDir * iSize.x * 0.8;\n#endif',
      );
    let f = add(
      s.fragmentShader,
      'common',
      `${SAMPLE}\nvarying vec3 vRight; varying vec3 vUpV; varying vec3 vFront; varying vec2 vQ; varying vec3 vTintF; varying float vAbove;`,
    );
    f = f.replace(
      '#include <map_fragment>',
      `
vec4 farT = farTexel();
// Light shines through what is green, not through trunks.
float leafy = smoothstep(0.92, 1.08, farT.g / max(farT.r, 1e-3)), hollow = 1.0; vec3 throughTint = vec3(1.15, 1.3, 0.35);
diffuseColor *= vec4(farT.rgb * mix(min(vTintF, vec3(1.3)), vTintF, leafy), farT.a);`,
    );
    f = f.replace(
      '#include <normal_fragment_begin>',
      `#include <normal_fragment_begin>
{
  vec2 q = clamp(vQ, -1.0, 1.0);
  normal = normalize(vRight * q.x + vUpV * (q.y + 0.25) + vFront * sqrt(max(0.05, 1.0 - dot(q, q) * 0.8)));
  // The bare trunk below the crown is a pole: half towards us, half towards the sun.
  vec3 pole = normalize(vFront + 0.8 * normalize((viewMatrix * vec4(uSunDir.x, 0.0, uSunDir.z, 0.0)).xyz));
  normal = normalize(mix(pole, normal, smoothstep(-0.06, 0.02, vAbove)));
}`,
    );
    f = add(f, 'lights_fragment_begin', LEAF_LIGHT);
    f = add(f, 'lights_fragment_end', LEAF_AMBIENT);
    s.fragmentShader = f;
  });
  const shadow = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uAtlas: atlas, uSunDir: air.uSunDir },
    vertexShader: `${VIEWS}
uniform vec3 uSunDir;
void main() {
  // Upright for a low sun, tipping over with a high one, always through the crown centre.
  vec2 flatSun = uSunDir.xz / max(length(uSunDir.xz), 1e-3);
  vec3 right = vec3(flatSun.y, 0.0, -flatSun.x), tip = normalize(vec3(0.0, 1.0, 0.0) - uSunDir * uSunDir.y);
  float share = position.y < 0.25 ? 0.0 : (position.y < 0.75 ? iSize.z : 1.0);
  vec3 p = share > 0.0 || iSize.z == 0.0 ? vec3(0.0, iSize.w * iSize.y, 0.0) + tip * (share - iSize.w) * iSize.y : vec3(0.0);
  pickViews(flatSun, vec2(position.x, share));
  gl_Position = projectionMatrix * viewMatrix * vec4(iPos.xyz + p + right * position.x * iSize.x, 1.0);
}`,
    fragmentShader: `#include <packing>\n${SAMPLE}\nvoid main() { if (farTexel().a < 0.4) discard; gl_FragColor = packDepthToRGBA(gl_FragCoord.z); }`,
  });
  return { far, shadow, atlas };
}

/** Draws a close model from every side into its cells of the far atlas (see plants.ts, bake). */
export function bakeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: leafUniforms(),
    vertexShader: `
attribute vec4 tint; attribute vec4 aux;
attribute vec4 cell;  // left, bottom, width, height in clip space
attribute vec4 frame; // turn, half width, height, lowest point
varying vec2 vPuv; varying vec4 vTint; varying vec2 vPart; varying vec3 vN;
void main() {
  vPuv = uv; vTint = vec4(tint.rgb * 2.0, tint.a); vPart = aux.xz;
  vec3 right = vec3(cos(frame.x), 0.0, -sin(frame.x)), front = vec3(sin(frame.x), 0.0, cos(frame.x));
  vN = vec3(dot(normal, right), normal.y, dot(normal, front));
  vec2 q = vec2(dot(position, right) / frame.y * 0.5 + 0.5, (position.y - frame.w) / frame.z);
  gl_Position = vec4(cell.xy + clamp(q, 0.0, 1.0) * cell.zw, -dot(position, front) / 40.0, 1.0);
}`,
    fragmentShader: `
${LEAF_AT}
varying vec2 vPuv; varying vec4 vTint; varying vec2 vPart; varying vec3 vN;
void main() {
  float tile = floor(vPart.x + 0.5);
  vec4 t = leafAt(vPuv, tile);
  if (t.a < 0.4) discard;
  vec2 bump = texture(uLeafN, vec3(vPuv, tile)).xy * 2.0 - 1.0;
  // Light that a flat card cannot show later: hollows between clumps, leaves tilted up or down.
  float form = mix(0.30, 1.0, smoothstep(0.1, 0.9, vTint.a)) * (0.92 + 0.22 * bump.y + 0.10 * vN.z);
  gl_FragColor = vec4(sqrt(clamp(t.rgb * vTint.rgb * form, 0.0, 1.0)), 1.0);
}`,
  });
}

/** Averages four pixels of the double-size strip into one of the atlas; empty pixels keep the plant's mean colour. */
export function shrinkMaterial(from: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uStrip: { value: from },
      uFrom: { value: new THREE.Vector2() },
      uMean: { value: new THREE.Vector3() },
    },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
uniform sampler2D uStrip; uniform vec2 uFrom; uniform vec3 uMean;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy - uFrom) * 2;
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    vec4 t = texelFetch(uStrip, p + ivec2(i & 1, i >> 1), 0);
    sum += vec4(t.rgb * t.rgb, 1.0) * t.a;
  }
  gl_FragColor = vec4(sqrt(sum.a > 0.0 ? sum.rgb / sum.a : uMean), sum.a * 0.25);
}`,
  });
}
