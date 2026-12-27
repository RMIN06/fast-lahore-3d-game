import { BookHunt } from '../rounds-game';
import type { MiniGameContext, MiniGameDef, MiniGameHud } from '../types';

// Library book hunt: find the books by call number before time runs out
// (counts and time from data/minigames.json). Played in the library.

class LibraryHunt extends BookHunt {
  constructor(
    private readonly library: MiniGameContext,
    books: number,
    seconds: number,
  ) {
    super(library, books, seconds, () =>
      import('./library').then((m) => m.startLibrary),
    );
  }

  /** E is in the list only in front of a shelf: anywhere else it does nothing. */
  override hud(): MiniGameHud {
    const f = this.library.focus();
    return {
      ...super.hud(),
      keys: [
        ...(f?.kind === 'shelf' && f.code
          ? [['E', `search shelf ${f.code}`] as const]
          : []),
        ['WASD', 'walk'],
        ['Shift', 'hold: run'],
        ['Mouse', 'look at a shelf'],
      ],
    };
  }
}

export const bookhunt: MiniGameDef = {
  id: 'bookhunt',
  title: 'Library book hunt',
  modes: [{ id: 'timed', label: 'Timed search' }],
  start: (ctx) => {
    const { books, seconds } = (
      ctx.data as { bookhunt: { books: number; seconds: number } }
    ).bookhunt;
    return new LibraryHunt(ctx, books, seconds);
  },
};
