import { create } from 'zustand';
import type { CameraMode } from './player-store';
import { usePlayerStore } from './player-store';
import { useAppStore } from './app-store';

// The phone held up as a camera. The world goes on, one can walk; V turns the
// camera round (selfie). src/game/PhoneCamera.tsx draws and shoots.

/** Lens of the eye (degrees) per view. */
export const FOV: Record<Exclude<CameraMode, 'free'>, number> = {
  first: 75,
  third: 65,
};
/** How fast the mouse turns the view: slower when zoomed in. Read every event. */
export const lens = { look: 1 };
export const ZOOM = { least: 1, most: 8 } as const;

interface CameraState {
  up: boolean;
  zoom: number;
  /** Counts pictures asked for; the 3D view takes them. */
  wanted: number;
  /** The last picture, for the corner of the screen. */
  last: { url: string; kept: boolean } | undefined;
  raise: () => void;
  lower: () => void;
  zoomBy: (factor: number) => void;
  shoot: () => void;
}
let before: CameraMode = 'first';

export const useCameraStore = create<CameraState>((set, get) => ({
  up: false,
  zoom: 1,
  wanted: 0,
  last: undefined,
  raise: () => {
    const player = usePlayerStore.getState();
    if (get().up || player.mode === 'free') return;
    before = player.mode;
    player.setMode('first');
    useAppStore.getState().setOverlay(null);
    set({ up: true, zoom: 1 });
  },
  lower: () => {
    if (!get().up) return;
    set({ up: false, zoom: 1 });
    usePlayerStore.getState().setMode(before);
  },
  zoomBy: (factor) =>
    set((s) => ({
      zoom: Math.max(ZOOM.least, Math.min(ZOOM.most, s.zoom * factor)),
    })),
  shoot: () => set((s) => ({ wanted: s.wanted + 1 })),
}));
// Any menu, the phone or a talk takes the camera down.
useAppStore.subscribe((s) => {
  if (s.overlay || s.screen !== 'game') useCameraStore.getState().lower();
});
