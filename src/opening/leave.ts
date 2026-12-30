import { useMiniGameStore } from '../state/minigame-store';
import { link, openingSeen, rollCallOn, useOpeningStore } from './store';

/**
 * Esc or Space. The film goes black and closes itself; before it has begun the opening
 * ends at once, and one waits for the rest of the campus like everybody else.
 */
export function leaveOpening(): void {
  link.skip = true;
  if (!rollCallOn()) return;
  openingSeen();
  // A film that is just being built is put away by its host.
  const games = useMiniGameStore.getState();
  if (games.active) games.exit();
  else useMiniGameStore.setState({ request: undefined });
  useOpeningStore.getState().end();
}
