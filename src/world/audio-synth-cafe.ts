import {
  hump,
  mix,
  range,
  seconds,
  shape,
  sweep,
  white,
  buf,
  burst,
} from './audio-dsp';
import type { Buf, Rng } from './audio-dsp';

// Tea is drunk: small sounds of the mouth, computed like all the others.

/** Hot tea drawn in with air: a rising, fluttering rush, then a swallow. */
export function sip(sr: number, r: Rng): Buf {
  const long = range(r, 0.34, 0.6);
  const out = buf(seconds(sr, long + 0.3));
  const n = seconds(sr, long);
  const from = range(r, 1100, 1500),
    to = range(r, 2300, 3100);
  const x = sweep(
    white(n, r),
    sr,
    'band',
    (i) => from + (to - from) * Math.pow(i / n, 1.6),
    3.2,
  );
  const rate = range(r, 26, 38),
    phase = r() * 6;
  const rise = hump(n, 1.3);
  shape(x, (i) => {
    const wet = 0.6 + 0.4 * Math.sin(phase + (Math.PI * 2 * rate * i) / sr);
    return rise(i) * wet * (0.5 + (0.9 * i) / n);
  });
  mix(out, x, 0, 1);
  burst(
    out,
    sr,
    r,
    long + 0.1,
    0.05,
    'band',
    range(r, 260, 380),
    2,
    0.22,
    0.012,
  );
  return out;
}

/** Air over hot tea. */
export function blow(sr: number, r: Rng): Buf {
  const n = seconds(sr, range(r, 0.6, 0.85));
  const middle = range(r, 700, 1000);
  const x = sweep(
    white(n, r),
    sr,
    'band',
    (i) => middle * (1 + 0.5 * Math.sin((Math.PI * i) / n)),
    0.8,
  );
  return shape(x, hump(n, 1.5));
}
