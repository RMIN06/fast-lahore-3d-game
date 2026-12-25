import type { Motion, Stance, Tracks } from '../sports/athlete';

// How people in a classroom hold themselves, for the solver of the sports
// (sports/athlete.ts): metres for a 1.75 m person who faces −z, x to the right,
// y up. Rows are [seconds, x, y, z]; turns are [lean forward, turn left, bend
// left] in radians.

/** Seat height of the chairs is 0.45 m. */
const SITTING: Tracks = {
  hip: [[0, 0, -0.385, 0.06]],
  turn: [[0, -0.06, 0, 0]],
  spine: [[0, 0.16, 0, 0]],
  footL: [[0, -0.13, 0, -0.36]],
  footR: [[0, 0.13, 0, -0.36]],
  step: [[0, 1, 1]],
  toe: [[0, 0, 0]],
  reach: [[0, 1, 1]],
};
const seated = (tracks: Tracks): Stance => ({
  width: 0.13,
  stagger: 0,
  hold: false,
  tracks: { ...SITTING, ...tracks },
});

/** Arms on the desk, looking at the board. */
export const SIT_LISTEN = seated({
  handL: [[0, -0.16, 0.8, -0.36]],
  handR: [[0, 0.14, 0.8, -0.38]],
  elbowL: [[0, -0.7, -0.5, 0.4]],
  elbowR: [[0, 0.7, -0.5, 0.4]],
  curl: [[0, 0.35, 0.35]],
});
/** Bored: the cheek in the hand. */
export const SIT_BORED = seated({
  spine: [[0, 0.3, 0.05, 0.1]],
  head: [[0, 0.12, 0, 0.16]],
  handL: [[0, -0.1, 1.06, -0.24]],
  handR: [[0, 0.16, 0.8, -0.36]],
  elbowL: [[0, -0.6, -0.8, -0.2]],
  elbowR: [[0, 0.7, -0.5, 0.4]],
  curl: [[0, 0.5, 0.35]],
});
/** The player: the right hand is moved by the phone. */
export const playerStance = (): Stance & { tracks: { handR: number[][] } } => ({
  ...seated({}),
  hold: true,
  tracks: {
    ...SITTING,
    handL: [[0, -0.13, 0.62, -0.2]],
    handR: [[0, 0.05, 0.62, -0.2]],
    elbowL: [[0, -0.6, -0.5, 0.5]],
    elbowR: [[0, 0.7, -0.6, 0.4]],
    dir: [[0, 0, 0.72, -0.7]],
    face: [[0, 0, 0.7, 0.72]],
    // Flat behind the phone; more, and a finger comes through it.
    curl: [[0, 0.4, 0.08]],
  },
});

const FREE = { width: 0.12, stagger: 0.05, splay: 0.16, hold: true };
/** Teacher at the board: the row of `handR` is moved by the writing. */
export const boardStance = (): Stance & { tracks: { handR: number[][] } } => ({
  ...FREE,
  tracks: {
    spine: [[0, 0.02, 0.05, 0]],
    handR: [[0, 0.3, 1.5, -0.5]],
    handL: [[0, -0.2, 1.02, -0.2]],
    elbowR: [[0, 0.75, -0.75, 0.25]],
    elbowL: [[0, -0.6, -0.5, 0.6]],
    dir: [[0, -0.25, 0.45, -0.85]],
    face: [[0, -0.8, -0.5, 0]],
    reach: [[0, 0.85, 1]],
    curl: [[0, 0.5, 0.72]],
  },
});
/** Facing the class with the marker in the hand. */
export const TEACH: Stance = {
  ...FREE,
  tracks: {
    handR: [[0, 0.17, 1.08, -0.27]],
    handL: [[0, -0.15, 1.05, -0.26]],
    elbowR: [[0, 0.7, -0.6, 0.45]],
    elbowL: [[0, -0.7, -0.6, 0.45]],
    dir: [[0, -0.6, 0.5, -0.5]],
    face: [[0, -0.5, -0.6, 0.4]],
    reach: [[0, 1, 1]],
    curl: [[0, 0.45, 0.75]],
  },
};
/** Walking between the rows, the left hand behind the back. */
export const STROLL: Stance = {
  ...FREE,
  stagger: 0.03,
  tracks: {
    handL: [[0, -0.06, 0.98, 0.2]],
    handR: [[0, 0.24, 0.84, -0.06]],
    elbowL: [[0, -0.9, 0, 0.5]],
    elbowR: [[0, 0.5, -0.2, 0.9]],
    dir: [[0, 0, -0.5, -0.8]],
    face: [[0, -1, 0, 0]],
    reach: [[0, 1, 0.55]],
    curl: [[0, 0.4, 0.7]],
  },
};
/** Hands on the hips: not amused. */
export const STERN: Stance = {
  ...FREE,
  width: 0.17,
  tracks: {
    spine: [[0, 0.06, 0, 0]],
    handL: [[0, -0.21, 1.02, -0.03]],
    handR: [[0, 0.22, 1.02, -0.04]],
    elbowL: [[0, -1, 0, 0.35]],
    elbowR: [[0, 1, 0, 0.35]],
    dir: [[0, 0.1, -0.8, -0.5]],
    face: [[0, -1, 0, 0]],
    reach: [[0, 1, 1]],
    curl: [[0, 0.55, 0.7]],
  },
};

/** The left fist in front of the mouth, two jerks of the chest. */
export const COUGH: Motion = {
  seconds: 1.25,
  contact: 0.3,
  fade: [0.16, 0.3],
  tracks: {
    handL: [
      [0, -0.12, 1.3, -0.22],
      [0.2, -0.03, 1.5, -0.19],
      [1, -0.03, 1.5, -0.19],
      [1.25, -0.12, 1.2, -0.22],
    ],
    elbowL: [[0, -0.7, -0.8, 0.1]],
    reach: [[0, 1, 1]],
    spine: [
      [0, 0.05, 0, 0],
      [0.26, 0.08, 0, 0],
      [0.36, 0.3, 0, 0],
      [0.52, 0.12, 0, 0],
      [0.68, 0.3, 0, 0],
      [0.9, 0.1, 0, 0],
    ],
    head: [
      [0, 0, 0, 0],
      [0.36, 0.28, 0, 0],
      [0.52, 0.1, 0, 0],
      [0.68, 0.26, 0, 0],
      [0.95, 0, 0, 0],
    ],
    curl: [[0, 0.9, 0.72]],
  },
};
/** The marker stops; the head goes to one side. */
export const THINK: Motion = {
  seconds: 1.3,
  contact: 0.4,
  fade: [0.28, 0.35],
  tracks: {
    handR: [
      [0, 0.22, 1.32, -0.34],
      [1.3, 0.2, 1.28, -0.32],
    ],
    head: [
      [0, 0, 0, 0],
      [0.45, -0.16, 0.1, 0.2],
      [1.3, -0.1, 0.05, 0.15],
    ],
    spine: [[0, -0.03, 0, 0]],
  },
};
/** Both hands in front of the belly: the cap goes on. */
export const CAP: Motion = {
  seconds: 1,
  contact: 0.42,
  fade: [0.2, 0.3],
  tracks: {
    handR: [
      [0, 0.12, 1.2, -0.3],
      [0.42, 0.055, 1.17, -0.3],
      [1, 0.09, 1.16, -0.29],
    ],
    handL: [
      [0, -0.14, 1.18, -0.3],
      [0.42, -0.035, 1.17, -0.3],
      [1, -0.08, 1.16, -0.29],
    ],
    elbowL: [[0, -0.8, -0.5, 0.35]],
    dir: [[0, -0.95, 0.1, -0.2]],
    face: [[0, 0, -0.7, 0.7]],
    head: [[0, 0.32, 0, 0]],
    reach: [[0, 1, 1]],
    curl: [[0, 0.75, 0.78]],
  },
};
/** A look at the wrist. */
export const WATCH: Motion = {
  seconds: 1.15,
  contact: 0.45,
  fade: [0.22, 0.3],
  tracks: {
    handL: [
      [0, -0.12, 1.12, -0.25],
      [0.35, 0.03, 1.25, -0.28],
      [1, 0.03, 1.25, -0.28],
    ],
    elbowL: [[0, -0.9, -0.1, 0]],
    head: [
      [0, 0.1, 0, 0],
      [0.35, 0.42, 0.08, 0],
      [0.95, 0.4, 0.08, 0],
    ],
    reach: [[0, 1, 1]],
    curl: [[0, 0.6, 0.72]],
  },
};
/** The arm shoots out: you! */
export const POINT: Motion = {
  seconds: 3.2,
  contact: 0.35,
  fade: [0.16, 0.5],
  tracks: {
    handR: [
      [0, 0.2, 1.25, -0.3],
      [0.3, 0.1, 1.42, -0.68],
      [0.55, 0.11, 1.4, -0.64],
      [0.8, 0.1, 1.44, -0.67],
      [1.05, 0.11, 1.39, -0.64],
      [1.3, 0.1, 1.43, -0.67],
      [2.6, 0.11, 1.4, -0.65],
      [3.2, 0.18, 1.2, -0.4],
    ],
    handL: [[0, -0.21, 1.02, -0.03]],
    elbowL: [[0, -1, 0, 0.35]],
    dir: [[0, 0, 0.1, -1]],
    face: [[0, -0.6, -0.8, 0]],
    turn: [[0, 0.02, 0.18, 0]],
    spine: [[0, 0.14, 0.05, 0]],
    reach: [[0, 1, 1]],
    curl: [[0, 0.55, 0.8]],
  },
};
/** Open hands: explaining. */
export const EXPLAIN: Motion = {
  seconds: 2.4,
  contact: 0.6,
  fade: [0.35, 0.5],
  tracks: {
    handR: [
      [0, 0.2, 1.12, -0.3],
      [0.5, 0.3, 1.24, -0.42],
      [1, 0.24, 1.14, -0.36],
      [1.5, 0.34, 1.26, -0.42],
      [2.4, 0.2, 1.1, -0.3],
    ],
    handL: [
      [0, -0.18, 1.1, -0.3],
      [0.6, -0.3, 1.22, -0.4],
      [1.2, -0.22, 1.12, -0.34],
      [1.7, -0.32, 1.2, -0.4],
      [2.4, -0.18, 1.08, -0.28],
    ],
    reach: [[0, 1, 1]],
    curl: [[0, 0.15, 0.7]],
  },
};

/** Yes: three nods, and an open hand towards whoever said it. */
export const NOD: Motion = {
  seconds: 1.9,
  contact: 0.4,
  fade: [0.22, 0.4],
  tracks: {
    head: [
      [0, 0, 0, 0],
      [0.25, 0.3, 0, 0],
      [0.5, -0.06, 0, 0],
      [0.75, 0.3, 0, 0],
      [1, -0.04, 0, 0],
      [1.25, 0.22, 0, 0],
      [1.6, 0, 0, 0],
    ],
    handR: [
      [0, 0.2, 1.1, -0.3],
      [0.45, 0.24, 1.26, -0.48],
      [1.3, 0.24, 1.24, -0.47],
      [1.9, 0.18, 1.1, -0.3],
    ],
    reach: [[0, 1, 1]],
    curl: [[0, 0.4, 0.6]],
  },
};
/** No: the head goes from side to side. */
export const SHAKE: Motion = {
  seconds: 1.8,
  contact: 0.4,
  fade: [0.2, 0.4],
  tracks: {
    head: [
      [0, 0.05, 0, 0],
      [0.25, 0.08, 0.32, 0],
      [0.55, 0.08, -0.32, 0],
      [0.85, 0.08, 0.28, 0],
      [1.15, 0.08, -0.22, 0],
      [1.5, 0.05, 0, 0],
    ],
    spine: [[0, 0.05, 0, 0]],
  },
};

// ---------------------------------------------------------------- classmates

/** "Sir! Sir!": the arm up high. */
export const RAISE: Motion = {
  seconds: 3,
  contact: 0.4,
  fade: [0.25, 0.4],
  tracks: {
    handR: [
      [0, 0.2, 1.1, -0.3],
      [0.35, 0.24, 1.72, -0.12],
      [0.6, 0.29, 1.7, -0.12],
      [0.85, 0.2, 1.73, -0.12],
      [1.1, 0.29, 1.7, -0.12],
      [1.35, 0.2, 1.73, -0.12],
      [2.7, 0.24, 1.71, -0.12],
    ],
    elbowR: [[0, 0.8, 0, 0.2]],
    spine: [[0, 0.02, 0, 0.08]],
    curl: [[0, 0.3, 0.05]],
  },
};
/** Leans over and whispers behind the hand; −1 to the left, 1 to the right. */
export const whisper = (side: -1 | 1): Motion => ({
  seconds: 1.9,
  contact: 0.4,
  fade: [0.28, 0.45],
  tracks: {
    spine: [[0, 0.2, -side * 0.28, -side * 0.24]],
    [side > 0 ? 'handL' : 'handR']: [[0, side * 0.1, 1.12, -0.26]],
    [side > 0 ? 'elbowL' : 'elbowR']: [[0, -side * 0.6, -0.8, 0]],
    curl: [[0, 0.15, 0.15]],
  },
});
/** Shoulders shake with quiet laughter. */
export const GIGGLE: Motion = {
  seconds: 1.8,
  contact: 0.3,
  fade: [0.25, 0.4],
  tracks: {
    handL: [[0, -0.02, 1.13, -0.24]],
    elbowL: [[0, -0.7, -0.8, 0]],
    spine: Array.from({ length: 9 }, (_, i) => [
      i * 0.2,
      i % 2 ? 0.33 : 0.24,
      0,
      0,
    ]),
    curl: [[0, 0.4, 0.4]],
  },
};
/** Both hands meet, again and again. */
export const CLAP: Motion = {
  seconds: 1.92,
  contact: 0.16,
  fade: [0.2, 0.3],
  tracks: {
    handL: Array.from({ length: 13 }, (_, i) => [
      i * 0.16,
      i % 2 ? -0.03 : -0.12,
      1.12,
      -0.34,
    ]),
    handR: Array.from({ length: 13 }, (_, i) => [
      i * 0.16,
      i % 2 ? 0.03 : 0.12,
      1.13,
      -0.34,
    ]),
    elbowL: [[0, -0.8, -0.6, 0.2]],
    elbowR: [[0, 0.8, -0.6, 0.2]],
    curl: [[0, 0.1, 0.1]],
  },
};

/** Throwing from the chair: hips and the right hand are moved by the game. */
export const throwStance = (): Stance & {
  tracks: { hip: number[][]; handR: number[][] };
} => {
  const base = playerStance();
  return {
    ...base,
    tracks: {
      ...base.tracks,
      hip: [[0, 0, -0.385, 0.06]],
      handR: [[0, 0.2, 1.1, -0.36]],
      handL: [[0, -0.2, 0.8, -0.34]],
      elbowR: [[0, 0.7, -0.7, 0.3]],
      dir: [[0, 0, 1, 0]],
      face: [[0, -1, 0, 0]],
      curl: [[0, 0.4, 0.62]],
    },
  };
};
