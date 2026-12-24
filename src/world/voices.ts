import type { Cue } from '../systems/greetings';
import type { Vec3 } from '../systems/npc';
import type { AudioEngine, SoundPath } from './audio-engine';
import { loadFile } from './packed';
import sheet from './voices-sheet.json';

// The recorded salams (docs/ASSET_LICENSES.md): one small file made by
// scripts/build-voices.py, fetched when the first person who could greet comes
// near and never at the first load. One voice at a time. It stands at the
// speaker and follows them; the engine tells what distance and walls do to it.

export const CUES: readonly Cue[] = sheet.cues as Cue[];

/** Full loudness up to the first distance (m), silent from the second. */
const RANGE = [1.8, 24] as const;
/** On the desk of the audio engine; a salam at arm's length is a little louder than a door. */
const LEVEL = 0.6;
/** Voices are softer in a room, and in the library hardly there. */
const INDOORS = 0.75;
const WHISPER = { gain: 0.2, cutoff: 2600 };
/** Above the feet (m). */
const MOUTH = 1.5;
/** Decoders put a few hundredths of a second in front of an MP3; the gaps round a cue are 0.3 s. */
const SLACK = 0.14;
const SILENCE = 0.002;

/** Cuts one salam out of the decoded file, from its own beginning to its own end. */
export function cutCue(
  data: Float32Array,
  rate: number,
  { at, length }: Pick<Cue, 'at' | 'length'>,
): Float32Array {
  let from = Math.max(0, Math.round((at - SLACK) * rate));
  let to = Math.min(data.length, Math.round((at + length + SLACK) * rate));
  while (from < to && Math.abs(data[from]!) < SILENCE) from += 1;
  while (to > from && Math.abs(data[to - 1]!) < SILENCE) to -= 1;
  const cut = data.slice(from, to);
  const fade = Math.min(Math.round(0.006 * rate), cut.length >> 1);
  for (let i = 0; i < fade; i += 1) {
    cut[i]! *= i / fade;
    cut[cut.length - 1 - i]! *= i / fade;
  }
  return cut;
}

export interface Saying {
  cue: Cue;
  rate: number;
  /** Feet of the speaker; read again while the voice lasts. */
  position: () => Readonly<Vec3>;
  whispered?: boolean;
  /** Quieter than usual: friends among themselves. */
  gain?: number;
}

interface Playing {
  saying: Saying;
  source: AudioBufferSourceNode;
  low: BiquadFilterNode;
  gain: GainNode;
  pan: StereoPannerNode;
}

export class Voices {
  private readonly buffers = new Map<string, AudioBuffer>();
  private loading: Promise<void> | undefined;
  private now: Playing | undefined;
  private readonly spot = {
    x: 0,
    y: 0,
    z: 0,
    ref: RANGE[0],
    far: RANGE[1],
    level: 0,
    limit: 20000,
    even: false,
    path: { outside: true, cutoff: 20000, gain: 1 } as SoundPath,
  };

  constructor(private readonly engine: AudioEngine) {}

  get ready() {
    return this.buffers.size > 0;
  }
  /** The recording that is heard now. */
  get speaking() {
    return this.now?.saying.cue.id;
  }

  /** Fetches the recordings once. Without them people greet in silence. */
  load(): Promise<void> {
    const ctx = this.engine.ctx;
    if (!ctx) return Promise.resolve();
    return (this.loading ??= (async () => {
      try {
        const file = await ctx.decodeAudioData(await loadFile(sheet.file));
        const rate = file.sampleRate,
          data = file.getChannelData(0);
        for (const cue of CUES) {
          const cut = cutCue(data, rate, cue);
          if (!cut.length) continue;
          const buffer = new AudioBuffer({
            length: cut.length,
            numberOfChannels: 1,
            sampleRate: rate,
          });
          buffer.copyToChannel(cut as Float32Array<ArrayBuffer>, 0);
          this.buffers.set(cue.id, buffer);
        }
      } catch (error) {
        console.warn('No salam voices:', error);
      }
    })());
  }

  /** False when it cannot be heard: not loaded yet, sound off, or somebody speaks. */
  say(saying: Saying): boolean {
    const { ctx } = this.engine;
    const buffer = this.buffers.get(saying.cue.id);
    if (!ctx || !buffer || this.now || !this.engine.running) return false;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.Q.value = -3; // dB: no bump at the edge
    const gain = ctx.createGain(),
      pan = ctx.createStereoPanner(),
      source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = saying.rate;
    const heard = this.hear(saying);
    const port = this.engine.port('effects', this.spot.path.outside);
    if (!port) return false;
    low.frequency.value = heard.cutoff;
    gain.gain.value = heard.gain;
    pan.pan.value = heard.pan;
    source.connect(low).connect(gain).connect(pan).connect(port);
    const playing: Playing = { saying, source, low, gain, pan };
    source.onended = () => {
      pan.disconnect();
      if (this.now === playing) this.now = undefined;
    };
    source.start();
    this.now = playing;
    return true;
  }

  /** A few times a second while somebody speaks: they walk on, so does the player. */
  follow(): void {
    const { now } = this;
    const { ctx } = this.engine;
    if (!now || !ctx) return;
    const h = this.hear(now.saying);
    now.gain.gain.setTargetAtTime(h.gain, ctx.currentTime, 0.06);
    now.pan.pan.setTargetAtTime(h.pan, ctx.currentTime, 0.06);
    now.low.frequency.setTargetAtTime(h.cutoff, ctx.currentTime, 0.06);
  }

  /** Falls silent at once, without a click. */
  hush(): void {
    const { now } = this;
    const { ctx } = this.engine;
    if (!now || !ctx) return;
    this.now = undefined;
    now.gain.gain.cancelScheduledValues(0);
    now.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
    now.source.stop(ctx.currentTime + 0.25);
  }

  private hear({ position, whispered, gain }: Saying) {
    const s = this.spot;
    const [x, y, z] = position();
    s.x = x;
    s.y = y + MOUTH;
    s.z = z;
    s.level =
      LEVEL *
      (gain ?? 1) *
      (this.engine.indoors ? INDOORS : 1) *
      (whispered ? WHISPER.gain : 1);
    s.limit = whispered ? WHISPER.cutoff : 20000;
    this.engine.pathOf(s.x, s.y, s.z, s.path);
    return this.engine.hear(s);
  }
}
