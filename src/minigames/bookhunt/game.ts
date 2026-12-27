import { BookHunt } from '../rounds-game';
import type { MiniGameDef } from '../types';

// Library book hunt: find the books by call number before time runs out
// (counts and time from data/minigames.json). Played in the library.

export const bookhunt: MiniGameDef = {
  id: 'bookhunt',
  title: 'Library book hunt',
  modes: [{ id: 'timed', label: 'Timed search' }],
  start: (ctx) => {
    const { books, seconds } = (
      ctx.data as { bookhunt: { books: number; seconds: number } }
    ).bookhunt;
    return new BookHunt(ctx, books, seconds, () =>
      import('./library').then((m) => m.startLibrary),
    );
  },
};
