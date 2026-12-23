import { lazy, Suspense, useMemo } from 'react';
import { usePhoneStore } from '../../state/phone-store';
import { PHONE_APPS } from './apps';

/** The phone's home: a tile for each app, or the app that is open. */
export function AppsTab() {
  const open = usePhoneStore((s) => s.app);
  const openApp = usePhoneStore((s) => s.openApp);
  const app = PHONE_APPS.find((a) => a.id === open);
  const App = useMemo(() => app && lazy(app.load), [app]);
  if (app && App)
    return (
      <div
        className="phone-app"
        data-testid={`app-${app.id}`}
        data-arrows="start"
      >
        <button className="phone-app__back" onClick={() => openApp(undefined)}>
          ‹ Apps
        </button>
        <Suspense fallback={<p className="phone__lead">Opening…</p>}>
          <App close={() => openApp(undefined)} />
        </Suspense>
      </div>
    );
  if (!PHONE_APPS.length)
    return <p className="phone__lead">No apps are installed yet.</p>;
  return (
    <ul className="phone-apps">
      {PHONE_APPS.map((a) => (
        <li key={a.id}>
          <button data-testid={`open-${a.id}`} onClick={() => openApp(a.id)}>
            <svg
              viewBox="0 0 24 24"
              style={{ background: a.color }}
              fill="none"
              stroke="#fff"
              strokeWidth={1.7}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d={a.icon} />
            </svg>
            <strong>{a.title}</strong>
            <small>{a.about}</small>
          </button>
        </li>
      ))}
    </ul>
  );
}
