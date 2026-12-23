import { hash, rng } from '../../systems/npc';

// Original little pieces for the campus radio. Nothing is recorded: chords, a
// pulse and rules for a tune, and `score` writes the notes. The same piece
// always comes out the same. Pure logic; player.ts makes it sound.

export type Voice = 'lead' | 'keys' | 'bass' | 'pad' | 'tick' | 'thump';
export interface Note {
  /** Beats from the start. */
  at: number;
  /** MIDI number; without meaning for tick and thump. */
  pitch: number;
  beats: number;
  /** 0..1 */
  loud: number;
  voice: Voice;
}

export interface Piece {
  id: string;
  title: string;
  /** Beats in a minute, and in a bar. */
  tempo: number;
  meter: 3 | 4;
  /** The later half of each beat comes a little late: 0 even, 0.33 swung. */
  swing: number;
  /** Lowest note of the key (MIDI) and its steps. */
  key: number;
  scale: readonly number[];
  /** Chords by step of the scale, one for each bar: verse and answer. */
  verse: readonly number[];
  answer: readonly number[];
  /** Half beats of a bar on which the tune may move, with how likely. */
  rhythm: readonly number[];
  /** How the chords are played. */
  hand: 'broken' | 'offbeat' | 'slow' | 'steady';
  drums: boolean;
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11],
  MINOR = [0, 2, 3, 5, 7, 8, 10],
  DORIAN = [0, 2, 3, 5, 7, 9, 10];

export const PIECES: readonly Piece[] = [
  {
    id: 'chai',
    title: 'Chai at Seven',
    tempo: 104,
    meter: 3,
    swing: 0,
    key: 53,
    scale: MAJOR,
    verse: [0, 0, 3, 3, 1, 4, 0, 0],
    answer: [5, 5, 3, 3, 1, 4, 0, 4],
    rhythm: [1, 0.15, 0.7, 0.25, 0.75, 0.3],
    hand: 'steady',
    drums: false,
  },
  {
    id: 'eve',
    title: 'The Night Before the Paper',
    tempo: 66,
    meter: 4,
    swing: 0,
    key: 50,
    scale: MINOR,
    verse: [0, 5, 2, 6, 0, 5, 3, 4],
    answer: [3, 3, 0, 0, 5, 6, 4, 4],
    rhythm: [1, 0, 0.45, 0.2, 0.8, 0.1, 0.4, 0.25],
    hand: 'slow',
    drums: false,
  },
  {
    id: 'rickshaw',
    title: 'Rickshaw in F',
    tempo: 148,
    meter: 4,
    swing: 0.22,
    key: 53,
    scale: MAJOR,
    verse: [0, 3, 4, 0, 0, 3, 4, 0],
    answer: [5, 1, 4, 4, 5, 1, 4, 4],
    rhythm: [0.95, 0.6, 0.7, 0.7, 0.9, 0.5, 0.8, 0.55],
    hand: 'offbeat',
    drums: true,
  },
  {
    id: 'lullaby',
    title: 'Load-shedding Lullaby',
    tempo: 76,
    meter: 3,
    swing: 0,
    key: 55,
    scale: MAJOR,
    verse: [0, 4, 5, 3, 0, 4, 3, 3],
    answer: [3, 4, 2, 5, 3, 4, 0, 0],
    rhythm: [1, 0, 0.55, 0.15, 0.6, 0.1],
    hand: 'broken',
    drums: false,
  },
  {
    id: 'stairs',
    title: 'Third Floor, No Lift',
    tempo: 112,
    meter: 4,
    swing: 0.3,
    key: 48,
    scale: DORIAN,
    verse: [0, 0, 3, 3, 0, 0, 4, 3],
    answer: [2, 3, 4, 4, 2, 3, 0, 0],
    rhythm: [0.9, 0.45, 0.6, 0.65, 0.75, 0.5, 0.7, 0.6],
    hand: 'offbeat',
    drums: true,
  },
];

/** The n-th step of a scale; steps past the octave go on above or below it. */
export const pitchOf = (p: Piece, step: number): number => {
  const n = p.scale.length;
  const octave = Math.floor(step / n);
  return p.key + 12 * octave + p.scale[step - octave * n]!;
};

/** Bars of a piece: verse, verse, answer, verse. */
export const barsOf = (p: Piece): readonly number[] => [
  ...p.verse,
  ...p.verse,
  ...p.answer,
  ...p.verse,
];
export const beatsOf = (p: Piece): number => barsOf(p).length * p.meter;
export const secondsOf = (p: Piece): number => (beatsOf(p) * 60) / p.tempo;

/** A tune for one line of chords: chord notes on heavy beats, steps between. */
function tune(p: Piece, chords: readonly number[], random: () => number) {
  const out: { at: number; step: number; beats: number; loud: number }[] = [];
  let step = 7 + chords[0]!;
  chords.forEach((chord, bar) => {
    const last = bar === chords.length - 1;
    p.rhythm.forEach((likely, i) => {
      const at = bar * p.meter + i / 2;
      // A line breathes at its end.
      if (last && i > 1) return;
      if (random() > likely) return;
      const heavy = i % 4 === 0;
      if (heavy || last) {
        // The nearest note of the chord, sometimes the one after it.
        const near = [0, 2, 4, 7, 9, 11, 14, -3]
          .map((k) => chord + k)
          .filter((k) => k >= 4 && k <= 15)
          .sort((a, b) => Math.abs(a - step) - Math.abs(b - step));
        step = near[!last && random() < 0.35 ? 1 : 0] ?? step;
      } else {
        const up = step > 12 ? 0.2 : step < 6 ? 0.8 : 0.5;
        step += (random() < up ? 1 : -1) * (random() < 0.18 ? 2 : 1);
      }
      out.push({ at, step, beats: 0.5, loud: heavy ? 0.9 : 0.68 });
    });
  });
  // Every note rings until the next one, but not for ever.
  out.forEach((n, i) => {
    const next = out[i + 1]?.at ?? chords.length * p.meter;
    n.beats = Math.min(next - n.at, p.meter);
  });
  return out;
}

/** All notes of a piece, in time order. */
export function score(p: Piece): Note[] {
  const random = rng(hash(`radio:${p.id}`));
  const out: Note[] = [];
  const late = (at: number) => (at % 1 === 0.5 ? at + p.swing / 2 : at);
  const put = (
    voice: Voice,
    at: number,
    pitch: number,
    beats: number,
    loud: number,
  ) => out.push({ voice, at: late(at), pitch, beats, loud });

  const verse = tune(p, p.verse, random),
    answer = tune(p, p.answer, random);
  [verse, verse, answer, verse].forEach((line, part) => {
    const from = part * p.verse.length * p.meter;
    for (const n of line) {
      put('lead', from + n.at, pitchOf(p, n.step) + 12, n.beats * 0.92, n.loud);
      // The second time a quiet voice goes along, two steps below.
      if (part === 1 && n.beats >= 1)
        put(
          'lead',
          from + n.at,
          pitchOf(p, n.step - 2) + 12,
          n.beats * 0.9,
          0.3,
        );
    }
  });
  barsOf(p).forEach((chord, bar) => {
    const at = bar * p.meter;
    const notes = [0, 2, 4].map((k) => pitchOf(p, chord + k));
    put(
      'bass',
      at,
      pitchOf(p, chord) - 12,
      p.hand === 'slow' ? 3.6 : 0.9,
      0.85,
    );
    if (p.hand === 'offbeat')
      put('bass', at + 2, pitchOf(p, chord + 4) - 24, 0.9, 0.7);
    if (p.hand === 'slow' || p.hand === 'broken')
      for (const n of notes) put('pad', at, n, p.meter, 0.35);
    if (p.hand === 'steady')
      for (let b = 1; b < p.meter; b += 1)
        for (const n of notes) put('keys', at + b, n, 0.45, 0.42);
    if (p.hand === 'offbeat')
      for (let b = 0; b < p.meter; b += 1)
        for (const n of notes) put('keys', at + b + 0.5, n, 0.3, 0.4);
    if (p.hand === 'broken')
      [0, 1, 2, 1, 2, 1].forEach((k, i) =>
        put('keys', at + i / 2, notes[k]! + 12, 0.8, i ? 0.32 : 0.45),
      );
    if (p.hand === 'slow')
      notes.forEach((n, i) => put('keys', at + 1 + i, n + 12, 1.5, 0.3));
    if (p.drums) {
      put('thump', at, 0, 0.2, 0.8);
      put('thump', at + 2, 0, 0.2, 0.6);
      for (let i = 0; i < p.meter * 2; i += 1)
        put('tick', at + i / 2, 0, 0.1, i % 2 ? 0.5 : 0.25);
    }
  });
  return out.sort((a, b) => a.at - b.at);
}
