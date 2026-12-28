import type { SetupRow } from '../../contract';

// The start screen of arm wrestling with friends. Small: it is loaded with the room.

/** Rounds one has to win, by option. */
export const ROUNDS = [1, 2, 3] as const;
/** The usual level of the computer's players. */
export const LEVEL = 1;

export const setup: readonly SetupRow[] = [
  {
    id: 'rounds',
    label: 'Rounds',
    options: ['One round', 'Best of 3', 'Best of 5'],
    first: 1,
  },
  {
    id: 'level',
    label: 'Computer players',
    options: ['Easy', 'Medium', 'Strong'],
    first: LEVEL,
  },
];
