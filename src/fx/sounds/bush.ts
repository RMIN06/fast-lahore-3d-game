import {
  attackDecay,
  band,
  buf,
  grains,
  high,
  low,
  mix,
  pink,
  range,
  scale,
  seconds,
  shape,
} from '../../world/audio-dsp';
import type { Buf } from '../../world/audio-dsp';
import type { Recipes } from '../recipe';

// Leaves and thin twigs against a car. Computed, own work.

export default {
  /** A vehicle goes through a hedge: a dry rush, twigs that snap in it. */
  rustle: {
    lufs: -22,
    takes: 4,
    out: 0.12,
    make: (sr, r): Buf => {
      const long = range(r, 0.6, 0.8),
        n = seconds(sr, long);
      const out = buf(n);
      const rush = band(pink(n, r), sr, range(r, 1300, 1700), 0.5);
      shape(rush, attackDecay(sr, 0.03, long * 0.75));
      mix(out, scale(rush, 0.5), 0);
      grains(out, sr, r, 0, long * 0.85, (t) => 260 * (1 - t / long) + 20, {
        f: [1100, 3400],
        length: [0.004, 0.014],
        q: 1.1,
        gain: 0.8,
      });
      // Twigs: few, lower and longer.
      grains(out, sr, r, 0.02, long * 0.5, () => 22, {
        f: [500, 1100],
        length: [0.01, 0.022],
        q: 2.5,
        gain: 1.6,
      });
      high(out, sr, 220);
      return low(out, sr, 3800, 0.6);
    },
  },
} satisfies Recipes;
