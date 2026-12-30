import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Clip, Skeleton59 } from './people-clips';

// The daily prayer as an animation: raising the hands, standing with folded hands,
// bowing with a straight back, standing up straight, prostrating on forehead, nose,
// hands, knees and toes, sitting on the left foot, the raised finger and the greeting
// to the right and the left. No recording: a few key poses per body, with the feet,
// knees, palms, forehead and nose placed by inverse kinematics, so they touch the
// floor for short, tall and heavy people alike. Built once per body, then played like
// any other clip. Where practice differs, see docs/OPEN_QUESTIONS.md. Own work.

/** What the poses need to know about one body. */
export interface PrayerBody {
  /** Joint positions of this body (59 x 3). */
  joints: Float32Array;
  /** Rest positions of its skin and clothes, and the bone each vertex mostly follows. */
  surface?: { position: ArrayLike<number>; bone: (vertex: number) => number };
  /** Women fold their hands on the chest and keep the elbows low. */
  female: boolean;
  /** See PersonRig: leg length against the reference body, hip and ankle heights, arm tuck. */
  legScale: number;
  hipDrop: readonly number[];
  tuck: number;
}

/** Frames per movement; the pose at rest is the first or last of them. */
const N = 17;
const LAST = N - 1;
/** Movements, in the order they are stored. */
const OPEN = 0,
  BOW = N,
  RISE = 2 * N,
  DOWN = 3 * N,
  SIT_UP = 4 * N,
  STAND = 5 * N,
  FROM_SIT = 6 * N,
  POINT = 7 * N,
  RIGHT = 8 * N,
  LEFT = 9 * N,
  FRAMES = 10 * N;

/** Frames at which a position of the prayer is held (for tools and tests). */
export const PRAYER_POSES = {
  ready: OPEN,
  raised: OPEN + LAST / 2,
  folded: BOW,
  bowed: BOW + LAST,
  upright: RISE + LAST,
  prostrate: DOWN + LAST,
  sitting: SIT_UP + LAST,
  finger: POINT + LAST,
  right: RIGHT + LAST,
  left: LEFT + LAST,
} as const;
export const PRAYER_FRAMES = FRAMES;

/** Seconds of raising and folding the hands. */
const RAISE = 2.8;
/** Seconds it takes to sit down or to get up from sitting. */
const GET_UP = 3.4;

/** Wait at a frame, then move from one frame to another: [at, seconds, from, to, seconds]. */
type Step = readonly [number, number, number, number, number];
const begin = (ready: number): Step => [OPEN, ready, OPEN, OPEN + LAST, RAISE];
const bowing = (stand: number): Step[] => [
  [BOW, stand, BOW, BOW + LAST, 2.2],
  [BOW + LAST, 4.5, RISE, RISE + LAST, 2],
];
const kneeling = (between: number): Step[] => [
  [RISE + LAST, 2.2, DOWN, DOWN + LAST, GET_UP],
  [DOWN + LAST, 5, SIT_UP, SIT_UP + LAST, 1.9],
  [SIT_UP + LAST, between, SIT_UP + LAST, SIT_UP, 1.8],
];
/** The last sitting: the finger, the greeting to both sides, a quiet moment, getting up. */
const ending = (before: number, finger: number, after: number): Step[] => [
  [SIT_UP, 5, SIT_UP, SIT_UP + LAST, 1.9],
  [SIT_UP + LAST, before, POINT, POINT + LAST, 0.7],
  [POINT + LAST, finger, POINT + LAST, POINT, 0.7],
  [SIT_UP + LAST, after, RIGHT, RIGHT + LAST, 1.1],
  [RIGHT + LAST, 1.6, RIGHT + LAST, RIGHT, 0.9],
  [LEFT, 0.2, LEFT, LEFT + LAST, 1.1],
  [LEFT + LAST, 1.6, LEFT + LAST, LEFT, 1],
  [SIT_UP + LAST, after, FROM_SIT, FROM_SIT + LAST, GET_UP],
];
/** Two cycles with a long sitting at the end. */
const FULL: readonly Step[] = [
  begin(1.5),
  ...bowing(14),
  ...kneeling(3),
  [SIT_UP, 5, STAND, STAND + LAST, GET_UP],
  ...bowing(11),
  ...kneeling(3),
  ...ending(9, 3.5, 5),
];
/** One cycle, for a fast day: everything is there, only shorter. */
const SHORT: readonly Step[] = [
  begin(0),
  ...bowing(4),
  ...kneeling(1.2),
  ...ending(1.2, 1, 0.4),
].map(([at, hold, from, to, move]): Step => [
  at,
  hold * 0.62,
  from,
  to,
  move * 0.8,
]);
/** With hardly any time only a bow. */
const BRIEF: readonly Step[] = [
  begin(0),
  ...bowing(4),
  [RISE + LAST, 3, RISE + LAST, RISE + LAST, 0],
];

const sum = (steps: readonly Step[], k: 1 | 4) =>
  steps.reduce((s, step) => s + step[k], 0);
const PLANS = [FULL, SHORT, BRIEF].map((steps) => ({
  steps,
  moves: sum(steps, 4),
  holds: sum(steps, 1),
}));
/** Calm: two cycles take about this long on Lahore time (s). */
const CALM = 170;
/** For someone who prays alone until they get up, instead of the length of a prayer (s). */
export const OPEN_END = 1000 * CALM;
/** Never shorter waits than this share of the table. */
const LEAST = 0.6;
/** A slower body may use up to this share of the wait that follows a movement. */
const LATE = 0.55;

/** How much of the pace of a body is seen in a movement: hardly any in the small ones. */
const share = ([, , from, to]: Step): number => {
  const move = Math.floor(Math.min(from, to) / N) * N;
  if (move === DOWN || move === STAND || move === FROM_SIT || move === SIT_UP)
    return 1;
  return move === BOW || move === RISE ? 0.6 : 0.2;
};

/**
 * The frame of the prayer clip `seconds` after a group began, when it has `total`
 * seconds. Everybody in a row begins every movement at the same time; `pace` is how
 * long this body takes for it (1.2: a fifth longer), at the cost of the wait after
 * it. It begins and ends standing, arms at the sides.
 *
 * @example
 * prayerFrame(0, 40); // 0: standing, about to raise the hands
 */
export function prayerFrame(seconds: number, total: number, pace = 1): number {
  if (!(seconds > 0) || !(total > 0) || seconds >= total) return OPEN;
  const fits = (p: (typeof PLANS)[number], time: number) =>
    time >= p.moves + p.holds * LEAST;
  let plan = PLANS[0]!;
  const rounds = Math.max(1, Math.round(total / CALM));
  let length = total / rounds;
  if (!fits(plan, length)) {
    plan = PLANS[1]!;
    length = total;
  }
  if (!fits(plan, length)) plan = PLANS[2]!;
  if (!fits(plan, length)) return OPEN;
  let t = seconds % length;
  const stretch = (length - plan.moves) / plan.holds;
  const { steps } = plan;
  /** Of the movement before, what a slow body still has to do. */
  let over = 0;
  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i]!;
    const hold = step[1] * stretch;
    if (t < hold) {
      if (t < over) {
        const [, , from, to, move] = steps[i - 1]!;
        return from + ((to - from) * (move + t)) / (move + over);
      }
      // Breathing: a trace of the movement that begins or ends here.
      const still = hold - over;
      const sway =
        0.45 -
        0.45 *
          Math.cos(
            (2 * Math.PI * (t - over)) /
              (still / Math.max(1, Math.round(still / 4))),
          );
      return step[0] % N === 0 ? step[0] + sway : step[0] - sway;
    }
    t -= hold;
    const [, , from, to, move] = step;
    const next = steps[i + 1];
    const own = Math.min(
      move * (1 + (pace - 1) * share(step)),
      move + (next ? next[1] * stretch * LATE : 0),
    );
    if (t < move) return from + (to - from) * Math.min(t / own, 1);
    t -= move;
    over = Math.max(0, own - move);
  }
  return OPEN;
}

/** Standing with folded hands: here latecomers fall in. */
export const isFolded = (frame: number): boolean =>
  frame >= OPEN + LAST && frame <= BOW + 1;
/** Standing, before the prayer or with folded hands: here people may leave. */
export const isUpright = (frame: number): boolean =>
  frame <= OPEN + 1 || isFolded(frame);

/** Someone late raises and folds the hands in their own time; `since` they arrived (s). */
export const joiningFrame = (since: number): number =>
  OPEN + LAST * Math.min(Math.max(since / RAISE, 0), 1);

/** For less than this nobody sits down before the prayer (s). */
const WORTH_SITTING = 14;

/** Is there time to sit down before the prayer begins? */
export const maySit = (wait: number): boolean => wait > WORTH_SITTING;

/**
 * The frame for someone who came early and sits on the mat: down on arrival, up
 * again when it begins. `since` is how long ago they sat down, `wait` how long it
 * still takes until the prayer (s), `pace` as above.
 */
export const waitingFrame = (since: number, wait: number, pace = 1): number => {
  const own = GET_UP * pace;
  return (
    FROM_SIT +
    LAST *
      (wait > own
        ? 1 - Math.min(Math.max(since / own, 0), 1)
        : 1 - Math.max(wait, 0) / own)
  );
};

// ---------------------------------------------------------------- key poses

type Place = 'chest' | 'ears' | 'ahead' | 'knee' | 'side' | 'floor' | 'lap';
/** Angles in radians; `lean` angles are forward. */
interface Key {
  /** 0 on the feet, 1 on the knees. */
  kneel: number;
  /** Heels lifted by this angle; the ball of the foot stays where it is. */
  heel: number;
  /** On the feet: hips lower and further back than standing, as shares of the leg. */
  low: number;
  back: number;
  /** On the knees: thigh leaning back from upright. */
  thigh: number;
  /** Lean of the pelvis, and what spine, neck and head add. */
  lean: number;
  bend: number;
  neck: number;
  head: number;
  /** Eyes and lids lowered. */
  lids: number;
  /** Head turned to the right. */
  turn: number;
  /** 1 = the left foot lies flat, for sitting on it; and the hips over it (m, for size 1). */
  flat: number;
  aside: number;
  /** 1 = the right index finger points, the others are closed. */
  point: number;
  hands: Place;
}

const deg = Math.PI / 180;
const key = (
  hands: Place,
  k: Partial<Record<Exclude<keyof Key, 'hands'>, number>>,
): Key => ({
  kneel: k.kneel ?? 0,
  heel: (k.heel ?? 0) * deg,
  low: k.low ?? 0.004,
  back: k.back ?? 0,
  thigh: (k.thigh ?? 0) * deg,
  lean: (k.lean ?? 0) * deg,
  bend: (k.bend ?? 0) * deg,
  neck: (k.neck ?? 0) * deg,
  head: (k.head ?? 0) * deg,
  lids: (k.lids ?? 22) * deg,
  turn: (k.turn ?? 0) * deg,
  flat: k.flat ?? 0,
  aside: k.aside ?? 0,
  point: k.point ?? 0,
  hands,
});
/** A forehead on the floor is this high: the thickness of a mat (m). */
const ON_MAT = 0.012;
/** Feet on their toes under someone who kneels. */
const TOES = 78;

/** The left foot laid on its instep, sole up, toes to the back; and turned in under the seat. */
const LAID = 146,
  TOES_LAID = 176,
  LAID_HIGH = 0.065,
  TURNED_IN = 24;

/** The key poses of one body. `bulk`: 0 for most people, 1 for a heavy one. */
function keysFor(female: boolean, bulk: number) {
  const sit = {
    kneel: 1,
    heel: TOES,
    // Thicker legs do not fold as far.
    thigh: 66 - 9 * bulk,
    lean: 2,
    bend: 5,
    neck: 9,
    head: 13,
    flat: 1,
    aside: 0.045,
  };
  const folded = key('chest', { lean: 1, bend: 1, neck: 9, head: 13 });
  const upright = key('side', { neck: 8, head: 10 });
  const raised = key('ears', { neck: 4, head: 5 });
  const rising = key('ahead', { neck: 7, head: 9 });
  // Back and head in one line. Women bow a little less deep.
  const bowed = key('knee', {
    low: 0.02,
    back: female ? 0.14 : 0.17,
    lean: female ? 71 : 83,
    bend: 3,
    neck: 1,
    head: 1,
  });
  const halfDown = key('knee', {
    heel: 38,
    low: 0.42,
    back: 0.1,
    lean: 38 + 6 * bulk,
    bend: 12,
    neck: 6,
    head: 6,
  });
  const onKnees = key('lap', {
    kneel: 1,
    heel: TOES,
    thigh: 12,
    lean: 22,
    bend: 10,
    neck: 8,
    head: 8,
  });
  const handsDown = key('floor', {
    kneel: 1,
    heel: TOES,
    thigh: 4,
    lean: 66,
    bend: 14,
  });
  // Lean and neck are worked out per body, so that forehead and nose both touch.
  const prostrate = key('floor', { kneel: 1, heel: TOES, thigh: 6, bend: 16 });
  const sitting = key('lap', sit);
  const leaning = key('lap', {
    kneel: 1,
    heel: TOES,
    thigh: 26,
    lean: 40,
    bend: 12,
    neck: 6,
    head: 4,
  });
  const pointing = key('lap', { ...sit, point: 1 });
  const aside = { ...sit, neck: 3, head: 5, lids: 14 };
  const toRight = key('lap', { ...aside, turn: 74 });
  const toLeft = key('lap', { ...aside, turn: -74 });
  const moves: readonly (readonly Key[])[] = [
    [upright, rising, raised, rising, folded],
    [folded, bowed],
    [bowed, upright],
    [upright, halfDown, onKnees, handsDown, prostrate],
    [prostrate, sitting],
    [prostrate, handsDown, onKnees, halfDown, folded],
    [sitting, leaning, halfDown, upright],
    [sitting, pointing],
    [sitting, toRight],
    [sitting, toLeft],
  ];
  return { prostrate, moves };
}

/** Weights of the keys at 0..1 along a movement: a smooth curve through all, at rest at both ends. */
function weights(count: number, at: number, out: number[]): void {
  out.fill(0);
  const u = Math.min(Math.max(at, 0), 1) * (count - 1);
  const i = Math.min(Math.floor(u), count - 2);
  const t = u - i;
  const h1 = t * t * (3 - 2 * t);
  out[i]! += 1 - h1;
  out[i + 1]! += h1;
  const slope = (j: number, w: number) => {
    if (j === 0 || j === count - 1) return;
    out[j + 1]! += w / 2;
    out[j - 1]! -= w / 2;
  };
  slope(i, t * (1 - t) * (1 - t));
  slope(i + 1, t * t * (t - 1));
}

const X = new Vector3(1, 0, 0);
const AHEAD = new Vector3(0, 0, -1);
const Y = new Vector3(0, 1, 0);
const forward = (angle: number) => new Quaternion().setFromAxisAngle(X, -angle);
const toTheRight = (angle: number) =>
  new Quaternion().setFromAxisAngle(Y, -angle);

/** The rotation that carries one pair of perpendicular directions to another. */
function carry(d0: Vector3, n0: Vector3, d: Vector3, n: Vector3): Quaternion {
  const basis = (a: Vector3, b: Vector3) => {
    const x = a.clone().normalize();
    const y = b.clone().addScaledVector(x, -b.dot(x)).normalize();
    return new Matrix4().makeBasis(x, y, new Vector3().crossVectors(x, y));
  };
  return new Quaternion().setFromRotationMatrix(
    basis(d, n).multiply(basis(d0, n0).transpose()),
  );
}

/** Middle joint of a limb from `a` towards `c`, bent towards `pole`; moves `c` within reach. */
function bendLimb(
  a: Vector3,
  c: Vector3,
  l1: number,
  l2: number,
  pole: Vector3,
) {
  const dir = c.clone().sub(a);
  const d = Math.min(
    Math.max(dir.length(), Math.abs(l1 - l2) + 0.02),
    (l1 + l2) * 0.998,
  );
  dir.normalize();
  c.copy(a).addScaledVector(dir, d);
  const p = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const middle = a.clone().addScaledVector(dir, along).addScaledVector(p, out);
  return { middle, dir, pole: p };
}

interface Hand {
  wrist: Vector3;
  fingers: Vector3;
  palm: Vector3;
  elbow: Vector3;
  /** 1 = fingers straight. */
  flat: number;
  /** 1 = fingers apart, as they are at rest. */
  spread?: number;
}

/** Build the prayer clip of one body; its `duration` is its last frame, see prayerFrame. */
/** Its work in small pieces (src/systems/soon.ts): a picture must not wait for all of it. */
export function* prayerWork(
  skeleton: Skeleton59,
  body: PrayerBody,
): Generator<undefined, Clip> {
  const { names, parents } = skeleton;
  const bones = names.length;
  const id = (name: string) => names.indexOf(name);
  const rest = (name: string) =>
    new Vector3().fromArray(body.joints, id(name) * 3);
  const pelvis0 = rest('pelvis');
  const size = pelvis0.y / 0.947;

  // Loose clothes stand out from the body: how far in front of it hands can lie,
  // and how thick the knees are.
  const front = (y: number, x = 0, wide = 0.1, or = -0.13 * size) => {
    let z = or;
    const s = body.surface;
    if (s)
      for (let i = 0; i < s.position.length; i += 3)
        if (
          Math.abs(s.position[i]! - x) < wide &&
          Math.abs(s.position[i + 1]! - y) < 0.06
        )
          z = Math.min(z, s.position[i + 2]!);
    return z;
  };
  /** The middle of forehead and nose, from the joint of the head; hair and caps beside it give way. */
  const headIds = new Set(['head', 'jaw', 'neck_01', 'eye_r'].map(id));
  const head0 = rest('head');
  const brow0 = rest('eye_r').y;
  const forehead: number[] = [],
    nose: number[] = [];
  if (body.surface) {
    const { position, bone } = body.surface;
    for (let i = 0; i < position.length; i += 3) {
      const y = position[i + 1]!;
      if (
        Math.abs(position[i]!) < 0.05 &&
        y > head0.y - 0.02 &&
        headIds.has(bone(i / 3))
      )
        (y > brow0 + 0.018 * size
          ? forehead
          : y > brow0 - 0.055 * size && Math.abs(position[i]!) < 0.02
            ? nose
            : []
        ).push(y - head0.y, position[i + 2]! - head0.z);
    }
  }
  /** How far a part of the face reaches below that joint when the head leans by `angle`. */
  const depth = (part: readonly number[], angle: number) => {
    const c = Math.cos(angle),
      k = Math.sin(angle);
    let low = part.length ? Infinity : -0.13 * size;
    for (let i = 0; i < part.length; i += 2)
      low = Math.min(low, part[i]! * c + part[i + 1]! * k);
    return low;
  };
  const faceDepth = (angle: number) =>
    Math.min(0, depth(forehead, angle), depth(nose, angle));
  /** Lean of the head at which forehead and nose lie on the same floor. */
  let faceDown = 100 * deg;
  if (forehead.length && nose.length) {
    let less = 80 * deg,
      more = 130 * deg;
    for (let n = 0; n < 20; n += 1) {
      faceDown = (less + more) / 2;
      if (depth(nose, faceDown) < depth(forehead, faceDown)) less = faceDown;
      else more = faceDown;
    }
  }

  yield;
  const legs = (['l', 'r'] as const).map((side) => {
    const s = side === 'l' ? -1 : 1;
    const [hip, knee, ankle, ball] = [
      `thigh_${side}`,
      `calf_${side}`,
      `foot_${side}`,
      `ball_${side}`,
    ].map(rest) as [Vector3, Vector3, Vector3, Vector3];
    return {
      side,
      s,
      hip,
      knee,
      ankle,
      ball,
      l1: hip.distanceTo(knee),
      l2: knee.distanceTo(ankle),
    };
  });
  const arms = (['l', 'r'] as const).map((side) => {
    const s = side === 'l' ? -1 : 1;
    const [shoulder, elbow, wrist] = [
      `upperarm_${side}`,
      `lowerarm_${side}`,
      `hand_${side}`,
    ].map(rest) as [Vector3, Vector3, Vector3];
    const fingers = rest(`middle_01_${side}`).sub(wrist).normalize();
    const across = rest(`pinky_01_${side}`).sub(rest(`index_01_${side}`));
    const palm = new Vector3().crossVectors(fingers, across);
    palm.addScaledVector(fingers, -palm.dot(fingers)).normalize();
    // The thumb points to the side of the palm.
    if (
      rest(`thumb_03_${side}`)
        .sub(rest(`thumb_01_${side}`))
        .dot(palm) < 0
    )
      palm.negate();
    return {
      side,
      s,
      shoulder,
      elbow,
      wrist,
      fingers,
      palm,
      l1: shoulder.distanceTo(elbow),
      l2: elbow.distanceTo(wrist),
      hinge: elbow
        .clone()
        .sub(shoulder)
        .cross(wrist.clone().sub(elbow))
        .normalize(),
      joints: ['index', 'middle', 'ring', 'pinky', 'thumb'].flatMap((f) =>
        [1, 2].map(
          (n) =>
            [id(`${f}_0${n}_${side}`), id(`${f}_0${n + 1}_${side}`)] as const,
        ),
      ),
    };
  });

  const stance = 0.115 * size,
    kneesApart = (body.female ? 0.085 : 0.115) * size,
    bare = rest('calf_r'),
    cloth = bare.z - front(bare.y + 0.04, bare.x, 0.05, bare.z - 0.05 * size),
    kneeUp = Math.min(Math.max(cloth - 0.012, 0.046), 0.062) * size;
  yield;
  // Where hands lie on the thighs: this share of the way to the hips, on top of the cloth.
  const LAP = 0.42;
  const thighAt = bare.clone().lerp(rest('thigh_r'), LAP);
  const lap =
    Math.min(
      Math.max(
        thighAt.z - front(thighAt.y, thighAt.x, 0.05, thighAt.z - 0.07 * size),
        0.07 * size,
      ),
      0.13 * size,
    ) +
    0.034 * size;
  yield;
  const foldAt = (body.female ? 1.27 : 1.1) * size;
  const belly = front(foldAt);
  // How heavy this body is: the belly in front of the hips, above a loose shirt.
  const bulk = Math.min(
    Math.max((-front(pelvis0.y + 0.1 * size) / size - 0.17) / 0.07, 0),
    1,
  );
  yield;
  const { prostrate, moves } = keysFor(body.female, bulk);

  const globals = names.map(() => new Quaternion());
  const points = names.map(() => new Vector3());

  /** Solve one pose; `mix` weighs the keys, `lift` keeps the back higher by this angle. */
  const solve = (keys: readonly Key[], mix: readonly number[], lift = 0) => {
    const value = (name: Exclude<keyof Key, 'hands'>) =>
      keys.reduce((v, k, i) => v + mix[i]! * k[name], 0);
    const kneel = Math.min(Math.max(value('kneel'), 0), 1),
      heel = Math.max(0, value('heel'));
    const lean = value('lean') - lift,
      bend = value('bend'),
      neck = value('neck'),
      head = value('head'),
      aim = value('turn');
    const flat = Math.min(Math.max(value('flat'), 0), 1),
      point = Math.min(Math.max(value('point'), 0), 1);
    const turnHips = forward(lean);

    // Feet: they turn about the ball, which never moves.
    const feet = legs.map((leg) => {
      const turn = forward(heel);
      const ball = new Vector3(leg.s * stance, leg.ball.y, leg.ball.z);
      const ankle = leg.ankle.clone().sub(leg.ball);
      ankle.x = 0;
      ankle.applyQuaternion(turn).add(ball);
      return { ...leg, turn, ball, ankleNow: ankle, toes: new Quaternion() };
    });
    // Hips: over the feet, or on the thighs of someone whose knees are on the floor.
    const { hip, l1, l2 } = feet[1]!;
    const offset = hip.clone().sub(pelvis0);
    offset.x = 0;
    offset.applyQuaternion(turnHips);
    const reach = l1 + l2;
    const standing = new Vector3(
      0,
      hip.y - value('low') * reach,
      hip.z + value('back') * reach,
    );
    const kneeBack = legs[1]!.ankle.clone().sub(legs[1]!.ball);
    kneeBack.x = 0;
    kneeBack.applyQuaternion(forward(TOES * deg)).add(feet[1]!.ball);
    const rise = kneeBack.y - kneeUp,
      aside = kneesApart - stance;
    const kneeZ = kneeBack.z - Math.sqrt(l2 * l2 - rise * rise - aside * aside);
    if (flat > 0) {
      // The left foot lies down behind the knee, which stays where it is.
      const leg = feet[0]!;
      const down = heel + (LAID * deg - heel) * flat;
      const inward = toTheRight(TURNED_IN * deg * flat);
      leg.turn = inward.clone().multiply(forward(down));
      leg.toes = inward.clone().multiply(forward(TOES_LAID * deg * flat));
      const toBall = leg.ball.clone().setX(0);
      toBall.sub(leg.ankle.clone().setX(0)).applyQuaternion(leg.turn);
      const tip = new Vector3(0, 0, -0.1 * size).applyQuaternion(leg.toes);
      const at = new Vector3(
        -stance + (stance - 0.075 * size) * flat,
        Math.max(
          leg.ankle.y * 0.75,
          leg.ball.y + (LAID_HIGH * size - leg.ball.y) * flat - toBall.y,
          0.038 * size * Math.sqrt(flat) - toBall.y - tip.y,
        ),
        0,
      );
      at.z =
        kneeZ +
        Math.sqrt(l2 * l2 - (at.y - kneeUp) ** 2 - (at.x + kneesApart) ** 2);
      leg.ankleNow = at;
      leg.ball = at.clone().add(toBall);
    }
    const spread = hip.x - kneesApart,
      upper = Math.sqrt(l1 * l1 - spread * spread);
    const thigh = value('thigh');
    const kneeled = new Vector3(
      0,
      kneeUp + upper * Math.cos(thigh),
      kneeZ + upper * Math.sin(thigh),
    );
    const hips = standing.lerp(kneeled, kneel);
    hips.x = -value('aside') * size;
    const set = (name: string, q: Quaternion, at?: Vector3) => {
      globals[id(name)]!.copy(q);
      if (at) points[id(name)]!.copy(at);
    };
    let knees: Vector3[] = [];
    // Never a knee under the floor: lift the hips until both are on it.
    for (let n = 0; n < 12; n += 1) {
      knees = feet.map((leg) => {
        const a = new Vector3(leg.hip.x + hips.x, hips.y, hips.z);
        const pole = AHEAD.clone().setX(leg.s * 0.12 * (1 - kneel));
        if (kneel > 0.5) pole.y = -(kneel - 0.5) * 0.6;
        const ankle = leg.ankleNow.clone();
        // Sitting on the foot, the knees stay where they were on the floor.
        if (flat > 0)
          pole.lerp(
            new Vector3(leg.s * kneesApart, kneeUp, kneeZ)
              .sub(a.clone().add(ankle).multiplyScalar(0.5))
              .normalize(),
            flat,
          );
        const {
          middle,
          dir,
          pole: p,
        } = bendLimb(a, ankle, leg.l1, leg.l2, pole);
        const hinge = new Vector3().crossVectors(dir, p);
        const turn = (from: Vector3, to: Vector3, x: Vector3, y: Vector3) =>
          carry(to.clone().sub(from), X, y.clone().sub(x), hinge);
        set(`thigh_${leg.side}`, turn(leg.hip, leg.knee, a, middle), a);
        set(
          `calf_${leg.side}`,
          turn(leg.knee, leg.ankle, middle, ankle),
          middle,
        );
        set(`foot_${leg.side}`, leg.turn, ankle);
        set(`ball_${leg.side}`, leg.toes, leg.ball);
        return middle;
      });
      const under = kneeUp - Math.min(knees[0]!.y, knees[1]!.y);
      if (under < 0.0005) break;
      hips.y += under * 0.8;
    }
    const pelvis = hips.clone().sub(offset);
    set('pelvis', turnHips, pelvis);

    // Spine, neck and head.
    let turn = lean;
    const step = (name: string, more: number, side = 0) => {
      const i = id(name),
        p = parents[i]!;
      turn += more;
      points[i]!.copy(rest(name))
        .sub(rest(names[p]!))
        .applyQuaternion(globals[p]!)
        .add(points[p]!);
      globals[i]!.copy(toTheRight(side)).multiply(forward(turn));
    };
    step('spine_01', bend * 0.4);
    step('spine_02', bend * 0.3);
    step('spine_03', bend * 0.3, aim * 0.08);
    const chest = turn;
    step('neck_01', neck, aim * 0.45);
    step('head', head, aim);
    const headLean = turn;
    turn = chest;

    // Hands: where each key wants them on the body as it is now, then between those.
    const chestTurn = globals[id('spine_03')]!,
      chestAt = points[id('spine_03')]!,
      chest0 = rest('spine_03');
    const onBody = (p: Vector3) =>
      p.sub(chest0).applyQuaternion(chestTurn).add(chestAt);
    const headAt = points[id('head')]!;
    const handFor = (
      place: Place,
      arm: (typeof arms)[number],
      leg: number,
    ): Hand => {
      const { s } = arm;
      const knee = knees[leg]!,
        ankle = feet[leg]!.ankleNow;
      const hipAt = new Vector3(knee.x, hips.y, hips.z);
      switch (place) {
        case 'chest':
          // The right hand lies over the left one.
          return {
            wrist: onBody(
              new Vector3(
                s * (s > 0 ? 0.075 : 0.085) * size,
                foldAt + (s > 0 ? 0.012 : -0.008),
                belly - (s > 0 ? 0.062 : 0.028),
              ),
            ),
            fingers: new Vector3(-s, s > 0 ? -0.06 : 0.02, 0.1).applyQuaternion(
              chestTurn,
            ),
            palm: new Vector3(0, 0, 1).applyQuaternion(chestTurn),
            elbow: new Vector3(s, -0.7, 0.35).applyQuaternion(chestTurn),
            flat: 0.3,
          };
        case 'ears':
          // Men raise them to the ears, women to the shoulders (see OPEN_QUESTIONS).
          return {
            wrist: onBody(
              body.female
                ? new Vector3(
                    s * 0.185 * size,
                    arm.shoulder.y - 0.09 * size,
                    -0.13 * size,
                  )
                : new Vector3(
                    s * 0.17 * size,
                    head0.y - 0.075 * size,
                    -0.075 * size,
                  ),
            ),
            fingers: new Vector3(-s * 0.06, 1, 0.05),
            palm: new Vector3(0, 0.05, -1),
            elbow: new Vector3(s * (body.female ? 0.25 : 0.4), -1, 0.1),
            flat: 0.9,
          };
        case 'ahead':
          // Between the sides, the ears and the chest: in front, palms down.
          return {
            wrist: onBody(
              new Vector3(
                s * 0.17 * size,
                arm.shoulder.y - 0.25 * size,
                Math.min(belly - 0.1 * size, -0.28 * size),
              ),
            ),
            fingers: new Vector3(-s * 0.15, 0.25, -1),
            palm: new Vector3(-s * 0.35, -1, -0.1),
            elbow: new Vector3(s * 0.4, -1, 0.5),
            flat: 0.5,
          };
        case 'side':
          return {
            wrist: onBody(
              new Vector3(
                s * 0.285 * size,
                arm.shoulder.y - (arm.l1 + arm.l2) * 0.965,
                -0.03,
              ),
            ),
            fingers: new Vector3(s * 0.05, -1, -0.12),
            palm: new Vector3(-s, 0, 0.12),
            elbow: new Vector3(s * 0.5, 0, 1),
            flat: 0,
          };
        case 'knee': {
          const thighDir = hipAt.clone().sub(knee).normalize();
          return {
            wrist: knee
              .clone()
              .addScaledVector(thighDir, 0.09 * size)
              .add(new Vector3(s * 0.012, 0, 0))
              .addScaledVector(AHEAD, Math.min(cloth, 0.16) + 0.034 * size),
            fingers: ankle
              .clone()
              .sub(knee)
              .normalize()
              .add(new Vector3(0, 0, 0.12)),
            palm: new Vector3(-s * 0.15, 0, 1),
            elbow: new Vector3(s * 0.5, 0.1, 0.6),
            flat: 0.2,
            spread: body.female ? 0 : 1,
          };
        }
        case 'lap': {
          const along = hipAt.clone().sub(knee);
          const up = new Vector3(0, 1, 0)
            .addScaledVector(
              along.clone().normalize(),
              -along.clone().normalize().y,
            )
            .normalize();
          if (up.z > 0) up.z *= 0.5;
          return {
            wrist: knee
              .clone()
              .addScaledVector(along, LAP)
              .addScaledVector(up, lap + (s > 0 ? 0.012 * point * size : 0))
              .add(new Vector3(s * 0.01, 0, 0)),
            // Straight ahead, towards the qibla.
            fingers: along.clone().negate().setX(0),
            palm: up.clone().negate(),
            elbow: new Vector3(s * 0.8, -0.2, 0.7),
            flat: 0.5,
          };
        }
        default:
          return {
            wrist: new Vector3(
              s * 0.19 * size,
              0.042 * size,
              // Beside the face; men a little further out, so the elbows stay up.
              headDown.z + (body.female ? 0.095 : 0.035) * size,
            ),
            fingers: new Vector3(-s * 0.08, -0.02, -1),
            palm: new Vector3(0, -1, 0),
            // Hardly wider than the shoulders: the next mat begins right beside
            // this one. Men keep the elbows a little further out than women.
            elbow: body.female
              ? new Vector3(s * 0.2, -0.25, 0.85)
              : new Vector3(s * 0.7, -0.35, 0.7),
            flat: 1,
          };
      }
    };
    arms.forEach((arm, a) => {
      const hand: Hand = {
        wrist: new Vector3(),
        fingers: new Vector3(),
        palm: new Vector3(),
        elbow: new Vector3(),
        flat: 0,
      };
      let spread = 0;
      keys.forEach((k, i) => {
        if (!mix[i]) return;
        const h = handFor(k.hands, arm, a);
        hand.wrist.addScaledVector(h.wrist, mix[i]!);
        hand.fingers.addScaledVector(h.fingers.normalize(), mix[i]!);
        hand.palm.addScaledVector(h.palm.normalize(), mix[i]!);
        hand.elbow.addScaledVector(h.elbow.normalize(), mix[i]!);
        hand.flat += h.flat * mix[i]!;
        spread += (h.spread ?? 0) * mix[i]!;
      });
      const { side } = arm;
      set(`clavicle_${side}`, chestTurn);
      const shoulder = onBody(arm.shoulder.clone());
      // Hands never go through the floor on their way.
      hand.wrist.y = Math.max(hand.wrist.y, 0.042 * size);
      const { middle, dir, pole } = bendLimb(
        shoulder,
        hand.wrist,
        arm.l1,
        arm.l2,
        hand.elbow,
      );
      const hinge = new Vector3().crossVectors(pole, dir);
      set(
        `upperarm_${side}`,
        carry(
          arm.elbow.clone().sub(arm.shoulder),
          arm.hinge,
          middle.clone().sub(shoulder),
          hinge,
        ),
        shoulder,
      );
      const fore = carry(
        arm.wrist.clone().sub(arm.elbow),
        arm.hinge,
        hand.wrist.clone().sub(middle),
        hinge,
      );
      const palm = carry(arm.fingers, arm.palm, hand.fingers, hand.palm);
      // The forearm turns half of the way with the hand.
      const twist = fore.clone().invert().multiply(palm);
      const axis = arm.wrist.clone().sub(arm.elbow).normalize();
      const along = axis.x * twist.x + axis.y * twist.y + axis.z * twist.z;
      const roll = new Quaternion(
        axis.x * along,
        axis.y * along,
        axis.z * along,
        twist.w,
      ).normalize();
      fore.multiply(new Quaternion().slerp(roll, 0.6));
      set(`lowerarm_${side}`, fore, middle);
      set(`hand_${side}`, palm, hand.wrist);
      const pointing = ([joint, next]: readonly [number, number]) =>
        new Vector3()
          .fromArray(body.joints, next * 3)
          .sub(new Vector3().fromArray(body.joints, joint * 3))
          .normalize();
      arm.joints.forEach((joint, i) => {
        const d0 = pointing(joint);
        // Next to each other, not spread: most of the way to the middle finger.
        // The thumb keeps its place.
        const d = d0.clone();
        if (i < 8)
          d.lerp(pointing(arm.joints[2 + (i % 2)]!), 0.6 * (1 - spread));
        d.addScaledVector(arm.palm, -d.dot(arm.palm) * hand.flat).normalize();
        if (point > 0 && arm.s > 0) {
          // The index finger straight and a little up, the others closed.
          const curl =
            i < 2 ? -20 : i < 8 ? (i % 2 ? 128 : 62) : i % 2 ? 40 : 18;
          const axis = new Vector3().crossVectors(arm.fingers, arm.palm);
          const straight = i < 2 ? arm.fingers.clone() : d0;
          d.lerp(straight, point)
            .applyAxisAngle(axis.normalize(), curl * deg * point)
            .normalize();
        }
        globals[joint[0]]!.copy(palm).multiply(
          new Quaternion().setFromUnitVectors(d0, d),
        );
      });
    });
    return { pelvis, headLean, headAt: headAt.clone(), lids: value('lids') };
  };

  // Lean of the back at which forehead and nose just touch the floor.
  const headDown = new Vector3();
  let low = 60 * deg,
    high = 135 * deg;
  for (let n = 0; n < 24; n += 1) {
    yield;
    prostrate.lean = (low + high) / 2;
    prostrate.neck = (faceDown - prostrate.lean - prostrate.bend) * 0.4;
    prostrate.head = prostrate.neck * 1.5;
    const { headAt, headLean } = solve([prostrate], [1]);
    if (headAt.y + faceDepth(headLean) > ON_MAT) low = prostrate.lean;
    else high = prostrate.lean;
    headDown.copy(headAt);
  }

  const rotations = new Float32Array(FRAMES * bones * 4);
  const pelvisTrack = new Float32Array(FRAMES * 3);
  const [refDrop, refAnkle, drop, ankle] = body.hipDrop as [
    number,
    number,
    number,
    number,
  ];
  const mix = [0, 0, 0, 0, 0];
  const solved = new Set(
    names.flatMap((n, i) =>
      /^(pelvis|spine|neck|head|clavicle|upperarm|lowerarm|hand|thigh|calf|foot|ball)|_0[12]_[lr]$/.test(
        n,
      )
        ? [i]
        : [],
    ),
  );
  const q = new Quaternion();
  for (const [m, keys] of moves.entries())
    for (let f = 0; f < N; f += 1) {
      yield;
      weights(keys.length, f / LAST, mix);
      let pose = solve(keys, mix);
      // On the way down the forehead does not go lower than where it comes to rest.
      for (let n = 0, lift = 0; n < 8; n += 1) {
        const under = ON_MAT - pose.headAt.y - faceDepth(pose.headLean);
        if (under < 0.0005) break;
        lift += under / (0.55 * size);
        pose = solve(keys, mix, lift);
      }
      const at = (m * N + f) * bones * 4;
      for (let b = 0; b < bones; b += 1) {
        q.identity();
        if (solved.has(b)) {
          q.copy(globals[b]!);
          const name = names[b]!;
          // PersonRig brings the upper arms closer to slim bodies: take that off first.
          if (name.startsWith('upperarm')) {
            const s = name.endsWith('l') ? -body.tuck : body.tuck;
            q.premultiply(new Quaternion(0, 0, s, Math.sqrt(1 - s * s)));
          }
          const p = parents[b]!;
          if (p > 0) q.premultiply(globals[p]!.clone().invert());
        } else globals[b]!.copy(globals[Math.max(parents[b]!, 0)]!);
        if (names[b]!.startsWith('lid_')) q.copy(forward(pose.lids));
        if (names[b]!.startsWith('eye_')) q.copy(forward(pose.lids * 0.9));
        // Neighbouring frames on the same side of the sphere (see parseClips).
        const j = at + b * 4 - bones * 4;
        if (
          f > 0 &&
          q.x * rotations[j]! +
            q.y * rotations[j + 1]! +
            q.z * rotations[j + 2]! +
            q.w * rotations[j + 3]! <
            0
        )
          q.set(-q.x, -q.y, -q.z, -q.w);
        q.toArray(rotations, at + b * 4);
      }
      const o = (m * N + f) * 3;
      pelvisTrack[o] = pose.pelvis.x / body.legScale;
      pelvisTrack[o + 1] =
        (pose.pelvis.y - drop - ankle) / body.legScale + refDrop + refAnkle;
      pelvisTrack[o + 2] = pose.pelvis.z / body.legScale;
    }
  return {
    name: 'Pray',
    duration: FRAMES - 1,
    loop: false,
    speed: 0,
    frames: FRAMES,
    rotations,
    pelvis: pelvisTrack,
  };
}
