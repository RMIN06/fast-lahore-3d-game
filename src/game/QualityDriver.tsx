import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { PerspectiveCamera } from 'three';
import { useOpeningStore } from '../opening/store';
import { curtainOpen } from '../state/curtain';
import { useAppStore } from '../state/app-store';
import { usePlayerStore } from '../state/player-store';
import { useSceneStore } from '../state/scene-store';
import { useWorldStore } from '../state/world-store';
import { presetOf, setAutomaticStep } from '../systems/presets';
import {
  QUALITY_KEY,
  QualityGovernor,
  remember,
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

/** Watches real frame times and keeps the picture as good as stays smooth. */
export function QualityDriver() {
  const { gl, camera } = useThree();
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
    const governor = new QualityGovernor(startingPoint(gpu, stored()));
    setAutomaticStep(governor.step);
    return { governor, gpu };
  }, [gl]);

  useEffect(() => governor.aim(targetFps), [governor, targetFps]);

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
    const scale = Math.min(window.devicePixelRatio || 1, quality.scale);
    useSceneStore.setState({ scale });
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
    if (next === undefined) return;
    // The film's shaders are built in the background: measure after that.
    if (quality.post !== STEPS[next]!.post) governor.pause(8000);
    setAutomaticStep(next);
    useSceneStore.setState({ step: next });
    try {
      window.localStorage.setItem(QUALITY_KEY, remember(gpu, governor));
    } catch {
      // Storage is full or blocked: it only means measuring again next time.
    }
  });
  return null;
}
