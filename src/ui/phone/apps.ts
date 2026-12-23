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
    id: 'camera',
    title: 'Camera',
    about: 'Take pictures of the campus and keep them in your album.',
    icon: 'M4 8 h3.500 l1.500 -2.500 h6 l1.500 2.500 h3.500 v11 h-16 Z M12 10 a3.600 3.600 0 1 0 0 7.200 a3.600 3.600 0 0 0 0 -7.200 Z',
    color: '#3a4256',
    load: () => import('./CameraApp'),
  },
  {
    id: 'chat',
    title: 'Class group',
    about: 'What your class is talking about.',
    icon: 'M4 5.500 h11 v7.500 h-6 l-3 2.800 v-2.800 h-2 Z M18 9.500 h2 v7.500 h-2 v2.600 l-3 -2.600 h-5 v-1.500 M7 8.500 h5 M7 10.500 h3',
    color: '#1a8c98',
    load: () => import('./ChatApp'),
  },
  {
    id: 'music',
    title: 'Music',
    about: 'Quiet pieces for the way to class.',
    icon: 'M9 17.500 V6.500 l9.500 -2 v11 M9 17.500 a2.500 2.500 0 1 1 -5 0 a2.500 2.500 0 0 1 5 0 Z M18.500 15.500 a2.500 2.500 0 1 1 -5 0 a2.500 2.500 0 0 1 5 0 Z M9 9.500 l9.500 -2',
    color: '#a83a72',
    load: () => import('./MusicApp'),
  },
];
