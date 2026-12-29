import { DEFAULT_MIX, DEFAULT_SETTINGS } from '../../systems/save';
import type { Settings } from '../../systems/save';

// The settings in groups, and what "reset" brings back. The clock is no taste but
// the day one is in: a reset leaves it alone.

export const GROUPS = [
  {
    id: 'picture',
    title: 'Picture',
    keys: ['graphics', 'targetFps', 'detail'],
  },
  { id: 'sound', title: 'Sound', keys: ['volume', 'audio'] },
  { id: 'controls', title: 'Controls', keys: ['mouse', 'arrowKeysTurn'] },
  { id: 'comfort', title: 'Comfort', keys: ['scary', 'shake', 'motionBlur'] },
  {
    id: 'screen',
    title: 'On screen',
    keys: ['hudScale', 'hudAlways', 'miniMap', 'showFps'],
  },
  { id: 'time', title: 'Time', keys: [] },
] as const satisfies readonly {
  id: string;
  title: string;
  keys: readonly (keyof Settings)[];
}[];
export type GroupId = (typeof GROUPS)[number]['id'];

/** What a missing setting means. */
const MISSING: Partial<Settings> = {
  targetFps: 60,
  mouse: 1,
  arrowKeysTurn: false,
  scary: true,
  shake: true,
  motionBlur: true,
  hudScale: 1,
  hudAlways: false,
  miniMap: true,
  showFps: false,
};
const first = (key: keyof Settings) => DEFAULT_SETTINGS[key] ?? MISSING[key];
const now = (settings: Settings, key: keyof Settings) =>
  key === 'audio'
    ? { ...DEFAULT_MIX, ...settings.audio }
    : (settings[key] ?? MISSING[key]);

/** The keys of these that the player has changed. */
export const changed = (
  settings: Settings,
  keys: readonly (keyof Settings)[],
): (keyof Settings)[] =>
  keys.filter(
    (k) =>
      JSON.stringify(sorted(now(settings, k))) !==
      JSON.stringify(sorted(first(k))),
  );
const sorted = (value: unknown): unknown =>
  value && typeof value === 'object'
    ? Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))
    : value;

/** The change that puts these back as they were in the beginning. */
export const fresh = (keys: readonly (keyof Settings)[]): Partial<Settings> =>
  Object.fromEntries(keys.map((k) => [k, DEFAULT_SETTINGS[k]]));
export const ALL_KEYS: readonly (keyof Settings)[] = GROUPS.flatMap(
  (g): readonly (keyof Settings)[] => g.keys,
);
