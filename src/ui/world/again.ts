import { WORLD_GAMES } from '../../minigames/schema';
import type { MiniGameId } from '../../minigames/schema';

// Once more without reaching for the mouse: Enter on the result of a game
// around the campus or in the bike yard.

const YARD: ReadonlySet<MiniGameId> = new Set<MiniGameId>([
  'parkingpuzzle',
  'streetcricket',
  'bikerepair',
]);
export const enterRepeats = (id: MiniGameId) =>
  WORLD_GAMES.has(id) || YARD.has(id);

/** The hint on the result card. */
export const AGAIN_HINT = 'Enter: play again';

/** The game to start again for this key press, if any. */
export function againFor(
  e: { code: string; repeat: boolean; onControl: boolean },
  now: {
    playing: boolean;
    covered: boolean;
    friends: boolean;
    last?: { id: MiniGameId; mode?: string | undefined } | undefined;
  },
): { id: MiniGameId; mode: string } | undefined {
  if (e.code !== 'Enter' && e.code !== 'NumpadEnter') return undefined;
  // A button that has the keyboard presses itself; in a room Enter is for talking.
  if (e.repeat || e.onControl || now.playing || now.covered || now.friends)
    return undefined;
  const { last } = now;
  if (!last || last.mode === undefined || !enterRepeats(last.id))
    return undefined;
  return { id: last.id, mode: last.mode };
}
