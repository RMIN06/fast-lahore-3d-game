import { audioEngine } from '../state/audio-store';
import type { Style, Tongue } from '../minigames/sports/commentary';
import sheet from './commentary-sheet.json';
import { VoiceStream } from './voice-stream';

// The voices of the commentators: one file for each game, style and language, made
// by scripts/build-commentary.py. Only what is chosen is fetched, from the moment the
// setup screen opens, never at the first load. In it stand the lines one after the other,
// each a small Ogg file of its own: a line can be spoken as soon as it has arrived, and
// the file begins with what a match begins with. Only what is spoken is unpacked.
// They come from the loudspeakers of the ground, so they are equally loud everywhere.

interface Sheet {
  file: string;
  /** Where each line stands in the file (bytes) and how long it is (s). */
  cues: Record<string, readonly [from: number, bytes: number, seconds: number]>;
}
/** Measured with all recordings: the limiter of the desk hardly has to work. */
const LEVEL = 0.65;
/**
 * The highest sample of a line may come to this: 1.7 of the desk x 0.8 of the
 * usual volume then stay just under full scale. Three lines need it.
 */
const MOST = 0.73;
/** Between two lines that belong together (s). */
const JOIN = 0.04;
/**
 * Nobody breathes in for the same time twice: so long nobody says a word after a line
 * (s, least and most). What cuts in does not wait for it.
 */
const PAUSE = [0.06, 0.38] as const;
/** The loudspeakers of a ground: when the sound comes back from the far side (s), how loud. */
const ECHOES: readonly (readonly [seconds: number, gain: number])[] = [
  [0.083, 0.16],
  [0.147, 0.1],
  [0.262, 0.055],
];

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
const files = new Map<string, VoiceStream>();
/** The mark of the one who last said which voices are wanted. */
let owner: object | undefined;

/** How loud a line is played: `LEVEL`, or less when it has a high peak. */
export function levelFor(samples: Float32Array): number {
  let peak = 0;
  for (const v of samples) peak = Math.max(peak, Math.abs(v));
  return Math.min(LEVEL, MOST / Math.max(peak, 1e-6));
}

/**
 * From a dry room to the masts of a ground: no rumble, a little less air above, words
 * brought forward, quiet ends of a sentence lifted, and the far side answering softly.
 */
export function loudspeakers(ctx: BaseAudioContext, to: AudioNode): AudioNode {
  const filter = (type: BiquadFilterType, hz: number, gain = 0, q = 0.7) => {
    const node = ctx.createBiquadFilter();
    node.type = type;
    node.frequency.value = hz;
    node.gain.value = gain;
    node.Q.value = q;
    return node;
  };
  const low = filter('highpass', 130);
  const even = ctx.createDynamicsCompressor();
  even.threshold.value = -22;
  even.knee.value = 12;
  even.ratio.value = 2.6;
  even.attack.value = 0.006;
  even.release.value = 0.18;
  // The node adds gain of its own; this takes it back to what a line had before.
  const back = ctx.createGain();
  back.gain.value = 0.72;
  low
    .connect(filter('peaking', 2700, 2.5, 0.9))
    .connect(filter('highshelf', 7500, -4))
    .connect(even)
    .connect(back)
    .connect(to);
  const far = filter('lowpass', 2300);
  back.connect(far);
  for (const [seconds, gain] of ECHOES) {
    const delay = ctx.createDelay(0.5),
      level = ctx.createGain();
    delay.delayTime.value = seconds;
    level.gain.value = gain;
    far.connect(delay).connect(level).connect(to);
  }
  return low;
}
/** One set for the visit; made again when the sound was started anew. */
let speakers: { to: AudioNode; way: AudioNode } | undefined;
function wayOut(ctx: AudioContext, to: AudioNode): AudioNode {
  if (speakers?.to !== to) speakers = { to, way: loudspeakers(ctx, to) };
  return speakers.way;
}

export class CommentaryVoice {
  private playing: { source: AudioBufferSourceNode; gain: GainNode }[] = [];
  /** Counts up when all are silenced: what is still being unpacked is dropped. */
  private round = 0;
  private readonly mark = {};

  constructor(
    private readonly sport: Sport,
    public style: Style,
  ) {}
  private id(tongue: Tongue) {
    return `${this.sport}-${this.style}-${tongue}`;
  }

  /**
   * These languages are wanted from now on, in the present style; everything else that is
   * still on its way is given up. Until a line is here its words stand on the screen.
   */
  want(tongues: readonly Tongue[]): void {
    owner = this.mark;
    const ids = tongues.map((t) => this.id(t));
    for (const [id, file] of files) if (!ids.includes(id)) file.stop();
    for (const t of tongues) this.fetch(t, true);
  }
  /** The game is over: nothing more is fetched, unless another one wants it by now. */
  leave(): void {
    if (owner === this.mark) this.want([]);
  }
  private fetch(tongue: Tongue, again = false) {
    const id = this.id(tongue);
    const cues = SHEETS[id]?.cues;
    if (!audioEngine.ctx || !cues) return;
    let file = files.get(id);
    if (!file) {
      const size = Math.max(...Object.values(cues).map(([at, n]) => at + n));
      file = new VoiceStream(SHEETS[id]!.file, size);
      files.set(id, file);
    }
    file.start(again);
  }
  /** Where a line stands, once it has arrived. */
  private cue(tongue: Tongue, id: string) {
    const from = this.id(tongue);
    const cue = SHEETS[from]?.cues[id];
    return cue && files.get(from)?.has(cue[0] + cue[1]) ? cue : undefined;
  }

  say(tongue: Tongue, ids: readonly string[]): number | undefined {
    const { ctx } = audioEngine;
    // In case nobody asked for it, or there was no sound yet at that moment.
    this.fetch(tongue);
    const file = files.get(this.id(tongue));
    const port = audioEngine.port('effects', false);
    if (!ctx || !file || !port || !audioEngine.running) return undefined;
    let wait = 0;
    for (const id of ids) {
      const cue = this.cue(tongue, id);
      if (!cue) continue;
      void this.play(ctx, port, file.data, cue, ctx.currentTime + wait);
      wait += cue[2] + JOIN;
    }
    if (!wait) return undefined;
    audioEngine.speaking(ctx.currentTime, ctx.currentTime + wait);
    return wait + PAUSE[0] + Math.random() * (PAUSE[1] - PAUSE[0]);
  }
  private async play(
    ctx: AudioContext,
    port: AudioNode,
    data: Uint8Array<ArrayBuffer>,
    [from, bytes]: readonly [number, number, number],
    at: number,
  ) {
    const { round } = this;
    let buffer: AudioBuffer;
    try {
      buffer = await ctx.decodeAudioData(data.slice(from, from + bytes).buffer);
    } catch {
      return; // This browser does not know the format: the words stay.
    }
    if (round !== this.round) return;
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    gain.gain.value = levelFor(buffer.getChannelData(0));
    source.connect(gain).connect(wayOut(ctx, port));
    const one = { source, gain };
    source.onended = () => {
      gain.disconnect();
      this.playing = this.playing.filter((o) => o !== one);
    };
    source.start(at);
    this.playing.push(one);
  }

  length(tongue: Tongue, id: string): number | undefined {
    return this.cue(tongue, id)?.[2];
  }

  hush() {
    this.round += 1;
    const { ctx } = audioEngine;
    if (!ctx) return;
    if (this.playing.length) audioEngine.silent();
    for (const { source, gain } of this.playing) {
      gain.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
      source.stop(ctx.currentTime + 0.15);
    }
    this.playing = [];
  }
}
