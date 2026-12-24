import { create } from 'zustand';

interface SceneState {
  /** The realistic campus is loaded and in the scene. */
  worldReady: boolean;
  /** Parts loaded so far and in total, for the loading screen. */
  loaded: number;
  total: number;
  /** Counts buildings that came in after play had begun. */
  joined: number;
  /** Quality step measured by the governor (Automatic only). */
  step: number;
  /** Pixels drawn per screen pixel, set by the graphics level. */
  scale: number;
}

export const useSceneStore = create<SceneState>(() => ({
  worldReady: false,
  loaded: 0,
  total: 1,
  joined: 0,
  step: 2,
  scale: 1,
}));
