// Downloads what the game needs while the player is still on the title page: first what
// play cannot begin without (src/world/start-files.ts), then the rest of the campus, then
// the people. The game asks for the same files itself and does not depend on this.

import { fetchAhead } from './downloads';
import { GAME_FILES } from './packed';

/** The browser's data-saver mode: nothing is loaded before it is needed. */
export const savesData = (): boolean =>
  Boolean(
    (navigator as { connection?: { saveData?: boolean } }).connection?.saveData,
  );

/**
 * May the campus get ready behind the title page? Not on phones and tablets, which the
 * game is not made for (the title page says so, by the same rule in styles.css).
 */
export const mayStartEarly = (): boolean =>
  !savesData() &&
  !window.matchMedia('(hover: none) and (pointer: coarse)').matches;

const isPeople = (file: string) => file.startsWith('world/people/');
const campus = Object.keys(GAME_FILES).filter((f) => !isPeople(f)),
  /** Movements for special moments (src/realism/acts) are fetched when somebody first makes one. */
  people = Object.keys(GAME_FILES).filter(
    (f) => isPeople(f) && !f.startsWith('world/people/acts-'),
  );

/**
 * Starts the downloads; does nothing in the browser's data-saver mode. The returned
 * function is for the start of play: the campus goes on arriving, but of the people only
 * those who are met.
 * @example useEffect(() => (playing ? undefined : warmUp()), [playing]);
 */
export function warmUp(
  rest: readonly string[] = campus,
  untilPlay: readonly string[] = people,
): () => void {
  if (savesData()) return () => {};
  fetchAhead(rest);
  return fetchAhead(untilPlay);
}
