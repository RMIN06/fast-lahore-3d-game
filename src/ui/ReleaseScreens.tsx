import { Component, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { controlsTable } from './release-helpers';
import { useAppStore } from '../state/app-store';
import { useNpcStore } from '../state/npc-store';
import { usePlayerStore } from '../state/player-store';
import { useSceneStore } from '../state/scene-store';

// M14 release screens: loading (with steps and the measured load time),
// error handling, credits and the controls help (built from the one input
// map, so it never drifts from the real bindings).

export function ControlsPanel({ onClose }: { onClose: () => void }) {
  return (
    <section className="panel" role="dialog" aria-label="Controls">
      <h2>Controls</h2>
      {(['explore', 'minigame'] as const).map((context) => (
        <table key={context} className="controls-table">
          <caption>
            {context === 'explore' ? 'On campus' : 'In a mini-game'}
          </caption>
          <tbody>
            {controlsTable(context).map((row) => (
              <tr key={row.action}>
                <th>{row.keys}</th>
                <td>{row.action}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ))}
      <p className="panel__hint">
        Mouse looks around (click the view to capture it). 1–9 answer in
        conversations, quizzes and menus.
      </p>
      <button onClick={onClose}>Back</button>
    </section>
  );
}

export function CreditsPanel({ onClose }: { onClose: () => void }) {
  return (
    <section className="panel credits" role="dialog" aria-label="Credits">
      <h2>Credits</h2>
      <p>
        <strong>FAST Lahore Campus</strong>: a fan-made, single-player
        walkthrough of the FAST NUCES Lahore campus. Not an official FAST NUCES
        product. Registration is fictional and stays in your browser.
      </p>
      <h3>Campus data</h3>
      <ul>
        <li>
          Student campus map by <strong>Abdul Moiez</strong> (FAST CS&apos;22),
          used as a design input for the site plan.
        </li>
        <li>Map data © OpenStreetMap contributors (ODbL 1.0).</li>
        <li>
          Building and ground outlines traced from imagery. Source: Esri, Maxar,
          Earthstar Geographics, and the GIS User Community.
        </li>
        <li>
          Buildings, gardens and signs follow photos shared by the campus
          community. Floor plans, room interiors, timetables and opening hours
          are realistic guesses.
        </li>
      </ul>
      <h3>Made with</h3>
      <ul>
        <li>three.js, React Three Fiber and drei (MIT)</li>
        <li>Rapier physics (Apache-2.0) · recast-navigation (MIT)</li>
        <li>React, Zustand, Zod, Vite (MIT)</li>
      </ul>
      <h3>Art and sound</h3>
      <p>
        Buildings, gardens, vehicles and furniture were modelled for this game
        in Blender. All sound is made in code. Everyone on campus is invented:
        no real student was photographed or copied.
      </p>
      <ul>
        <li>People: MakeHuman and MPFB (CC0)</li>
        <li>Movement: Quaternius Universal Animation Library (CC0)</li>
        <li>Ground, wood and stone photo textures: Poly Haven (CC0)</li>
        <li>Model compression: Draco (Apache-2.0)</li>
      </ul>
      <button onClick={onClose}>Back</button>
    </section>
  );
}

export function NoWebGL() {
  const setScreen = useAppStore((s) => s.setScreen);
  return (
    <section className="panel" role="alert" aria-label="WebGL unavailable">
      <h2>3D graphics are not available</h2>
      <p>
        This browser could not start WebGL, which the campus needs. Try an
        up-to-date Chrome, Edge or Firefox, and check that hardware acceleration
        is turned on.
      </p>
      <button onClick={() => setScreen('title')}>Back to title</button>
    </section>
  );
}

interface BoundaryState {
  error?: Error;
}

/** Catches render errors in the game and offers a way out. */
export class GameErrorBoundary extends Component<
  { children: ReactNode },
  BoundaryState
> {
  state: BoundaryState = {};

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <section
        className="panel"
        role="alert"
        aria-label="Something went wrong"
        data-testid="game-error"
      >
        <h2>Something went wrong</h2>
        <p>The game hit an unexpected error. Your last save is safe.</p>
        <pre className="error-detail">{this.state.error.message}</pre>
        <div className="menu">
          <button onClick={() => window.location.reload()}>Reload</button>
          <button
            onClick={() => {
              this.setState({ error: undefined });
              useAppStore.getState().exitToTitle();
            }}
          >
            Back to title
          </button>
        </div>
      </section>
    );
  }
}

/** Loading screen until the campus, physics, the navmesh and NPCs are ready. */
export function LoadingScreen() {
  const ready = usePlayerStore((s) => s.ready);
  const npcs = useNpcStore((s) => s.status);
  const world = useSceneStore((s) => s.worldReady);
  const built = useSceneStore((s) => Math.round((100 * s.loaded) / s.total));
  const [started] = useState(() => performance.now());
  const [loadMs, setLoadMs] = useState<number>();
  const done = ready && world && npcs !== 'loading';
  useEffect(() => {
    if (done && loadMs === undefined) {
      const ms = Math.round(performance.now() - started);
      setLoadMs(ms);
      (window as unknown as { __loadMs?: number }).__loadMs = ms;
    }
  }, [done, loadMs, started]);
  if (done)
    return loadMs !== undefined ? (
      <span hidden data-testid="load-ms">
        {loadMs}
      </span>
    ) : null;
  const steps = [
    [`Buildings and gardens ${world ? '' : `${built}%`}`, world],
    ['Ground and doors', ready],
    ['People and their day', npcs !== 'loading'],
  ] as const;
  return (
    <section
      className="loading-screen"
      role="status"
      aria-label="Loading"
      data-testid="loading"
    >
      <h2>Loading campus…</h2>
      <ul>
        {steps.map(([label, ok]) => (
          <li key={label} className={ok ? 'done' : ''}>
            {ok ? '✓' : '…'} {label}
          </li>
        ))}
      </ul>
    </section>
  );
}
