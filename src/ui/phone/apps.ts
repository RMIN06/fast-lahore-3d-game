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
    id: 'duff',
    title: 'Duff',
    about: 'Calm rhythms of the hand for the way to class.',
    icon: 'M12 4 a8 8 0 1 0 0.010 0 M12 6.500 a5.500 5.500 0 1 0 0.010 0',
    color: '#a83a72',
    load: () => import('./DuffApp'),
  },
  {
    id: 'quran',
    title: 'Quran',
    about: 'Read and bookmark',
    icon: 'M12 6.500 C9.500 4.800 6.500 4.600 3.500 5.200 v13 C6.500 17.600 9.500 17.800 12 19.500 C14.500 17.800 17.500 17.600 20.500 18.200 v-13 C17.500 4.600 14.500 4.800 12 6.500 Z M12 6.500 v13',
    color: '#1f6b57',
    load: () => import('./quran/QuranApp'),
  },
  {
    id: 'prayer',
    title: 'Prayer',
    about: 'Times and qibla',
    icon: 'M12 3.500 v2 M12 5.500 C8 8 6 10 6 13 v6.500 h12 v-6.500 C18 10 16 8 12 5.500 Z M10 19.500 v-3.500 a2 2 0 0 1 4 0 v3.500 M3.500 19.500 h17',
    color: '#2c5f86',
    load: () => import('./prayer/PrayerApp'),
  },
  {
    id: 'duas',
    title: 'Duas',
    about: 'With references',
    icon: 'M9 20 v-4 L6.500 12.500 V6.500 a1.250 1.250 0 0 1 2.500 0 v4 L11.500 13 v7 M15 20 v-4 L17.500 12.500 V6.500 a1.250 1.250 0 0 0 -2.500 0 v4 L12.500 13 v7',
    color: '#6a5a8c',
    load: () => import('./duas/DuasApp'),
  },
  {
    id: 'tasbeeh',
    title: 'Tasbeeh',
    about: 'A plain counter',
    icon: 'M12 4 a6.500 6.500 0 1 0 0.010 0 M12 17 v4 M10.500 21 h3',
    color: '#7a6540',
    load: () => import('./tasbeeh/TasbeehApp'),
  },
  {
    id: 'radio',
    title: 'Campus radio',
    about: 'Sounds of the campus, and a microphone for you.',
    icon: 'M4 9 h16 v11 h-16 Z M7 9 L17 4 M8.500 14.500 m-2 0 a2 2 0 1 0 4 0 a2 2 0 1 0 -4 0 M13.500 12.500 h4 M13.500 15 h4 M13.500 17.500 h4',
    color: '#b8372c',
    load: () => import('./radio/RadioApp'),
  },
  {
    id: 'mystery',
    title: 'Mystery',
    about: 'Hidden things, cases and a cat',
    icon: 'M10.5 4a6.5 6.5 0 1 1 0 13a6.5 6.5 0 0 1 0-13Z M15.4 15.4L21 21 M8.7 8.6a2 2 0 1 1 2.6 2.3c-.6.2-.8.6-.8 1.1 M10.5 14v.1',
    color: '#7a4b16',
    load: () => import('./mystery/MysteryApp'),
  },
  {
    id: 'progress',
    title: 'Progress',
    about: 'Missions done, points, bombs and your confidence',
    icon: 'M4 5 h4.500 v4.500 h-4.500 Z M9.750 5 h4.500 v4.500 h-4.500 Z M15.500 5 h4.500 v4.500 h-4.500 Z M4.500 14 l1.500 1.500 l2.500 -3 M11 14 h9 M4.500 19 l1.500 1.500 l2.500 -3 M11 19 h9',
    color: '#146c78',
    load: () => import('./progress/ProgressApp'),
  },
];
