import { between, ease, lerp, loop } from './time';
import type { Ease } from './time';

// Poses are numbers (degrees), so any two can be mixed and every movement is a
// row of poses in time. All of them work from every side, also from above.
//
// A limb: [swing, out, bend]
//   swing  0 hangs down, 90 straight ahead, 180 straight up, -40 behind
//   out    away from the body to the side, 90 is sideways
//   bend   elbow or knee, 0 straight, 90 a right angle
// A fourth number turns the lower half away from the body; it is rarely needed.

export type Limb = readonly [
  swing: number,
  out: number,
  bend: number,
  lower?: number,
];

export interface Pose {
  /** Upper body: forwards, and to the right. */
  lean: number;
  side: number;
  /** Shoulders turned against the hips: + brings the right shoulder forward. */
  twist: number;
  /** Head: + looks down; `look` turns it to the right. */
  head: number;
  look: number;
  armR: Limb;
  armL: Limb;
  legR: Limb;
  legL: Limb;
  /** Feet above the ground (1 = as high as the person is tall). */
  lift: number;
  /** The whole body falls forwards: 90 lies on the ground. */
  tilt: number;
}

const base: Pose = {
  lean: 2,
  side: 0,
  twist: 0,
  head: 0,
  look: 0,
  armR: [8, 9, 16],
  armL: [2, 9, 14],
  legR: [4, 4, 4],
  legL: [-5, 4, 3],
  lift: 0,
  tilt: 0,
};
/** A pose of your own: only what differs from standing. */
export const pose = (some: Partial<Pose> = {}): Pose => ({ ...base, ...some });
/** The same pose with something changed: `change(stand, { armR: [90, 0, 5] })`. */
export const change = (from: Pose, some: Partial<Pose>): Pose => ({
  ...from,
  ...some,
});

const lower = (l: Limb) =>
  l[3] ?? l[1] * (1 - Math.min(1, Math.abs(l[2]) / 90));
const limb = (a: Limb, b: Limb, k: number): Limb => [
  lerp(a[0], b[0], k),
  lerp(a[1], b[1], k),
  lerp(a[2], b[2], k),
  lerp(lower(a), lower(b), k),
];
/** Between two poses, 0..1. */
export function blend(a: Pose, b: Pose, k: number): Pose {
  if (k <= 0) return a;
  if (k >= 1) return b;
  return {
    lean: lerp(a.lean, b.lean, k),
    side: lerp(a.side, b.side, k),
    twist: lerp(a.twist, b.twist, k),
    head: lerp(a.head, b.head, k),
    look: lerp(a.look, b.look, k),
    armR: limb(a.armR, b.armR, k),
    armL: limb(a.armL, b.armL, k),
    legR: limb(a.legR, b.legR, k),
    legL: limb(a.legL, b.legL, k),
    lift: lerp(a.lift, b.lift, k),
    tilt: lerp(a.tilt, b.tilt, k),
  };
}
/** Poses at moments: `poses(t, [[0, stand], [0.6, crouch], [1, reachUp]])`. */
export function poses(
  t: number,
  keys: readonly (readonly [at: number, pose: Pose])[],
  how: Ease = ease.smooth,
): Pose {
  let before = keys[0]!;
  if (t <= before[0]) return before[1];
  for (const key of keys) {
    if (t < key[0])
      return blend(before[1], key[1], between(t, before[0], key[0], how));
    before = key;
  }
  return before[1];
}
/** Legs and hips of one pose, arms and upper body of another: runs and carries. */
export const upper = (legs: Pose, body: Pose): Pose => ({
  ...body,
  legR: legs.legR,
  legL: legs.legL,
  lift: legs.lift,
  tilt: legs.tilt,
});

// ---- standing about

export const stand = pose();
/** Knees soft, weight forward: waits for the ball. */
export const ready = pose({
  lean: 22,
  head: -10,
  armR: [38, 14, 62],
  armL: [34, 14, 62],
  legR: [36, 12, 58],
  legL: [24, 14, 52],
});
export const crouch = pose({
  lean: 38,
  head: -8,
  armR: [48, 8, 24],
  armL: [44, 8, 24],
  legR: [92, 8, 132],
  legL: [62, 10, 122],
});
/** One knee on the ground. */
export const kneel = pose({
  lean: 10,
  armR: [40, 6, 50],
  armL: [40, 6, 40],
  legR: [82, 5, 84],
  legL: [-4, 5, 92],
});
/** On a chair: its seat is about a quarter of the height above the ground. */
export const sit = pose({
  lean: 4,
  armR: [36, 4, 52],
  armL: [30, 4, 58],
  legR: [86, 5, 86],
  legL: [82, 5, 80],
});
export const sitFloor = pose({
  lean: 8,
  armR: [34, 8, 40],
  armL: [30, 8, 44],
  legR: [84, 46, 168, -34],
  legL: [84, 46, 172, -24],
});
export const lie = pose({ tilt: 88, armR: [10, 6, 4], legR: [2, 4, 2] });
export const handsOnHips = pose({
  armR: [-22, 40, 74, -34],
  armL: [-22, 40, 74, -34],
});
export const armsFolded = pose({
  armR: [28, 8, 96, -46],
  armL: [30, 8, 92, -46],
});
export const sad = pose({
  lean: 13,
  head: 30,
  armR: [10, 5, 6],
  armL: [8, 5, 6],
});
export const cheer = pose({
  lean: -5,
  head: -14,
  armR: [172, 26, 14],
  armL: [168, 26, 18],
  legR: [6, 9, 4],
  legL: [-6, 9, 4],
});
export const oneFistUp = pose({
  lean: -3,
  head: -6,
  armR: [150, 14, 46],
  armL: [14, 12, 40],
});
export const point = pose({ armR: [88, 4, 4], lean: 4 });
export const wave = pose({ armR: [150, 34, 34] });
/** Both arms before the body with something in them. */
export const carry = pose({
  lean: -3,
  armR: [34, 5, 60],
  armL: [30, 5, 64],
});
export const onPhone = pose({ head: 24, armR: [34, 2, 98], armL: [6, 9, 18] });
export const shout = pose({ lean: 8, head: -6, armR: [66, 14, 112] });
/** Leans on something heavy. */
export const push = pose({
  lean: 32,
  head: -14,
  armR: [84, 8, 12],
  armL: [80, 8, 14],
  legR: [36, 5, 42],
  legL: [-30, 5, 12],
});
export const reachUp = pose({
  lean: -2,
  head: -20,
  armR: [172, 6, 6],
  legR: [3, 4, 2],
  legL: [-6, 4, 8],
});
export const reachDown = pose({
  lean: 66,
  head: -6,
  armR: [52, 4, 8],
  armL: [30, 6, 30],
  legR: [24, 6, 34],
  legL: [-2, 6, 20],
});
/** Both hands low before the knees: catches or takes something from the ground. */
export const scoop = pose({
  lean: 48,
  head: -8,
  armR: [58, 2, 12],
  armL: [54, 2, 12],
  legR: [72, 10, 104],
  legL: [44, 10, 92],
});

// ---- on the feet

/** One step cycle (two steps), 0..1. */
export function walk(k: number): Pose {
  const a = k * Math.PI * 2,
    s = Math.sin(a),
    r = Math.cos(a);
  return pose({
    lean: 5,
    twist: -7 * s,
    armR: [-24 * s + 2, 7, 20 - 10 * s],
    armL: [24 * s + 2, 7, 20 + 10 * s],
    legR: [25 * s + 3, 3, 6 + 42 * Math.max(0, r) ** 1.4],
    legL: [-25 * s + 3, 3, 6 + 42 * Math.max(0, -r) ** 1.4],
  });
}
export function run(k: number): Pose {
  const a = k * Math.PI * 2,
    s = Math.sin(a),
    r = Math.cos(a);
  return pose({
    lean: 15,
    head: -8,
    twist: -13 * s,
    armR: [-50 * s - 4, 9, 84],
    armL: [50 * s - 4, 9, 84],
    legR: [46 * s + 12, 3, 16 + 92 * Math.max(0, r + 0.12) ** 1.2],
    legL: [-46 * s + 12, 3, 16 + 92 * Math.max(0, -r + 0.12) ** 1.2],
    lift: 0.05 * Math.abs(s),
  });
}
/** On tiptoe, bent low, hands before the chest. */
export function sneak(k: number): Pose {
  const w = walk(k);
  return {
    ...w,
    lean: 26,
    head: -16,
    armR: [30, 6, 100],
    armL: [24, 6, 104],
    legR: [w.legR[0] * 0.9 + 18, 4, w.legR[2] + 34],
    legL: [w.legL[0] * 0.9 + 18, 4, w.legL[2] + 34],
  };
}
/** How far one cycle carries, in heights of the person. */
export const STRIDE = { walk: 0.78, run: 1.5, sneak: 0.62 } as const;
/**
 * The phase of the steps for a way of `px`, so that the feet do not slide:
 * `walk(steps(x - start, h, 'walk'))`.
 */
export const steps = (
  px: number,
  h: number,
  how: keyof typeof STRIDE = 'walk',
): number => loop(Math.abs(px) / (h * STRIDE[how]), 1);

// ---- one movement from beginning to end, k = 0..1

const act =
  (keys: readonly (readonly [number, Pose])[]) =>
  (k: number): Pose =>
    poses(k, keys);

/** The foot meets the ball at 0.5. */
export const kick = act([
  [0, stand],
  [
    0.3,
    pose({
      lean: 12,
      twist: -18,
      armR: [-34, 24, 26],
      armL: [44, 30, 30],
      legR: [-46, 6, 78],
      legL: [10, 4, 14],
    }),
  ],
  [
    0.5,
    pose({
      lean: 4,
      head: 14,
      twist: 10,
      armR: [18, 34, 20],
      armL: [-10, 34, 20],
      legR: [34, 4, 12],
      legL: [-8, 4, 14],
    }),
  ],
  [
    0.7,
    pose({
      lean: -12,
      twist: 20,
      armR: [-30, 34, 20],
      armL: [46, 30, 24],
      legR: [78, 4, 14],
      legL: [-12, 4, 8],
    }),
  ],
  [1, stand],
]);
/** Over the shoulder; the hand opens at 0.55. */
export const throwOver = act([
  [0, stand],
  [
    0.35,
    pose({
      lean: -12,
      twist: -34,
      armR: [104, 34, 126],
      armL: [84, 10, 20],
      legR: [-16, 6, 26],
      legL: [28, 6, 18],
    }),
  ],
  [
    0.55,
    pose({
      lean: 14,
      twist: 20,
      armR: [128, 16, 22],
      armL: [20, 16, 60],
      legR: [-26, 6, 20],
      legL: [26, 6, 20],
    }),
  ],
  [
    0.75,
    pose({
      lean: 30,
      twist: 32,
      armR: [36, 2, 22],
      armL: [-20, 16, 50],
      legR: [-20, 6, 34],
      legL: [28, 6, 30],
    }),
  ],
  [1, stand],
]);
/** From below, as one throws a ring or a paper ball; the hand opens at 0.55. */
export const toss = act([
  [0, stand],
  [0.3, pose({ lean: 12, armR: [-46, 8, 12], legL: [16, 4, 14] })],
  [0.55, pose({ lean: 8, armR: [72, 4, 14], legL: [14, 4, 10] })],
  [0.75, pose({ lean: 0, armR: [128, 6, 16] })],
  [1, stand],
]);
/** A bowler's arm goes straight over; the ball leaves at 0.5. */
export const bowl = act([
  [0, pose({ lean: 6, armR: [6, 6, 60], armL: [2, 6, 60] })],
  [
    0.28,
    pose({
      lean: -10,
      twist: -30,
      armR: [-46, 12, 14],
      armL: [148, 8, 10],
      legR: [-8, 4, 16],
      legL: [52, 4, 40],
      lift: 0.05,
    }),
  ],
  [
    0.5,
    pose({
      lean: 12,
      twist: 6,
      armR: [-176, 6, 3],
      armL: [40, 14, 60],
      legR: [-34, 5, 24],
      legL: [30, 4, 3],
    }),
  ],
  [
    0.7,
    pose({
      lean: 46,
      twist: 34,
      armR: [-300, 4, 8],
      armL: [-40, 14, 30],
      legR: [-52, 5, 40],
      legL: [18, 4, 16],
    }),
  ],
  [1, pose({ armR: [-352, 9, 16] })],
]);
/** Over the head with a racket or for a smash in the air; meets it at 0.5. */
export const smash = act([
  [0, ready],
  [
    0.3,
    pose({
      lean: -12,
      twist: -34,
      head: -26,
      armR: [116, 34, 122],
      armL: [150, 12, 12],
      legR: [-12, 7, 36],
      legL: [22, 7, 24],
    }),
  ],
  [
    0.5,
    pose({
      lean: 6,
      twist: 16,
      head: -18,
      armR: [164, 8, 6],
      armL: [40, 16, 70],
      legR: [-14, 7, 22],
      legL: [16, 7, 26],
      lift: 0.09,
    }),
  ],
  [
    0.72,
    pose({
      lean: 28,
      twist: 34,
      armR: [40, -4, 14],
      armL: [-10, 14, 60],
      legR: [10, 7, 30],
      legL: [18, 7, 32],
    }),
  ],
  [1, ready],
]);
/** A racket beside the body; meets the ball at 0.5. */
export const forehand = act([
  [0, ready],
  [
    0.3,
    pose({
      lean: 12,
      twist: -48,
      armR: [-42, 40, 34],
      armL: [60, 10, 30],
      legR: [10, 12, 48],
      legL: [36, 12, 46],
    }),
  ],
  [
    0.5,
    pose({
      lean: 16,
      twist: 8,
      armR: [62, 26, 18],
      armL: [20, 18, 60],
      legR: [0, 12, 34],
      legL: [36, 12, 44],
    }),
  ],
  [
    0.72,
    pose({
      lean: 12,
      twist: 42,
      armR: [122, -14, 52],
      armL: [-14, 18, 60],
      legR: [-10, 12, 34],
      legL: [30, 12, 36],
    }),
  ],
  [1, ready],
]);
/** Down, up, and the ball leaves the hand at 0.6, at the top of the jump. */
export const jumpShot = act([
  [0, ready],
  [
    0.28,
    pose({
      lean: 16,
      head: -14,
      armR: [44, 6, 96],
      armL: [44, 8, 92],
      legR: [54, 8, 84],
      legL: [46, 8, 80],
    }),
  ],
  [
    0.6,
    pose({
      lean: -3,
      head: -20,
      armR: [148, 5, 20],
      armL: [138, 12, 44],
      legR: [2, 5, 10],
      legL: [-8, 5, 16],
      lift: 0.2,
    }),
  ],
  [
    0.78,
    pose({
      lean: 0,
      head: -18,
      armR: [140, 5, 8],
      armL: [110, 14, 40],
      legR: [8, 5, 14],
      legL: [0, 5, 16],
      lift: 0.09,
    }),
  ],
  [1, ready],
]);
/** Down with something in both hands, and up without it; it stands at 0.55. */
export const putDown = act([
  [0, carry],
  [0.55, change(scoop, { lean: 44 })],
  [0.7, change(scoop, { lean: 44 })],
  [1, stand],
]);
/** Both hands come down on a big button at 0.45. */
export const slam = act([
  [0, stand],
  [
    0.25,
    pose({
      lean: -10,
      head: -8,
      armR: [160, 8, 40],
      armL: [150, 8, 50],
      legR: [8, 5, 6],
    }),
  ],
  [
    0.45,
    pose({
      lean: 30,
      head: 8,
      armR: [58, 2, 14],
      armL: [54, 2, 18],
      legR: [28, 6, 34],
      legL: [-6, 6, 18],
    }),
  ],
  [
    0.75,
    pose({
      lean: 27,
      head: 2,
      armR: [58, 2, 14],
      armL: [54, 2, 18],
      legR: [26, 6, 32],
      legL: [-6, 6, 18],
    }),
  ],
  [1, stand],
]);
/** A keeper flies to the side he faces. */
export const dive = act([
  [0, ready],
  [0.3, change(ready, { lean: 34, tilt: 18, armR: [120, 8, 20] })],
  [
    0.6,
    pose({
      tilt: 74,
      lean: 4,
      armR: [168, 4, 6],
      armL: [160, 4, 10],
      legR: [-8, 6, 14],
      legL: [14, 6, 44],
      lift: 0.2,
    }),
  ],
  [
    1,
    pose({
      tilt: 84,
      armR: [166, 4, 12],
      armL: [156, 4, 18],
      legR: [-4, 6, 12],
      legL: [20, 6, 50],
    }),
  ],
]);
