import { fetchAhead, patient } from '../ahead';
import type { MiniGameContext, MiniGameDef, Session } from '../types';

// The classroom games arrive when one is started, so they cost nothing at the
// start of the game. Until then the session below keeps the place.

type Start = (ctx: MiniGameContext, mode: string) => Session;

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
      .then((start) => {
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
  { walks = false } = {},
): MiniGameDef => {
  fetchAhead(load);
  return {
    id,
    title,
    modes,
    start: (ctx, mode) => new LazySession(load, ctx, mode, walks, !walks),
  };
};
