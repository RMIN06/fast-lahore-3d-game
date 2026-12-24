import { LazySession } from '../../minigames/lazy';
import type { MiniGameId } from '../../minigames/schema';
import type { Session } from '../../minigames/types';
import type { SharedContext, SharedGame } from '../contract';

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
          const start = await load();
          return { ...about, start: () => start(ctx) };
        },
      },
      ctx,
      ctx.match.mode,
    );
  };

export const SHARED_GAMES: readonly SharedGame[] = [
  {
    id: 'cricket',
    modes: ['batting'],
    sides: 'two',
    start: later('cricket', () =>
      import('./cricket').then((m) => m.startCricket),
    ),
  },
];
