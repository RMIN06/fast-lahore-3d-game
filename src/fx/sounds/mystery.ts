import {
  attackDecay,
  band,
  buf,
  burst,
  grains,
  high,
  hump,
  low,
  mix,
  pink,
  range,
  seconds,
  shape,
  strike,
  sweep,
  vary,
  white,
} from '../../world/audio-dsp';
import type { Buf, Rng } from '../../world/audio-dsp';
import type { Recipes } from '../recipe';

// The torn photo and the hidden things: paper, leaves, dust, books, tape and an
// old lock. Only things that touch each other; nothing here has a note.

/** A sheet that bends: short dull puffs with crackle on top. */
function paper(sr: number, r: Rng, long: number, beats: number): Buf {
  const out = buf(seconds(sr, long + 0.06));
  for (let i = 0; i < beats; i += 1) {
    const at = 0.01 + (i / beats) * (long - 0.12) + range(r, 0, 0.025);
    burst(
      out,
      sr,
      r,
      at,
      range(r, 0.05, 0.09),
      'band',
      range(r, 700, 1500),
      0.8,
      0.5,
      0.012,
    );
    burst(
      out,
      sr,
      r,
      at + 0.008,
      0.05,
      'band',
      range(r, 3200, 5200),
      0.9,
      0.22,
      0.006,
    );
  }
  return grains(out, sr, r, 0.01, long, () => 90, {
    f: [2600, 8000],
    length: [0.001, 0.005],
    gain: 0.35,
  });
}

export default {
  /** A piece of the photo flies through the air. */
  flutter: {
    lufs: -25,
    takes: 3,
    out: 0.04,
    make: (sr, r) => paper(sr, r, 0.75, 7),
  },
  /** ... and is caught between two fingers. */
  catch: {
    lufs: -23,
    takes: 3,
    out: 0.03,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.26));
      burst(
        out,
        sr,
        r,
        0.004,
        0.05,
        'band',
        range(r, 1700, 2300),
        1.1,
        1,
        0.001,
      );
      burst(
        out,
        sr,
        r,
        0.03,
        0.12,
        'band',
        range(r, 3500, 4600),
        0.8,
        0.4,
        0.004,
      );
      return grains(out, sr, r, 0.02, 0.2, (t) => 300 * (1 - t * 4.5), {
        f: [2500, 7000],
        length: [0.001, 0.004],
        gain: 0.5,
      });
    },
  },
  /** The picture comes out a little more, like in a tray of developer. */
  develop: {
    lufs: -29,
    takes: 2,
    out: 0.2,
    make: (sr, r) => {
      const n = seconds(sr, 1.1);
      const x = high(white(n, r), sr, 3800);
      shape(x, (i) => 0.12 * hump(n, 1.4)(i));
      return grains(x, sr, r, 0.05, 1, () => 170, {
        f: [2800, 9000],
        length: [0.002, 0.007],
        gain: 0.6,
      });
    },
  },
  /** One hand through a heap of dry leaves. */
  leaves: {
    lufs: -22,
    takes: 5,
    out: 0.08,
    make: (sr, r) => {
      const long = range(r, 0.6, 0.72);
      const out = buf(seconds(sr, long + 0.1));
      const n = seconds(sr, long);
      const rub = band(pink(n, r), sr, range(r, 1700, 2500), 0.6);
      mix(
        out,
        shape(rub, (i) => 0.5 * hump(n, 1.2)(i)),
      );
      grains(
        out,
        sr,
        r,
        0.02,
        long,
        (t) => 60 + 520 * Math.sin((Math.PI * t) / long),
        {
          f: [900, 7000],
          length: [0.003, 0.018],
          gain: 1.1,
        },
      );
      return grains(out, sr, r, long * 0.5, long + 0.06, () => 40, {
        f: [500, 1600],
        length: [0.01, 0.025],
        gain: 1,
      });
    },
  },
  /** A flat hand wipes dust and grit off a floor. */
  wipe: {
    lufs: -22,
    takes: 4,
    out: 0.07,
    make: (sr, r) => {
      const long = range(r, 0.5, 0.62),
        n = seconds(sr, long);
      const from = range(r, 900, 1300);
      const x = sweep(
        pink(n, r),
        sr,
        'band',
        (i) => from + 1500 * (i / n),
        0.7,
      );
      shape(x, (i) => 1.6 * hump(n, 0.8)(i));
      return grains(x, sr, r, 0.03, long - 0.05, () => 210, {
        f: [1800, 6500],
        length: [0.001, 0.005],
        gain: 0.5,
      });
    },
  },
  /** A book is taken off the pile: cloth on cloth. */
  lift: {
    lufs: -24,
    takes: 3,
    out: 0.05,
    make: (sr, r) => {
      const n = seconds(sr, 0.34);
      const x = sweep(pink(n, r), sr, 'band', (i) => 600 + 900 * (i / n), 0.8);
      shape(x, hump(n, 1.3));
      burst(x, sr, r, 0.01, 0.05, 'low', 420, 0.8, 0.35, 0.004);
      return x;
    },
  },
  /** ... and put down beside it. */
  book: {
    lufs: -19,
    takes: 4,
    out: 0.05,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.36));
      strike(
        out,
        sr,
        0.004,
        vary(
          [
            [96, 1, 0.12],
            [171, 0.7, 0.08],
            [334, 0.35, 0.05],
          ],
          r,
          0.12,
        ),
        0.8,
        0.005,
      );
      burst(
        out,
        sr,
        r,
        0.004,
        0.08,
        'band',
        range(r, 480, 800),
        0.8,
        0.7,
        0.001,
      );
      burst(out, sr, r, 0.03, 0.12, 'band', 2600, 0.7, 0.18, 0.01);
      return out;
    },
  },
  /** Plastic legs over stone. */
  drag: {
    lufs: -21,
    takes: 3,
    out: 0.08,
    make: (sr, r) => {
      const long = range(r, 0.6, 0.74),
        n = seconds(sr, long);
      const out = buf(n);
      // It sticks and slips: many small knocks that never come evenly.
      for (let t = 0.01; t < long - 0.05; t += range(r, 0.011, 0.027))
        strike(
          out,
          sr,
          t,
          vary(
            [
              [310, 0.7, 0.03],
              [760, 0.5, 0.02],
              [1480, 0.35, 0.012],
            ],
            r,
            0.22,
          ),
          range(r, 0.2, 0.7),
          0.001,
        );
      mix(
        out,
        shape(band(white(n, r), sr, 1900, 0.8), (i) => 0.35 * hump(n)(i)),
      );
      return shape(
        out,
        (i) =>
          Math.min(1, i / (0.03 * sr)) * Math.min(1, (n - i) / (0.09 * sr)),
      );
    },
  },
  /** Tape off the roll: RRRIP. */
  tape: {
    lufs: -23,
    takes: 3,
    out: 0.03,
    make: (sr, r) => {
      const long = range(r, 0.5, 0.6);
      const out = buf(seconds(sr, long + 0.1));
      // The glue lets go in jumps that come faster and faster.
      let t = 0.006;
      while (t < long) {
        const k = t / long;
        burst(
          out,
          sr,
          r,
          t,
          0.011,
          'band',
          range(r, 1500, 2500) + 1500 * k,
          0.8,
          0.5 + 0.5 * k,
          0.0006,
        );
        t += range(r, 0.0035, 0.009) * (1.25 - 0.7 * k);
      }
      const n = seconds(sr, long);
      mix(
        out,
        shape(band(white(n, r), sr, 2600, 0.6), (i) => 0.4 * (i / n)),
      );
      // Torn off at the end.
      burst(out, sr, r, long + 0.004, 0.05, 'band', 2000, 0.7, 1.1, 0.002);
      // Warm and close, without the scream of the glue.
      return low(low(out, sr, 4000), sr, 4000);
    },
  },
  /** Two torn edges meet; a thumb presses the tape down. */
  press: {
    lufs: -21,
    takes: 4,
    out: 0.04,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.2));
      burst(out, sr, r, 0.003, 0.06, 'low', range(r, 240, 330), 0.8, 1, 0.003);
      burst(
        out,
        sr,
        r,
        0.005,
        0.05,
        'band',
        range(r, 2200, 3000),
        0.8,
        0.35,
        0.001,
      );
      return out;
    },
  },
  /** A number wheel falls into its next tooth. */
  tooth: {
    lufs: -24,
    takes: 4,
    out: 0.02,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.09));
      strike(
        out,
        sr,
        0.002,
        vary(
          [
            [2150, 0.6, 0.02],
            [3480, 0.5, 0.014],
            [5300, 0.3, 0.01],
          ],
          r,
          0.08,
        ),
        0.9,
        0.0004,
      );
      return burst(out, sr, r, 0.002, 0.02, 'band', 1300, 1, 0.5, 0.0005);
    },
  },
  /** The bolt goes back: the lock is open. */
  bolt: {
    lufs: -16,
    takes: 2,
    out: 0.08,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.5));
      burst(out, sr, r, 0.004, 0.03, 'band', 2700, 1, 0.8, 0.0006);
      strike(
        out,
        sr,
        0.07,
        vary(
          [
            [128, 1, 0.16],
            [243, 0.7, 0.11],
            [517, 0.4, 0.06],
            [1390, 0.3, 0.03],
          ],
          r,
          0.05,
        ),
        1,
        0.0015,
      );
      burst(out, sr, r, 0.07, 0.08, 'band', 900, 0.8, 0.7, 0.0008);
      return burst(out, sr, r, 0.16, 0.05, 'band', 2100, 0.9, 0.3, 0.001);
    },
  },
  /** An old lid on dry hinges. */
  lid: {
    lufs: -22,
    takes: 2,
    out: 0.12,
    make: (sr, r) => {
      const long = 1.25;
      const out = buf(seconds(sr, long + 0.15));
      let t = 0.02;
      while (t < long) {
        const k = t / long;
        strike(
          out,
          sr,
          t,
          vary(
            [
              [430, 0.6, 0.02],
              [910, 0.7, 0.018],
              [1720, 0.4, 0.012],
            ],
            r,
            0.14,
          ),
          0.3 + 0.6 * Math.sin(Math.PI * k),
          0.0012,
        );
        t += range(r, 0.008, 0.02) * (1.6 - k);
      }
      return grains(out, sr, r, 0.05, long, () => 60, {
        f: [1500, 5000],
        length: [0.002, 0.006],
        gain: 0.4,
      });
    },
  },
  /** A loose steel spring jumps out and rattles. */
  spring: {
    lufs: -18,
    takes: 2,
    out: 0.12,
    make: (sr, r) => {
      const out = buf(seconds(sr, 1));
      burst(out, sr, r, 0.003, 0.06, 'band', 1100, 0.8, 1, 0.001);
      let gap = 0.085;
      for (let t = 0.05, g = 0.9; t < 0.85; t += gap, gap *= 0.93, g *= 0.84)
        strike(
          out,
          sr,
          t,
          vary(
            [
              [620, 0.6, 0.045],
              [1370, 0.6, 0.035],
              [2890, 0.5, 0.025],
            ],
            r,
            0.16,
          ),
          g,
          0.0006,
        );
      return out;
    },
  },
  /** Wings of thin paper, many at once. */
  wings: {
    lufs: -23,
    takes: 2,
    out: 0.35,
    make: (sr, r) => {
      const long = 1.9,
        n = seconds(sr, long);
      const out = buf(n);
      for (let k = 0; k < 9; k += 1) {
        const every = range(r, 0.055, 0.09);
        for (
          let t = range(r, 0.01, 0.3);
          t < long - 0.1;
          t += every * range(r, 0.85, 1.15)
        )
          burst(
            out,
            sr,
            r,
            t,
            0.035,
            'band',
            range(r, 1200, 3600),
            0.9,
            0.3,
            0.006,
          );
      }
      return shape(
        out,
        (i) => Math.min(1, i / (0.08 * sr)) * (1 - i / n) ** 0.7,
      );
    },
  },
  /** A quick turn of the head: air past the ears. */
  turn: {
    lufs: -25,
    takes: 2,
    out: 0.08,
    make: (sr, r) => {
      const n = seconds(sr, 0.42);
      const x = sweep(
        pink(n, r),
        sr,
        'band',
        (i) => 350 + 1100 * hump(n)(i),
        0.8,
      );
      return shape(x, hump(n, 1.6));
    },
  },
  /** Something small waits close by: tick. */
  tick: {
    lufs: -34,
    takes: 4,
    out: 0.015,
    make: (sr, r) => {
      const out = buf(seconds(sr, 0.07));
      strike(
        out,
        sr,
        0.002,
        vary(
          [
            [1150, 0.7, 0.016],
            [2100, 0.35, 0.012],
          ],
          r,
          0.05,
        ),
        1,
        0.0005,
      );
      return burst(out, sr, r, 0.002, 0.014, 'band', 2400, 1, 0.25, 0.001);
    },
  },
  /** Glitter: hundreds of very small grains falling on glass. */
  glitter: {
    lufs: -27,
    takes: 3,
    out: 0.3,
    make: (sr, r) => {
      const long = 1.3;
      const out = buf(seconds(sr, long));
      grains(out, sr, r, 0.01, long - 0.1, (t) => 420 * Math.exp(-2.2 * t), {
        f: [4200, 10500],
        length: [0.001, 0.004],
        q: 2,
        gain: 1,
      });
      return shape(out, attackDecay(sr, 0.02, 1.9));
    },
  },
  /** Into the pocket. */
  pocket: {
    lufs: -25,
    takes: 2,
    out: 0.05,
    make: (sr, r) => {
      const n = seconds(sr, 0.3);
      const x = low(pink(n, r), sr, 1500);
      return shape(x, hump(n, 1.2));
    },
  },
} satisfies Recipes;
