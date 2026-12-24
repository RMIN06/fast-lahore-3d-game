import { audioEngine } from '../../state/audio-store';
import { useMusicStore } from '../../state/music-store';
import { usePlayerStore } from '../../state/player-store';
import { useWorldStore } from '../../state/world-store';
import {
  musicLevel,
  onMusicLevel,
  onStopMusic,
} from '../../systems/music-control';
import { isPrayerPlace } from '../../world/quiet-places';
import { beatsOf, PIECES, score } from './pieces';
import type { Note, Piece } from './pieces';

// Plays a piece with a few plain voices of the browser's own sound machine, on
// the effects channel, so the volume in the settings and the menus' quiet hold
// for it too. One piece at a time, for the phone and for the studio.

/** Notes are handed over this long before they sound (s), this often (ms). */
const AHEAD = 0.45,
  EVERY = 150;
const LEVEL = 0.2;

const hertz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

let noise: AudioBuffer | undefined;
function hiss(ctx: BaseAudioContext): AudioBuffer {
  if (noise?.sampleRate === ctx.sampleRate) return noise;
  noise = ctx.createBuffer(1, ctx.sampleRate * 0.12, ctx.sampleRate);
  const data = noise.getChannelData(0);
  let seed = 7;
  for (let i = 0; i < data.length; i += 1) {
    seed = (seed * 16_807) % 2_147_483_647;
    data[i] = seed / 1_073_741_823 - 1;
  }
  return noise;
}

function sound(
  ctx: BaseAudioContext,
  to: AudioNode,
  n: Note,
  at: number,
  seconds: number,
) {
  const g = ctx.createGain();
  g.connect(to);
  const envelope = (peak: number, attack: number, tail: number) => {
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(
      0.0001,
      at + Math.max(attack, seconds) + tail,
    );
    return at + Math.max(attack, seconds) + tail + 0.02;
  };
  const tone = (type: OscillatorType, cents = 0, times = 1) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = hertz(n.pitch) * times;
    o.detune.value = cents;
    return o;
  };
  const run = (nodes: AudioScheduledSourceNode[], end: number) => {
    for (const o of nodes) {
      o.start(at);
      o.stop(end);
    }
    nodes[0]!.onended = () => g.disconnect();
  };
  switch (n.voice) {
    case 'lead': {
      // Something between a flute and a toy piano, with a little shake.
      const end = envelope(n.loud * 0.42, 0.018, 0.16);
      const a = tone('triangle'),
        b = tone('sine', 4, 2);
      const quiet = ctx.createGain();
      quiet.gain.value = 0.22;
      const shake = ctx.createOscillator(),
        depth = ctx.createGain();
      shake.frequency.value = 5.2;
      depth.gain.setValueAtTime(0, at);
      depth.gain.linearRampToValueAtTime(seconds > 0.5 ? 9 : 0, at + 0.5);
      shake.connect(depth).connect(a.detune);
      a.connect(g);
      b.connect(quiet).connect(g);
      run([a, b, shake], end);
      return;
    }
    case 'keys': {
      const end = envelope(n.loud * 0.26, 0.006, 0.22);
      const a = tone('triangle'),
        b = tone('sine', -3, 3);
      const quiet = ctx.createGain();
      quiet.gain.value = 0.1;
      a.connect(g);
      b.connect(quiet).connect(g);
      run([a, b], end);
      return;
    }
    case 'bass': {
      const end = envelope(n.loud * 0.5, 0.012, 0.12);
      const a = tone('triangle');
      a.connect(g);
      run([a], end);
      return;
    }
    case 'pad': {
      const end = envelope(n.loud * 0.2, 0.5, 0.5);
      const low = ctx.createBiquadFilter();
      low.frequency.value = 900;
      low.connect(g);
      const a = tone('sawtooth', -6),
        b = tone('sawtooth', 6);
      a.connect(low);
      b.connect(low);
      run([a, b], end);
      return;
    }
    case 'thump': {
      const end = envelope(n.loud * 0.6, 0.004, 0.12);
      const a = ctx.createOscillator();
      a.frequency.setValueAtTime(120, at);
      a.frequency.exponentialRampToValueAtTime(48, at + 0.1);
      a.connect(g);
      run([a], end);
      return;
    }
    case 'tick': {
      const end = envelope(n.loud * 0.16, 0.002, 0.04);
      const s = ctx.createBufferSource();
      s.buffer = hiss(ctx);
      const high = ctx.createBiquadFilter();
      high.type = 'highpass';
      high.frequency.value = 6500;
      s.connect(high).connect(g);
      run([s], end);
    }
  }
}

/** Writes a whole piece onto a context at once (an offline one, to measure it). */
export function render(ctx: BaseAudioContext, to: AudioNode, p: Piece) {
  const beat = 60 / p.tempo;
  for (const n of score(p)) sound(ctx, to, n, n.at * beat, n.beats * beat);
}

type Listener = () => void;

const praying = () => {
  const [x, , z] = usePlayerStore.getState().position;
  return isPrayerPlace(useWorldStore.getState().location.spaceId, x, z);
};

class RadioPlayer {
  playing: string | undefined;
  private out?: GainNode | undefined;
  private timer: ReturnType<typeof setInterval> | undefined;
  private readonly listeners = new Set<Listener>();
  private level = 1;

  subscribe = (fn: Listener) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  private tell() {
    this.listeners.forEach((fn) => fn());
  }

  /** Begins a piece; it goes round until something else is asked for. */
  play(id: string): void {
    const piece = PIECES.find((p) => p.id === id);
    if (!piece) return;
    this.stop();
    this.playing = id;
    this.tell();
    const ctx = audioEngine.ctx,
      port = audioEngine.port('effects', false);
    if (!ctx || !port) return; // no sound in this browser: the show goes on
    const out = ctx.createGain();
    out.gain.value = LEVEL * this.level;
    out.connect(port);
    this.out = out;
    const notes = score(piece),
      beat = 60 / piece.tempo,
      length = beatsOf(piece) * beat;
    let from = ctx.currentTime + 0.12,
      next = 0;
    const fill = () => {
      if (praying()) return this.stop();
      // After a pause (hidden page) go on from now, not from the past.
      const late = ctx.currentTime - (from + notes[next]!.at * beat);
      if (late > 0.5) from += late;
      while (from + notes[next]!.at * beat < ctx.currentTime + AHEAD) {
        const n = notes[next]!;
        sound(ctx, out, n, from + n.at * beat, n.beats * beat);
        next += 1;
        if (next === notes.length) {
          next = 0;
          from += length + beat * 2;
        }
      }
    };
    this.timer = setInterval(fill, EVERY);
    fill();
  }

  /** Quieter while somebody speaks. */
  duck(level: number): void {
    this.level = level;
    const { ctx } = audioEngine;
    if (this.out && ctx)
      this.out.gain.setTargetAtTime(LEVEL * level, ctx.currentTime, 0.15);
  }

  stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    const { out } = this;
    this.out = undefined;
    const { ctx } = audioEngine;
    if (out && ctx) {
      out.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
      setTimeout(() => out.disconnect(), 700);
    }
    if (this.playing === undefined) return;
    this.playing = undefined;
    this.tell();
  }
}

export const radio = new RadioPlayer();

// Never over the Quran, a prayer or the phone's own music, and off at the title.
onMusicLevel(() => {
  if (musicLevel() === 0) radio.stop();
});
onStopMusic(() => radio.stop());
useMusicStore.subscribe((s, was) => {
  if (s.on && !was.on) radio.stop();
});
