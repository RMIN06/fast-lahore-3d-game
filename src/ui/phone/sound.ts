import { audioEngine } from '../../state/audio-store';
import type { SoundId } from '../../systems/audio-events';

// Small sounds of the phone's games and camera, made on the spot: clicks,
// thuds, crunches. No notes (owner's rule, docs/DECISIONS.md). They go through
// the interface volume of the settings, like every phone sound.

interface Puff {
  /** Seconds from now, length, loudness 0..1. */
  at?: number;
  length?: number;
  gain?: number;
  /** Slides to this pitch. */
  to?: number;
}
const desk = () => {
  const { ctx } = audioEngine;
  const out = audioEngine.port('ui', false);
  return ctx?.state === 'running' && out ? { ctx, out } : undefined;
};

/** A sound of the library, for what went well or badly. */
export const cue = (id: SoundId, delay = 0, gain = 0.8): void =>
  void audioEngine.play(id, { bus: 'ui', vital: true, delay, gain });

/** Something soft and heavy is put down: always the same dull thud. */
export function thud({ at = 0, gain = 0.15 }: Puff = {}): void {
  const d = desk();
  if (!d) return;
  const t = d.ctx.currentTime + at;
  const osc = d.ctx.createOscillator(),
    amp = d.ctx.createGain();
  osc.frequency.setValueAtTime(150, t);
  osc.frequency.exponentialRampToValueAtTime(75, t + 0.08);
  amp.gain.setValueAtTime(0, t);
  amp.gain.linearRampToValueAtTime(gain, t + 0.004);
  amp.gain.exponentialRampToValueAtTime(0.0004, t + 0.1);
  osc.connect(amp).connect(d.out);
  osc.onended = () => amp.disconnect();
  osc.start(t);
  osc.stop(t + 0.12);
}

let hiss: AudioBuffer | undefined;
/** A short burst of noise round `pitch`: clicks, thuds, a bat, a crowd. */
export function noise(
  pitch: number,
  { at = 0, length = 0.08, gain = 0.15, to }: Puff = {},
  sharp = 1,
): void {
  const d = desk();
  if (!d) return;
  if (!hiss || hiss.sampleRate !== d.ctx.sampleRate) {
    hiss = d.ctx.createBuffer(1, d.ctx.sampleRate, d.ctx.sampleRate);
    const data = hiss.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  }
  const t = d.ctx.currentTime + at;
  const source = d.ctx.createBufferSource(),
    band = d.ctx.createBiquadFilter(),
    amp = d.ctx.createGain();
  source.buffer = hiss;
  source.loop = true;
  band.type = 'bandpass';
  band.Q.value = sharp;
  band.frequency.setValueAtTime(pitch, t);
  if (to) band.frequency.exponentialRampToValueAtTime(to, t + length);
  amp.gain.setValueAtTime(0, t);
  amp.gain.linearRampToValueAtTime(gain, t + 0.004);
  amp.gain.exponentialRampToValueAtTime(0.0004, t + length);
  source.connect(band).connect(amp).connect(d.out);
  source.onended = () => amp.disconnect();
  source.start(t, Math.random() * 0.5);
  source.stop(t + length + 0.02);
}

/** The camera's shutter. */
export function snap(): void {
  noise(3200, { length: 0.035, gain: 0.35 });
  noise(1800, { at: 0.075, length: 0.05, gain: 0.3 });
}
