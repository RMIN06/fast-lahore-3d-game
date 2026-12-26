import type { Motion, Stance, Tracks } from '../../sports/athlete';

// How people move in the night: a friend who jumps out, laughter that bends one
// double, and a guard with a torch under his chin. Metres and radians of a
// 1.75 m body facing −z, as in sports/motion.ts.

const still = (...v: number[]) => [[0, ...v]];

const upLeft = (x: number, y: number, z: number) => still(-x, y, z);

/** Both hands up like claws, leaning over you. */
export const BHAO: Stance = {
  width: 0.24,
  stagger: 0.14,
  tracks: {
    hip: still(0, -0.05, -0.02),
    turn: still(0.12, 0, 0),
    spine: still(0.24, 0, 0),
    head: still(-0.18, 0, 0),
    handR: still(0.34, 1.68, -0.36),
    handL: upLeft(0.34, 1.68, -0.36),
    elbowR: still(1, -0.4, 0.2),
    elbowL: still(-1, -0.4, 0.2),
    reach: still(1, 1),
    curl: still(0.42, 0.42),
  },
};

const shake = (at: number, n: number, y: number, z: number, x: number) =>
  Array.from({ length: n * 2 + 1 }, (_, i) => [
    at + i * 0.13,
    x,
    y + (i % 2 ? 0.018 : 0),
    z,
  ]);
const laugh = (seconds: number, deep: number): Motion => {
  const n = Math.floor((seconds - 0.9) / 0.26);
  const tracks: Tracks = {
    spine: [
      [0, 0.05, 0, 0],
      ...Array.from({ length: n * 2 }, (_, i) => [
        0.35 + i * 0.13,
        deep + (i % 2 ? 0.05 : 0),
        0,
        0.03,
      ]),
      [seconds, 0.05, 0, 0],
    ],
    head: [
      [0, -0.2, 0, 0],
      [0.4, -0.1, 0.1, 0],
      [seconds * 0.6, -0.25, -0.1, 0.05],
      [seconds, 0, 0, 0],
    ],
    handR: shake(0.2, n, 1.03, -0.2, 0.07),
    handL: shake(0.26, n, 0.98, -0.2, -0.09),
    elbowR: still(1, -0.2, 0.2),
    elbowL: still(-1, -0.2, 0.2),
    reach: still(1, 1),
    curl: still(0.3, 0.3),
  };
  return { seconds, contact: 0, fade: [0.25, 0.4], tracks };
};
/** Hands on the belly, bent double. */
export const LAUGH = laugh(3.4, 0.48);
export const CHUCKLE = laugh(2.2, 0.2);

/** Jumps back with both hands in front of the face. */
export const FRIGHT: Motion = {
  seconds: 1.5,
  contact: 0,
  fade: [0.06, 0.5],
  tracks: {
    spine: [
      [0, 0, 0, 0],
      [0.12, -0.24, 0, 0],
      [1.5, -0.05, 0, 0],
    ],
    hip: [
      [0, 0, 0, 0],
      [0.12, 0, -0.07, 0.1],
      [1.5, 0, 0, 0],
    ],
    handR: still(0.16, 1.5, -0.32),
    handL: still(-0.16, 1.46, -0.32),
    elbowR: still(1, -0.5, 0.2),
    elbowL: still(-1, -0.5, 0.2),
    reach: still(1, 1),
    curl: still(0, 0),
  },
};

/** The torch in the right hand under the chin, shining up. */
export const UNDER_CHIN: Stance = {
  width: 0.14,
  stagger: 0.03,
  tracks: {
    spine: still(0.1, 0, 0),
    head: still(-0.02, 0, 0),
    handR: still(0.05, 1.31, -0.25),
    elbowR: still(1, -0.7, 0.1),
    handL: still(-0.24, 0.95, -0.12),
    elbowL: still(-1, -0.4, 0.3),
    dir: still(0, 1, 0.12),
    face: still(-1, 0, 0),
    reach: still(0.6, 1),
    curl: still(0.3, 0.95),
  },
};
/** The same torch, held low towards the work. */
export const LIGHTS: Stance = {
  width: 0.14,
  stagger: 0.04,
  tracks: {
    handR: still(0.24, 1.08, -0.34),
    elbowR: still(1, -0.8, 0.3),
    dir: still(0, -0.15, -1),
    face: still(-1, 0, 0),
    reach: still(0, 1),
    curl: still(0.3, 0.95),
  },
};
