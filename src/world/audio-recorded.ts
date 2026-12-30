import { cut } from './audio-cutter';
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
            .then(async (raw) => {
              const channels = await cut(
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
