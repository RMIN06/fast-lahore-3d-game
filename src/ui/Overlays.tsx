import { lazy, Suspense, useEffect, useState } from 'react';
import { useAppStore } from '../state/app-store';
import { SettingsPanel } from './SettingsPanel';
import { CampusMap, MapLegend } from './CampusMap';
import { loadedCampus } from '../world/campus';
import { GamesTab, MessagesTab, TasksTab, TimetableTab } from './PhoneTabs';
import { DialogueBox } from './DialogueBox';
import { ControlsPanel } from './ReleaseScreens';
import { useClockStore } from '../state/clock-store';
import { usePhoneStore } from '../state/phone-store';
import { useTilt } from './motion';
import { PhoneIcon } from './PhoneIcon';
import { AppsTab } from './phone/AppsTab';
import './phone/apps.css';

const MysteryPanel = lazy(() => import('../mystery/MysteryPanel'));

/** Pause menu (PRD §5): resume, save, settings, time controls, exit to title. */
function PauseMenu() {
  const setOverlay = useAppStore((s) => s.setOverlay);
  const saveNow = useAppStore((s) => s.saveNow);
  const exitToTitle = useAppStore((s) => s.exitToTitle);
  const message = useAppStore((s) => s.saveMessage);
  return (
    <section className="panel pause" role="dialog" aria-label="Pause menu">
      <h2>Paused</h2>
      <div className="menu">
        <button className="primary" onClick={() => setOverlay(null)}>
          Resume
        </button>
        <button onClick={() => saveNow()}>Save</button>
        <button onClick={() => setOverlay('settings')}>Settings</button>
        <button onClick={() => setOverlay('time')}>Time controls</button>
        <button onClick={() => setOverlay('controls')}>Controls</button>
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

const TABS = [
  'Map',
  'Timetable',
  'Messages',
  'Tasks',
  'Games',
  'Apps',
] as const;

/** Phone (GAMEPLAY_SPEC §5): map, timetable, messages, tasks, settings. */
function Phone() {
  // With an app open the phone comes out of the pocket at that app.
  const app = usePhoneStore((s) => s.app);
  const [tab, setTab] = useState<(typeof TABS)[number]>(app ? 'Apps' : 'Map');
  useEffect(() => {
    if (app) setTab('Apps');
  }, [app]);
  const setOverlay = useAppStore((s) => s.setOverlay);
  const profile = useAppStore((s) => s.profile);
  const department = loadedCampus.campus.departments.find(
    (d) => d.id === profile?.departmentId,
  );
  const tilt = useTilt<HTMLElement>();
  const [day, time] = useClockStore((s) => s.label).split(' ');
  return (
    <section className="phone" role="dialog" aria-label="Phone" ref={tilt}>
      <div className="phone__back" aria-hidden />
      <div className="phone__body">
        <p className="phone__status" aria-hidden>
          <span>{time}</span>
          <i />
          <span>{day}</span>
        </p>
        <h2>
          <span className="gone">Phone</span>
          <span aria-hidden>{tab}</span>
        </h2>
        <div
          role="tabpanel"
          aria-label={tab}
          className={`phone__app phone__app--${tab.toLowerCase()}`}
          key={tab}
        >
          {tab === 'Map' && <CampusMap />}
          {tab === 'Timetable' && (
            <TimetableTab department={department?.name ?? 'Your department'} />
          )}
          {tab === 'Messages' && <MessagesTab />}
          {tab === 'Tasks' && <TasksTab />}
          {tab === 'Games' && <GamesTab />}
          {tab === 'Apps' && <AppsTab />}
        </div>
        <div role="tablist" className="phone__tabs">
          {TABS.map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
            >
              <PhoneIcon name={t} />
              {t}
            </button>
          ))}
          <button onClick={() => setOverlay('settings')}>
            <PhoneIcon name="Settings" />
            Settings
          </button>
        </div>
        <p className="phone__close">P or Esc to close.</p>
      </div>
      <div className="phone__shine" aria-hidden />
    </section>
  );
}

/** Full-screen campus map (M). */
function MapOverlay() {
  return (
    <section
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
