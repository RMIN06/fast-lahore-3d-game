import {
  DynamicDrawUsage,
  Euler,
  InstancedMesh,
  Matrix4,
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

// Cups, books, cameras in the hands of people whose act asks for them. One
// instanced mesh per kind, made when the first one is seen, one material for all.

/** Further from the player nobody sees a cup (m). */
export const HELD_NEAR = 16;
/** Of one kind at once; there are never more people near. */
const MOST = 24;
/** Less than this nobody sees (m, and parts of a turn). */
const STILL = 1e-5;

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

export class HeldThings {
  private readonly meshes = new Map<HeldName, InstancedMesh>();
  private readonly material = new MeshStandardMaterial({
    name: 'held',
    vertexColors: true,
    roughness: 0.7,
  });
  private readonly at = new Matrix4();

  constructor(private readonly parent: Object3D) {}

  /** Every frame: first this … */
  begin(): void {
    for (const mesh of this.meshes.values()) mesh.count = 0;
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
    const mesh = this.meshOf(spec.thing);
    if (!mesh || mesh.count >= MOST || !rig.grip(spec.hand, this.at)) return;
    // A plate on the table stands still: only what moved goes to the graphics chip.
    const from = mesh.instanceMatrix.array,
      to = this.at.multiply(stepOf(spec)).elements,
      first = mesh.count * 16;
    for (let i = 0; i < 16; i += 1)
      if (Math.abs(from[first + i]! - to[i]!) > STILL) {
        mesh.setMatrixAt(mesh.count, this.at);
        mesh.instanceMatrix.needsUpdate = true;
        break;
      }
    mesh.count += 1;
  }

  /** … and this at the end. */
  end(): void {
    for (const mesh of this.meshes.values()) mesh.visible = mesh.count > 0;
  }

  private meshOf(name: HeldName): InstancedMesh | undefined {
    let mesh = this.meshes.get(name);
    if (!mesh) {
      const make = makers.get(name);
      if (!make) return undefined;
      mesh = new InstancedMesh(make(), this.material, MOST);
      mesh.name = `held:${name}`;
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      this.meshes.set(name, mesh);
      this.parent.add(mesh);
    }
    return mesh;
  }

  dispose(): void {
    for (const mesh of this.meshes.values()) {
      this.parent.remove(mesh);
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.meshes.clear();
    this.material.dispose();
  }
}
