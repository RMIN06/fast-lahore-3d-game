import { MINIGAMES } from '../../minigames/registry';
import { patient } from '../../minigames/ahead';
import { LazySession } from '../../minigames/lazy';
import type { MiniGameId } from '../../minigames/schema';
import type { Session } from '../../minigames/types';
import type { SharedContext, SharedGame } from '../contract';
import { useRoomStore } from '../store';

// The games that friends can play together. SharedGameHost runs them.

/** The code of a game comes when it starts; events wait in the host meanwhile. */
export const later =
  (id: MiniGameId, load: () => Promise<(ctx: SharedContext) => Session>) =>
  (ctx: SharedContext): Session => {
    const about = { id, title: '', modes: [] };
    return new LazySession(
      {
        ...about,
        about: '',
        load: async () => {
          const start = await patient(load).catch((error: unknown) => {
            // The others must not wait for him.
            useRoomStore.getState().quitMatch();
            throw error;
          });
          return { ...about, start: () => start(ctx) };
        },
      },
      ctx,
      ctx.match.mode,
    );
  };

/** What the game is called among friends. */
export const titleOf = (id: MiniGameId): string =>
  SHARED_GAMES.find((g) => g.id === id)?.title ?? MINIGAMES[id].title;

const each = (id: MiniGameId, ...modes: string[]): SharedGame => ({
  id,
  modes,
  sides: 'each',
  start: later(id, () => import('./each-games').then((m) => m.startEach)),
});

const rally = (id: 'badminton' | 'tabletennis'): SharedGame => ({
  id,
  modes: ['game', 'quick'],
  sides: 'two',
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
    start: later('futsal', () => import('./futsal').then((m) => m.startFutsal)),
  },
  {
    id: 'basketball',
    modes: ['freethrows', 'shootout'],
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
  each('quiz', 'five', 'surprise'),
  each('labdebug', 'four'),
  each('bookhunt', 'timed'),
  each('attendance', 'arrows', 'memory'),
  each('presentation', 'talk'),
  each('paperthrow', 'round'),
  each('sneakphone', 'khansi', 'achanak', 'radar'),
  each('raindash', 'gate-library', 'library-f', 'gate3-c'),
  each('photohunt', 'round'),
  each('fogfriend', 'rounds'),
  each('ghostrace', 'gate5-f', 'garden-loop', 'gate3-cafe'),
  each('afterdark', 'night'),
  each('parkingpuzzle', 'first', 'middle', 'hard'),
  each('bikerepair', 'friends', 'mystery'),
  each('chairush', 'friday'),
  each('fypdemo', 'chai', 'bus', 'plant'),
  each('examweek', 'new'),
  each('radio', 'show'),
  each('rumours', 'today', 'old'),
  each('farewell', 'walk'),
  each('societyweek', 'planes', 'poems', 'puddles'),
];
