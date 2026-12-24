import { useEffect, useState } from 'react';
import type { MiniGameId } from '../../minigames/schema';
import { venueHere } from '../../state/minigame-store';
import { plainNames } from '../../ui/plain-names';

function whereIs(id: MiniGameId): string {
  const { venue, why } = venueHere(id);
  if (why === 'anywhere') return 'Right where you are';
  return plainNames(venue ? `You are here: ${why}` : why);
}

/** Where the game is played, and whether you stand there; the player may be walking. */
export function useVenue(id: MiniGameId): { here: boolean; place: string } {
  const [place, set] = useState(() => whereIs(id));
  useEffect(() => {
    const timer = window.setInterval(() => set(whereIs(id)), 400);
    return () => window.clearInterval(timer);
  }, [id]);
  return { here: !place.startsWith('Go '), place };
}
