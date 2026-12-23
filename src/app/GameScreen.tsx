import { lazy, Suspense, useEffect, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { CampusScene } from '../game/CampusScene';
import { QualityDriver } from '../game/QualityDriver';
import { RealWorld } from '../game/RealWorld';
import { PlayerRig } from '../game/PlayerRig';
import { Npcs } from '../game/Npcs';
import { Fixtures } from '../game/Fixtures';
import { TaskDriver } from '../game/TaskDriver';
import { MiniGameHost } from '../game/MiniGameHost';
import { AudioDriver } from '../game/AudioDriver';
import {
  GameErrorBoundary,
  LoadingScreen,
  NoWebGL,
} from '../ui/ReleaseScreens';
import { webglAvailable } from '../ui/release-helpers';
import { MiniGameHud } from '../ui/MiniGameHud';
import { Environment } from '../game/Environment';
import { Weather } from '../game/Weather';
import { Interiors } from '../game/Interiors';
import { EntryFade } from '../ui/EntryFade';
import { FpsMeter } from '../ui/FpsMeter';
import { Hud } from '../ui/Hud';
import { InviteCard } from '../ui/InviteCard';
import { TimePanel } from '../ui/TimePanel';
import { Overlays } from '../ui/Overlays';
import { usePlayerStore } from '../state/player-store';
import { useAppStore } from '../state/app-store';
import { useDebugStore } from '../state/debug-store';
import { useSceneStore } from '../state/scene-store';
import { loadedCampus } from '../world/campus';
import { campusCamera } from '../systems/campus-geometry';

const Mystery = lazy(() => import('../mystery/MysteryScene'));
const MysteryHud = lazy(() => import('../mystery/MysteryHud'));

const DevOverlay = import.meta.env.DEV
  ? lazy(() => import('../dev/DevOverlay'))
  : null;
const MetricsSampler = import.meta.env.DEV
  ? lazy(() => import('../dev/MetricsSampler'))
  : null;

const camera = campusCamera(loadedCampus.campus);
const AUTOSAVE_SECONDS = 60;

/** The 3D game with HUD and overlays; remounted for each new game/continue. */
export function GameScreen() {
  const mode = usePlayerStore((s) => s.mode);
  const overlay = useAppStore((s) => s.overlay);
  const placeholders = useDebugStore((s) => s.confidenceColors);
  const scale = useSceneStore((s) => s.scale);
  // What loads later must not slow the way into the campus.
  const worldReady = useSceneStore((s) => s.worldReady);
  const [webgl] = useState(webglAvailable);

  // Autosave every minute and whenever the page is hidden or closed.
  useEffect(() => {
    const save = () => useAppStore.getState().saveNow();
    const timer = window.setInterval(save, AUTOSAVE_SECONDS * 1000);
    const hidden = () => {
      if (document.visibilityState === 'hidden') save();
    };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', save);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', save);
    };
  }, []);

  if (!webgl)
    return (
      <main className="app-shell">
        <NoWebGL />
      </main>
    );
  return (
    <main>
      <GameErrorBoundary>
        <Canvas
          camera={camera}
          dpr={scale}
          gl={{ powerPreference: 'high-performance' }}
          onCreated={({ gl }) => {
            // Asking for each shader's error log makes the game wait for it.
            gl.debug.checkShaderErrors = import.meta.env.DEV;
            // After sleep or a driver reset the graphics chip has forgotten
            // the reflections and the pictures of the far trees.
            gl.domElement.addEventListener('webglcontextrestored', () =>
              useAppStore.getState().rebuildWorld(),
            );
          }}
          aria-label="FAST Lahore campus in 3D"
          shadows
        >
          <Environment />
          <Weather />
          <QualityDriver />
          <RealWorld visible={!placeholders} />
          <CampusScene />
          <Interiors />
          <PlayerRig />
          <Npcs />
          <Fixtures />
          <TaskDriver />
          <MiniGameHost />
          <AudioDriver />
          {worldReady && (
            <Suspense fallback={null}>
              <Mystery />
            </Suspense>
          )}
          {MetricsSampler && (
            <Suspense fallback={null}>
              <MetricsSampler />
            </Suspense>
          )}
        </Canvas>
        {/* Inside: after a crash it must not cover the error message. */}
        <LoadingScreen />
      </GameErrorBoundary>
      {mode === 'first' && !overlay && (
        <div className="crosshair" aria-hidden />
      )}
      <EntryFade />
      <MiniGameHud />
      <Hud />
      <InviteCard />
      {worldReady && (
        <Suspense fallback={null}>
          <MysteryHud />
        </Suspense>
      )}
      <FpsMeter />
      <TimePanel />
      <Overlays />
      {DevOverlay && (
        <Suspense fallback={null}>
          <DevOverlay />
        </Suspense>
      )}
    </main>
  );
}
