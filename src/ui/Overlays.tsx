import { lazy, Suspense } from 'react';
import { useAppStore } from '../state/app-store';
import { SettingsPanel } from './SettingsPanel';
import { CampusMap, MapLegend } from './CampusMap';
import { DialogueBox } from './DialogueBox';
import { ControlsPanel } from './ReleaseScreens';
import { GameChooser } from './GuideCard';
import { Phone } from './phone/Phone';
import { useSide } from './side';
import { useFriendsStore } from '../multiplayer/open';

const MysteryPanel = lazy(() => import('../mystery/MysteryPanel'));

/** Pause menu (PRD §5): resume, save, settings, time controls, exit to title. */
function PauseMenu() {
  const setOverlay = useAppStore((s) => s.setOverlay);
  const saveNow = useAppStore((s) => s.saveNow);
  const exitToTitle = useAppStore((s) => s.exitToTitle);
  const message = useAppStore((s) => s.saveMessage);
  const side = useSide<HTMLElement>();
  return (
    <section
      ref={side}
      className="panel pause"
      role="dialog"
      aria-label="Pause menu"
    >
      <h2>Paused</h2>
      <div className="menu">
        <button className="primary" onClick={() => setOverlay(null)}>
          Resume
        </button>
        <button onClick={() => saveNow()}>Save</button>
        <button onClick={() => setOverlay('settings')}>Settings</button>
        <button onClick={() => setOverlay('time')}>Time controls</button>
        <button onClick={() => setOverlay('controls')}>Controls</button>
        <button onClick={() => void useFriendsStore.getState().open()}>
          Play with friends
        </button>
        <button className="leave" onClick={() => exitToTitle()}>
          Exit to title
        </button>
      </div>
      {message && (
        <p className="panel__hint" role="status" data-testid="save-message">
          {message}
        </p>
      )}
      <p className="panel__hint">
        Game time is paused while this menu is open.
      </p>
    </section>
  );
}

/** Full-screen campus map (M). */
function MapOverlay() {
  const side = useSide<HTMLElement>();
  return (
    <section
      ref={side}
      className="map-overlay"
      role="dialog"
      aria-label="Campus map overlay"
    >
      <CampusMap large />
      <div className="map-overlay__side">
        <MapLegend />
        <p className="panel__hint">M or Esc to close.</p>
      </div>
    </section>
  );
}

export function Overlays() {
  const overlay = useAppStore((s) => s.overlay);
  const setOverlay = useAppStore((s) => s.setOverlay);
  if (overlay === 'pause') return <PauseMenu />;
  if (overlay === 'settings')
    return <SettingsPanel onClose={() => setOverlay('pause')} />;
  if (overlay === 'phone') return <Phone />;
  if (overlay === 'map') return <MapOverlay />;
  if (overlay === 'play') return <GameChooser />;
  if (overlay === 'dialogue') return <DialogueBox />;
  if (overlay === 'controls')
    return <ControlsPanel onClose={() => setOverlay('pause')} />;
  if (overlay === 'mystery')
    return (
      <Suspense fallback={null}>
        <MysteryPanel />
      </Suspense>
    );
  return null;
}
