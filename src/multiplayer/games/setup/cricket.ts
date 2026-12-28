import type { SetupRow } from '../../contract';

// The start screen of the cricket match with friends. Small: it is loaded with
// the room, so it only repeats what the game itself offers (cricket.test.ts
// checks that both say the same).

export const setup: readonly SetupRow[] = [
  {
    id: 'overs',
    label: 'Overs for each side',
    options: ['2', '5', '10'],
    first: 0,
  },
  { id: 'wickets', label: 'Wickets', options: ['3', '5', '10'], first: 0 },
  {
    id: 'level',
    label: 'Computer players',
    options: ['Easy', 'Medium', 'Hard'],
    first: 1,
  },
  {
    id: 'light',
    label: 'Light',
    options: ['As outside', 'Night, dark', 'Night, all lights on'],
    first: 0,
  },
  {
    id: 'voice',
    label: 'Commentary',
    options: ['Both', 'English', 'Urdu', 'Off'],
    first: 0,
    mine: true,
  },
  {
    id: 'style',
    label: 'Voices',
    options: ['Standard', 'Funky'],
    first: 1,
    mine: true,
  },
];
