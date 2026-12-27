import type { CSSProperties } from 'react';
import type { MiniGameId } from '../minigames/schema';

// How the signs of each small game look: what they are made of and their
// colours. The materials are drawn in keys-bar.css (`.keys-bar.is-<look>`),
// the colours come from here. Quiet and readable first: ink on its ground and
// the letter on a keycap have at least 4.5:1 (game-themes.test.ts).

/** What the sign is made of; it also decides how the sign comes in. */
export type Look =
  /** Green chalkboard in a wooden frame. */
  | 'chalk'
  /** Ruled paper. */
  | 'paper'
  /** Engraved metal plate with four screws. */
  | 'brass'
  /** Dark plate with a thin line of light. */
  | 'glow'
  /** Strips of tape on a wall. */
  | 'tape'
  /** Wet or misty glass. */
  | 'glass'
  /** Warning stripes. */
  | 'stripes'
  /** Scoreboard under a row of lamps. */
  | 'flood'
  /** A computer screen. */
  | 'screen'
  /** White border of a photograph. */
  | 'print'
  /** Kite paper with a coloured edge. */
  | 'kite'
  /** Enamelled tin with rivets. */
  | 'tin'
  /** Planed wood. */
  | 'wood'
  /** Case of an old radio. */
  | 'radio'
  /** Card with a garland above it. */
  | 'garland';

export interface GameTheme {
  look: Look;
  /** The sign and what is written on it. */
  ground: string;
  ink: string;
  /** Light, line and pressed key. */
  accent: string;
  /** Frame, screws, second colour of the material. */
  trim: string;
  /** Keycap: its face, its letter, its side. */
  cap: string;
  letter: string;
  side: string;
  /** Letter on a pressed key (on `accent`). */
  pressed: string;
  /** Edge of the picture where nothing of this game stands. */
  at: 'left' | 'right';
}

type Colours = Partial<Omit<GameTheme, 'look'>>;
const LOOKS: Record<Look, Omit<GameTheme, 'look' | 'at'>> = {
  chalk: {
    ground: '#1f3d33',
    ink: '#f4f1e6',
    accent: '#ffd98a',
    trim: '#8a5a34',
    cap: '#efe9da',
    letter: '#1f3d33',
    side: '#a79d87',
    pressed: '#23331f',
  },
  paper: {
    ground: '#f6f1e2',
    ink: '#232a4d',
    accent: '#b8322a',
    trim: '#9db7dc',
    cap: '#ffffff',
    letter: '#232a4d',
    side: '#b9b49f',
    pressed: '#ffffff',
  },
  brass: {
    ground: '#3a2416',
    ink: '#f7e6bf',
    accent: '#ffd575',
    trim: '#c79a4b',
    cap: '#e2bd72',
    letter: '#2b1a0e',
    side: '#8a6326',
    pressed: '#2b1a0e',
  },
  glow: {
    ground: '#0b1024',
    ink: '#e6f0ff',
    accent: '#8be9ff',
    trim: '#3c6fb8',
    cap: '#26304f',
    letter: '#e8f4ff',
    side: '#0a0e1e',
    pressed: '#071325',
  },
  tape: {
    ground: '#e9dcb8',
    ink: '#2c2418',
    accent: '#a82a17',
    trim: '#cdbb8b',
    cap: '#fffaf0',
    letter: '#2c2418',
    side: '#9d8a5c',
    pressed: '#ffffff',
  },
  glass: {
    ground: '#16303f',
    ink: '#eef8fd',
    accent: '#a5e4ff',
    trim: '#8fc6dd',
    cap: '#dcecf3',
    letter: '#14303f',
    side: '#7fa1b1',
    pressed: '#0e2836',
  },
  stripes: {
    ground: '#1f2023',
    ink: '#fbf6e6',
    accent: '#ffc928',
    trim: '#ffc928',
    cap: '#f2efe6',
    letter: '#1f2023',
    side: '#98938a',
    pressed: '#1f2023',
  },
  flood: {
    ground: '#0f2018',
    ink: '#f2f8ee',
    accent: '#fff0b0',
    trim: '#4d8f5f',
    cap: '#f0f3ec',
    letter: '#12241b',
    side: '#8c978d',
    pressed: '#12241b',
  },
  screen: {
    ground: '#10161f',
    ink: '#dff3e4',
    accent: '#76e39a',
    trim: '#38495c',
    cap: '#2b3744',
    letter: '#eafbef',
    side: '#0b1016',
    pressed: '#08150d',
  },
  print: {
    ground: '#faf8f2',
    ink: '#24262b',
    accent: '#c43d2b',
    trim: '#ffffff',
    cap: '#33363d',
    letter: '#ffffff',
    side: '#101216',
    pressed: '#ffffff',
  },
  kite: {
    ground: '#fff4d6',
    ink: '#3a1f45',
    accent: '#c22f6b',
    trim: '#f39c2c',
    cap: '#ffffff',
    letter: '#3a1f45',
    side: '#c9a26b',
    pressed: '#ffffff',
  },
  tin: {
    ground: '#143f52',
    ink: '#fdf6e3',
    accent: '#ffd166',
    trim: '#e8dfc8',
    cap: '#f6efdc',
    letter: '#143f52',
    side: '#a39a80',
    pressed: '#2d2410',
  },
  wood: {
    ground: '#4a2d1b',
    ink: '#fbeeda',
    accent: '#ffbe6b',
    trim: '#7b4e2e',
    cap: '#f3e4c9',
    letter: '#3a2213',
    side: '#a07a51',
    pressed: '#3a2213',
  },
  radio: {
    ground: '#2a1a17',
    ink: '#fff0dc',
    accent: '#ffb347',
    trim: '#d8b98a',
    cap: '#efe0c3',
    letter: '#2a1a17',
    side: '#9c7f55',
    pressed: '#2a1a17',
  },
  garland: {
    ground: '#fff8ea',
    ink: '#402318',
    accent: '#b8480f',
    trim: '#f2a01e',
    cap: '#ffffff',
    letter: '#402318',
    side: '#cfae7f',
    pressed: '#ffffff',
  },
};

const theme = (look: Look, own: Colours = {}): GameTheme => ({
  look,
  at: 'right',
  ...LOOKS[look],
  ...own,
});

export const GAME_THEMES: Record<MiniGameId, GameTheme> = {
  // Under the floodlights: the colour of each ground.
  futsal: theme('flood'),
  cricket: theme('flood', { ground: '#12261a', trim: '#b98b52' }),
  basketball: theme('flood', { ground: '#2a1a12', trim: '#d9722e' }),
  badminton: theme('flood', { ground: '#0f2a2a', trim: '#3fa79b' }),
  tabletennis: theme('flood', { ground: '#10203f', trim: '#4d7fd0' }),
  // Classes.
  presentation: theme('chalk'),
  attendance: theme('chalk', { ground: '#243a4a', trim: '#6f4b2d' }),
  paperthrow: theme('chalk', { ground: '#2a3b2c', trim: '#9a6a3f' }),
  quiz: theme('paper'),
  sneakphone: theme('screen', {
    ground: '#171a2b',
    ink: '#eceeff',
    accent: '#9db4ff',
    trim: '#454c78',
  }),
  labdebug: theme('screen'),
  bookhunt: theme('paper', {
    ground: '#efe3c8',
    accent: '#a02c20',
    trim: '#c98a72',
  }),
  // At a table: the panel of the game stands at the right.
  chess: theme('brass', { at: 'left' }),
  carrom: theme('brass', {
    at: 'left',
    ground: '#4b2a14',
    trim: '#d8a55a',
  }),
  armwrestling: theme('wood'),
  parkingpuzzle: theme('stripes', {
    at: 'left',
    ground: '#23303c',
    trim: '#e9edf0',
  }),
  chairush: theme('tin', { at: 'left', ground: '#7a2418', trim: '#f3cf7a' }),
  bikerepair: theme('tin', { at: 'left' }),
  // Around the campus.
  streetcricket: theme('tape'),
  raindash: theme('glass'),
  fogfriend: theme('glass', {
    ground: '#39454d',
    ink: '#ffffff',
    accent: '#ffe2a8',
    trim: '#b9c4c9',
    pressed: '#2b2413',
  }),
  // The zoom stands in the lower right corner of the frame.
  photohunt: theme('print', { at: 'left' }),
  ghostrace: theme('glow', { accent: '#b7f7c4', trim: '#4fae7c' }),
  kites: theme('kite'),
  afterdark: theme('glow', { accent: '#ffd98a', trim: '#8c6a2f' }),
  bombfblock: theme('stripes'),
  // Stories.
  fypdemo: theme('screen', {
    ground: '#12305c',
    ink: '#eaf3ff',
    accent: '#ffe08a',
    trim: '#5f8fd0',
    cap: '#e6eefb',
    letter: '#12305c',
    side: '#8aa3c9',
    pressed: '#2d2610',
  }),
  examweek: theme('paper', { trim: '#e3a3a0' }),
  rumours: theme('paper', {
    ground: '#fff3a8',
    ink: '#33301a',
    accent: '#b3392b',
    trim: '#e6d67a',
  }),
  radio: theme('radio'),
  farewell: theme('garland'),
  societyweek: theme('kite', { ground: '#e9f4ff', trim: '#4c8fd6' }),
};

export const themeOf = (id: MiniGameId): GameTheme => GAME_THEMES[id];

/** The colours as CSS variables, for any sign of the game. */
export const themeStyle = (t: GameTheme) =>
  ({
    '--ground': t.ground,
    '--ink': t.ink,
    '--accent': t.accent,
    '--trim': t.trim,
    '--cap': t.cap,
    '--letter': t.letter,
    '--side': t.side,
    '--pressed': t.pressed,
  }) as CSSProperties;
