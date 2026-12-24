import { audioEngine } from '../state/audio-store';
import { noise } from '../ui/phone/sound';

// The countdown is a dry click, the laughing a few voices: short "ha" sounds
// made from breath and a throat with two vowels. No notes, no tune.

export const tick = (left: number): void =>
  noise(left === 1 ? 2600 : 2000, { length: 0.03, gain: 0.3 }, 3);

let breath: AudioBuffer | undefined;
function breathOf(ctx: BaseAudioContext): AudioBuffer {
  if (breath?.sampleRate === ctx.sampleRate) return breath;
  breath = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = breath.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return breath;
}

/** Vowel "a": the two loudest places of the mouth (Hz). */
const MOUTH = { male: [720, 1180], female: [900, 1420] } as const;
const THROAT = { male: 150, female: 265 } as const;

/** Somebody laughs; `side` from -1 (left) to 1, `chance` 0..1 makes each one different. */
export function laugh(
  body: 'male' | 'female',
  side: number,
  chance: number,
  wait = 0,
): void {
  const { ctx } = audioEngine;
  const out = audioEngine.port('effects', true);
  if (ctx?.state !== 'running' || !out) return;
  const pan = ctx.createStereoPanner(),
    all = ctx.createGain();
  pan.pan.value = Math.max(-1, Math.min(1, side)) * 0.6;
  all.gain.value = 0.16;
  all.connect(pan).connect(out);
  const times = 4 + Math.floor(chance * 4);
  let t = ctx.currentTime + 0.02 + wait;
  for (let i = 0; i < times; i += 1) {
    const strong = 1 - (i / times) * 0.65;
    const long = 0.09 + 0.03 * ((chance * 7 + i * 0.37) % 1);
    // Every "ha" falls, and each begins a little lower than the one before.
    const pitch = THROAT[body] * (0.9 + chance * 0.3) * (1.35 - i * 0.07);
    const voice = ctx.createOscillator(),
      air = ctx.createBufferSource(),
      puff = ctx.createGain(),
      open = ctx.createGain();
    voice.type = 'sawtooth';
    voice.frequency.setValueAtTime(pitch * 1.12, t);
    voice.frequency.exponentialRampToValueAtTime(pitch * 0.74, t + long);
    air.buffer = breathOf(ctx);
    puff.gain.setValueAtTime(0.9, t);
    puff.gain.exponentialRampToValueAtTime(0.12, t + long);
    open.gain.setValueAtTime(0.0001, t);
    open.gain.linearRampToValueAtTime(strong, t + 0.022);
    open.gain.exponentialRampToValueAtTime(0.0008, t + long + 0.05);
    for (const [k, f] of MOUTH[body].entries()) {
      const vowel = ctx.createBiquadFilter();
      vowel.type = 'bandpass';
      vowel.frequency.value = f * (0.95 + chance * 0.1);
      vowel.Q.value = 5 + k * 2;
      voice.connect(vowel);
      air.connect(puff).connect(vowel);
      vowel.connect(open);
    }
    open.connect(all);
    voice.start(t);
    voice.stop(t + long + 0.07);
    air.start(t, chance * 0.7);
    air.stop(t + long + 0.07);
    t += long + 0.065 + 0.02 * ((chance * 5 + i * 0.61) % 1);
  }
  window.setTimeout(() => pan.disconnect(), (t - ctx.currentTime + 0.4) * 1000);
}
