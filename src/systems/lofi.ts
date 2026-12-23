import { rng } from './npc';

// The phone's music: small pieces written down as chords, a groove and a
// melody that is worked out from a seed. Original, made for this game. Pure:
// it gives a list of notes; src/world/music-player.ts turns them into sound.

export interface Track {
  id: string;
  title: string;
  about: string;
  bpm: number;
  /** MIDI number of the key note. */
  root: number;
  /** One chord per bar: semitones over the root, lowest first. */
  chords: readonly (readonly number[])[];
  /** Notes the melody may use (semitones over the root). */
  scale: readonly number[];
  /** 0 straight … 0.3 lazy. */
  swing: number;
  /** Sixteenths of a bar with kick, snare and hat ("x" strong, "o" soft). */
  kick: string;
  snare: string;
  hat: string;
  drums: 'kit' | 'hand' | 'none';
  lead: 'bell' | 'pluck' | 'flute';
  seed: number;
  /** Two colours for its cover. */
  cover: readonly [string, string];
}

export const TRACKS: readonly Track[] = [
  {
    id: 'chai-at-four',
    title: 'Chai at Four',
    about: 'Warm keys, slow drums',
    bpm: 74,
    root: 53,
    chords: [
      [0, 4, 7, 11, 14],
      [-3, 4, 7, 12, 16],
      [2, 5, 9, 12, 16],
      [-5, 5, 9, 11, 16],
    ],
    scale: [0, 2, 4, 7, 9],
    swing: 0.2,
    kick: 'x.....o.x.o.....',
    snare: '....x.......x..o',
    hat: 'x.o.x.o.x.o.x.oo',
    drums: 'kit',
    lead: 'bell',
    seed: 11,
    cover: ['#f0a04a', '#a3432f'],
  },
  {
    id: 'back-bench',
    title: 'Back Bench',
    about: 'Sleepy groove for long lectures',
    bpm: 82,
    root: 50,
    chords: [
      [0, 3, 7, 10, 14],
      [5, 9, 12, 15, 19],
      [-2, 5, 8, 12, 15],
      [3, 7, 10, 14, 17],
    ],
    scale: [0, 3, 5, 7, 10],
    swing: 0.26,
    kick: 'x..o....x.x.....',
    snare: '....x..o....x...',
    hat: 'x.xox.x.x.xox.x.',
    drums: 'kit',
    lead: 'pluck',
    seed: 23,
    cover: ['#4663d2', '#2a1a55'],
  },
  {
    id: 'fog-at-eight',
    title: 'Fog at Eight',
    about: 'Hardly any drums, much air',
    bpm: 62,
    root: 56,
    chords: [
      [0, 7, 11, 14, 16],
      [-4, 3, 7, 10, 14],
      [-7, 5, 9, 12, 16],
      [-5, 2, 7, 12, 14],
    ],
    scale: [0, 2, 4, 7, 11],
    swing: 0.1,
    kick: 'x...............',
    snare: '............o...',
    hat: '....o.......o...',
    drums: 'none',
    lead: 'flute',
    seed: 37,
    cover: ['#b8cbd6', '#4a6a80'],
  },
  {
    id: 'bulbs-on-the-street',
    title: 'Bulbs on the Street',
    about: 'Hand drums and a plucked string',
    bpm: 88,
    root: 52,
    chords: [
      [0, 7, 12, 14, 19],
      [-2, 5, 10, 14, 17],
      [-4, 3, 8, 12, 15],
      [-2, 5, 10, 12, 17],
    ],
    scale: [0, 2, 3, 7, 8],
    swing: 0.12,
    kick: 'x..x..x...x.x...',
    snare: '..o.x..o.o..x.o.',
    hat: 'o.o.o.o.o.o.o.o.',
    drums: 'hand',
    lead: 'pluck',
    seed: 41,
    cover: ['#ffcf6b', '#7a2f5e'],
  },
  {
    id: 'last-assignment',
    title: 'Last Assignment',
    about: 'Two in the morning, nearly done',
    bpm: 70,
    root: 48,
    chords: [
      [0, 3, 7, 10, 14],
      [-4, 3, 8, 12, 15],
      [-9, 3, 7, 10, 15],
      [-2, 2, 5, 10, 14],
    ],
    scale: [0, 2, 3, 7, 10],
    swing: 0.22,
    kick: 'x......xo.......',
    snare: '....x.......x...',
    hat: 'x.o.x.o.x.o.x.o.',
    drums: 'kit',
    lead: 'bell',
    seed: 59,
    cover: ['#3b2f7a', '#0f1030'],
  },
];

export type Voice =
  'keys' | 'bass' | 'lead' | 'kick' | 'snare' | 'hat' | 'hand';
export interface Note {
  voice: Voice;
  /** Seconds from the start. */
  at: number;
  length: number;
  /** MIDI number; for drums how it is tuned. */
  pitch: number;
  /** 0..1. */
  force: number;
}
/** Four rounds of four bars: bare, with melody, with more, and a rest. */
export const BARS = 16;
export const lengthOf = (t: Pick<Track, 'bpm'>): number =>
  (BARS * 4 * 60) / t.bpm;

/** The whole piece as notes. The same track always gives the same piece. */
export function compose(t: Track): Note[] {
  const r = rng(t.seed * 7919);
  const beat = 60 / t.bpm,
    bar = beat * 4,
    step = beat / 4;
  const notes: Note[] = [];
  /** A sixteenth, with the lazy off-beats of the groove. */
  const when = (b: number, s: number) =>
    b * bar + s * step + (s % 2 ? t.swing * step : 0);

  // A melody of two bars that comes back changed a little.
  const motif: { s: number; degree: number; long: number }[] = [];
  let degree = 2 + Math.floor(r() * 3);
  for (let s = 2; s < 30; s += 2 + Math.floor(r() * 3)) {
    if (r() < 0.24) continue;
    degree = Math.max(0, Math.min(9, degree + Math.floor(r() * 5) - 2));
    motif.push({ s, degree, long: 1 + Math.floor(r() * 4) });
  }
  const tone = (d: number) =>
    t.scale[d % t.scale.length]! + 12 * Math.floor(d / t.scale.length);

  for (let b = 0; b < BARS; b += 1) {
    const round = Math.floor(b / 4);
    const chord = t.chords[b % t.chords.length]!;
    const [low, ...rest] = chord;
    // Keys: rolled a little, struck again softly in the second half.
    for (const [s, force] of [
      [0, 0.72],
      [round % 2 ? 10 : 7, 0.4],
    ] as const)
      rest.forEach((n, i) =>
        notes.push({
          voice: 'keys',
          at: when(b, s) + i * 0.016 + r() * 0.008,
          length: s ? bar * 0.4 : bar * 0.62,
          pitch: t.root + n,
          force: force * (0.85 + r() * 0.15),
        }),
      );
    for (const [s, up, force] of [
      [0, 0, 0.9],
      [round === 3 ? 12 : 8, r() < 0.4 ? 7 : 0, 0.6],
      [14, r() < 0.5 ? 12 : 0, r() < 0.45 ? 0.4 : 0],
    ] as const)
      if (force)
        notes.push({
          voice: 'bass',
          at: when(b, s),
          length: beat * (s === 14 ? 0.45 : 1.5),
          pitch: t.root - 12 + low! + up,
          force,
        });

    // Drums rest at the very beginning, so that the start is a start.
    const quiet = t.drums === 'none' ? 0.55 : b === 0 ? 0 : 1;
    const hit = (voice: Voice, pattern: string, pitch: number, gain: number) =>
      [...pattern].forEach((c, s) => {
        if (c === '.' || !quiet) return;
        notes.push({
          voice,
          at: when(b, s) + r() * 0.006,
          length: 0.2,
          pitch,
          force: gain * quiet * (c === 'x' ? 1 : 0.45) * (0.88 + r() * 0.12),
        });
      });
    if (t.drums === 'hand') {
      hit('hand', t.kick, 41, 0.95);
      hit('hand', t.snare, 62, 0.6);
      hit('hat', t.hat, 0, 0.35);
    } else {
      hit('kick', t.kick, 36, 0.95);
      hit('snare', t.snare, 50, 0.65);
      hit('hat', t.hat, 0, 0.5);
    }

    // The melody waits in the first round and thins out in the last.
    if (b % 2 || !round) continue;
    for (const m of motif) {
      if (round === 3 && r() < 0.4) continue;
      const turn = round === 2 && r() < 0.3 ? 1 : 0;
      notes.push({
        voice: 'lead',
        at: when(b + Math.floor(m.s / 16), m.s % 16) + r() * 0.012,
        length: m.long * step * 1.6,
        pitch: t.root + 12 + tone(m.degree + turn),
        force: 0.55 + r() * 0.3,
      });
    }
  }
  return notes.sort((a, b) => a.at - b.at);
}
