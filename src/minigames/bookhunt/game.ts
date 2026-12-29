import { heartbeat } from '../../fx/screen';
import { BookHunt } from '../rounds-game';
import type {
  MiniGameContext,
  MiniGameDef,
  MiniGameHud,
  MiniGameResult,
} from '../types';

// Library book hunt: find the books by call number before time runs out
// (counts and time from data/minigames.json). Played in the library.

/** From this many seconds on the hunt is in a hurry. */
const HURRY = 15;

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

  private hurry = false;
  override update(dt: number) {
    super.update(dt);
    // The last seconds are felt: the heart beats faster.
    const t = this.wanted;
    const hurry = t !== undefined && t.left <= HURRY;
    if (hurry === this.hurry) return;
    this.hurry = hurry;
    heartbeat(hurry ? 104 : 0, 0.45);
  }

  override dispose() {
    if (this.hurry) heartbeat(0);
    super.dispose();
  }

  /** With lines of its own the card offers "Play again". */
  override result(): MiniGameResult | undefined {
    const done = super.result();
    if (!done) return undefined;
    const { found = 0, total = 0, misses = 0 } = done.score;
    return {
      ...done,
      details: [
        `Wrong shelves: ${misses} (each costs 5 seconds)`,
        found === total
          ? 'Faster next time: the call number tells the shelf.'
          : 'The number on the shelf end is the way to the book.',
      ],
    };
  }

  /** E is in the list only in front of a shelf: anywhere else it does nothing. */
  override hud(): MiniGameHud {
    const f = this.library.focus();
    const t = this.wanted;
    return {
      ...super.hud(),
      // One line at the top says what to do, without reading anything else.
      goal: t
        ? `${this.hurry ? 'Hurry! ' : ''}Find ${t.call}: go to shelf ${t.shelf}`
        : undefined,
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
