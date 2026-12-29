import { create } from 'zustand';
import { useAppStore } from '../../state/app-store';
import type { Overlay } from '../../state/app-store';

// Where the player was in the menus: the way back is one step, and a menu that
// opens again begins at the same place. Kept while the page is open, never saved.

/** Pages that stand inside the pause menu, so the game time stays stopped. */
export type PausePage = 'games' | 'tasks' | 'credits' | undefined;

interface MenuState {
  page: PausePage;
  /** The tile of the pause menu that was used last. */
  tile: string | undefined;
  /** The part of the settings, the list of keys, the game, the kind of place. */
  settings: string;
  keys: string;
  game: string | undefined;
  kind: string;
}
export const useMenuStore = create<MenuState>(() => ({
  page: undefined,
  tile: undefined,
  settings: 'picture',
  keys: 'explore',
  game: undefined,
  kind: 'block',
}));

/** Menus that one comes back to. */
const HOMES: readonly Overlay[] = ['pause', 'phone'];
let from: Overlay = null;

/** Which menu stands behind this one after a change from `was` to `now`. */
export const behind = (now: Overlay, was: Overlay, before: Overlay): Overlay =>
  !now || !was ? null : HOMES.includes(was) && was !== before ? was : null;

useAppStore.subscribe((s, was) => {
  if (s.overlay === was.overlay) return;
  // Back in the pause menu itself nothing is behind it.
  from = s.overlay === from ? null : behind(s.overlay, was.overlay, from);
  // Closed for good: the next pause begins with its tiles.
  if (s.overlay !== 'pause') useMenuStore.setState({ page: undefined });
});

/** The menu this one was opened from; null when it came up over the game. */
export const cameFrom = (): Overlay => from;
/** One step back: to the menu before, or into the game. */
export const goBack = () => useAppStore.getState().setOverlay(from);
