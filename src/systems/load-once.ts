/**
 * Shares one download between everyone who asks. A failed one is tried once
 * more after a short pause; if that fails too it is forgotten, so the next
 * caller starts afresh instead of getting the old error.
 * @example const load = loadOnce(() => loader.loadAsync('/world/x.glb').then(use));
 */
export function loadOnce<T>(
  load: () => Promise<T>,
  pauseMs = 1500,
): () => Promise<T> {
  let running: Promise<T> | undefined;
  return () => {
    running ??= load()
      .catch(async () => {
        await new Promise((r) => setTimeout(r, pauseMs));
        return load();
      })
      .catch((error: unknown) => {
        running = undefined;
        throw error;
      });
    return running;
  };
}
