import type { Clip, ClipSet, PoseBuffer, Skeleton59 } from './people-clips';

// How one person moves, compared with everybody else: thin people quick and
// light, heavier ones slower, with a wider stance and a little more sway, tall
// ones with longer and fewer steps, older people and guards calm. Small
// differences on top of the shared clips. The feet are placed again after every
// change, so a planted foot stays where it is. Pure maths, unit tested; nothing
// is allocated per frame.

/** Everything is a factor (1 is as recorded), unless it says otherwise. */
export interface PersonStyle {
  /** Pace of everything on the spot: breathing, talking, looking about. */
  tempo: number;
  /** Length of a step; the ground covered per cycle follows it. */
  stride: number;
  /** Side to side: hips over the standing foot, and the shoulders against them. */
  sway: number;
  /** Walking speed. */
  speed: number;
  /** Swing of the arms. */
  arms: number;
  /** Upper body leaning forward (radians); negative is back. */
  lean: number;
  /** Each foot this much further out (m, for a body of the usual size). */
  stance: number;
  /** Time it takes to sit down and to get up from a chair. */
  sitting: number;
  /** Time it takes to go down and get up in the prayer. */
  praying: number;
  /** How far one bends towards somebody shorter who is looked at. */
  bow: number;
  /**
   * How hard one runs (0 as recorded, 1 a fit student): shoulders against the
   * hips, knees up, elbows bent. Walking is not touched.
   */
  drive: number;
}

export const PLAIN_STYLE: Readonly<PersonStyle> = {
  tempo: 1,
  stride: 1,
  sway: 1,
  speed: 1,
  arms: 1,
  lean: 0,
  stance: 0,
  sitting: 1,
  praying: 1,
  bow: 1,
  drive: 0,
};

/** What is known about a body besides its height. */
export interface Build {
  /** -1 thin, 0 average, 1 heavy. */
  weight: number;
  /** Years, roughly. */
  age: number;
  /** On duty: unhurried, upright. */
  calm?: boolean;
}

/** From the sliders in art/people_data.py. */
const BUILDS: Readonly<Record<string, Build>> = {
  student_m1: { weight: 0, age: 21 },
  student_m2: { weight: 0.45, age: 21 },
  student_m3: { weight: -0.45, age: 23 },
  student_m4: { weight: -0.5, age: 21 },
  student_m5: { weight: 1, age: 22 },
  student_m6: { weight: 0.2, age: 22 },
  student_f1: { weight: -0.15, age: 20 },
  student_f2: { weight: 0.15, age: 20 },
  student_f3: { weight: -0.5, age: 21 },
  student_f4: { weight: 0.25, age: 21 },
  student_f5: { weight: -0.15, age: 20 },
  teacher: { weight: 0.55, age: 52 },
  guard: { weight: 0.3, age: 42, calm: true },
  cafe: { weight: 0.2, age: 30 },
  gardener: { weight: -0.4, age: 66 },
};
const SOMEBODY: Build = { weight: 0, age: 22 };
export const buildOf = (person: string): Build => BUILDS[person] ?? SOMEBODY;

const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);

/**
 * The style of a person. `height` in metres; `seed` (0..1) gives two people with
 * the same body their own habits.
 *
 * @example
 * styleOf(buildOf('student_m5'), 1.74, 0.5).speed; // below 1: takes their time
 */
export function styleOf(
  { weight, age, calm = false }: Build,
  height: number,
  seed: number,
): PersonStyle {
  const thin = Math.max(0, -weight);
  const heavy = Math.max(0, weight);
  // 0 for the young, 1 at about 65.
  const old = clamp((age - 35) / 30, 0, 1);
  // 1 for somebody of 1.88 m, -1 for 1.56 m.
  const tall = clamp((height - 1.72) / 0.16, -1, 1);
  const quiet = calm ? 1 : 0;
  // Three habits that have nothing to do with each other.
  const own = (k: number) => ((seed * k) % 1) * 2 - 1;
  const [a, b, c] = [own(7.13), own(13.7), own(29.3)];
  return {
    tempo: clamp(
      1 + 0.1 * thin - 0.12 * heavy - 0.12 * old - 0.08 * quiet + 0.04 * a,
      0.78,
      1.16,
    ),
    // The legs of tall people are longer already (PersonMotion): this comes on top.
    stride: clamp(
      1 +
        0.045 * tall -
        0.01 * thin -
        0.07 * heavy -
        0.09 * old -
        0.015 * quiet +
        0.02 * b,
      0.86,
      1.08,
    ),
    sway: clamp(1 - 0.2 * thin + 0.6 * heavy + 0.15 * old + 0.15 * c, 0.7, 1.7),
    speed: clamp(
      1 +
        0.07 * thin -
        0.13 * heavy +
        0.025 * tall -
        0.14 * old -
        0.07 * quiet +
        0.03 * a,
      0.8,
      1.1,
    ),
    arms: clamp(
      1 + 0.12 * thin - 0.08 * heavy - 0.3 * old - 0.15 * quiet + 0.12 * b,
      0.6,
      1.25,
    ),
    lean: 0.02 * thin - 0.03 * heavy + 0.05 * old - 0.02 * quiet + 0.012 * c,
    stance: 0.022 * heavy + 0.008 * old + 0.008 * quiet - 0.004 * thin,
    sitting: clamp(
      1 - 0.15 * thin + 0.3 * heavy + 0.35 * old + 0.1 * quiet + 0.05 * a,
      0.8,
      1.6,
    ),
    praying: clamp(
      1 - 0.12 * thin + 0.3 * heavy + 0.3 * old + 0.06 * b,
      0.84,
      1.45,
    ),
    bow: clamp(1 + 0.6 * tall, 0.4, 1.6),
    drive: clamp(
      1 + 0.1 * thin - 0.35 * heavy - 0.6 * old - 0.3 * quiet,
      0.2,
      1,
    ),
  };
}

/** Bones the style touches. */
interface Ids {
  pelvis: number;
  spine: number;
  chest: number;
  neck: number;
  armL: number;
  armR: number;
  foreL: number;
  foreR: number;
  legs: readonly {
    side: number;
    thigh: number;
    calf: number;
    foot: number;
    /** Offsets from the parent, and the lengths of the two bones. */
    hip: readonly number[];
    knee: readonly number[];
    ankle: readonly number[];
    l1: number;
    l2: number;
  }[];
}
const known = new WeakMap<Skeleton59, Ids>();
function idsOf(skeleton: Skeleton59): Ids {
  const have = known.get(skeleton);
  if (have) return have;
  const { names, joints } = skeleton;
  const id = (name: string) => names.indexOf(name);
  const step = (from: string, to: string) =>
    [0, 1, 2].map((k) => joints[id(to) * 3 + k]! - joints[id(from) * 3 + k]!);
  const made: Ids = {
    pelvis: id('pelvis'),
    spine: id('spine_01'),
    chest: id('spine_03'),
    neck: id('neck_01'),
    armL: id('upperarm_l'),
    armR: id('upperarm_r'),
    foreL: id('lowerarm_l'),
    foreR: id('lowerarm_r'),
    legs: (['l', 'r'] as const).map((s) => {
      const knee = step(`thigh_${s}`, `calf_${s}`);
      const ankle = step(`calf_${s}`, `foot_${s}`);
      return {
        side: s === 'l' ? -1 : 1,
        thigh: id(`thigh_${s}`),
        calf: id(`calf_${s}`),
        foot: id(`foot_${s}`),
        hip: step('pelvis', `thigh_${s}`),
        knee,
        ankle,
        l1: Math.hypot(...knee),
        l2: Math.hypot(...ankle),
      };
    }),
  };
  known.set(skeleton, made);
  return made;
}

/** Mean turn of both upper arms over a gait: what they swing about. */
const middles = new WeakMap<Clip, Float32Array>();
function middleOf(clip: Clip, ids: Ids): Float32Array {
  const have = middles.get(clip);
  if (have) return have;
  const mean = new Float32Array(8);
  const bones = clip.rotations.length / clip.frames / 4;
  [ids.armL, ids.armR].forEach((bone, a) => {
    for (let f = 0; f < clip.frames; f += 1)
      for (let k = 0; k < 4; k += 1)
        mean[a * 4 + k]! += clip.rotations[(f * bones + bone) * 4 + k]!;
    const n = Math.hypot(...mean.subarray(a * 4, a * 4 + 4));
    for (let k = 0; k < 4; k += 1) mean[a * 4 + k]! /= n;
  });
  middles.set(clip, mean);
  return mean;
}

// Quaternions as numbers in one scratch array: x, y, z, w.
const Q = new Float64Array(4 * 9);
const V = new Float64Array(3 * 12);
/** out = a * b */
function times(
  out: Float64Array,
  o: number,
  a: ArrayLike<number>,
  i: number,
  b: ArrayLike<number>,
  j: number,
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
/** V[o] = V[from] + turn * step */
function reach(
  o: number,
  from: number,
  turn: number,
  step: readonly number[],
): void {
  const x = Q[turn]!,
    y = Q[turn + 1]!,
    z = Q[turn + 2]!,
    w = Q[turn + 3]!;
  const sx = step[0]!,
    sy = step[1]!,
    sz = step[2]!;
  const tx = 2 * (y * sz - z * sy),
    ty = 2 * (z * sx - x * sz),
    tz = 2 * (x * sy - y * sx);
  V[o] = V[from]! + sx + w * tx + y * tz - z * ty;
  V[o + 1] = V[from + 1]! + sy + w * ty + z * tx - x * tz;
  V[o + 2] = V[from + 2]! + sz + w * tz + x * ty - y * tx;
}
/** Q[o] = the shortest turn from V[a1]-V[a0] to V[b1]-V[b0], after Q[i]. */
function follow(
  o: number,
  a0: number,
  a1: number,
  b0: number,
  b1: number,
  i: number,
): void {
  let ax = V[a1]! - V[a0]!,
    ay = V[a1 + 1]! - V[a0 + 1]!,
    az = V[a1 + 2]! - V[a0 + 2]!;
  let bx = V[b1]! - V[b0]!,
    by = V[b1 + 1]! - V[b0 + 1]!,
    bz = V[b1 + 2]! - V[b0 + 2]!;
  const la = 1 / Math.sqrt(ax * ax + ay * ay + az * az),
    lb = 1 / Math.sqrt(bx * bx + by * by + bz * bz);
  ax *= la;
  ay *= la;
  az *= la;
  bx *= lb;
  by *= lb;
  bz *= lb;
  const w = 1 + ax * bx + ay * by + az * bz;
  const x = ay * bz - az * by,
    y = az * bx - ax * bz,
    z = ax * by - ay * bx;
  const n = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
  Q[TURN] = x * n;
  Q[TURN + 1] = y * n;
  Q[TURN + 2] = z * n;
  Q[TURN + 3] = w * n;
  times(Q, o, Q, TURN, Q, i);
}
/** Places in the scratch arrays. */
const PELVIS = 0,
  THIGH = 4,
  CALF = 8,
  FOOT = 12,
  THIGH2 = 16,
  CALF2 = 20,
  TURN = 24,
  BACK = 28,
  PELVIS2 = 32;
const AT = 0,
  HIP = 3,
  KNEE = 6,
  ANKLE = 9,
  AT2 = 12,
  HIP2 = 15,
  KNEE2 = 18,
  ANKLE2 = 21;

/** out.rotations[bone] = inverse(Q[parent]) * Q[turn] */
function local(
  out: Float32Array,
  bone: number,
  parent: number,
  turn: number,
): void {
  Q[BACK] = -Q[parent]!;
  Q[BACK + 1] = -Q[parent + 1]!;
  Q[BACK + 2] = -Q[parent + 2]!;
  Q[BACK + 3] = Q[parent + 3]!;
  times(Q, TURN, Q, BACK, Q, turn);
  for (let k = 0; k < 4; k += 1) out[bone * 4 + k] = Q[TURN + k]!;
}
/** Turn a bone by a small angle about x (forward is negative) and z, in its parent's space. */
function tip(out: Float32Array, bone: number, x: number, z: number): void {
  Q[TURN] = x / 2;
  Q[TURN + 1] = 0;
  Q[TURN + 2] = z / 2;
  Q[TURN + 3] = Math.sqrt(Math.max(0, 1 - (x * x + z * z) / 4));
  times(Q, BACK, Q, TURN, out, bone * 4);
  for (let k = 0; k < 4; k += 1) out[bone * 4 + k] = Q[BACK + k]!;
}

/** Turn a bone about the upright axis of its parent. */
function swivel(out: Float32Array, bone: number, y: number): void {
  Q[TURN] = 0;
  Q[TURN + 1] = Math.sin(y / 2);
  Q[TURN + 2] = 0;
  Q[TURN + 3] = Math.cos(y / 2);
  times(Q, BACK, Q, TURN, out, bone * 4);
  for (let k = 0; k < 4; k += 1) out[bone * 4 + k] = Q[BACK + k]!;
}
/** The same turn of a bone against its parent, `more` times as far (an elbow bent further). */
function further(out: Float32Array, bone: number, more: number): void {
  const i = bone * 4;
  const sign = out[i + 3]! < 0 ? -1 : 1;
  const x = out[i]! * sign,
    y = out[i + 1]! * sign,
    z = out[i + 2]! * sign;
  const v = Math.sqrt(x * x + y * y + z * z);
  if (v < 1e-6) return;
  const half = Math.atan2(v, out[i + 3]! * sign) * more;
  const k = Math.sin(half) / v;
  out[i] = x * k;
  out[i + 1] = y * k;
  out[i + 2] = z * k;
  out[i + 3] = Math.cos(half);
}

/**
 * Somebody who runs hard: the hips turn with the leg that reaches forward and
 * the shoulders against them (rad), a foot in the air comes up so much higher
 * behind and again on its way to the front (m, and with it the knee), and the
 * elbows are bent this much further.
 */
const RUN_HIPS = 0.07,
  RUN_CHEST = 0.13,
  RUN_LIFT = 0.05,
  RUN_KNEE = 0.11,
  RUN_ELBOW = 0.36;
/** From this height of the ankle a foot is in the air, over so much it is wholly (m). */
const SWINGS = 0.2,
  SWINGS_OVER = 0.22;
/** The knee is highest at this moment of the cycle of its leg, and comes up over so much of it. */
const KNEE_AT = 0.85,
  KNEE_OVER = 0.2;

/** An ankle lower than this carries weight, one lower by CARRY all of it (m). */
const LIFTED = 0.17,
  CARRY = 0.08;
/** Shoulders lean over the standing foot (radians per metre the hips are aside). */
const ROCK = -1.5;

/**
 * Put a style on the pose of the shared clips. `stands` is how much of the
 * picture has both feet as in standing or walking (0..1), `walks` how much is a
 * gait and `free` how much may lean; `bend` leans towards somebody shorter (radians).
 */
export function applyStyle(
  out: PoseBuffer,
  { skeleton, clips }: ClipSet,
  style: Readonly<PersonStyle>,
  stands: number,
  walks: number,
  free: number,
  bend = 0,
  /** Gait cycle 0..1 (the left foot is furthest forward at 0), and how much of the picture runs. */
  phase = 0,
  runs = 0,
): void {
  if (stands <= 0) return;
  const ids = idsOf(skeleton);
  const r = out.rotations;
  const p = out.pelvis;

  // Arms: further from, or closer to, the middle of their swing.
  const swing = 1 + (style.arms - 1) * walks;
  if (swing !== 1) {
    const mean = middleOf(clips.Walk, ids);
    for (let a = 0; a < 2; a += 1) {
      const at = (a ? ids.armR : ids.armL) * 4;
      const m = a * 4;
      let dot = 0;
      for (let k = 0; k < 4; k += 1) dot += mean[m + k]! * r[at + k]!;
      const s = dot < 0 ? -1 : 1;
      let n = 0;
      for (let k = 0; k < 4; k += 1) {
        const v = mean[m + k]! + (r[at + k]! * s - mean[m + k]!) * swing;
        r[at + k] = v;
        n += v * v;
      }
      n = 1 / Math.sqrt(n);
      for (let k = 0; k < 4; k += 1) r[at + k]! *= n;
    }
  }

  const stride = 1 + (style.stride - 1) * walks;
  const stance = style.stance * stands;
  // The pelvis before and after.
  for (let k = 0; k < 4; k += 1) Q[PELVIS + k] = r[ids.pelvis * 4 + k]!;
  V[AT] = p[0]!;
  V[AT + 1] = p[1]!;
  V[AT + 2] = p[2]!;
  const more = p[0]! * (style.sway - 1) * walks;
  V[AT2] = p[0]! + more;
  V[AT2 + 2] = p[2]!;
  // Running hard: the hips go with the leg in front, the feet stay on their way.
  const drive = style.drive * runs;
  const beat = drive > 0 ? Math.cos(2 * Math.PI * phase) : 0;
  const hips = -RUN_HIPS * drive * beat;
  Q[TURN] = 0;
  Q[TURN + 1] = Math.sin(hips / 2);
  Q[TURN + 2] = 0;
  Q[TURN + 3] = Math.cos(hips / 2);
  times(Q, PELVIS2, Q, TURN, Q, PELVIS);

  // Longer steps bring the hips down, shorter ones up: a leg that carries weight
  // stays as straight as it was.
  let up = 0;
  let carried = 0.02;
  let most = Infinity;
  for (const leg of ids.legs) {
    times(Q, THIGH, Q, PELVIS, r, leg.thigh * 4);
    times(Q, CALF, Q, THIGH, r, leg.calf * 4);
    reach(HIP, AT, PELVIS, leg.hip);
    reach(KNEE, HIP, THIGH, leg.knee);
    reach(ANKLE, KNEE, CALF, leg.ankle);
    const load = clamp((LIFTED - V[ANKLE + 1]!) / CARRY, 0, 1);
    const x = V[ANKLE]! - V[HIP]!,
      y = V[HIP + 1]! - V[ANKLE + 1]!,
      z = V[ANKLE + 2]! - V[HIP + 2]!;
    const x2 = x + leg.side * stance - more,
      z2 = V[ANKLE + 2]! * stride - V[HIP + 2]!;
    const y2 = Math.sqrt(
      Math.max(0, x * x + y * y + z * z - x2 * x2 - z2 * z2),
    );
    up += (y2 - y) * load;
    carried += load;
    // Never higher than the leg that is further away can reach.
    const l = (leg.l1 + leg.l2) * 0.9995;
    const high = Math.sqrt(Math.max(0, l * l - x2 * x2 - z2 * z2)) - y;
    most = Math.min(most, high);
  }
  V[AT2 + 1] = p[1]! + Math.min(up / carried, most);

  for (const leg of ids.legs) {
    times(Q, THIGH, Q, PELVIS, r, leg.thigh * 4);
    times(Q, CALF, Q, THIGH, r, leg.calf * 4);
    times(Q, FOOT, Q, CALF, r, leg.foot * 4);
    reach(HIP, AT, PELVIS, leg.hip);
    reach(KNEE, HIP, THIGH, leg.knee);
    reach(ANKLE, KNEE, CALF, leg.ankle);
    reach(HIP2, AT2, PELVIS2, leg.hip);
    V[ANKLE2] = V[ANKLE]! + leg.side * stance;
    const air = clamp((V[ANKLE + 1]! - SWINGS) / SWINGS_OVER, 0, 1);
    V[ANKLE2 + 1] =
      V[ANKLE + 1]! + RUN_LIFT * drive * air * air * (3 - 2 * air);
    if (drive > 0) {
      const own = phase + (leg.side < 0 ? 0 : 0.5) - KNEE_AT;
      const off = Math.abs(own - Math.round(own)) / KNEE_OVER;
      if (off < 1) {
        const up = Math.cos((off * Math.PI) / 2);
        V[ANKLE2 + 1]! += RUN_KNEE * drive * up * up;
      }
    }
    V[ANKLE2 + 2] = V[ANKLE + 2]! * stride;
    // The knee: as far along and out as the lengths ask, on the side it was.
    let dx = V[ANKLE2]! - V[HIP2]!,
      dy = V[ANKLE2 + 1]! - V[HIP2 + 1]!,
      dz = V[ANKLE2 + 2]! - V[HIP2 + 2]!;
    const far = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const d = Math.min(far, (leg.l1 + leg.l2) * 0.9995);
    dx /= far;
    dy /= far;
    dz /= far;
    let kx = V[KNEE]! - V[HIP]!,
      ky = V[KNEE + 1]! - V[HIP + 1]!,
      kz = V[KNEE + 2]! - V[HIP + 2]!;
    // First its side of the old line from hip to ankle, then square to the new one.
    const ox = V[ANKLE]! - V[HIP]!,
      oy = V[ANKLE + 1]! - V[HIP + 1]!,
      oz = V[ANKLE + 2]! - V[HIP + 2]!;
    let along = (kx * ox + ky * oy + kz * oz) / (ox * ox + oy * oy + oz * oz);
    kx -= ox * along;
    ky -= oy * along;
    // A straight leg has no side of its own: knees bend forward.
    kz -= oz * along + 0.004;
    along = kx * dx + ky * dy + kz * dz;
    kx -= dx * along;
    ky -= dy * along;
    kz -= dz * along;
    const side = 1 / Math.sqrt(kx * kx + ky * ky + kz * kz);
    along = (leg.l1 * leg.l1 - leg.l2 * leg.l2 + d * d) / (2 * d);
    const wide = Math.sqrt(Math.max(0, leg.l1 * leg.l1 - along * along)) * side;
    V[KNEE2] = V[HIP2]! + dx * along + kx * wide;
    V[KNEE2 + 1] = V[HIP2 + 1]! + dy * along + ky * wide;
    V[KNEE2 + 2] = V[HIP2 + 2]! + dz * along + kz * wide;
    follow(THIGH2, HIP, KNEE, HIP2, KNEE2, THIGH);
    follow(CALF2, KNEE, ANKLE, KNEE2, ANKLE2, CALF);
    local(r, leg.thigh, PELVIS2, THIGH2);
    local(r, leg.calf, THIGH2, CALF2);
    local(r, leg.foot, CALF2, FOOT);
  }
  p[0] = V[AT2]!;
  p[1] = V[AT2 + 1]!;
  if (drive > 0) {
    for (let k = 0; k < 4; k += 1) r[ids.pelvis * 4 + k] = Q[PELVIS2 + k]!;
    // The shoulders against the hips; the eyes stay on the way.
    const chest = RUN_CHEST * drive * beat;
    swivel(r, ids.spine, (chest - hips) * 0.5);
    swivel(r, ids.chest, (chest - hips) * 0.5);
    swivel(r, ids.neck, -chest * 0.8);
    further(r, ids.foreL, 1 + RUN_ELBOW * drive);
    further(r, ids.foreR, 1 + RUN_ELBOW * drive);
  }

  // The upper body: lean, a bend towards someone, shoulders over the hips.
  const lean = (style.lean * (0.4 + 0.6 * walks) + bend * (1 - walks)) * free;
  const rock = more * ROCK;
  if (lean !== 0 || rock !== 0) {
    tip(r, ids.spine, -lean * 0.6, rock);
    tip(r, ids.chest, -lean * 0.4, 0);
    // The eyes stay on the way ahead.
    tip(r, ids.neck, lean * 0.7, -rock * 0.8);
  }
}
