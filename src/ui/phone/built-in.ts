// The apps every phone comes with. Those of apps.ts stand beside them on the
// home screen; the four most used ones are in the dock.

export const BUILT_IN = [
  { id: 'map', title: 'Map', color: '#2f7a6a' },
  { id: 'messages', title: 'Messages', color: '#1f9d63' },
  { id: 'tasks', title: 'Tasks', color: '#c7772a' },
  { id: 'games', title: 'Games', color: '#6b4bc4' },
  { id: 'timetable', title: 'Timetable', color: '#b8433a' },
  { id: 'settings', title: 'Settings', color: '#5b6478' },
] as const;
export type BuiltIn = (typeof BUILT_IN)[number]['id'];
export const DOCK = 4;

/** The app "back" leads to; undefined is the home screen. */
export const parentOf = (
  app: string | undefined,
  games: readonly string[],
): string | undefined => (app && games.includes(app) ? 'games' : undefined);

/** Apps that begin at the home screen again next time; others stay open. */
export const startsAfresh = (app: string | undefined): boolean =>
  BUILT_IN.some((b) => b.id === app);

/** While one of these is open there is no music and no message sound. */
export const FAITH_APPS: readonly string[] = [
  'quran',
  'prayer',
  'duas',
  'tasbeeh',
];
