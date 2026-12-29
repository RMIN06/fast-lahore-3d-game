import type { MiniGamesData } from '../../../minigames/schema';
import { venueHere } from '../../../state/minigame-store';
import { useTaskStore } from '../../../state/task-store';
import { whereIs } from '../../../systems/tasks';
import { plainNames } from '../../plain-names';

export type Game = MiniGamesData['games'][number];

/** Where it is played, in words: "Futsal court", "C block, basement 1". */
export function placeText(
  game: Game,
  here: ReturnType<typeof venueHere>,
): string {
  const { world } = useTaskStore.getState().engine;
  if (game.venue.anywhere)
    return here.venue
      ? 'Right where you are'
      : 'Outdoors, anywhere on the campus';
  if (here.venue) return plainNames(`You are here: ${here.why}`);
  const place = here.why.replace(/^Go to: /, '');
  return plainNames(
    game.venue.space
      ? `${place} (${whereIs(world, game.venue.space)})`
      : place.replace(/^./, (c) => c.toUpperCase()),
  );
}
