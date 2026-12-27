import { Component, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { controlsTable, loadingShare, settling, TIPS } from './release-helpers';
import { secondsLeft, shareArrived } from '../world/downloads';
import { keepFirstView } from '../state/first-look';
import { useAppStore } from '../state/app-store';
import { useNpcStore } from '../state/npc-store';
import { usePlayerStore } from '../state/player-store';
import { useSceneStore } from '../state/scene-store';

// M14 release screens: loading (with steps and the measured load time),
// error handling, credits and the controls help (built from the one input
// map, so it never drifts from the real bindings).

const TABLES = {
  explore: 'On campus',
  drive: 'In a car or on a motorbike',
  minigame: 'In a mini-game',
};

export function ControlsPanel({ onClose }: { onClose: () => void }) {
  const arrowsTurn = useAppStore((s) => s.settings.arrowKeysTurn ?? false);
  return (
    <section className="panel" role="dialog" aria-label="Controls">
      <h2>Controls</h2>
      {(['explore', 'drive', 'minigame'] as const).map((context) => (
        <table key={context} className="controls-table">
          <caption>{TABLES[context]}</caption>
          <tbody>
            {controlsTable(context, arrowsTurn).map((row) => (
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
        conversations, quizzes and menus. G answers a salam. O opens Play with
        friends; in a room C says a ready phrase and Z is held to talk.
      </p>
      <p className="panel__hint">
        In the phone and in menus the arrows move from button to button and
        Enter presses it. On a slider, a list or a text field the arrows change
        its value; Tab moves on.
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
          used to lay out the campus.
        </li>
        <li>Map data © OpenStreetMap contributors (ODbL 1.0).</li>
        <li>
          Building and ground outlines traced from imagery. Source: Esri, Maxar,
          Earthstar Geographics, and the GIS User Community.
        </li>
        <li>
          Real weather:{' '}
          <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
            Weather data by Open-Meteo.com
          </a>{' '}
          (CC BY 4.0), turned into clouds, fog and rain by the game. Only the
          place of the campus is asked for, never yours.
        </li>
        <li>
          Quran text:{' '}
          <a href="https://tanzil.net" target="_blank" rel="noreferrer">
            Tanzil.net
          </a>{' '}
          (CC BY 3.0), shown unchanged. Translations via quran.com. Both, and
          the duas, through{' '}
          <a href="https://ummahapi.com" target="_blank" rel="noreferrer">
            UmmahAPI
          </a>
          . Arabic typeface: Amiri Quran (SIL Open Font License 1.1).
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
        <li>
          <a href="/licences.txt" target="_blank" rel="noreferrer">
            Licence texts of all libraries
          </a>
        </li>
      </ul>
      <h3>Art and sound</h3>
      <p>
        Buildings, gardens, vehicles and furniture were modelled for this game
        in Blender. The match commentators and the callers of the campus radio
        are invented people with computer voices. All other sound except the
        footsteps and the salams is made in code. Everyone on campus is
        invented: no real student was photographed or copied.
      </p>
      <ul>
        <li>People: MakeHuman and MPFB (CC0)</li>
        <li>Movement: Quaternius Universal Animation Library (CC0)</li>
        <li>Ground, wood and stone photo textures: Poly Haven (CC0)</li>
        <li>
          Footsteps: recordings from OpenGameArt by Fantozzi and Raassh (CC0)
        </li>
        <li>Salam voices: friends of the team, used with their permission</li>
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

interface BoundaryProps {
  children: ReactNode;
  /** The campus is only getting ready behind another page: an error waits for the start. */
  quiet?: boolean;
}

/** Catches render errors in the game and offers a way out. */
export class GameErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = {};

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  /** What failed on the quiet gets a fresh try when the player starts. */
  componentDidUpdate(before: BoundaryProps) {
    if (before.quiet && !this.props.quiet && this.state.error)
      this.setState({ error: undefined });
  }

  render() {
    if (!this.state.error) return this.props.children;
    if (this.props.quiet) return null;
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

/** True once the game has drawn a few frames in a row without a jerk (see `settling`). */
function useSettled(ready: boolean) {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!ready || settled) return;
    const calm = settling(performance.now());
    let frame = 0;
    const look = (now: number) => {
      if (calm(now)) setSettled(true);
      else frame = requestAnimationFrame(look);
    };
    frame = requestAnimationFrame(look);
    return () => cancelAnimationFrame(frame);
  }, [ready, settled]);
  return settled;
}

const LOOK_EVERY_MS = 250,
  TIP_EVERY_MS = 6000;

/** How far the campus is, and a tip to read meanwhile. */
function Progress({ world, ground }: { world: boolean; ground: boolean }) {
  const [share, setShare] = useState(0);
  const [tip, setTip] = useState(() => Math.floor(Math.random() * TIPS.length));
  useEffect(() => {
    const look = () => {
      const { loaded, total } = useSceneStore.getState();
      const now = loadingShare(shareArrived() ?? loaded / total, world, ground);
      setShare((before) => Math.max(before, now)); // it never goes back
    };
    look();
    const timer = setInterval(look, LOOK_EVERY_MS);
    return () => clearInterval(timer);
  }, [world, ground]);
  useEffect(() => {
    const timer = setInterval(() => setTip((t) => t + 1), TIP_EVERY_MS);
    return () => clearInterval(timer);
  }, []);
  const percent = Math.round(share * 100);
  return (
    <>
      <div
        className="loading-bar"
        role="progressbar"
        aria-label="Campus loaded"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        data-testid="loading-bar"
      >
        <i style={{ transform: `scaleX(${share})` }} />
      </div>
      <p className="loading-tip">
        <span>{percent}%</span> {TIPS[tip % TIPS.length]}
      </p>
    </>
  );
}

/** The people may come this much after the campus (ms); then play begins without them. */
const PEOPLE_MS = 800;
/** Without these nobody walks. On a slow line they are still far off, and play does not wait. */
const PEOPLE_FILES = ['navmesh/campus.bin', 'world/people/clips.glb'];
const peopleSoon = () => secondsLeft(PEOPLE_FILES) < 2;

/**
 * Loading screen until the campus and the ground are ready. People who take longer join
 * during play, out of sight.
 */
export function LoadingScreen() {
  const ready = usePlayerStore((s) => s.ready);
  const npcs = useNpcStore((s) => s.status);
  const world = useSceneStore((s) => s.worldReady);
  const [started] = useState(() => performance.now());
  const [loadMs, setLoadMs] = useState<number>();
  const people = npcs !== 'loading';
  const campus = ready && world;
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!campus) return;
    const timer = setTimeout(
      () => setWaited(true),
      peopleSoon() ? PEOPLE_MS : 0,
    );
    return () => clearTimeout(timer);
  }, [campus]);
  const done = useSettled(campus && (people || waited));
  useEffect(() => {
    if (done) keepFirstView();
  }, [done]);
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
    ['Buildings and gardens', world],
    ['Ground and doors', ready],
    ['People and their day', people],
  ] as const;
  return (
    <section
      className="loading-screen"
      role="status"
      aria-label="Loading"
      data-testid="loading"
    >
      <h2>Loading campus…</h2>
      <Progress world={world} ground={ready} />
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
