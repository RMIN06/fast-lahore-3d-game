import type { Motion, Stance } from '../sports/athlete';
import { SIT_LISTEN } from './poses';

// The two classmates who play along in "Paper throw"; numbers as in poses.ts.

const sit = (tracks: Stance['tracks']): Stance => ({
  ...SIT_LISTEN,
  tracks: { ...SIT_LISTEN.tracks, ...tracks },
});

/** Fast asleep, the forehead on the arms. */
export const SLEEP = sit({
  hip: [[0, 0, -0.385, 0]],
  spine: [[0, 0.86, 0, 0.05]],
  head: [[0, 0.5, 0.2, 0]],
  handL: [[0, 0.06, 0.83, -0.5]],
  handR: [[0, -0.05, 0.86, -0.47]],
  elbowL: [[0, -1, -0.2, 0]],
  elbowR: [[0, 1, -0.2, 0]],
});
/** Up like a rocket: straight as a soldier, arms at the sides. */
export const WAKE: Motion = {
  seconds: 3.4,
  contact: 0.22,
  fade: [0.1, 0.5],
  tracks: {
    hip: [
      [0, 0, -0.385, 0],
      [0.22, 0, 0.03, 0.05],
      [0.34, 0, -0.03, 0.04],
      [2.5, 0, -0.03, 0.04],
      [3.1, 0, -0.385, 0.02],
      [3.4, 0, -0.385, 0],
    ],
    spine: [
      [0, 0.8, 0, 0],
      [0.22, -0.1, 0, 0],
      [2.5, -0.04, 0, 0],
      [3.4, 0.5, 0, 0],
    ],
    head: [
      [0, 0.4, 0, 0],
      [0.22, -0.18, 0, 0],
      [0.7, -0.05, 0.6, 0],
      [1.2, -0.05, -0.6, 0],
      [1.8, 0, 0, 0],
      [3.4, 0.4, 0, 0],
    ],
    handL: [
      [0, 0.06, 0.83, -0.4],
      [0.24, -0.24, 0.84, -0.02],
      [2.6, -0.24, 0.84, -0.02],
      [3.4, 0.06, 0.83, -0.4],
    ],
    // The other hand salutes.
    handR: [
      [0, -0.05, 0.86, -0.4],
      [0.24, 0.24, 0.9, -0.05],
      [0.5, 0.14, 1.62, -0.14],
      [1.7, 0.14, 1.62, -0.14],
      [2, 0.24, 0.84, -0.02],
      [2.6, 0.24, 0.84, -0.02],
      [3.4, -0.05, 0.86, -0.4],
    ],
    elbowL: [[0, -0.7, -0.1, 0.6]],
    elbowR: [[0, 1, -0.1, 0.2]],
    curl: [[0, 0.2, 0.1]],
  },
};
/** "Here! To me!": an open hand over the heads. */
export const HAND_UP = sit({
  spine: [[0, 0.02, 0, 0.1]],
  handR: [[0, 0.26, 1.6, -0.1]],
  elbowR: [[0, 0.9, 0, 0.2]],
  curl: [[0, 0.3, 0.04]],
});
/** Got it: the fist closes, the arm comes down, a small bow. */
export const GOT_IT: Motion = {
  seconds: 2.6,
  contact: 0.05,
  fade: [0.06, 0.5],
  tracks: {
    handR: [
      [0, 0.26, 1.62, -0.06],
      [0.12, 0.27, 1.57, 0.02],
      [0.5, 0.24, 1.62, -0.1],
      [1, 0.05, 1.08, -0.24],
      [2.6, 0.05, 1.08, -0.24],
    ],
    spine: [
      [0, 0.02, 0, 0.1],
      [0.9, 0.05, 0, 0],
      [1.4, 0.55, 0, 0],
      [1.9, 0.1, 0, 0],
      [2.6, 0.1, 0, 0],
    ],
    elbowR: [[0, 0.9, -0.2, 0.2]],
    curl: [[0, 0.3, 0.85]],
  },
};
