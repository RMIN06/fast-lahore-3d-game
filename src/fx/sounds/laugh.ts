import {
  band,
  blur,
  buf,
  low,
  mix,
  range,
  seconds,
  softClip,
} from '../../world/audio-dsp';
import type { Buf, Rng } from '../../world/audio-dsp';
import { company, laugh } from '../laugh-voice';
import type { LaughKind } from '../laugh-voice';
import type { Recipe, Recipes } from '../recipe';

// People who laugh: one, a few, or a class. All of them have the throat of
// src/fx/laugh-voice.ts. No recordings. Own work.

/** One person in a room. */
const alone = (
  lufs: number,
  takes: number,
  kinds: readonly LaughKind[],
  from: number,
  to: number,
): Recipe => ({
  lufs,
  takes,
  out: 0.08,
  make: (sr, r, take) => {
    const long = range(r, from, to);
    const out = buf(seconds(sr, long + 0.25));
    laugh(out, sr, r, { long, kind: kinds[take % kinds.length]! });
    return blur(out, sr, 0.45, 0.1);
  },
});
/** A class: one begins, then everybody, and some cannot stop. */
const room = (sr: number, r: Rng): Buf[] =>
  company(sr, r, { many: 32, long: 6.2, late: 2.6, open: 0.65, stereo: true });

export default {
  /** One person who tries not to. */
  giggle: alone(-29, 5, ['giggle', 'giggle', 'chuckle'], 1.1, 1.7),
  /** It bursts out through the nose, and is held back again. */
  snort: alone(-27, 4, ['snort'], 0.9, 1.4),
  /** With the mouth nearly shut. */
  chuckle: alone(-28, 4, ['chuckle'], 1.1, 1.7),
  /** One person who does not try. */
  one: alone(-23, 6, ['open'], 1.9, 2.8),
  /** Four friends: one begins, the others catch it. */
  four: {
    lufs: -21,
    takes: 3,
    out: 0.2,
    make: (sr, r) =>
      company(sr, r, { many: 4, long: 3.6, late: 0.8, stereo: true }).map((x) =>
        blur(x, sr, 0.4, 0.08),
      ),
  },
  /** Thirty people in the same room. */
  class: {
    lufs: -18,
    takes: 1,
    out: 0.3,
    make: (sr, r) =>
      room(sr, r).map((x) => blur(softClip(x, 0.9), sr, 0.8, 0.2)),
  },
  /** The same behind a closed door: the wood takes the bright part. */
  behind: {
    lufs: -21,
    takes: 1,
    out: 0.4,
    make: (sr, r) =>
      room(sr, r).map((x) => {
        const wall = low(low(new Float32Array(x) as Buf, sr, 780), sr, 950);
        // Under the door some of it comes through as it is.
        mix(wall, band(x, sr, 1700, 0.7), 0, 0.1);
        return blur(wall, sr, 1.7, 0.36, 0.55);
      }),
  },
} satisfies Recipes;
