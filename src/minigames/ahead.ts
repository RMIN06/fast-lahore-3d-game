// Small games are downloaded when they are played. On a slow line one stuck
// file would keep the player at "One moment…", so when the campus is there and
// nothing else is needed they are fetched ahead, one after the other.

const games: (() => Promise<unknown>)[] = [];

/** Remembers how a game is downloaded. */
export const fetchAhead = (load: () => Promise<unknown>): void => {
  games.push(load);
};

/** Fetches every game once; gives back how to stop. A failed one is asked for again when it is played. */
export function startFetching(
  after = 15_000,
  between = 400,
  list: readonly (() => Promise<unknown>)[] = games,
): () => void {
  let stopped = false;
  let timer = setTimeout(() => void next(0), after);
  const next = async (i: number) => {
    await list[i]?.().catch(() => undefined);
    if (!stopped && i + 1 < list.length)
      timer = setTimeout(() => void next(i + 1), between);
  };
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

/** A line that is gone for a moment does not cost the game: four tries. */
export async function patient<T>(
  load: () => Promise<T>,
  wait = 1500,
): Promise<T> {
  for (let left = 3; ; left -= 1)
    try {
      return await load();
    } catch (error) {
      if (!left) throw error;
      await new Promise((go) => setTimeout(go, wait));
    }
}
