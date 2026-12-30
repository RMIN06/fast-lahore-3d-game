import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { PerspectiveCamera } from 'three';
import { useOpeningStore } from '../opening/store';
import { curtainOpen } from '../state/curtain';
import { useAppStore } from '../state/app-store';
import { usePlayerStore } from '../state/player-store';
import { drawnScale, useSceneStore } from '../state/scene-store';
import { useWorldStore } from '../state/world-store';
import { presetOf, setAutomaticStep } from '../systems/presets';
import {
  bestStep,
  QUALITY_KEY,
  QualityGovernor,
  remember,
  SHARES,
  startingPoint,
  STEPS,
} from '../systems/quality';

const stored = () => {
  try {
    return window.localStorage.getItem(QUALITY_KEY);
  } catch {
    return null; // private mode: measure again each visit
  }
};

/** Never more pixels than the screen has. */
const sharpest = (scale: number) =>
  Math.min(window.devicePixelRatio || 1, scale);

/** Watches real frame times and keeps the picture as good as stays smooth. */
export function QualityDriver() {
  const { gl, camera } = useThree();
  const setDpr = useThree((s) => s.setDpr);
  const settings = useAppStore((s) => s.settings);
  const { graphics, targetFps = 60 } = settings;
  const quality = presetOf(settings);
  const step = useSceneStore((s) => s.step);
  const free = usePlayerStore((s) => s.mode === 'free');
  const { governor, gpu } = useMemo(() => {
    const context = gl.getContext();
    const info = context.getExtension('WEBGL_debug_renderer_info');
    const gpu = String(
      context.getParameter(
        info ? info.UNMASKED_RENDERER_WEBGL : context.RENDERER,
      ),
    );
    const governor = new QualityGovernor({
      ...startingPoint(gpu, stored()),
      most: bestStep(gpu),
    });
    setAutomaticStep(governor.step);
    return { governor, gpu };
  }, [gl]);

  /**
   * At once, before the picture of this frame is drawn: a canvas that gets its
   * new size after the drawing is shown empty for one picture.
   */
  const draw = (
    change: Partial<{ step: number; share: number; scale: number }>,
  ) => {
    useSceneStore.setState(change);
    setDpr(drawnScale(useSceneStore.getState()));
  };

  useEffect(() => governor.aim(targetFps), [governor, targetFps]);

  // Only Automatic takes pixels away, and never from a sharpness the player chose.
  const fine = graphics === 'auto' && !settings.detail?.sharpness;
  useEffect(() => {
    governor.fine = fine;
    governor.share = 0;
    useSceneStore.setState({ share: 1 });
  }, [governor, fine]);

  useEffect(() => {
    useSceneStore.setState({ step: governor.step });
    governor.pause(4000);
    const pause = () => governor.pause(2500);
    document.addEventListener('visibilitychange', pause);
    window.addEventListener('focus', pause);
    // Entering a building or opening a menu streams things in: wait, then measure.
    const stops = [
      useWorldStore.subscribe((s, p) => {
        if (s.location.buildingId !== p.location.buildingId) pause();
      }),
      useAppStore.subscribe((s, p) => {
        if (s.overlay !== p.overlay) pause();
      }),
    ];
    return () => {
      document.removeEventListener('visibilitychange', pause);
      window.removeEventListener('focus', pause);
      stops.forEach((stop) => stop());
    };
  }, [governor]);

  useEffect(() => {
    // The canvas takes it as a prop: set only here, a menu would reset it.
    useSceneStore.setState({ scale: sharpest(quality.scale) });
    const lens = camera as PerspectiveCamera;
    lens.far = free ? 2000 : quality.viewDistance; // the overview shows the whole campus
    lens.updateProjectionMatrix();
  }, [quality, step, camera, free]);

  useFrame((_, delta) => {
    if (graphics !== 'auto') return;
    // Browsers slow a covered or unfocused window down to about 2 FPS. That says
    // nothing about this computer.
    if (document.hidden || !document.hasFocus()) return governor.pause(2500);
    if (!curtainOpen()) return governor.pause(3000);
    governor.held = useOpeningStore.getState().on;
    const next = governor.sample(delta * 1000);
    const share = SHARES[governor.share]!;
    if (next === undefined) {
      if (share !== useSceneStore.getState().share) draw({ share });
      return;
    }
    // The film's shaders are built in the background: measure after that.
    if (quality.post !== STEPS[next]!.post) governor.pause(8000);
    setAutomaticStep(next);
    draw({ step: next, share, scale: sharpest(presetOf(settings).scale) });
    try {
      window.localStorage.setItem(QUALITY_KEY, remember(gpu, governor));
    } catch {
      // Storage is full or blocked: it only means measuring again next time.
    }
  });
  return null;
}
