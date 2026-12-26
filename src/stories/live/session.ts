import { PerspectiveCamera, Vector3 } from 'three';
import type { Object3D } from 'three';
import type {
  LiveHud,
  MiniGameContext,
  MiniGameHud,
} from '../../minigames/types';
import type { Pace } from '../../systems/player-controller';
import { usePlayerStore } from '../../state/player-store';
import type { SoundId } from '../../systems/audio-events';
import { playSound } from '../../systems/audio-events';
import { StorySession } from '../kit/stage';
import type { Script, Stage, Step } from '../kit/stage';
import type { Person } from './troupe';

// What a story played by hand has more than one that is read: its own signs on
// the screen, a camera that glides from one place to the next, speech without
// waiting for a key.

const eye = new Vector3(),
  aim = new Vector3(),
  back = new Vector3();

export class Live {
  goal = '';
  aim: LiveHud['aim'];
  over: string | undefined;
  chips: [string, string][] = [];
  meter: LiveHud['meter'];
  way: LiveHud['way'];
  keys: [string, string][] = [];
  photo: LiveHud['photo'];
  glass: HTMLCanvasElement | undefined;
  pace: Pace | undefined;
  /** Moves the picture behind the start card. */
  card: ((dt: number) => void) | undefined;
  private caption:
    (NonNullable<LiveHud['caption']> & { until: number }) | undefined;
  private shout: (NonNullable<LiveHud['big']> & { until: number }) | undefined;
  private title:
    (NonNullable<LiveHud['title']> & { until: number }) | undefined;
  private count = 0;
  /** Where the camera is now, for gliding. */
  private readonly from = new Vector3();
  private readonly fromAim = new Vector3();
  private glide = 0;
  private glideLong = 1;
  readonly eye = new Vector3();
  readonly target = new Vector3();
  private lens = 0;
  private lensBefore = 0;

  constructor(readonly stage: Stage) {}

  /** Said into the round; stays as long as one needs to read it. */
  say(who: string, text: string, seconds = 1.3 + text.length * 0.052): number {
    this.caption = {
      id: ++this.count,
      who,
      text,
      until: this.stage.clock + seconds,
    };
    return seconds;
  }
  /** The same, and the script waits for the end of it. */
  *says(who: string, text: string, rest = 0.15): Step {
    yield* this.stage.wait(this.say(who, text) + rest);
  }
  hush(): void {
    this.caption = undefined;
  }
  big(text: string, tone: 'good' | 'bad' | 'plain' = 'plain'): void {
    this.shout = {
      id: ++this.count,
      text,
      tone,
      until: this.stage.clock + 1.7,
    };
  }
  chapter(small: string, text: string): void {
    this.title = {
      id: ++this.count,
      small,
      text,
      until: this.stage.clock + 2.9,
    };
    playSound('go-start', { strength: 0.55 });
  }
  sound(id: SoundId, strength?: number, at?: Vector3): void {
    this.stage.sound(id, strength, at ? [at.x, at.y, at.z] : undefined);
  }

  hud(): LiveHud {
    const { clock } = this.stage;
    const out: LiveHud = {};
    if (this.caption && clock < this.caption.until) {
      const { id, who, text } = this.caption;
      out.caption = { id, who, text };
    }
    if (this.shout && clock < this.shout.until) {
      const { id, text, tone } = this.shout;
      out.big = { id, text, tone };
    }
    if (this.title && clock < this.title.until) {
      const { id, small, text } = this.title;
      out.title = { id, small, text };
    }
    if (this.aim) out.aim = this.aim;
    if (this.over) out.over = this.over;
    if (this.chips.length) out.chips = this.chips;
    if (this.meter) out.meter = this.meter;
    if (this.way) out.way = this.way;
    if (this.keys.length) out.keys = this.keys;
    if (this.photo) out.photo = this.photo;
    if (this.glass) out.glass = this.glass;
    return out;
  }

  // ---- camera ----

  /** The next views are reached in a glide of so many seconds. */
  ease(seconds: number): void {
    const { camera } = this.stage.ctx;
    this.from.copy(camera.position);
    camera.getWorldDirection(this.fromAim).multiplyScalar(6).add(this.from);
    this.glide = this.glideLong = seconds;
  }
  /** The camera is the story's: `see` is asked in every frame for its place and target. */
  film(see: (eye: Vector3, target: Vector3) => void, glide = 0): void {
    if (glide > 0) this.ease(glide);
    else this.glide = 0;
    this.stage.camera = () => {
      see(eye, aim);
      this.look(eye, aim);
    };
  }
  private last = 0;
  private look(at: Vector3, to: Vector3): void {
    const { camera } = this.stage.ctx;
    const dt = Math.min(0.1, Math.max(0, this.stage.clock - this.last));
    this.last = this.stage.clock;
    if (this.glide > 0) {
      this.glide = Math.max(0, this.glide - dt);
      const t = 1 - this.glide / this.glideLong;
      const k = t * t * (3 - 2 * t);
      this.eye.lerpVectors(this.from, at, k);
      this.target.lerpVectors(this.fromAim, to, k);
    } else {
      this.eye.copy(at);
      this.target.copy(to);
    }
    camera.position.copy(this.eye);
    camera.up.set(0, 1, 0);
    camera.lookAt(this.target);
  }
  /** Over the right shoulder of the player, looking where the mouse looks. */
  shoulder({ far = 2.5, side = 0.62, up = 1.62, glide = 0 } = {}): void {
    const { player } = this.stage.ctx;
    this.film((e, t) => {
      const [x, y, z] = player.feet();
      const yaw = player.yaw(),
        pitch = player.pitch();
      const c = Math.cos(pitch);
      back.set(Math.sin(yaw) * c, -Math.sin(pitch), Math.cos(yaw) * c);
      e.set(
        x + Math.cos(yaw) * side,
        y + up,
        z - Math.sin(yaw) * side,
      ).addScaledVector(back, far);
      e.y = Math.max(e.y, y + 0.35);
      t.copy(e).addScaledVector(back, -10);
    }, glide);
  }
  /** Out of the eyes of the player. */
  eyes(glide = 0): void {
    const { player } = this.stage.ctx;
    this.film((e, t) => {
      const [x, y, z] = player.feet();
      const yaw = player.yaw(),
        pitch = player.pitch(),
        c = Math.cos(pitch);
      e.set(x, y + 1.62, z);
      t.set(
        x - Math.sin(yaw) * c * 6,
        y + 1.62 + Math.sin(pitch) * 6,
        z - Math.cos(yaw) * c * 6,
      );
    }, glide);
  }
  /** Zoom: another opening angle until `lensBack`. */
  fov(degrees: number): void {
    const { camera } = this.stage.ctx;
    if (!(camera instanceof PerspectiveCamera)) return;
    if (!this.lens) this.lensBefore = camera.fov;
    this.lens = degrees;
    camera.fov = degrees;
    camera.updateProjectionMatrix();
  }
  lensBack(): void {
    if (!this.lens) return;
    this.lens = 0;
    const { camera } = this.stage.ctx;
    if (!(camera instanceof PerspectiveCamera)) return;
    camera.fov = this.lensBefore;
    camera.updateProjectionMatrix();
  }
}

/** Somebody comes near another one, whoever moves. */
export const apart = (a: Person, b: Person): number =>
  Math.hypot(a.at.x - b.at.x, a.at.z - b.at.z);

export class LiveSession extends StorySession {
  private readonly live: Live;
  constructor(
    ctx: MiniGameContext,
    script: (stage: Stage, live: Live) => Script,
  ) {
    let live: Live | undefined;
    // The body of the campus is drawn in third person only; the story has its own.
    const player = usePlayerStore.getState();
    const { mode } = player;
    // The script puts the player elsewhere already behind the start card.
    const feet = ctx.player.feet(),
      yaw = ctx.player.yaw();
    super(ctx, (stage) => {
      live = new Live(stage);
      stage.onEnd(() => {
        live!.lensBack();
        usePlayerStore.getState().setMode(mode);
        ctx.player.teleport(feet);
        ctx.player.setYaw(yaw);
      });
      return script(stage, live);
    });
    this.live = live!;
  }
  get pace() {
    return this.live.pace;
  }
  whileCard(dt: number): void {
    this.stage.clock += dt;
    this.live.card?.(dt);
    this.stage.camera?.();
  }
  override hud(): MiniGameHud {
    const { live, stage } = this;
    const story = stage.hud();
    const charge = live.aim?.power;
    return {
      score: live.goal,
      status: '',
      help: 'Esc: menu',
      goal: live.goal || undefined,
      ...(charge === undefined ? {} : { charge }),
      story: { ...story, goal: live.goal, live: live.hud() },
    };
  }
}

/** Frees the shapes and paints of a thing a story made. */
export function scrap(o: Object3D): void {
  o.removeFromParent();
  o.traverse((x) => {
    const mesh = x as {
      geometry?: { dispose(): void };
      material?:
        | { dispose(): void; map?: { dispose(): void } | null }
        | { dispose(): void }[];
    };
    mesh.geometry?.dispose();
    const list = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];
    for (const m of list) {
      (m as { map?: { dispose(): void } | null }).map?.dispose();
      m.dispose();
    }
  });
}
