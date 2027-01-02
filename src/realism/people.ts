import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DetachedBindMode,
  DoubleSide,
  FloatType,
  Group,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  RGBAFormat,
  Skeleton,
  SkinnedMesh,
  Sphere,
  Texture,
  Vector3,
} from 'three';
import type { Camera, Object3D } from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { patch } from './materials';
import { dyeHair, hairMesh, putFace } from './own-face';
import type { HairMesh, OwnFace } from './own-face';
import { createPose, parseClips } from './people-clips';
import type { Clip, ClipSet, PoseBuffer } from './people-clips';
import { patiently } from './patiently';
import {
  beatAt,
  bellyOut,
  bowFor,
  leading,
  missing,
  reachArm,
} from './people-meet';
import type { MeetSpec } from './people-meet';
import { angle, Plant } from './people-feet';
import type { Ground, Stand } from './people-feet';
import { Fall } from './people-fall';
import { smooth, Spring } from '../systems/bodies/spring';
import type { Knock, KnockPlan } from '../systems/bodies/knock';
import { PersonMotion, PLAIN_STYLE } from './people-motion';
import type { MotionInput, PersonStyle } from './people-motion';
import { buildOf, styleOf } from './people-style';
import { actSpec } from './acts';
import type { Act, HeldSpec } from './acts';
import { fitClip } from './people-fit';
import { onLap } from './people-lap';
import { prayerWork } from './people-prayer';
import { atOnce } from '../systems/slices';
import { beside, Soon, soon } from '../systems/soon';
import { curtainOpen } from '../state/curtain';
import { ArmReach, TABLE_TOP } from './people-reach';
import { SEAT, SeatFit } from './people-seat';
import { parseSocks, socksFor, withoutShoes } from './people-socks';
import type { Body, SockSet } from './people-socks';
import { loadFile } from '../world/packed';
import manifest from './people.json';
import {
  covered,
  isCovered,
  isWoman,
  OWN_SCARF,
  STAND_BY,
} from './people-covered';
import {
  markWear,
  WEAR_FRAGMENT,
  WEAR_FRAGMENT_HEAD,
  WEAR_VERTEX,
  WEAR_VERTEX_HEAD,
  writeWear,
} from './people-wear';
import type { Wear } from '../systems/wardrobe';
import {
  breeze,
  CLOTH_AT,
  CLOTH_VERTEX,
  Drape,
  markCloth,
} from './people-cloth';
import { markScalp, SCALP } from './people-scalp';

// Realistic people (art/people.py). One skinned draw call per person: the three
// levels of detail are ranges of one geometry, picked while drawing. Bones are
// numbers in a small texture, not scene objects, and are refreshed less often
// the further away someone is. Everything invented, no real person.

export type PersonId =
  | 'student_m1'
  | 'student_m2'
  | 'student_m3'
  | 'student_m4'
  | 'student_m5'
  | 'student_m6'
  | 'student_f1'
  | 'student_f2'
  | 'student_f3'
  | 'student_f4'
  | 'student_f5'
  | 'teacher'
  | 'guard'
  | 'cafe'
  | 'gardener';
export interface PersonInfo {
  /** Standing height without shoes' extra (m). */
  height: number;
  /** Average face colour, linear: what a chosen skin tone is measured against. */
  skin: number[];
  /** Triangles per level of detail. */
  triangles: number[];
  bytes: number;
  /** Everyday colours for the tinted cloth. */
  tint: string[];
  /** Degrees the arms hang closer to the body than in the clips. */
  arms: number;
}
export const PEOPLE = manifest as Record<PersonId, PersonInfo>;
const ANYONE: PersonInfo = {
  height: 1.7,
  skin: [0.42, 0.21, 0.11],
  triangles: [12_000, 3_000, 700],
  bytes: 0,
  tint: ['#7d8a78'],
  arms: 0,
};
/**
 * Facts about a person. The table is written person by person by art/people.py:
 * an entry that is missing or older than this code falls back to plain values,
 * so one unfinished person never takes the others down.
 */
export const personInfo = (id: PersonId): PersonInfo => ({
  ...ANYONE,
  ...(PEOPLE as Partial<Record<PersonId, Partial<PersonInfo>>>)[id],
});
/** Has this person been built? */
export const isBuilt = (id: PersonId): boolean => id in PEOPLE;
export type Level = 0 | 1 | 2;

/** Distances (m) where LOD1 and LOD2 take over. */
export const LOD_DISTANCES = [0, 7, 22] as const;
/** Seconds between pose updates per level: every frame, 30 Hz, 10 Hz. */
export const POSE_EVERY = [0, 1 / 31, 1 / 10] as const;
const BONE_TEXELS = 16; // 16 x 16: 59 bones x 4 texels, then the two tints
const TINT_AT = 15 * BONE_TEXELS * 4;
/** The colour of the scarf comes after those of cloth and skin. */
export const SCARF_AT = TINT_AT + 8;
/** The grey that tinted cloth was baked in (art/people.py NEUTRAL). */
const NEUTRAL = 0.72;

export interface PersonAsset {
  /** Whose body this is; not the one asked for when a scarf could not be loaded. */
  person?: PersonId;
  geometry: BufferGeometry;
  material: MeshStandardMaterial;
  ranges: readonly { start: number; count: number }[];
  /** Joint positions of this body (59 x 3). */
  joints: Float32Array;
  /** Rigs using it; at zero the graphics memory is given back. */
  users: number;
  /** The prayer of this body, made a little in every picture or when somebody first prays. */
  prayer?: Soon<Clip>;
  /** Acts whose hands meet a table or the mouth, bent for this body when first played. */
  acts?: Map<string, Clip>;
  /** Sitting with the hands on top of these clothes, made for the first who has this body. */
  seated?: Pick<
    ClipSet['clips'],
    'SitIdle' | 'SitTalk' | 'SitDown' | 'StandUp'
  >;
  /** The same body in socks, made when somebody first takes the shoes off. */
  barefoot?: Body;
}

// ---------------------------------------------------------------- loading

const base = import.meta.env.BASE_URL;
let loader: GLTFLoader | undefined;
const files = {
  clips: async (): Promise<ClipSet> => {
    return parseClips(await loadFile('world/people/clips.glb'));
  },
  /** Comes back only with the head covered (people-covered.ts). */
  person: async (id: PersonId, clips: ClipSet): Promise<PersonAsset> => {
    loader ??= new GLTFLoader().setDRACOLoader(
      new DRACOLoader().setDecoderPath(`${base}draco/`),
    );
    const { scene } = await loader.parseAsync(
      await loadFile(`world/people/${id}.glb`),
      '',
    );
    return covered(id, await readPerson(scene, clips));
  },
  socks: async (clips: ClipSet): Promise<SockSet> =>
    parseSocks(await loadFile('world/people/socks.glb'), clips.skeleton.names),
};
/** Where people come from; tests replace this. */
export const peopleSource = { ...files };

let clipSet: Promise<ClipSet> | undefined;
let sockSet: Promise<SockSet> | undefined;
const assets = new Map<PersonId, Promise<PersonAsset>>();
let warned = false;

export const loadClips = (): Promise<ClipSet> =>
  (clipSet ??= patiently(peopleSource.clips).catch((error: unknown) => {
    clipSet = undefined;
    throw error;
  }));

/** Socks of everybody who prays, one small file; asked for when the first shoes come off. */
const loadSocks = (): Promise<SockSet> =>
  (sockSet ??= loadClips()
    .then((clips) => patiently(() => peopleSource.socks(clips)))
    .catch((error: unknown) => {
      sockSet = undefined;
      throw error;
    }));

/**
 * The only door through which bodies come into the game. A woman who cannot be covered
 * is not shown: another woman takes her place, or nobody.
 */
export function loadPerson(id: PersonId): Promise<PersonAsset> {
  let asset = assets.get(id);
  if (!asset) {
    asset = loadClips()
      .then((clips) => patiently(() => peopleSource.person(id, clips)))
      .then((body) => {
        if (isWoman(id) && !isCovered(body)) throw new Error(`${id}: no scarf`);
        return body;
      })
      .catch((error: unknown) => {
        assets.delete(id);
        if (isWoman(id) && id !== STAND_BY) return loadPerson(STAND_BY);
        throw error;
      });
    assets.set(id, asset);
  }
  return asset;
}

/** Merge the three levels into one geometry and read the joints. */
async function readPerson(
  scene: Object3D,
  clips: ClipSet,
): Promise<PersonAsset> {
  scene.updateMatrixWorld(true);
  const meshes: SkinnedMesh[] = [];
  scene.traverse((o) => {
    if ((o as SkinnedMesh).isSkinnedMesh) meshes.push(o as SkinnedMesh);
  });
  meshes.sort((a, b) => a.name.localeCompare(b.name));
  const { names } = clips.skeleton;
  const joints = new Float32Array(names.length * 3);
  const at = new Vector3();
  const bones = meshes[0]!.skeleton.bones;
  const order = bones.map((bone) => {
    const i = names.indexOf(bone.name);
    if (i >= 0) bone.getWorldPosition(at).toArray(joints, i * 3);
    return i;
  });
  const { geometry, ranges } = await beside(
    merging(
      meshes.map((m) => m.geometry),
      order,
    ),
    curtainOpen(),
  );
  const source = meshes[0]!.material as MeshStandardMaterial;
  meshes.forEach((m) => m.geometry.dispose());
  return {
    geometry,
    ranges,
    joints,
    material: personSurface(source.map, source.normalMap),
    users: 0,
  };
}

/** One geometry out of the levels; the vertex colour becomes the `mask` attribute. */
export function mergeLevels(
  parts: readonly BufferGeometry[],
  order: readonly number[],
): Merged {
  return atOnce(merging(parts, order));
}

type Merged = Pick<PersonAsset, 'geometry' | 'ranges'>;

/** The same in small pieces, for people who come in while the game runs. */
function* merging(
  parts: readonly BufferGeometry[],
  order: readonly number[],
): Generator<undefined, Merged> {
  const vertices = parts.reduce(
    (n, g) => n + g.getAttribute('position').count,
    0,
  );
  const indices = parts.reduce((n, g) => n + g.getIndex()!.count, 0);
  const position = new Float32Array(vertices * 3);
  const normal = new Int8Array(vertices * 4);
  const uv = new Uint16Array(vertices * 2);
  const mask = new Uint8Array(vertices * 4);
  const skinIndex = new Uint8Array(vertices * 4);
  const skinWeight = new Uint8Array(vertices * 4);
  const index = new (vertices > 65535 ? Uint32Array : Uint16Array)(indices);
  const ranges: { start: number; count: number }[] = [];
  let v0 = 0;
  let i0 = 0;
  for (const g of parts) {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const t = g.getAttribute('uv');
    const c = g.getAttribute('color');
    const si = g.getAttribute('skinIndex');
    const sw = g.getAttribute('skinWeight');
    for (let i = 0; i < p.count; i += 1) {
      if (i % 256 === 0) yield;
      const v = v0 + i;
      for (let k = 0; k < 3; k += 1) {
        position[v * 3 + k] = p.getComponent(i, k);
        normal[v * 4 + k] = Math.round(n.getComponent(i, k) * 127);
        mask[v * 4 + k] = Math.round(c.getComponent(i, k) * 255);
      }
      for (let k = 0; k < 2; k += 1)
        uv[v * 2 + k] = Math.round(
          Math.min(Math.max(t.getComponent(i, k), 0), 1) * 65535,
        );
      // Rounded weights must still add up to exactly one.
      let rest = 255;
      let heaviest = 0;
      for (let k = 0; k < 4; k += 1) {
        const w = Math.round(sw.getComponent(i, k) * 255);
        skinIndex[v * 4 + k] = Math.max(order[si.getComponent(i, k)] ?? 0, 0);
        skinWeight[v * 4 + k] = w;
        rest -= w;
        if (w > skinWeight[v * 4 + heaviest]!) heaviest = k;
      }
      skinWeight[v * 4 + heaviest]! += rest;
    }
    const source = g.getIndex()!;
    for (let i = 0; i < source.count; i += 1)
      index[i0 + i] = source.getX(i) + v0;
    ranges.push({ start: i0, count: source.count });
    v0 += p.count;
    i0 += source.count;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('normal', new BufferAttribute(normal, 4, true));
  geometry.setAttribute('uv', new BufferAttribute(uv, 2, true));
  geometry.setAttribute('mask', new BufferAttribute(mask, 4, true));
  geometry.setAttribute('skinIndex', new BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(skinWeight, 4, true));
  geometry.setIndex(new BufferAttribute(index, 1));
  yield;
  markScalp(geometry);
  yield;
  const worn = yield* markWear({ geometry, ranges });
  yield;
  markCloth(worn.geometry);
  return worn;
}

/** How much denser hair gets with every halving of its picture. */
const HAIR_STAYS = 0.35;
/** Plain charcoal socks; undyed cotton for a scarf nobody chose a colour for (linear). */
const SOCK = 'vec3(0.045, 0.047, 0.055)';
const UNDYED = 'vec3(0.66, 0.61, 0.53)';
/** The colour in which all scarves were baked (art/people_data.py). */
const BAKED = new Color('#d9cbb8')
  .toArray()
  .map((v) => v.toFixed(3))
  .join(', ');

/**
 * Skin, cloth and hair in one material. The mask says what a vertex is
 * (r roughness, g skin, b tinted cloth, a 1 for a sock, less than a half for a scarf). The three tints travel in the bone
 * texture, the rest of the clothes behind them (people-wear.ts), so people in different colours still share one material.
 */
export function personSurface(
  map: Texture | null,
  normalMap: Texture | null,
  face?: OwnFace,
): MeshStandardMaterial {
  const m = new MeshStandardMaterial({
    name: 'person',
    map,
    normalMap,
    roughness: 1,
    side: DoubleSide,
    alphaTest: 0.42,
    alphaToCoverage: true,
    envMapIntensity: 0.85,
  });
  if (map) map.anisotropy = 4;
  patch(
    m,
    face ? (face.hair ? 'person-face-hair' : 'person-face') : 'person',
    (s) => {
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
        attribute vec4 mask; varying vec4 vMask; varying vec3 vCloth; varying vec3 vSkinTone; varying vec3 vScarf;${WEAR_VERTEX_HEAD}`,
        )
        .replace(
          '#include <skinning_vertex>',
          `#include <skinning_vertex>${CLOTH_VERTEX}
        vMask = mask; vCloth = vec3(1.0); vSkinTone = vec3(1.0); vScarf = ${UNDYED};
        #ifdef USE_SKINNING
          vec4 cloth = texelFetch(boneTexture, ivec2(0, 15), 0);
          vCloth = cloth.rgb;
          transformed.y = max(transformed.y, cloth.a * (${ON_MAT.toFixed(3)} + ${FOLDS} * max(transformed.y + ${DEEPEST}, 0.0)));
          vSkinTone = texelFetch(boneTexture, ivec2(1, 15), 0).rgb;
          vec3 scarf = texelFetch(boneTexture, ivec2(2, 15), 0).rgb;
          float chosen = scarf.r + scarf.g + scarf.b; // all 0 or all 1: whoever made these bones knows no scarf
          if (chosen > 0.001 && chosen < 2.999) vScarf = scarf;
        #endif
        ${WEAR_VERTEX}`,
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
        varying vec4 vMask; varying vec3 vCloth; varying vec3 vSkinTone; varying vec3 vScarf;${WEAR_FRAGMENT_HEAD}`,
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
        #ifdef USE_MAP
        { // From some metres away the picture of the hair is a small one, in which single
          // hairs are half clear: without this the head looks nearly bald from there.
          vec2 texel = vMapUv * vec2(textureSize(map, 0));
          vec2 across = dFdx(texel), up = dFdy(texel);
          float small = 0.5 * log2(max(max(dot(across, across), dot(up, up)), 1.0));
          diffuseColor.a *= 1.0 + ${HAIR_STAYS} * small;
        }
        #endif
        ${WEAR_FRAGMENT}
        // The scalp (people-scalp.ts) keeps only the shade of the hair above it.
        float scalp = vMask.g > 0.5 ? saturate((1.0 - vMask.g) / ${(1 - SCALP / 255).toFixed(3)}) : 0.0;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b))), scalp);
        float added = step(0.7, vMask.a), scarfed = step(${(OWN_SCARF / 510).toFixed(3)}, vMask.a) * (1.0 - added);
        diffuseColor.rgb *= mix(vec3(1.0), dyed, vMask.b * (1.0 - added)) * mix(vec3(1.0), vSkinTone, vMask.g);
        diffuseColor.rgb *= mix(vec3(1.0), veiled / vec3(${BAKED}), scarfed);
        diffuseColor = mix(diffuseColor, vec4(${SOCK}, 1.0), added);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `float roughnessFactor = vMask.r;`,
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
        { // Light bleeds a little past the shadow line on skin, tinted by what is under it.
          float ndl = dot(normal, directionalLights[0].direction);
          float wrap = saturate((ndl + 0.45) / 1.45) - saturate(ndl);
          reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * vec3(0.16, 0.055, 0.03) * wrap * vMask.g;
        }
        #endif`,
        );
      if (face) putFace(s, face);
    },
  );
  return m;
}

/**
 * Long hems reach below the knees of someone who sits on the floor. While praying,
 * what would hang through the mat lies on it: this high (m), and what was lower a
 * little lower, so that folds do not flicker. The shader does the same.
 */
const ON_MAT = 0.015,
  FOLDS = 0.02,
  DEEPEST = 0.2;
export const onMat = (y: number): number =>
  Math.max(y, ON_MAT + FOLDS * Math.max(y + DEEPEST, 0));

/** Has the shader of every person, before anybody is loaded (see prepare.ts). */
export const personSample = (): SkinnedMesh =>
  new SkinnedMesh(
    new BufferGeometry(),
    personSurface(new Texture(), new Texture()),
  );

// ---------------------------------------------------------------- one person

/** The bone matrices as a texture; three only asks for it to be current. */
class PoseTexture extends Skeleton {
  readonly data = new Float32Array(BONE_TEXELS * BONE_TEXELS * 4);
  constructor() {
    super([], []);
    this.boneMatrices = this.data;
    this.boneTexture = new DataTexture(
      this.data,
      BONE_TEXELS,
      BONE_TEXELS,
      RGBAFormat,
      FloatType,
    );
    this.boneTexture.needsUpdate = true;
  }
  /** Filled by PersonRig, not from scene objects. */
  override update(): void {}
}

/** What the game may set per level (kept from the first character rig). */
export interface LevelHandle {
  visible: boolean;
  readonly geometry: BufferGeometry;
}

const SPHERE = new Sphere(new Vector3(0, 0.9, 0), 1.35);
const eye = new Vector3();
const handAt = new Vector3();
const handTurn = new Quaternion();
const ONE = new Vector3(1, 1, 1);
const goal = new Vector3();
const palmStep = new Vector3();
/** From the middle of the hand out to the skin of the palm (m), for hands that touch. */
const PALM_OUT = 0.018;
let births = 0;

/** How far the middle of a closed hand is out of the palm (m). */
const GRIP_OUT = 0.03;
/** Where things sit in each hand: a step from the wrist, in the axes of the body at rest. */
function gripsOf(names: readonly string[], j: Float32Array) {
  const at = (name: string) =>
    new Vector3().fromArray(j, names.indexOf(name) * 3);
  const grip = (side: 'l' | 'r') => {
    const wrist = at(`hand_${side}`);
    const along = at(`middle_01_${side}`).sub(wrist);
    const x = along.clone().normalize();
    const y = at(`index_01_${side}`).sub(at(`pinky_01_${side}`));
    y.addScaledVector(x, -y.dot(x)).normalize();
    const z = new Vector3().crossVectors(x, y);
    const palm = side === 'r' ? -GRIP_OUT : GRIP_OUT;
    return {
      bone: names.indexOf(`hand_${side}`),
      step: new Matrix4()
        .makeBasis(x, y, z)
        .setPosition(along.multiplyScalar(0.9).addScaledVector(z, palm)),
    };
  };
  return { l: grip('l'), r: grip('r') };
}

/** Lean against a change of speed (rad per m/s²), and the most: forward, back, to a side. */
const LEAN = 0.014,
  LEAN_ON = 0.12,
  LEAN_BACK = 0.1,
  LEAN_SIDE = 0.1;
/**
 * Into a curve one leans a little (rad per m/s² to the side): about a seventh of
 * what a cyclist would, from the bend the way really has, not from how fast the
 * body is turned.
 */
const CURVE = 0.014;
/** On stairs one takes shorter steps: by this much for a rise of 1 in 1. */
const STEEP = 0.9;
/** A push of 1 m/s sets the body going so fast (rad/s). */
const SHOVE = 5;
/** The eyes are ahead of the body in a curve (rad per rad/s), and the most (rad). */
const AHEAD = 0.2,
  AHEAD_MOST = 0.65;
/** A leg is never quite straight. */
const LEG = 0.9985;
/** So much a knee is drawn to the front (m): it decides when the leg is straight. */
const KNEE = 0.03;
/** A foot this high above its place begins to take the body down with it (m). */
const LANDS = 0.1;
/** How soon the knees have caught a fall (half-life, s), the fastest fall they take (m/s), and how far the chest bows with them (rad per m). */
const CATCH = 0.2,
  FALLS = 5,
  BOWS = 0.5;
/** A seat lower than this is the ground (m). */
const ON_CHAIR = 0.3;
/** The hips follow the feet this far when the body turns over them, the chest less. */
const HIPS_LAG = 0.5,
  CHEST_LAG = 0.3;
/** A hand that is led to a place: so quickly there and back (s, half of the way). */
const HAND_HALF = 0.07;

const ids3 = (bone: number) => bone * 3;
const damp = (from: number, to: number, rate: number, dt: number) =>
  from + (to - from) * Math.min(1, rate * dt);

/** Scratch of the legs and arms that are led. */
const soles = new Float32Array(6);
const shift = new Float32Array(2);
const two = new Float32Array(8);
const quat = new Float32Array(4);
/** out = a * b, turns as x, y, z, w. */
function product(
  a: Float32Array,
  i: number,
  b: Float32Array,
  j: number,
  out: Float32Array,
  o: number,
): void {
  const ax = a[i]!,
    ay = a[i + 1]!,
    az = a[i + 2]!,
    aw = a[i + 3]!;
  const bx = b[j]!,
    by = b[j + 1]!,
    bz = b[j + 2]!,
    bw = b[j + 3]!;
  out[o] = aw * bx + ax * bw + ay * bz - az * by;
  out[o + 1] = aw * by - ax * bz + ay * bw + az * bx;
  out[o + 2] = aw * bz + ax * by - ay * bx + az * bw;
  out[o + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
/** A bone turned about the upright axis, before its own turn. */
function yawed(r: Float32Array, i: number, by: number): void {
  quat[0] = quat[2] = 0;
  quat[1] = Math.sin(by / 2);
  quat[3] = Math.cos(by / 2);
  product(quat, 0, r, i, two, 0);
  for (let k = 0; k < 4; k += 1) r[i + k] = two[k]!;
}
/** The place without the lean (rx, 0, rz, rw: its inverse) of the whole body. */
function unlean(
  p: Float32Array,
  i: number,
  rx: number,
  rz: number,
  rw: number,
  out: Float32Array,
  o: number,
): void {
  const x = p[i]!,
    y = p[i + 1]!,
    z = p[i + 2]!;
  const tx = -2 * rz * y,
    ty = 2 * (rz * x - rx * z),
    tz = 2 * rx * y;
  out[o] = x + rw * tx - rz * ty;
  out[o + 1] = y + rw * ty + rz * tx - rx * tz;
  out[o + 2] = z + rw * tz + rx * ty;
}
const apart = (p: Float32Array, a: number, b: number): number => {
  const x = p[a * 3]! - p[b * 3]!,
    y = p[a * 3 + 1]! - p[b * 3 + 1]!,
    z = p[a * 3 + 2]! - p[b * 3 + 2]!;
  return Math.sqrt(x * x + y * y + z * z);
};

/** For a picture: while `open` nobody blinks. */
export const eyes = { open: false };

export class PersonRig {
  readonly group = new Group();
  /** Closest level this person may use; crowds raise it for all but the nearest. */
  minLevel: Level = 0;
  /** Level drawn last. */
  level: Level = 2;
  /** Set to look at someone (world space); undefined looks where the clip looks. */
  lookAt: Vector3 | undefined;
  /** Only for tools: show this level whatever the distance. */
  forceLevel: Level | undefined;
  motion: PersonMotion | undefined;
  /** Whom the hands of an act go to (`ActSpec.meet`). */
  partner: PersonRig | undefined;
  /** How this person moves; its numbers may be changed at any time. */
  readonly style: PersonStyle = { ...PLAIN_STYLE };

  private mesh: SkinnedMesh | undefined;
  private asset: PersonAsset | undefined;
  private colours: Parameters<PersonRig['tint']> | undefined;
  /** Prints, trousers, scarf and sunglasses. */
  private wearing: Wear | undefined;
  /** What the body is drawn with when it does not have the face of a picture. */
  private plainSkin: MeshStandardMaterial | undefined;
  private ownFace: OwnFace | undefined;
  private faced: MeshStandardMaterial | undefined;
  private ownHair: HairMesh | undefined;
  private sleeve: Parameters<typeof writeWear>[3];
  /** Whose body it is: another one than asked for when her scarf could not be loaded. */
  private get body(): PersonId {
    return this.asset?.person ?? this.person;
  }
  /** What is drawn: the body with shoes or the one in socks. */
  private shown: Body | undefined;
  private socksOn = false;
  private clips: ClipSet | undefined;
  private readonly bones = new PoseTexture();
  private pose: PoseBuffer | undefined;
  /** Joint offsets from their parent, and the current joints and rotations in rig space. */
  private offsets = new Float32Array(0);
  private points = new Float32Array(0);
  private turns = new Float32Array(0);
  private legScale = 1;
  /** Sine of half the angle the arms are brought closer to the body. */
  private tuck = 0;
  private hipDrop = [0, 0, 0, 0];
  private grips: ReturnType<typeof gripsOf> | undefined;
  /** Shoulder, elbow, wrist, and from the wrist to the palm. */
  private arms:
    | Record<
        'l' | 'r',
        { bones: readonly [number, number, number]; palm: Vector3 }
      >
    | undefined;
  /** Shoulders higher than on the body the clips are made on: 1.05 is 5 % taller. */
  private high = 1;
  /** How much further out the belly is than on a slim body (m). */
  private belly = 0;
  /** Bent further forward for somebody else's hand (rad). */
  private bow = 0;
  /** Bones whose turn is not that of the clip, and their turns in the axes of the body. */
  private isLed = new Uint8Array(0);
  private ledTurns = new Float32Array(0);
  /** Feet that stay where they stand; off for people whose place is not told truly. */
  private readonly plant = new Plant();
  private readonly stand: Stand = {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    weight: 0,
    walks: false,
  };
  /** The first bone after each arm with its fingers. */
  private armEnds: [number, number] = [0, 0];
  private legs: readonly (readonly [number, number, number, number])[] = [];
  private readonly balls = new Float32Array(6);
  private readonly drop = new Spring();
  private rise = 0;
  /** Steps are this much shorter on stairs and slopes. */
  private short = 1;
  private wasY = 0;
  /** The whole body leans about its feet: forward and to the right (rad). */
  private readonly leanOn = new Spring();
  private readonly leanAside = new Spring();
  private readonly ahead = new Spring();
  private vx = 0;
  private vz = 0;
  private wasX = Number.NaN;
  private wasZ = 0;
  private wasYaw = 0;
  private spin = 0;
  /** Turn and place of the root of the body in the group. */
  private readonly root = new Float32Array([0, 0, 0, 1, 0, 0, 0]);
  /** Hands that are wanted somewhere: the place, how much is wanted and how much is given. */
  private readonly hands = [0, 1].map(() => ({
    at: new Vector3(),
    want: 0,
    given: new Spring(),
  }));
  private readonly fall = new Fall();
  /** What the knees give after a jump (m), and the fastest it fell (m/s, down is less than 0). */
  private readonly land = new Spring();
  private fell = 0;
  private readonly drape: Drape;
  private ids = {
    back: 0,
    chest: 0,
    neck: 0,
    armL: 0,
    armR: 0,
    head: 0,
    jaw: 0,
    lidL: 0,
    lidR: 0,
    prop: 0,
    eyeL: 0,
    eyeR: 0,
  };
  private readonly seed: number;
  private reach: ArmReach | undefined;
  /** How much higher the table before them is than the one of the clips (m). */
  private lift = 0;
  /** Height of the seat under them (m), and what brings them down to it. */
  private seat = SEAT;
  private seating: SeatFit | undefined;
  private disposed = false;
  private readonly pending: MotionInput = { state: 'idle', distance: 0, dt: 0 };
  private yaw = 0;
  private pitch = 0;
  private blink = 0;
  private nextBlink: number;
  private talk = 0;
  /** A recorded voice opens the mouth this far (0 to 1); without it the mouth of a talking act moves on its own. */
  mouth: number | undefined;
  private clock: number;

  constructor(
    readonly person: PersonId,
    seed = 0,
  ) {
    births += 1;
    this.seed = seed || (births * 0.618034) % 1;
    this.nextBlink = 1 + this.seed * 4;
    this.clock = this.seed * 50;
    this.drape = new Drape(this.seed);
    this.bones.data.fill(1, TINT_AT);
    this.bones.data[TINT_AT + 3] = 0; // see onMat
    this.pending.dt = this.seed * POSE_EVERY[2];
    void this.load();
  }

  /**
   * Move as this body would: quick or slow, long steps or short ones. The same
   * `seed` (0..1) gives the same habits; without it, those of this rig.
   */
  restyle(seed = this.seed): void {
    const { person } = this;
    Object.assign(
      this.style,
      styleOf(buildOf(person), personInfo(person).height, seed),
    );
  }

  /** False until the model is there; the group is simply empty before that. */
  get ready(): boolean {
    return this.mesh !== undefined;
  }

  private async load(): Promise<void> {
    try {
      const clips = await loadClips();
      const asset = await loadPerson(this.person);
      if (!this.disposed && !this.mesh) this.attach(asset, clips);
    } catch (error) {
      if (!warned) console.warn('People could not be loaded:', error);
      warned = true;
    }
  }

  /** Show a loaded body (called by load; public for tests). */
  attach(asset: PersonAsset, set: ClipSet): void {
    const { names, parents, joints: ref } = set.skeleton;
    const lap = {
      joints: asset.joints,
      surface: asset.geometry.getAttribute('position').array,
    };
    asset.seated ??= {
      SitIdle: onLap(set.clips.SitIdle, set.skeleton, lap),
      SitTalk: onLap(set.clips.SitTalk, set.skeleton, lap),
      SitDown: onLap(set.clips.SitDown, set.skeleton, lap),
      StandUp: onLap(set.clips.StandUp, set.skeleton, lap),
    };
    const clips = { ...set, clips: { ...set.clips, ...asset.seated } };
    const n = names.length;
    asset.users += 1;
    this.asset = this.shown = asset;
    const side = (name: string) => {
      const i = names.indexOf(name) * 3;
      return asset.joints.subarray(i, i + 3);
    };
    this.sleeve = {
      shoulder: side('upperarm_l'),
      elbow: side('lowerarm_l'),
      wrist: side('hand_l'),
    };
    if (this.colours) this.tint(...this.colours);
    this.clips = clips;
    this.pose = createPose(n);
    this.isLed = new Uint8Array(n);
    this.ledTurns = new Float32Array(n * 4);
    this.points = new Float32Array(n * 3);
    this.turns = new Float32Array(n * 4);
    this.offsets = new Float32Array(n * 3);
    this.tuck = Math.sin((personInfo(this.body).arms * Math.PI) / 360);
    for (let i = 0; i < n * 3; i += 1) {
      const p = parents[Math.floor(i / 3)]!;
      this.offsets[i] =
        asset.joints[i]! - (p < 0 ? 0 : asset.joints[p * 3 + (i % 3)]!);
    }
    const id = (name: string) => names.indexOf(name);
    this.ids = {
      back: id('spine_01'),
      chest: id('spine_03'),
      neck: id('neck_01'),
      armL: id('upperarm_l'),
      armR: id('upperarm_r'),
      head: id('head'),
      jaw: id('jaw'),
      lidL: id('lid_l'),
      lidR: id('lid_r'),
      prop: id('prop_r'),
      eyeL: id('eye_l'),
      eyeR: id('eye_r'),
    };
    this.armEnds = [id('clavicle_r'), id('thigh_l')];
    this.legs = ['l', 'r'].map(
      (s) =>
        [
          id(`thigh_${s}`),
          id(`calf_${s}`),
          id(`foot_${s}`),
          id(`ball_${s}`),
        ] as const,
    );
    // Legs differ in length: scale hip travel by it, but not the part below the
    // ankle or between pelvis and hip joint, so soles stay on the ground.
    const y = (j: Float32Array, name: string) => j[id(name) * 3 + 1]!;
    const span = (j: Float32Array, a: string, b: string) =>
      Math.hypot(
        ...[0, 1, 2].map((k) => j[id(a) * 3 + k]! - j[id(b) * 3 + k]!),
      );
    const leg = (j: Float32Array) =>
      span(j, 'thigh_l', 'calf_l') + span(j, 'calf_l', 'foot_l');
    this.legScale = leg(asset.joints) / leg(ref);
    this.hipDrop = [ref, asset.joints].flatMap((j) => [
      y(j, 'pelvis') - y(j, 'thigh_l'),
      y(j, 'foot_l'),
    ]);
    this.motion = new PersonMotion(
      clips,
      this.legScale,
      this.seed,
      this.prayer,
      this.style,
      this.fit,
    );
    this.grips = gripsOf(names, asset.joints);
    const arm = (side: 'l' | 'r') => {
      const grip = this.grips![side];
      const z = new Vector3().setFromMatrixColumn(grip.step, 2);
      const out = side === 'r' ? -PALM_OUT : PALM_OUT;
      return {
        bones: [
          id(`upperarm_${side}`),
          id(`lowerarm_${side}`),
          grip.bone,
        ] as const,
        palm: new Vector3()
          .setFromMatrixPosition(grip.step)
          .addScaledVector(z, (side === 'r' ? GRIP_OUT : -GRIP_OUT) + out),
      };
    };
    this.arms = { l: arm('l'), r: arm('r') };
    this.high = y(asset.joints, 'upperarm_r') / y(ref, 'upperarm_r');
    this.belly = bellyOut(asset.geometry.getAttribute('position'), this.high);
    const [refDrop, refAnkle, drop, ankle] = this.hipDrop as [
      number,
      number,
      number,
      number,
    ];
    this.reach = new ArmReach(
      names,
      parents,
      { joints: ref, hips: (clip, out) => out.fromArray(clip) },
      {
        joints: asset.joints,
        // As in solve().
        hips: (clip, out) =>
          out.set(
            clip[0]! * this.legScale,
            (clip[1]! - refDrop - refAnkle) * this.legScale + drop + ankle,
            clip[2]! * this.legScale,
          ),
      },
      this.tuck,
    );

    this.seating = new SeatFit(this.body, set, {
      offsets: this.offsets,
      legScale: this.legScale,
      hipDrop: this.hipDrop,
      tuck: this.tuck,
    });

    const mesh = new SkinnedMesh(asset.geometry, asset.material);
    this.plainSkin = asset.material;
    mesh.name = `person:${this.person}`;
    mesh.bindMode = DetachedBindMode;
    mesh.skeleton = this.bones;
    mesh.boundingSphere = SPHERE;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.onBeforeRender = (_r, _s, camera) => this.choose(camera);
    mesh.onBeforeShadow = (_r, _o, camera) => {
      this.choose(camera);
      // A shadow never needs the pores.
      this.range(Math.max(this.level, 1) as Level);
    };
    this.mesh = mesh;
    this.reface();
    this.group.add(mesh);
    this.advance();
    this.praying(asset);
    if (this.socksOn) this.change();
  }

  /**
   * Socks instead of shoes, for as long as somebody prays. May be set every frame.
   * The shoes stay on until the socks are loaded, and on people who have none.
   */
  set shoesOff(on: boolean) {
    if (on === this.socksOn) return;
    this.socksOn = on;
    this.change();
  }
  get shoesOff(): boolean {
    return this.shown !== undefined && this.shown === this.asset?.barefoot;
  }

  /**
   * Another cut of this same body, and its cloth, for as long as this rig lives:
   * a class sits without backpacks. Whoever made the cut also frees it.
   */
  wear(cut: Body, cloth?: MeshStandardMaterial): void {
    if (!this.mesh) return;
    this.shown = cut;
    this.mesh.geometry = cut.geometry;
    if (cloth) {
      this.plainSkin = cloth;
      this.reface();
    }
  }

  /** This figure has the face of the player's own picture (own-face.ts); nothing: its own again. */
  face(own: OwnFace | undefined): void {
    this.ownFace = own;
    this.reface();
  }
  private reface(): void {
    const { mesh, plainSkin: skin, ownFace } = this;
    if (!mesh || !skin) return;
    this.faced?.dispose();
    this.faced = ownFace && personSurface(skin.map, skin.normalMap, ownFace);
    mesh.material = this.faced ?? skin;
    this.ownHair?.removeFromParent();
    this.ownHair?.material.dispose();
    this.ownHair = ownFace && hairMesh(ownFace, mesh);
    if (this.ownHair) mesh.add(this.ownHair);
    dyeHair(this.ownHair, this.wearing?.hair);
  }

  private change(): void {
    const { asset } = this;
    if (!asset || !this.mesh) return; // attach() comes back to it
    if (this.socksOn && !asset.barefoot) {
      void this.fetchSocks(asset);
      return;
    }
    this.shown = this.socksOn ? asset.barefoot! : asset;
    this.mesh.geometry = this.shown.geometry;
    this.bones.data[TINT_AT + 3] = this.shown === asset ? 0 : 1; // see onMat
  }

  private async fetchSocks(asset: PersonAsset): Promise<void> {
    try {
      const own = socksFor(await loadSocks(), asset.person ?? this.person);
      if (!own) return;
      asset.barefoot ??= withoutShoes(asset, own);
      // Meanwhile the prayer may be over, or this person gone.
      if (this.asset === asset) this.change();
    } catch (error) {
      if (!warned) console.warn('People could not be loaded:', error);
      warned = true;
    }
  }

  /** The prayer is made once per body and shared by everyone who has it. */
  readonly prayer = (): Clip => this.praying(this.asset!).get();

  private praying(asset: PersonAsset): Soon<Clip> {
    if (asset.prayer) return asset.prayer;
    const { position, skinIndex, skinWeight } = asset.geometry.attributes;
    const work = () =>
      prayerWork(this.clips!.skeleton, {
        joints: asset.joints,
        surface: {
          position: position!.array,
          bone: (v) => {
            let most = 0;
            for (let k = 1; k < 4; k += 1)
              if (
                skinWeight!.getComponent(v, k) >
                skinWeight!.getComponent(v, most)
              )
                most = k;
            return skinIndex!.getComponent(v, most);
          },
        },
        female: this.person.startsWith('student_f'),
        legScale: this.legScale,
        hipDrop: this.hipDrop,
        tuck: this.tuck,
      });
    asset.prayer = soon(new Soon(work, () => asset.users > 0));
    return asset.prayer;
  }

  /** An act for this body on a seat this high; made once and shared like the prayer. */
  private readonly fit = ({ name, spec, clip }: Act): Clip => {
    if (!spec.touches) return clip;
    const made = (this.asset!.acts ??= new Map());
    // Hips that are moved to the seat take the arms along.
    const up = spec.posture === 'sit' ? this.seating!.shift(this.seat) : 0;
    const key = `${name}:${Math.round(up * 100)}`;
    let own = made.get(key);
    if (!own) {
      own = fitClip(
        this.clips!.skeleton,
        clip,
        {
          joints: this.asset!.joints,
          legScale: this.legScale,
          hipDrop: this.hipDrop.map((v, i) => (i === 3 ? v + up : v)),
          tuck: this.tuck,
        },
        spec.touches,
      );
      made.set(key, own);
    }
    return own;
  };

  private range(level: Level): void {
    const { geometry, ranges } = this.shown!;
    const { start, count } = ranges[level]!;
    geometry.setDrawRange(start, count);
  }

  /** Pick the level for this camera, with a little stickiness at the borders. */
  private choose(camera: Camera): void {
    if (this.forceLevel === undefined) {
      eye.setFromMatrixPosition(camera.matrixWorld);
      const e = this.group.matrixWorld.elements;
      const d = Math.hypot(eye.x - e[12]!, eye.y - e[13]! - 1, eye.z - e[14]!);
      const near = LOD_DISTANCES[1] * (this.level === 0 ? 1.08 : 1);
      const far = LOD_DISTANCES[2] * (this.level <= 1 ? 1.08 : 1);
      const wanted = d < near ? 0 : d < far ? 1 : 2;
      this.level = Math.max(wanted, this.minLevel) as Level;
    } else this.level = this.forceLevel;
    this.range(this.level);
  }

  /**
   * Colours: `outfit` for the tinted cloth, `skin` as a tone; `amount` how far skin moves
   * to it. A scarf gets a colour that suits both, unless one is chosen. No cloth of a
   * woman passes for skin: such a colour is moved a little (people-covered.ts).
   */
  tint(outfit: Color, skin: Color, amount = 1, scarf?: Readonly<Color>): void {
    const { data } = this.bones;
    this.colours = [outfit, skin, amount, scarf];
    const own = personInfo(this.body).skin;
    const { cloth } = writeWear(
      data,
      SCARF_AT,
      {
        person: this.body,
        outfit,
        skin,
        scarf,
        wear: this.wearing,
        own: amount === 1,
      },
      this.sleeve,
    );
    [cloth.r, cloth.g, cloth.b].forEach((v, k) => {
      data[TINT_AT + k] = v / NEUTRAL;
    });
    [skin.r, skin.g, skin.b].forEach((v, k) => {
      data[TINT_AT + 4 + k] = 1 + (v / own[k]! - 1) * amount;
    });
    this.bones.boneTexture!.needsUpdate = true;
  }

  /** What is worn beside the colour of the shirt or dress. */
  dress(wear: Wear | undefined): void {
    this.wearing = wear;
    dyeHair(this.ownHair, wear?.hair);
    if (this.colours) this.tint(...this.colours);
  }

  /** Casting shadows costs a second draw call. */
  set castShadow(on: boolean) {
    if (this.mesh) this.mesh.castShadow = on;
  }

  /** Advance the animation. Cheap when called every frame: far people update rarely. */
  move(input: MotionInput): void {
    if (this.disposed) {
      // React runs effects twice in development: a rig that is used again comes back.
      this.disposed = false;
      void this.load();
    }
    const p = this.pending;
    p.state = input.state;
    p.distance += input.distance;
    p.dt += input.dt;
    p.activity = input.activity ?? 'none';
    p.turning = input.turning ?? 0;
    p.prayed = input.prayed ?? 0;
    p.prayer = input.prayer ?? 0;
    p.act = input.act;
    p.actTime = input.actTime;
    p.lively = input.lively ?? false;
    if (input.table !== undefined) this.lift = input.table - TABLE_TOP;
    if (input.seat !== undefined) this.seat = input.seat;
    if (!this.motion || p.dt < POSE_EVERY[this.level]) return;
    this.advance();
  }

  /**
   * Heights of the ground, so that each foot stands on its own step. Without it
   * both feet are at the height of the group.
   */
  set ground(ground: Ground | undefined) {
    this.plant.ground = ground;
  }

  get ground(): Ground | undefined {
    return this.plant.ground;
  }

  /**
   * A hand goes to this place in the world, as far as the arm reaches. Call it
   * before `move`, in every picture as long as it is wanted; it comes back by itself.
   */
  reachFor(side: 'l' | 'r', place: Readonly<Vector3>, amount = 1): void {
    const hand = this.hands[side === 'l' ? 0 : 1]!;
    hand.at.copy(place);
    hand.want = amount;
  }

  /**
   * Pushed, or thrown up a little: he lands on his feet or rolls, stands up and is
   * not hurt. The rig does everything but the way along the ground: for that see
   * `knockAt` in src/systems/bodies/knock.ts.
   */
  knock(knock: Knock): KnockPlan {
    const plan = this.fall.begin(knock);
    if (plan.kind === 'stumble') {
      // The body goes with the push and comes back; the feet catch it by themselves.
      const s = Math.sin(this.group.rotation.y),
        c = Math.cos(this.group.rotation.y);
      this.leanOn.v -= (knock.vx * s + knock.vz * c) * SHOVE;
      this.leanAside.v += (knock.vx * c - knock.vz * s) * SHOVE;
    }
    return plan;
  }
  /** Seconds until he stands again; 0 when nothing happened. */
  get knocked(): number {
    return this.fall.left;
  }

  private advance(): void {
    const p = this.pending;
    const motion = this.motion!;
    const near = this.level < 2;
    const flew = motion.clip === 'JumpAir';
    const sank = this.group.position.y - this.wasY;
    if (near) this.weigh(p);
    if (near && motion.stands > 0.5) {
      // The feet step round by themselves; whoever sets off begins with the foot behind.
      p.turning = 0;
      if (motion.walks === 0)
        motion.first = this.plant.behind(
          -Math.sin(this.group.rotation.y),
          -Math.cos(this.group.rotation.y),
        );
    }
    motion.update(p);
    // The ground stops the feet; the body goes on down as fast as it fell, into the knees.
    let rest = p.dt;
    if (flew && motion.clip !== 'JumpAir' && near && p.dt > 0) {
      const v = Math.min(Math.max(-this.fell, 0), FALLS);
      this.land.v = v;
      // Part of this picture it still fell.
      if (v > 0) rest = Math.min(Math.max(rest + sank / v, 0), rest);
    }
    this.land.to(0, CATCH, rest);
    const { act } = motion;
    this.live(p.dt, act ? !!actSpec(act)?.talk : p.activity === 'talk');
    motion.pose(this.pose!);
    this.fall.tick(p.dt);
    const falls = this.fall.flies;
    if (falls) {
      this.fall.step(this.pose!, this.clips!, this.group.rotation.y, this.root);
      this.plant.forget();
    } else if (near) this.twist();
    const { reach, sits } = motion;
    const seating = this.seating!;
    seating.apply(this.pose!, this.seat, sits, reach.l, reach.r);
    // The hips have moved, the table has not.
    const lift = this.lift - seating.movedInClip;
    this.reach!.apply(this.pose!, 'l', reach.l, lift);
    this.reach!.apply(this.pose!, 'r', reach.r, lift);
    this.isLed.fill(0);
    this.fk();
    const meet = act && actSpec(act)?.meet;
    if (meet) this.meet(meet, motion.actAt);
    if (falls) this.fall.settle(this.points, this.root, this.clips!.skeleton);
    else if (near) {
      // Whoever sits down puts the feet to the chair one after the other.
      const on = this.seat > ON_CHAIR ? motion.stands + sits : motion.stands;
      this.step(p.dt, Math.min(on, 1), motion.walks > 0.5);
    }
    this.lead(p.dt);
    this.hang(p.dt, near && !falls && !this.shoesOff ? motion.stands : 0);
    this.write();
    p.distance = 0;
    p.dt = 0;
  }

  /** Hems follow the legs and the air; still for whoever sits, prays, lies or is far away. */
  private hang(dt: number, wanted: number): void {
    const { points, legs, drape } = this;
    const { x, z } = breeze;
    const yaw = this.group.rotation.y;
    const s = Math.sin(yaw),
      c = Math.cos(yaw);
    const wx = x - this.vx,
      wz = z - this.vz;
    const [l, r] = legs as [(typeof legs)[number], (typeof legs)[number]];
    drape.update(
      dt,
      points[l[1] * 3 + 2]! - points[l[0] * 3 + 2]!,
      points[r[1] * 3 + 2]! - points[r[0] * 3 + 2]!,
      wx * c - wz * s,
      wx * s + wz * c,
      this.spin,
      wanted,
    );
    drape.write(this.bones.data, CLOTH_AT);
  }

  /** How the body leans against what it does, and where the head goes first. */
  private weigh({ dt, distance }: MotionInput): void {
    const { x, z } = this.group.position;
    const yaw = this.group.rotation.y;
    const { root } = this;
    if (dt <= 0) return;
    let mx = x - this.wasX,
      mz = z - this.wasZ;
    const way = Math.hypot(mx, mz);
    if (this.motion!.clip === 'JumpAir') {
      const vy = (this.group.position.y - this.wasY) / dt;
      // The last picture ends on the ground: its way is cut short.
      this.fell = Math.min(vy, this.fell);
    } else this.fell = 0;
    const turned = angle(yaw - this.wasYaw);
    this.wasX = x;
    this.wasZ = z;
    this.wasYaw = yaw;
    const strange = !(way < 1);
    if (way > 0.002) {
      const steep = Math.min(
        Math.abs(this.group.position.y - this.wasY) / way,
        0.7,
      );
      this.short +=
        (1 / (1 + STEEP * steep) - this.short) * (1 - Math.exp(-dt / 0.12));
    }
    this.wasY = this.group.position.y;
    this.motion!.short = this.short;
    // Whoever walks on the spot (previews) has no place to stand on.
    // Nor whoever is carried along; a push is a way of one's own.
    const treads =
      strange ||
      (distance > 0.002 && way < distance * 0.3) ||
      (way > 0.003 + distance * 3 && this.fall.left <= 0);
    if (treads) this.plant.forget();
    this.stand.weight = treads ? 0 : 1;
    if (strange) {
      mx = mz = this.vx = this.vz = this.spin = 0;
      this.motion!.forget();
      this.drape.forget();
      this.land.set(0);
      this.fell = 0;
    }
    const e = 1 - Math.exp(-dt / 0.09);
    const ax = ((mx / dt - this.vx) * e) / dt,
      az = ((mz / dt - this.vz) * e) / dt;
    this.vx += ax * dt;
    this.vz += az * dt;
    this.spin += (turned / dt - this.spin) * e;
    const s = Math.sin(yaw),
      c = Math.cos(yaw);
    const speed = Math.hypot(this.vx, this.vz);
    const on = -(ax * s + az * c);
    // To the inner side of a curve, as fast as it is and as narrow: the way the
    // speed itself changes to the right. Turning on the spot leans nobody.
    const aside = ax * c - az * s;
    const own = this.stands;
    this.leanOn.to(
      Math.min(Math.max(on * LEAN, -LEAN_BACK), LEAN_ON) * own,
      0.1,
      dt,
    );
    this.leanAside.to(
      Math.min(Math.max(aside * CURVE, -LEAN_SIDE), LEAN_SIDE) * own,
      0.12,
      dt,
    );
    // The eyes are where one wants to go before the body is.
    const off =
      speed > 0.6 ? angle(Math.atan2(-this.vx, -this.vz) - yaw) * 0.5 : 0;
    const look = Math.abs(off) < 1.2 ? off : 0;
    this.ahead.to(
      Math.min(Math.max(look + this.spin * AHEAD, -AHEAD_MOST), AHEAD_MOST) *
        own,
      0.08,
      dt,
    );
    // Forward is a negative turn about x, to the right one about z.
    const hx = -(this.leanOn.x + this.land.x * BOWS * own) / 2,
      hz = -this.leanAside.x / 2;
    root[0] = hx;
    root[1] = 0;
    root[2] = hz;
    root[3] = Math.sqrt(1 - hx * hx - hz * hz);
    root[4] = root[5] = root[6] = 0;
  }
  private get stands(): number {
    return this.motion!.stands;
  }

  /** Hips and chest stay behind when the body turns over standing feet. */
  private twist(): void {
    const { twist } = this.plant;
    if (Math.abs(twist) < 0.01) return;
    const r = this.pose!.rotations;
    yawed(r, 4, twist * HIPS_LAG);
    yawed(r, this.ids.back * 4, -twist * (HIPS_LAG - CHEST_LAG));
    yawed(r, this.ids.chest * 4, -twist * CHEST_LAG);
  }

  /** Put the feet where they stand, and the hips where the legs reach them. */
  private step(dt: number, stands: number, walks: boolean): void {
    const { plant, stand, balls, points, turns, root, legs } = this;
    const joints = this.asset!.joints;
    const { position, rotation } = this.group;
    stand.x = position.x;
    stand.y = position.y;
    stand.z = position.z;
    stand.yaw = plant.facing = rotation.y;
    stand.walks = walks;
    stand.lands = this.land.x > 0.02;
    // The lean belongs to the body, not to the feet: they are taken back from it.
    const rx = -root[0]!,
      rz = -root[2]!,
      rw = root[3]!;
    for (let i = 0; i < 2; i += 1) {
      const b = legs[i]![3];
      unlean(points, b * 3, rx, rz, rw, balls, i * 3);
      balls[i * 3 + 1]! -= joints[b * 3 + 1]!;
      shift[i] = balls[i * 3 + 2]! * (this.short - 1);
      balls[i * 3 + 2]! += shift[i]!;
    }
    if (stand.weight > 0) {
      stand.weight = stands;
      plant.update(stand, balls, dt);
    }
    const leans = Math.abs(rx) + Math.abs(rz) > 0.002;
    let work = leans || this.short < 0.99;
    for (let i = 0; i < 2; i += 1)
      work ||=
        Math.abs(plant.x[i]!) +
          Math.abs(plant.y[i]!) +
          Math.abs(plant.z[i]!) +
          Math.abs(plant.turn[i]!) >
        0.003;
    // Paving is drawn over the ground that physics knows: then the whole body stands higher.
    this.rise +=
      (Math.min(plant.raised, 0.2) * stand.weight - this.rise) *
      (1 - Math.exp(-dt / 0.06));
    const caught = this.land.x * this.stands;
    if (!work && this.drop.x < 0.001 && this.rise < 0.001 && caught < 0.001) {
      this.drop.set(0);
      return;
    }
    // How far down the hips have to come.
    let low = 0;
    for (let i = 0; i < 2; i += 1) {
      const [thigh, calf, foot] = legs[i]!;
      const o = i * 3;
      unlean(points, foot * 3, rx, rz, rw, soles, o);
      soles[o + 2]! += shift[i]!;
      // Turned about the ball of the foot.
      const c = Math.cos(plant.turn[i]!),
        s = Math.sin(plant.turn[i]!);
      const bx = balls[o]!,
        bz = balls[o + 2]!;
      const fx = soles[o]! - bx,
        fz = soles[o + 2]! - bz;
      soles[o] = bx + fx * c + fz * s + plant.x[i]!;
      soles[o + 1]! += plant.y[i]!;
      soles[o + 2] = bz + fz * c - fx * s + plant.z[i]!;
      const long =
        (apart(points, thigh, calf) + apart(points, calf, foot)) * LEG;
      const dx = soles[o]! - points[thigh * 3]!,
        dz = soles[o + 2]! - points[thigh * 3 + 2]!;
      const high = Math.sqrt(Math.max(long * long - dx * dx - dz * dz, 0.04));
      const short = points[thigh * 3 + 1]! + this.rise - soles[o + 1]! - high;
      // Down a stair the body follows the foot on its way to the step, not when it is there.
      const lands =
        plant.down[i] || !walks
          ? 1
          : this.short < 0.97
            ? smooth(1 - balls[o + 1]! / LANDS)
            : 0;
      low = Math.max(low, short * lands);
    }
    // On a chair the hips stay where they are.
    low = Math.min(low, 0.3) * this.stands;
    this.drop.to(low, low > this.drop.x ? 0.03 : 0.07, dt);
    const up = this.rise - this.drop.x - caught;
    if (Math.abs(up) > 0.0005)
      for (let i = 4; i < points.length; i += 3) points[i]! += up;
    for (let i = 0; i < 2; i += 1) {
      const leg = legs[i]!;
      const [thigh, calf, foot, ball] = leg;
      const o = i * 3;
      reachArm(
        points,
        turns,
        leg as unknown as readonly [number, number, number],
        soles[o]!,
        soles[o + 1]!,
        soles[o + 2]!,
        two,
        0,
        LEG,
        KNEE,
      );
      this.led(thigh, two, 0);
      this.led(calf, two, 4);
      // The foot stays flat: without the lean, and turned as it stands.
      const h = plant.turn[i]! / 2;
      const sy = Math.sin(h),
        cy = Math.cos(h);
      // yaw * inverse lean
      quat[0] = cy * rx + sy * rz;
      quat[1] = sy * rw;
      quat[2] = cy * rz - sy * rx;
      quat[3] = cy * rw;
      for (const bone of [foot, ball]) {
        product(quat, 0, turns, bone * 4, two, 0);
        this.led(bone, two, 0);
      }
      this.fk(thigh, ball + 1);
    }
  }

  private led(bone: number, from: Float32Array, at: number): void {
    this.isLed[bone] = 1;
    for (let k = 0; k < 4; k += 1) this.ledTurns[bone * 4 + k] = from[at + k]!;
  }

  /** Hands that somebody asked for (`reachFor`). */
  private lead(dt: number): void {
    if (!this.arms) return;
    for (let i = 0; i < 2; i += 1) {
      const hand = this.hands[i]!;
      const k = hand.given.to(hand.want, HAND_HALF, dt);
      hand.want = 0;
      if (k < 0.004) continue;
      const { bones, palm } = this.arms[i ? 'r' : 'l'];
      const g = this.group;
      const x = hand.at.x - g.position.x,
        z = hand.at.z - g.position.z;
      const s = Math.sin(g.rotation.y),
        c = Math.cos(g.rotation.y);
      goal.set(x * c - z * s, hand.at.y - g.position.y, x * s + z * c);
      handTurn.fromArray(this.turns, bones[2] * 4);
      goal.sub(palmStep.copy(palm).applyQuaternion(handTurn));
      handAt.fromArray(this.points, ids3(bones[2]));
      goal.lerpVectors(handAt, goal, Math.min(k, 1));
      reachArm(this.points, this.turns, bones, goal.x, goal.y, goal.z, two, 0);
      this.led(bones[0], two, 0);
      this.led(bones[1], two, 4);
      handTurn.toArray(two);
      this.led(bones[2], two, 0);
      this.fk(bones[0], this.armEnds[i]);
    }
  }

  /** Blinks, glances and speech: small things on top of the clip. */
  private live(dt: number, talking: boolean): void {
    this.clock += dt;
    this.nextBlink -= dt;
    if (this.nextBlink <= 0)
      // Uneven gaps of 2 to 6 s, now and then a double blink.
      this.nextBlink =
        (this.clock * 7.31) % 1 < 0.15 ? 0.3 : 2 + ((this.clock * 3.7) % 1) * 4;
    const shut = 0.16;
    if (eyes.open) this.nextBlink = Math.max(this.nextBlink, shut + dt);
    this.blink =
      this.nextBlink < shut ? Math.sin((Math.PI * this.nextBlink) / shut) : 0;
    this.talk = damp(this.talk, talking ? 1 : 0, 4, dt);
    let yaw = 0;
    let pitch = 0;
    if (this.lookAt) {
      const g = this.group;
      const dx = this.lookAt.x - g.position.x;
      const dz = this.lookAt.z - g.position.z;
      const s = Math.sin(g.rotation.y);
      const c = Math.cos(g.rotation.y);
      const x = dx * c - dz * s;
      const z = dx * s + dz * c;
      const turn = Math.atan2(-x, -z);
      if (Math.abs(turn) < 1.75) {
        const head = g.position.y + this.points[this.ids.head * 3 + 1]! + 0.08;
        yaw = Math.min(Math.max(turn, -1.05), 1.05);
        pitch = Math.min(
          Math.max(Math.atan2(this.lookAt.y - head, Math.hypot(x, z)), -0.45),
          0.4,
        );
      }
    }
    if (!this.lookAt && this.level < 2) {
      // Nobody to look at: the eyes go ahead of the body, and there without delay.
      this.yaw = damp(this.yaw, this.ahead.x, 14, dt);
    } else this.yaw = damp(this.yaw, yaw, 4.5, dt);
    this.pitch = damp(this.pitch, pitch, 4.5, dt);
    // Somebody shorter is met with a slight bend, by tall people a little more.
    this.motion!.bend = Math.min(
      Math.max(-this.pitch - 0.03, 0) * 0.5 * this.style.bow,
      0.12,
    );
  }

  /** Lead the hands to the partner: bend first, then the arms, each time from where the clip has them. */
  touch(meet: readonly MeetSpec[], seconds: number): void {
    this.meet(meet, seconds);
    this.write();
  }
  private meet(meet: readonly MeetSpec[], seconds: number): void {
    if (!this.arms) return;
    let led = false;
    const taller = 1.41 * (this.high - (this.partner?.high ?? this.high));
    let bow = 0;
    for (const m of meet) {
      const k = this.leads(m) ? leading(m, seconds) : 0;
      if (k <= 0 || m.to === 'belly') continue;
      this.wristGoal(m, seconds, 1);
      const { bones } = this.arms[m.hand];
      const back = this.points[ids3(this.ids.back) + 1]!;
      const lever = this.points[ids3(bones[0]) + 1]! - back;
      const short = missing(this.points, bones, goal.x, goal.y, goal.z);
      bow = Math.max(bow, k * bowFor(short, lever, taller));
    }
    if (bow > 0) {
      this.bow = bow;
      this.fk();
    }
    for (const m of meet) {
      const k = this.leads(m) ? leading(m, seconds) : 0;
      if (k <= 0) continue;
      this.wristGoal(m, seconds, k);
      const { bones } = this.arms[m.hand];
      reachArm(this.points, this.turns, bones, goal.x, goal.y, goal.z, two, 0);
      this.led(bones[0], two, 0);
      this.led(bones[1], two, 4);
      this.led(bones[2], this.turns, bones[2] * 4);
      led = true;
    }
    if (led || bow > 0) this.fk();
    this.bow = 0;
    this.isLed.fill(0);
  }

  /** Is there anything to correct for this hand? */
  private leads(m: MeetSpec): boolean {
    return m.to === 'belly' ? this.belly > 0.01 : !!this.partner?.ready;
  }

  /** Where the wrist has to be (space of the rig, into `goal`), `k` of the way from the clip. */
  private wristGoal(m: MeetSpec, seconds: number, k: number): void {
    const { bones, palm } = this.arms![m.hand];
    if (m.to === 'belly') {
      goal.fromArray(this.points, ids3(bones[2]));
      goal.z -= this.belly * k;
      return;
    }
    const partner = this.partner!;
    const a = this.group.position;
    const b = partner.group.position;
    if (m.to === 'middle')
      goal.set(
        (a.x + b.x) / 2,
        (a.y + b.y) / 2 + ((m.height ?? 1) * (this.high + partner.high)) / 2,
        (a.z + b.z) / 2,
      );
    else partner.shoulder(m.hand === 'l' ? 'r' : 'l', goal);
    const x = goal.x - a.x;
    const z = goal.z - a.z;
    const s = Math.sin(this.group.rotation.y);
    const c = Math.cos(this.group.rotation.y);
    goal.set(
      x * c - z * s + (m.at?.[0] ?? 0),
      goal.y - a.y + (m.at?.[1] ?? 0) + beatAt(m, seconds),
      x * s + z * c + (m.at?.[2] ?? 0),
    );
    // The palm goes there, so the wrist stays behind it.
    handTurn.fromArray(this.turns, bones[2] * 4);
    goal.sub(palmStep.copy(palm).applyQuaternion(handTurn));
    handAt.fromArray(this.points, ids3(bones[2]));
    goal.lerpVectors(handAt, goal, k);
  }

  /** A shoulder in the world. */
  private shoulder(side: 'l' | 'r', out: Vector3): void {
    out.fromArray(this.points, ids3(this.arms![side].bones[0]));
    const s = Math.sin(this.group.rotation.y);
    const c = Math.cos(this.group.rotation.y);
    const { x, z } = out;
    out.x = x * c + z * s;
    out.z = z * c - x * s;
    out.add(this.group.position);
  }

  /** Joints and turns of the pose, and all of it to the graphics card (viewers in src/dev). */
  solve(): void {
    this.fk();
    this.write();
  }

  /** Forward kinematics: joints and turns in the axes of the body. */
  private fk(first = 0, end = this.clips!.skeleton.parents.length): void {
    const { parents } = this.clips!.skeleton;
    const { rotations, pelvis } = this.pose!;
    const { ids, offsets, points, turns, legScale, isLed, ledTurns, root } =
      this;
    const [refDrop, refAnkle, drop, ankle] = this.hipDrop as [
      number,
      number,
      number,
      number,
    ];
    for (let i = first; i < end; i += 1) {
      const q = i * 4;
      const v = i * 3;
      let x = rotations[q]!;
      let y = rotations[q + 1]!;
      let z = rotations[q + 2]!;
      let w = rotations[q + 3]!;
      const p = parents[i]!;
      if (p < 0) {
        // Lean, or a tumble, of the whole body.
        points[v] = root[4]!;
        points[v + 1] = root[5]!;
        points[v + 2] = root[6]!;
        product(root, 0, rotations, q, two, 0);
        x = two[0]!;
        y = two[1]!;
        z = two[2]!;
        w = two[3]!;
      } else {
        const px = turns[p * 4]!;
        const py = turns[p * 4 + 1]!;
        const pz = turns[p * 4 + 2]!;
        const pw = turns[p * 4 + 3]!;
        let ox = offsets[v]!;
        let oy = offsets[v + 1]!;
        let oz = offsets[v + 2]!;
        if (i === 1) {
          ox = pelvis[0]! * legScale;
          oy = (pelvis[1]! - refDrop - refAnkle) * legScale + drop + ankle;
          oz = pelvis[2]! * legScale;
        }
        // point = parent point + parent turn * offset
        const tx = 2 * (py * oz - pz * oy);
        const ty = 2 * (pz * ox - px * oz);
        const tz = 2 * (px * oy - py * ox);
        points[v] = points[p * 3]! + ox + pw * tx + py * tz - pz * ty;
        points[v + 1] = points[p * 3 + 1]! + oy + pw * ty + pz * tx - px * tz;
        points[v + 2] = points[p * 3 + 2]! + oz + pw * tz + px * ty - py * tx;
        if (i === ids.lidL || i === ids.lidR) x -= 0.045 + 0.255 * this.blink; // lids rest a little lowered
        if (i === ids.jaw)
          x -=
            this.mouth !== undefined
              ? 0.23 * this.mouth
              : 0.028 *
                this.talk *
                (0.5 +
                  0.5 * Math.sin(this.clock * 17) * Math.sin(this.clock * 5.3));
        const rx = pw * x + px * w + py * z - pz * y;
        const ry = pw * y - px * z + py * w + pz * x;
        const rz = pw * z + px * y - py * x + pz * w;
        const rw = pw * w - px * x - py * y - pz * z;
        x = rx;
        y = ry;
        z = rz;
        w = rw;
        if (i === ids.armL || i === ids.armR) {
          // Slim people hold their arms closer: a turn about the forward axis.
          const s = i === ids.armL ? this.tuck : -this.tuck;
          const c = Math.sqrt(1 - s * s);
          const ax = c * x - s * y;
          const ay = c * y + s * x;
          const az = c * z + s * w;
          const aw = c * w - s * z;
          x = ax;
          y = ay;
          z = az;
          w = aw;
        }
        if (i === ids.back && this.bow !== 0) {
          // Forward, about the axis from side to side.
          const sb = -Math.sin(this.bow / 2);
          const cb = Math.cos(this.bow / 2);
          const bx = cb * x + sb * w;
          const by = cb * y - sb * z;
          const bz = cb * z + sb * y;
          const bw = cb * w - sb * x;
          x = bx;
          y = by;
          z = bz;
          w = bw;
        }
        if (isLed[i]) {
          x = ledTurns[q]!;
          y = ledTurns[q + 1]!;
          z = ledTurns[q + 2]!;
          w = ledTurns[q + 3]!;
        }
        if (
          i === ids.neck ||
          i === ids.head ||
          i === ids.eyeL ||
          i === ids.eyeR
        ) {
          // Glance: yaw about the vertical, then pitch, shared by neck, head and eyes.
          const share = i === ids.neck ? 0.35 : i === ids.head ? 0.45 : 0.2;
          const a = (this.yaw * share) / 2;
          const b = (this.pitch * share) / 2;
          const sa = Math.sin(a);
          const ca = Math.cos(a);
          const sb = Math.sin(b);
          const cb = Math.cos(b);
          const gx = ca * sb;
          const gy = sa * cb;
          const gz = -sa * sb;
          const gw = ca * cb;
          const hx = gw * x + gx * w + gy * z - gz * y;
          const hy = gw * y - gx * z + gy * w + gz * x;
          const hz = gw * z + gx * y - gy * x + gz * w;
          const hw = gw * w - gx * x - gy * y - gz * z;
          x = hx;
          y = hy;
          z = hz;
          w = hw;
        }
        const n = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
        x *= n;
        y *= n;
        z *= n;
        w *= n;
      }
      turns[q] = x;
      turns[q + 1] = y;
      turns[q + 2] = z;
      turns[q + 3] = w;
    }
  }

  /** The bones as matrices, for the skin. */
  private write(): void {
    const { ids, points, turns } = this;
    const joints = this.asset!.joints;
    const out = this.bones.data;
    const n = turns.length / 4;
    for (let i = 0; i < n; i += 1) {
      const q = i * 4;
      const v = i * 3;
      const x = turns[q]!;
      const y = turns[q + 1]!;
      const z = turns[q + 2]!;
      const w = turns[q + 3]!;
      const m = i * 16;
      // The phone is only there while it is used.
      const s = i === ids.prop ? (this.motion!.phone > 0.5 ? 1 : 0) : 1;
      const m0 = s * (1 - 2 * (y * y + z * z));
      const m1 = s * 2 * (x * y + w * z);
      const m2 = s * 2 * (x * z - w * y);
      const m4 = s * 2 * (x * y - w * z);
      const m5 = s * (1 - 2 * (x * x + z * z));
      const m6 = s * 2 * (y * z + w * x);
      const m8 = s * 2 * (x * z + w * y);
      const m9 = s * 2 * (y * z - w * x);
      const m10 = s * (1 - 2 * (x * x + y * y));
      const jx = joints[v]!;
      const jy = joints[v + 1]!;
      const jz = joints[v + 2]!;
      out[m] = m0;
      out[m + 1] = m1;
      out[m + 2] = m2;
      out[m + 3] = 0;
      out[m + 4] = m4;
      out[m + 5] = m5;
      out[m + 6] = m6;
      out[m + 7] = 0;
      out[m + 8] = m8;
      out[m + 9] = m9;
      out[m + 10] = m10;
      out[m + 11] = 0;
      out[m + 12] = points[v]! - (m0 * jx + m4 * jy + m8 * jz);
      out[m + 13] = points[v + 1]! - (m1 * jx + m5 * jy + m9 * jz);
      out[m + 14] = points[v + 2]! - (m2 * jx + m6 * jy + m10 * jz);
      out[m + 15] = 1;
    }
    this.bones.boneTexture!.needsUpdate = true;
  }

  /** World position of a joint after the last pose update; false while loading. */
  joint(name: string, out: Vector3): boolean {
    if (!this.clips) return false;
    const i = this.clips.skeleton.names.indexOf(name) * 3;
    if (i < 0) return false;
    this.group.updateWorldMatrix(true, false);
    out
      .set(this.points[i]!, this.points[i + 1]!, this.points[i + 2]!)
      .applyMatrix4(this.group.matrixWorld);
    return true;
  }

  /**
   * The closed hand in world space after the last pose update; false while loading.
   * x along the fingers, y to the thumb's side (up, when holding a glass), the
   * origin where the hand closes round something. 'seat' is the place of the
   * person itself and 'table' the top before it, for things on the table.
   */
  grip(side: HeldSpec['hand'], out: Matrix4): boolean {
    if (side === 'seat') {
      this.group.updateWorldMatrix(true, false);
      out.copy(this.group.matrixWorld);
      return this.grips !== undefined;
    }
    if (side === 'table') {
      if (!this.mesh) return false;
      this.group.updateWorldMatrix(true, false);
      out.makeTranslation(0, TABLE_TOP + this.lift, 0);
      out.premultiply(this.group.matrixWorld);
      return true;
    }
    const grip = this.grips?.[side];
    if (!grip) return false;
    out.compose(
      handAt.fromArray(this.points, grip.bone * 3),
      handTurn.fromArray(this.turns, grip.bone * 4),
      ONE,
    );
    this.group.updateWorldMatrix(true, false);
    out.multiply(grip.step).premultiply(this.group.matrixWorld);
    return true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.mesh) this.group.remove(this.mesh);
    this.mesh = undefined;
    this.faced?.dispose();
    this.ownHair?.material.dispose();
    this.faced = undefined;
    this.motion = undefined;
    this.bones.boneTexture!.dispose();
    const { asset } = this;
    this.asset = this.shown = undefined;
    if (!asset) return;
    asset.users -= 1;
    if (asset.users > 0) return;
    // The files stay in memory; only the graphics card's copies go.
    asset.geometry.dispose();
    asset.barefoot?.geometry.dispose();
    asset.material.map?.dispose();
    asset.material.normalMap?.dispose();
    asset.material.dispose();
  }
}
