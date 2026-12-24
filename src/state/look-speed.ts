import { useAppStore } from './app-store';

/** Radians the view turns for each dot of the mouse, times the player's setting. */
export const lookSpeed = () =>
  0.0022 * (useAppStore.getState().settings.mouse ?? 1);
