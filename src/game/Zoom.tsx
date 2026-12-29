import { useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { PerspectiveCamera } from 'three';
import { useDriveStore } from '../driving/store';
import { useAppStore } from '../state/app-store';
import { useCameraStore } from '../state/camera-store';
import { useMiniGameStore } from '../state/minigame-store';
import { usePlayerStore } from '../state/player-store';
import {
  LENS_GAMES,
  lensOf,
  notchesOf,
  scrolls,
  zoomBy,
  zoomStep,
} from '../state/zoom';
import { useTutorialStore } from '../tutorials/store';

/** The game that leads the camera now and takes a lens. */
const lensGame = (): string | undefined => {
  const { active, card } = useMiniGameStore.getState();
  return active?.ownsCamera && !card && LENS_GAMES.has(active.id)
    ? active.id
    : undefined;
};

/** What the wheel moves at this moment, or nothing. */
function subject(): string | undefined {
  if (useAppStore.getState().overlay || useCameraStore.getState().up)
    return undefined;
  if (useTutorialStore.getState().open) return undefined;
  const { active, card, menu } = useMiniGameStore.getState();
  if (card || menu) return undefined;
  // Tables and workshops have a wheel of their own.
  if (active?.ownsCamera) return lensGame();
  if (usePlayerStore.getState().mode !== 'third') return undefined;
  return useDriveStore.getState().on ? 'drive' : 'walk';
}

/**
 * The mouse wheel (src/state/zoom.ts). The walk and the vehicles read their own
 * number; games that lead the camera get a wider or a narrower lens here.
 */
export function Zoom() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  useEffect(() => {
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || !e.deltaY || scrolls(e.target)) return;
      const key = subject();
      if (key) zoomBy(key, notchesOf(e));
    };
    window.addEventListener('wheel', wheel, { passive: true });
    return () => {
      window.removeEventListener('wheel', wheel);
      camera.zoom = 1;
      camera.updateProjectionMatrix();
    };
  }, [camera]);
  useFrame((_, dt) => {
    const key = lensGame();
    const want = key ? lensOf(zoomStep(key, Math.min(dt, 0.1)), camera.fov) : 1;
    if (Math.abs(camera.zoom - want) < 1e-4) return;
    camera.zoom = want;
    camera.updateProjectionMatrix();
  });
  return null;
}
