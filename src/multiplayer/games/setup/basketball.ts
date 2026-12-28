import type { SetupRow } from '../../contract';

// The start screen of basketball with friends, as in the game for one. Small:
// it is loaded with the room.

/** The options behind the words, in the same order. */
export const LEVELS = ['easy', 'normal', 'hard'] as const;
export const POINTS = [7, 11, 15] as const;
export const BALLS = [5, 10, 20] as const;
export const SECONDS = [30, 60, 90] as const;
/** What stands there at first. */
export const FIRST = { level: 1, points: 1, balls: 1, time: 1 } as const;

export const setup: readonly SetupRow[] = [
  {
    id: 'level',
    label: 'Computer players',
    options: ['Easy', 'Medium', 'Hard'],
    first: FIRST.level,
  },
  {
    id: 'points',
    label: '1 v 1: first to',
    options: POINTS.map(String),
    first: FIRST.points,
  },
  {
    id: 'balls',
    label: 'Free throws: balls for each team',
    options: BALLS.map(String),
    first: FIRST.balls,
  },
  {
    id: 'time',
    label: 'Shootout: time for each team',
    options: SECONDS.map((s) => `${s} s`),
    first: FIRST.time,
  },
];
