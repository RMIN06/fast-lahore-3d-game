import type { z } from 'zod';
import type { SaveStorage } from './save';

// Things a player keeps between visits (found items, bookmarks, photos). They
// stay in this browser, apart from the save, one record per feature. Unreadable
// or old data is dropped, never a crash.

const key = (name: string) => `fast-lahore.keep.${name}.v1`;

/** The browser's storage, or nothing where it is blocked. */
const browser = (): SaveStorage | undefined => {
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
  storage = browser(),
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
  storage = browser(),
): boolean {
  try {
    if (!storage) return false;
    storage.setItem(key(name), JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
