import { useDriveStore } from '../driving/store';
import { firstGame } from '../systems/first-steps';
import { useFirstStepsStore } from './first-steps-store';
import { useGuideStore } from './guide-store';
import { useMiniGameStore } from './minigame-store';
import { usePlayerStore } from './player-store';
import { playerBody } from './salam-store';

/** The way there is a short fade; the game must have begun by then (ms). */
const LOOK_EVERY = 100,
  PATIENCE = 6000,
  FADE_MS = 280;
/** Who has walked further than this from the game wants to be there (m). */
const STAYED = 15;

/** The player says yes to the first invitation: over there, and the game begins. */
export function playFirstGame(): void {
  const steps = useFirstStepsStore;
  if (steps.getState().step !== 'play' || steps.getState().going) return;
  const { id, mode } = firstGame(playerBody() === 'female');
  const { position, yaw } = usePlayerStore.getState();
  if (!useGuideStore.getState().goNow(id)) {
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
        games.start(id, mode);
      return;
    }
    clearInterval(timer);
    see({ played: true });
    steps.setState({ going: false });
    if (games.active) backAfter(id, { position, yaw });
  }, LOOK_EVERY);
}

/** When the game was left, or its result is closed, the player is where the friend asked. */
function backAfter(
  id: string,
  home: { position: [number, number, number]; yaw: number },
): void {
  const there = usePlayerStore.getState().position;
  const stop = useMiniGameStore.subscribe(({ active, last, request }) => {
    if (active && active.id !== id) return stop();
    if (active || request || last?.finished) return;
    stop();
    const [x, , z] = usePlayerStore.getState().position;
    if (
      Math.hypot(x - there[0], z - there[2]) > STAYED ||
      useDriveStore.getState().on ||
      useGuideStore.getState().dark
    )
      return;
    useGuideStore.setState({ dark: true });
    setTimeout(() => {
      usePlayerStore.getState().requestTeleport(home);
      setTimeout(() => useGuideStore.setState({ dark: false }), FADE_MS);
    }, FADE_MS);
  });
}
