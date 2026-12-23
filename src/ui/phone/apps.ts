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
export const PHONE_APPS: readonly PhoneApp[] = [];
