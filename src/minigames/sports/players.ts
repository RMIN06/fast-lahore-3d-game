import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Matrix4,
  Skeleton,
  SkinnedMesh,
  Sphere,
  Vector3,
} from 'three';
import type { Camera, Object3D } from 'three';
import { LOD_DISTANCES, PEOPLE, loadClips, loadPerson } from '../../realism/people';
import type { PersonAsset, PersonId } from '../../realism/people';
import type { ClipSet } from '../../realism/people-clips';
import type { Body } from '../../systems/character';
import { hash } from '../../systems/npc';
import { personFor } from '../../world/character-mesh';
import type { Look } from '../../world/character-mesh';
import { BodySolver, PEOPLE_JOINTS } from './body';

// THE ONLY PLACE where the sports know which characters the game uses.
// Everything else works with a Figure: a group standing at its feet, facing
// −Z, and a solver that moves its joints.
//
// The bodies are the realistic people of src/realism/people.ts: the same files,
// geometry and material. PersonRig plays recorded clips; a stroke has to reach
// for the ball instead, so here the same skin hangs on real bones that
// BodySolver bends.

export interface Figure {
  group: Object3D;
  /** Changes once, when the person has been loaded. */
  solver: BodySolver;
  /** Per-frame work of the character itself (eyes). */
  tick?: (dt: number) => void;
  dispose: () => void;
}

export interface PlayerSpec {
  id: string;
  body: Body;
  /** Shirt colour of the team. */
  shirt: string;
  /** Seen closely from behind: somebody whose shirt has no strap marks. */
  plain?: boolean | undefined;
  /** Look of the player's own avatar, when this is "you". */
  avatar?: Omit<Look, 'outfitColor'> | undefined;
}

const eye = new Vector3();

/** Which characters are in use (stated in the report and in the tests). */
export const CHARACTERS = 'people' as const;

/**
 * Average joints of the people (m), so that a game can be played, and tested
 * without files, while the bodies are still on their way.
 */
const JOINTS: readonly (readonly [string, string, number, number, number])[] = [
  ['root', '', 0, 0, 0],
  ['pelvis', 'root', 0, 0.947, -0.003],
  ['spine_01', 'pelvis', 0, 1.035, 0.029],
  ['spine_02', 'spine_01', 0, 1.104, 0.02],
  ['spine_03', 'spine_02', 0, 1.166, 0.028],
  ['neck_01', 'spine_03', 0, 1.512, -0.012],
  ['head', 'neck_01', 0, 1.609, -0.048],
  ...(['l', 'r'] as const).flatMap((s) => {
    const o = s === 'l' ? -1 : 1;
    const row = (
      name: string,
      parent: string,
      x: number,
      y: number,
      z: number,
    ) => [`${name}_${s}`, parent, o * x, y, z] as const;
    return [
      row('clavicle', 'spine_03', 0.023, 1.437, -0.023),
      row('upperarm', `clavicle_${s}`, 0.194, 1.407, -0.018),
      row('lowerarm', `upperarm_${s}`, 0.363, 1.212, -0.017),
      row('hand', `lowerarm_${s}`, 0.497, 1.084, -0.207),
      row('thigh', 'pelvis', 0.109, 0.942, 0.008),
      row('calf', `thigh_${s}`, 0.151, 0.505, -0.027),
      row('foot', `calf_${s}`, 0.196, 0.072, -0.014),
      row('ball', `foot_${s}`, 0.199, 0.008, -0.141),
    ];
  }),
];

/** Bones as scene objects, standing in the rest pose. */
function skeletonOf(
  names: readonly string[],
  parentOf: (i: number) => number,
  at: (i: number, k: number) => number,
): Bone[] {
  const bones = names.map((name) => {
    const b = new Bone();
    b.name = name;
    return b;
  });
  bones.forEach((b, i) => {
    const p = parentOf(i);
    b.position.set(
      at(i, 0) - (p < 0 ? 0 : at(p, 0)),
      at(i, 1) - (p < 0 ? 0 : at(p, 1)),
      at(i, 2) - (p < 0 ? 0 : at(p, 2)),
    );
    if (p >= 0) bones[p]!.add(b);
  });
  return bones;
}

function standIn(): Bone[] {
  const names = JOINTS.map((j) => j[0]);
  return skeletonOf(
    names,
    (i) => names.indexOf(JOINTS[i]![1]),
    (i, k) => JOINTS[i]![(k + 2) as 2 | 3 | 4],
  );
}

const NO_FINGERS = { ...PEOPLE_JOINTS };
delete NO_FINGERS.fingers;

type Body3 = Pick<PersonAsset, 'geometry' | 'ranges'>;
const bagless = new WeakMap<PersonAsset, Body3 & { users: number }>();

/**
 * Some students carry a backpack. Nobody plays with one on, so sport uses a
 * copy of the body without it: the loose pieces behind the back and the two
 * straps are left out. People without a bag keep the shared geometry.
 */
function withoutBag({ geometry, ranges }: PersonAsset): Body3 {
  const pos = geometry.getAttribute('position'),
    index = geometry.index!;
  // Vertices at the same place belong together (seams double them).
  const same = new Map<string, number>();
  const root = new Int32Array(pos.count);
  for (let i = 0; i < pos.count; i += 1) {
    const key = `${Math.round(pos.getX(i) * 5000)},${Math.round(pos.getY(i) * 5000)},${Math.round(pos.getZ(i) * 5000)}`;
    const first = same.get(key);
    if (first === undefined) same.set(key, i);
    root[i] = first ?? i;
  }
  const find = (i: number) => {
    while (root[i] !== i) {
      root[i] = root[root[i]!]!;
      i = root[i]!;
    }
    return i;
  };
  const kept: number[] = [];
  let bags = 0;
  const cut = ranges.map(({ start, count }) => {
    for (let i = start; i < start + count; i += 3) {
      const a = find(index.getX(i));
      root[find(index.getX(i + 1))] = a;
      root[find(index.getX(i + 2))] = find(a);
    }
    const size = new Map<number, { n: number; lo: Vector3; hi: Vector3 }>();
    for (let i = start; i < start + count; i += 1) {
      const v = index.getX(i),
        r = find(v);
      let b = size.get(r);
      if (!b)
        size.set(
          r,
          (b = {
            n: 0,
            lo: new Vector3().setScalar(9),
            hi: new Vector3().setScalar(-9),
          }),
        );
      b.n += 1;
      eye.fromBufferAttribute(pos, v);
      b.lo.min(eye);
      b.hi.max(eye);
    }
    const drop = new Set<number>();
    for (const [r, { lo, hi }] of size)
      if (lo.z > 0.05 && lo.y > 0.85 && hi.y < 1.55 && hi.x - lo.x > 0.15)
        drop.add(r);
    if (drop.size) {
      bags += 1;
      for (const [r, { n, lo, hi }] of size)
        if (
          n < 1200 &&
          lo.y > 0.95 &&
          lo.y < 1.2 &&
          hi.y > 1.4 &&
          Math.min(-lo.x, hi.x) < 0.13 &&
          Math.max(-lo.x, hi.x) > 0.4
        )
          drop.add(r);
    }
    const from = kept.length;
    for (let i = start; i < start + count; i += 3)
      if (!drop.has(find(index.getX(i))))
        kept.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
    return { start: from, count: kept.length - from };
  });
  if (!bags) return { geometry, ranges };
  const g = new BufferGeometry();
  for (const [name, a] of Object.entries(geometry.attributes))
    g.setAttribute(name, a.clone());
  g.setIndex(
    new BufferAttribute(
      new (pos.count > 65535 ? Uint32Array : Uint16Array)(kept),
      1,
    ),
  );
  return { geometry: g, ranges: cut };
}

/** A dive reaches further than somebody standing. */
const BOUNDS = new Sphere(new Vector3(0, 0.9, 0), 1.9);
/** Where people.ts keeps the two tints in the bone texture. */
const TINT_AT = 15 * 16 * 4;
const NEUTRAL = 0.72;

class PersonFigure implements Figure {
  readonly group = new Group();
  solver: BodySolver;
  private asset: PersonAsset | undefined;
  private shape: (Body3 & { users: number }) | undefined;
  private skeleton: Skeleton | undefined;
  private lids: Bone[] = [];
  private level = 1;
  private gone = false;
  private clock: number;
  private blinkIn: number;

  constructor(
    readonly person: PersonId,
    private readonly shirt: string,
    private readonly skin: string | undefined,
    seed: number,
  ) {
    this.group.name = `player:${person}`;
    this.solver = new BodySolver(standIn()[0]!, NO_FINGERS, 1.75);
    this.clock = seed * 40;
    this.blinkIn = 1 + seed * 4;
  }

  async load(): Promise<void> {
    const clips = await loadClips();
    const asset = await loadPerson(this.person);
    if (!this.gone) this.attach(asset, clips);
  }

  private attach(asset: PersonAsset, clips: ClipSet) {
    const { names, parents } = clips.skeleton;
    const { joints } = asset;
    asset.users += 1;
    this.asset = asset;
    let shape = bagless.get(asset);
    if (!shape) bagless.set(asset, (shape = { ...withoutBag(asset), users: 0 }));
    shape.users += 1;
    this.shape = shape;
    const bones = skeletonOf(
      names,
      (i) => parents[i]!,
      (i, k) => joints[i * 3 + k]!,
    );
    const skeleton = new Skeleton(
      bones,
      bones.map((_, i) =>
        new Matrix4().makeTranslation(
          -joints[i * 3]!,
          -joints[i * 3 + 1]!,
          -joints[i * 3 + 2]!,
        ),
      ),
    );
    skeleton.computeBoneTexture();
    // The material reads cloth and skin tint after the last bone.
    const data = skeleton.boneMatrices as Float32Array;
    const cloth = new Color(this.shirt);
    const own = PEOPLE[this.person].skin;
    const tone = this.skin ? new Color(this.skin).toArray() : own;
    cloth.toArray().forEach((v, k) => {
      data[TINT_AT + k] = v / NEUTRAL;
      data[TINT_AT + 4 + k] = tone[k]! / own[k]!;
    });
    this.skeleton = skeleton;
    this.lids = bones.filter((b) => b.name.startsWith('lid_'));
    // The phone in the right hand stays away during sport.
    bones.find((b) => b.name === 'prop_r')?.scale.setScalar(0);

    const mesh = new SkinnedMesh(shape.geometry, asset.material);
    mesh.name = `person:${this.person}`;
    mesh.add(bones[0]!);
    mesh.bind(skeleton, new Matrix4());
    mesh.boundingSphere = BOUNDS;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.onBeforeRender = (_r, _s, camera) => this.range(this.choose(camera));
    mesh.onBeforeShadow = (_r, _o, camera) =>
      this.range(Math.max(this.choose(camera), 1));
    this.group.add(mesh);
    this.solver = new BodySolver(
      bones[0]!,
      PEOPLE_JOINTS,
      PEOPLE[this.person].height,
    );
  }

  private choose(camera: Camera): number {
    eye.setFromMatrixPosition(camera.matrixWorld);
    const e = this.group.matrixWorld.elements;
    const d = Math.hypot(eye.x - e[12]!, eye.y - e[13]! - 1, eye.z - e[14]!);
    // The third, coarsest body is for crowds: on a field its arms are missed.
    const near = LOD_DISTANCES[1] * (this.level === 0 ? 1.08 : 1);
    this.level = d < near ? 0 : 1;
    return this.level;
  }
  private range(level: number) {
    const { geometry, ranges } = this.shape!;
    geometry.setDrawRange(ranges[level]!.start, ranges[level]!.count);
  }

  tick(dt: number) {
    this.clock += dt;
    this.blinkIn -= dt;
    if (this.blinkIn <= 0) this.blinkIn = 2 + ((this.clock * 3.7) % 1) * 4;
    const shut = 0.16;
    const blink =
      this.blinkIn < shut ? Math.sin((Math.PI * this.blinkIn) / shut) : 0;
    for (let i = 0; i < this.lids.length; i += 1)
      this.lids[i]!.quaternion.x = -(0.045 + 0.255 * blink);
  }

  dispose() {
    if (this.gone) return;
    this.gone = true;
    this.group.clear();
    this.skeleton?.dispose();
    const { asset } = this;
    if (!asset) return;
    const shape = this.shape!;
    shape.users -= 1;
    if (shape.users === 0 && shape.geometry !== asset.geometry)
      shape.geometry.dispose();
    asset.users -= 1;
    if (asset.users > 0) return;
    // As PersonRig does: the files stay in memory, the graphics copies go.
    asset.geometry.dispose();
    asset.material.map?.dispose();
    asset.material.normalMap?.dispose();
    asset.material.dispose();
  }
}

/** Students drawn with a backpack; its straps leave marks on the shirt. */
const WITH_BAG: readonly string[] = ['student_m2', 'student_m4', 'student_f3'];

const students = (body: Body) =>
  (Object.keys(PEOPLE) as PersonId[]).filter((id) =>
    id.startsWith(body === 'male' ? 'student_m' : 'student_f'),
  );

/** Figures for one game, freed together. */
export class Players {
  private readonly made: PersonFigure[] = [];
  private readonly loads: Promise<void>[] = [];
  private readonly used = new Map<PersonId, number>();
  private warned = false;

  figure(spec: PlayerSpec): Figure {
    const { avatar, body } = spec;
    let person: PersonId;
    const wanted =
      avatar && personFor(body, { ...avatar, outfitColor: spec.shirt });
    if (wanted && wanted in PEOPLE) person = wanted;
    else {
      // The face seen least so far; which one comes first depends on the name.
      const all = students(body);
      const plain = all.filter((x) => !WITH_BAG.includes(x));
      const cast = spec.plain && plain.length ? plain : all;
      const from = hash(spec.id) % cast.length;
      person = cast
        .map((_, i) => cast[(from + i) % cast.length]!)
        .reduce((a, b) =>
          (this.used.get(b) ?? 0) < (this.used.get(a) ?? 0) ? b : a,
        );
    }
    this.used.set(person, (this.used.get(person) ?? 0) + 1);
    const figure = new PersonFigure(
      person,
      spec.shirt,
      avatar?.skinTone,
      (hash(spec.id) % 997) / 997,
    );
    this.made.push(figure);
    // Without a browser there is nothing to load or to draw.
    if (typeof document !== 'undefined')
      this.loads.push(
        figure.load().catch((error: unknown) => {
          if (!this.warned) console.warn('Players could not be loaded:', error);
          this.warned = true;
        }),
      );
    return figure;
  }

  /** Settles when every body is there (or has failed). */
  get ready(): Promise<unknown> {
    return Promise.all(this.loads);
  }

  dispose() {
    for (const f of this.made) f.dispose();
    this.made.length = 0;
  }
}
