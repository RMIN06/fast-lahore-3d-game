import { useFirstStepsStore } from './first-steps-store';
import { useGuideStore } from './guide-store';
import { useMiniGameStore } from './minigame-store';

/** The first game: short, for everybody, and played with the mouse alone. */
const GAME = 'streetcricket',
  MODE = 'three';
/** The way there is a short fade; the game must have begun by then (ms). */
const LOOK_EVERY = 100,
  PATIENCE = 6000;

/** The player says yes to the first invitation: over there, and the game begins. */
export function playFirstGame(): void {
  const steps = useFirstStepsStore;
  if (steps.getState().step !== 'play' || steps.getState().going) return;
  if (!useGuideStore.getState().goNow(GAME)) {
    steps.getState().see({ played: true });
    return;
  }
  steps.setState({ going: true });
  const until = Date.now() + PATIENCE;
  const timer = setInterval(() => {
    const { going, see } = steps.getState();
    if (!going) return clearInterval(timer);
    const games = useMiniGameStore.getState();
    if (!games.active && Date.now() < until) {
      // Asked again until the player stands there.
      if (!useGuideStore.getState().dark && !games.request)
        games.start(GAME, MODE);
      return;
    }
    clearInterval(timer);
    see({ played: true });
    steps.setState({ going: false });
  }, LOOK_EVERY);
}
