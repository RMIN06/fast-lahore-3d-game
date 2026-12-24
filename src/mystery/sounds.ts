import { audioEngine } from '../state/audio-store';
import { useAppStore } from '../state/app-store';
import { usePlayerStore } from '../state/player-store';
import { DEFAULT_MIX } from '../systems/save';

// The mystery's own small sounds, made on the spot from hums and noise. No
// notes: only things, clicks and a duff (owner's rule, docs/DECISIONS.md). They use the game's audio context and its volume settings.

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
export interface Sound {
  notes?: Note[];
  puffs?: Puff[];
  /** Strokes on a duff (when, how loud); left out where people pray. */
  duff?: [at: number, gain: number][];
}

/** An open stroke on a plain duff: the skin, and the hand on it. */
const duffNotes = (at: number, gain: number): Note[] => [
  { f: 101, to: 94, at, long: 0.5, gain },
  { f: 150, at, long: 0.24, gain: gain * 0.45 },
  { f: 201, at, long: 0.15, gain: gain * 0.25 },
];
const hand = (at: number, gain: number): Puff => ({
  f: 700,
  q: 0.7,
  at,
  long: 0.05,
  gain,
});

export const SOUNDS = {
  /** The phone shakes in the pocket. */
  buzz: {
    notes: [
      { f: 158, at: 0, long: 0.11, gain: 0.3, type: 'square' },
      { f: 158, at: 0.15, long: 0.11, gain: 0.3, type: 'square' },
    ],
  },
  /** Something small shines close by. */
  glint: {
    puffs: [
      { f: 6200, q: 6, at: 0, long: 0.05, gain: 0.16 },
      { f: 7400, q: 6, at: 0.07, long: 0.09, gain: 0.12 },
    ],
  },
  found: {
    puffs: [{ f: 3200, q: 0.8, at: 0, long: 0.22, gain: 0.25 }],
    duff: [
      [0.16, 0.6],
      [0.46, 0.8],
    ],
  },
  item: {
    puffs: [
      { f: 2400, q: 1.5, at: 0, long: 0.04, gain: 0.5 },
      { f: 2400, q: 1.5, at: 0.12, long: 0.04, gain: 0.6 },
    ],
    duff: [[0.24, 0.8]],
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
    notes: [{ f: 1250, to: 1700, at: 0, long: 0.05, gain: 0.3 }],
    puffs: [
      { f: 2600, q: 2, at: 0, long: 0.05, gain: 0.7 },
      { f: 420, q: 5, at: 0.12, long: 0.5, gain: 0.35 },
    ],
    duff: [
      [0.7, 0.6],
      [1.0, 0.85],
    ],
  },
  wrong: {
    notes: [
      { f: 120, to: 84, at: 0, long: 0.12, gain: 0.6 },
      { f: 120, to: 84, at: 0.24, long: 0.12, gain: 0.45 },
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
  const sound: Sound = SOUNDS[id];
  const strokes = audioEngine.quiet() ? [] : (sound.duff ?? []);
  const notes = [
    ...(sound.notes ?? []),
    ...strokes.flatMap(([t, loud]) => duffNotes(t, loud)),
  ];
  const puffs = [
    ...(sound.puffs ?? []),
    ...strokes.map(([t, loud]) => hand(t, 0.6 * loud)),
  ];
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
