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
    id: 'radio',
    title: 'Campus radio',
    about: 'Five small pieces, and a microphone for you.',
    icon: 'M4 9 h16 v11 h-16 Z M7 9 L17 4 M8.500 14.500 m-2 0 a2 2 0 1 0 4 0 a2 2 0 1 0 -4 0 M13.500 12.500 h4 M13.500 15 h4 M13.500 17.500 h4',
    color: '#b8372c',
    load: () => import('./radio/RadioApp'),
  },
];
