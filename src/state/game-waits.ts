import { PAUSING, useAppStore } from './app-store';
import { useMiniGameStore } from './minigame-store';

/** Title of the matches' own Esc menu (src/minigames/sports/pause.ts, cricket). */
const PAUSED = 'Paused';

/**
 * Does everything stand still behind a menu? The pause menu and its pages, the
 * Esc menu of a small game or story, the pause of a match, WASTED, an accident.
 */
export function gameWaits(): boolean {
  const { menu, hud } = useMiniGameStore.getState();
  return (
    menu ||
    hud?.question?.menu === PAUSED ||
    PAUSING.includes(useAppStore.getState().overlay)
  );
}
