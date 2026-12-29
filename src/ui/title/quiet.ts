// Building the campus behind the start screen stops the page for moments. That must not
// happen while the first picture opens or somebody goes through the menu.

const PICTURE_MS = 3600;
const REST_MS = 1300;
/** Somebody who never rests gets it anyway. */
const LATEST_MS = 15_000;

/** May it begin now? Times in ms since the page was opened. */
export const isQuiet = (now: number, lastInput: number): boolean =>
  now >= LATEST_MS || (now >= PICTURE_MS && now - lastInput >= REST_MS);

/** Calls back once nobody presses or moves anything; returns the way to give up. */
export function whenQuiet(go: () => void): () => void {
  let last = -Infinity;
  const input = () => {
    last = performance.now();
  };
  const kinds = ['keydown', 'pointerdown', 'pointermove'] as const;
  for (const kind of kinds) window.addEventListener(kind, input, true);
  const stop = () => {
    clearInterval(timer);
    for (const kind of kinds) window.removeEventListener(kind, input, true);
  };
  const timer = setInterval(() => {
    if (!isQuiet(performance.now(), last)) return;
    stop();
    go();
  }, 150);
  return stop;
}
