import { audioEngine } from '../state/audio-store';
import type { Style, Tongue } from '../minigames/sports/commentary';
import sheet from './commentary-sheet.json';
import { loadFile } from './packed';

// The voices of the commentators: one file for each game, style and language, made
// by scripts/build-commentary.py and fetched when a match with that language
// begins, never at the first load. In it stand the lines one after the other,
// each a small Ogg file of its own: only the one that is spoken is unpacked.
// They come from the loudspeakers of the ground, so they are equally loud everywhere.

interface Sheet {
  file: string;
  /** Where each line stands in the file (bytes) and how long it is (s). */
  cues: Record<string, readonly [from: number, bytes: number, seconds: number]>;
}
const LEVEL = 1.1;
/** Between two lines that belong together (s). */
const JOIN = 0.04;

type Sport = 'cricket' | 'futsal';
/** By `sport-style-tongue`. */
const SHEETS = sheet as unknown as Partial<Record<string, Sheet>>;
const WAYS: readonly Style[] = ['standard', 'funky'];
/** The styles that are recorded for a game in both languages. */
export const stylesOf = (sport: Sport): Style[] =>
  WAYS.filter((s) =>
    (['en', 'ur'] as const).every((t) => SHEETS[`${sport}-${s}-${t}`]),
  );

/** What has arrived stays for this visit: penalties after a draw begin with a voice. */
const files = new Map<string, ArrayBuffer>();
const asked = new Set<string>();

export class CommentaryVoice {
  private playing: { source: AudioBufferSourceNode; gain: GainNode }[] = [];
  /** Counts up when all are silenced: what is still being unpacked is dropped. */
  private round = 0;

  constructor(
    private readonly sport: Sport,
    public style: Style,
  ) {}
  private id(tongue: Tongue) {
    return `${this.sport}-${this.style}-${tongue}`;
  }

  /** Without the recordings the words still stand on the screen. */
  async load(tongue: Tongue): Promise<void> {
    const { ctx } = audioEngine;
    const id = this.id(tongue);
    const from = SHEETS[id];
    if (!ctx || !from || asked.has(id)) return;
    asked.add(id);
    try {
      files.set(id, await loadFile(from.file));
    } catch (error) {
      asked.delete(id);
      console.warn('No commentary voice:', error);
    }
  }

  say(tongue: Tongue, ids: readonly string[]): number | undefined {
    const { ctx } = audioEngine;
    const file = files.get(this.id(tongue));
    // It did not arrive: asked for again, this line has only its words.
    if (!file) void this.load(tongue);
    const cues = SHEETS[this.id(tongue)]?.cues;
    const port = audioEngine.port('effects', false);
    if (!ctx || !file || !cues || !port || !audioEngine.running)
      return undefined;
    let wait = 0;
    for (const id of ids) {
      const cue = cues[id];
      if (!cue) continue;
      void this.play(ctx, port, file, cue, ctx.currentTime + wait);
      wait += cue[2] + JOIN;
    }
    return wait || undefined;
  }
  private async play(
    ctx: AudioContext,
    port: AudioNode,
    file: ArrayBuffer,
    [from, bytes]: readonly [number, number, number],
    at: number,
  ) {
    const { round } = this;
    let buffer: AudioBuffer;
    try {
      buffer = await ctx.decodeAudioData(file.slice(from, from + bytes));
    } catch {
      return; // This browser does not know the format: the words stay.
    }
    if (round !== this.round) return;
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    gain.gain.value = LEVEL;
    source.connect(gain).connect(port);
    const one = { source, gain };
    source.onended = () => {
      gain.disconnect();
      this.playing = this.playing.filter((o) => o !== one);
    };
    source.start(at);
    this.playing.push(one);
  }

  length(tongue: Tongue, id: string): number | undefined {
    const from = this.id(tongue);
    return files.has(from) ? SHEETS[from]?.cues[id]?.[2] : undefined;
  }

  hush() {
    this.round += 1;
    const { ctx } = audioEngine;
    if (!ctx) return;
    for (const { source, gain } of this.playing) {
      gain.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
      source.stop(ctx.currentTime + 0.15);
    }
    this.playing = [];
  }
}
