import type { GameCard } from '../types';

/** Said before the game is downloaded. */
export const card: GameCard = {
  goal: 'A friend’s motorbike is dead. Find out why, repair it with your own hands and ride it once round the yard.',
  keys: [
    ['Click', 'look at a part'],
    ['Hold', 'your hands work on it'],
    ['A / D / E', 'the same with keys'],
    ['Space', 'kick start, get on, clutch'],
    ['S', 'step back'],
    ['H', 'ask your friend'],
    ['W', 'more gas, once it runs'],
  ],
  picture: '/games/cards/bikerepair.webp',
};
