import { level, scale, softClip } from './audio-dsp';
import type { Buf } from './audio-dsp';

// What is done to a recording before it is played (audio-recorded.ts). It asks for
// nothing of the page, so that a worker can do it (audio-cut-worker.ts).

/** Quieter than this in front is still the gap that a decoder leaves. */
const SILENCE = 0.004;
const LEAD = 0.0006;

/** Without the silence in front, so that a hit is heard at the moment it happens. */
export function fromTheHit(channels: readonly Buf[], rate: number): Buf[] {
  let top = 0;
  for (const x of channels) for (const v of x) top = Math.max(top, Math.abs(v));
  const n = channels[0]!.length;
  let first = 0;
  while (
    first < n &&
    channels.every((x) => Math.abs(x[first]!) < SILENCE * top)
  )
    first += 1;
  const start = Math.max(0, Math.min(n, first) - Math.round(LEAD * rate));
  return channels.map((x) => {
    const y = x.slice(start);
    const rise = Math.min(first - start, y.length);
    for (let i = 0; i < rise; i += 1) y[i]! *= i / rise;
    return y;
  });
}

/** Lays the last `seconds` over the first ones, as loud as before: no seam. */
export function closed(
  channels: readonly Buf[],
  rate: number,
  seconds: number,
): Buf[] {
  const over = Math.round(seconds * rate);
  return channels.map((x) => {
    const long = x.length - over;
    if (long <= over) return x.slice();
    const y = x.slice(0, long);
    // Two pieces of rain add up otherwise than two turns of an engine in step.
    let aa = 1e-12,
      bb = 1e-12,
      ab = 0;
    for (let i = 0; i < over; i += 1) {
      aa += x[i]! ** 2;
      bb += x[long + i]! ** 2;
      ab += x[i]! * x[long + i]!;
    }
    const alike = Math.max(0, ab / Math.sqrt(aa * bb));
    for (let i = 0; i < over; i += 1) {
      const a = ((i + 0.5) / over) * (Math.PI / 2);
      const s = Math.sin(a),
        c = Math.cos(a);
      y[i] = (x[i]! * s + x[long + i]! * c) / Math.sqrt(1 + 2 * s * c * alike);
    }
    return y;
  });
}

/** A take as it is played: cut, closed and brought to the level of the library. */
export function ready(
  channels: readonly Buf[],
  rate: number,
  { loop }: { loop?: number | undefined },
  loud: number,
  lufs: number,
): Buf[] {
  if (loop) {
    const gain = 10 ** ((lufs - loud) / 20);
    return closed(channels, rate, loop).map((x) => softClip(scale(x, gain)));
  }
  return level(fromTheHit(channels, rate), rate, lufs);
}
