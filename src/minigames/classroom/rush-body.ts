import type { Motion, Stance } from '../sports/athlete';

// How somebody runs who is late, and what a wet floor does to them. Units and
// axes as in poses.ts; written for this game.

export const LATE: Stance = {
  width: 0.12,
  stagger: 0.04,
  hold: true,
  tracks: {
    spine: [[0, 0.06, 0, 0]],
    curl: [[0, 0.5, 0.75]],
    // The folder hangs beside the leg.
    dir: [[0, 0, 0.55, -0.85]],
    face: [[0, -1, 0, 0]],
  },
};

/** Both arms go round like the sails of a mill, the hips fight for balance. */
export const WINDMILL: Motion = {
  seconds: 1.3,
  contact: 0.6,
  fade: [0.06, 0.3],
  tracks: {
    hip: Array.from({ length: 9 }, (_, i) => [
      i * 0.16,
      i % 2 ? 0.1 : -0.1,
      -0.2,
      i % 2 ? 0.1 : -0.04,
    ]),
    turn: Array.from({ length: 9 }, (_, i) => [
      i * 0.16,
      i % 2 ? -0.42 : -0.12,
      0,
      i % 2 ? 0.24 : -0.24,
    ]),
    spine: Array.from({ length: 9 }, (_, i) => [
      i * 0.16,
      i % 2 ? 0.45 : -0.05,
      i % 2 ? 0.25 : -0.25,
      i % 2 ? -0.3 : 0.3,
    ]),
    handR: Array.from({ length: 17 }, (_, i) => {
      const a = i * 1.25;
      return [i * 0.08, 0.5, 1.34 + Math.cos(a) * 0.42, -Math.sin(a) * 0.42];
    }),
    handL: Array.from({ length: 17 }, (_, i) => {
      const a = i * 1.25 + 2.4;
      return [i * 0.08, -0.5, 1.34 + Math.cos(a) * 0.42, -Math.sin(a) * 0.42];
    }),
    footR: Array.from({ length: 9 }, (_, i) => [
      i * 0.16,
      0.13,
      i % 2 ? 0.16 : 0.02,
      i % 2 ? -0.42 : 0.1,
    ]),
    footL: Array.from({ length: 9 }, (_, i) => [
      i * 0.16,
      -0.13,
      i % 2 ? 0.02 : 0.14,
      i % 2 ? 0.12 : -0.4,
    ]),
    step: [
      [0, 0, 0],
      [0.06, 1, 1],
      [1.1, 1, 1],
      [1.28, 0, 0],
    ],
    reach: [
      [0, 1, 1],
      [1.1, 1, 1],
      [1.3, 0, 0],
    ],
    curl: [[0, 0.05, 0.5]],
  },
};

/** When the back meets the floor, and when the feet are under the body again. */
export const FALL_HIT = 0.56,
  FALL_LONG = 2.75;
/** The feet go first, the rest follows. */
export const FALL: Motion = {
  seconds: FALL_LONG,
  contact: FALL_HIT,
  fade: [0.06, 0.25],
  tracks: {
    hip: [
      [0, 0, -0.06, 0],
      [0.18, 0, -0.1, 0.05],
      [0.38, 0, -0.3, 0.1],
      [FALL_HIT, 0, -0.8, 0.12],
      [0.7, 0, -0.75, 0.12],
      [0.84, 0, -0.81, 0.12],
      [1.55, 0, -0.81, 0.12],
      [1.95, 0, -0.76, 0.06],
      [2.35, 0, -0.42, 0],
      [FALL_LONG, 0, -0.04, 0],
    ],
    turn: [
      [0, 0.1, 0, 0],
      [0.18, -0.5, 0, 0.1],
      [0.38, -1.15, 0, 0.08],
      [FALL_HIT, -1.42, 0, 0],
      [1.5, -1.42, 0, 0],
      [1.9, -0.35, 0.1, 0],
      [2.3, 0.4, 0.1, 0],
      [FALL_LONG, 0.05, 0, 0],
    ],
    spine: [
      [0, 0.1, 0, 0],
      [0.2, 0.3, 0, 0],
      [FALL_HIT, 0.12, 0, 0],
      [1.4, 0.05, 0, 0],
      [1.8, 0.5, 0, 0],
      [2.3, 0.4, 0, 0],
      [FALL_LONG, 0.08, 0, 0],
    ],
    head: [
      [0, 0, 0, 0],
      [0.3, 0.5, 0, 0],
      [FALL_HIT, 0.35, 0, 0],
      [1.1, 0.1, 0.35, 0],
      [1.5, 0.2, -0.3, 0],
      [2.1, 0.2, 0, 0],
    ],
    footR: [
      [0, 0.13, 0.05, -0.1],
      [0.16, 0.14, 0.45, -0.75],
      [0.36, 0.17, 1.02, -0.72],
      [FALL_HIT, 0.2, 0.86, -0.62],
      [0.8, 0.2, 0.2, -0.82],
      [0.95, 0.18, 0.05, -0.82],
      [1.6, 0.16, 0.02, -0.6],
      [1.95, 0.15, 0, -0.34],
      [2.4, 0.13, 0, -0.1],
    ],
    footL: [
      [0, -0.13, 0.02, 0.05],
      [0.18, -0.15, 0.3, -0.7],
      [0.4, -0.2, 1.12, -0.58],
      [FALL_HIT, -0.24, 0.98, -0.5],
      [0.84, -0.2, 0.26, -0.8],
      [1, -0.18, 0.05, -0.8],
      [1.65, -0.17, 0.02, -0.5],
      [2.4, -0.13, 0, 0.02],
    ],
    toe: [
      [0, 0, 0],
      [0.3, -0.5, -0.5],
      [1.5, -0.4, -0.4],
      [1.9, 0, 0],
    ],
    step: [
      [0, 0, 0],
      [0.06, 1, 1],
      [2.45, 1, 1],
      [2.7, 0, 0],
    ],
    handR: [
      [0, 0.35, 1.1, -0.1],
      [0.2, 0.62, 1.55, -0.15],
      [0.4, 0.68, 1.3, 0.1],
      [FALL_HIT, 0.66, 0.12, 0.42],
      [1.5, 0.64, 0.08, 0.4],
      [1.9, 0.42, 0.08, 0.34],
      [2.3, 0.26, 0.62, -0.26],
      [FALL_LONG, 0.24, 0.9, -0.08],
    ],
    handL: [
      [0, -0.35, 1.1, -0.1],
      [0.2, -0.66, 1.62, -0.05],
      [0.4, -0.7, 1.36, 0.15],
      [FALL_HIT, -0.68, 0.12, 0.45],
      [1.1, -0.66, 0.08, 0.42],
      // First of all: does the head still sit on top?
      [1.45, -0.16, 0.3, 0.6],
      [1.9, -0.42, 0.08, 0.34],
      [2.3, -0.26, 0.62, -0.26],
      [FALL_LONG, -0.24, 0.9, -0.08],
    ],
    reach: [
      [0, 1, 1],
      [2.4, 1, 1],
      [FALL_LONG, 0, 0],
    ],
    curl: [[0, 0.05, 0.4]],
  },
};
/** How high the whole body flies during the fall (m). */
export const fallHop = (t: number) =>
  t < 0.1 || t > FALL_HIT
    ? 0
    : Math.sin((Math.PI * (t - 0.1)) / (FALL_HIT - 0.1)) * 0.24;

/** "Present!": the arm up as high as it goes, the other hand on the knee. */
export const PRESENT: Motion = {
  seconds: 2.6,
  contact: 0.3,
  fade: [0.12, 0.5],
  tracks: {
    handR: [
      [0, 0.26, 1.1, -0.2],
      [0.28, 0.24, 2.02, -0.12],
      [1.9, 0.26, 2, -0.12],
      [2.6, 0.24, 1, -0.1],
    ],
    elbowR: [[0, 0.8, 0.1, 0.2]],
    spine: [
      [0, 0.3, 0, 0],
      [0.3, -0.06, 0, 0.1],
      [0.7, 0.05, 0, 0.08],
      [1.1, -0.03, 0, 0.08],
      [1.5, 0.05, 0, 0.08],
      [2.6, 0.08, 0, 0],
    ],
    reach: [[0, 0, 1]],
    curl: [[0, 0.4, 0.05]],
    step: [[0, 0, 0]],
  },
};

/** Hands on the knees, the back goes up and down. */
export const PANTING: Stance = {
  width: 0.17,
  stagger: 0.05,
  hold: false,
  tracks: {
    hip: [[0, 0, -0.16, 0.17]],
    turn: [[0, 0.5, 0, 0]],
    spine: [[0, 0.24, 0, 0]],
    head: [[0, -0.55, 0, 0]],
    handL: [[0, -0.2, 0.6, -0.3]],
    handR: [[0, 0.2, 0.6, -0.3]],
    elbowL: [[0, -0.9, 0.1, 0.4]],
    elbowR: [[0, 0.9, 0.1, 0.4]],
    reach: [[0, 1, 1]],
    curl: [[0, 0.4, 0.4]],
  },
};
