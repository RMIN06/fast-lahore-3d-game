import { lazy, Suspense, useEffect, useState } from 'react';
import { GameErrorBoundary } from '../ui/ReleaseScreens';
import { TitleScreen } from '../ui/TitleScreen';
import { RegisterScreen } from '../ui/RegisterScreen';
import { useAppStore } from '../state/app-store';
import { fetchBetween } from '../world/downloads';
import { mayStartEarly, savesData, warmUp } from '../world/warm-up';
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
const HEAD_START_AFTER_MS = 300;
/** On a slow line the program is not waited for longer than this. */
const WARM_UP_AFTER_MS = 1500;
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
  // The title page and the program come first, then everything else in its turn. Whoever is
  // through the pages sooner than that needs it all the more; only the people are left out.
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    let stop: (() => void) | undefined,
      live = true;
    const go = () => {
      if (live) stop ??= playing ? warmUp(undefined, []) : warmUp();
    };
    void loadGame().then(go, go);
    const timer = setTimeout(go, WARM_UP_AFTER_MS);
    return () => {
      live = false;
      clearTimeout(timer);
      stop?.();
    };
  }, [playing]);
  useEffect(() => listenForArrows(), []);
  useEffect(() => {
    // A failure here is not shown: "Start" asks again and has its own message.
    loadGame()
      .then((game) => {
        if (import.meta.env.PROD && !savesData())
          fetchBetween(game.fetchPlayParts);
        return game.wakeUp();
      })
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
