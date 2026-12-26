import {
  Box3,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Ray,
  Raycaster,
  SkinnedMesh,
  Vector2,
  Vector3,
} from 'three';
import type { Camera, Object3D } from 'three';
import { fxLoop, fxPlay } from '../../../fx/sound';
import type { FxLoop, LoopState } from '../../../fx/sound';
import { shake } from '../../../fx/screen';
import type { PlayOptions } from '../../../world/audio-engine';
import { EASY } from '../../../minigames/sports/motion';
import type { Clouds, Drops } from '../../live/fx3d';
import type { Person } from '../../live/troupe';
import {
  bench,
  bin,
  cone,
  football,
  PropShop,
  schoolBag,
  umbrella,
} from '../props';

// A rumour acted out: things and people on a round stage of about 7 m, with +z
// towards the one who watches. Level 0 is what really happened, 1 to 3 are the
// tellings. `act` moves everything until the scene stands still.

export interface Kit {
  /** Middle of the stage on the ground; the group of the set stands there. */
  at: Vector3;
  /** Who plays: the main person first, then four that look on. */
  people: Person[];
  clouds: Clouds | undefined;
  drops: Drops | undefined;
  random: () => number;
}

/** A thing nobody can walk through: middle, radius and height. */
export type Solid = readonly [x: number, z: number, r: number, h?: number];

const v = new Vector3(),
  w = new Vector3();
const box = new Box3(),
  local = new Ray(),
  inverse = new Matrix4();
const caster = new Raycaster(),
  middle = new Vector2();

/** Smooth 0 → 1 between two moments. */
export const ramp = (t: number, from: number, to: number): number => {
  const k = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return k * k * (3 - 2 * k);
};
/** Up fast, a little too far, and back: how things pop up in stories. */
export const spring = (t: number, from: number, long = 0.8): number => {
  const k = (t - from) / long;
  if (k <= 0) return 0;
  if (k >= 1) return 1;
  return 1 - Math.exp(-6 * k) * Math.cos(k * 10);
};

export abstract class RumourSet {
  readonly group = new Group();
  readonly things = new Map<string, Object3D>();
  readonly shop = new PropShop();
  level = 0;
  private before = -1;
  protected t = 0;
  private readonly loops = new Map<string, FxLoop>();
  private readonly boxes = new Map<string, Mesh[]>();
  /** How much a wrong accusation has blown a thing up. */
  private readonly grown = new Map<string, number>();

  /** Sizes of things that vanished, for the next telling. */
  private readonly gone = new Map<string, Vector3>();

  constructor(protected readonly kit: Kit) {
    this.group.name = 'npc:rumour-set';
  }

  /** Seconds until the scene stands still. */
  abstract long(level: number): number;
  /** Puts people and things where they begin. */
  protected abstract open(level: number): void;
  protected abstract act(t: number, dt: number): void;
  abstract shot(t: number, eye: Vector3, target: Vector3): void;
  abstract solids(): readonly Solid[];

  begin(level: number, shown: readonly string[]): void {
    this.level = level;
    this.before = -1;
    this.t = 0;
    this.group.position.copy(this.kit.at);
    for (const [id, o] of this.things) {
      o.visible = shown.includes(id);
      const g = this.grown.get(id);
      if (g) o.scale.divideScalar(g);
    }
    this.grown.clear();
    for (const [id, size] of this.gone) this.things.get(id)?.scale.copy(size);
    this.gone.clear();
    for (const p of this.kit.people) {
      p.lift = 0;
      p.quiet = false;
      p.stand(EASY);
    }
    this.open(level);
  }
  step(dt: number): void {
    this.before = this.t || -1;
    this.t += dt;
    this.act(this.t, dt);
  }
  get time(): number {
    return this.t;
  }

  // ---- for the scenes ----

  /** Once, when the scene passes this moment. */
  protected cue(at: number, fn: () => void): void {
    if (this.before < at && this.t >= at) fn();
  }
  protected own(id: string, o: Object3D, x = 0, z = 0, yaw = 0): Object3D {
    o.position.x = x;
    o.position.z = z;
    o.rotation.y = yaw;
    this.things.set(id, o);
    this.group.add(o);
    return o;
  }
  /** The things of every day that stand about; none of them is new. */
  protected usual(ids: readonly string[]): void {
    const { shop } = this;
    const make: Record<string, () => void> = {
      bench: () => this.own('bench', bench(shop), -4.4, -2.6, 0.5),
      bin: () => this.own('bin', bin(shop), 4.5, -2.2),
      bag: () => this.own('bag', schoolBag(shop), -3.4, 1.9, 0.6),
      cone: () => this.own('cone', cone(shop), 4.2, 1.7),
      umbrella: () => this.own('umbrella', umbrella(shop), 4.9, -3.8),
      ball: () => {
        this.own('ball', football(shop), 3.6, 2.2).position.y = 0.11;
      },
    };
    for (const id of ids) make[id]?.();
  }
  protected who(i: number): Person {
    return this.kit.people[i % this.kit.people.length]!;
  }
  protected put(i: number, x: number, z: number, yaw: number): Person {
    const { at } = this.kit;
    return this.who(i).put(at.x + x, at.z + z, yaw);
  }
  protected walk(i: number, x: number, z: number, speed: number): void {
    const { at } = this.kit;
    this.who(i).heading = undefined;
    this.who(i).go(at.x + x, at.z + z, speed);
  }
  protected watch(i: number, x: number, y: number, z: number, turn = true) {
    const { at } = this.kit;
    this.who(i).watch(at.x + x, at.y + y, at.z + z, turn);
  }
  /** A place on the stage in the world. */
  protected spot(x: number, y: number, z: number, out = v): Vector3 {
    return out.set(x, y, z).add(this.kit.at);
  }
  protected sound(
    name: string,
    x: number,
    y: number,
    z: number,
    o: PlayOptions = {},
  ) {
    const p = this.spot(x, y, z, w);
    fxPlay(name, { at: [p.x, p.y, p.z], ...o });
  }
  protected loop(
    name: string,
    state: LoopState & { at?: [number, number, number] },
  ) {
    const p = state.at
      ? this.spot(state.at[0], state.at[1], state.at[2], w)
      : undefined;
    const s: LoopState = {
      ref: 6,
      ...state,
      ...(p ? { at: [p.x, p.y, p.z] } : {}),
    };
    const l = this.loops.get(name);
    if (l) l.set(s);
    else this.loops.set(name, fxLoop(name, s));
  }
  protected endLoop(name: string, fade = 0.3) {
    this.loops.get(name)?.stop(fade);
    this.loops.delete(name);
  }
  protected dust(
    x: number,
    z: number,
    big: number,
    count = 26,
    dye = '#b9a888',
  ) {
    this.kit.clouds?.burst(this.spot(x, 0.25, z), dye, undefined, count, big);
  }
  protected thud(x: number, z: number, strength: number) {
    this.sound('fx-rumours-thump', x, 0, z, {
      gain: Math.min(1.3, 0.5 + strength),
    });
    shake(0.12 * strength, 0.5);
  }

  // ---- while it stands still ----

  hush(): void {
    for (const l of this.loops.values()) l.stop(0.12);
    this.loops.clear();
  }
  /** What lies in the middle of the picture. Small things win against big ones close by. */
  under(camera: Camera, far = 16): string | undefined {
    caster.setFromCamera(middle, camera);
    let first = Infinity;
    const hits: [string, number, number][] = [];
    for (const [id, thing] of this.things) {
      if (!thing.visible) continue;
      let list = this.boxes.get(id);
      if (!list) {
        list = [];
        thing.traverse((o) => {
          if (o instanceof Mesh && !(o instanceof SkinnedMesh)) list!.push(o);
        });
        this.boxes.set(id, list);
      }
      let near = Infinity,
        size = 0;
      for (const m of list) {
        if (m.userData.air) continue;
        // Many of one shape: the box round all of them, not round the first.
        const shape = m instanceof InstancedMesh ? m : m.geometry;
        if (!shape.boundingBox) shape.computeBoundingBox();
        box.copy(shape.boundingBox!);
        const s = m.matrixWorld.getMaxScaleOnAxis();
        // Small and thin things are easier to point at than they look.
        box.expandByScalar(0.05 / s);
        local
          .copy(caster.ray)
          .applyMatrix4(inverse.copy(m.matrixWorld).invert());
        size = Math.max(size, box.getSize(w).length() * s);
        const hit = local.intersectBox(box, v);
        if (!hit) continue;
        // A giant's box covers what stands beside it: there only its real shape counts.
        if (box.getSize(w).length() * s > 2.5) {
          const real = caster.intersectObject(m, false)[0];
          if (real) near = Math.min(near, real.distance);
          continue;
        }
        near = Math.min(
          near,
          hit.applyMatrix4(m.matrixWorld).distanceTo(caster.ray.origin),
        );
      }
      if (near < far) {
        hits.push([id, near, size]);
        first = Math.min(first, near);
      }
    }
    return hits
      .filter(([, near]) => near < first + 1.4)
      .sort((a, b) => a[2] - b[2])[0]?.[0];
  }
  /** Middle of a thing in the world. */
  middle(id: string, out: Vector3): Vector3 {
    const o = this.things.get(id);
    if (!o) return out.copy(this.kit.at).setY(this.kit.at.y + 1);
    return box.setFromObject(o).getCenter(out);
  }
  /** The rumour takes a wrong thing up: it swells. */
  swell(id: string): (k: number) => void {
    const o = this.things.get(id);
    if (!o) return () => undefined;
    const before = this.grown.get(id) ?? 1;
    const size = o.scale.x;
    this.grown.set(id, before * 1.55);
    return (k) => o.scale.setScalar(size * (1 + 0.55 * k));
  }

  /** The invented thing shrinks to nothing: call it with 1 … 0. */
  vanish(id: string): (k: number) => void {
    const o = this.things.get(id);
    if (!o) return () => undefined;
    const size = o.scale.clone();
    this.gone.set(id, size);
    return (k) => {
      o.visible = k > 0.01;
      o.scale.copy(size).multiplyScalar(Math.max(0.01, k));
    };
  }

  dispose(): void {
    this.hush();
    this.group.removeFromParent();
    this.shop.dispose();
  }
}
