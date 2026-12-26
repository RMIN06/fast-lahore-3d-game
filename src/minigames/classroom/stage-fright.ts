import type { Motion, Stance } from '../sports/athlete';
import { SIT_LISTEN } from './poses';

// Bodies of the presentation: the speaker who holds on to the lectern, and the
// one who sleeps. Units and axes as in poses.ts.

/** Both hands on the edge of the lectern; the game lets them tremble. */
export const speakerStance = (): Stance & {
  tracks: { handL: number[][]; handR: number[][] };
} => ({
  width: 0.13,
  stagger: 0.04,
  splay: 0.14,
  hold: false,
  tracks: {
    spine: [[0, 0.06, 0, 0]],
    handL: [[0, -0.23, 1.2, -0.34]],
    handR: [[0, 0.23, 1.2, -0.34]],
    elbowL: [[0, -0.8, -0.5, 0.35]],
    elbowR: [[0, 0.8, -0.5, 0.35]],
    reach: [[0, 1, 1]],
    curl: [[0, 0.42, 0.42]],
  },
});

/** The head on the arms, the arms on the desk. */
export const SIT_SLEEP: Stance = {
  ...SIT_LISTEN,
  tracks: {
    ...SIT_LISTEN.tracks,
    hip: [[0, 0, -0.385, 0.02]],
    turn: [[0, 0.12, 0, 0]],
    spine: [[0, 0.62, 0.08, 0.05]],
    head: [[0, 0.5, 0.35, 0.3]],
    handL: [[0, 0.1, 0.82, -0.44]],
    handR: [[0, -0.1, 0.84, -0.4]],
    elbowL: [[0, -0.95, -0.2, -0.1]],
    elbowR: [[0, 0.95, -0.2, -0.1]],
    curl: [[0, 0.5, 0.5]],
  },
};

/** Shoots up from the desk, both arms in the air. */
export const JERK: Motion = {
  seconds: 1.7,
  contact: 0.18,
  fade: [0.05, 0.6],
  tracks: {
    hip: [
      [0, 0, -0.385, 0.03],
      [0.16, 0, -0.27, 0.07],
      [0.5, 0, -0.385, 0.08],
    ],
    spine: [
      [0, 0.5, 0, 0],
      [0.16, -0.26, 0, 0],
      [0.45, -0.08, 0.2, 0],
      [0.8, -0.06, -0.25, 0],
      [1.7, 0.1, 0, 0],
    ],
    head: [
      [0, 0.4, 0, 0],
      [0.16, -0.3, 0, 0],
      [0.5, -0.05, 0.6, 0],
      [0.9, -0.05, -0.6, 0],
      [1.7, 0, 0, 0],
    ],
    handL: [
      [0, 0, 0.85, -0.4],
      [0.18, -0.34, 1.52, -0.3],
      [0.6, -0.3, 1.36, -0.32],
      [1.7, -0.16, 0.82, -0.36],
    ],
    handR: [
      [0, 0, 0.85, -0.4],
      [0.18, 0.34, 1.56, -0.3],
      [0.6, 0.3, 1.4, -0.32],
      [1.7, 0.14, 0.82, -0.38],
    ],
    curl: [[0, 0.05, 0.05]],
    reach: [[0, 1, 1]],
  },
};

/** The arm swings over the shoulder: a piece of chalk flies. */
export const CHALK_THROW: Motion = {
  seconds: 0.9,
  contact: 0.2,
  fade: [0.06, 0.35],
  tracks: {
    handR: [
      [0, 0.26, 1.4, -0.1],
      [0.1, 0.3, 1.62, 0],
      [0.22, 0.12, 1.56, -0.56],
      [0.4, 0, 1.26, -0.5],
      [0.9, 0.2, 1.2, -0.34],
    ],
    elbowR: [[0, 0.9, 0.1, 0.2]],
    spine: [
      [0, 0, -0.15, 0],
      [0.22, 0.12, 0.2, 0],
      [0.9, 0.06, 0, 0],
    ],
    curl: [[0, 0.4, 0.6]],
  },
};

/** One clap in front of the chest; the same for the player and for others. */
export const ONE_CLAP: Motion = {
  seconds: 0.8,
  contact: 0.16,
  fade: [0.07, 0.3],
  tracks: {
    handL: [
      [0, -0.2, 1.3, -0.34],
      [0.16, -0.025, 1.34, -0.4],
      [0.3, -0.12, 1.3, -0.38],
      [0.8, -0.23, 1.2, -0.34],
    ],
    handR: [
      [0, 0.2, 1.3, -0.34],
      [0.16, 0.025, 1.35, -0.4],
      [0.3, 0.12, 1.3, -0.38],
      [0.8, 0.23, 1.2, -0.34],
    ],
    curl: [[0, 0.05, 0.05]],
    reach: [[0, 1, 1]],
  },
};

/** Thank you: the right hand goes to the heart, a small bow. */
export const THANKS: Motion = {
  seconds: 3.4,
  contact: 0.6,
  fade: [0.35, 0.6],
  tracks: {
    handR: [
      [0, 0.2, 1.2, -0.3],
      [0.6, -0.03, 1.36, -0.17],
      [2.8, -0.03, 1.36, -0.17],
      [3.4, 0.2, 1.2, -0.3],
    ],
    elbowR: [[0, 0.9, -0.5, 0]],
    spine: [
      [0, 0.04, 0, 0],
      [0.7, 0.04, 0, 0],
      [1.3, 0.32, 0, 0],
      [2.2, 0.05, 0, 0],
    ],
    head: [
      [0, 0, 0, 0],
      [1.3, 0.22, 0, 0],
      [2.2, 0, 0, 0],
    ],
    curl: [[0, 0.4, 0.12]],
  },
};
