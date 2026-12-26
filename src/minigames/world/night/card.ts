import type { GameCard } from '../../types';

/** Said before the game is downloaded. */
export const card: GameCard = {
  goal: 'The light is gone on the whole campus. Repair the four switch boxes with your own hands and pull the big levers.',
  keys: [
    ['W A S D', 'walk, Shift: run'],
    ['E', 'open, take, put in'],
    ['Mouse', 'moves your hand at a box'],
    ['Hold E', 'pull with all your strength'],
  ],
  picture: '/games/cards/afterdark.webp',
};
