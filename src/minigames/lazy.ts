import { freeMouse } from '../state/mouse-lock';
import { walkMapCame } from '../state/npc-store';
import { fetchAhead, patient } from './ahead';
import type {
  MiniGameContext,
  MiniGameDef,
  MiniGameHud,
  MiniGameResult,
  Session,
} from './types';

// A game that is downloaded when somebody plays it, so the first load of the
// campus stays small. Until it is there the player stands still and reads how
// it is played. Started with E there is no way chosen yet (ASK): the player
// picks one first, on the start card, or here when the game has none.

/** Mode for "ask the player". */
export const ASK = 'ask';

export interface LazyGame {
  id: string;
  title: string;
  modes: MiniGameDef['modes'];
  card?: MiniGameDef['card'];
  /** Rules in a sentence or two, read while choosing. Not needed with a card. */
  about?: string;
  load: () => Promise<MiniGameDef>;
}

const LEAVE = 'Leave';

export class LazySession implements Session {
  private inner?: Session;
  /** Why it does not run. */
  error?: unknown;
  private gone = false;
  private chosen?: string;

  constructor(
    private readonly game: LazyGame,
    private readonly ctx: MiniGameContext,
    mode: string,
  ) {
    if (mode !== ASK) {
      this.begin(mode);
      return;
    }
    // The answers are buttons: the mouse belongs to the player until one is taken.
    if (typeof document === 'undefined') return;
    freeMouse();
    ctx.listen(document, 'pointerlockchange', () => {
      if (!this.chosen) freeMouse();
    });
  }

  /** The ways to play, while none is chosen yet: buttons of the start card. */
  get asks(): MiniGameDef['modes'] {
    return this.chosen ? [] : this.game.modes;
  }
  pick(index: number) {
    const mode = this.asks[index];
    if (mode) this.begin(mode.id);
  }

  private begin(mode: string) {
    this.chosen = mode;
    // Without a picture (unit tests) nobody walks.
    const ways = this.ctx.renderer ? walkMapCame() : undefined;
    Promise.all([patient(this.game.load), ways]).then(
      ([def]) => {
        if (this.gone) return;
        try {
          this.inner = def.start(this.ctx, mode);
        } catch (error) {
          this.error = error;
        }
      },
      (error: unknown) => (this.error = error),
    );
  }

  get freeMovement() {
    return this.inner?.freeMovement ?? false;
  }
  get ownsCamera() {
    return this.inner?.ownsCamera ?? false;
  }
  get pace() {
    return this.inner?.pace;
  }

  whileCard(dt: number) {
    this.inner?.whileCard?.(dt);
  }
  update(dt: number) {
    if (this.inner) return this.inner.update(dt);
    if (this.chosen || this.error) return;
    const { modes } = this.game;
    for (let i = 0; i <= modes.length && !this.chosen; i += 1)
      if (this.ctx.input.consume(`choice${(i + 1) as 1}`)) {
        const mode = modes[i];
        if (mode) this.begin(mode.id);
        else this.left = true;
      }
  }
  private left = false;

  act(id: string) {
    this.inner?.act?.(id);
  }
  forFriends() {
    return this.inner?.forFriends?.() ?? [];
  }
  fromFriend(fact: number, name: string) {
    if (!this.inner) return false;
    return this.inner.fromFriend?.(fact, name) ?? true;
  }
  escape() {
    return this.inner?.escape?.() ?? false;
  }
  get quit() {
    return this.inner?.quit;
  }

  hud(): MiniGameHud {
    if (this.inner) return this.inner.hud();
    if (this.error)
      return {
        score: 'This game could not be loaded',
        status: 'Check the internet connection and try again.',
        help: 'Esc leaves',
      };
    if (this.chosen)
      return { score: 'One moment…', status: 'Setting up', help: 'Esc leaves' };
    const about = this.game.about ?? '';
    return {
      score: 'How do you want to play?',
      status: about,
      help: 'Press a number to choose · Esc leaves',
      question: {
        text: about,
        menu: this.game.title,
        options: [...this.game.modes.map((m) => m.label), LEAVE],
      },
    };
  }

  result(): MiniGameResult | undefined {
    if (this.left) return { summary: 'Another time, then.', score: {} };
    return this.inner?.result();
  }

  dispose() {
    this.gone = true;
    this.inner?.dispose();
  }
}

export const lazyGame = (game: LazyGame): MiniGameDef => {
  fetchAhead(game.load);
  return {
    id: game.id,
    title: game.title,
    modes: game.modes,
    ...(game.card ? { card: game.card } : {}),
    start: (ctx, mode) => new LazySession(game, ctx, mode),
  };
};

/** Games that were there before: the same question when they start with E. */
export const askFirst = (def: MiniGameDef): MiniGameDef => ({
  ...def,
  start: (ctx, mode) =>
    mode === ASK
      ? new LazySession({ ...def, load: async () => def }, ctx, mode)
      : def.start(ctx, mode),
});
