import { secondsOf, voice } from './roll';
import type { Cue, VoiceId } from './roll';

// The film after the roll call: every shot with its length and its sounds. Pure, so the
// tests can read it; what one sees is in film.ts. Words appear with their voice.

export type Body = 'male' | 'female';
export type ShotId =
  | 'leap'
  | 'guard'
  | 'face'
  | 'garden'
  | 'roses'
  | 'mali'
  | 'crowd'
  | 'girls'
  | 'ball'
  | 'danish'
  | 'car'
  | 'chai'
  | 'tipu'
  | 'kites'
  | 'feet'
  | 'pant'
  | 'cheer'
  | 'door'
  | 'burst'
  | 'stare'
  | 'sir'
  | 'oh'
  | 'title';
export interface Shot {
  id: ShotId;
  /** Seconds. */
  long: number;
  /** The clock runs in the corner. */
  clock?: boolean;
  /** In the classroom: less light in the lens. */
  inside?: boolean;
  /** A big word or a voice comes at this moment (s in the shot). */
  word?: number;
  says?: VoiceId;
  cues: readonly Cue[];
}
export interface Film {
  shots: readonly Shot[];
  starts: readonly number[];
  seconds: number;
  cues: readonly Cue[];
  /** The clock in the corner runs between these two. */
  smash: number;
  inside: number;
}

/** Shoes on stone, as fast as one runs (m/s). */
const steps = (v: number, long: number): Cue[] =>
  Array.from({ length: Math.floor(long / (1.25 / v)) }, (_, i) => ({
    at: i * (1.25 / v),
    name: 'fx-fight-shoe',
    gain: 5,
    pan: i % 2 ? 0.1 : -0.1,
  }));
const drum = (at: number, gain = 3): Cue => ({
  at,
  name: 'rhythm-courtyard',
  long: 0.5,
  gain,
  rate: 0.75,
  fade: 0.004,
});
const s = (name: string, at = 0, gain = 1, more: Partial<Cue> = {}): Cue => ({
  at,
  name,
  gain,
  ...more,
});

/** Somebody one runs past: paper, name, and what they say. */
const person = (id: ShotId, says: VoiceId, ...cues: readonly Cue[]): Shot => ({
  id,
  says,
  word: 0.12,
  long: Math.max(1.25, 0.12 + secondsOf(says) + 0.25),
  cues: [
    s('fx-fight-thud', 0, 3),
    drum(0),
    s('shutter', 0, 2),
    voice(says, 0.12),
    ...cues,
  ],
});

export function filmOf(body: Body): Film {
  const she = body === 'female',
    present: VoiceId = she ? 'hero-f' : 'hero-m',
    sorry: VoiceId = she ? 'sorry-f' : 'sorry-m';
  const shots: Shot[] = [
    {
      id: 'leap',
      long: 1.5,
      clock: true,
      cues: [
        s('fx-bomb-boom', 0, 0.9),
        drum(0, 4),
        s('fx-fight-cloth', 0, 9),
        s('whistle', 0.9, 1.2),
        s('fx-fight-thud', 1, 3),
        s('fx-fight-shoe', 1, 9),
      ],
    },
    person('guard', 'guard'),
    { id: 'face', long: 1.25, clock: true, cues: steps(6.4, 1.25) },
    {
      id: 'garden',
      long: 1.5,
      clock: true,
      cues: [s('swing', 0, 3), ...steps(6.6, 1.4)],
    },
    {
      id: 'roses',
      long: 1.25,
      clock: true,
      cues: [
        s('fx-fight-cloth', 0.1, 9),
        s('swing', 0.2, 3),
        s('fx-bush-rustle', 0.95, 5),
      ],
    },
    person('mali', 'mali'),
    {
      id: 'crowd',
      long: 1.25,
      clock: true,
      cues: steps(6.8, 1.2),
    },
    person('girls', 'girls'),
    {
      id: 'ball',
      long: 1.75,
      clock: true,
      cues: [
        s('cricket-bat', 0, 3),
        s('fx-heart-beat', 0.2, 4),
        s('swing', 0.35, 5, { rate: 0.6 }),
        s('fx-heart-beat', 0.8, 4),
        s('crowd-ooh', 1.35, 1.6),
      ],
    },
    person('danish', she ? 'danish-f' : 'danish'),
    {
      id: 'car',
      long: Math.max(1.5, 0.62 + secondsOf(sorry) + 0.2),
      clock: true,
      word: 0.62,
      says: sorry,
      cues: [
        s('fx-drive-squeal', 0, 1.8, { long: 0.7 }),
        s('fx-fight-thud', 0.6, 3),
        voice(sorry, 0.62),
        s('fx-drive-horn-car', 0.95, 1, { long: 0.5 }),
      ],
    },
    {
      id: 'chai',
      long: 1.25,
      clock: true,
      cues: [...steps(6.6, 1.2), s('cup', 0.45, 5), s('swing', 0.52, 3)],
    },
    person('tipu', 'tipu'),
    {
      id: 'kites',
      long: 1.2,
      clock: true,
      cues: [s('kite-flutter', 0, 5, { long: 1.2 }), drum(0)],
    },
    {
      id: 'feet',
      long: 0.6,
      clock: true,
      cues: [...steps(7.2, 0.6), drum(0)],
    },
    {
      id: 'pant',
      long: 0.6,
      clock: true,
      cues: [
        ...steps(7.2, 0.6),
        s('fx-class-pant', 0, 4, { long: 0.6 }),
        drum(0),
      ],
    },
    {
      id: 'cheer',
      long: 0.8,
      clock: true,
      cues: [
        ...steps(7.4, 0.8),
        s('crowd-roar', 0, 1.4, { long: 1.6, fade: 0.2 }),
        drum(0),
        drum(0.4),
      ],
    },
    {
      id: 'door',
      long: 1.2,
      clock: true,
      cues: [
        ...steps(7.4, 1.2),
        drum(0),
        drum(0.4),
        drum(0.8),
        s('fx-heart-beat', 0.1, 5),
        s('fx-heart-beat', 0.7, 5),
      ],
    },
    {
      id: 'burst',
      inside: true,
      long: 0.9 + secondsOf(present) + 0.3,
      word: 0.9,
      says: present,
      cues: [
        s('fx-class-bang', 0, 3),
        s('fx-bomb-boom', 0.02, 0.5),
        s('fx-class-skid', 0.1, 3),
        voice(present, 0.9, 1.25),
        // Out of breath.
        s('fx-class-pant', 0.3, 3, { long: 0.6, fade: 0.05 }),
        s('fx-class-pant', 0.95 + secondsOf(present), 2.5, {
          long: 0.25,
          fade: 0.05,
        }),
        drum(0.9, 3),
      ],
    },
    {
      // Nobody says a word.
      id: 'stare',
      inside: true,
      long: 1.5,
      cues: [s('cricket-near', 0.2, 3.5, { long: 1.3 })],
    },
    {
      id: 'sir',
      inside: true,
      long: 0.45 + secondsOf('wrong') + 0.55,
      word: 0.45,
      says: 'wrong',
      cues: [s('fx-class-tick', 0.1, 7), voice('wrong', 0.45, 1.1)],
    },
    {
      id: 'oh',
      inside: true,
      long: 1.6,
      cues: [
        s('desk-slap', 0.25, 3),
        s('fx-class-laughter', 0.25, 3),
        s('fx-laugh-class', 0.25, 2.5),
      ],
    },
    {
      id: 'title',
      long: 4.3,
      cues: [
        s('fx-bomb-boom', 0, 0.9),
        drum(0, 5),
        s('fx-bomb-boom', 0.4, 1.1),
        drum(0.4, 5),
        s('whistle', 0.8, 1.2),
        s('crowd-roar', 0.8, 0.6, { long: 3.2, fade: 0.5 }),
        drum(1.2, 4),
        drum(1.6, 4),
        drum(1.8, 4),
        drum(2, 5),
      ],
    },
  ];
  const starts: number[] = [];
  let seconds = 0;
  for (const shot of shots) {
    starts.push(seconds);
    seconds += shot.long;
  }
  const at = (id: ShotId) => starts[shots.findIndex((x) => x.id === id)]!,
    fast = at('kites'),
    inside = at('burst');
  const beat = 'rhythm-at-the-gate';
  return {
    shots,
    starts,
    seconds,
    smash: 0,
    inside,
    cues: [
      ...shots.flatMap((x, i) =>
        x.cues.map((c) => ({ ...c, at: starts[i]! + c.at })),
      ),
      // The duff "Friends at the Gate" under the run, faster in its last part.
      s(beat, 0, 2.2, { loop: true, long: fast, rate: 1.16 }),
      s(beat, fast, 2.6, { loop: true, long: inside - fast, rate: 1.45 }),
      s('air', 0, 1.5, { loop: true, long: inside, fade: 0.3 }),
    ],
  };
}

/** The shot of this moment, and how long it has been on. */
export function shotAt(
  film: Pick<Film, 'starts'>,
  t: number,
  /** Where one was last: the film only goes forward. */
  from = 0,
): number {
  let i = from;
  while (i + 1 < film.starts.length && film.starts[i + 1]! <= t) i += 1;
  return i;
}

/** 08:29:14 at the gate, 08:29:59.9 at the door. */
export function clockAt(film: Film, t: number): number {
  const k = (t - film.smash) / (film.inside - film.smash);
  return 14 + 45.9 * Math.min(1, Math.max(0, k));
}
