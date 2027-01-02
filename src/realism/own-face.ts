import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DataUtils,
  DoubleSide,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  RepeatWrapping,
  RGBAFormat,
  SkinnedMesh,
  SRGBColorSpace,
  Vector2,
} from 'three';
import type { WebGLProgramParametersWithUniforms } from 'three';
import { bearded, layFace, SHEET, SHEET_SIZE } from '../systems/own-face';
import type { Pixels } from '../systems/look-from-picture';
import {
  depthsOf,
  HAIR_SHEET,
  hairOf,
  SHAPE_SIZE,
  shaped,
  SHAPED,
  shapeOf,
} from '../systems/own-head';
import type { Found, Skull } from '../systems/own-head';
import type { PersonAsset, PersonId } from './people';

// The player's own picture on the head of the player's own figure: the sheet of
// src/systems/own-face.ts, seen from the front on skin and eyes. Only a figure that
// wears it has this material; everybody else keeps the shared one.

export interface OwnFace {
  sheet: DataTexture;
  /** By how much the head is shaped after the picture (own-head.ts). */
  shape: DataTexture;
  /** The hair of the picture; nothing: the figure keeps its own. */
  hair?: { geometry: BufferGeometry; map: DataTexture } | undefined;
  /** Skin where the body has a beard and the picture has none; nothing: the beard stays. */
  shaven?: Color | undefined;
  /** Lower edge of the cap of this body, in front and behind (m); hair stays under it. */
  brim?: Vector2 | undefined;
  /** Height of the eyes of this body at rest (m). */
  eyes: number;
}

/** src/realism/face-points.json: where the points of a face are on each body (src/dev/face). */
export interface FacePoints {
  triangles: number[];
  people: Partial<Record<string, { eyes: number; points: number[] }>>;
}

const picture = (
  data: Uint8Array<ArrayBuffer>,
  width: number,
  height: number,
): DataTexture => {
  const t = new DataTexture(data, width, height);
  t.colorSpace = SRGBColorSpace;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
};

/** The skin of the head of a body, in the space of own-head.ts, and the joint it hangs on. */
function skullOf({ geometry, ranges }: Body, eyes: number) {
  const p = geometry.getAttribute('position'),
    mask = geometry.getAttribute('mask'),
    joint = geometry.getAttribute('skinIndex'),
    weight = geometry.getAttribute('skinWeight'),
    from = geometry.getIndex()!.array,
    [near] = ranges;
  const index: number[] = [],
    joints = new Map<number, number>();
  const skin = (v: number) =>
    mask.getY(v) > 0.5 && p.getY(v) > eyes - 0.13 && Math.abs(p.getX(v)) < 0.14;
  for (let k = near!.start; k < near!.start + near!.count; k += 3) {
    const t = [from[k]!, from[k + 1]!, from[k + 2]!];
    if (!t.every(skin)) continue;
    index.push(...t);
    if (p.getY(t[0]!) > eyes + 0.06 && weight.getX(t[0]!) > 0.5)
      joints.set(joint.getX(t[0]!), (joints.get(joint.getX(t[0]!)) ?? 0) + 1);
  }
  const own = new Map<number, number>(),
    at: number[] = [];
  const skull: Skull = {
    index: Uint32Array.from(index, (v) => {
      const there = own.get(v);
      if (there !== undefined) return there;
      own.set(v, own.size);
      at.push(-p.getX(v), p.getY(v) - eyes, -p.getZ(v));
      return own.size - 1;
    }),
    at: new Float32Array(0),
  };
  skull.at = Float32Array.from(at);
  const [head] = [...joints].sort((a, b) => b[1] - a[1])[0] ?? [0];
  return { skull, head };
}
type Body = Pick<PersonAsset, 'geometry' | 'ranges'>;

/** Roughness of a cap in the mask (art/people.py). */
const CAP = 0.88;
/** Lower edge of the cap a body wears, if it wears one. */
function brimOf({ geometry, ranges }: Body, eyes: number): Vector2 | undefined {
  const p = geometry.getAttribute('position'),
    mask = geometry.getAttribute('mask'),
    from = geometry.getIndex()!.array,
    [near] = ranges;
  let [front, back, n] = [Infinity, Infinity, 0];
  for (let k = near!.start; k < near!.start + near!.count; k += 1) {
    const v = from[k]!;
    if (
      Math.abs(mask.getX(v) - CAP) > 0.006 ||
      mask.getY(v) > 0.01 ||
      p.getY(v) < eyes + 0.02
    )
      continue;
    n += 1;
    if (p.getZ(v) < -0.06) front = Math.min(front, p.getY(v));
    if (p.getZ(v) > 0.02) back = Math.min(back, p.getY(v));
  }
  return n > 60 && front < Infinity && back < Infinity
    ? new Vector2(front, back)
    : undefined;
}

/** Heads that were taken from another student, and how much lower they sit now (m). */
const SAME_HEAD: Readonly<Record<string, readonly [PersonId, number]>> = {
  student_m6: ['student_m1', -0.0331],
  student_f5: ['student_f1', 0],
};

export function makeFace(
  person: PersonId,
  { triangles, people }: FacePoints,
  body: Body,
  pixels: Pixels,
  found: Found,
  tone: string,
): OwnFace | undefined {
  const [twin, lower] = SAME_HEAD[person] ?? [person, 0];
  const its = people[twin];
  if (!its) return undefined;
  const head = { ...its, eyes: its.eyes + lower };
  const { skull, head: joint } = skullOf(body, head.eyes);
  const form = shapeOf(
    found,
    pixels,
    head.points,
    depthsOf(head.points, skull),
  );
  const shape = new DataTexture(
    Uint16Array.from(form.grid, DataUtils.toHalfFloat),
    SHAPE_SIZE,
    SHAPE_SIZE,
    RGBAFormat,
    HalfFloatType,
  );
  shape.magFilter = shape.minFilter = LinearFilter;
  shape.needsUpdate = true;
  // Women have their heads covered: no hair is looked for.
  const hair =
    found.hair && !person.startsWith('student_f')
      ? hairOf(pixels, found.hair, form.pose, {
          ...skull,
          at: shaped(skull.at, form),
        })
      : undefined;
  const sheet = picture(
    layFace(
      pixels,
      found.points,
      head.points,
      triangles,
      tone,
      SHEET_SIZE,
      hair && found.hair,
    ),
    SHEET_SIZE,
    SHEET_SIZE,
  );
  const face: OwnFace = {
    sheet,
    shape,
    eyes: head.eyes,
    brim: brimOf(body, head.eyes),
    shaven: bearded(sheet.image.data as Uint8Array, head.points, tone)
      ? undefined
      : new Color(tone),
  };
  if (!hair) return face;
  const n = hair.position.length / 3,
    p = hair.position;
  for (let i = 0; i < p.length; i += 3) {
    p[i] = -p[i]!;
    p[i + 1]! += head.eyes;
    p[i + 2] = -p[i + 2]!;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(p, 3));
  geometry.setAttribute('uv', new BufferAttribute(hair.uv, 2));
  const joints = new Uint8Array(n * 4),
    weights = new Uint8Array(n * 4);
  for (let i = 0; i < n; i += 1) {
    joints[i * 4] = joint;
    weights[i * 4] = 255;
  }
  geometry.setAttribute('skinIndex', new BufferAttribute(joints, 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(weights, 4, true));
  geometry.setIndex(new BufferAttribute(hair.index, 1));
  geometry.computeVertexNormals();
  const map = picture(hair.sheet, HAIR_SHEET.width, HAIR_SHEET.height);
  map.wrapS = RepeatWrapping;
  face.hair = { geometry, map };
  return face;
}
export function freeFace(face: OwnFace | undefined): void {
  face?.sheet.dispose();
  face?.shape.dispose();
  face?.hair?.geometry.dispose();
  face?.hair?.map.dispose();
}

/** Lower edge of a helmet above the eyes (m). */
const HELMET = 0.02;
/** Black, as most hair here is, when nobody chose a colour. */
const PLAIN_HAIR = '#1b1512';
/** The sheet has the middle of the strands at this light (sRGB 0.4). */
const MIDDLE = 0.133;
export type HairMesh = SkinnedMesh<BufferGeometry, MeshStandardMaterial>;
/** The hair of the picture on the bones of this body. */
export function hairMesh(
  own: OwnFace,
  body: SkinnedMesh,
  /** Whether a helmet is on: its hair is under it. */
  helmet?: () => boolean,
): HairMesh | undefined {
  if (!own.hair) return undefined;
  const none = new Vector2(9, 9),
    under = new Vector2(1, 1).multiplyScalar(own.eyes + HELMET),
    brim = { value: own.brim ?? none };
  const mesh = new SkinnedMesh(
    own.hair.geometry,
    new MeshStandardMaterial({
      name: 'own-hair',
      map: own.hair.map,
      roughness: 0.68,
      side: DoubleSide,
      alphaTest: 0.5,
      envMapIntensity: 0.8,
    }),
  );
  mesh.material.onBeforeCompile = (s) => {
    s.uniforms.ownBrim = brim;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vRest;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvRest = position.yz;',
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec2 vRest; uniform vec2 ownBrim;',
      )
      .replace(
        '#include <map_fragment>',
        `if (vRest.x > mix(ownBrim.x, ownBrim.y, smoothstep(-0.1, 0.06, vRest.y)) + 0.003) discard;
        #include <map_fragment>`,
      );
  };
  mesh.material.customProgramCacheKey = () => 'own-hair';
  if (helmet)
    mesh.onBeforeRender = () => {
      brim.value = helmet() ? under : (own.brim ?? none);
    };
  mesh.name = 'own-hair';
  mesh.bindMode = body.bindMode;
  mesh.bind(body.skeleton, body.bindMatrix);
  mesh.boundingSphere = body.boundingSphere;
  mesh.castShadow = body.castShadow;
  mesh.receiveShadow = body.receiveShadow;
  mesh.frustumCulled = body.frustumCulled;
  return mesh;
}
export function dyeHair(mesh: HairMesh | undefined, colour?: string): void {
  mesh?.material.color
    .copy(new Color(colour ?? PLAIN_HAIR))
    .multiplyScalar(1 / MIDDLE);
}

/** Roughness of an eye and of brows and lashes in the mask (art/people.py). */
const EYE = '0.0784',
  BROW = '0.8',
  HAIR = '0.68';

/** Adds the face to the shader of people.ts, behind all colours of skin and hair. */
export function putFace(
  s: WebGLProgramParametersWithUniforms,
  { sheet, shape, eyes, hair, shaven }: OwnFace,
): void {
  s.uniforms.ownFace = { value: sheet };
  s.uniforms.ownShape = { value: shape };
  s.uniforms.ownEyes = { value: eyes };
  s.uniforms.ownSkin = { value: shaven ?? new Color(0) };
  s.uniforms.ownShaven = { value: shaven ? 1 : 0 };
  s.vertexShader = s.vertexShader
    .replace(
      '#include <common>',
      '#include <common>\nvarying float vAhead; uniform sampler2D ownShape; uniform float ownEyes;',
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      if (position.y > ownEyes - ${SHEET.down.toFixed(3)} - 0.05) {
        vec2 shapeAt = vec2(0.5 - position.x / ${(2 * SHEET.side).toFixed(3)}, (position.y - ownEyes + ${SHEET.down.toFixed(3)}) / ${(SHEET.up + SHEET.down).toFixed(3)});
        transformed += texture2D(ownShape, shapeAt).xyz * vec3(-1.0, 1.0, -1.0) * smoothstep(${SHAPED.none.toFixed(3)}, ${SHAPED.all.toFixed(3)}, -position.z);
      }`,
    )
    .replace(
      '#include <skinning_vertex>',
      '#include <skinning_vertex>\nvAhead = -normal.z;',
    );
  s.fragmentShader = s.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      varying float vAhead; uniform sampler2D ownFace; uniform float ownEyes, ownShaven; uniform vec3 ownSkin;`,
    )
    .replace(
      'float roughnessFactor = vMask.r;',
      `float roughnessFactor = vMask.r;
      ${hair ? `if (abs(vMask.r - ${HAIR}) < 0.012 && vMask.g < 0.01 && vMask.b < 0.01 && vMask.a < 0.1) discard;` : ''}
      // A beard the body has and the picture has not.
      if (vMask.g > 0.3 && vStand.z < 0.03 && vStand.y > ownEyes - 0.2 && vStand.y < ownEyes + 0.02) {
        float lit = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) / max(dot(ownSkin, vec3(0.3, 0.59, 0.11)), 0.001);
        diffuseColor.rgb = mix(diffuseColor.rgb, ownSkin, ownShaven * (1.0 - smoothstep(0.55, 0.9, lit)));
      }
      if (vStand.z < -0.03 && vStand.y > ownEyes - ${SHEET.down.toFixed(3)} && vStand.y < ownEyes + ${SHEET.up.toFixed(3)}) {
        vec2 at = vec2(0.5 - vStand.x / ${(2 * SHEET.side).toFixed(3)}, (vStand.y - ownEyes + ${SHEET.down.toFixed(3)}) / ${(SHEET.up + SHEET.down).toFixed(3)});
        vec4 own = texture2D(ownFace, at);
        bool eyeball = abs(vMask.r - ${EYE}) < 0.012 && vMask.g < 0.01;
        bool brow = abs(vMask.r - ${BROW}) < 0.012 && vMask.g < 0.01 && vMask.b < 0.01 && vMask.a < 0.1;
        // The picture has brows and lashes of its own.
        if (brow && own.a > 0.4) discard;
        float seen = own.a * (eyeball ? 1.0 : vMask.g * smoothstep(-0.05, 0.25, vAhead));
        diffuseColor.rgb = mix(diffuseColor.rgb, own.rgb, seen);
        if (eyeball) roughnessFactor = mix(roughnessFactor, 0.35, seen);
      }`,
    );
}
