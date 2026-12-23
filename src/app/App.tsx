import { lazy, Suspense, useEffect } from 'react';
import { GameErrorBoundary } from '../ui/ReleaseScreens';
import { TitleScreen } from '../ui/TitleScreen';
import { RegisterScreen } from '../ui/RegisterScreen';
import { useAppStore } from '../state/app-store';
import { warmUp } from '../world/warm-up';
import { listenForArrows } from '../ui/arrow-focus';

// The title and registration pages open at once; the game itself (graphics and
// physics, most of the program) arrives behind them.
const loadGame = () => import('./game');
const GameScreen = lazy(async () => ({
  default: (await loadGame()).GameScreen,
}));

const Tracer = import.meta.env.DEV
  ? lazy(() => import('../dev/tracer/Tracer'))
  : null;
const CharacterPreview = import.meta.env.DEV
  ? lazy(() => import('../dev/characters/CharacterPreview'))
  : null;

export function App() {
  const screen = useAppStore((s) => s.screen);
  const session = useAppStore((s) => s.session);
  const playing = screen === 'game';
  useEffect(
    () => (import.meta.env.PROD && !playing ? warmUp() : undefined),
    [playing],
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
  if (screen === 'title') return <TitleScreen />;
  if (screen === 'register') return <RegisterScreen />;
  return (
    <GameErrorBoundary>
      <Suspense
        fallback={
          <section
            className="loading-screen"
            role="status"
            aria-label="Loading"
          >
            <h2>Loading campus…</h2>
          </section>
        }
      >
        <GameScreen key={session} />
      </Suspense>
    </GameErrorBoundary>
  );
}
