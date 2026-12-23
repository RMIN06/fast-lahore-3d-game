import type { Surface } from '../systems/audio';
import { level } from './audio-dsp';
import { STEP_LEVEL } from './audio-library';
import sheet from './footstep-sheet.json';

// The recorded footsteps (CC0, docs/ASSET_LICENSES.md): one small file with all
// takes behind each other, one per cell, made by scripts/build-footsteps.py.
// It is fetched after the game has started.

export interface Sheet {
  file: string;
  /** Seconds from one take to the next. */
  cell: number;
  /** Takes per surface, in the order they stand in the file. */
  takes: readonly (readonly [string, number])[];
}

/** Quieter than this at the front of a cell is still the gap before the step. */
const SILENCE = 0.003;
/** Left before the first sound so that it does not start with a click (s). */
const LEAD = 0.002;

/**
 * Cuts the sheet into takes. MP3 decoders add a few hundredths of a second in
 * front, differently in each browser, so each take is found by its own start.
 */
export function cutTakes(
  data: Float32Array,
  rate: number,
  { cell, takes }: Pick<Sheet, 'cell' | 'takes'>,
): Map<string, Float32Array[]> {
  const out = new Map<string, Float32Array[]>();
  let at = 0;
  for (const [surface, count] of takes) {
    const list: Float32Array[] = [];
    for (let i = 0; i < count; i += 1, at += 1) {
      const from = Math.round(at * cell * rate);
      const to = Math.min(data.length, Math.round((at + 1) * cell * rate));
      let first = from;
      while (first < to && Math.abs(data[first]!) < SILENCE) first += 1;
      let last = to - 1;
      while (last > first && Math.abs(data[last]!) < SILENCE / 10) last -= 1;
      if (first >= last) continue;
      const start = Math.max(from, first - Math.round(LEAD * rate));
      const take = data.slice(start, last + 1);
      const rise = Math.min(first - start, take.length);
      for (let k = 0; k < rise; k += 1) take[k]! *= k / rise;
      const fall = Math.min(Math.round(0.012 * rate), take.length);
      for (let k = 0; k < fall; k += 1) take[take.length - 1 - k]! *= k / fall;
      list.push(take);
    }
    out.set(surface, list);
  }
  return out;
}

/** Fetch and unpack the recordings, brought to the levels of the mix. */
export async function loadFootsteps(
  ctx: BaseAudioContext,
): Promise<Map<string, AudioBuffer[]>> {
  const response = await fetch(`${import.meta.env.BASE_URL}${sheet.file}`);
  if (!response.ok) throw new Error(`${sheet.file}: ${response.status}`);
  const file = await ctx.decodeAudioData(await response.arrayBuffer());
  const rate = file.sampleRate;
  const takes = cutTakes(
    file.getChannelData(0),
    rate,
    sheet as unknown as Sheet,
  );
  const out = new Map<string, AudioBuffer[]>();
  for (const [surface, list] of takes)
    out.set(
      `foot-${surface}`,
      list.map((take) => {
        level([take], rate, STEP_LEVEL[surface as Surface], false);
        const buffer = new AudioBuffer({
          length: take.length,
          numberOfChannels: 1,
          sampleRate: rate,
        });
        buffer.copyToChannel(take as Float32Array<ArrayBuffer>, 0);
        return buffer;
      }),
    );
  return out;
}
