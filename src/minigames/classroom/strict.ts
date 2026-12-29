import type { Nature, Range } from './cunning';

// The three teachers of "Don't get caught": the people of teachers.ts, but
// nobody laughs in this class. All numbers of its difficulty are here;
// sneak-odds.test.ts plays them with three kinds of players.

export interface Strict {
  name: string;
  /** Seconds until the bell. */
  length: number;
  nature: Nature;
  /** Walking speed, new for each walk (m/s), and the stop behind you (s). */
  pace: Range;
  linger: Range;
  /** The phone may be out so long without a break (s). */
  light: number;
  /** So long the page waits for an arrow (s). */
  answer: number;
  /** The class representative turns round every … s, for … s. */
  cr: { every: Range; stay: Range };
  talk: readonly string[];
  look: readonly string[];
}

export const STRICT: Record<string, Strict> = {
  khansi: {
    name: 'Sir Khamosh',
    length: 100,
    nature: {
      write: [
        [4.6, 7.4],
        [3.2, 5.4],
      ],
      tells: ['cough', 'pause'],
      lead: [0.85, 1.25],
      sign: [0.6, 0.85],
      silent: 0,
      bluff: 0.28,
      half: 0.18,
      again: 0.24,
      third: 0,
      kind: 2,
      look: [1.6, 3.2],
      turn: 0.85,
      walk: 0.18,
      eyes: 2.4,
    },
    pace: [0.8, 1.2],
    linger: [1.4, 3],
    light: 5.2,
    answer: 1.5,
    cr: { every: [12, 19], stay: [0.9, 1.7] },
    talk: ['Write this down.', 'Nobody speaks.', 'The next line.'],
    look: ['Quiet.', 'I am listening.'],
  },
  achanak: {
    name: "Ma'am Saaya",
    length: 100,
    nature: {
      write: [
        [4, 6.8],
        [2.7, 4.7],
      ],
      tells: ['pause', 'cap'],
      lead: [0.65, 1],
      sign: [0.5, 0.7],
      silent: 0,
      bluff: 0.33,
      half: 0.26,
      again: 0.32,
      third: 0.2,
      kind: 1,
      look: [1.5, 3.4],
      turn: 0.72,
      walk: 0.24,
      eyes: 3.4,
    },
    pace: [0.7, 1.5],
    linger: [1.6, 3.8],
    light: 4.7,
    answer: 1.3,
    cr: { every: [10, 16], stay: [1, 1.9] },
    talk: ['Copy this.', 'Not a sound.', 'One more line.'],
    look: ['Eyes on the board.', 'I hear something.'],
  },
  radar: {
    name: 'Sir Nazar',
    length: 100,
    nature: {
      write: [
        [3.6, 6.2],
        [2.3, 4.1],
      ],
      tells: ['cap', 'watch', 'pause'],
      lead: [0.55, 0.85],
      sign: [0.45, 0.62],
      silent: 0,
      bluff: 0.36,
      half: 0.3,
      again: 0.4,
      third: 0.3,
      kind: 1,
      look: [1.4, 3.8],
      turn: 0.62,
      walk: 0.28,
      eyes: 4.4,
    },
    pace: [0.7, 1.6],
    linger: [1.8, 5],
    light: 4.2,
    answer: 1.15,
    cr: { every: [8, 13], stay: [1, 2.1] },
    talk: ['Write.', 'No questions now.', 'Continue.'],
    look: ['I see all of you.', 'Somebody is not writing.'],
  },
};

/** The first catch makes the teacher quicker and harder to read. */
export const harder = (n: Nature, caught: number): Nature => {
  const k = 0.88 ** caught;
  return {
    ...n,
    write: [
      [n.write[0][0] * k, n.write[0][1] * k],
      [n.write[1][0] * k, n.write[1][1] * k],
    ],
    bluff: Math.min(0.5, n.bluff + 0.06 * caught),
    turn: n.turn * 0.94 ** caught,
    eyes: n.eyes * 1.1 ** caught,
    kind: 0,
  };
};
