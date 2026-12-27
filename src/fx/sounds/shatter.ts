import {
  blur,
  buf,
  burst,
  grains,
  low,
  range,
  seconds,
  strike,
  vary,
} from '../../world/audio-dsp';
import type { Buf, Mode, Rng } from '../../world/audio-dsp';
import type { Recipes } from '../recipe';

// Window panes of the campus (src/driving/panes.ts): one cracks, one falls out.
// Noise and short partials that fit no scale; nothing rings long.

const PANE: readonly Mode[] = [
  [410, 0.7, 0.09],
  [930, 0.8, 0.08],
  [1870, 0.8, 0.07],
  [2950, 0.5, 0.05],
  [4300, 0.3, 0.035],
];
/** A piece of glass on stone: small, hard, soon over. */
const clink = (out: Buf, sr: number, r: Rng, at: number, gain: number) => {
  const f = range(r, 1500, 2600);
  strike(
    out,
    sr,
    at,
    vary(
      [
        [f, 1, 0.09],
        [f * 1.63, 0.5, 0.06],
        [f * 2.41, 0.08, 0.03],
      ],
      r,
      0.06,
    ),
    gain,
    0.0005,
  );
};

export default {
  /** It stays in its frame: a dull knock and a crackle that runs away. */
  crack: {
    lufs: -21,
    takes: 3,
    out: 0.05,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.6));
      strike(out, sr, 0.003, vary(PANE, r, 0.08), 1, 0.0009);
      burst(out, sr, r, 0.003, 0.04, 'band', 1500, 0.7, 0.6, 0.001);
      grains(out, sr, r, 0.012, 0.3, (t) => 380 * Math.exp(-t * 11), {
        f: [1300, 4800],
        length: [0.001, 0.004],
        gain: 0.5,
      });
      return blur(out, sr, 0.35, 0.1, 0.55);
    },
  },
  /** It is gone: the burst, a fall of pieces, the last ones on the ground. */
  break: {
    lufs: -17,
    takes: 3,
    out: 0.08,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1.5));
      strike(out, sr, 0.003, vary(PANE, r, 0.1), 1.2, 0.0008);
      burst(out, sr, r, 0.003, 0.09, 'band', 1300, 0.6, 1, 0.001);
      burst(out, sr, r, 0.02, 0.22, 'band', 2000, 0.7, 0.35, 0.006);
      grains(out, sr, r, 0.03, 0.9, (t) => 520 * Math.exp(-t * 4), {
        f: [1200, 3400],
        length: [0.001, 0.006],
        gain: 0.45,
      });
      for (let i = 0; i < 16; i += 1) {
        const t = 0.16 + 0.95 * r() ** 1.4;
        clink(out, sr, r, t, (0.34 * (0.4 + r())) / (1 + 2 * t));
      }
      // Glass, but never sharp in the ear.
      return blur(low(out, sr, 2100), sr, 0.4, 0.12, 0.55);
    },
  },
} satisfies Recipes;
