import { level, scale, softClip } from './audio-dsp';
import type { Buf } from './audio-dsp';
import { recipeOf } from './audio-library';
import type { Group } from './audio-library';
import { loadFile } from './packed';
import sheet from './audio-recorded.json';

// Real recordings (CC0 and CC-BY, docs/ASSET_LICENSES.md) that take the place of
// computed sounds of the same name. One small file for each group of the library,
// made by scripts/build-sfx.py: every take in it is an Ogg Opus file of its own. A
// group is fetched when the library is asked for it; until it is here, and when it
// never comes, the computed sound of that name is heard at the same loudness.

/** Where a take stands in the file (bytes), and its loudness there (LUFS). */
export type Take = readonly [from: number, bytes: number, loud: number];
export interface Recorded {
  takes: readonly Take[];
  /** A loop: its last seconds are laid over its first ones. */
  loop?: number;
  /** Unpacked at half the rate, also where the computed sound is not: less memory. */
  half?: boolean;
  /** Loudness between 2 and 6 kHz once it is at its level, for the calm rule. */
  sharp: number;
}
export interface Pack {
  file: string;
  sounds: Readonly<Record<string, Recorded>>;
}
export const PACKS = sheet as unknown as Readonly<Record<string, Pack>>;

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
  { loop }: Pick<Recorded, 'loop'>,
  loud: number,
  lufs: number,
): Buf[] {
  if (loop) {
    const gain = 10 ** ((lufs - loud) / 20);
    return closed(channels, rate, loop).map((x) => softClip(scale(x, gain)));
  }
  return level(fromTheHit(channels, rate), rate, lufs);
}

/** Fetches the recordings of a group and hands over each sound as it is ready. */
export async function loadRecorded(
  group: Group,
  rate: number,
  give: (name: string, takes: AudioBuffer[]) => void,
): Promise<void> {
  const pack = PACKS[group];
  if (!pack) return;
  const file = await loadFile(pack.file);
  // A decoder brings everything to the rate of its context: dull sounds need half.
  const full = new OfflineAudioContext(1, 1, rate),
    half = new OfflineAudioContext(1, 1, rate / 2);
  // Sounds that share takes and level share the memory too.
  const known = new Map<string, Promise<AudioBuffer>>();
  for (const [name, sound] of Object.entries(pack.sounds)) {
    const recipe = recipeOf(name);
    if (!recipe) continue;
    const ctx = recipe.half || sound.half ? half : full;
    const takes = sound.takes.map(([from, bytes, loud]) => {
      const key = `${from}/${recipe.lufs}/${ctx.sampleRate}`;
      let one = known.get(key);
      if (!one)
        known.set(
          key,
          (one = ctx
            .decodeAudioData(file.slice(from, from + bytes))
            .then((raw) => {
              const channels = ready(
                Array.from(
                  { length: raw.numberOfChannels },
                  (_, c) => raw.getChannelData(c) as Buf,
                ),
                raw.sampleRate,
                sound,
                loud,
                recipe.lufs,
              );
              const buffer = new AudioBuffer({
                length: channels[0]!.length,
                numberOfChannels: channels.length,
                sampleRate: raw.sampleRate,
              });
              channels.forEach((x, c) => buffer.copyToChannel(x, c));
              return buffer;
            })),
        );
      return one;
    });
    give(name, await Promise.all(takes));
  }
}
