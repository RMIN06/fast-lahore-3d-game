// Downloads what the game needs while the player is still on the title screen. Where the
// campus itself gets ready there, that is the rest (people, games) afterwards. It only
// fills the browser's cache: the game asks for the same files itself and does not
// depend on this.

import { fileUrl, GAME_FILES } from './packed';

/** Few at a time, so the title screen itself is never held up. */
const AT_ONCE = 6;
const START_AFTER_MS = 600;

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

/** Movements for special moments (src/realism/acts) are fetched when somebody first makes one. */
const EARLY = Object.keys(GAME_FILES).filter(
  (file) => !file.startsWith('world/people/acts-'),
);

/**
 * Starts the downloads; the returned function stops asking for more (files on
 * their way still arrive). Does nothing in the browser's data-saver mode.
 * @example useEffect(() => (playing ? undefined : warmUp()), [playing]);
 */
export function warmUp(
  files: readonly string[] = EARLY,
  startAfter = START_AFTER_MS,
): () => void {
  if (savesData()) return () => {};
  const waiting = [...files];
  let stopped = false;
  const work = async () => {
    for (;;) {
      const file = stopped ? undefined : waiting.shift();
      if (!file) return;
      try {
        const response = await fetch(fileUrl(file), { priority: 'low' });
        await response.arrayBuffer(); // only a finished file is cached
      } catch {
        return; // offline or blocked: the game shows its own message
      }
    }
  };
  const timer = setTimeout(() => {
    for (let i = 0; i < AT_ONCE; i += 1) void work();
  }, startAfter);
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
