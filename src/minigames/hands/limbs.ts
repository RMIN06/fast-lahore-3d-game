import { skinOf } from '../../systems/wardrobe';
import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Matrix4,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  Vector3,
} from 'three';
import type { Camera } from 'three';
import { loadClips, loadPerson, PEOPLE, SCARF_AT } from '../../realism/people';
import type { PersonAsset, PersonId } from '../../realism/people';
import type { ClipSet } from '../../realism/people-clips';
import { writeWear } from '../../realism/people-wear';
import type { Body } from '../../systems/character';
import type { Avatar } from '../../systems/save';
import { personFor } from '../../world/character-mesh';

// The player's own arms and legs from close up: the skin, sleeves and shoes of
// the player's own body (the same files as everybody else), cut off at the
// shoulders and hips and hung on bones that reach for things. A game says
// where a hand takes hold, which way the fingers point and where the palm
// looks; elbows, wrists and fingers follow from that.

export type Side = 'l' | 'r';
/** Bend of the three joints of each finger; the thumb: bend, and across the palm. */
export interface Grip {
  index: readonly [number, number, number];
  middle: readonly [number, number, number];
  ring: readonly [number, number, number];
  pinky: readonly [number, number, number];
  thumb: readonly [bend: number, tip: number, across: number];
  /** What touches the thing: metres from the wrist along the fingers and out of the palm. */
  touch: readonly [along: number, out: number];
}
const all = (
  a: number,
  b: number,
  c: number,
  thumb: Grip['thumb'],
  touch: Grip['touch'],
): Grip => ({
  index: [a, b, c],
  middle: [a, b, c],
  ring: [a, b, c],
  pinky: [a, b, c],
  thumb,
  touch,
});
export const GRIPS = {
  /** Hangs loosely. */
  loose: all(0.25, 0.3, 0.2, [0.1, 0.1, 0.1], [0.09, 0.02]),
  /** Flat on something. */
  flat: all(-0.12, 0.04, 0.04, [-0.1, 0, -0.15], [0.1, 0.014]),
  /** Round a bar of about three centimetres. */
  bar: all(0.95, 1.2, 0.75, [0.55, 0.5, 0.75], [0.085, 0.036]),
  /** Round a thin handle. */
  handle: all(1.15, 1.45, 0.9, [0.7, 0.6, 0.8], [0.083, 0.028]),
  /** Thumb and first finger hold something small, the others are bent away. */
  pinch: {
    index: [0.72, 0.78, 0.4],
    middle: [0.86, 0.9, 0.45],
    ring: [1.05, 1.1, 0.6],
    pinky: [1.1, 1.15, 0.6],
    thumb: [0.35, 0.35, 0.75],
    touch: [0.118, 0.058],
  },
  /** All five tips round a lid or a knob. */
  claw: {
    index: [0.42, 0.62, 0.4],
    middle: [0.4, 0.62, 0.42],
    ring: [0.42, 0.66, 0.42],
    pinky: [0.46, 0.7, 0.42],
    thumb: [0.15, 0.3, 0.8],
    touch: [0.122, 0.06],
  },
  /** Round a bottle or a torch. */
  bottle: all(0.62, 0.85, 0.55, [0.3, 0.4, 0.7], [0.09, 0.05]),
  /** One finger out. */
  point: {
    index: [0, 0.05, 0.05],
    middle: [1.1, 1.3, 0.8],
    ring: [1.15, 1.35, 0.8],
    pinky: [1.15, 1.35, 0.8],
    thumb: [0.5, 0.4, 0.6],
    touch: [0.185, 0.02],
  },
  fist: all(1.35, 1.55, 1, [0.65, 0.7, 0.7], [0.08, 0.03]),
} satisfies Record<string, Grip>;
export type GripName = keyof typeof GRIPS;

const FINGERS = ['index', 'middle', 'ring', 'pinky'] as const;
const SIDES = ['l', 'r'] as const;
const V = () => new Vector3();
const Q = () => new Quaternion();
const m = new Matrix4();
const a = V(),
  b = V(),
  c = V(),
  d = V(),
  e = V(),
  f = V(),
  g = V(),
  h = V();
const q0 = Q(),
  q1 = Q(),
  q2 = Q();
const DOWN = new Vector3(0, -1, 0);

/** Turn whose first axis is x and whose second is as near to y as it can be. */
function frame(out: Quaternion, x: Vector3, y: Vector3): Quaternion {
  e.copy(x).normalize();
  f.crossVectors(e, y);
  if (f.lengthSq() < 1e-8) f.set(e.y, -e.x, 0.001);
  f.normalize();
  g.crossVectors(f, e);
  return out.setFromRotationMatrix(m.makeBasis(e, g, f));
}

interface Chain {
  bones: Bone[];
  axis: Vector3;
}
interface Limb {
  /** Upper arm or thigh, forearm or shin, hand or foot. */
  one: Bone;
  two: Bone;
  end: Bone;
  long: [number, number];
  rest: [Quaternion, Quaternion];
  axis: Vector3;
}
interface Hand extends Limb {
  fingers: Chain[];
  thumb: Bone[];
  /** Where fingers and palm look at rest. */
  dir: Vector3;
  palm: Vector3;
  thumbAxis: Vector3;
  handRest: Quaternion;
}

/** Where a hand is or goes to: the thing it touches, in the world. */
export class Reach {
  readonly at = V();
  /** Where the fingers point, and where the palm looks. */
  readonly fingers = new Vector3(0, 0, -1);
  readonly palm = new Vector3(0, -1, 0);
  grip: GripName = 'loose';
  /** Where the elbow points; left out: down and outwards. */
  elbow: Vector3 | undefined;
}

class Arm {
  readonly goal = new Reach();
  /** Free: the hand hangs below the picture. */
  free = true;
  key = '';
  t = 1;
  long = 0.3;
  readonly from = { wrist: V(), q: Q() };
  /** Where the wrist is going to. */
  readonly target = { wrist: V(), q: Q() };
  readonly wrist = V();
  readonly q = Q();
  readonly bend = new Float32Array(15);
  /** Shaking of the arm under effort (m). */
  strain = 0;
}

/** Leg: where the sole stands and which way the toes point. */
export class Tread {
  on = false;
  readonly hip = V();
  readonly at = V();
  readonly toes = new Vector3(0, 0, -1);
  readonly knee = new Vector3(0, 0, -1);
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Keeps only what hangs on the arms and legs, in one small mesh. */
export function cutLimbs(
  {
    geometry,
    ranges,
    joints,
  }: Pick<PersonAsset, 'geometry' | 'ranges' | 'joints'>,
  names: readonly string[],
): BufferGeometry {
  const keep = names.map((n) =>
    /^(upperarm|lowerarm|hand|index|middle|ring|pinky|thumb|thigh|calf|foot|ball)_/.test(
      n,
    ),
  );
  const index = geometry.index!,
    si = geometry.getAttribute('skinIndex'),
    sw = geometry.getAttribute('skinWeight');
  // Which arm or leg a corner belongs to; trousers join both in the middle.
  const limb = names.map((n) => /^(thigh|calf|foot|ball)_/.test(n));
  const own = (v: number): string | undefined => {
    let mine = 0,
      most = 0,
      of = '';
    for (let k = 0; k < 4; k += 1) {
      const j = si.getComponent(v, k),
        w = sw.getComponent(v, k);
      if (!keep[j]) continue;
      mine += w;
      if (w > most) {
        most = w;
        of = `${limb[j]}${names[j]!.at(-1)}`;
      }
    }
    return mine > 0.55 ? of : undefined;
  };
  const { start, count } = ranges[0]!;
  // The tail of a long shirt hangs on the thighs: without its body it is only a
  // rag, so the legs come without it. Unless the trousers are of the same cloth.
  const mask = geometry.getAttribute('mask');
  const dyed = (v: readonly number[]) =>
    v.every((x) => mask.getComponent(x, 2) > 0.5);
  let plain = 0,
    shins = 0;
  for (let i = start; i < start + count; i += 3) {
    const v = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (!v.every((x) => /^calf_/.test(names[si.getX(x)]!))) continue;
    shins += 1;
    if (!dyed(v)) plain += 1;
  }
  const bare = plain > shins * 0.5;
  const map = new Map<number, number>(),
    order: number[] = [],
    tri: number[] = [];
  for (let i = start; i < start + count; i += 3) {
    const v = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    const of = own(v[0]!);
    if (!of || own(v[1]!) !== of || own(v[2]!) !== of) continue;
    if (bare && of.startsWith('true') && dyed(v)) continue;
    for (const x of v) {
      let to = map.get(x);
      if (to === undefined) {
        to = order.length;
        map.set(x, to);
        order.push(x);
      }
      tri.push(to);
    }
  }
  const out = new BufferGeometry();
  for (const name of [
    'position',
    'normal',
    'uv',
    'mask',
    'wear',
    'skinIndex',
  ]) {
    if (!geometry.hasAttribute(name)) continue;
    const from = geometry.getAttribute(name) as BufferAttribute;
    const array = new (from.array.constructor as Float32ArrayConstructor)(
      order.length * from.itemSize,
    );
    order.forEach((v, i) => {
      for (let k = 0; k < from.itemSize; k += 1)
        array[i * from.itemSize + k] = from.array[v * from.itemSize + k]!;
    });
    out.setAttribute(
      name,
      new BufferAttribute(array, from.itemSize, from.normalized),
    );
  }
  // What hung on the chest hangs on the arm alone now.
  const weight = new Float32Array(order.length * 4);
  order.forEach((v, i) => {
    let sum = 0;
    for (let k = 0; k < 4; k += 1)
      if (keep[si.getComponent(v, k)]) sum += sw.getComponent(v, k);
    for (let k = 0; k < 4; k += 1)
      weight[i * 4 + k] = keep[si.getComponent(v, k)]
        ? sw.getComponent(v, k) / sum
        : 0;
  });
  out.setAttribute('skinWeight', new BufferAttribute(weight, 4));
  out.setIndex(tri);
  return closeEnds(out, tri, joints, names);
}

/**
 * The cut at shoulder and hip is ragged. A smooth piece of sleeve or trouser
 * goes on from it, away from the hand, and is closed at its end.
 */
function closeEnds(
  from: BufferGeometry,
  tri: readonly number[],
  joints: ArrayLike<number>,
  names: readonly string[],
): BufferGeometry {
  const at = from.getAttribute('position'),
    si = from.getAttribute('skinIndex'),
    sw = from.getAttribute('skinWeight');
  const place = (n: string) =>
    new Vector3().fromArray(joints as number[], names.indexOf(n) * 3);
  // Corners at the same place are one corner: the seams of the cloth are no edge.
  const same = new Map<string, number>();
  const id = Array.from({ length: at.count }, (_, i) => {
    const key = [at.getX(i), at.getY(i), at.getZ(i)]
      .map((x) => Math.round(x * 5000))
      .join();
    const known = same.get(key);
    if (known === undefined) same.set(key, i);
    return known ?? i;
  });
  const edges = new Map<string, [number, number]>();
  for (let i = 0; i < tri.length; i += 3)
    for (let k = 0; k < 3; k += 1) {
      const u = tri[i + k]!,
        v = tri[i + ((k + 1) % 3)]!;
      if (id[u] === id[v]) continue;
      const back = `${id[v]}:${id[u]}`;
      if (edges.has(back)) edges.delete(back);
      else edges.set(`${id[u]}:${id[v]}`, [u, v]);
    }
  const ends = (
    ['upperarm_l', 'upperarm_r', 'thigh_l', 'thigh_r'] as const
  ).map((name) => {
    const arm = name.startsWith('upper');
    const top = place(name),
      next = place(
        name.replace('upperarm', 'lowerarm').replace('thigh', 'calf'),
      );
    const long = next.distanceTo(top);
    return {
      bone: names.indexOf(name),
      family: arm ? /^(upperarm|lowerarm)_/ : /^(thigh|calf)_/,
      side: name.at(-1)!,
      top,
      dir: top.clone().sub(next).normalize(),
      // Sleeves go on far behind the picture, trousers only up to the belt.
      more: arm ? 0.34 : 0.12,
      low: (arm ? -0.45 : -0.95) * long,
      rim: [] as [number, number][],
    };
  });
  const p = new Vector3();
  const along = (i: number, e: (typeof ends)[number]) =>
    p
      .fromBufferAttribute(at as BufferAttribute, i)
      .sub(e.top)
      .dot(e.dir);
  const boneOf = (i: number) => {
    let best = 0;
    for (let k = 1; k < 4; k += 1)
      if (sw.getComponent(i, k) > sw.getComponent(i, best)) best = k;
    return names[si.getComponent(i, best)]!;
  };
  for (const edge of edges.values()) {
    const bone = boneOf(edge[0]);
    const end = ends.find((e) => e.family.test(bone) && bone.at(-1) === e.side);
    if (end && along(edge[0], end) > end.low && along(edge[1], end) > end.low)
      end.rim.push(edge);
  }
  // New corners: copies of the rim, pushed out along the bone, and one for the end.
  const copy: { of: number; at: Vector3; normal: Vector3; bone: number }[] = [];
  const more = [...tri];
  const first = at.count;
  for (const end of ends) {
    if (!end.rim.length) continue;
    const ring = new Map<string, number>();
    const add = (of: number, far: number, wide: number) => {
      const d = along(of, end);
      const round = p.clone().addScaledVector(end.dir, -d);
      const normal = round.clone().normalize();
      if (wide < 1)
        normal.addScaledVector(end.dir, 1.2 * (1 - wide)).normalize();
      copy.push({
        of,
        at: end.top
          .clone()
          .addScaledVector(end.dir, far)
          .addScaledVector(round, wide),
        normal,
        bone: end.bone,
      });
      return first + copy.length - 1;
    };
    const corner = (i: number, step: number) => {
      // Of its own for each corner of the cloth, or its pattern smears.
      const key = `${i}:${step}`;
      let n = ring.get(key);
      if (n === undefined) {
        n = step === 0 ? add(i, end.more * 0.8, 0.95) : add(i, end.more, 0.6);
        ring.set(key, n);
      }
      return n;
    };
    for (const [u, v] of end.rim) {
      const a0 = corner(u, 0),
        b0 = corner(v, 0),
        a1 = corner(u, 1),
        b1 = corner(v, 1);
      more.push(v, u, a0, v, a0, b0);
      more.push(b0, a0, a1, b0, a1, b1);
      const tip = add(u, end.more * 1.05, 0);
      copy.at(-1)!.normal.copy(end.dir);
      more.push(b1, a1, tip);
    }
  }
  if (!copy.length) return from;
  const out = new BufferGeometry();
  for (const name of Object.keys(from.attributes)) {
    const old = from.getAttribute(name) as BufferAttribute,
      n = old.itemSize;
    const array = new (old.array.constructor as Float32ArrayConstructor)(
      (first + copy.length) * n,
    );
    array.set(old.array as Float32Array);
    copy.forEach(({ of }, i) => {
      for (let k = 0; k < n; k += 1)
        array[(first + i) * n + k] = old.array[of * n + k]!;
    });
    out.setAttribute(name, new BufferAttribute(array, n, old.normalized));
  }
  copy.forEach((c, i) => {
    const n = first + i;
    out.getAttribute('position').setXYZ(n, c.at.x, c.at.y, c.at.z);
    out.getAttribute('normal').setXYZ(n, c.normal.x, c.normal.y, c.normal.z);
    out.getAttribute('skinIndex').setXYZW(n, c.bone, 0, 0, 0);
    out.getAttribute('skinWeight').setXYZW(n, 1, 0, 0, 0);
  });
  out.setIndex(more);
  from.dispose();
  return out;
}

/** Where people.ts keeps the two tints in the bone texture. */
const TINT_AT = 15 * 16 * 4,
  NEUTRAL = 0.72;

export class OwnLimbs {
  /** In the world: positions given to it are world positions. */
  readonly root = new Group();
  readonly l = new Arm();
  readonly r = new Arm();
  readonly legs = { l: new Tread(), r: new Tread() };
  /** How far the shoulders are below, behind and beside the eyes (m). */
  readonly shoulders = { down: 0.3, back: 0.1, side: 0.24 };
  /** Below 1 the arms are thinner (and shorter): a wide sleeve is huge right before the eyes. */
  thin = 1;
  /** How much longer an arm may get. Too little, and its end shows where a hand is far away. */
  most = 1.28;
  private hands: Record<Side, Hand> | undefined;
  private feet: Record<Side, Limb> | undefined;
  private asset: PersonAsset | undefined;
  private geometry: BufferGeometry | undefined;
  private skeleton: Skeleton | undefined;
  private mesh: SkinnedMesh | undefined;
  private gone = false;
  private scale = 1;
  private clock = 0;
  private readonly right = V();
  private readonly up = V();
  private readonly ahead = V();
  private readonly eye = V();
  readonly person: PersonId;

  constructor(
    private readonly avatar: Avatar,
    private readonly shirt: string = avatar.outfitColor,
  ) {
    this.root.name = 'own-limbs';
    this.person = personFor(avatar.body as Body, {
      ...avatar,
      outfitColor: shirt,
    });
    this.skin = skinOf(avatar);
    if (typeof document !== 'undefined')
      void this.load().catch((error: unknown) =>
        console.warn('Own hands could not be loaded:', error),
      );
  }
  private readonly skin: string;
  get ready() {
    return this.mesh !== undefined;
  }

  private async load() {
    const clips = await loadClips();
    const asset = await loadPerson(this.person);
    if (!this.gone) this.attach(asset, clips);
  }

  attach(asset: PersonAsset, clips: ClipSet) {
    const { names, parents } = clips.skeleton;
    const { joints } = asset;
    asset.users += 1;
    this.asset = asset;
    this.scale = PEOPLE[this.person].height / 1.75;
    const place = (i: number, out = V()) => out.fromArray(joints, i * 3);
    const id = (n: string) => names.indexOf(n);
    const bones = names.map((name) => {
      const bone = new Bone();
      bone.name = name;
      return bone;
    });
    // Each arm and leg begins at its own shoulder or hip.
    const first = /^(upperarm|thigh)_/;
    bones.forEach((bone, i) => {
      place(i, bone.position);
      const p = parents[i]!;
      if (first.test(names[i]!) || p < 0) this.root.add(bone);
      else {
        bone.position.sub(place(p, a));
        bones[p]!.add(bone);
      }
    });
    this.geometry = cutLimbs(asset, names);
    const skeleton = new Skeleton(
      bones,
      bones.map((_, i) => {
        place(i, a);
        return new Matrix4().makeTranslation(-a.x, -a.y, -a.z);
      }),
    );
    skeleton.computeBoneTexture();
    const data = skeleton.boneMatrices as Float32Array;
    const own = PEOPLE[this.person].skin,
      tone = new Color(this.skin).toArray();
    const { wear, outfitColor } = this.avatar;
    const cloth = writeWear(
      data,
      SCARF_AT,
      {
        person: this.person,
        outfit: new Color(this.shirt),
        skin: new Color(this.skin),
        // A borrowed shirt has no print.
        wear: this.shirt === outfitColor ? wear : { ...wear, cloth: undefined },
        own: true,
      },
      {
        shoulder: joints.subarray(id('upperarm_l') * 3),
        elbow: joints.subarray(id('lowerarm_l') * 3),
        wrist: joints.subarray(id('hand_l') * 3),
      },
    ).cloth.toArray();
    // Hands may go below the feet: far under zero means "no floor" here.
    data[TINT_AT + 3] = -1000;
    for (let k = 0; k < 3; k += 1) {
      data[TINT_AT + k] = cloth[k]! / NEUTRAL;
      data[TINT_AT + 4 + k] = tone[k]! / own[k]!;
    }
    this.skeleton = skeleton;
    const mesh = (this.mesh = new SkinnedMesh(this.geometry, asset.material));
    mesh.name = 'own-limbs';
    mesh.userData.shared = true;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.bind(skeleton, new Matrix4());
    this.root.add(mesh);

    const limb = (one: string, two: string, end: string, hinge: Vector3) => {
      const A = place(id(one)),
        B = place(id(two)),
        C = place(id(end));
      const u = B.clone().sub(A),
        w = C.clone().sub(B);
      return {
        one: bones[id(one)]!,
        two: bones[id(two)]!,
        end: bones[id(end)]!,
        long: [u.length(), w.length()] as [number, number],
        rest: [
          frame(Q(), u, hinge).invert(),
          frame(Q(), w, hinge).invert(),
        ] as [Quaternion, Quaternion],
        axis: w.clone().normalize(),
      };
    };
    const across = new Vector3(1, 0, 0);
    const hand = (s: Side): Hand => {
      const wrist = place(id(`hand_${s}`));
      const dir = place(id(`middle_01_${s}`))
        .sub(wrist)
        .normalize();
      const side = place(id(`index_01_${s}`)).sub(place(id(`pinky_01_${s}`)));
      side.addScaledVector(dir, -side.dot(dir)).normalize();
      const palm = new Vector3().crossVectors(dir, side).normalize();
      if (palm.x * (s === 'r' ? 1 : -1) > 0) palm.negate();
      const chain = (name: string) =>
        ['01', '02', '03'].map((n) => bones[id(`${name}_${n}_${s}`)]!);
      return {
        ...limb(`upperarm_${s}`, `lowerarm_${s}`, `hand_${s}`, across),
        fingers: FINGERS.map((name) => {
          const from = place(id(`${name}_01_${s}`)),
            to = place(id(`${name}_03_${s}`))
              .sub(from)
              .normalize();
          return {
            bones: chain(name),
            axis: new Vector3().crossVectors(to, palm).normalize(),
          };
        }),
        thumb: chain('thumb'),
        dir,
        palm,
        thumbAxis: new Vector3().crossVectors(side, palm).normalize(),
        handRest: frame(Q(), dir, palm).invert(),
      };
    };
    this.hands = { l: hand('l'), r: hand('r') };
    const leg = (s: Side) =>
      limb(`thigh_${s}`, `calf_${s}`, `foot_${s}`, new Vector3(-1, 0, 0));
    this.feet = { l: leg('l'), r: leg('r') };
    this.update(0);
  }

  /** The eyes: arms come out of the picture's lower edge. */
  look(camera: Camera) {
    const e = camera.matrixWorld.elements;
    this.eye.set(e[12]!, e[13]!, e[14]!);
    this.right.set(e[0]!, e[1]!, e[2]!).normalize();
    this.up.set(e[4]!, e[5]!, e[6]!).normalize();
    this.ahead.set(-e[8]!, -e[9]!, -e[10]!).normalize();
  }

  /** This hand takes hold; `key` names the hold, a new one is reached for in `long` seconds. */
  hold(side: Side, key: string, long = 0.35): Reach {
    const arm = this[side];
    if (arm.key !== key || arm.free) {
      arm.from.wrist.copy(arm.wrist);
      arm.from.q.copy(arm.q);
      arm.t = 0;
      arm.long = Math.max(0.01, long);
      arm.key = key;
      arm.free = false;
      arm.strain = 0;
    }
    return arm.goal;
  }
  /** Down and out of the picture. */
  rest(side: Side, long = 0.4) {
    const arm = this[side];
    if (arm.free) return;
    arm.free = true;
    arm.key = '';
    arm.from.wrist.copy(arm.wrist);
    arm.from.q.copy(arm.q);
    arm.t = 0;
    arm.long = long;
    arm.strain = 0;
  }
  /**
   * What a hand brings along: a thing put where the hand is going to is moved to
   * where the hand is now. Call after `update`; the thing has no turned parent.
   */
  bring(side: Side, position: Vector3, turn: Quaternion) {
    const arm = this[side];
    if (arm.free || arm.t >= 1 || !this.hands) return;
    q0.copy(arm.target.q).invert().premultiply(arm.q);
    position.sub(arm.target.wrist).applyQuaternion(q0).add(arm.wrist);
    turn.premultiply(q0);
  }
  /** The hand has got there. */
  there(side: Side) {
    return !this[side].free && this[side].t >= 1;
  }

  update(dt: number) {
    this.clock += dt;
    const { hands, feet, mesh } = this;
    if (!hands || !feet || !mesh) {
      for (const s of SIDES)
        this[s].t = Math.min(1, this[s].t + dt / this[s].long);
      return;
    }
    for (const s of SIDES) {
      this.arm(dt, s, this[s], hands[s]);
      this.leg(this.legs[s], feet[s]);
    }
  }

  private arm(dt: number, s: Side, arm: Arm, hand: Hand) {
    const { goal } = arm,
      out = s === 'r' ? 1 : -1,
      k = this.scale;
    arm.t = Math.min(1, arm.t + dt / arm.long);
    const w = smooth(arm.t);
    const grip: Grip = GRIPS[arm.free ? 'loose' : goal.grip];
    if (arm.free) {
      // Beside the hips, a hand's width under the picture.
      h.copy(this.eye)
        .addScaledVector(this.right, out * 0.3)
        .addScaledVector(this.up, -0.52)
        .addScaledVector(this.ahead, 0.16);
      a.copy(this.ahead).addScaledVector(this.up, 0.15);
      b.copy(this.right).multiplyScalar(-out);
      frame(q0, a, b).multiply(hand.handRest);
    } else {
      frame(q0, goal.fingers, goal.palm).multiply(hand.handRest);
      // From the thing back to the wrist.
      a.copy(hand.dir).multiplyScalar(grip.touch[0] * k);
      a.addScaledVector(hand.palm, grip.touch[1] * k).applyQuaternion(q0);
      h.copy(goal.at).sub(a);
    }
    if (arm.strain) {
      const t = this.clock * 31 + (s === 'r' ? 1.7 : 0);
      h.x += Math.sin(t) * arm.strain;
      h.y += Math.sin(t * 1.37) * arm.strain;
    }
    arm.target.wrist.copy(h);
    arm.target.q.copy(q0);
    arm.wrist.lerpVectors(arm.from.wrist, h, w);
    // A hand moves in a little arc, not along a ruler.
    if (w < 1) arm.wrist.addScaledVector(this.up, 0.05 * Math.sin(Math.PI * w));
    arm.q.copy(arm.from.q).slerp(q0, w);

    // Shoulder; it comes along when the arm is too short.
    const { shoulders } = this,
      reach = (hand.long[0] + hand.long[1]) * 0.985;
    c.copy(this.eye)
      .addScaledVector(this.right, out * shoulders.side * k)
      .addScaledVector(this.up, -shoulders.down * k)
      .addScaledVector(this.ahead, -shoulders.back);
    a.subVectors(arm.wrist, c);
    // Too far: the arm grows by a fifth, which nobody sees; then the shoulder comes along.
    const big = Math.min(this.most, Math.max(this.thin, a.length() / reach));
    hand.one.scale.setScalar(big);
    hand.end.scale.setScalar(1 / big);
    if (a.length() > reach * big)
      c.copy(arm.wrist).addScaledVector(a.normalize(), -reach * big);
    if (goal.elbow && !arm.free) b.copy(goal.elbow);
    else
      b.copy(this.right)
        .multiplyScalar(out)
        .addScaledVector(this.up, -1)
        .addScaledVector(this.ahead, -0.25);
    this.bend(hand, c, arm.wrist, b, q1, q2, big);
    // Half of the wrist's turning happens in the forearm, as in a real arm.
    q0.copy(q2).invert().multiply(arm.q);
    const { axis } = hand;
    let twist =
      2 * Math.atan2(q0.x * axis.x + q0.y * axis.y + q0.z * axis.z, q0.w);
    if (twist > Math.PI) twist -= 2 * Math.PI;
    if (twist < -Math.PI) twist += 2 * Math.PI;
    q2.multiply(q0.setFromAxisAngle(axis, twist * 0.6));
    hand.two.quaternion.copy(q1).invert().multiply(q2);
    hand.end.quaternion.copy(q2).invert().multiply(arm.q);

    // Fingers close on the way, last of all.
    const speed = dt > 0 ? 1 - Math.exp(-dt * (arm.t > 0.55 ? 16 : 7)) : 1;
    const { bend } = arm;
    let n = 0;
    for (let i = 0; i < 4; i += 1) {
      const { bones, axis: hinge } = hand.fingers[i]!,
        want = grip[FINGERS[i]!];
      for (let j = 0; j < 3; j += 1, n += 1) {
        bend[n]! += (want[j]! - bend[n]!) * speed;
        bones[j]!.quaternion.setFromAxisAngle(hinge, bend[n]!);
      }
    }
    for (let j = 0; j < 3; j += 1, n += 1)
      bend[n]! += (grip.thumb[j]! - bend[n]!) * speed;
    const [t1, t2, t3] = hand.thumb;
    // Across the palm: round the line of the fingers; then it bends.
    t1!.quaternion
      .setFromAxisAngle(hand.dir, out * bend[14]!)
      .multiply(q0.setFromAxisAngle(hand.thumbAxis, bend[12]!));
    t2!.quaternion.setFromAxisAngle(hand.thumbAxis, bend[13]! * 0.8);
    t3!.quaternion.setFromAxisAngle(hand.thumbAxis, bend[13]!);
  }

  /** Two bones from `from` to `to`; the turns of both in the world. */
  private bend(
    l: Limb,
    from: Vector3,
    to: Vector3,
    pole: Vector3,
    upper: Quaternion,
    lower: Quaternion,
    big = 1,
  ) {
    a.subVectors(to, from);
    const la = l.long[0] * big,
      lb = l.long[1] * big,
      far = Math.min(Math.max(a.length(), (la + lb) * 0.2), (la + lb) * 0.999);
    a.normalize();
    d.copy(pole).addScaledVector(a, -pole.dot(a));
    if (d.lengthSq() < 1e-6) d.copy(DOWN).addScaledVector(a, a.y);
    d.normalize();
    const cos = Math.min(
        1,
        Math.max(-1, (la * la + far * far - lb * lb) / (2 * la * far)),
      ),
      sin = Math.sqrt(1 - cos * cos);
    // The hinge, then the directions of both bones.
    const hinge = V0.crossVectors(d, a);
    const one = V1.copy(a).multiplyScalar(cos).addScaledVector(d, sin),
      two = V2.copy(a)
        .multiplyScalar(far)
        .addScaledVector(one, -la)
        .normalize();
    frame(upper, one, hinge).multiply(l.rest[0]);
    frame(lower, two, hinge).multiply(l.rest[1]);
    l.one.position.copy(from);
    l.one.quaternion.copy(upper);
    l.two.quaternion.copy(upper).invert().multiply(lower);
  }

  private leg(leg: Tread, foot: Limb) {
    // Not in use: folded away at the hip, too small to be seen.
    foot.one.scale.setScalar(leg.on ? 1 : 1e-4);
    if (!leg.on) {
      foot.one.position.copy(this.eye).addScaledVector(this.ahead, -1);
      return;
    }
    // The ankle is over the sole.
    c.copy(leg.toes).normalize();
    b.set(0, 1, 0).addScaledVector(c, -c.y).normalize();
    h.copy(leg.at).addScaledVector(b, 0.085).addScaledVector(c, -0.1);
    this.bend(foot, leg.hip, h, leg.knee, q1, q2);
    // At rest the toes point to −z.
    d.copy(c).negate();
    a.crossVectors(b, d);
    q0.setFromRotationMatrix(m.makeBasis(a, b, d));
    foot.end.quaternion.copy(q2).invert().multiply(q0);
  }

  dispose() {
    if (this.gone) return;
    this.gone = true;
    this.root.removeFromParent();
    this.geometry?.dispose();
    this.skeleton?.dispose();
    const { asset } = this;
    if (!asset) return;
    asset.users -= 1;
    if (asset.users > 0) return;
    // As PersonRig does: the files stay in memory, the graphics copies go.
    asset.geometry.dispose();
    asset.material.map?.dispose();
    asset.material.normalMap?.dispose();
    asset.material.dispose();
  }
}
const V0 = V(),
  V1 = V(),
  V2 = V();
