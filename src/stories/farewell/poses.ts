import type { Stance } from '../../minigames/sports/athlete';

// How the friends stand on farewell day (rows as in minigames/classroom/poses.ts).

const FREE = { width: 0.12, stagger: 0.04, splay: 0.16, hold: false };

/** Asleep on both feet, the cheek on a pillow. */
export const SLEEPS: Stance = {
  ...FREE,
  tracks: {
    spine: [[0, 0.1, 0, 0.12]],
    head: [[0, 0.16, 0.1, 0.5]],
    handL: [[0, -0.2, 1.5, -0.16]],
    handR: [[0, 0.02, 1.38, -0.2]],
    elbowL: [[0, -0.8, -0.6, 0]],
    elbowR: [[0, 0.6, -0.8, 0]],
    reach: [[0, 1, 1]],
    curl: [[0, 0.4, 0.4]],
  },
};
/** The phone is the world. */
export const PHONES: Stance = {
  ...FREE,
  tracks: {
    spine: [[0, 0.1, 0, 0]],
    head: [[0, 0.5, 0, 0]],
    handL: [[0, -0.05, 1.2, -0.32]],
    handR: [[0, 0.06, 1.22, -0.34]],
    elbowL: [[0, -0.6, -0.8, 0.2]],
    elbowR: [[0, 0.6, -0.8, 0.2]],
    reach: [[0, 1, 1]],
    curl: [[0, 0.6, 0.6]],
  },
};
/** Eats out of a tin; the right hand is moved by the story. */
export const eats = (): Stance & { tracks: { handR: number[][] } } => ({
  ...FREE,
  tracks: {
    head: [[0, 0.22, 0, 0]],
    handL: [[0, -0.08, 1.16, -0.3]],
    handR: [[0, 0.1, 1.26, -0.28]],
    elbowL: [[0, -0.7, -0.7, 0.2]],
    elbowR: [[0, 0.8, -0.5, 0.1]],
    reach: [[0, 1, 1]],
    curl: [[0, 0.5, 0.75]],
  },
});
/** Both arms along the body: somebody writes on the back. */
export const STILL: Stance = {
  ...FREE,
  stagger: 0,
  tracks: {
    spine: [[0, 0.06, 0, 0]],
    head: [[0, 0.12, 0, 0]],
    curl: [[0, 0.3, 0.3]],
  },
};
/** A pen on the back of a friend. */
export const WRITES: Stance = {
  ...FREE,
  tracks: {
    head: [[0, 0.16, 0, 0]],
    handR: [[0, 0.12, 1.3, -0.46]],
    handL: [[0, -0.2, 1.12, -0.36]],
    elbowR: [[0, 0.8, -0.6, 0.2]],
    elbowL: [[0, -0.7, -0.6, 0.3]],
    reach: [[0, 1, 1]],
    curl: [[0, 0.3, 0.75]],
  },
};
/** The cake on the flat hand, hidden low; raised it stands beside the head. */
export const carries = (): Stance & { tracks: { handR: number[][] } } => ({
  ...FREE,
  tracks: {
    handR: [[0, 0.26, 1.12, -0.28]],
    elbowR: [[0, 0.8, -0.7, 0.4]],
    reach: [[0, 0, 1]],
    curl: [[0, 0.3, 0.15]],
  },
});
/** Waving: the hand follows the mouse. */
export const waves = (): Stance & { tracks: { handR: number[][] } } => ({
  ...FREE,
  tracks: {
    handR: [[0, 0.32, 1.95, -0.16]],
    elbowR: [[0, 1, -0.3, 0]],
    reach: [[0, 0, 1]],
    curl: [[0, 0.3, 0.05]],
  },
});
/** Sits in the bus and leans to the window. */
export const RIDES: Stance = {
  width: 0.13,
  stagger: 0,
  hold: false,
  tracks: {
    hip: [[0, 0, -0.385, 0.02]],
    footL: [[0, -0.13, 0, -0.3]],
    footR: [[0, 0.13, 0, -0.3]],
    step: [[0, 1, 1]],
    toe: [[0, 0, 0]],
    spine: [[0, 0.1, 0, 0]],
    handL: [[0, -0.2, 0.84, -0.3]],
    handR: [[0, 0.2, 0.84, -0.3]],
    reach: [[0, 1, 1]],
    curl: [[0, 0.4, 0.4]],
  },
};
