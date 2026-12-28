import type { SetupRow } from '../../contract';

// The start screen of badminton and table tennis with friends. Small: it is loaded with the room.

/** Points of a game, by option; the first one is what was offered. */
export const POINTS = {
  badminton: [undefined, 7, 11, 21],
  tabletennis: [undefined, 5, 11],
} as const;
/** The usual level of the computer's players. */
export const LEVEL = 1;

export const setupOf = (id: keyof typeof POINTS): readonly SetupRow[] => [
  {
    id: 'points',
    label: 'Points',
    options: POINTS[id].map((n) => (n ? `To ${n}` : 'As offered')),
    first: 0,
  },
  {
    id: 'level',
    label: 'Computer players',
    options: ['Easy', 'Medium', 'Strong'],
    first: LEVEL,
  },
];
