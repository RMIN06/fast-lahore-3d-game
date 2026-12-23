import type { ComponentType } from 'react';
import type { PhoneAppProps } from '../apps';

// Games played on the phone itself. Each arrives when it is opened, like the
// apps; the Games app lists them. One entry per game.

export interface PhoneGame {
  id: string;
  title: string;
  /** One line: what one does. */
  about: string;
  /** 24 × 24 line icon (own drawing) and its tile. */
  icon: string;
  color: string;
  load: () => Promise<{ default: ComponentType<PhoneAppProps> }>;
}

export const PHONE_GAMES: readonly PhoneGame[] = [
  {
    id: 'tapeball',
    title: 'Tape-ball',
    about: 'Street cricket: read the ball, time the shot, chase the target.',
    icon: 'M5 19 L13.500 10.500 M12 9 L15 12 L19.500 7.500 a2.100 2.100 0 0 0 -3 -3 Z M6.500 6.500 a2.500 2.500 0 1 0 0.010 0 M4.500 7.500 L8.500 10.500',
    color: '#b8433a',
    load: () => import('./tapeball/TapeBall'),
  },
  {
    id: 'jaali',
    title: 'Jaali',
    about: 'Fit tiles into the lattice window. Glazed ones work twice.',
    icon: 'M4.500 4.500 h15 v15 h-15 Z M9.500 4.500 v10 h-5 M9.500 9.500 h10 M14.500 9.500 v10 M9.500 14.500 h5',
    color: '#1a8c98',
    load: () => import('./jaali/Jaali'),
  },
  {
    id: 'snake',
    title: 'Snake',
    about: 'Eat, grow, do not bite yourself.',
    icon: 'M5 18.500 h9 a3 3 0 0 0 0 -6 h-4 a3 3 0 0 1 0 -6 h7 M17 4.500 v4 l2.500 -2 Z',
    color: '#3f8a3a',
    load: () => import('./snake/Snake'),
  },
  {
    id: '2048',
    title: '2048',
    about: 'Slide equal numbers together until you reach 2048.',
    icon: 'M5 5 h14 v14 h-14 Z M12 5 v14 M5 12 h14 M7.500 8.500 h2 M14.500 8.500 h2 M7.500 15.500 h2 M14.500 15.500 h2',
    color: '#c7772a',
    load: () => import('./twenty48/Twenty48'),
  },
];
