import { audioEngine } from '../state/audio-store';
import type { Tongue } from '../minigames/cricket/commentary-lines';
import sheet from './commentary-sheet.json';
import { loadFile } from './packed';

// The voices of the two cricket commentators: one file for each language, made
// by scripts/build-commentary.py and fetched when a match with that language
// begins, never at the first load. They come from the loudspeakers of the
// ground, so they are equally loud everywhere.

interface Sheet {
  file: string;
  /** Where each line begins and how long it is (s). */
  cues: Record<string, readonly [at: number, length: number]>;
}
const SHEETS = sheet as unknown as Partial<Record<Tongue, Sheet>>;
const LEVEL = 1.1;
/** Of the files (scripts/build-commentary.py). */
const RATE = 24000;
/** Decoders put a few hundredths of a second in front of an MP3. */
const SLACK = 0.05;

export class CommentaryVoice {
  private readonly files = new Map<Tongue, AudioBuffer>();
  private readonly asked = new Set<Tongue>();
  private playing: { source: AudioBufferSourceNode; gain: GainNode }[] = [];

  /** Without the recordings the words still stand on the screen. */
  async load(tongue: Tongue): Promise<void> {
    const { ctx } = audioEngine;
    const from = SHEETS[tongue];
    if (!ctx || !from || this.asked.has(tongue)) return;
    this.asked.add(tongue);
    try {
      // Kept at the rate of the file: half the memory of the usual one.
      const small = new OfflineAudioContext(1, 1, RATE);
      this.files.set(
        tongue,
        await small.decodeAudioData(await loadFile(from.file)),
      );
    } catch (error) {
      this.asked.delete(tongue);
      console.warn('No commentary voice:', error);
    }
  }

  say(tongue: Tongue, ids: readonly string[]): number | undefined {
    const { ctx } = audioEngine;
    const file = this.files.get(tongue);
    const cues = SHEETS[tongue]?.cues;
    const port = audioEngine.port('effects', false);
    if (!ctx || !file || !cues || !port || !audioEngine.running)
      return undefined;
    let wait = 0;
    for (const id of ids) {
      const cue = cues[id];
      if (!cue) continue;
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = file;
      gain.gain.value = LEVEL;
      source.connect(gain).connect(port);
      const one = { source, gain };
      source.onended = () => {
        gain.disconnect();
        this.playing = this.playing.filter((o) => o !== one);
      };
      source.start(
        ctx.currentTime + wait,
        Math.max(0, cue[0] - SLACK),
        cue[1] + 2 * SLACK,
      );
      this.playing.push(one);
      wait += cue[1] + 0.04;
    }
    return wait || undefined;
  }

  length(tongue: Tongue, id: string): number | undefined {
    return this.files.has(tongue) ? SHEETS[tongue]?.cues[id]?.[1] : undefined;
  }

  hush() {
    const { ctx } = audioEngine;
    if (!ctx) return;
    for (const { source, gain } of this.playing) {
      gain.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
      source.stop(ctx.currentTime + 0.15);
    }
    this.playing = [];
  }
}
