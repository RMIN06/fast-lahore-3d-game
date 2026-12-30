import { fxWant } from '../fx/sound';
import { audioEngine } from '../state/audio-store';
import { loadFile } from '../world/packed';
import { VOICE_FILE, VOICES } from './roll';
import type { Cue, VoiceId } from './roll';

// Sound of the opening. The film follows the clock of the sound card, so picture and
// sound stay together however slowly the pictures come: pictures are left out, never
// played late. Without a sound card (or before it is allowed) the clock of the page.

/** Level of the film against the sounds of the campus. */
const MASTER = 0.3;
/** The two clocks may differ by this much before the film jumps (s). */
const APART = 0.06;

/** Seconds since the roll call began, for picture and sound. */
export class FilmClock {
  private base = performance.now() / 1000;
  /** The clock of the card less that of the film; known since the card ran. */
  private off: number | undefined;
  private last = 0;
  private ran = 0;
  /** Told when the start has moved against the clock of the page. */
  moved: () => void = () => undefined;

  /** The moment that is heard now. */
  now(): number {
    const page = performance.now() / 1000,
      { ctx } = audioEngine;
    let at = page - this.base;
    if (ctx?.state === 'running') {
      // What is asked for now is heard a little later.
      const heard = ctx.currentTime - (ctx.outputLatency || 0);
      // The card has just begun: it takes over where the page is.
      this.off ??= heard - at;
      this.ran = page;
      const wrong = heard - this.off - at;
      if (Math.abs(wrong) > APART) at = this.shift(wrong, at);
    } else if (this.off !== undefined) {
      // The page is hidden: sound and film stand still together.
      if (document.hidden || page - this.ran < 0.7)
        at = this.shift(this.last - at, at);
      else this.off = undefined;
    }
    return (this.last = at);
  }
  /** It is 0 now. */
  restart(): void {
    this.base = performance.now() / 1000;
    this.off = undefined;
    this.last = 0;
  }
  private shift(by: number, at: number): number {
    this.base -= by;
    this.moved();
    return at + by;
  }
  /** The moment `t` of the film as a time of the sound card. */
  when(t: number): number | undefined {
    this.now();
    return audioEngine.ctx?.state === 'running' && this.off !== undefined
      ? t + this.off
      : undefined;
  }
  /** When it was 0: a time of the wall clock that a worker knows too (ms since 1970). */
  get began(): number {
    return performance.timeOrigin + this.base * 1000;
  }
}

let voices: Promise<Map<VoiceId, AudioBuffer>> | undefined;
/** The spoken words, decoded; empty when they cannot be loaded or there is no sound. */
export function loadVoices(): Promise<Map<VoiceId, AudioBuffer>> {
  voices ??= (async () => {
    const all = new Map<VoiceId, AudioBuffer>();
    if (typeof OfflineAudioContext === 'undefined') return all;
    const file = await loadFile(VOICE_FILE),
      ctx = new OfflineAudioContext(1, 1, 48000);
    await Promise.all(
      (Object.keys(VOICES) as VoiceId[]).map(async (id) => {
        const [from, bytes] = VOICES[id];
        // Not recorded: its words are only read.
        if (!bytes) return;
        all.set(id, await ctx.decodeAudioData(file.slice(from, from + bytes)));
      }),
    );
    return all;
  })().catch((error: unknown) => {
    console.warn('No voices for the opening:', error);
    voices = undefined;
    return new Map<VoiceId, AudioBuffer>();
  });
  return voices;
}

interface Playing {
  at: number;
  source: AudioBufferSourceNode;
  gain: GainNode;
}
/** Orders sounds on the clock of the film; what was ordered can be taken back. */
export class Track {
  private readonly playing = new Set<Playing>();
  private out: GainNode | undefined;
  private spoken: Map<VoiceId, AudioBuffer> | undefined;
  /** Counted for the tests. */
  readonly heard: string[] = [];

  constructor(private readonly clock: FilmClock) {
    void loadVoices().then((v) => (this.spoken = v));
  }

  private bufferOf(name: string, turn: number): AudioBuffer | undefined {
    if (name.startsWith('voice:'))
      return this.spoken?.get(name.slice(6) as VoiceId);
    const takes = audioEngine.takes(name);
    return takes?.[turn % takes.length];
  }

  /** False: the sound is not there yet, or there is no sound card; ask again. */
  add(cue: Cue): boolean {
    const ctx = audioEngine.ctx,
      to = audioEngine.port('effects', false),
      at = this.clock.when(cue.at);
    if (!ctx || !to || at === undefined) return false;
    const buffer = this.bufferOf(cue.name, this.heard.length);
    if (!buffer) return false;
    const rate = cue.rate ?? 1,
      long = cue.long ?? buffer.duration / rate,
      from = Math.max(at, ctx.currentTime);
    if (at + long <= from) return true; // over
    if (!this.out) {
      this.out = ctx.createGain();
      this.out.gain.value = MASTER;
      this.out.connect(to);
    }
    const source = ctx.createBufferSource(),
      gain = ctx.createGain(),
      pan = ctx.createStereoPanner(),
      level = cue.gain ?? 1,
      fade = cue.fade ?? 0;
    source.buffer = buffer;
    source.loop = cue.loop ?? false;
    source.playbackRate.value = rate;
    pan.pan.value = cue.pan ?? 0;
    gain.gain.setValueAtTime(fade ? 0 : level, from);
    if (fade) {
      gain.gain.linearRampToValueAtTime(level, from + fade);
      gain.gain.setValueAtTime(level, Math.max(from + fade, at + long - fade));
      gain.gain.linearRampToValueAtTime(0, at + long);
    }
    source.connect(gain).connect(pan).connect(this.out);
    source.start(from, ((from - at) * rate) % buffer.duration);
    source.stop(at + long);
    const one: Playing = { at: cue.at, source, gain };
    this.playing.add(one);
    source.onended = () => {
      this.playing.delete(one);
      pan.disconnect();
    };
    this.heard.push(cue.name);
    return true;
  }

  /** Everything that would begin at `t` or later is not wanted any more. */
  cancel(t: number): void {
    for (const p of this.playing) if (p.at >= t - 1e-4) p.source.stop();
  }
  stop(fade = 0.25): void {
    const ctx = audioEngine.ctx;
    if (!ctx || !this.out) return;
    this.out.gain.setTargetAtTime(0, ctx.currentTime, fade / 4);
    for (const p of this.playing) p.source.stop(ctx.currentTime + fade);
    const { out } = this;
    this.out = undefined;
    setTimeout(() => out.disconnect(), fade * 1000 + 300);
  }
}

const TOPICS = [
  'class',
  'fight',
  'bomb',
  'drive',
  'laugh',
  'laughs',
  'heart',
  'bush',
] as const;
const GROUPS = [
  'classroom',
  'duff',
  'sports',
  'cafe',
  'world',
  'street',
] as const;
/** Everything one hears in the film; the roll call needs the first ones. */
export function wantSounds(): void {
  fxWant(...TOPICS);
  for (const g of GROUPS) audioEngine.bank?.want(g, true);
}
