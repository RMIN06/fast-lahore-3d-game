import { useAppStore } from './app-store';
import { useSceneStore } from './scene-store';

/**
 * Is the campus drawn now? Behind the loading screen, and behind the title and
 * registration pages, it only gets ready (src/game/Curtain.tsx).
 */
export const curtainOpen = (): boolean =>
  useAppStore.getState().screen === 'game' &&
  useSceneStore.getState().worldReady;
