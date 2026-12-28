import { useMiniGameStore } from '../../state/minigame-store';
import { useSideStore } from '../side';
import { useRoomStore } from '../store';
import { toWatch } from './lobby-rules';
import type { Watchable } from './lobby-rules';
import { useNameOf } from './names';
import { gameWords } from './words';

/** What can be looked at now. */
export function useWatchable(): Watchable[] {
  const you = useRoomStore((s) => s.you);
  const match = useRoomStore((s) => s.match);
  const solos = useSideStore((s) => s.solos);
  const nameOf = useNameOf();
  return toWatch({
    you,
    match,
    solos,
    nameOf,
    titleOf: (game) => gameWords(game, '')?.title ?? 'new',
  });
}

/** Out of the game that you only watch. */
export function stopWatching() {
  const { active, exit } = useMiniGameStore.getState();
  // As Esc in any game: the host of the shared games does the rest.
  if (active) exit();
  else useSideStore.getState().stopWatching();
}
