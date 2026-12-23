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
import { Interiors } from '../game/Interiors';
import { EntryFade } from '../ui/EntryFade';
import { FpsMeter } from '../ui/FpsMeter';
import { Hud } from '../ui/Hud';
import { TimePanel } from '../ui/TimePanel';
import { Overlays } from '../ui/Overlays';
import { TitleScreen } from '../ui/TitleScreen';
import { RegisterScreen } from '../ui/RegisterScreen';
import { usePlayerStore } from '../state/player-store';
import { useAppStore } from '../state/app-store';
import { useDebugStore } from '../state/debug-store';
import { useSceneStore } from '../state/scene-store';
import { loadedCampus } from '../world/campus';
import { warmUp } from '../world/warm-up';
import { campusCamera } from '../systems/campus-geometry';

const DevOverlay = import.meta.env.DEV
  ? lazy(() => import('../dev/DevOverlay'))
  : null;
const MetricsSampler = import.meta.env.DEV
  ? lazy(() => import('../dev/MetricsSampler'))
  : null;
const Tracer = import.meta.env.DEV
  ? lazy(() => import('../dev/tracer/Tracer'))
  : null;
const CharacterPreview = import.meta.env.DEV
  ? lazy(() => import('../dev/characters/CharacterPreview'))
  : null;

const camera = campusCamera(loadedCampus.campus);
const AUTOSAVE_SECONDS = 60;

/** The 3D game with HUD and overlays; remounted for each new game/continue. */
function GameScreen() {
  const mode = usePlayerStore((s) => s.mode);
  const overlay = useAppStore((s) => s.overlay);
  const placeholders = useDebugStore((s) => s.confidenceColors);
  const scale = useSceneStore((s) => s.scale);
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
          }}
          aria-label="FAST Lahore campus in 3D"
          shadows
        >
          <Environment />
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

export function App() {
  const screen = useAppStore((s) => s.screen);
  const session = useAppStore((s) => s.session);
  const playing = screen === 'game';
  useEffect(
    () => (import.meta.env.PROD && !playing ? warmUp() : undefined),
    [playing],
  );
  if (Tracer && window.location.pathname === '/dev/tracer')
    return (
      <Suspense fallback={<p>Loading tracer…</p>}>
        <Tracer />
      </Suspense>
    );
  if (CharacterPreview && window.location.pathname === '/dev/characters')
    return (
      <Suspense fallback={<p>Loading characters…</p>}>
        <CharacterPreview />
      </Suspense>
    );
  if (screen === 'title') return <TitleScreen />;
  if (screen === 'register') return <RegisterScreen />;
  return <GameScreen key={session} />;
}
