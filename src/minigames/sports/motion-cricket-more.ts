import { sample } from './athlete';
import type { Motion, Tracks } from './athlete';
import { BAT_DRIVE, mirrored } from './motion';
import { BAT_CUT, RUN_WITH_BAT } from './motion-cricket';

// The second set of cricket motions, written like motion-cricket.ts: a 1.75 m
// right-hander facing −Z. For the batter the bowler is at −x, the off side at
// −z and the leg side at +z. Every stroke has the backlift and the contact of
// the drive, so it can follow from a bat that is already up (`windUp`).

/** The rows of a track before the bat comes down. */
const until = (rows: number[][] | undefined, t: number) =>
  rows!.filter(([at]) => at! <= t);
const lift = (key: 'handR' | 'elbowR' | 'elbowL' | 'dir' | 'face') =>
  until(BAT_DRIVE.tracks[key], 0.27);
/** Weight on the front foot, as in the drive. */
const front = (key: 'hip' | 'turn' | 'spine') =>
  until(BAT_DRIVE.tracks[key], 0.24);
/** Weight on the back foot, as in the cut. */
const back = (key: 'hip' | 'turn' | 'spine') =>
  until(BAT_CUT.tracks[key], 0.24);

const base = {
  seconds: 1.35,
  contact: BAT_DRIVE.contact,
  fade: [0.12, 0.35] as [number, number],
  meet: { with: 'prop', along: 0.6 } as const,
};
const grip = {
  reach: [[0, 1, 1]],
  both: [[0, 1, 0.1]],
  curl: [[0, 0.95, 0.95]],
};
/** Bat in the right hand only. */
const oneHand = {
  reach: [[0, 1, 1]],
  both: [[0, 0, 0.1]],
};
/** Back in the stance at the end of a motion of `t` seconds. */
const home = (t: number) => ({
  handR: [t, 0.02, 0.82, -0.27],
  elbowR: [t, 0.8, -0.3, 0.6],
  elbowL: [t, -1, 0.1, 0.1],
  dir: [t, 0.26, -0.95, 0.06],
  face: [t, -0.95, -0.25, -0.1],
  hip: [t, -0.02, -0.08, 0.03],
  turn: [t, 0.12, 0.05, 0],
  spine: [t, 0.35, 0.2, 0],
});
const end = home(1.35);

/** Front foot to the ball: down at 0.32, back in the stance at the end. */
const forward = {
  footL: BAT_DRIVE.tracks.footL!,
  step: BAT_DRIVE.tracks.step!,
};
/** Back foot across to the stumps: down at 0.3. */
const backward = {
  footR: BAT_CUT.tracks.footR!,
  step: BAT_CUT.tracks.step!,
};

// ------------------------------------------------------------------ the feet

/** Bat up and the front foot forward; any front-foot stroke can follow. */
export const STEP_FRONT: Motion = {
  ...base,
  tracks: {
    ...grip,
    ...forward,
    hip: [
      ...front('hip'),
      [0.46, -0.12, -0.15, -0.03],
      [0.9, -0.12, -0.15, -0.03],
      end.hip,
    ],
    turn: [...front('turn'), [0.46, 0.14, -0.05, 0.06], end.turn],
    spine: [...front('spine'), [0.46, 0.36, 0, 0.06], end.spine],
    handR: [
      ...lift('handR'),
      [0.46, 0.2, 1.2, -0.18],
      [0.85, 0.2, 1.18, -0.18],
      end.handR,
    ],
    elbowR: [...lift('elbowR'), end.elbowR],
    elbowL: [...lift('elbowL'), end.elbowL],
    dir: [...lift('dir'), [0.85, 0.62, 0.75, 0.2], end.dir],
    face: [...lift('face'), [0.85, -0.7, 0.6, -0.4], end.face],
  },
};

/** Bat up and the back foot across; any back-foot stroke can follow. */
export const STEP_BACK: Motion = {
  ...base,
  tracks: {
    ...grip,
    ...backward,
    hip: [
      ...back('hip'),
      [0.46, 0.12, -0.09, 0],
      [0.9, 0.12, -0.09, 0],
      end.hip,
    ],
    turn: [...back('turn'), [0.46, 0.1, -0.2, 0], end.turn],
    spine: [...back('spine'), [0.46, 0.28, -0.15, 0], end.spine],
    handR: [
      ...lift('handR'),
      [0.46, 0.28, 1.18, -0.28],
      [0.85, 0.28, 1.17, -0.28],
      end.handR,
    ],
    elbowR: [...lift('elbowR'), end.elbowR],
    elbowL: [...lift('elbowL'), end.elbowL],
    dir: [...lift('dir'), [0.85, 0.62, 0.75, 0.2], end.dir],
    face: [...lift('face'), [0.85, -0.7, 0.6, -0.4], end.face],
  },
};

// ---------------------------------------------------------------- the strokes

/** Back-foot punch: tall behind the ball, straight bat, stopped early. */
export const BAT_PUNCH: Motion = {
  ...base,
  tracks: {
    ...grip,
    ...backward,
    hip: [
      ...back('hip'),
      [0.46, 0.08, -0.05, -0.04],
      [0.7, 0.05, -0.05, -0.04],
      end.hip,
    ],
    turn: [
      ...back('turn'),
      [0.46, 0.08, 0.05, 0.04],
      [0.7, 0.06, 0.2, 0.02],
      end.turn,
    ],
    spine: [
      ...back('spine'),
      [0.46, 0.24, 0.15, 0.06],
      [0.7, 0.16, 0.3, 0.02],
      end.spine,
    ],
    handR: [
      ...lift('handR'),
      [0.38, 0.12, 1.24, -0.36],
      [0.46, -0.16, 1.2, -0.42],
      [0.58, -0.32, 1.25, -0.42],
      [0.85, -0.3, 1.25, -0.4],
      end.handR,
    ],
    elbowR: [
      ...lift('elbowR'),
      [0.46, 0.5, -0.8, 0.4],
      [0.85, 0.4, -0.9, 0.2],
      end.elbowR,
    ],
    elbowL: [
      ...lift('elbowL'),
      [0.46, -0.8, 0.8, -0.2],
      [0.85, -0.9, 0.5, 0],
      end.elbowL,
    ],
    dir: [
      ...lift('dir'),
      [0.36, 0.95, 0.05, 0.05],
      [0.42, 0.5, -0.85, 0],
      [0.46, 0.06, -0.99, -0.04],
      [0.56, -0.66, -0.74, -0.06],
      [0.66, -0.84, -0.52, -0.06],
      [0.85, -0.84, -0.5, -0.06],
      end.dir,
    ],
    face: [
      ...lift('face'),
      [0.36, -0.1, -0.98, -0.1],
      [0.42, -0.85, -0.5, -0.05],
      [0.46, -0.99, -0.05, -0.02],
      [0.56, -0.74, 0.66, -0.05],
      [0.66, -0.52, 0.84, -0.05],
      [0.85, -0.5, 0.84, -0.05],
      end.face,
    ],
  },
};

/** Flick off the legs: straight down, then the wrists turn it round. */
export const BAT_FLICK: Motion = {
  ...base,
  tracks: {
    ...grip,
    hip: [
      ...front('hip'),
      [0.46, -0.12, -0.15, -0.03],
      [0.7, -0.14, -0.12, -0.02],
      end.hip,
    ],
    turn: [
      ...front('turn'),
      [0.46, 0.14, 0.28, 0.1],
      [0.7, 0.08, 0.75, 0.04],
      end.turn,
    ],
    spine: [
      ...front('spine'),
      [0.46, 0.4, 0.28, 0.12],
      [0.7, 0.18, 0.55, 0.04],
      end.spine,
    ],
    handR: [
      ...lift('handR'),
      [0.38, 0.12, 1.02, -0.34],
      [0.46, -0.2, 0.92, -0.36],
      [0.57, -0.46, 1.04, -0.2],
      [0.72, -0.42, 1.26, 0.06],
      [0.95, -0.34, 1.26, 0.06],
      end.handR,
    ],
    elbowR: [
      ...lift('elbowR'),
      [0.46, 0.4, -0.8, 0.3],
      [0.72, -0.1, -0.9, -0.3],
      end.elbowR,
    ],
    elbowL: [
      ...lift('elbowL'),
      [0.46, -0.9, 0.5, 0.2],
      [0.72, -0.4, -0.2, 0.9],
      end.elbowL,
    ],
    dir: [
      ...lift('dir'),
      [0.36, 0.92, -0.2, 0.05],
      [0.42, 0.5, -0.86, 0],
      [0.46, -0.08, -0.98, 0.02],
      [0.53, -0.62, -0.62, 0.42],
      [0.62, -0.6, 0.05, 0.8],
      [0.74, -0.1, 0.55, 0.83],
      [0.95, 0.15, 0.6, 0.78],
      end.dir,
    ],
    face: [
      ...lift('face'),
      [0.36, -0.2, -0.95, 0],
      [0.42, -0.84, -0.46, 0.1],
      [0.46, -0.92, 0.05, 0.36],
      [0.53, -0.1, 0.5, 0.86],
      [0.62, 0.7, 0.5, 0.5],
      [0.74, 0.95, 0.2, 0],
      [0.95, 0.9, 0.2, -0.3],
      end.face,
    ],
    footL: [
      [0, -0.19, 0, 0],
      [0.16, -0.24, 0.05, -0.02],
      [0.32, -0.5, 0, -0.04],
      [0.9, -0.5, 0, -0.04],
      [1.1, -0.34, 0.05, -0.02],
      [1.3, -0.19, 0, 0],
    ],
    step: forward.step,
    toe: [
      [0, 0, 0],
      [0.46, 0, 0.3],
      [0.7, 0, 0.7],
      [1.0, 0, 0.5],
      [1.3, 0, 0],
    ],
  },
};

/** Slog sweep: down on the back knee, a big swing up and over the leg side. */
export const BAT_SLOG_SWEEP: Motion = {
  ...base,
  seconds: 1.5,
  tracks: {
    ...grip,
    hip: [
      ...front('hip'),
      [0.46, -0.2, -0.46, -0.03],
      [0.8, -0.2, -0.45, 0.02],
      [1.05, -0.14, -0.32, 0.02],
      home(1.5).hip,
    ],
    turn: [
      ...front('turn'),
      [0.46, 0.1, 0.5, 0.08],
      [0.75, 0, 1.05, 0],
      [1.0, 0.04, 0.85, 0],
      home(1.5).turn,
    ],
    spine: [
      ...front('spine'),
      [0.46, 0.34, 0.35, 0.1],
      [0.75, -0.04, 0.7, -0.05],
      [1.0, 0.06, 0.6, 0],
      home(1.5).spine,
    ],
    handR: [
      ...lift('handR'),
      [0.38, 0.08, 0.98, -0.48],
      [0.46, -0.28, 0.76, -0.48],
      [0.57, -0.56, 0.94, -0.2],
      [0.74, -0.45, 1.27, 0.15],
      [1.0, -0.36, 1.26, 0.16],
      home(1.5).handR,
    ],
    elbowR: [
      ...lift('elbowR'),
      [0.46, 0.5, -0.6, -0.4],
      [0.72, -0.3, -0.8, -0.5],
      [1.0, -0.2, -0.9, -0.3],
      home(1.5).elbowR,
    ],
    elbowL: [
      ...lift('elbowL'),
      [0.46, -0.7, 0.2, 0.6],
      [0.72, 0, -0.2, 0.95],
      home(1.5).elbowL,
    ],
    dir: [
      ...lift('dir'),
      [0.38, 0.52, -0.1, -0.85],
      [0.46, -0.6, -0.5, -0.6],
      [0.54, -0.9, -0.05, 0.36],
      [0.64, -0.3, 0.6, 0.75],
      [0.78, 0.3, 0.75, 0.6],
      [1.0, 0.5, 0.6, 0.6],
      home(1.5).dir,
    ],
    face: [
      ...lift('face'),
      [0.38, -0.85, 0.1, -0.5],
      [0.46, -0.66, 0.35, 0.66],
      [0.54, 0.35, 0.4, 0.85],
      [0.64, 0.95, 0.2, 0.2],
      [0.78, 0.8, 0, -0.5],
      [1.0, 0.6, 0.2, -0.7],
      home(1.5).face,
    ],
    footL: [
      [0, -0.19, 0, 0],
      [0.14, -0.26, 0.06, -0.02],
      [0.3, -0.62, 0, 0.0],
      [1.0, -0.62, 0, 0.0],
      [1.22, -0.36, 0.05, 0],
      [1.42, -0.19, 0, 0],
    ],
    footR: [
      [0, 0.19, 0, 0],
      [0.26, 0.19, 0, 0],
      [0.42, 0.24, 0.02, 0.3],
      [1.0, 0.24, 0.02, 0.3],
      [1.22, 0.22, 0.04, 0.12],
      [1.42, 0.19, 0, 0],
    ],
    step: [
      [0, 0, 0],
      [0.1, 1, 1],
      [1.35, 1, 1],
      [1.49, 0, 0],
    ],
    toe: [
      [0, 0, 0],
      [0.26, 0, 0.1],
      [0.42, 0, 1],
      [1.05, 0, 1],
      [1.42, 0, 0],
    ],
  },
};

/** Hook: up on the toes, round on the back foot, bat level with the chest. */
export const BAT_HOOK: Motion = {
  ...base,
  tracks: {
    ...grip,
    hip: [
      ...back('hip'),
      [0.46, 0.08, -0.05, 0.02],
      [0.7, 0.04, -0.05, 0.05],
      end.hip,
    ],
    turn: [
      ...back('turn'),
      [0.46, 0, 0.5, 0],
      [0.7, -0.05, 1.2, 0],
      [1.0, 0, 1.0, 0],
      end.turn,
    ],
    spine: [
      ...back('spine'),
      [0.46, 0.06, 0.25, -0.05],
      [0.7, -0.1, 0.55, -0.05],
      [1.0, 0, 0.45, 0],
      end.spine,
    ],
    handR: [
      ...lift('handR'),
      [0.38, 0.16, 1.4, -0.42],
      [0.46, -0.18, 1.38, -0.46],
      [0.56, -0.36, 1.45, -0.18],
      [0.7, -0.28, 1.52, 0.18],
      [1.0, -0.22, 1.44, 0.2],
      end.handR,
    ],
    elbowR: [
      ...lift('elbowR'),
      [0.46, 0.5, -0.7, -0.4],
      [0.7, -0.4, -0.8, -0.4],
      [1.0, 0, -0.9, -0.2],
      end.elbowR,
    ],
    elbowL: [
      ...lift('elbowL'),
      [0.46, -0.7, -0.4, 0.6],
      [0.7, 0.1, -0.5, 0.9],
      end.elbowL,
    ],
    dir: [
      ...lift('dir'),
      [0.38, 0.45, 0.3, -0.84],
      [0.46, -0.7, 0.08, -0.7],
      [0.54, -0.92, 0.16, 0.34],
      [0.7, 0.15, 0.4, 0.9],
      [0.85, 0.7, 0.35, 0.62],
      [1.0, 0.7, 0.4, 0.55],
      end.dir,
    ],
    face: [
      ...lift('face'),
      [0.38, -0.88, 0.1, -0.44],
      [0.46, -0.68, 0.25, 0.7],
      [0.54, 0.34, 0.3, 0.9],
      [0.7, 0.95, 0.2, -0.2],
      [0.85, 0.6, 0.2, -0.75],
      [1.0, 0.55, 0.3, -0.75],
      end.face,
    ],
    footR: backward.footR,
    footL: [
      [0, -0.19, 0, 0],
      [0.3, -0.19, 0, 0],
      [0.5, -0.12, 0.12, 0.24],
      [0.7, -0.04, 0, 0.36],
      [1.02, -0.04, 0, 0.36],
      [1.16, -0.12, 0.05, 0.18],
      [1.3, -0.19, 0, 0],
    ],
    step: [
      [0, 0, 0],
      [0.1, 1, 1],
      [1.2, 1, 1],
      [1.34, 0, 0],
    ],
    toe: [
      [0, 0, 0],
      [0.3, 0, 0],
      [0.5, 0, 0.4],
      [0.9, 0, 0.35],
      [1.3, 0, 0],
    ],
  },
};

/** Upper cut: leaning back under a short wide one, face open to the sky. */
export const BAT_UPPER_CUT: Motion = {
  ...base,
  tracks: {
    ...grip,
    ...backward,
    hip: [
      ...back('hip'),
      [0.46, 0.14, -0.1, -0.02],
      [0.7, 0.14, -0.06, 0.02],
      end.hip,
    ],
    turn: [
      ...back('turn'),
      [0.46, 0.08, -0.2, -0.03],
      [0.7, -0.02, -0.02, -0.05],
      end.turn,
    ],
    spine: [
      ...back('spine'),
      [0.46, 0.24, -0.1, -0.08],
      [0.7, -0.06, 0.05, -0.1],
      [0.95, 0.02, 0.1, -0.05],
      end.spine,
    ],
    handR: [
      ...lift('handR'),
      [0.38, 0.24, 1.22, -0.4],
      [0.46, 0.08, 1.18, -0.5],
      [0.56, 0.04, 1.38, -0.48],
      [0.72, 0.08, 1.58, -0.28],
      [0.95, 0.06, 1.5, -0.26],
      end.handR,
    ],
    elbowR: [
      ...lift('elbowR'),
      [0.46, 0.7, -0.6, 0.3],
      [0.72, 0.7, -0.6, -0.2],
      end.elbowR,
    ],
    elbowL: [
      ...lift('elbowL'),
      [0.46, -0.9, -0.2, 0.2],
      [0.72, -0.8, -0.5, 0.1],
      end.elbowL,
    ],
    dir: [
      ...lift('dir'),
      [0.38, 0.78, -0.1, -0.6],
      [0.46, -0.2, 0.02, -0.98],
      [0.56, -0.5, 0.55, -0.66],
      [0.72, -0.3, 0.92, 0.1],
      [0.95, 0.1, 0.9, 0.4],
      end.dir,
    ],
    face: [
      ...lift('face'),
      [0.38, -0.5, 0.6, -0.65],
      [0.46, -0.6, 0.78, 0.13],
      [0.56, 0.1, 0.8, 0.6],
      [0.72, 0.55, 0.1, 0.8],
      [0.95, 0.3, -0.3, 0.85],
      end.face,
    ],
    toe: [
      [0, 0, 0],
      [0.35, 0.1, 0],
      [0.5, 0.5, 0],
      [0.8, 0.5, 0],
      [1.2, 0, 0],
    ],
  },
};

/** Down the pitch with a skip, then over the bowler's head. */
export const BAT_STEP_OUT: Motion = {
  ...base,
  seconds: 1.6,
  tracks: {
    ...grip,
    hip: [
      [0, 0, -0.09, 0.03],
      [0.24, -0.16, -0.08, 0.02],
      [0.46, -0.44, -0.14, -0.02],
      [0.7, -0.54, -0.06, -0.02],
      [1.0, -0.46, -0.06, 0],
      home(1.6).hip,
    ],
    turn: [
      ...front('turn'),
      [0.46, 0.12, 0.15, 0.08],
      [0.7, 0, 0.6, 0],
      home(1.6).turn,
    ],
    spine: [
      ...front('spine'),
      [0.46, 0.28, 0.3, 0],
      [0.7, -0.08, 0.7, -0.08],
      [1.0, 0.06, 0.5, 0],
      home(1.6).spine,
    ],
    handR: [
      [0, 0.02, 0.8, -0.27],
      [0.16, 0.12, 1.05, -0.2],
      [0.27, 0.2, 1.26, -0.12],
      [0.38, -0.08, 1.06, -0.36],
      [0.46, -0.46, 0.92, -0.42],
      [0.58, -0.86, 1.22, -0.38],
      [0.74, -0.84, 1.6, -0.08],
      [1.0, -0.7, 1.5, -0.04],
      home(1.6).handR,
    ],
    elbowR: BAT_DRIVE.tracks.elbowR!,
    elbowL: BAT_DRIVE.tracks.elbowL!,
    dir: [...BAT_DRIVE.tracks.dir!.slice(0, -1), home(1.6).dir],
    face: [...BAT_DRIVE.tracks.face!.slice(0, -1), home(1.6).face],
    // The back foot comes up behind the front one, then the front one goes on.
    footR: [
      [0, 0.19, 0, 0],
      [0.1, 0.12, 0.06, 0.03],
      [0.22, -0.14, 0, 0.06],
      [0.74, -0.14, 0, 0.06],
      [1.1, -0.14, 0, 0.06],
      [1.24, 0.05, 0.05, 0.03],
      [1.38, 0.19, 0, 0],
    ],
    footL: [
      [0, -0.19, 0, 0],
      [0.18, -0.24, 0.02, -0.02],
      [0.28, -0.58, 0.07, -0.05],
      [0.4, -0.84, 0, -0.08],
      [0.95, -0.84, 0, -0.08],
      [1.1, -0.5, 0.06, -0.04],
      [1.22, -0.19, 0, 0],
    ],
    step: [
      [0, 0, 0],
      [0.08, 1, 1],
      [1.44, 1, 1],
      [1.58, 0, 0],
    ],
    toe: [
      [0, 0, 0],
      [0.46, 0, 0.3],
      [0.7, 0, 0.8],
      [1.0, 0, 0.6],
      [1.2, 0, 0],
    ],
  },
};
/** The ball is met this much further down the pitch than in the drive (m). */
export const STEP_OUT_AHEAD = 0.3;

// ------------------------------------------------------- keeper and fielders

/** Keeper: up with the ball, gloves give way towards the body. */
export const KEEPER_TAKE: Motion = {
  seconds: 1.0,
  contact: 0.34,
  fade: [0.12, 0.35],
  meet: { with: 'hands' },
  tracks: {
    hip: [
      [0, 0, -0.42, 0.15],
      [0.34, 0, -0.24, 0.08],
      [0.52, 0, -0.2, 0.12],
      [1.0, 0, -0.2, 0.12],
    ],
    turn: [
      [0, 0.3, 0, 0],
      [0.34, 0.26, 0, 0],
      [1.0, 0.3, 0, 0],
    ],
    spine: [
      [0, 0.34, 0, 0],
      [0.34, 0.3, 0, 0],
      [0.52, 0.4, 0, 0],
      [1.0, 0.4, 0, 0],
    ],
    handR: [
      [0, 0.1, 0.42, -0.38],
      [0.34, 0.07, 0.76, -0.5],
      [0.5, 0.06, 0.78, -0.32],
      [1.0, 0.1, 0.74, -0.34],
    ],
    handL: [
      [0, -0.1, 0.42, -0.38],
      [0.34, -0.07, 0.76, -0.5],
      [0.5, -0.06, 0.78, -0.32],
      [1.0, -0.1, 0.74, -0.34],
    ],
    elbowR: [[0, 0.9, -0.5, 0.3]],
    elbowL: [[0, -0.9, -0.5, 0.3]],
    reach: [[0, 1, 1]],
    curl: [
      [0, 0.05, 0.05],
      [0.33, 0.05, 0.05],
      [0.42, 0.55, 0.55],
      [1.0, 0.45, 0.45],
    ],
  },
};

/** Keeper: flat out to the right for an edge, both gloves to the ball. */
export const GLOVE_DIVE_RIGHT: Motion = {
  seconds: 1.9,
  contact: 0.4,
  fade: [0.08, 0.35],
  meet: { with: 'hands' },
  tracks: {
    hip: [
      [0, 0, -0.44, 0.14],
      [0.16, 0.2, -0.42, 0.06],
      [0.4, 0.62, -0.48, -0.02],
      [0.6, 0.78, -0.77, -0.02],
      [1.1, 0.8, -0.78, -0.02],
      [1.45, 0.6, -0.5, 0.05],
      [1.9, 0.4, -0.18, 0.08],
    ],
    turn: [
      [0, 0.3, 0, 0],
      [0.16, 0.24, -0.1, -0.5],
      [0.4, 0.08, 0, -1.2],
      [0.6, 0.05, 0.05, -1.22],
      [1.1, 0.15, 0.1, -1.18],
      [1.45, 0.4, 0.1, -0.6],
      [1.9, 0.3, 0, 0],
    ],
    spine: [
      [0, 0.34, 0, 0],
      [0.4, 0.05, -0.1, -0.1],
      [0.56, 0.08, -0.05, 0],
      [1.1, 0.2, 0, 0.12],
      [1.45, 0.4, 0, 0.1],
      [1.9, 0.38, 0, 0],
    ],
    handR: [
      [0, 0.1, 0.4, -0.42],
      [0.16, 0.55, 0.55, -0.4],
      [0.4, 1.5, 0.45, -0.28],
      [0.56, 1.62, 0.16, -0.28],
      [0.8, 1.42, 0.2, -0.34],
      [1.1, 1.24, 0.24, -0.36],
      [1.45, 0.95, 0.3, -0.4],
      [1.9, 0.6, 0.66, -0.36],
    ],
    handL: [
      [0, -0.1, 0.4, -0.42],
      [0.16, 0.4, 0.62, -0.44],
      [0.4, 1.42, 0.55, -0.36],
      [0.56, 1.54, 0.26, -0.38],
      [0.8, 1.34, 0.3, -0.42],
      [1.1, 1.16, 0.34, -0.44],
      [1.45, 0.8, 0.42, -0.44],
      [1.9, 0.2, 0.66, -0.36],
    ],
    elbowR: [
      [0, 1, -0.2, 0.2],
      [0.4, 0.1, -0.2, 0.9],
      [1.1, 0.1, 0.1, 1],
      [1.5, 0.6, 0.1, 0.8],
      [1.9, 0.9, -0.2, 0.4],
    ],
    elbowL: [
      [0, -1, -0.2, 0.2],
      [0.4, -0.3, 0.8, 0.4],
      [1.1, -0.5, 0.7, 0.4],
      [1.9, -0.9, -0.2, 0.4],
    ],
    footR: [
      [0, 0.24, 0, 0],
      [0.16, 0.32, 0, 0.02],
      [0.26, 0.3, 0, 0.04],
      [0.42, 0.06, 0.14, 0.14],
      [0.58, 0, 0, 0.2],
      [1.1, 0.12, 0, 0.2],
      [1.45, 0.5, 0, 0.1],
      [1.9, 0.67, 0, 0],
    ],
    footL: [
      [0, -0.24, 0, 0],
      [0.14, -0.22, 0, 0],
      [0.4, -0.14, 0.36, 0.12],
      [0.64, -0.06, 0.1, 0.04],
      [1.1, 0.02, 0.06, 0],
      [1.35, 0.14, 0.05, 0],
      [1.45, 0.13, 0, 0],
      [1.9, 0.13, 0, 0],
    ],
    step: [
      [0, 0, 0],
      [0.1, 1, 1],
      [1.6, 1, 1],
      [1.9, 0, 0],
    ],
    toe: [
      [0, 0, 0],
      [0.16, 0.4, 0.2],
      [0.4, 1, 1],
      [0.7, 0.6, 0.6],
      [1.1, 0.4, 0.4],
      [1.45, 0.2, 0.4],
      [1.9, 0, 0],
    ],
    reach: [[0, 1, 1]],
    curl: [
      [0, 0.05, 0.05],
      [0.39, 0.05, 0.05],
      [0.47, 0.6, 0.6],
      [1.9, 0.5, 0.5],
    ],
  },
};
export const GLOVE_DIVE_LEFT = mirrored(GLOVE_DIVE_RIGHT);
/** Too wide for two hands: only the near glove goes to the ball. */
export const ONE_HAND_RIGHT: Motion = {
  ...GLOVE_DIVE_RIGHT,
  meet: { with: 'handR' },
  tracks: {
    ...GLOVE_DIVE_RIGHT.tracks,
    handL: [
      [0, -0.1, 0.4, -0.42],
      [0.16, 0.2, 0.7, -0.42],
      [0.4, 0.85, 0.78, -0.4],
      [0.6, 1.05, 0.42, -0.42],
      [0.8, 1.2, 0.32, -0.42],
      [1.1, 1.16, 0.34, -0.44],
      [1.45, 0.8, 0.42, -0.44],
      [1.9, 0.2, 0.66, -0.36],
    ],
  },
};
export const ONE_HAND_LEFT: Motion = {
  ...mirrored(ONE_HAND_RIGHT),
  meet: { with: 'handL' },
};

/** Fielder: feet first onto the right hip, both hands down on the ball. */
export const SLIDE_STOP_RIGHT: Motion = {
  seconds: 1.55,
  contact: 0.4,
  fade: [0.1, 0.35],
  meet: { with: 'hands' },
  tracks: {
    hip: [
      [0, 0, -0.12, 0.04],
      [0.18, 0.08, -0.4, 0.1],
      [0.4, 0.2, -0.74, 0.1],
      [0.75, 0.2, -0.75, 0.1],
      [1.1, 0.14, -0.48, 0],
      [1.55, 0, -0.05, 0],
    ],
    turn: [
      [0, 0.32, 0, 0],
      [0.18, 0.2, -0.05, -0.2],
      [0.4, 0.1, -0.1, -0.4],
      [0.75, 0.05, -0.1, -0.32],
      [1.1, 0.3, 0, -0.1],
      [1.55, 0.2, 0, 0],
    ],
    spine: [
      [0, 0.44, 0, 0],
      [0.18, 0.55, -0.05, -0.1],
      [0.4, 0.75, -0.1, -0.35],
      [0.75, 0.4, -0.05, 0],
      [1.1, 0.4, 0, 0],
      [1.55, 0.3, 0, 0],
    ],
    handR: [
      [0, 0.2, 0.66, -0.34],
      [0.18, 0.44, 0.44, -0.4],
      [0.4, 0.7, 0.1, -0.32],
      [0.7, 0.44, 0.46, -0.3],
      [1.1, 0.3, 0.9, -0.36],
      [1.55, 0.2, 1.0, -0.3],
    ],
    handL: [
      [0, -0.2, 0.66, -0.34],
      [0.18, 0.24, 0.5, -0.44],
      [0.4, 0.58, 0.13, -0.38],
      [0.7, 0.28, 0.48, -0.36],
      [1.1, 0.1, 0.9, -0.38],
      [1.55, -0.2, 1.0, -0.3],
    ],
    elbowR: [[0, 0.8, 0.1, 0.6]],
    elbowL: [[0, -0.8, 0.1, 0.5]],
    footR: [
      [0, 0.14, 0, 0],
      [0.18, 0.12, 0.05, -0.14],
      [0.4, 0.0, 0.05, -0.18],
      [0.75, 0.0, 0.03, -0.18],
      [1.1, 0.12, 0, 0.1],
      [1.45, 0.13, 0, 0],
    ],
    footL: [
      [0, -0.14, 0, 0],
      [0.18, -0.16, 0.08, -0.3],
      [0.4, -0.16, 0.03, -0.62],
      [0.75, -0.16, 0, -0.5],
      [1.1, -0.14, 0, -0.2],
      [1.45, -0.13, 0, 0],
    ],
    step: [
      [0, 0, 0],
      [0.1, 1, 1],
      [1.3, 1, 1],
      [1.54, 0, 0],
    ],
    toe: [
      [0, 0, 0],
      [0.4, -0.5, 0.8],
      [0.75, -0.2, 0.8],
      [1.1, 0, 0.6],
      [1.45, 0, 0],
    ],
    reach: [[0, 1, 1]],
    curl: [
      [0, 0.1, 0.1],
      [0.38, 0.1, 0.1],
      [0.48, 0.4, 0.7],
      [1.55, 0.3, 0.7],
    ],
  },
};
export const SLIDE_STOP_LEFT = mirrored(SLIDE_STOP_RIGHT);

/** Side-arm throw, low and flat from beside the hip. */
export const THROW_SIDE: Motion = {
  seconds: 0.85,
  contact: 0.4,
  fade: [0.12, 0.3],
  meet: { with: 'handR' },
  tracks: {
    hip: [
      [0, 0, -0.12, 0.04],
      [0.22, 0.06, -0.2, 0.08],
      [0.4, -0.02, -0.2, -0.1],
      [0.6, -0.04, -0.14, -0.12],
      [0.85, 0, -0.03, 0],
    ],
    turn: [
      [0, 0.1, -0.3, 0],
      [0.22, 0.1, -0.85, -0.12],
      [0.4, 0.2, 0, -0.1],
      [0.58, 0.2, 0.5, 0],
      [0.85, 0.05, 0, 0],
    ],
    spine: [
      [0, 0.2, -0.2, 0],
      [0.22, 0.2, -0.4, -0.15],
      [0.4, 0.3, 0.15, -0.28],
      [0.58, 0.35, 0.5, -0.05],
      [0.85, 0.08, 0, 0],
    ],
    handR: [
      [0, 0.3, 1.0, -0.1],
      [0.22, 0.62, 1.1, 0.4],
      [0.32, 0.8, 1.02, 0.08],
      [0.4, 0.62, 1.0, -0.48],
      [0.5, 0.06, 1.06, -0.66],
      [0.62, -0.32, 1.14, -0.34],
      [0.85, 0.2, 0.9, -0.1],
    ],
    handL: [
      [0, -0.2, 1.1, -0.36],
      [0.22, -0.06, 1.14, -0.6],
      [0.4, -0.42, 1.1, -0.2],
      [0.6, -0.42, 1.0, 0.1],
      [0.85, -0.24, 0.9, -0.05],
    ],
    elbowR: [
      [0, 0.8, -0.4, 0.4],
      [0.22, 0.7, -0.2, 0.6],
      [0.32, 0.6, -0.5, -0.5],
      [0.4, 0.6, -0.6, 0.3],
      [0.62, 0.8, -0.3, -0.2],
      [0.85, 0.5, -0.5, 0.8],
    ],
    elbowL: [[0, -0.8, -0.5, 0.3]],
    footL: [
      [0, -0.14, 0, 0],
      [0.16, -0.14, 0.07, -0.2],
      [0.3, -0.16, 0, -0.46],
      [0.56, -0.16, 0, -0.46],
      [0.7, -0.14, 0.05, -0.2],
      [0.82, -0.13, 0, 0],
    ],
    step: [
      [0, 0, 0],
      [0.08, 1, 0],
      [0.72, 1, 0],
      [0.84, 0, 0],
    ],
    reach: [[0, 1, 1]],
    curl: [
      [0, 0.3, 0.7],
      [0.38, 0.3, 0.7],
      [0.42, 0.3, 0.1],
      [0.85, 0.3, 0.3],
    ],
  },
};

/** Overarm without stopping: the legs run on, only the body turns. */
export const THROW_ON_RUN: Motion = {
  seconds: 0.75,
  contact: 0.34,
  fade: [0.1, 0.28],
  meet: { with: 'handR' },
  tracks: {
    turn: [
      [0, 0.1, -0.1, 0],
      [0.18, 0.02, -0.4, 0],
      [0.34, 0.14, 0.1, 0.05],
      [0.48, 0.2, 0.3, 0],
      [0.75, 0.05, 0, 0],
    ],
    spine: [
      [0, 0.1, -0.2, 0],
      [0.18, -0.08, -0.7, 0],
      [0.34, 0.2, 0.2, 0.16],
      [0.48, 0.38, 0.5, 0.05],
      [0.75, 0.08, 0, 0],
    ],
    handR: [
      [0, 0.3, 1.1, -0.1],
      [0.18, 0.44, 1.46, 0.3],
      [0.26, 0.42, 1.74, 0.1],
      [0.34, 0.26, 1.8, -0.4],
      [0.45, -0.08, 1.2, -0.62],
      [0.56, -0.26, 0.95, -0.32],
      [0.75, 0.24, 0.95, -0.1],
    ],
    handL: [
      [0, -0.2, 1.2, -0.38],
      [0.18, -0.12, 1.46, -0.56],
      [0.34, -0.38, 1.15, -0.1],
      [0.75, -0.24, 0.95, -0.05],
    ],
    elbowR: [
      [0, 0.9, -0.2, 0.3],
      [0.26, 0.9, 0.2, -0.3],
      [0.46, 0.7, 0.2, 0.3],
      [0.75, 0.5, -0.5, 0.8],
    ],
    elbowL: [[0, -0.8, -0.5, 0.2]],
    reach: [
      [0, 1, 1],
      [0.5, 1, 1],
      [0.75, 0, 0],
    ],
    curl: [
      [0, 0.3, 0.7],
      [0.32, 0.3, 0.7],
      [0.36, 0.3, 0.1],
      [0.75, 0.3, 0.3],
    ],
  },
};

// ------------------------------------------------------ between the wickets

const running = RUN_WITH_BAT.tracks;
const carried = {
  handR: running.handR![0]!.slice(1),
  dir: running.dir![0]!.slice(1),
  face: running.face![0]!.slice(1),
};

/**
 * Turning for the next run: long last step, low, the toe of the bat over the
 * line. The body itself turns round (`face`) after the contact.
 */
export const CREASE_TURN: Motion = {
  seconds: 0.95,
  contact: 0.32,
  fade: [0.12, 0.3],
  meet: { with: 'prop', along: 0.7 },
  tracks: {
    ...oneHand,
    curl: [[0, 0.4, 0.95]],
    hip: [
      [0, 0, -0.06, 0],
      [0.32, 0, -0.38, -0.08],
      [0.5, 0, -0.32, 0],
      [0.95, 0, -0.02, 0],
    ],
    turn: [
      [0, 0.1, 0, 0],
      [0.32, 0.55, 0.5, 0],
      [0.5, 0.45, 0.4, 0],
      [0.95, 0.08, 0, 0],
    ],
    spine: [
      [0, 0.15, 0, 0],
      [0.32, 0.65, 0.3, 0],
      [0.5, 0.5, 0.1, 0],
      [0.95, 0.12, 0, 0],
    ],
    handR: [
      [0, ...carried.handR],
      [0.2, 0.26, 0.74, -0.66],
      [0.32, 0.12, 0.36, -0.86],
      [0.5, 0.34, 0.52, -0.62],
      [0.95, ...carried.handR],
    ],
    elbowR: [
      [0, 0.5, -0.6, 0.8],
      [0.32, 0.7, 0.3, 0.5],
      [0.95, 0.5, -0.6, 0.8],
    ],
    handL: [
      [0, -0.24, 0.95, -0.1],
      [0.32, -0.3, 0.9, 0.2],
      [0.55, -0.34, 1.0, -0.1],
      [0.95, -0.24, 0.95, -0.1],
    ],
    elbowL: [[0, -0.8, -0.2, 0.6]],
    dir: [
      [0, ...carried.dir],
      [0.2, 0.08, -0.3, -0.92],
      [0.32, 0.05, -0.42, -0.9],
      [0.5, 0.4, -0.45, -0.78],
      [0.95, ...carried.dir],
    ],
    face: [
      [0, ...carried.face],
      [0.32, 1, 0, 0.05],
      [0.95, ...carried.face],
    ],
    footR: [
      [0, 0.12, 0, 0],
      [0.14, 0.12, 0.07, -0.2],
      [0.28, 0.12, 0, -0.42],
      [0.52, 0.12, 0, -0.42],
      [0.68, 0.12, 0.07, -0.15],
      [0.8, 0.12, 0, 0],
    ],
    footL: [
      [0, -0.12, 0, 0],
      [0.28, -0.12, 0, 0.36],
      [0.52, -0.12, 0, 0.36],
      [0.8, -0.12, 0, 0],
    ],
    step: [
      [0, 0, 0],
      [0.1, 1, 1],
      [0.56, 1, 1],
      [0.8, 0, 0],
    ],
    toe: [
      [0, 0, 0],
      [0.28, 0.8, 0],
      [0.52, 0.6, 0],
      [0.8, 0, 0],
    ],
  },
};

/** At full speed, bent low, the bat runs along the ground over the line. */
export const BAT_SLIDE: Motion = {
  seconds: 1.0,
  contact: 0.4,
  fade: [0.16, 0.35],
  meet: { with: 'prop', along: 0.7 },
  tracks: {
    ...oneHand,
    curl: [[0, 0.4, 0.95]],
    reach: [
      [0, 0, 1],
      [0.35, 0.8, 1],
      [0.7, 0.5, 1],
      [1.0, 0, 1],
    ],
    hip: [
      [0, 0, -0.04, 0],
      [0.36, 0, -0.3, -0.02],
      [0.62, 0, -0.28, 0],
      [1.0, 0, -0.02, 0],
    ],
    turn: [
      [0, 0.15, 0, 0],
      [0.36, 0.75, 0.25, 0],
      [0.62, 0.68, 0.2, 0],
      [1.0, 0.05, 0, 0],
    ],
    spine: [
      [0, 0.15, 0, 0],
      [0.36, 0.5, 0.35, 0],
      [0.62, 0.45, 0.3, 0],
      [1.0, 0.12, 0, 0],
    ],
    handR: [
      [0, ...carried.handR],
      [0.2, 0.26, 0.76, -0.7],
      [0.36, 0.08, 0.4, -0.84],
      [0.6, 0.08, 0.42, -0.82],
      [0.8, 0.26, 0.8, -0.56],
      [1.0, ...carried.handR],
    ],
    handL: [
      [0, -0.3, 0.9, 0],
      [0.36, -0.42, 0.95, 0.1],
      [1.0, -0.3, 0.9, 0],
    ],
    elbowR: [
      [0, 0.5, -0.6, 0.8],
      [0.36, 0.8, 0.3, 0.3],
      [1.0, 0.5, -0.6, 0.8],
    ],
    elbowL: [[0, -0.8, 0.1, 0.8]],
    dir: [
      [0, ...carried.dir],
      [0.2, 0.06, -0.3, -0.95],
      [0.34, 0.02, -0.46, -0.89],
      [0.6, 0.02, -0.48, -0.88],
      [0.8, 0.08, 0, -0.98],
      [1.0, ...carried.dir],
    ],
    face: [
      [0, ...carried.face],
      [0.34, 0.9, 0.3, -0.1],
      [0.6, 0.9, 0.3, -0.1],
      [1.0, ...carried.face],
    ],
    head: [
      [0, 0, 0, 0],
      [0.36, -0.3, 0, 0],
      [0.62, -0.3, 0, 0],
      [1.0, 0, 0, 0],
    ],
  },
};

/** Flat on the ground for the line, the bat as far ahead as the arm goes. */
export const FULL_DIVE: Motion = {
  seconds: 2.4,
  contact: 0.44,
  fade: [0.12, 0.35],
  meet: { with: 'prop', along: 0.7 },
  tracks: {
    ...oneHand,
    curl: [[0, 0.3, 0.95]],
    hip: [
      [0, 0, -0.06, 0],
      [0.18, 0, -0.18, -0.14],
      [0.32, 0, -0.4, -0.34],
      [0.44, 0, -0.6, -0.44],
      [0.56, 0, -0.79, -0.46],
      [1.15, 0, -0.79, -0.46],
      [1.34, 0, -0.58, -0.38],
      [1.5, 0, -0.41, -0.18],
      [1.68, 0, -0.38, -0.1],
      [1.95, 0, -0.3, 0],
      [2.4, 0, -0.03, 0],
    ],
    turn: [
      [0, 0.15, 0, 0],
      [0.2, 0.7, 0, 0],
      [0.44, 1.32, 0.05, 0],
      [0.56, 1.5, 0.05, 0],
      [1.15, 1.48, 0.05, 0],
      [1.34, 1.15, 0, 0],
      [1.5, 0.9, 0, 0],
      [1.68, 0.7, 0, 0],
      [1.95, 0.45, 0, 0],
      [2.4, 0.05, 0, 0],
    ],
    spine: [
      [0, 0.15, 0, 0],
      [0.2, 0.2, 0.1, 0],
      [0.44, -0.1, 0.15, 0],
      [0.56, -0.16, 0.1, 0],
      [1.2, -0.14, 0.05, 0],
      [1.6, 0.2, 0, 0],
      [1.95, 0.4, 0, 0],
      [2.4, 0.12, 0, 0],
    ],
    head: [
      [0, 0, 0, 0],
      [0.44, -0.4, 0, 0],
      [1.2, -0.2, 0, 0],
      [1.7, 0, 0, 0],
    ],
    handR: [
      [0, ...carried.handR],
      [0.2, 0.24, 0.84, -0.85],
      [0.44, 0.2, 0.32, -1.36],
      [0.56, 0.2, 0.14, -1.46],
      [1.15, 0.24, 0.12, -1.4],
      [1.3, 0.26, 0.14, -1.12],
      [1.45, 0.28, 0.26, -0.84],
      [1.65, 0.28, 0.48, -0.66],
      [1.95, 0.32, 0.66, -0.5],
      [2.4, ...carried.handR],
    ],
    handL: [
      [0, -0.3, 0.9, -0.1],
      [0.2, -0.3, 0.8, -0.7],
      [0.44, -0.3, 0.24, -1.2],
      [0.56, -0.34, 0.06, -1.16],
      [1.15, -0.32, 0.06, -0.96],
      [1.3, -0.3, 0.07, -0.86],
      [1.45, -0.24, 0.28, -0.72],
      [1.65, -0.18, 0.52, -0.56],
      [1.95, -0.2, 0.66, -0.44],
      [2.4, -0.26, 0.9, -0.1],
    ],
    elbowR: [
      [0, 0.5, -0.6, 0.8],
      [0.44, 0.9, 0.2, 0.2],
      [1.2, 0.9, 0.2, 0.2],
      [1.6, 0.8, 0, 0.7],
      [2.4, 0.5, -0.6, 0.8],
    ],
    elbowL: [
      [0, -0.6, -0.4, 0.8],
      [0.44, -0.9, 0.2, 0.3],
      [1.2, -0.8, 0.5, 0.4],
      [1.6, -0.8, 0, 0.7],
      [2.4, -0.6, -0.4, 0.8],
    ],
    dir: [
      [0, ...carried.dir],
      [0.2, 0.04, -0.2, -0.97],
      [0.44, 0, -0.32, -0.95],
      [0.56, 0, -0.1, -0.99],
      [1.3, 0.05, -0.1, -0.99],
      [1.45, 0.1, -0.28, -0.95],
      [1.65, 0.1, -0.5, -0.86],
      [1.95, 0.1, -0.3, -0.94],
      [2.4, ...carried.dir],
    ],
    face: [
      [0, ...carried.face],
      [0.44, 0.2, 0.95, -0.2],
      [1.6, 0.2, 0.95, -0.2],
      [2.4, ...carried.face],
    ],
    footL: [
      [0, -0.12, 0, 0],
      [0.16, -0.12, 0.14, 0.12],
      [0.3, -0.12, 0.36, 0.38],
      [0.44, -0.12, 0.3, 0.42],
      [0.58, -0.12, 0.05, 0.44],
      [1.15, -0.12, 0.03, 0.44],
      [1.36, -0.12, 0.03, 0.44],
      [1.5, -0.12, 0.06, 0.2],
      [1.6, -0.12, 0.1, -0.12],
      [1.74, -0.12, 0, -0.3],
      [2.1, -0.12, 0, -0.2],
      [2.4, -0.12, 0, 0],
    ],
    footR: [
      [0, 0.12, 0, 0],
      [0.12, 0.12, 0, 0.1],
      [0.28, 0.12, 0, 0.36],
      [0.44, 0.12, 0.18, 0.44],
      [0.58, 0.12, 0.05, 0.44],
      [1.15, 0.12, 0.03, 0.44],
      [1.36, 0.12, 0.03, 0.44],
      [1.5, 0.12, 0.02, 0.26],
      [1.74, 0.12, 0.02, 0.24],
      [1.95, 0.12, 0, 0.2],
      [2.4, 0.12, 0, 0],
    ],
    step: [
      [0, 0, 0],
      [0.12, 1, 1],
      [2.1, 1, 1],
      [2.38, 0, 0],
    ],
    toe: [
      [0, 0, 0],
      [0.2, 0.9, 0.2],
      [0.44, 1.3, 1.3],
      [1.2, 1.35, 1.35],
      [1.7, 0, 1.1],
      [2.1, 0, 0.5],
      [2.4, 0, 0],
    ],
  },
};

// ------------------------------------------------------------------ the signs

/** Batter asks for a review: the bat lies across the upright left arm. */
export const REVIEW_SIGN: Motion = {
  seconds: 2.1,
  contact: 0.5,
  fade: [0.25, 0.4],
  tracks: {
    ...oneHand,
    spine: [
      [0, 0.1, 0, 0],
      [0.5, -0.04, 0, 0],
      [1.6, -0.04, 0, 0],
      [2.1, 0.1, 0, 0],
    ],
    turn: [[0, 0, 0, 0]],
    hip: [[0, 0, -0.01, 0]],
    handR: [
      [0, ...carried.handR],
      [0.5, 0.34, 1.51, -0.31],
      [1.6, 0.34, 1.51, -0.31],
      [2.1, ...carried.handR],
    ],
    handL: [
      [0, -0.24, 0.95, -0.1],
      [0.5, -0.12, 1.41, -0.28],
      [1.6, -0.12, 1.41, -0.28],
      [2.1, -0.24, 0.95, -0.1],
    ],
    elbowR: [
      [0, 0.5, -0.6, 0.8],
      [0.5, 0.8, -0.6, 0.1],
      [1.6, 0.8, -0.6, 0.1],
      [2.1, 0.5, -0.6, 0.8],
    ],
    elbowL: [
      [0, -0.4, -0.6, 0.8],
      [0.5, 0, -1, 0.1],
      [1.6, 0, -1, 0.1],
      [2.1, -0.4, -0.6, 0.8],
    ],
    dir: [
      [0, ...carried.dir],
      [0.5, -0.99, 0, -0.08],
      [1.6, -0.99, 0, -0.08],
      [2.1, ...carried.dir],
    ],
    face: [
      [0, ...carried.face],
      [0.5, 0, 0, -1],
      [1.6, 0, 0, -1],
      [2.1, ...carried.face],
    ],
    curl: [[0, 0.02, 0.95]],
  },
};

const screen = (side: 1 | -1) => {
  const once = (t: number) => [
    [t, side * 0.05, 1.62, -0.44],
    [t + 0.25, side * 0.32, 1.62, -0.42],
    [t + 0.55, side * 0.32, 1.2, -0.42],
    [t + 0.8, side * 0.05, 1.2, -0.44],
  ];
  return [
    [0, side * 0.25, 1.0, -0.15],
    ...once(0.4),
    ...once(1.4),
    [2.7, side * 0.25, 1.0, -0.15],
  ];
};
/** Umpire asks for the pictures: both hands draw a screen in the air, twice. */
export const SIGNAL_TV: Motion = {
  seconds: 2.7,
  contact: 0.4,
  fade: [0.25, 0.4],
  tracks: {
    handR: screen(1),
    handL: screen(-1),
    elbowR: [[0, 0.8, -0.7, 0.2]],
    elbowL: [[0, -0.8, -0.7, 0.2]],
    reach: [[0, 1, 1]],
    curl: [[0, 0.35, 0.35]],
  },
};

/** Where a wound-up bat goes on without a jump of the feet. */
export const WIND_UP = { front: STEP_FRONT, back: STEP_BACK } as const;
/** The new strokes and the foot they are played on. */
export const STROKES: Record<
  'punch' | 'flick' | 'slogSweep' | 'hook' | 'upperCut' | 'stepOut',
  { motion: Motion; foot: keyof typeof WIND_UP }
> = {
  punch: { motion: BAT_PUNCH, foot: 'back' },
  flick: { motion: BAT_FLICK, foot: 'front' },
  slogSweep: { motion: BAT_SLOG_SWEEP, foot: 'front' },
  hook: { motion: BAT_HOOK, foot: 'back' },
  upperCut: { motion: BAT_UPPER_CUT, foot: 'back' },
  stepOut: { motion: BAT_STEP_OUT, foot: 'front' },
};

// ------------------------------------------------- one motion out of others

const rowAt = (rows: number[][], t: number, as = t) => [
  as,
  ...rows[0]!.slice(1).map((_, i) => sample(rows, t, i + 1)),
];
const tracksOf = (
  m: Motion,
  change: (rows: number[][], key: keyof Tracks) => number[][],
) => {
  const tracks: Tracks = {};
  for (const [key, rows] of Object.entries(m.tracks) as [
    keyof Tracks,
    number[][],
  ][])
    tracks[key] = rows.length > 1 ? change(rows, key) : rows;
  return tracks;
};

/** Seconds the finish of a clean stroke is held. */
export const HELD = 0.35;
/** A clean hit: the whole swing, and the end of it held high. */
export function clean(m: Motion): Motion {
  const { contact: c } = m;
  const hand = m.tracks.handR!;
  let top = c;
  for (const [t, , y] of hand)
    if (t! > c && t! < m.seconds - 0.3 && y! >= sample(hand, top, 2)) top = t!;
  if (top === c) top = c + 0.2;
  return {
    ...m,
    seconds: m.seconds + HELD,
    tracks: tracksOf(m, (rows) => [
      ...rows.filter(([t]) => t! < top),
      rowAt(rows, top),
      rowAt(rows, top, top + HELD),
      ...rows.filter(([t]) => t! > top).map(([t, ...v]) => [t! + HELD, ...v]),
    ]),
  };
}

/** Seconds from a bad hit until the batter stands again. */
const JARRED = 0.85;
/** A bad hit: the bat turns in the hands and the swing stops there. */
export function jarred(m: Motion): Motion {
  const { contact: c } = m;
  const end = Math.min(m.seconds, c + JARRED);
  return {
    ...m,
    seconds: end,
    tracks: tracksOf(m, (rows, key) => {
      const list = [
        ...rows.filter(([t]) => t! < c),
        rowAt(rows, c),
        rowAt(rows, c + 0.04, c + 0.1),
        rowAt(rows, c + 0.06, c + 0.34),
        [end, ...rows.at(-1)!.slice(1)],
      ];
      if (key === 'face')
        for (const row of list.slice(-3, -1)) {
          // Round the handle, by as much as a mishit wrings it.
          const [t, x, y, z] = row as [number, number, number, number];
          const d = rowAt(m.tracks.dir!, c + 0.05) as number[];
          const [, a, b, e] = d as [number, number, number, number];
          const l = Math.hypot(a, b, e) || 1;
          const cos = Math.cos(0.8),
            sin = Math.sin(0.8) / l;
          row.splice(
            0,
            4,
            t,
            x * cos + (b * z - e * y) * sin,
            y * cos + (e * x - a * z) * sin,
            z * cos + (a * y - b * x) * sin,
          );
        }
      return list;
    }),
  };
}

const FEET: readonly (keyof Tracks)[] = ['footL', 'footR', 'toe'];
/**
 * `to` from its second `at` on, out of the pose that `from` had at `was`: no
 * jump of hands or feet, and everything is in place when the ball is met.
 */
export function join(
  from: Motion,
  was: number,
  to: Motion,
  at: number,
): Motion {
  const c = Math.max(to.contact, at + 0.05);
  const tracks: Tracks = {};
  const keys = new Set([
    ...Object.keys(from.tracks),
    ...Object.keys(to.tracks),
  ]) as Set<keyof Tracks>;
  for (const key of keys) {
    const a = from.tracks[key],
      b = to.tracks[key];
    if (!a) {
      tracks[key] = b!;
      continue;
    }
    const start = rowAt(a, was, at);
    if (!b) {
      // Back to where it began; only the ground lets go of the feet later.
      tracks[key] = [start, [c, ...a[0]!.slice(1)]];
      continue;
    }
    if (key === 'step') {
      const ends = b.filter(([t]) => t! > c);
      const stay = rowAt(b, c);
      tracks[key] = [
        start,
        [
          c - 0.02,
          Math.max(start[1]!, stay[1]!),
          Math.max(start[2]!, stay[2]!),
        ],
        [c + 0.1, stay[1]!, stay[2]!],
        ...ends.filter(([t]) => t! > c + 0.1),
      ];
      continue;
    }
    const first = FEET.includes(key) ? c : at + 0.07;
    tracks[key] = [
      start,
      ...b.filter(([t]) => t! >= first && t! < c),
      rowAt(b, c),
      ...b.filter(([t]) => t! > c),
    ];
  }
  // It is already under way: nothing to blend in.
  return { ...to, fade: [0.001, to.fade?.[1] ?? 0.25], tracks };
}
