import { lazy, Suspense, useEffect, useLayoutEffect, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { CampusScene } from '../game/CampusScene';
import { Curtain } from '../game/Curtain';
import { QualityDriver } from '../game/QualityDriver';
import { RealWorld } from '../game/RealWorld';
import { PlayerRig } from '../game/PlayerRig';
import { Npcs } from '../game/Npcs';
import { Fixtures } from '../game/Fixtures';
import { GlassDoors } from '../game/GlassDoors';
import { TaskDriver } from '../game/TaskDriver';
import { MiniGameHost } from '../game/MiniGameHost';
import { Zoom } from '../game/Zoom';
import { Guide } from '../game/Guide';
import { PhoneCamera } from '../game/PhoneCamera';
import { AudioDriver } from '../game/AudioDriver';
import { QuietSpot } from '../game/QuietSpot';
import { Greetings } from '../game/Greetings';
import {
  GameErrorBoundary,
  LoadingScreen,
  NoWebGL,
} from '../ui/ReleaseScreens';
import { webglAvailable } from '../ui/release-helpers';
import { MiniGameHud } from '../ui/MiniGameHud';
import { startFetching } from '../minigames/ahead';
import { Environment } from '../game/Environment';
import { Weather } from '../game/Weather';
import { Interiors } from '../game/Interiors';
import { EntryFade } from '../ui/EntryFade';
import { FpsMeter } from '../ui/FpsMeter';
import { Hud } from '../ui/Hud';
import { OpeningHud } from '../opening/OpeningHud';
import { useOpeningStore } from '../opening/store';
import { FaithNotes } from '../ui/FaithNotes';
import { GreetingLine } from '../ui/GreetingLine';
import { InviteCard } from '../ui/InviteCard';
import { StoryOffers } from '../stories/StoryOffers';
import { GuideCard, PlayPrompt, TravelFade } from '../ui/GuideCard';
import { PhoneExtras } from '../ui/phone/PhoneExtras';
import { WorldOffers } from '../ui/world/WorldOffers';
import { TimePanel } from '../ui/TimePanel';
import { CameraFx, CameraRest } from '../fx/CameraFx';
import { ScreenFx } from '../fx/ScreenFx';
import { GameEscMenu, GoalLine, StartCard } from '../ui/StartCard';
import { Overlays } from '../ui/Overlays';
import '../ui/corner.css';
import { usePlayerStore } from '../state/player-store';
import { useAppStore } from '../state/app-store';
import { useDebugStore } from '../state/debug-store';
import { drawnScale, useSceneStore } from '../state/scene-store';
import { loadedCampus } from '../world/campus';
import { campusCamera } from '../systems/campus-geometry';
import { workBeside } from '../systems/slices';
import { FriendsButton, useFriendsStore } from '../multiplayer/open';
import { FriendsWish } from '../ui/title/FriendsWish';

// Asked for after the campus stands, so the way into the game stays as short.
const Mystery = lazy(() => import('../mystery/MysteryScene'));
const MysteryHud = lazy(() => import('../mystery/MysteryHud'));
const GroupPhoto = lazy(() => import('../group-photo/GroupPhotoScene'));
const GroupPhotoHud = lazy(() => import('../group-photo/GroupPhotoHud'));
// Only once the player opens it: playing alone asks for nothing of it.
const MultiplayerScene = lazy(() => import('../multiplayer/MultiplayerScene'));
const MultiplayerHud = lazy(() => import('../multiplayer/MultiplayerHud'));
const Driving = lazy(() => import('../driving/Driving'));
const DrivingHud = lazy(() => import('../driving/DrivingHud'));
const Fight = lazy(() => import('../fight/FightScene'));
const FightHud = lazy(() => import('../fight/FightHud'));
const ConductHud = lazy(() => import('../ui/ConductHud'));
const HealthHud = lazy(() => import('../ui/HealthHud'));
const Accident = lazy(() => import('../ui/Accident'));
const MiniMap = lazy(() => import('../ui/MiniMap'));

const DevOverlay = import.meta.env.DEV
  ? lazy(() => import('../dev/DevOverlay'))
  : null;
const MetricsSampler = import.meta.env.DEV
  ? lazy(() => import('../dev/MetricsSampler'))
  : null;

const camera = campusCamera(loadedCampus.campus);
const AUTOSAVE_SECONDS = 60;

/**
 * The 3D game with HUD and overlays; remounted for each new game/continue.
 * Behind the title and registration pages it already loads the campus, in small
 * pieces and without a picture: see `useHeadStart`.
 */
export function GameScreen() {
  const playing = useAppStore((s) => s.screen === 'game');
  const placeholders = useDebugStore((s) => s.confidenceColors);
  const scale = useSceneStore(drawnScale);
  const worldReady = useSceneStore((s) => s.worldReady);
  const friends = useFriendsStore((s) => s.on);
  const [webgl] = useState(webglAvailable);

  // Before the start everything waits for the page in front.
  useLayoutEffect(() => {
    workBeside(!playing);
    if (!playing) useAppStore.getState().expectGame();
    return () => workBeside(false);
  }, [playing]);

  // Autosave every minute and whenever the page is hidden or closed.
  useEffect(() => {
    if (!playing) return;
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
  }, [playing]);

  if (!webgl)
    return playing ? (
      <main className="app-shell">
        <NoWebGL />
      </main>
    ) : null;
  return (
    <main className={playing ? undefined : 'behind'} aria-hidden={!playing}>
      <GameErrorBoundary quiet={!playing}>
        <Canvas
          camera={camera}
          frameloop={playing ? 'always' : 'demand'}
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
          <CameraRest />
          <Curtain />
          <Environment />
          <Weather />
          <QualityDriver />
          <RealWorld visible={!placeholders} />
          <CampusScene />
          <Interiors />
          {playing && <PlayerRig />}
          <Npcs />
          <Fixtures />
          <GlassDoors />
          {playing && (
            <>
              <TaskDriver />
              <MiniGameHost />
              <Zoom />
              <Guide />
              <PhoneCamera />
              <AudioDriver />
              <QuietSpot />
              <Greetings />
              {worldReady && (
                <Suspense fallback={null}>
                  <Mystery />
                  <GroupPhoto />
                  <Driving />
                  <Fight />
                </Suspense>
              )}
              {worldReady && friends && (
                <Suspense fallback={null}>
                  <MultiplayerScene />
                </Suspense>
              )}
              <CameraFx />
            </>
          )}
          {MetricsSampler && (
            <Suspense fallback={null}>
              <MetricsSampler />
            </Suspense>
          )}
        </Canvas>
        {/* Inside: after a crash it must not cover the error message. */}
        {playing && <LoadingScreen />}
      </GameErrorBoundary>
      {playing && <Screens />}
    </main>
  );
}

/** What lies over the picture during play. */
function Screens() {
  const mode = usePlayerStore((s) => s.mode);
  const worldReady = useSceneStore((s) => s.worldReady);
  const overlay = useAppStore((s) => s.overlay);
  const friends = useFriendsStore((s) => s.on);
  const opening = useOpeningStore((s) => s.on);
  // Only in the published game: in development every file is a request of its own.
  useEffect(
    () => (worldReady && import.meta.env.PROD ? startFetching() : undefined),
    [worldReady],
  );
  // The opening is a film: nothing of the campus lies over it.
  if (opening)
    return (
      <>
        <ScreenFx />
        <OpeningHud />
        <GameEscMenu />
        <Overlays />
      </>
    );
  return (
    <>
      {mode === 'first' && !overlay && (
        <div className="crosshair" aria-hidden />
      )}
      <ScreenFx />
      <EntryFade />
      <MiniGameHud />
      <GoalLine />
      <StartCard />
      <GameEscMenu />
      <Hud />
      <InviteCard />
      <PlayPrompt />
      <GuideCard />
      <TravelFade />
      <PhoneExtras />
      <FaithNotes />
      <GreetingLine />
      <StoryOffers />
      {worldReady && (
        <Suspense fallback={null}>
          <MysteryHud />
          <GroupPhotoHud />
          <DrivingHud />
          <FightHud />
          <ConductHud />
          <MiniMap />
          <HealthHud />
          <Accident />
        </Suspense>
      )}
      {worldReady && <FriendsButton />}
      {worldReady && <FriendsWish />}
      {worldReady && friends && (
        <Suspense fallback={null}>
          <MultiplayerHud />
        </Suspense>
      )}
      <WorldOffers />
      <FpsMeter />
      <TimePanel />
      <Overlays />
      {DevOverlay && (
        <Suspense fallback={null}>
          <DevOverlay />
        </Suspense>
      )}
    </>
  );
}
