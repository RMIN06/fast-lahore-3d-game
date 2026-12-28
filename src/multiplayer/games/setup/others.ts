import type { SetupRow, SharedContext } from '../../contract';
import type { MiniGameId } from '../../../minigames/schema';

// The start screen of the other games with friends. Small: it is loaded with the room.
// A game whose modes are its only choice has no rows here.

/** What stands on the button, and the number that the game takes. */
interface Choice {
  label: string;
  first: number;
  of: readonly (readonly [string, number])[];
}
const level: Choice = {
  label: 'The computer plays',
  first: 1,
  of: [
    ['Easy', 0],
    ['Medium', 1],
    ['Hard', 2],
  ],
};

const CHOICES = {
  chess: {
    /** Seconds. */
    move: {
      label: 'Time for a move',
      first: 1,
      of: [
        ['30 s', 30],
        ['45 s', 45],
        ['90 s', 90],
      ],
    },
    /** −1: the lot. */
    white: {
      label: 'White pieces',
      first: 0,
      of: [
        ['By lot', -1],
        ['First team', 0],
        ['Second team', 1],
      ],
    },
    level,
  },
  carrom: {
    /** Seconds. */
    stroke: {
      label: 'Time for a stroke',
      first: 1,
      of: [
        ['20 s', 20],
        ['30 s', 30],
        ['60 s', 60],
      ],
    },
    level,
  },
  kites: {
    /** 1: at sunset. */
    light: {
      label: 'Light',
      first: 0,
      of: [
        ['By day', 0],
        ['At sunset', 1],
      ],
    },
    /** Seconds. */
    time: {
      label: 'Time',
      first: 1,
      of: [
        ['2 min', 120],
        ['3 min', 180],
        ['5 min', 300],
      ],
    },
    level,
  },
  streetcricket: {
    balls: {
      label: 'Balls for each team',
      first: 1,
      of: [
        ['About 6', 6],
        ['About 8', 8],
        ['About 12', 12],
      ],
    },
    level,
  },
  bookhunt: {
    /** For the first friend; each of the others brings three more. */
    books: {
      label: 'Books',
      first: 1,
      of: [
        ['Few', 2],
        ['Usual', 3],
        ['Many', 5],
      ],
    },
    /** Seconds. */
    time: {
      label: 'Time',
      first: 1,
      of: [
        ['2 min', 120],
        ['2½ min', 150],
        ['4 min', 240],
      ],
    },
  },
  parkingpuzzle: {
    /** Seconds. */
    time: {
      label: 'Time',
      first: 1,
      of: [
        ['3 min', 180],
        ['5 min', 300],
        ['8 min', 480],
      ],
    },
  },
} as const satisfies Partial<Record<MiniGameId, Record<string, Choice>>>;
type Choices = typeof CHOICES;

export const setups: Readonly<
  Partial<Record<MiniGameId, readonly SetupRow[]>>
> = Object.fromEntries(
  Object.entries(CHOICES).map(([game, rows]) => [
    game,
    Object.entries(rows as Record<string, Choice>).map(
      ([id, { label, first, of }]) => ({
        id,
        label,
        first,
        options: of.map(([text]) => text),
      }),
    ),
  ]),
);

/** The number behind the option that the leader has chosen. */
export function chosen<G extends keyof Choices>(
  { choice }: Pick<SharedContext, 'choice'>,
  game: G,
  row: keyof Choices[G] & string,
): number {
  const { of, first } = (CHOICES[game] as Record<string, Choice>)[row]!;
  return (of[choice?.(row) ?? first] ?? of[first]!)[1];
}
