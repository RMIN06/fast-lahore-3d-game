// Downloads the campus while the player is still on the title screen, so the
// game starts sooner after "Start". It only fills the browser's cache: the
// game asks for the same files itself and does not depend on this.

import { servedName } from './packed';

/** Every file the game loads from public/, written by vite.config.ts. */
declare const __GAME_FILES__: readonly string[] | undefined;

/** Few at a time, so the title screen itself is never held up. */
const AT_ONCE = 6;
const START_AFTER_MS = 600;

/**
 * Starts the downloads; the returned function stops asking for more (files on
 * their way still arrive). Does nothing in the browser's data-saver mode.
 * @example useEffect(() => (playing ? undefined : warmUp()), [playing]);
 */
export function warmUp(
  files = typeof __GAME_FILES__ === 'undefined' ? [] : __GAME_FILES__,
  startAfter = START_AFTER_MS,
): () => void {
  const { connection } = navigator as { connection?: { saveData?: boolean } };
  if (connection?.saveData) return () => {};
  const waiting = [...files];
  let stopped = false;
  const work = async () => {
    for (;;) {
      const file = stopped ? undefined : waiting.shift();
      if (!file) return;
      try {
        const response = await fetch(
          import.meta.env.BASE_URL + servedName(file),
          { priority: 'low' },
        );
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
