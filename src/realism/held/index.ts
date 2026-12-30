import {
  BufferGeometry,
  Euler,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from 'three';
import type { Object3D } from 'three';
import type { HeldSpec } from '../acts/types';
import type { PersonRig } from '../people';
import { CAFE_HELD } from './cafe';
import { PHOTO_HELD } from './photo';
import { SOCIAL_HELD } from './social';
import { STUDY_HELD } from './study';
import type { HeldMaker, HeldName, HeldRecord } from './types';

export type { HeldMaker, HeldName, HeldRecord } from './types';

// Cups, books, cameras in the hands of people whose act asks for them. Made
// when the first one is seen; one shape for each kind, one material for all.

/** Further from the player nobody sees a cup (m). */
export const HELD_NEAR = 15;
/** Of one kind at once; there are never more people near. */
const MOST = 24;

const makers = new Map<HeldName, HeldMaker>();
/** Add things; only tests and tools call this, the game's own are all here already. */
export function registerHeld(record: HeldRecord): void {
  for (const [name, make] of Object.entries(record))
    makers.set(name as HeldName, make);
}
for (const record of [PHOTO_HELD, SOCIAL_HELD, CAFE_HELD, STUDY_HELD])
  registerHeld(record);
export const heldNames = (): HeldName[] => [...makers.keys()];
export const heldMaker = (name: HeldName): HeldMaker | undefined =>
  makers.get(name);

/** The step from the hand to the thing, worked out once per spec. */
const steps = new WeakMap<HeldSpec, Matrix4>();
function stepOf(spec: HeldSpec): Matrix4 {
  let step = steps.get(spec);
  if (!step) {
    const [x, y, z] = spec.at ?? [0, 0, 0];
    const [a, b, c] = (spec.turn ?? [0, 0, 0]).map((d) => (d * Math.PI) / 180);
    step = new Matrix4().compose(
      new Vector3(x, y, z),
      new Quaternion().setFromEuler(new Euler(a, b, c)),
      new Vector3(1, 1, 1),
    );
    steps.set(spec, step);
  }
  return step;
}

/** One kind: its shape, and a mesh for each one that was ever seen at once. */
interface Kind {
  shape: BufferGeometry;
  meshes: Mesh[];
  used: number;
}

const heldSurface = () =>
  new MeshStandardMaterial({
    name: 'held',
    vertexColors: true,
    roughness: 0.7,
  });

/**
 * Has the shader of everything in a hand, before anybody holds something: without it
 * the first cup in sight stopped the game for more than a second.
 */
export const heldSample = (): Mesh => {
  const mesh = new Mesh(new BufferGeometry(), heldSurface());
  mesh.receiveShadow = true;
  return mesh;
};

/**
 * Every thing is a small mesh of its own. Instances would save calls, but their
 * places are a buffer that must be written while the graphics chip still reads
 * the last picture from it; the wait cost a third of all frames in a full cafe.
 * Here nothing is sent but a matrix, and what lies behind the player is not drawn.
 */
export class HeldThings {
  private readonly kinds = new Map<HeldName, Kind>();
  private readonly material = heldSurface();
  private readonly at = new Matrix4();

  constructor(private readonly parent: Object3D) {}

  /** Every frame: first this … */
  begin(): void {
    for (const kind of this.kinds.values()) kind.used = 0;
  }

  /**
   * … then everybody near the player, after they moved …
   * `spread` is what else lies in front of them; a thing that their act takes
   * from there is left to the act.
   */
  add(rig: PersonRig, spread?: readonly HeldSpec[]): void {
    const { motion } = rig;
    if (!motion) return;
    const { held } = motion;
    for (let i = 0; i < held.length; i += 1)
      if (motion.holds(held[i]!)) this.put(rig, held[i]!);
    if (!spread) return;
    for (let i = 0; i < spread.length; i += 1) {
      const { thing } = spread[i]!;
      let taken = false;
      for (let k = 0; k < held.length; k += 1)
        taken ||= held[k]!.thing === thing;
      if (!taken) this.put(rig, spread[i]!);
    }
  }

  private put(rig: PersonRig, spec: HeldSpec): void {
    const kind = this.kindOf(spec.thing);
    if (!kind || kind.used >= MOST || !rig.grip(spec.hand, this.at)) return;
    const mesh = (kind.meshes[kind.used] ??= this.make(spec.thing, kind.shape));
    kind.used += 1;
    mesh.matrix.multiplyMatrices(this.at, stepOf(spec));
    mesh.matrixWorldNeedsUpdate = true;
  }

  /** … and this at the end. */
  end(): void {
    for (const { meshes, used } of this.kinds.values())
      for (let i = 0; i < meshes.length; i += 1) meshes[i]!.visible = i < used;
  }

  private kindOf(name: HeldName): Kind | undefined {
    let kind = this.kinds.get(name);
    if (!kind) {
      const make = makers.get(name);
      if (!make) return undefined;
      kind = { shape: make(), meshes: [], used: 0 };
      this.kinds.set(name, kind);
    }
    return kind;
  }

  private make(name: HeldName, shape: BufferGeometry): Mesh {
    const mesh = new Mesh(shape, this.material);
    mesh.name = `held:${name}`;
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true;
    this.parent.add(mesh);
    return mesh;
  }

  dispose(): void {
    for (const { shape, meshes } of this.kinds.values()) {
      this.parent.remove(...meshes);
      shape.dispose();
    }
    this.kinds.clear();
    this.material.dispose();
  }
}
