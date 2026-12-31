import { z } from 'zod';
import { LEGACY_SAVE_KEYS, parseSave, SAVE_KEY } from '../systems/save';
import type { SaveGame, SaveStorage } from '../systems/save';

// The progress of a player as one record: the saved game and what the features keep
// (systems/keep.ts). Photos, the own face and the picture settings of this computer
// stay in the browser, and so does everything about prayer and Quran.

const KEEP = /^fast-lahore\.keep\.([a-z0-9-]{1,60})\.v1$/;
const STAYS = 'faith';

export const progressSchema = z.strictObject({
  save: z.record(z.string(), z.unknown()).nullable(),
  keep: z.record(z.string(), z.unknown()),
});
export type AllProgress = z.infer<typeof progressSchema>;
/** The browser's storage, with a list of what is in it. */
export type Storage = SaveStorage & { keys: () => string[] };

export const browser = (): Storage => ({
  getItem: (k) => localStorage.getItem(k),
  setItem: (k, v) => localStorage.setItem(k, v),
  removeItem: (k) => localStorage.removeItem(k),
  keys: () => Object.keys(localStorage),
});

const kept = (s: Storage) =>
  s.keys().flatMap((key) => {
    const name = KEEP.exec(key)?.[1];
    return name && name !== STAYS ? [{ key, name }] : [];
  });
const read = (text: string | null): unknown => {
  try {
    return text === null ? undefined : JSON.parse(text);
  } catch {
    return undefined;
  }
};
interface Page {
  day?: unknown;
  place?: unknown;
  photo?: unknown;
}
const pages = (mystery: unknown): Page[] => {
  const { diary } = (mystery ?? {}) as { diary?: unknown };
  return Array.isArray(diary) ? (diary as Page[]) : [];
};

/** A guest is called by his ID; whoever was one before has no name yet. */
function cardFor(
  { displayName, ...rest }: SaveGame['profile'],
  roll: string,
): SaveGame['profile'] {
  const name = roll.startsWith('Guest-')
    ? roll
    : displayName?.startsWith('Guest-')
      ? undefined
      : displayName;
  return { ...rest, rollNumber: roll, ...(name && { displayName: name }) };
}

/** @param roll the number the progress goes under, whatever stood on the card before */
export function collect(s: Storage, roll: string): AllProgress {
  const stored = s.getItem(SAVE_KEY);
  const loaded = stored === null ? undefined : parseSave(stored);
  const keep: Record<string, unknown> = {};
  for (const { key, name } of kept(s)) {
    const value = read(s.getItem(key));
    if (value === undefined) continue;
    keep[name] =
      name === 'mystery'
        ? {
            ...(value as object),
            diary: pages(value).map(({ day, place }) => ({ day, place })),
          }
        : value;
  }
  return {
    save: loaded?.ok
      ? {
          ...loaded.save,
          profile: cardFor(loaded.save.profile, roll),
        }
      : null,
    keep,
  };
}

/** Everything of the player leaves this browser, but for photos and picture settings. */
export function clear(s: Storage): void {
  for (const key of [
    SAVE_KEY,
    ...LEGACY_SAVE_KEYS,
    ...kept(s).map((k) => k.key),
  ])
    s.removeItem(key);
}

/** In place of what is here. The page has to be loaded again after it. */
export function apply(s: Storage, { save, keep }: AllProgress): void {
  const mine = pages(read(s.getItem('fast-lahore.keep.mystery.v1')));
  clear(s);
  if (save) s.setItem(SAVE_KEY, JSON.stringify(save));
  for (const [name, value] of Object.entries(keep)) {
    if (name === STAYS) continue;
    let own = value;
    // The photos of the same pages are still here.
    if (name === 'mystery')
      own = {
        ...(value as object),
        diary: pages(value).map((p) => ({
          ...mine.find((m) => m.day === p.day && m.place === p.place),
          ...p,
        })),
      };
    s.setItem(`fast-lahore.keep.${name}.v1`, JSON.stringify(own));
  }
}

const sorted = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(sorted)
    : typeof value === 'object' && value !== null
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([k, v]) => [k, sorted(v)]),
        )
      : value;
/**
 * What a player would miss: who he is and what he has done. Where he stands, the hour
 * and the settings are saved too, but nobody is asked about them.
 */
export const worth = ({ save, keep }: AllProgress): string =>
  JSON.stringify(sorted({ who: save?.profile, keep }));
export const isEmpty = ({ save, keep }: AllProgress): boolean =>
  !save && !Object.keys(keep).length;
