import { lazy, Suspense, useEffect, useState } from 'react';
import { GameErrorBoundary } from '../ui/ReleaseScreens';
import { TitleScreen } from '../ui/TitleScreen';
import { RegisterScreen } from '../ui/RegisterScreen';
import { useAppStore } from '../state/app-store';
import { useSceneStore } from '../state/scene-store';
import { mayStartEarly, warmUp } from '../world/warm-up';
import { listenForArrows } from '../ui/arrow-focus';

// The title and registration pages open at once; the game itself (graphics and
// physics, most of the program) arrives behind them.
const loadGame = () => import('./game');
const lazyGame = () =>
  lazy(async () => {
    try {
      return { default: (await loadGame()).GameScreen };
    } catch (error) {
      // React keeps a failure for good: the next "Start" gets a new one that asks again.
      GameScreen = lazyGame();
      throw error;
    }
  });
let GameScreen = lazyGame();

const Tracer = import.meta.env.DEV
  ? lazy(() => import('../dev/tracer/Tracer'))
  : null;
const CharacterPreview = import.meta.env.DEV
  ? lazy(() => import('../dev/characters/CharacterPreview'))
  : null;

/** The title page has come to rest after this. */
const HEAD_START_AFTER_MS = 900;
const TRY_AGAIN_MS = 5000;

/** Not on the test server, where every test would build the campus twice. */
const headStart = import.meta.env.PROD && mayStartEarly();

/**
 * True once the campus may get ready behind the title and registration pages, so that
 * hardly anything is left to do after "Start". The program has arrived by then.
 */
function useHeadStart(): boolean {
  const [early, setEarly] = useState(false);
  useEffect(() => {
    if (!headStart) return;
    let timer: ReturnType<typeof setTimeout>,
      live = true;
    const go = () =>
      void loadGame().then(
        () => live && setEarly(true),
        () => {
          if (live) timer = setTimeout(go, TRY_AGAIN_MS);
        },
      );
    timer = setTimeout(go, HEAD_START_AFTER_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);
  return early;
}

export function App() {
  const screen = useAppStore((s) => s.screen);
  const session = useAppStore((s) => s.session);
  const playing = screen === 'game';
  const early = useHeadStart();
  // People and games come last: the campus getting ready asks for its own files, and
  // two requests for one file on its way would hold each other up.
  const quiet = useSceneStore((s) => s.worldReady) || !headStart;
  useEffect(
    () => (import.meta.env.PROD && !playing && quiet ? warmUp() : undefined),
    [playing, quiet],
  );
  useEffect(() => listenForArrows(), []);
  useEffect(() => {
    // A failure here is not shown: "Start" asks again and has its own message.
    loadGame()
      .then((game) => game.wakeUp())
      .catch(() => undefined);
  }, []);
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
  return (
    <>
      {screen === 'title' && <TitleScreen />}
      {screen === 'register' && <RegisterScreen />}
      {(playing || early) && (
        <GameErrorBoundary quiet={!playing}>
          <Suspense
            fallback={
              playing && (
                <section
                  className="loading-screen"
                  role="status"
                  aria-label="Loading"
                >
                  <h2>Loading campus…</h2>
                </section>
              )
            }
          >
            {/* "Start" and "Continue" count one up: the campus that got ready is theirs. */}
            <GameScreen key={playing ? session : session + 1} />
          </Suspense>
        </GameErrorBoundary>
      )}
    </>
  );
}
