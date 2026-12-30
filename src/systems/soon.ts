import { atOnce, inSlices } from './slices';

// Work that will be needed later in play (a prayer, a pose for a body): done a
// little in every picture, so that it takes none of them long.

/** Time in each picture (ms). */
const BIT = 1.5;
/** Pictures left alone at first: the campus is still coming in. */
const WAIT_MS = 6000;

/** Something that is worked out once, ahead of time or at the latest when asked for. */
export class Soon<T> {
  private made: T | undefined;
  private work: Generator<unknown, T> | undefined;

  constructor(
    begin: () => Generator<unknown, T>,
    private readonly wanted: () => boolean = () => true,
  ) {
    this.work = begin();
  }

  /** The finished thing; what is missing is done now. */
  get(): T {
    if (this.work) {
      this.made = atOnce(this.work);
      this.work = undefined;
    }
    return this.made!;
  }

  /** Works until `end` (performance.now); says whether nothing is left to do. */
  step(end: number): boolean {
    while (this.work && this.wanted()) {
      const { done, value } = this.work.next();
      if (done) {
        this.made = value;
        this.work = undefined;
      } else if (performance.now() >= end) return false;
    }
    return true;
  }
}

/** Longest piece of `beside` in one picture (ms). */
const PIECE = 3;

/**
 * Runs work to its end beside the running game, one short piece in each picture.
 * Behind the loading screen (`playing` is false) it goes as fast as other loading.
 */
export async function beside<T>(
  work: Generator<unknown, T>,
  playing: boolean,
): Promise<T> {
  // A hidden page draws no pictures to wait for.
  if (!playing || typeof document === 'undefined' || document.hidden)
    return (await inSlices(work))!;
  for (;;) {
    const end = performance.now() + PIECE;
    do {
      const { done, value } = work.next();
      if (done) return value;
    } while (performance.now() < end);
    await new Promise((next) => {
      requestAnimationFrame(next);
      setTimeout(next, 100); // hidden meanwhile
    });
  }
}

const waiting: Soon<unknown>[] = [];
let running = false;

/** Puts it in the row. Without a screen (tests) it is simply made when asked for. */
export function soon<T>(thing: Soon<T>): Soon<T> {
  if (typeof requestAnimationFrame === 'undefined') return thing;
  waiting.push(thing);
  if (!running) {
    running = true;
    setTimeout(() => requestAnimationFrame(bit), WAIT_MS);
  }
  return thing;
}

function bit(): void {
  const end = performance.now() + BIT;
  while (waiting.length && waiting[0]!.step(end)) waiting.shift();
  running = waiting.length > 0;
  if (running) requestAnimationFrame(bit);
}
