import type { Motion } from '../../minigames/sports/athlete';

// The moment at the end of the last run: a hand on a shoulder, and the start it
// gives (rows as in minigames/classroom/poses.ts).

/** Two taps on the shoulder of somebody an arm's length ahead; the hand stays there. */
export const TAP: Motion = {
  seconds: 2.1,
  contact: 0.42,
  fade: [0.16, 0.4],
  tracks: {
    handR: [
      [0, 0.24, 1.15, -0.25],
      [0.3, 0.15, 1.56, -0.42],
      [0.42, 0.14, 1.46, -0.5],
      [0.54, 0.15, 1.54, -0.46],
      [0.66, 0.14, 1.46, -0.5],
      [1.6, 0.14, 1.46, -0.5],
      [2.1, 0.24, 1.1, -0.2],
    ],
    elbowR: [[0, 0.8, -0.6, 0.1]],
    dir: [[0, 0, -0.15, -1]],
    face: [[0, 0, -1, 0.15]],
    spine: [
      [0, 0.04, 0, 0],
      [0.42, 0.14, -0.08, 0],
      [1.6, 0.12, -0.08, 0],
      [2.1, 0.04, 0, 0],
    ],
    reach: [[0, 0, 1]],
    curl: [[0, 0.3, 0.12]],
  },
};

const UP = 0.05,
  DOWN = 0.36,
  HIGH = 0.09;
const start = [
  [0, 0.26, 1.05, -0.15],
  [0.14, 0.34, 1.42, -0.24],
  [0.55, 0.3, 1.36, -0.26],
  [1.1, 0.24, 1.3, -0.28],
  [1.7, 0.24, 1.02, -0.16],
];
/** A start: shoulders up, a small hop, both open hands at the chest. */
export const START: Motion & { hop: (t: number) => number } = {
  seconds: 1.7,
  contact: 0.14,
  fade: [0.06, 0.4],
  hop: (t) => {
    const k = (t - UP) / (DOWN - UP);
    return k > 0 && k < 1 ? HIGH * 4 * k * (1 - k) : 0;
  },
  tracks: {
    handR: start,
    handL: start.map(([t, x, y, z]) => [t!, -x!, y!, z!]),
    elbowR: [[0, 0.8, -0.6, 0.2]],
    elbowL: [[0, -0.8, -0.6, 0.2]],
    hip: [
      [0, 0, -0.03, 0],
      [0.14, 0, 0, 0],
      [0.42, 0, -0.1, 0.02],
      [0.8, 0, -0.03, 0],
    ],
    spine: [
      [0, 0.1, 0, 0],
      [0.14, -0.1, 0, 0],
      [0.55, 0.06, 0, 0],
    ],
    head: [
      [0, 0.1, 0, 0],
      [0.14, -0.16, 0, 0],
      [0.55, 0.05, 0, 0],
    ],
    reach: [[0, 1, 1]],
    curl: [[0, 0.1, 0.1]],
  },
};
