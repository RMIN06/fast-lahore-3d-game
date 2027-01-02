import { skinOf } from '../../systems/wardrobe';
import { useAppStore } from '../../state/app-store';
import { wearOwnFace } from '../../world/own-figure';
import { dyeHair, hairMesh } from '../../realism/own-face';
import type { HairMesh, OwnFace } from '../../realism/own-face';
import {
  Bone,
  Color,
  Group,
  Matrix4,
  Skeleton,
  SkinnedMesh,
  Sphere,
  Vector3,
} from 'three';
import type { Camera, MeshStandardMaterial, Object3D } from 'three';
import {
  LOD_DISTANCES,
  PEOPLE,
  personSurface,
  SCARF_AT,
  loadClips,
  loadPerson,
} from '../../realism/people';
import type { PersonAsset, PersonId } from '../../realism/people';
import type { ClipSet } from '../../realism/people-clips';
import { writeWear } from '../../realism/people-wear';
import type { Wear } from '../../systems/wardrobe';
import type { Body } from '../../systems/character';
import { hash } from '../../systems/npc';
import { SUITED } from '../../systems/students';
import { Bib } from './bib';
import type { BibLook } from './bib';
import { shadeBodies } from '../../realism/contact-shade';
import { personFor } from '../../world/character-mesh';
import type { Look } from '../../world/character-mesh';
import { BodySolver, PEOPLE_JOINTS } from './body';
import { cleanShirt, forSport } from './outfit';
import type { Outfit } from './outfit';
import { TrackPants } from './trackpants';
import type { PantsLook } from './trackpants';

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
  /** False while the body is still on its way. */
  readonly ready?: boolean;
  /** Part of the shape that is drawn from close by (`setDrawRange`). */
  readonly nearest?: { start: number; count: number } | undefined;
  /** Per-frame work of the character itself (eyes). */
  tick?: (dt: number) => void;
  dispose: () => void;
  /** A helmet, while it is on: hair of the player's own picture stays under it. */
  hat?: Object3D | undefined;
}

export interface PlayerSpec {
  id: string;
  body: Body;
  /** Shirt colour of the team. */
  shirt: string;
  /** Look of the player's own avatar, when this is "you". */
  avatar?: Omit<Look, 'outfitColor'> | undefined;
  /** Somebody in particular instead of a student (a teacher). */
  person?: PersonId;
  /** A training bib over the shirt, in the colour and with the number of the team. */
  bib?: BibLook | undefined;
  /** Track pants instead of jeans; under a long kameez nothing changes. */
  pants?: PantsLook | undefined;
}

const eye = new Vector3();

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

export interface Kit extends Outfit {
  users: number;
  /** Shirt without the shadow of the bag; undefined = the shared material. */
  clean: MeshStandardMaterial | undefined;
}
/** Bodies made ready for sport, shared by everybody with the same face. */
const kits = new WeakMap<PersonAsset, Kit>();

/** The body of this person made ready; `leaveKit` when it is not worn any more. */
export function takeKit(asset: PersonAsset, names: readonly string[]): Kit {
  const { joints } = asset;
  let shape = kits.get(asset);
  if (!shape) {
    const o = forSport(
      asset,
      (name, k) => joints[names.indexOf(name) * 3 + k]!,
    );
    const clean = o.bag ? cleanShirt(asset.material, asset) : undefined;
    shape = { ...o, users: 0, clean };
    kits.set(asset, shape);
  }
  shape.users += 1;
  return shape;
}
export function leaveKit(asset: PersonAsset, shape: Kit) {
  shape.users -= 1;
  if (shape.users > 0) return;
  if (shape.geometry !== asset.geometry) shape.geometry.dispose();
  shape.clean?.map?.dispose();
  shape.clean?.dispose();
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
  private shape: Kit | undefined;
  private skeleton: Skeleton | undefined;
  private lids: Bone[] = [];
  private bib: Bib | undefined;
  private pants: TrackPants | undefined;
  private level = 1;
  private gone = false;
  private mesh: SkinnedMesh | undefined;
  private ownFace: OwnFace | undefined;
  private faced: MeshStandardMaterial | undefined;
  private ownHair: HairMesh | undefined;
  /** A helmet, while it is on: hair stays under it. */
  hat: Object3D | undefined;
  /** Stops looking for another picture. */
  unface?: () => void;
  /** Bones by name, for the shade under the feet (src/realism/contact-shade.ts). */
  private named: ReadonlyMap<string, Bone> | undefined;
  private clock: number;
  private blinkIn: number;

  constructor(
    readonly person: PersonId,
    private readonly shirt: string,
    private readonly skin: string | undefined,
    seed: number,
    private readonly bibLook?: BibLook,
    private readonly pantsLook?: PantsLook,
    private readonly wear?: Wear,
  ) {
    this.group.name = `player:${person}`;
    this.solver = new BodySolver(standIn()[0]!, NO_FINGERS, 1.75);
    this.clock = seed * 40;
    this.blinkIn = 1 + seed * 4;
  }

  get ready(): boolean {
    return this.skeleton !== undefined;
  }

  get nearest() {
    return this.shape?.ranges[0];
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
    const shape = (this.shape = takeKit(asset, names));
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
    this.named = new Map(bones.map((b) => [b.name, b]));
    shadeBodies.add(this);
    // The material reads cloth and skin tint after the last bone.
    const data = skeleton.boneMatrices as Float32Array;
    const own = PEOPLE[this.person].skin;
    const tone = this.skin ? new Color(this.skin).toArray() : own;
    const of = (name: string) => joints.subarray(names.indexOf(name) * 3);
    const { cloth } = writeWear(
      data,
      SCARF_AT,
      {
        person: this.person,
        outfit: new Color(this.shirt),
        skin: new Color().fromArray(tone),
        wear: this.wear,
      },
      {
        shoulder: of('upperarm_l'),
        elbow: of('lowerarm_l'),
        wrist: of('hand_l'),
      },
    );
    cloth.toArray().forEach((v, k) => {
      data[TINT_AT + k] = v / NEUTRAL;
      data[TINT_AT + 4 + k] = tone[k]! / own[k]!;
    });
    this.skeleton = skeleton;
    this.lids = bones.filter((b) => b.name.startsWith('lid_'));
    // The phone in the right hand stays away during sport.
    bones.find((b) => b.name === 'prop_r')?.scale.setScalar(0);

    const mesh = new SkinnedMesh(shape.geometry, shape.clean ?? asset.material);
    mesh.name = `person:${this.person}`;
    mesh.add(bones[0]!);
    mesh.bind(skeleton, new Matrix4());
    mesh.boundingSphere = BOUNDS;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.onBeforeRender = (_r, _s, camera) => this.range(this.choose(camera));
    mesh.onBeforeShadow = (_r, _o, camera) =>
      this.range(Math.max(this.choose(camera), 1));
    this.mesh = mesh;
    this.face(this.ownFace);
    this.group.add(mesh);
    if (this.bibLook) {
      this.bib = new Bib(shape, this.bibLook, skeleton);
      this.bib.mesh.boundingSphere = BOUNDS;
      this.group.add(this.bib.mesh);
    }
    if (this.pantsLook && !shape.long) {
      this.pants = new TrackPants(shape, this.pantsLook, skeleton);
      this.pants.mesh.boundingSphere = BOUNDS;
      this.group.add(this.pants.mesh);
    }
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

  joint(name: string, out: Vector3): boolean {
    const bone = this.named?.get(name);
    if (!bone) return false;
    out.setFromMatrixPosition(bone.matrixWorld);
    return true;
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

  /** The face of the player's own picture on this one (own-face.ts). */
  face(own: OwnFace | undefined) {
    this.ownFace = own;
    const skin = this.shape?.clean ?? this.asset?.material;
    if (!this.mesh || !skin) return;
    this.faced?.dispose();
    this.faced = own && personSurface(skin.map, skin.normalMap, own);
    this.mesh.material = this.faced ?? skin;
    this.ownHair?.removeFromParent();
    this.ownHair?.material.dispose();
    this.ownHair = own && hairMesh(own, this.mesh, () => !!this.hat?.visible);
    if (this.ownHair) this.mesh.add(this.ownHair);
    dyeHair(this.ownHair, this.wear?.hair);
  }

  dispose() {
    if (this.gone) return;
    this.gone = true;
    this.unface?.();
    this.faced?.dispose();
    this.ownHair?.material.dispose();
    shadeBodies.delete(this);
    this.group.clear();
    this.bib?.dispose();
    this.pants?.dispose();
    this.skeleton?.dispose();
    const { asset } = this;
    if (!asset) return;
    leaveKit(asset, this.shape!);
    asset.users -= 1;
    if (asset.users > 0) return;
    // As PersonRig does: the files stay in memory, the graphics copies go.
    asset.geometry.dispose();
    asset.material.map?.dispose();
    asset.material.normalMap?.dispose();
    asset.material.dispose();
  }
}

const students = (body: Body) =>
  (Object.keys(PEOPLE) as PersonId[]).filter(
    (id) =>
      id !== SUITED[body] &&
      id.startsWith(body === 'male' ? 'student_m' : 'student_f'),
  );

/** Figures for one game, freed together. */
/** Bodies of players that are still being downloaded. */
const coming = new Set<Promise<void>>();
/**
 * Is every player of the running game there? Games wait with the start, and
 * the crowd is asked for after the players: on a slow line they share it.
 */
export const playersHere = (): boolean => coming.size === 0;

export class Players {
  private readonly made: PersonFigure[] = [];
  private readonly loads: Promise<void>[] = [];
  private readonly used = new Map<PersonId, number>();
  private warned = false;

  figure(spec: PlayerSpec): Figure {
    const { avatar, body } = spec;
    let person: PersonId;
    const wanted =
      avatar &&
      personFor(body, {
        ...avatar,
        outfitColor: spec.shirt,
        // Nobody plays in a suit or a long dress.
        wear: { ...avatar.wear, suit: undefined },
      });
    if (spec.person && spec.person in PEOPLE) person = spec.person;
    else if (wanted && wanted in PEOPLE) person = wanted;
    else {
      // The face seen least so far; which one comes first depends on the name.
      const cast = students(body);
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
      avatar && skinOf(avatar),
      (hash(spec.id) % 997) / 997,
      spec.bib,
      spec.pants,
      // The shirt of a team has no print; scarf, trousers and glasses are one's own.
      avatar?.wear &&
        (avatar as Partial<Look>).outfitColor?.toLowerCase() !==
          spec.shirt.toLowerCase()
        ? { ...avatar.wear, cloth: undefined }
        : avatar?.wear,
    );
    if (avatar && avatar === useAppStore.getState().profile?.avatar)
      figure.unface = wearOwnFace(figure, person, skinOf(avatar));
    this.made.push(figure);
    // Without a browser there is nothing to load or to draw.
    if (typeof document !== 'undefined') {
      const load = figure
        .load()
        .catch((error: unknown) => {
          if (!this.warned) console.warn('Players could not be loaded:', error);
          this.warned = true;
        })
        .finally(() => coming.delete(load));
      coming.add(load);
      this.loads.push(load);
    }
    return figure;
  }

  /** Settles when every body is there (or has failed). */
  get ready(): Promise<unknown> {
    return Promise.all(this.loads);
  }

  dispose() {
    for (const load of this.loads) coming.delete(load);
    for (const f of this.made) f.dispose();
    this.made.length = 0;
  }
}
