import {
  blur,
  buf,
  burst,
  mix,
  range,
  seconds,
  strike,
  vary,
} from './audio-dsp';
import type { Buf, Mode, Rng } from './audio-dsp';
import { beatsOf, lengthOf } from '../systems/duff';
import type { Beat, Rhythm, Stroke } from '../systems/duff';

// A plain duff: one skin on a wooden frame, no bells and no metal rings. It is the
// only instrument of the game (owner's rule, docs/DECISIONS.md), always the
// same drum with three strokes and no tuning, so it can never play a tune.

/** The skin: ratios of a round membrane over its lowest tone. */
const SKIN = 94;
const DEEP: Mode[] = [
  [SKIN, 1, 0.62],
  [SKIN * 1.07, 0.5, 0.12], // the skin is tighter while the hand is in it
  [SKIN * 1.59, 0.5, 0.3],
  [SKIN * 2.14, 0.3, 0.2],
  [SKIN * 2.65, 0.16, 0.13],
  [SKIN * 3.6, 0.08, 0.07],
];
const RIM: Mode[] = [
  [SKIN * 1.59, 0.16, 0.12],
  [SKIN * 3.16, 0.5, 0.11],
  [SKIN * 4.23, 0.7, 0.085],
  [SKIN * 5.98, 0.6, 0.06],
  [SKIN * 8.7, 0.4, 0.035],
  [SKIN * 13.1, 0.22, 0.02],
];
const SOFT: Mode[] = [
  [SKIN * 1.04, 0.8, 0.1],
  [SKIN * 1.66, 0.6, 0.07],
  [SKIN * 2.4, 0.35, 0.05],
];

/** One stroke of the hand, added into `out`; no two are quite the same. */
export function duffStroke(
  out: Buf,
  sr: number,
  r: Rng,
  at: number,
  stroke: Stroke,
  force = 1,
): Buf {
  if (stroke === 'deep') {
    strike(
      out,
      sr,
      at,
      vary(DEEP, r, 0.012),
      force,
      range(r, 0.0032, 0.0045) / (0.6 + 0.4 * force),
    );
    // The flat of the fingers on goatskin.
    return burst(out, sr, r, at, 0.03, 'low', 900, 0.7, 0.16 * force, 0.002);
  }
  if (stroke === 'rim') {
    strike(out, sr, at, vary(RIM, r, 0.025), 0.8 * force, 0.0009);
    return burst(
      out,
      sr,
      r,
      at,
      0.014,
      'band',
      range(r, 2300, 3000),
      0.8,
      0.12 * force,
      0.0008,
    );
  }
  strike(out, sr, at, vary(SOFT, r, 0.03), 0.8 * force, 0.005);
  return burst(out, sr, r, at, 0.045, 'low', 620, 0.7, 0.22 * force, 0.004);
}

/** The room it is played in: small, with a carpet. */
export const duffRoom = (out: Buf, sr: number, wrap = false): Buf =>
  blur(out, sr, 0.5, 0.17, 0.55, wrap);

/** Two hands meet. */
export const clap = (
  out: Buf,
  sr: number,
  r: Rng,
  at: number,
  force = 1,
): Buf => {
  const f = range(r, 1000, 1500);
  burst(out, sr, r, at, 0.03, 'band', f, 1.3, force, 0.0006);
  return burst(out, sr, r, at + 0.006, 0.05, 'band', f * 0.7, 1, 0.4 * force);
};
/** A knuckle on a wooden table: one dull knock. */
export const knock = (
  out: Buf,
  sr: number,
  r: Rng,
  at: number,
  force = 1,
): Buf => {
  strike(
    out,
    sr,
    at,
    vary(
      [
        [205, 1, 0.05],
        [390, 0.8, 0.035],
        [860, 0.4, 0.018],
        [1700, 0.15, 0.009],
      ],
      r,
      0.03,
    ),
    force,
    0.0016,
  );
  return burst(out, sr, r, at, 0.012, 'band', 1300, 0.8, 0.1 * force, 0.001);
};

/** A whole rhythm as a loop: what still rings at the end lies over the start. */
export function duffLoop(sr: number, r: Rng, rhythm: Rhythm): Buf {
  const out = buf(seconds(sr, lengthOf(rhythm)));
  for (const { at, stroke, force } of beatsOf(rhythm)) {
    const one = duffStroke(buf(seconds(sr, 0.9)), sr, r, 0, stroke, force);
    mix(out, one, at * sr, 1, true);
  }
  return duffRoom(out, sr, true);
}

const strokes = (
  sr: number,
  r: Rng,
  long: number,
  beats: readonly (readonly [Beat['at'], Stroke, Beat['force']])[],
) => {
  const out = buf(seconds(sr, long));
  for (const [at, stroke, force] of beats)
    duffStroke(out, sr, r, 0.004 + at + range(r, 0, 0.007), stroke, force);
  return out;
};

// ---- what the games say with it ----

/** A kite is won: a short, glad pattern. */
export const duffWin = (sr: number, r: Rng): Buf =>
  duffRoom(
    strokes(sr, r, 2.3, [
      [0, 'deep', 1],
      [0.3, 'rim', 0.7],
      [0.45, 'rim', 0.6],
      [0.6, 'deep', 0.85],
      [0.9, 'rim', 0.8],
      [1.2, 'deep', 1],
    ]),
    sr,
  );

/** Well done: three strokes that grow, and a handful of people clap. */
export function wellDone(sr: number, r: Rng): Buf {
  const out = strokes(sr, r, 2, [
    [0, 'rim', 0.6],
    [0.15, 'rim', 0.75],
    [0.3, 'deep', 1],
  ]);
  for (let who = 0; who < 5; who += 1) {
    const every = range(r, 0.21, 0.28);
    for (
      let t = range(r, 0.42, 0.6);
      t < 1.5;
      t += every * range(r, 0.93, 1.07)
    )
      clap(out, sr, r, t, 0.3 * (1.7 - t));
  }
  return duffRoom(out, sr);
}
/** Not this time: the hand stays on the skin, slower and slower. */
export const tooBad = (sr: number, r: Rng): Buf =>
  duffRoom(
    strokes(sr, r, 1.3, [
      [0, 'soft', 0.9],
      [0.24, 'soft', 0.7],
      [0.6, 'soft', 0.55],
    ]),
    sr,
  );
/** Passed: rim, then open. */
export const checkpoint = (sr: number, r: Rng): Buf =>
  duffRoom(
    strokes(sr, r, 0.9, [
      [0, 'rim', 0.7],
      [0.12, 'deep', 0.8],
    ]),
    sr,
  );
/** Go! One open stroke. */
export const goStart = (sr: number, r: Rng): Buf =>
  duffRoom(strokes(sr, r, 0.9, [[0, 'deep', 1]]), sr);

/** Knocks on wood at these times, each with its force. */
export function knocks(
  sr: number,
  r: Rng,
  beats: readonly (readonly [at: number, force: number])[],
): Buf {
  const out = buf(seconds(sr, beats.at(-1)![0] + 0.2));
  for (const [at, force] of beats) knock(out, sr, r, at + 0.003, force);
  return out;
}

/** The friend in the fog claps: one, then two quick ones. */
export const clapFriend = (sr: number, r: Rng): Buf =>
  claps(sr, r, [0, 0.5, 0.72]);
/** Somebody else, nearly the same: two quick ones, then one. */
export const clapOther = (sr: number, r: Rng): Buf =>
  claps(sr, r, [0, 0.22, 0.72]);
function claps(sr: number, r: Rng, at: readonly number[]): Buf {
  const out = buf(seconds(sr, 1.25));
  for (const t of at)
    clap(out, sr, r, 0.004 + t + range(r, 0, 0.008), range(r, 0.85, 1));
  return blur(out, sr, 0.8, 0.16, 0.5);
}
