import { rng } from './npc';

// The rhythms of the phone's duff: written down as strokes of the hand, bar by
// bar. Original, made for this game. The duff is the only instrument the game
// may have (owner's rule, docs/DECISIONS.md): a rhythm holds no pitch, no
// second drum. Pure; src/world/audio-synth-duff.ts plays it.

/** Open and deep near the middle; sharp on the rim; damped with the palm. */
export const STROKES = ['deep', 'rim', 'soft'] as const;
export type Stroke = (typeof STROKES)[number];
export interface Beat {
  /** Seconds from the start. */
  at: number;
  stroke: Stroke;
  /** 0..1. */
  force: number;
}

export interface Rhythm {
  id: string;
  title: string;
  about: string;
  /** Seconds between two places of a bar. */
  step: number;
  /** Bars: D deep, d deep but light, T rim, t rim but light, s soft, "." rest. */
  bars: Readonly<Record<string, string>>;
  /** The order in which they are played; then it begins again. */
  order: string;
  seed: number;
  /** Two colours for its cover. */
  cover: readonly [string, string];
}

export const RHYTHMS: readonly Rhythm[] = [
  {
    id: 'courtyard',
    title: 'Courtyard',
    about: 'Slow and even, much room between the strokes',
    step: 0.2,
    bars: {
      a: 'D.....t.d...T...',
      b: 'D.....t.d...T.t.',
      c: 'D...s...d..tT...',
    },
    order: 'aabaacab',
    seed: 11,
    cover: ['#f0a04a', '#a3432f'],
  },
  {
    id: 'long-way',
    title: 'The Long Way Round',
    about: 'A walking step, three and three',
    step: 0.21,
    bars: {
      a: 'D..t.sd..T..',
      b: 'D..t.sd.tT.t',
      c: 'D..T..d.tT..',
    },
    order: 'aabaacabaacb',
    seed: 23,
    cover: ['#4fb0a4', '#1f4a5c'],
  },
  {
    id: 'lamps-on',
    title: 'Lamps On',
    about: 'Mostly the palm, very quiet',
    step: 0.23,
    bars: {
      a: 'd...s...s.t.s...',
      b: 'd...s...d...s.t.',
      c: 'd.s.s...d.t.....',
    },
    order: 'aababacb',
    seed: 37,
    cover: ['#ffcf6b', '#5a3a6e'],
  },
  {
    id: 'at-the-gate',
    title: 'Friends at the Gate',
    about: 'The lively one, for people who are late',
    step: 0.145,
    bars: {
      a: 'D..tT.t.D.d.T.t.',
      b: 'D..tT.t.D.d.T.tt',
      c: 'D.tTs.tTD.d.T...',
    },
    order: 'aabaacabaabaacbc',
    seed: 41,
    cover: ['#e8745a', '#5c1f3d'],
  },
];

const HAND: Readonly<Record<string, readonly [Stroke, number]>> = {
  D: ['deep', 1],
  d: ['deep', 0.62],
  T: ['rim', 0.72],
  t: ['rim', 0.34],
  s: ['soft', 0.5],
};
/** Seconds until it begins again. */
export const lengthOf = (r: Rhythm): number =>
  [...r.order].reduce((n, bar) => n + r.bars[bar]!.length, 0) * r.step;

/** All strokes of a rhythm, played by a hand: never quite even. */
export function beatsOf(r: Rhythm): Beat[] {
  const random = rng(r.seed * 7919);
  const out: Beat[] = [];
  let place = 0;
  for (const bar of r.order)
    for (const sign of r.bars[bar]!) {
      const hit = HAND[sign];
      if (hit)
        out.push({
          at: place * r.step + 0.004 + random() * 0.013,
          stroke: hit[0],
          force: hit[1] * (0.84 + 0.16 * random()),
        });
      place += 1;
    }
  return out;
}
