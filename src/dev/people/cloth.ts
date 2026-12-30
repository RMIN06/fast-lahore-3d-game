import { Quaternion, Vector3 } from 'three';
import type { BufferGeometry, SkinnedMesh } from 'three';
import { CLIP_NAMES, mixClip } from '../../realism/people-clips';
import type { ClipName, ClipSet, PoseBuffer } from '../../realism/people-clips';
import { onMat, PersonRig } from '../../realism/people';
import type { PersonAsset, PersonId } from '../../realism/people';
import { SHADES } from '../../realism/people-wear';
import { CLOTH_AT, clothStep } from '../../realism/people-cloth';
import { PRAYER_POSES } from '../../realism/people-prayer';

// Dev-only: do clothes stay on in every pose? A finished person is posed by the
// game's own rig and looked at from many sides with a small software renderer.
// Counted is what the eye would catch: inner clothes or skin coming through what
// is worn over them. Used by scripts/people-cloth.mjs and people-cloth.test.ts.

/** What a triangle belongs to, told by the mask that art/people.py writes. */
export const PARTS = [
  'skin',
  'bottom',
  'top',
  'over',
  'shoes',
  'other',
  'hair',
] as const;
export type Part = (typeof PARTS)[number];
const [SKIN, BOTTOM, TOP, OVER, SHOES, OTHER, HAIR] = PARTS.map(
  (_, i) => i,
) as [number, number, number, number, number, number, number];

/** One moment to look at: a clip at a share of its length, a frame of the prayer, or arms put somewhere. */
export interface Moment {
  name: string;
  clip: ClipName | 'Pray';
  at: number;
  hands?: 'chest' | 'mouth' | 'desk' | 'up';
}
const spread = (clip: ClipName, ...at: number[]): Moment[] =>
  at.map((t) => ({ name: `${clip} ${t}`, clip, at: t }));
const pray = (name: string, at: number): Moment => ({ name, clip: 'Pray', at });

export const MOMENTS: readonly Moment[] = [
  ...spread('Idle', 0, 0.5),
  ...spread('IdleShift', 0.5),
  ...spread('IdleLook', 0.5),
  ...spread('Walk', 0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875),
  ...spread('Jog', 0, 0.25, 0.5, 0.75),
  ...spread('Run', 0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875),
  ...spread('Sprint', 0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875),
  ...spread('Talk', 0.3, 0.7),
  ...spread('Phone', 0.5),
  ...spread('SitDown', 0.3, 0.5, 0.7),
  ...spread('SitIdle', 0, 0.5),
  ...spread('SitTalk', 0.3, 0.7),
  ...spread('StandUp', 0.3, 0.5, 0.7),
  ...spread('JumpAir', 0.5),
  ...spread('JumpLand', 0.3),
  ...spread('Turn', 0.5),
  ...spread('Kick', 0.35, 0.6),
  ...spread('Swing', 0.3, 0.6),
  pray('Pray standing', PRAYER_POSES.ready),
  pray('Pray hands raised', PRAYER_POSES.raised),
  pray('Pray folded', PRAYER_POSES.folded),
  pray('Pray half way to the bow', PRAYER_POSES.bowed - 8),
  pray('Pray bowing', PRAYER_POSES.bowed),
  pray('Pray upright', PRAYER_POSES.upright),
  pray('Pray going down 1', PRAYER_POSES.prostrate - 12),
  pray('Pray going down 2', PRAYER_POSES.prostrate - 8),
  pray('Pray going down 3', PRAYER_POSES.prostrate - 4),
  pray('Pray prostrate', PRAYER_POSES.prostrate),
  pray('Pray sitting up', PRAYER_POSES.sitting - 8),
  pray('Pray sitting', PRAYER_POSES.sitting),
  pray('Pray getting up 1', PRAYER_POSES.sitting + 5),
  pray('Pray getting up 2', PRAYER_POSES.sitting + 11),
  pray('Pray from sitting 1', PRAYER_POSES.sitting + 22),
  pray('Pray from sitting 2', PRAYER_POSES.sitting + 28),
  pray('Pray finger', PRAYER_POSES.finger),
  pray('Pray greeting right', PRAYER_POSES.right),
  { name: 'Hand on the heart', clip: 'Idle', at: 0, hands: 'chest' },
  { name: 'Cup at the mouth', clip: 'Idle', at: 0, hands: 'mouth' },
  { name: 'Cup at the mouth, sitting', clip: 'SitIdle', at: 0, hands: 'mouth' },
  { name: 'Hands on a desk', clip: 'SitIdle', at: 0, hands: 'desk' },
];
/** Both arms straight up: cheering, a ball above the head. */
export const ARMS_UP: Moment = {
  name: 'Arms up',
  clip: 'Idle',
  at: 0,
  hands: 'up',
};
if (MOMENTS.some((m) => m.clip !== 'Pray' && !CLIP_NAMES.includes(m.clip)))
  throw new Error('unknown clip');

/** A body cut into its pieces. */
export interface Dressed {
  position: Float32Array;
  uv: Uint16Array;
  mask: Uint8Array;
  index: Uint32Array;
  /** Per triangle: place in PARTS, and its connected piece. */
  part: Uint8Array;
  piece: Int32Array;
}

/** Split one level of a body into parts. */
export function dressed(
  geometry: BufferGeometry,
  range: { start: number; count: number },
  names: readonly string[],
): Dressed {
  const array = (name: string) => geometry.getAttribute(name).array;
  const position = array('position') as Float32Array;
  const mask = array('mask') as Uint8Array;
  const skinIndex = array('skinIndex') as Uint8Array;
  const skinWeight = array('skinWeight') as Uint8Array;
  const wear = geometry.getAttribute('wear')?.array;
  // Sunglasses that nobody wears are folded to nothing in the picture, not in the data.
  const index = Uint32Array.from(
    geometry
      .getIndex()!
      .array.slice(range.start, range.start + range.count)
      .filter((v) => wear?.[v * 4 + 1] !== SHADES),
  );
  // Corners at the same place are one point, whatever the picture says.
  const at = new Map<string, number>();
  const root: number[] = [];
  const point = new Int32Array(position.length / 3);
  const find = (a: number): number => {
    while (root[a] !== a) a = root[a] = root[root[a]!]!;
    return a;
  };
  // Put on to pray (src/realism/people-socks.ts): socks and a dupatta, told apart by the shade.
  const on = (v: number) => mask[v * 4 + 3]! > 127;
  for (const v of index) {
    const kind = on(v)
      ? 'on'
      : mask[v * 4]! + 256 * mask[v * 4 + 1]! + 65536 * mask[v * 4 + 2]!;
    const key = `${position[v * 3]!.toFixed(5)},${position[v * 3 + 1]!.toFixed(5)},${position[v * 3 + 2]!.toFixed(5)},${mask[v * 4 + 1]! > 127 ? 'skin' : kind}`;
    let p = at.get(key);
    if (p === undefined) {
      p = root.length;
      root.push(p);
      at.set(key, p);
    }
    point[v] = p;
  }
  for (let i = 0; i < index.length; i += 3) {
    const a = find(point[index[i]!]!);
    root[find(point[index[i + 1]!]!)] = a;
    root[find(point[index[i + 2]!]!)] = a;
  }
  const upper = new Set(
    names.flatMap((n, i) =>
      /^(clavicle|upperarm|lowerarm|spine_03)/.test(n) ? [i] : [],
    ),
  );
  const low = new Map<number, number>();
  const armed = new Map<number, number>();
  for (const v of index) {
    const r = find(point[v]!);
    low.set(r, Math.min(low.get(r) ?? 9, position[v * 3 + 1]!));
    let w = 0;
    for (let k = 0; k < 4; k += 1)
      if (upper.has(skinIndex[v * 4 + k]!)) w += skinWeight[v * 4 + k]!;
    armed.set(r, Math.max(armed.get(r) ?? 0, w));
  }
  // Hands and face are always there to be seen.
  const bareIds = new Set(
    names.flatMap((n, i) =>
      /^(hand|head|jaw|lid|eye)|_0\d_/.test(n) ? [i] : [],
    ),
  );
  const open = (v: number) => {
    let w = 0;
    for (let k = 0; k < 4; k += 1)
      if (bareIds.has(skinIndex[v * 4 + k]!)) w += skinWeight[v * 4 + k]!;
    return w > 150;
  };
  const n = index.length / 3;
  const part = new Uint8Array(n);
  const piece = new Int32Array(n);
  for (let t = 0; t < n; t += 1) {
    const v = index[t * 3]!;
    const r = find(point[v]!);
    const rough = mask[v * 4]! / 255;
    const is = (x: number) => Math.abs(rough - x) < 0.004;
    const tinted = mask[v * 4 + 2]! > 127;
    const trunk = armed.get(r)! > 60;
    piece[t] = r;
    part[t] = on(v)
      ? mask[v * 4 + 2]! > 0
        ? OVER
        : SHOES
      : mask[v * 4 + 1]! > 127
        ? open(v)
          ? OTHER
          : SKIN
        : is(0.68)
          ? HAIR
          : is(0.55) || (is(0.4) && low.get(r)! < 0.1)
            ? SHOES
            : is(0.08) || is(0.35) || is(0.2) || (is(0.8) && !tinted)
              ? OTHER
              : is(0.88) || is(0.85) || is(0.9)
                ? low.get(r)! > 1.35 && is(0.88)
                  ? OTHER
                  : OVER
                : trunk
                  ? tinted || is(0.75)
                    ? TOP
                    : OVER
                  : BOTTOM;
  }
  return {
    position,
    uv: array('uv') as Uint16Array,
    mask,
    index,
    part,
    piece,
  };
}

interface Inside {
  pose: PoseBuffer;
  turns: Float32Array;
  points: Float32Array;
  clips: ClipSet;
  motion: { phone: number };
  solve: () => void;
}

/** Someone who can be put into any of the MOMENTS. */
export class Mannequin {
  readonly rig: PersonRig;
  private readonly inner: Inside;
  constructor(
    id: PersonId,
    readonly asset: PersonAsset,
    readonly clips: ClipSet,
  ) {
    this.rig = new PersonRig(id, 0.4);
    this.rig.attach(asset, clips);
    this.inner = this.rig as unknown as Inside;
  }

  /** The posed points of the whole geometry. */
  pose(moment: Moment, out?: Float32Array): Float32Array {
    const { inner, rig } = this;
    const clip =
      moment.clip === 'Pray' ? rig.prayer() : inner.clips.clips[moment.clip];
    mixClip(
      inner.pose,
      clip,
      moment.at * (moment.clip === 'Pray' ? 1 : clip.duration * 0.99999),
      1,
    );
    inner.motion.phone = moment.clip === 'Phone' ? 1 : 0;
    inner.solve();
    if (moment.hands) this.reach(moment.hands);
    const posed = this.skin(out);
    if (moment.clip === 'Pray')
      for (let i = 1; i < posed.length; i += 3) posed[i] = onMat(posed[i]!);
    return posed;
  }

  /** The points of the geometry as the rig has them now, after `rig.move`. */
  now(out?: Float32Array): Float32Array {
    return this.skin(out);
  }

  /** Bend the right arm (both at a desk) so that the hand is where other movements will want it. */
  private reach(where: NonNullable<Moment['hands']>): void {
    const { names, parents } = this.clips.skeleton;
    const { inner } = this;
    const id = (n: string) => names.indexOf(n);
    const at = (n: string) => new Vector3().fromArray(inner.points, id(n) * 3);
    const turn = (i: number) => new Quaternion().fromArray(inner.turns, i * 4);
    const size = this.asset.joints[id('head') * 3 + 1]! / 1.55;
    for (const side of where === 'desk' || where === 'up'
      ? ['l', 'r']
      : ['r']) {
      const s = side === 'l' ? -1 : 1;
      const chest = at('spine_03');
      const head = at('head');
      const goal =
        where === 'chest'
          ? chest.clone().add(new Vector3(0.0, 0.1, -0.19).multiplyScalar(size))
          : where === 'mouth'
            ? head
                .clone()
                .add(new Vector3(0.05, -0.03, -0.2).multiplyScalar(size))
            : where === 'up'
              ? head
                  .clone()
                  .add(new Vector3(s * 0.24, 0.36, -0.04).multiplyScalar(size))
              : new Vector3(s * 0.17 * size, 0.78, chest.z - 0.36 * size);
      // Two turns, repeated: elbow by the length needed, then the shoulder towards the goal.
      for (let n = 0; n < 30; n += 1)
        for (const joint of [`lowerarm_${side}`, `upperarm_${side}`]) {
          const i = id(joint);
          const from = at(joint);
          const a = at(`hand_${side}`).sub(from).normalize();
          const b = goal.clone().sub(from).normalize();
          const q = new Quaternion().setFromUnitVectors(a, b);
          // The elbow stays low and out.
          if (joint.startsWith('upper')) {
            const line = goal.clone().sub(from).normalize();
            const elbow = at(`lowerarm_${side}`).sub(from).applyQuaternion(q);
            const flat = (v: Vector3) =>
              v.addScaledVector(line, -v.dot(line)).normalize();
            const want = flat(new Vector3(s * 0.45, -1, 0.1));
            q.premultiply(
              new Quaternion().setFromUnitVectors(flat(elbow), want),
            );
          }
          const p = turn(parents[i]!);
          const local = p.clone().invert().multiply(q).multiply(turn(i));
          const tuck = (this.rig as unknown as { tuck: number }).tuck;
          if (joint.startsWith('upper')) {
            const k = side === 'l' ? -tuck : tuck;
            local.copy(
              p
                .clone()
                .invert()
                .multiply(new Quaternion(0, 0, k, Math.sqrt(1 - k * k)))
                .multiply(q)
                .multiply(turn(i)),
            );
          }
          local.normalize().toArray(inner.pose.rotations, i * 4);
          inner.solve();
        }
    }
  }

  /** Hems that swing, as the shader moves them. */
  private hang(v: number, out: Float32Array, m: ArrayLike<number>): void {
    const wear = this.asset.geometry.getAttribute('wear')?.array;
    const much = wear?.[v * 4 + 2];
    if (!wear || !much) return;
    const g = this.asset.geometry;
    const way = wear[v * 4 + 3]!;
    const p = g.getAttribute('position').array;
    const far = clothStep(
      Array.from({ length: 5 }, (_, i) => m[CLOTH_AT + i]!),
      much,
      way,
      p[v * 3]!,
      p[v * 3 + 1]!,
    );
    const turn = (way / 255) * Math.PI * 2;
    const b = g.getAttribute('skinIndex').array;
    const w = g.getAttribute('skinWeight').array;
    for (let k = 0; k < 4; k += 1) {
      const j = b[v * 4 + k]! * 16;
      const by = (w[v * 4 + k]! / 255) * far;
      for (const c of [0, 2])
        out[v * 3 + c]! +=
          by * (m[j + c]! * Math.cos(turn) + m[j + 8 + c]! * Math.sin(turn));
    }
  }

  private skin(
    out: Float32Array = new Float32Array(
      this.asset.geometry.getAttribute('position').array.length,
    ),
  ) {
    const g = this.asset.geometry;
    const p = g.getAttribute('position').array;
    const b = g.getAttribute('skinIndex').array;
    const w = g.getAttribute('skinWeight').array;
    const m = (this.rig.group.children[0] as SkinnedMesh).skeleton.boneMatrices;
    out.fill(0);
    for (let v = 0; v < p.length / 3; v += 1) {
      const x = p[v * 3]!,
        y = p[v * 3 + 1]!,
        z = p[v * 3 + 2]!;
      for (let k = 0; k < 4; k += 1) {
        const share = w[v * 4 + k]! / 255;
        if (!share) continue;
        const j = b[v * 4 + k]! * 16;
        for (let c = 0; c < 3; c += 1)
          out[v * 3 + c]! +=
            share *
            (m[j + c]! * x +
              m[j + 4 + c]! * y +
              m[j + 8 + c]! * z +
              m[j + 12 + c]!);
      }
      this.hang(v, out, m);
    }
    return out;
  }
}

/** Looking from `turn` (0 = at the face) and `up` degrees above the horizon. */
export interface View {
  turn: number;
  up: number;
}
export const VIEWS: readonly View[] = [
  ...[0, 45, 90, 135, 180, 225, 270, 315].map((turn) => ({ turn, up: 4 })),
  ...[20, 110, 200, 290].map((turn) => ({ turn, up: 42 })),
];
const RAD = Math.PI / 180;

export function axes({ turn, up }: View) {
  const s = Math.sin(turn * RAD),
    c = Math.cos(turn * RAD),
    e = Math.sin(up * RAD),
    f = Math.cos(up * RAD);
  // Right, up and towards the viewer; people face -z.
  return {
    right: [-c, 0, -s] as const,
    top: [-s * e, f, c * e] as const,
    near: [s * f, e, -c * f] as const,
  };
}

export const PIXEL = 0.006;
const W = 330,
  H = 330;
/** Cloth this close behind (m) is what the inner thing should be under. */
const BEHIND = 0.07;

/** A plain depth buffer per layer. */
export class Lens {
  readonly sx: Float32Array;
  readonly sy: Float32Array;
  readonly sz: Float32Array;
  readonly depth = new Float32Array(W * H);
  readonly first = new Int32Array(W * H);
  readonly outer = [0, 1, 2, 3].map(() => new Float32Array(W * H));
  readonly outerId = [0, 1, 2, 3].map(() => new Int32Array(W * H));
  readonly back: Uint8Array;
  constructor(points: number, triangles: number) {
    this.sx = new Float32Array(points);
    this.sy = new Float32Array(points);
    this.sz = new Float32Array(points);
    this.back = new Uint8Array(triangles);
  }

  draw(body: Dressed, P: Float32Array, view: View): void {
    const { right, top, near } = axes(view);
    const { sx, sy, sz, depth, first, outer, outerId, back } = this;
    let mx = 0,
      my = 0,
      n = 0;
    for (const v of body.index) {
      const x = P[v * 3]!,
        y = P[v * 3 + 1]!,
        z = P[v * 3 + 2]!;
      sx[v] = (right[0] * x + right[1] * y + right[2] * z) / PIXEL;
      sy[v] = (top[0] * x + top[1] * y + top[2] * z) / PIXEL;
      sz[v] = near[0] * x + near[1] * y + near[2] * z;
      mx += sx[v]!;
      my += sy[v]!;
      n += 1;
    }
    mx = W / 2 - mx / n;
    my = H / 2 - my / n;
    depth.fill(-99);
    first.fill(-1);
    outer.forEach((o) => o.fill(-99));
    const { index, part } = body;
    for (let t = 0; t < part.length; t += 1) {
      const kind = part[t]!;
      if (kind === HAIR) continue;
      const a = index[t * 3]!,
        b = index[t * 3 + 1]!,
        c = index[t * 3 + 2]!;
      const ax = sx[a]! + mx,
        ay = sy[a]! + my,
        bx = sx[b]! + mx,
        by = sy[b]! + my,
        cx = sx[c]! + mx,
        cy = sy[c]! + my;
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(area) < 1e-9) continue;
      back[t] = area < 0 ? 1 : 0;
      const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
        x1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx))),
        y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))),
        y1 = Math.min(H - 1, Math.floor(Math.max(ay, by, cy)));
      const za = sz[a]!,
        zb = sz[b]!,
        zc = sz[c]!;
      const own = kind <= OVER && area > 0 ? outer[kind]! : undefined;
      const ownId = outerId[kind]!;
      for (let y = y0; y <= y1; y += 1)
        for (let x = x0; x <= x1; x += 1) {
          const u = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area,
            v = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area,
            w = 1 - u - v;
          if (u < 0 || v < 0 || w < 0) continue;
          const z = u * za + v * zb + w * zc;
          const i = y * W + x;
          if (z > depth[i]!) {
            depth[i] = z;
            first[i] = t;
          }
          if (own && z > own[i]!) {
            own[i] = z;
            ownId[i] = t;
          }
        }
    }
  }
}

export interface Fault {
  /** Square centimetres seen, mean of all views: inner clothes or skin through what covers them. */
  through: number;
  /** Skin that nobody saw while standing. */
  bare: number;
  /** The inside of a garment where nothing is left behind it. */
  inside: number;
}

/** Counts faults of one level of a body. */
export class Inspector {
  readonly body: Dressed;
  private readonly lens: Lens;
  /** Triangles seen from anywhere while standing still. */
  private readonly shown: Uint8Array;
  /** Triangles counted as faults in the last call of `count`. */
  readonly faults: Uint8Array;
  constructor(
    readonly who: Mannequin,
    level = 0,
  ) {
    const { geometry, ranges } = who.asset;
    this.body = dressed(geometry, ranges[level]!, who.clips.skeleton.names);
    const n = this.body.part.length;
    this.lens = new Lens(geometry.getAttribute('position').count, n);
    this.shown = new Uint8Array(n);
    this.faults = new Uint8Array(n);
    const P = who.pose(MOMENTS[0]!);
    for (const view of [
      ...VIEWS,
      ...VIEWS.map((v) => ({ turn: v.turn + 22, up: 20 })),
    ]) {
      this.lens.draw(this.body, P, view);
      for (const t of this.lens.first) if (t >= 0) this.shown[t] = 1;
    }
    // A sliver of skin at a cuff or collar comes and goes: its neighbours count as seen too.
    const near = new Set<string>();
    const key = (v: number) =>
      [0, 1, 2].map((k) => this.body.position[v * 3 + k]!.toFixed(4)).join();
    for (let ring = 0; ring < 2; ring += 1) {
      near.clear();
      for (let t = 0; t < n; t += 1)
        if (this.shown[t] && this.body.part[t] === SKIN)
          for (let k = 0; k < 3; k += 1)
            near.add(key(this.body.index[t * 3 + k]!));
      for (let t = 0; t < n; t += 1)
        if (this.body.part[t] === SKIN)
          for (let k = 0; k < 3; k += 1)
            if (near.has(key(this.body.index[t * 3 + k]!))) this.shown[t] = 1;
    }
  }

  count(moment: Moment, views = VIEWS): Fault {
    const { body, lens, shown, faults } = this;
    const P = this.who.pose(moment);
    const seen = { through: 0, bare: 0, inside: 0 };
    faults.fill(0);
    for (const view of views) {
      lens.draw(body, P, view);
      for (let i = 0; i < W * H; i += 1) {
        const t = lens.first[i]!;
        if (t < 0) continue;
        const kind = body.part[t]!;
        if (kind > OVER) continue;
        if (!shown[t]) {
          let hit = false;
          for (let k = 0; k <= OVER; k += 1)
            if (
              k !== kind &&
              k !== SKIN &&
              lens.depth[i]! - lens.outer[k]![i]! < BEHIND &&
              shown[lens.outerId[k]![i]!]
            )
              hit = true;
          if (hit) seen.through += 1;
          else if (kind === SKIN) seen.bare += 1;
          if (hit || kind === SKIN) faults[t] = 1;
        }
        if (lens.back[t] && kind !== SKIN) {
          // Looking into a sleeve or under a hem is fine as long as something is in there.
          const deeper = [SKIN, BOTTOM].some(
            (k) =>
              lens.outer[k]![i]! > -90 && lens.outer[k]![i]! < lens.depth[i]!,
          );
          if (!deeper) seen.inside += 1;
        }
      }
    }
    const k = (PIXEL * PIXEL * 1e4) / views.length;
    return {
      through: seen.through * k,
      bare: seen.bare * k,
      inside: seen.inside * k,
    };
  }
}
