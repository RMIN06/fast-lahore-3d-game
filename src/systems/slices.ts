// Long work on the main thread, cut into pieces: between them the browser draws,
// takes keys and clicks, and the loading screen (or the registration form) stays alive.

/** Longest piece while the player waits, and while they fill in the form (ms). */
const WAITING = 45;
export const BESIDE = 9;
let longest = WAITING;
let began = 0;

/** Work goes on beside the title pages in small pieces, or as fast as it can. */
export const workBeside = (beside: boolean): void => {
  longest = beside ? BESIDE : WAITING;
};

/**
 * Call it often inside long work: it only pauses when the running piece has
 * lasted long enough, so a call that changes nothing costs next to nothing.
 * @example for (const kind of kinds) { grow(kind); await breathe(); }
 */
export async function breathe(most = longest): Promise<void> {
  if (performance.now() - began < most) return;
  await new Promise((done) => setTimeout(done));
  began = performance.now();
}

/**
 * Runs a generator to its end, with a chance to pause at every `yield`.
 * `most`: longest piece (ms), when it differs from what the pages allow.
 */
export async function inSlices<T>(
  work: Generator<unknown, T>,
  live: () => boolean = () => true,
  most: () => number | undefined = () => undefined,
): Promise<T | undefined> {
  for (;;) {
    if (!live()) return undefined;
    const { done, value } = work.next();
    if (done) return value;
    await breathe(most());
  }
}

/** Runs a generator to its end at once. */
export function atOnce<T>(work: Generator<unknown, T>): T {
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
  }
}
