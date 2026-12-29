import { Group, InstancedMesh } from 'three';
import { playSound } from '../../systems/audio-events';
import { useMiniGameStore } from '../../state/minigame-store';
import { usePlayerStore } from '../../state/player-store';
import { AGAIN_HINT } from '../../ui/world/again';
import { yawTo } from '../kit';
import type {
  MiniGameContext,
  MiniGameHud,
  MiniGameResult,
  Session,
  Vec3,
  WorldHud,
} from '../types';
import { pretendNow } from './conditions';
import type { Conditions } from './conditions';
import { bearing } from './routes';

export type Brief = NonNullable<WorldHud['brief']>;
type Tone = NonNullable<WorldHud['flash']>['tone'];

/** Gives back what a game made; three.js keeps it on the graphics chip otherwise. */
export function freeTree(root: Group): void {
  root.traverse((o) => {
    const mesh = o as Partial<{
      geometry: { dispose(): void };
      material: { dispose(): void } | { dispose(): void }[];
    }> &
      typeof o;
    // People share their models: their own rig lets go of them.
    if (mesh.userData.shared) return;
    mesh.geometry?.dispose();
    // Its list of places is on the graphics chip as well.
    if (o instanceof InstancedMesh) o.dispose();
    const m = mesh.material;
    if (Array.isArray(m)) m.forEach((x) => x.dispose());
    else m?.dispose();
  });
  root.removeFromParent();
}

/**
 * One game around the campus: a page that explains it, the game itself, and an
 * end with a result. Everything put on `undo` is taken back on every way out.
 */
export abstract class WorldGame implements Session {
  readonly freeMovement: boolean = true;
  readonly ownsCamera: boolean = false;
  protected readonly root = new Group();
  protected readonly undo: (() => void)[] = [];
  protected phase: 'brief' | 'play' | 'over' = 'brief';
  /** Seconds since the start, in the game. */
  protected t = 0;
  private outcome?: MiniGameResult;
  private note: WorldHud['flash'] & { until: number } = {
    text: '',
    tone: 'plain',
    key: 0,
    until: -1,
  };
  private shown = 0;

  constructor(
    protected readonly ctx: MiniGameContext,
    /** Left out: the start card of the host has said it all, and the game begins at once. */
    private readonly brief?: Brief,
  ) {
    this.root.name = 'world-game';
    ctx.scene.add(this.root);
    // Unit tests have no page.
    const page = globalThis.document?.documentElement;
    page?.classList.add('playing-world');
    this.undo.push(() => page?.classList.remove('playing-world'));
  }

  protected pretend(conditions: Conditions) {
    this.undo.push(pretendNow(conditions));
    if (conditions.minutes === undefined) return;
    const page = globalThis.document?.documentElement;
    page?.classList.add('other-hour');
    this.undo.push(() => page?.classList.remove('other-hour'));
  }
  /** Another view (first or third person) for the game, and the old one after it. */
  protected view(mode: 'first' | 'third') {
    const before = usePlayerStore.getState().mode;
    if (before === mode) return;
    usePlayerStore.getState().setMode(mode);
    this.undo.push(() => {
      // Somebody who changed it back is left alone.
      if (usePlayerStore.getState().mode === mode)
        usePlayerStore.getState().setMode(before);
    });
  }
  /**
   * Call it before the first `place`: whoever leaves before the end, also on the
   * start card, stands again where they were. After a result they stay.
   */
  protected comeBack() {
    const { player } = this.ctx;
    const feet = player.feet(),
      yaw = player.yaw();
    this.undo.push(() => {
      if (this.outcome) return;
      player.teleport(feet);
      player.setYaw(yaw);
    });
  }
  protected place(at: Vec3, look: readonly number[]) {
    this.ctx.player.teleport([at[0], at[1] + 0.02, at[2]]);
    this.ctx.player.setYaw(yawTo(at, look));
  }

  /** The player pressed the start key. */
  protected begin(): void {}
  /** Every frame while the explanation is open. */
  protected wait(dt: number): void {
    void dt;
  }
  protected abstract play(dt: number): void;
  protected abstract score(): string;
  protected abstract status(): string;
  protected abstract help(): string;
  protected abstract extra(): Omit<WorldHud, 'brief' | 'flash'>;

  update(dt: number) {
    this.shown += dt;
    if (this.phase === 'over') return;
    if (this.phase === 'brief' && !this.brief) {
      this.phase = 'play';
      this.begin();
    }
    if (this.phase === 'brief') {
      this.wait(dt);
      const { input } = this.ctx;
      const e = input.consume('interact'),
        click = input.consume('primary');
      if (!e && !click) return;
      // A press meant for this page starts nothing else.
      input.consume('jump');
      input.consume('secondary');
      this.phase = 'play';
      this.begin();
      return;
    }
    this.t += dt;
    this.play(dt);
  }
  protected say(text: string, tone: Tone = 'plain', seconds = 1.8) {
    this.note = {
      text,
      tone,
      key: this.note.key + 1,
      until: this.shown + seconds,
    };
  }
  protected finish(result: MiniGameResult) {
    if (this.phase === 'over') return;
    this.phase = 'over';
    // With friends (their games carry a crew) Enter is for talking: no hint there.
    this.outcome =
      result.details && !('crew' in this)
        ? { ...result, details: [...result.details, AGAIN_HINT] }
        : result;
  }
  protected toward(target: readonly number[]): number {
    const { player } = this.ctx;
    return bearing(player.feet(), player.yaw(), target);
  }
  protected away(target: readonly number[]): number {
    const f = this.ctx.player.feet();
    return Math.hypot(f[0] - target[0]!, f[2] - target[2]!);
  }

  /** Esc in the play opens the menu; while one still reads it leaves at once. */
  escape(): boolean {
    if (this.phase !== 'play') return false;
    useMiniGameStore.getState().openMenu();
    return true;
  }
  hud(): MiniGameHud {
    const brief = this.phase === 'brief' && this.brief;
    const { text, tone, key, until } = this.note;
    return {
      score: this.score(),
      status: brief ? 'Read how to play' : this.status(),
      help: this.help(),
      world: {
        ...this.extra(),
        ...(brief ? { brief } : {}),
        ...(this.shown < until ? { flash: { text, tone, key } } : {}),
      },
    };
  }
  result() {
    return this.outcome;
  }
  dispose() {
    for (const back of this.undo.splice(0).reverse()) back();
    freeTree(this.root);
  }
}

/** A dry tick for each of the last seconds. */
export class LastSeconds {
  private said = Infinity;
  constructor(private readonly from = 10) {}
  /** Call it with the seconds that are left; true while they are the last ones. */
  update(left: number): boolean {
    if (left > this.from || left <= 0) {
      this.said = Infinity;
      return false;
    }
    const now = Math.ceil(left);
    if (now < this.said) {
      this.said = now;
      playSound('go-tick', { strength: now <= 3 ? 0.7 : 0.35 });
    }
    return true;
  }
}

/** Three, two, one, go: true once, on "go". */
export class Countdown {
  private left = 3;
  private said = 4;
  constructor(private readonly say: (text: string) => void) {}
  get running() {
    return this.left > 0;
  }
  update(dt: number): boolean {
    if (this.left <= 0) return false;
    const now = Math.ceil(this.left);
    if (now < this.said) {
      this.said = now;
      this.say(String(now));
      playSound('go-tick', { strength: 0.6 });
    }
    this.left -= dt;
    if (this.left > 0) return false;
    this.say('Go!');
    playSound('go-start', { strength: 0.8 });
    return true;
  }
}
