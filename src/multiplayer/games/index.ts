import { MINIGAMES } from '../../minigames/registry';
import { patient } from '../../minigames/ahead';
import { LazySession } from '../../minigames/lazy';
import type { MiniGameId } from '../../minigames/schema';
import type { Session } from '../../minigames/types';
import type { SharedContext, SharedGame, SharedSession } from '../contract';
import { useRoomStore } from '../store';

// The games that friends can play together. SharedGameHost runs them.

/** The code of a game comes when it starts; events wait in the host meanwhile. */
export const later =
  (id: MiniGameId, load: () => Promise<(ctx: SharedContext) => Session>) =>
  (ctx: SharedContext): SharedSession => {
    const about = { id, title: '', modes: [] };
    let game: SharedSession | undefined;
    const lazy = new LazySession(
      {
        ...about,
        about: '',
        load: async () => {
          const start = await patient(load).catch((error: unknown) => {
            // The others must not wait for him.
            useRoomStore.getState().quitMatch();
            throw error;
          });
          return { ...about, start: () => (game = start(ctx)) };
        },
      },
      ctx,
      ctx.match.mode,
    );
    // What only games with friends have goes through to the game itself.
    return Object.assign(lazy, { turnSign: () => game?.turnSign?.() });
  };

/** What the game is called among friends. */
export const titleOf = (id: MiniGameId): string =>
  SHARED_GAMES.find((g) => g.id === id)?.title ?? MINIGAMES[id].title;

/** Places in a team of this game. */
export const placesOf = (game: string): number =>
  SHARED_GAMES.find((g) => g.id === game)?.most ?? 8;

/** Everybody for himself, in all its modes or only in some of them. */
const each = (id: MiniGameId, ...some: string[]): SharedGame => ({
  id,
  modes: some.length ? some : MINIGAMES[id].modes.map((m) => m.id),
  sides: 'each',
  start: later(id, () => import('./each-games').then((m) => m.startEach)),
});

const rally = (id: 'badminton' | 'tabletennis'): SharedGame => ({
  id,
  modes: ['game', 'quick'],
  sides: 'two',
  most: 2,
  start: later(id, () => import('./rally').then((m) => m.startRally(id))),
});

export const SHARED_GAMES: readonly SharedGame[] = [
  {
    id: 'cricket',
    modes: ['match'],
    sides: 'two',
    start: later('cricket', () =>
      import('./cricket').then((m) => m.startCricket),
    ),
  },
  {
    id: 'futsal',
    modes: ['3v3', '5v5', 'quick'],
    sides: 'two',
    most: 5,
    start: later('futsal', () => import('./futsal').then((m) => m.startFutsal)),
  },
  {
    id: 'basketball',
    modes: ['duel', 'freethrows', 'shootout'],
    sides: 'two',
    start: later('basketball', () =>
      import('./basketball').then((m) => m.startBasketball),
    ),
  },
  {
    id: 'chess',
    modes: ['medium'],
    sides: 'two',
    start: later('chess', () => import('./chess').then((m) => m.startChess)),
  },
  {
    id: 'carrom',
    modes: ['two'],
    sides: 'two',
    start: later('carrom', () => import('./carrom').then((m) => m.startCarrom)),
  },
  {
    id: 'armwrestling',
    modes: ['medium'],
    sides: 'two',
    start: later('armwrestling', () =>
      import('./armwrestling').then((m) => m.startArmwrestling),
    ),
  },
  {
    id: 'kites',
    modes: ['day'],
    sides: 'two',
    start: later('kites', () => import('./kites').then((m) => m.startKites)),
  },
  {
    id: 'streetcricket',
    modes: ['three'],
    sides: 'two',
    start: later('streetcricket', () =>
      import('./street').then((m) => m.startStreet),
    ),
  },
  rally('badminton'),
  rally('tabletennis'),
  // The game for one, for everybody at the same time, with one table of scores.
  each('quiz'),
  each('labdebug'),
  each('bookhunt'),
  each('attendance'),
  each('presentation'),
  each('paperthrow'),
  each('sneakphone', 'khansi', 'achanak', 'radar'),
  each('raindash'),
  each('photohunt'),
  {
    id: 'fogfriend',
    modes: MINIGAMES.fogfriend.modes.map((m) => m.id),
    sides: 'each',
    start: later('fogfriend', () =>
      import('./fogfriend').then((m) => m.startFog),
    ),
  },
  each('ghostrace'),
  {
    id: 'afterdark',
    modes: MINIGAMES.afterdark.modes.map((m) => m.id),
    sides: 'each',
    start: later('afterdark', () =>
      import('./afterdark').then((m) => m.startNight),
    ),
  },
  each('parkingpuzzle'),
  each('bikerepair'),
  each('chairush', 'friday'),
  each('fypdemo'),
  each('examweek', 'new'),
  each('radio'),
  each('rumours'),
  each('farewell'),
  each('societyweek'),
  {
    id: 'bombfblock',
    modes: ['boom'],
    sides: 'each',
    start: later('bombfblock', () =>
      import('./bombfblock').then((m) => m.startBomb),
    ),
  },
];
