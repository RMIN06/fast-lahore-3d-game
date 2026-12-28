import { fetchAhead, patient } from '../ahead';
import type { MiniGameContext, MiniGameDef, Session } from '../types';

// The classroom games arrive when one is started, so they cost nothing at the
// start of the game. Until then the session below keeps the place.

type Start = (ctx: MiniGameContext, mode: string) => Session;

/**
 * After two pictures: the start card is on the screen by then, so that nobody
 * looks at a black page while the class is made. A hidden page draws none.
 */
const painted = () =>
  new Promise<void>((done) => {
    if (typeof requestAnimationFrame === 'undefined') return done();
    requestAnimationFrame(() => requestAnimationFrame(() => done()));
    setTimeout(done, 300);
  });

export class LazySession implements Session {
  private real: Session | undefined;
  private failed: string | undefined;
  private gone = false;

  constructor(
    load: () => Promise<Start>,
    ctx: MiniGameContext,
    mode: string,
    readonly freeMovement: boolean,
    readonly ownsCamera: boolean,
  ) {
    patient(load)
      .then(async (start) => {
        await painted();
        if (!this.gone) this.real = start(ctx, mode);
      })
      .catch((error: unknown) => {
        console.warn('A classroom game could not start:', error);
        this.failed =
          error instanceof Error ? error.message : 'It could not be loaded.';
      });
  }
  update(dt: number) {
    this.real?.update(dt);
  }
  hud() {
    return (
      this.real?.hud() ?? {
        score: '',
        status: 'The class is coming in…',
        help: 'Esc exit',
      }
    );
  }
  result() {
    if (this.failed) return { summary: `Not today: ${this.failed}`, score: {} };
    return this.real?.result();
  }
  act(id: string) {
    this.real?.act?.(id);
  }
  whileCard(dt: number) {
    this.real?.whileCard?.(dt);
  }
  forFriends() {
    return this.real?.forFriends?.() ?? [];
  }
  fromFriend(fact: number, name: string) {
    if (!this.real) return false;
    return this.real.fromFriend?.(fact, name) ?? true;
  }
  escape() {
    return this.real?.escape?.() ?? false;
  }
  get quit() {
    return this.real?.quit;
  }
  dispose() {
    this.gone = true;
    this.real?.dispose();
  }
}

/** A mini-game whose code is loaded when it is started. */
export const lazyGame = (
  id: string,
  title: string,
  modes: MiniGameDef['modes'],
  load: () => Promise<Start>,
  { walks = false, card }: { walks?: boolean; card?: MiniGameDef['card'] } = {},
): MiniGameDef => {
  fetchAhead(load);
  return {
    id,
    title,
    modes,
    ...(card ? { card } : {}),
    start: (ctx, mode) => new LazySession(load, ctx, mode, walks, !walks),
  };
};
