import {
  attackDecay,
  buf,
  low,
  mix,
  range,
  scale,
  seconds,
  shape,
  TAU,
} from '../../world/audio-dsp';
import type { Buf, Rng } from '../../world/audio-dsp';
import type { Recipes } from '../recipe';

/** One dull knock of a heart, heard from inside the chest. */
function knock(sr: number, r: Rng, from: number, to: number, long: number) {
  const n = seconds(sr, long);
  const x = buf(n);
  let phase = range(r, 0, 0.2);
  for (let i = 0; i < n; i += 1) {
    const k = i / n;
    phase += (from + (to - from) * Math.sqrt(k)) / sr;
    x[i] = Math.sin(TAU * phase) + 0.28 * Math.sin(TAU * phase * 2.02);
  }
  return shape(x, attackDecay(sr, 0.012, long * 0.9));
}

export default {
  /** Lub-dub. */
  beat: {
    lufs: -19,
    takes: 4,
    half: true,
    out: 0.05,
    make: (sr, r): Buf => {
      const out = buf(seconds(sr, 0.62));
      mix(out, knock(sr, r, 72, 38, 0.24), 0);
      mix(
        out,
        scale(knock(sr, r, 92, 52, 0.18), 0.68),
        seconds(sr, range(r, 0.2, 0.23)),
      );
      return low(out, sr, 210);
    },
  },
} satisfies Recipes;
