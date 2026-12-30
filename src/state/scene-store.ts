import { create } from 'zustand';

/** Below this the picture is only mush. */
export const LEAST = 0.5;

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
  /** Automatic draws this share of `scale` where pixels are what costs time. */
  share: number;
  /** Pixels per screen pixel that `share` may not go below (a match needs its lines). */
  least: number;
}

export const useSceneStore = create<SceneState>(() => ({
  worldReady: false,
  loaded: 0,
  total: 1,
  joined: 0,
  step: 2,
  scale: 1,
  share: 1,
  least: LEAST,
}));

/** What is really drawn: the level's scale, less where Automatic needs it. */
export const drawnScale = ({
  scale,
  share,
  least,
}: Pick<SceneState, 'scale' | 'share' | 'least'>): number =>
  Math.min(scale, Math.max(least, scale * share));
