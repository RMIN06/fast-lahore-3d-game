import type { ComponentType } from 'react';

// The phone's apps. Each app is a module of its own that arrives when it is
// opened, so a new app never slows down the start of the game.

export interface PhoneAppProps {
  /** Back to the list of apps. */
  close: () => void;
}

export interface PhoneApp {
  id: string;
  title: string;
  /** One line under the title. */
  about: string;
  /** Path of a 24 × 24 line icon (own drawing). */
  icon: string;
  /** Colour of the icon's tile, '#rrggbb'. */
  color: string;
  load: () => Promise<{ default: ComponentType<PhoneAppProps> }>;
}

/** In the order they stand on the phone; one line per app keeps merges simple. */
export const PHONE_APPS: readonly PhoneApp[] = [
  {
    id: 'mystery',
    title: 'Mystery',
    about: 'Hidden things, cases and a cat',
    icon: 'M10.5 4a6.5 6.5 0 1 1 0 13a6.5 6.5 0 0 1 0-13Z M15.4 15.4L21 21 M8.7 8.6a2 2 0 1 1 2.6 2.3c-.6.2-.8.6-.8 1.1 M10.5 14v.1',
    color: '#7a4b16',
    load: () => import('./mystery/MysteryApp'),
  },
];
