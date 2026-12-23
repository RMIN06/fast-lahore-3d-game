import { useEffect, useState } from 'react';
import { clearSave, useAppStore } from '../state/app-store';
import { SettingsPanel } from './SettingsPanel';
import { ControlsPanel, CreditsPanel } from './ReleaseScreens';
import { loadedCampus } from '../world/campus';
import { DAYS, formatTime } from '../systems/time';
import { useTilt } from './motion';
import { Backdrop } from './title/Backdrop';
import letters from './title/letters.webp';

const PANELS = [
  ['settings', 'Settings'],
  ['controls', 'Controls'],
  ['credits', 'Credits'],
] as const;

/** Title (PRD §5): Continue restores the local save; New game goes to registration. */
export function TitleScreen() {
  const setScreen = useAppStore((s) => s.setScreen);
  const continueGame = useAppStore((s) => s.continueGame);
  const peekSave = useAppStore((s) => s.peekSave);
  const message = useAppStore((s) => s.saveMessage);
  const clock = useAppStore((s) => s.settings.clock);
  const [panel, setPanel] = useState<(typeof PANELS)[number][0]>();
  const close = () => setPanel(undefined);
  const [, refresh] = useState(0);
  const tilt = useTilt<HTMLDivElement>();
  const save = peekSave();
  const saved = save?.ok ? save.save : undefined;
  const department = saved
    ? loadedCampus.campus.departments.find(
        (d) => d.id === saved.profile.departmentId,
      )?.name
    : undefined;

  useEffect(() => {
    if (!panel) return;
    const key = (event: KeyboardEvent) => {
      if (event.code === 'Escape') setPanel(undefined);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [panel]);

  return (
    <div
      className={`screen title-screen${panel ? ' title-screen--panel' : ''}`}
      ref={tilt}
    >
      <Backdrop zoom={panel ? 1.16 : 1.05} />
      <div className="title-card">
        <h1 className="title-letters">
          <img src={letters} alt="FAST Lahore Campus" draggable={false} />
        </h1>
        <p className="title-lead">A walk through one day of campus life.</p>
        <p className="title-lead title-touch">
          You need a keyboard and a mouse: please open it on a computer.
        </p>
        <div className="menu title-menu">
          <button
            className={saved ? 'primary' : undefined}
            disabled={!saved}
            onClick={() => continueGame()}
            data-testid="continue"
          >
            Continue
          </button>
          {saved && (
            <p className="title-save" data-testid="save-summary">
              {saved.profile.displayName || saved.profile.rollNumber} ·{' '}
              {department ?? saved.profile.departmentId} ·{' '}
              {clock === 'fast'
                ? `${DAYS[saved.time.day]} ${formatTime(saved.time.minutes)}`
                : 'Lahore time'}
            </p>
          )}
          {save && !save.ok && (
            <p className="title-save title-save--bad" role="alert">
              Saved game could not be loaded: {save.error}
            </p>
          )}
          <button
            className={saved ? undefined : 'primary'}
            onClick={() => setScreen('register')}
          >
            New game
          </button>
          {saved && (
            <p className="title-save">New game replaces your saved game.</p>
          )}
          <div className="title-row">
            {PANELS.map(([id, label]) => (
              <button
                key={id}
                aria-expanded={panel === id}
                onClick={() => setPanel(panel === id ? undefined : id)}
              >
                {label}
              </button>
            ))}
          </div>
          {saved && (
            <button
              className="link"
              onClick={() => {
                clearSave();
                refresh((n) => n + 1);
              }}
            >
              Delete save
            </button>
          )}
          {message && <p className="title-save">{message}</p>}
        </div>
      </div>
      {panel === 'settings' && <SettingsPanel onClose={close} />}
      {panel === 'controls' && <ControlsPanel onClose={close} />}
      {panel === 'credits' && <CreditsPanel onClose={close} />}
      <p className="title-legal">
        Fan-made, not an official FAST NUCES product. Your details stay in this
        browser. Map data © OpenStreetMap contributors; outlines traced from
        Esri World Imagery.
      </p>
    </div>
  );
}
