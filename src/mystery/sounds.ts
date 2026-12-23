import { audioEngine } from '../state/audio-store';
import { useAppStore } from '../state/app-store';
import { usePlayerStore } from '../state/player-store';
import { DEFAULT_MIX } from '../systems/save';

// The mystery's own small sounds, made from tones and noise when they are
// needed. They use the game's audio context and its volume settings.

type Note = {
  /** Hz, and where it slides to. */
  f: number;
  to?: number;
  /** Start and length in seconds. */
  at: number;
  long: number;
  gain: number;
  type?: OscillatorType;
};
/** A puff of noise through a band: knocks, paper, purring. */
type Puff = { f: number; q: number; at: number; long: number; gain: number };
interface Sound {
  notes?: Note[];
  puffs?: Puff[];
}

const bell = (f: number, at: number, gain = 0.5): Note[] => [
  { f, at, long: 1.3, gain },
  { f: f * 2.76, at, long: 0.5, gain: gain * 0.28 },
  { f: f * 5.4, at, long: 0.2, gain: gain * 0.12 },
];

const SOUNDS = {
  /** The phone shakes in the pocket. */
  buzz: {
    notes: [
      { f: 158, at: 0, long: 0.11, gain: 0.3, type: 'square' },
      { f: 158, at: 0.15, long: 0.11, gain: 0.3, type: 'square' },
    ],
  },
  /** Something small shines close by. */
  glint: {
    notes: [
      { f: 2637, at: 0, long: 0.7, gain: 0.07 },
      { f: 3951, at: 0.09, long: 0.9, gain: 0.05 },
    ],
  },
  found: {
    notes: [
      ...bell(587, 0, 0.3),
      ...bell(880, 0.13, 0.3),
      ...bell(1175, 0.28, 0.34),
    ],
    puffs: [{ f: 3200, q: 0.8, at: 0, long: 0.22, gain: 0.25 }],
  },
  item: {
    notes: [
      ...bell(784, 0, 0.26),
      ...bell(988, 0.1, 0.26),
      ...bell(1319, 0.2, 0.3),
      ...bell(1568, 0.34, 0.26),
    ],
  },
  knock: {
    notes: [{ f: 190, to: 120, at: 0, long: 0.09, gain: 0.7 }],
    puffs: [{ f: 900, q: 1.2, at: 0, long: 0.05, gain: 0.7 }],
  },
  hollow: {
    notes: [
      { f: 128, to: 92, at: 0, long: 0.3, gain: 0.8 },
      { f: 331, at: 0, long: 0.16, gain: 0.2 },
    ],
    puffs: [{ f: 520, q: 1.5, at: 0, long: 0.09, gain: 0.7 }],
  },
  /** A number wheel falls into its next tooth. */
  wheel: {
    notes: [{ f: 1900, to: 1500, at: 0, long: 0.03, gain: 0.22 }],
    puffs: [{ f: 4200, q: 2, at: 0, long: 0.02, gain: 0.5 }],
  },
  locked: {
    notes: [
      { f: 240, to: 170, at: 0, long: 0.1, gain: 0.35, type: 'triangle' },
    ],
    puffs: [
      { f: 1500, q: 2, at: 0, long: 0.05, gain: 0.6 },
      { f: 1300, q: 2, at: 0.11, long: 0.05, gain: 0.5 },
    ],
  },
  open: {
    notes: [
      { f: 1250, to: 1700, at: 0, long: 0.05, gain: 0.3 },
      ...bell(392, 0.5, 0.24),
      ...bell(494, 0.66, 0.24),
      ...bell(587, 0.82, 0.24),
      ...bell(784, 1.0, 0.3),
      ...bell(1175, 1.25, 0.2),
    ],
    puffs: [
      { f: 2600, q: 2, at: 0, long: 0.05, gain: 0.7 },
      { f: 420, q: 5, at: 0.12, long: 0.5, gain: 0.35 },
    ],
  },
  wrong: {
    notes: [
      { f: 330, at: 0, long: 0.22, gain: 0.25, type: 'triangle' },
      { f: 262, at: 0.2, long: 0.4, gain: 0.25, type: 'triangle' },
    ],
  },
  /** A pencil on paper. */
  write: {
    puffs: [
      { f: 5200, q: 1.4, at: 0, long: 0.09, gain: 0.3 },
      { f: 4600, q: 1.4, at: 0.12, long: 0.07, gain: 0.26 },
      { f: 5600, q: 1.4, at: 0.22, long: 0.12, gain: 0.3 },
    ],
  },
  mew: {
    notes: [
      { f: 620, to: 930, at: 0, long: 0.16, gain: 0.16, type: 'triangle' },
      { f: 930, to: 560, at: 0.15, long: 0.3, gain: 0.18, type: 'triangle' },
    ],
  },
  purr: {
    puffs: Array.from({ length: 34 }, (_, i) => ({
      f: i % 12 < 6 ? 150 : 210,
      q: 1.1,
      at: i * 0.047,
      long: 0.04,
      gain: 0.75 * Math.sin((Math.PI * (i + 1)) / 35),
    })),
  },
  shutter: {
    puffs: [
      { f: 3000, q: 1, at: 0, long: 0.03, gain: 0.6 },
      { f: 2100, q: 1, at: 0.08, long: 0.04, gain: 0.5 },
    ],
  },
} as const satisfies Record<string, Sound>;
export type ChimeId = keyof typeof SOUNDS;

let noise: AudioBuffer | undefined;
const noiseOf = (ctx: BaseAudioContext) => {
  if (noise?.sampleRate !== ctx.sampleRate) {
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  }
  return noise;
};

/** Beyond this nothing is heard (m). */
const REACH = 16;

/** Plays one of the mystery's sounds, at a place in the world or in the ear. */
export function chime(
  id: ChimeId,
  at?: readonly [number, number, number],
): void {
  const { ctx } = audioEngine;
  if (ctx?.state !== 'running') return;
  const { settings } = useAppStore.getState();
  let gain = settings.volume * (settings.audio ?? DEFAULT_MIX).effects * 0.55,
    pan = 0;
  if (at) {
    const { position, yaw } = usePlayerStore.getState();
    const dx = at[0] - position[0],
      dz = at[2] - position[2],
      far = Math.hypot(dx, dz);
    if (far > REACH) return;
    gain *= (1 - far / REACH) ** 1.6;
    if (far > 0.5)
      pan = ((dx * Math.cos(yaw) - dz * Math.sin(yaw)) / far) * 0.7;
  }
  if (gain < 0.002) return;
  const out = ctx.createGain();
  out.gain.value = gain;
  const side = ctx.createStereoPanner();
  side.pan.value = pan;
  out.connect(side).connect(ctx.destination);
  const start = ctx.currentTime + 0.01;
  const { notes = [], puffs = [] } = SOUNDS[id] as Sound;
  let end = 0;
  const envelope = (t: number, long: number, level: number) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(level, t + Math.min(0.008, long / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, t + long);
    g.connect(out);
    end = Math.max(end, t + long - start);
    return g;
  };
  for (const n of notes) {
    const o = ctx.createOscillator(),
      t = start + n.at;
    o.type = n.type ?? 'sine';
    o.frequency.setValueAtTime(n.f, t);
    if (n.to) o.frequency.exponentialRampToValueAtTime(n.to, t + n.long);
    o.connect(envelope(t, n.long, n.gain));
    o.start(t);
    o.stop(t + n.long + 0.02);
  }
  for (const p of puffs) {
    const s = ctx.createBufferSource(),
      band = ctx.createBiquadFilter(),
      t = start + p.at;
    s.buffer = noiseOf(ctx);
    band.type = 'bandpass';
    band.frequency.value = p.f;
    band.Q.value = p.q;
    s.connect(band).connect(envelope(t, p.long, p.gain));
    s.start(t, Math.random() * 0.8);
    s.stop(t + p.long + 0.02);
  }
  window.setTimeout(() => side.disconnect(), (end + 0.3) * 1000);
}
