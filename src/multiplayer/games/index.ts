import { MINIGAMES } from '../../minigames/registry';
import { patient } from '../../minigames/ahead';
import { LazySession } from '../../minigames/lazy';
import type { MiniGameId } from '../../minigames/schema';
import type { Session } from '../../minigames/types';
import type { SharedContext, SharedGame, SharedSession } from '../contract';
import { useSideStore } from '../side';
import { useRoomStore } from '../store';
import { setup as armwrestling } from './setup/armwrestling';
import { setup as basketball } from './setup/basketball';
import { setup as cricket } from './setup/cricket';
import { setup as futsal } from './setup/futsal';
import { setups } from './setup/others';
import { setupOf } from './setup/rally';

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
            const side = useSideStore.getState();
            if (side.solo) side.endSolo();
            else if (side.watching) side.stopWatching();
            else useRoomStore.getState().quitMatch();
            throw error;
          });
          return { ...about, start: () => (game = start(ctx)) };
        },
      },
      ctx,
      ctx.match.mode,
    );
    // What only games with friends have goes through to the game itself.
    return Object.assign(lazy, {
      turnSign: () => game?.turnSign?.(),
      carriesOn: (now: boolean) => game?.carriesOn?.(now),
    });
  };

/** What the game is called among friends. */
export const titleOf = (id: MiniGameId): string =>
  SHARED_GAMES.find((g) => g.id === id)?.title ?? MINIGAMES[id].title;

/** Places in a team of this game. */
export const placesOf = (game: string): number =>
  SHARED_GAMES.find((g) => g.id === game)?.most ?? 8;

/** The start screen of a game without a file of its own. */
const own = (id: MiniGameId) => {
  const setup = setups[id];
  return setup ? { setup } : {};
};

/** Everybody for himself, in all its modes or only in some of them. */
const each = (id: MiniGameId, ...some: string[]): SharedGame => ({
  id,
  modes: some.length ? some : MINIGAMES[id].modes.map((m) => m.id),
  sides: 'each',
  ...own(id),
  start: later(id, () => import('./each-games').then((m) => m.startEach)),
});

const rally = (id: 'badminton' | 'tabletennis'): SharedGame => ({
  id,
  modes: ['game', 'quick'],
  sides: 'two',
  most: 2,
  setup: setupOf(id),
  alone: true,
  start: later(id, () => import('./rally').then((m) => m.startRally(id))),
});

export const SHARED_GAMES: readonly SharedGame[] = [
  {
    id: 'cricket',
    modes: ['match'],
    sides: 'two',
    setup: cricket,
    alone: true,
    // Only who decides the ball needs every step of a fielder.
    live: ['go'],
    start: later('cricket', () =>
      import('./cricket').then((m) => m.startCricket),
    ),
  },
  {
    id: 'futsal',
    modes: ['3v3', '5v5', 'quick'],
    sides: 'two',
    most: 5,
    setup: futsal,
    alone: true,
    live: ['s', 'me'],
    start: later('futsal', () => import('./futsal').then((m) => m.startFutsal)),
  },
  {
    id: 'basketball',
    modes: ['duel', 'freethrows', 'shootout'],
    sides: 'two',
    setup: basketball,
    alone: true,
    live: ['me'],
    start: later('basketball', () =>
      import('./basketball').then((m) => m.startBasketball),
    ),
  },
  {
    id: 'chess',
    modes: ['medium'],
    sides: 'two',
    ...own('chess'),
    start: later('chess', () => import('./chess').then((m) => m.startChess)),
  },
  {
    id: 'carrom',
    modes: ['two'],
    sides: 'two',
    ...own('carrom'),
    live: ['aim'],
    start: later('carrom', () => import('./carrom').then((m) => m.startCarrom)),
  },
  {
    id: 'armwrestling',
    modes: ['medium'],
    sides: 'two',
    setup: armwrestling,
    alone: true,
    live: ['do'],
    start: later('armwrestling', () =>
      import('./armwrestling').then((m) => m.startArmwrestling),
    ),
  },
  {
    id: 'kites',
    modes: ['day'],
    sides: 'two',
    ...own('kites'),
    live: ['kites'],
    start: later('kites', () => import('./kites').then((m) => m.startKites)),
  },
  {
    id: 'streetcricket',
    modes: ['three'],
    sides: 'two',
    ...own('streetcricket'),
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
    ...own('fogfriend'),
    start: later('fogfriend', () =>
      import('./fogfriend').then((m) => m.startFog),
    ),
  },
  each('ghostrace'),
  {
    id: 'afterdark',
    modes: MINIGAMES.afterdark.modes.map((m) => m.id),
    sides: 'each',
    ...own('afterdark'),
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
    ...own('bombfblock'),
    start: later('bombfblock', () =>
      import('./bombfblock').then((m) => m.startBomb),
    ),
  },
];
