import { patient } from '../ahead';
import { walkMap } from '../../state/npc-store';
import type {
  GameCard,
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
  /** Start card; the host then holds the game until the player starts. */
  card?: GameCard;
  load: () => Promise<WorldGameModule>;
}

/** The walking map is there long before anybody can open the phone; a slow line gets this long. */
const PATIENCE_S = 25;

/** Stands in until the game's file has arrived. */
class LazySession implements Session {
  private inner?: Session;
  private file?: WorldGameModule;
  private failed?: MiniGameResult;
  private gone = false;
  private waited = 0;

  constructor(
    private readonly def: LazyDef,
    private readonly ctx: MiniGameContext,
    private readonly mode: string,
  ) {
    patient(def.load).then(
      (file) => {
        if (!this.gone) this.file = file;
      },
      () => this.fail(),
    );
  }
  get freeMovement() {
    return this.inner?.freeMovement ?? !this.def.camera;
  }
  get ownsCamera() {
    return this.inner?.ownsCamera ?? Boolean(this.def.camera);
  }
  get pace() {
    return this.inner?.pace;
  }
  get quit() {
    return this.inner?.quit;
  }
  private fail() {
    this.failed = {
      summary: 'The game could not be loaded. Please try again.',
      score: {},
    };
  }
  /** Starts the game as soon as its file and the walking map are there. */
  private ready(dt: number) {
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
  }
  update(dt: number) {
    this.ready(dt);
    this.inner?.update(dt);
  }
  whileCard(dt: number) {
    this.ready(dt);
    this.inner?.whileCard?.(dt);
  }
  escape() {
    return this.inner?.escape?.() ?? false;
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
  forFriends() {
    return this.inner?.forFriends?.() ?? [];
  }
  fromFriend(fact: number, name: string) {
    return this.inner?.fromFriend?.(fact, name) ?? false;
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
  ...(def.card ? { card: def.card } : {}),
  start: (ctx, mode) => new LazySession(def, ctx, mode),
});
