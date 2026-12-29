import { audioEngine } from '../state/audio-store';
import type { PlayOptions } from '../world/audio-engine';
import { ear } from './ear';

// Sounds of the remade small games. Single sounds and loops are computed
// (src/fx/sounds/<topic>.ts) until the recording of that name is here; voices are recordings in public/audio.
// Everything here is silent and safe without a sound card, so also in tests.

/** Compute a topic now; call it when the game starts, so nothing comes late. */
export function fxWant(...topics: string[]): void {
  for (const t of topics) audioEngine.bank?.want(`fx-${t}`, true);
}

/**
 * Once: `fxPlay('fx-heart-beat', { at, gain, rate, delay })`. False: not heard.
 * Letters, stamps and WASTED (`fx-ui-…`) are heard over an open menu too.
 */
export const fxPlay = (name: string, options: PlayOptions = {}): boolean =>
  audioEngine.play(name, {
    bus: name.startsWith('fx-ui-') ? 'ui' : 'effects',
    ...options,
  });

export interface LoopState {
  /** 0..1 and above; 1 = the level of the library at `ref` metres. */
  gain?: number;
  /** Speed and pitch: engines, wind. */
  rate?: number;
  /** Upper limit of brightness (Hz). */
  cutoff?: number;
  /** World position; left out: at the ear. */
  at?: readonly [number, number, number];
  /** Full loudness up to here (m, default 2.5). */
  ref?: number;
}
export interface FxLoop {
  /** Call it every frame for things that move. */
  set(state: LoopState): void;
  stop(fade?: number): void;
}

/** A sound that goes on until `stop`; it waits until its topic is computed. */
export function fxLoop(name: string, first: LoopState = {}): FxLoop {
  let state: LoopState = {
    gain: 1,
    rate: 1,
    cutoff: 20000,
    ref: 2.5,
    ...first,
  };
  let nodes:
    | {
        source: AudioBufferSourceNode;
        filter: BiquadFilterNode;
        gain: GainNode;
        pan: StereoPannerNode;
      }
    | undefined;
  let over = false;
  /** The sound this one began with. */
  let from: AudioBuffer | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const apply = () => {
    if (!nodes) return;
    const ctx = nodes.gain.context;
    const heard = ear.hear(state.at, state.ref ?? 2.5);
    const t = ctx.currentTime;
    nodes.gain.gain.setTargetAtTime((state.gain ?? 1) * heard.gain, t, 0.05);
    nodes.pan.pan.setTargetAtTime(heard.pan, t, 0.05);
    nodes.filter.frequency.setTargetAtTime(
      Math.min(state.cutoff ?? 20000, heard.cutoff),
      t,
      0.05,
    );
    nodes.source.playbackRate.setTargetAtTime(
      Math.min(4, Math.max(0.1, state.rate ?? 1)),
      t,
      0.04,
    );
  };
  /** The recording has arrived in the meantime: it takes over softly. */
  const better = () => {
    const now = nodes && audioEngine.bank?.get(name)?.[0];
    if (!nodes || !now || now === from) return;
    const old = nodes;
    const t = old.gain.context.currentTime;
    old.gain.gain.cancelScheduledValues(t);
    old.gain.gain.setTargetAtTime(0, t, 0.12);
    old.source.onended = () => old.pan.disconnect();
    old.source.stop(t + 0.8);
    nodes = undefined;
    begin();
  };
  const begin = () => {
    timer = undefined;
    if (over) return;
    const ctx = audioEngine.context;
    const buffer = audioEngine.bank?.get(name)?.[0];
    const out = audioEngine.port('effects', false);
    if (!ctx || !buffer || !out) {
      timer = setTimeout(begin, 200);
      return;
    }
    const source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      gain = ctx.createGain(),
      pan = ctx.createStereoPanner();
    source.buffer = buffer;
    source.loop = true;
    filter.type = 'lowpass';
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(pan).connect(out);
    source.start(0, Math.random() * buffer.duration);
    nodes = { source, filter, gain, pan };
    from = buffer;
    apply();
  };
  if (typeof document !== 'undefined') begin();
  return {
    set(next) {
      state = { ...state, ...next };
      better();
      apply();
    },
    stop(fade = 0.15) {
      if (over) return;
      over = true;
      clearTimeout(timer);
      if (!nodes) return;
      const { source, gain, pan } = nodes;
      const t = gain.context.currentTime;
      gain.gain.cancelScheduledValues(t);
      gain.gain.setTargetAtTime(0, t, Math.max(0.005, fade / 4));
      source.onended = () => pan.disconnect();
      source.stop(t + fade + 0.05);
    },
  };
}

export interface FxVoice {
  /** Length (s). */
  seconds: number;
  /** Seconds since it began. */
  now(): number;
  readonly over: boolean;
  stop(fade?: number): void;
}
const recordings = new Map<string, Promise<AudioBuffer | undefined>>();

/** Fetches a recording ahead of time; `url` like '/audio/laugh-class.mp3'. */
export function fxFetch(url: string): Promise<AudioBuffer | undefined> {
  const known = recordings.get(url);
  if (known) return known;
  const ctx = audioEngine.context;
  if (!ctx) return Promise.resolve(undefined);
  const made = fetch(url)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(url))))
    .then((bytes) => ctx.decodeAudioData(bytes))
    .catch(() => {
      recordings.delete(url);
      return undefined;
    });
  recordings.set(url, made);
  return made;
}

/** Plays a recording (a caller, a laughing class). Undefined: no sound here. */
export async function fxVoice(
  url: string,
  o: {
    gain?: number;
    at?: readonly [number, number, number];
    ref?: number;
    /** Sounds like a telephone. */
    phone?: boolean;
    /** Part of the file (s). */
    from?: number;
    long?: number;
  } = {},
): Promise<FxVoice | undefined> {
  const buffer = await fxFetch(url);
  const ctx = audioEngine.context,
    out = audioEngine.port('effects', false);
  if (!buffer || !ctx || !out) return undefined;
  const source = ctx.createBufferSource(),
    gain = ctx.createGain(),
    pan = ctx.createStereoPanner();
  source.buffer = buffer;
  const heard = ear.hear(o.at, o.ref ?? 2.5);
  gain.gain.value = (o.gain ?? 1) * heard.gain;
  pan.pan.value = heard.pan;
  let last: AudioNode = source;
  if (o.phone)
    for (const [type, f] of [
      ['highpass', 420],
      ['lowpass', 3100],
    ] as const) {
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = f;
      last = last.connect(filter);
    }
  last.connect(gain).connect(pan).connect(out);
  const began = ctx.currentTime,
    seconds = o.long ?? buffer.duration - (o.from ?? 0);
  let over = false;
  source.onended = () => {
    over = true;
    pan.disconnect();
  };
  source.start(0, o.from ?? 0, seconds);
  return {
    seconds,
    now: () => ctx.currentTime - began,
    get over() {
      return over;
    },
    stop(fade = 0.08) {
      if (over) return;
      gain.gain.setTargetAtTime(0, ctx.currentTime, fade / 4);
      source.stop(ctx.currentTime + fade + 0.03);
    },
  };
}
