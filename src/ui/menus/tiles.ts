// The tiles of the pause menu: what they are called, their key, one line. The keys
// are the ones of the walk where there is one (M, P, T, O), so the menu teaches them.

interface Tile {
  id: string;
  label: string;
  /** The longer name, for those who hear the menu. */
  name?: string;
  code: string;
  say: string;
}
export const TILES = [
  {
    id: 'map',
    label: 'Map',
    code: 'KeyM',
    say: 'Find a place and be led there.',
  },
  {
    id: 'games',
    label: 'Games',
    code: 'KeyG',
    say: 'Every game on the campus, and the way to it.',
  },
  {
    id: 'friends',
    label: 'Friends',
    name: 'Play with friends',
    code: 'KeyO',
    say: 'Make a room, send the link, play together.',
  },
  {
    id: 'phone',
    label: 'Phone',
    code: 'KeyP',
    say: 'Messages, timetable, camera, Quran, duff.',
  },
  {
    id: 'photos',
    label: 'Photos',
    code: 'KeyF',
    say: 'Your album, and the camera.',
  },
  {
    id: 'settings',
    label: 'Settings',
    code: 'KeyS',
    say: 'Picture, sound, mouse and comfort.',
  },
  {
    id: 'time',
    label: 'Time',
    name: 'Time controls',
    code: 'KeyT',
    say: 'Morning, noon or night: you decide.',
  },
  {
    id: 'tasks',
    label: 'Tasks',
    code: 'KeyK',
    say: 'What you can do on the campus today.',
  },
  {
    id: 'controls',
    label: 'Controls',
    code: 'KeyC',
    say: 'What every key does. Press one to see.',
  },
] as const satisfies readonly Tile[];
export type TileId = (typeof TILES)[number]['id'];

/** The tile a key opens. Not while a key is held down from walking (`repeat`). */
export const tileOf = (e: {
  code: string;
  repeat?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
}): TileId | undefined =>
  e.repeat || e.ctrlKey || e.altKey || e.metaKey
    ? undefined
    : TILES.find((t) => t.code === e.code)?.id;

export const keyName = (code: string) => code.replace(/^Key/, '');
