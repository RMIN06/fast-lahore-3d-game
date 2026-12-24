import { compose, lengthOf } from '../systems/lofi';
import type { Note, Track } from '../systems/lofi';
import { rng } from '../systems/npc';

// Plays the pieces of src/systems/lofi.ts. A piece is worked out once, off the
// main thread (OfflineAudioContext), as a loop without a seam: what still rings
// at the end is laid over the beginning. Only the current piece is kept.

const RATE = 24_000,
  TAIL = 3;
const hertz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

function voice(
  ctx: BaseAudioContext,
  hiss: AudioBuffer,
  outs: { dry: AudioNode; wet: AudioNode },
  n: Note,
  lead: Track['lead'],
): void {
  const { at } = n;
  const amp = ctx.createGain();
  const osc = (
    type: OscillatorType,
    pitch: number,
    gain: number,
    end: number,
    to: AudioNode = amp,
  ) => {
    const o = ctx.createOscillator(),
      g = ctx.createGain();
    o.type = type;
    o.frequency.value = pitch;
    g.gain.value = gain;
    o.connect(g).connect(to);
    o.start(at);
    o.stop(end);
    return { o, g };
  };
  const shape = (peak: number, rise: number, fall: number) => {
    amp.gain.setValueAtTime(0.0001, at);
    amp.gain.linearRampToValueAtTime(peak, at + rise);
    amp.gain.exponentialRampToValueAtTime(0.0006, at + rise + fall);
    return at + rise + fall + 0.02;
  };
  const noise = (kind: BiquadFilterType, pitch: number, q: number) => {
    const s = ctx.createBufferSource(),
      f = ctx.createBiquadFilter();
    s.buffer = hiss;
    s.loop = true;
    f.type = kind;
    f.frequency.value = pitch;
    f.Q.value = q;
    s.connect(f).connect(amp);
    return s;
  };
  const f = hertz(n.pitch);
  switch (n.voice) {
    case 'keys': {
      const end = shape(0.11 * n.force, 0.012, n.length + 0.9);
      osc('sine', f, 1, end);
      osc('triangle', f * 1.003, 0.35, end);
      // The little hammer of an electric piano.
      const { g } = osc('sine', f * 3, 0.25 * n.force, end);
      g.gain.setTargetAtTime(0, at + 0.01, 0.12);
      amp.connect(outs.dry);
      amp.connect(outs.wet);
      return;
    }
    case 'bass': {
      const end = shape(0.32 * n.force, 0.015, n.length + 0.15);
      osc('sine', f, 1, end);
      osc('triangle', f, 0.22, end);
      amp.connect(outs.dry);
      return;
    }
    case 'lead': {
      if (lead === 'flute') {
        const end = shape(0.075 * n.force, 0.07, n.length + 0.5);
        const { o } = osc('triangle', f, 1, end);
        const shake = ctx.createOscillator(),
          depth = ctx.createGain();
        shake.frequency.value = 4.6;
        depth.gain.value = f * 0.006;
        shake.connect(depth).connect(o.frequency);
        shake.start(at + 0.12);
        shake.stop(end);
        osc('sine', f * 2, 0.12, end);
      } else if (lead === 'pluck') {
        const end = shape(0.12 * n.force, 0.004, 0.55 + n.length * 0.4);
        const { g } = osc('sawtooth', f, 0.28, end);
        g.gain.setTargetAtTime(0.02, at + 0.004, 0.05);
        osc('triangle', f, 0.9, end);
        osc('sine', f * 2.004, 0.2, end);
      } else {
        const end = shape(0.085 * n.force, 0.005, 0.8 + n.length * 0.5);
        osc('sine', f, 1, end);
        const { g } = osc('sine', f * 4.01, 0.3, end);
        g.gain.setTargetAtTime(0, at + 0.005, 0.07);
      }
      amp.connect(outs.dry);
      amp.connect(outs.wet);
      return;
    }
    case 'kick': {
      const end = shape(0.5 * n.force, 0.003, 0.22);
      const { o } = osc('sine', 128, 1, end);
      o.frequency.exponentialRampToValueAtTime(44, at + 0.09);
      amp.connect(outs.dry);
      return;
    }
    case 'hand': {
      // A palm on skin: the low one bends upwards, the high one rings.
      const low = n.pitch < 50;
      const end = shape(
        (low ? 0.42 : 0.17) * n.force,
        0.003,
        low ? 0.32 : 0.16,
      );
      const { o } = osc('sine', f * (low ? 1 : 1.04), 1, end);
      o.frequency.exponentialRampToValueAtTime(f * (low ? 1.28 : 1), at + 0.14);
      osc('sine', f * 2.4, low ? 0.08 : 0.3, end);
      const s = noise('bandpass', low ? 500 : 1900, 1);
      s.start(at, 0.3);
      s.stop(at + 0.03);
      amp.connect(outs.dry);
      amp.connect(outs.wet);
      return;
    }
    case 'snare': {
      const end = shape(0.2 * n.force, 0.002, 0.15);
      const s = noise('bandpass', 1700, 0.6);
      s.start(at, 0.1);
      s.stop(end);
      osc('triangle', 185, 0.5, at + 0.07);
      amp.connect(outs.dry);
      amp.connect(outs.wet);
      return;
    }
    case 'hat': {
      const end = shape(0.07 * n.force, 0.002, 0.045);
      const s = noise('highpass', 7200, 0.5);
      s.start(at, 0.5);
      s.stop(end);
      amp.connect(outs.dry);
    }
  }
}

/** The finished loop of a piece. */
export async function render(track: Track): Promise<AudioBuffer> {
  const long = lengthOf(track),
    frames = Math.round(long * RATE);
  const ctx = new OfflineAudioContext(2, frames + TAIL * RATE, RATE);
  const r = rng(track.seed);
  const hiss = ctx.createBuffer(1, RATE, RATE);
  const data = hiss.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = r() * 2 - 1;

  // Old tape: nothing sharp on top, a slow wobble, a small dark room.
  const tape = ctx.createBiquadFilter();
  tape.type = 'lowpass';
  tape.frequency.value = 5200;
  tape.Q.value = 0.3;
  const glue = ctx.createDynamicsCompressor();
  glue.threshold.value = -20;
  glue.ratio.value = 3;
  glue.attack.value = 0.01;
  glue.release.value = 0.18;
  tape.connect(glue).connect(ctx.destination);
  const dry = ctx.createGain();
  dry.connect(tape);
  const wet = ctx.createGain();
  wet.gain.value = 0.34;
  for (const [side, time] of [
    [-0.7, 0.029],
    [0.7, 0.041],
  ] as const) {
    const delay = ctx.createDelay(0.2),
      back = ctx.createGain(),
      dark = ctx.createBiquadFilter(),
      pan = ctx.createStereoPanner();
    delay.delayTime.value = time * 2.6;
    back.gain.value = 0.42;
    dark.type = 'lowpass';
    dark.frequency.value = 1900;
    pan.pan.value = side;
    wet.connect(delay).connect(dark).connect(back).connect(delay);
    dark.connect(pan).connect(tape);
  }
  for (const n of compose(track)) voice(ctx, hiss, { dry, wet }, n, track.lead);
  const done = await ctx.startRendering();

  const loop = new AudioBuffer({
    numberOfChannels: 2,
    length: frames,
    sampleRate: RATE,
  });
  let most = 0;
  for (let c = 0; c < 2; c += 1) {
    const from = done.getChannelData(c),
      to = loop.getChannelData(c);
    to.set(from.subarray(0, frames));
    for (let i = frames; i < from.length; i += 1) to[i - frames]! += from[i]!;
    for (const v of to) most = Math.max(most, Math.abs(v));
  }
  // The same loudness for every piece, and the soft crackle of a record.
  const gain = most ? 0.72 / most : 1;
  for (let c = 0; c < 2; c += 1) {
    const to = loop.getChannelData(c);
    for (let i = 0; i < frames; i += 1) to[i]! *= gain;
    for (let k = 0; k < long * 5; k += 1) {
      const at = Math.floor(r() * (frames - 40)),
        loud = 0.004 + 0.02 * r() ** 4;
      for (let i = 0; i < 24; i += 1)
        to[at + i]! += (r() * 2 - 1) * loud * (1 - i / 24);
    }
  }
  return loop;
}

/** One loop on the game's own sound desk. */
export class MusicPlayer {
  private loop: { id: string; buffer: AudioBuffer } | undefined;
  private source: AudioBufferSourceNode | undefined;
  private amp: GainNode | undefined;
  /** Where the piece is (s), and when that was. */
  private offset = 0;
  private since = 0;
  private turn = 0;

  constructor(
    private readonly desk: () =>
      { ctx: AudioContext; out: AudioNode } | undefined,
  ) {}

  get playing(): boolean {
    return Boolean(this.source);
  }
  /** Seconds into the piece. */
  position(): number {
    const d = this.desk();
    const long = this.loop?.buffer.duration;
    if (!long) return 0;
    const more = this.source && d ? d.ctx.currentTime - this.since : 0;
    return (this.offset + more) % long;
  }

  /** Starts, or goes on with, a piece. False when sound is not running. */
  async play(track: Track, volume: number): Promise<boolean> {
    const other = this.loop?.id !== track.id;
    // Before the turn is taken: `halt` calls off whatever is on its way.
    if (other) this.halt(0.15);
    const turn = (this.turn += 1);
    if (other) {
      this.offset = 0;
      const buffer = await render(track);
      if (turn !== this.turn) return false; // something else was chosen
      this.loop = { id: track.id, buffer };
    }
    if (!this.loop) return false;
    const d = this.desk();
    if (!d) return false;
    if (this.source) {
      this.volume(volume);
      return true;
    }
    const amp = d.ctx.createGain(),
      source = d.ctx.createBufferSource();
    source.buffer = this.loop.buffer;
    source.loop = true;
    amp.gain.value = 0;
    amp.gain.setTargetAtTime(volume, d.ctx.currentTime, 0.25);
    source.connect(amp).connect(d.out);
    source.start(0, this.offset);
    this.since = d.ctx.currentTime;
    this.source = source;
    this.amp = amp;
    return true;
  }
  /** Fades to a new loudness. */
  volume(volume: number, time = 0.25): void {
    const d = this.desk();
    if (d) this.amp?.gain.setTargetAtTime(volume, d.ctx.currentTime, time);
  }
  /** Silent, but remembers the place. */
  halt(fade = 0.3): void {
    this.turn += 1;
    const { source, amp } = this;
    if (!source || !amp) return;
    this.offset = this.position();
    this.source = this.amp = undefined;
    const now = amp.context.currentTime;
    amp.gain.cancelScheduledValues(now);
    amp.gain.setTargetAtTime(0, now, fade / 3);
    source.onended = () => amp.disconnect();
    source.stop(now + fade * 1.6);
  }
  /** Off; the piece is forgotten. */
  dispose(): void {
    this.halt();
    this.loop = undefined;
    this.offset = 0;
  }
}
