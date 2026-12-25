import { patient } from '../ahead';
import { walkMap } from '../../state/npc-store';
import type {
  MiniGameContext,
  MiniGameDef,
  MiniGameHud,
  MiniGameResult,
  Session,
} from '../types';

/** What a game around the campus exports from its own file. */
export interface WorldGameModule {
  start(ctx: MiniGameContext, mode: string): Session;
}
interface LazyDef {
  id: string;
  title: string;
  modes: MiniGameDef['modes'];
  /** The game drives the camera and the player stands still. */
  camera?: boolean;
  load: () => Promise<WorldGameModule>;
}

/** The walking map is there long before anybody can open the phone; a slow line gets this long. */
const PATIENCE_S = 25;

/** Stands in until the game's file has arrived. */
class LazySession implements Session {
  readonly freeMovement: boolean;
  readonly ownsCamera: boolean;
  private inner?: Session;
  private file?: WorldGameModule;
  private failed?: MiniGameResult;
  private gone = false;
  private waited = 0;

  constructor(
    def: LazyDef,
    private readonly ctx: MiniGameContext,
    private readonly mode: string,
  ) {
    this.freeMovement = !def.camera;
    this.ownsCamera = Boolean(def.camera);
    patient(def.load).then(
      (file) => {
        if (!this.gone) this.file = file;
      },
      () => this.fail(),
    );
  }
  private fail() {
    this.failed = {
      summary: 'The game could not be loaded. Please try again.',
      score: {},
    };
  }
  update(dt: number) {
    if (!this.inner && !this.failed) {
      this.waited += dt;
      if (this.file && walkMap.query)
        try {
          this.inner = this.file.start(this.ctx, this.mode);
        } catch (error) {
          console.error(error);
          this.fail();
        }
      else if (this.waited > PATIENCE_S) this.fail();
    }
    this.inner?.update(dt);
  }
  hud(): MiniGameHud {
    return (
      this.inner?.hud() ?? { score: '', status: 'Getting ready…', help: '' }
    );
  }
  result() {
    return this.failed ?? this.inner?.result();
  }
  act(id: string) {
    this.inner?.act?.(id);
  }
  dispose() {
    this.gone = true;
    this.inner?.dispose();
  }
}

/** A mini-game whose code is fetched when somebody plays it. */
export const lazyGame = (def: LazyDef): MiniGameDef => ({
  id: def.id,
  title: def.title,
  modes: def.modes,
  start: (ctx, mode) => new LazySession(def, ctx, mode),
});
