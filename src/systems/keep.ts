import type { z } from 'zod';
import type { SaveStorage } from './save';

// Things a player keeps between visits (found items, bookmarks, photos). They
// stay in this browser, apart from the save, one record per feature. Unreadable
// or old data is dropped, never a crash.

const key = (name: string) => `fast-lahore.keep.${name}.v1`;

/** What a game notes: best results, the goal of the day, own runs, a story one has begun. */
const OF_GAMES = /^(world-best|sport-best|daily|ghost-.+|examweek)$/;
let aside: SaveStorage | undefined;

/**
 * A game with friends begins without what the player has kept, and changes
 * nothing of it. The function it returns brings everything back.
 */
export function keepAside(): () => void {
  const kept = new Map<string, string>();
  const mine: SaveStorage = {
    getItem: (k) => kept.get(k) ?? null,
    setItem: (k, v) => void kept.set(k, v),
    removeItem: (k) => void kept.delete(k),
  };
  aside = mine;
  return () => {
    if (aside === mine) aside = undefined;
  };
}

/** The browser's storage, or nothing where it is blocked. */
const browser = (name: string): SaveStorage | undefined => {
  if (aside && OF_GAMES.test(name)) return aside;
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
};

/** @example const kept = readKept('mystery', mysterySchema, { found: [] }); */
export function readKept<T>(
  name: string,
  schema: z.ZodType<T>,
  otherwise: T,
  storage = browser(name),
): T {
  try {
    const text = storage?.getItem(key(name));
    if (!text) return otherwise;
    const read = schema.safeParse(JSON.parse(text));
    return read.success ? read.data : otherwise;
  } catch {
    return otherwise;
  }
}

/** False when the browser has no room or does not allow it. */
export function writeKept(
  name: string,
  value: unknown,
  storage = browser(name),
): boolean {
  try {
    if (!storage) return false;
    storage.setItem(key(name), JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
