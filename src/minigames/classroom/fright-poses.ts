import type { Motion, Stance } from '../sports/athlete';

// How the teacher holds themselves in the dark scenes; numbers as in poses.ts.

const FREE = { width: 0.1, stagger: 0.02, splay: 0.12, hold: true };
/** Nothing moves; the arms hang. */
export const STILL: Stance = {
  ...FREE,
  tracks: {
    spine: [[0, 0.05, 0, 0]],
    head: [[0, 0.16, 0, 0]],
    handL: [[0, -0.25, 0.79, -0.03]],
    handR: [[0, 0.25, 0.79, -0.03]],
    elbowL: [[0, -0.6, -0.1, 0.8]],
    elbowR: [[0, 0.6, -0.1, 0.8]],
    dir: [[0, 0, -1, -0.1]],
    face: [[0, -1, 0, 0]],
    reach: [[0, 1, 1]],
    curl: [[0, 0.45, 0.6]],
  },
};
/** Walks slowly, heavily, the head low. */
export const PROWL: Stance = {
  ...FREE,
  width: 0.12,
  tracks: {
    spine: [[0, 0.13, 0, 0]],
    head: [[0, 0.1, 0, 0]],
    elbowL: [[0, -0.7, -0.1, 0.7]],
    elbowR: [[0, 0.7, -0.1, 0.7]],
    curl: [[0, 0.5, 0.6]],
  },
};
/** Bent down to somebody who sits: a hand on the desk, a hand that asks. */
export const LEAN: Stance = {
  width: 0.16,
  stagger: 0.12,
  splay: 0.1,
  hold: false,
  tracks: {
    hip: [[0, 0, -0.12, 0.16]],
    spine: [[0, 0.98, 0, 0]],
    head: [[0, -0.5, 0, 0.06]],
    handL: [[0, -0.3, 0.8, -0.4]],
    handR: [[0, 0.24, 0.86, -0.36]],
    elbowL: [[0, -0.8, 0.1, 0.4]],
    elbowR: [[0, 0.8, 0.1, 0.4]],
    reach: [[0, 1, 1]],
    curl: [[0, 0.3, 0.3]],
  },
};
/** The hand comes for the phone, below the eyes, and closes. */
export const TAKE: Motion = {
  seconds: 1.5,
  contact: 0.6,
  fade: [0.2, 0.3],
  tracks: {
    handR: [
      [0, 0.24, 0.95, -0.4],
      [0.6, 0.1, 0.92, -0.44],
      [0.85, 0.1, 0.92, -0.44],
      [1.5, 0.25, 1, -0.3],
    ],
    reach: [[0, 1, 1]],
    curl: [
      [0, 0.3, 0.05],
      [0.55, 0.3, 0.05],
      [0.75, 0.3, 0.75],
      [1.5, 0.3, 0.75],
    ],
  },
};
/** Both hands go out and take hold of somebody at the shoulders. */
export const GRAB: Motion = {
  seconds: 1.4,
  contact: 0.4,
  fade: [0.18, 0.3],
  tracks: {
    spine: [
      [0, 0.2, 0, 0],
      [0.4, 0.5, 0, 0],
      [1.4, -0.08, 0, 0],
    ],
    handL: [
      [0, -0.28, 1.1, -0.35],
      [0.4, -0.2, 1.08, -0.62],
      [1.4, -0.2, 1.42, -0.42],
    ],
    handR: [
      [0, 0.28, 1.1, -0.35],
      [0.4, 0.2, 1.08, -0.62],
      [1.4, 0.2, 1.42, -0.42],
    ],
    reach: [[0, 1, 1]],
    curl: [
      [0, 0.05, 0.05],
      [0.35, 0.05, 0.05],
      [0.5, 0.8, 0.8],
      [1.4, 0.8, 0.8],
    ],
  },
};
/** Somebody lies over the shoulder: one arm round the legs. */
export const CARRY: Stance = {
  ...FREE,
  width: 0.13,
  hold: false,
  tracks: {
    spine: [[0, 0.1, 0, -0.06]],
    handR: [[0, 0.16, 1.28, -0.34]],
    elbowR: [[0, 1, -0.4, 0.1]],
    handL: [[0, -0.05, 1.32, -0.36]],
    elbowL: [[0, -0.8, -0.6, 0]],
    reach: [[0, 1, 1]],
    curl: [[0, 0.7, 0.7]],
  },
};
/** Away with it: both arms push out. */
export const THROW: Motion = {
  seconds: 1.3,
  contact: 0.3,
  fade: [0.12, 0.4],
  tracks: {
    spine: [
      [0, -0.12, 0, 0],
      [0.3, 0.42, 0, 0],
      [0.7, 0.25, 0, 0],
      [1.3, 0.05, 0, 0],
    ],
    handL: [
      [0, -0.2, 1.35, -0.2],
      [0.3, -0.18, 1.32, -0.66],
      [1.3, -0.24, 0.9, -0.2],
    ],
    handR: [
      [0, 0.2, 1.35, -0.2],
      [0.3, 0.18, 1.32, -0.66],
      [1.3, 0.24, 0.9, -0.2],
    ],
    reach: [[0, 1, 1]],
    curl: [[0, 0.1, 0.1]],
  },
};
/** That is done: the palms rub each other clean. */
export const DUST: Motion = {
  seconds: 1.5,
  contact: 0.2,
  fade: [0.2, 0.3],
  tracks: {
    handL: Array.from({ length: 7 }, (_, i) => [
      i * 0.24,
      -0.045,
      i % 2 ? 1.2 : 1.1,
      -0.34,
    ]),
    handR: Array.from({ length: 7 }, (_, i) => [
      i * 0.24,
      0.045,
      i % 2 ? 1.1 : 1.2,
      -0.34,
    ]),
    elbowL: [[0, -0.8, -0.5, 0.2]],
    elbowR: [[0, 0.8, -0.5, 0.2]],
    reach: [[0, 1, 1]],
    curl: [[0, 0.1, 0.1]],
  },
};
