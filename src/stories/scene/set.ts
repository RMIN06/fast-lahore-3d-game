import './scene.css';
import { Group, MathUtils, Object3D, Vector3 } from 'three';
import type {
  BufferGeometry,
  Material,
  PerspectiveCamera,
  Scene,
  Texture,
} from 'three';
import { askShaders, shadersReady } from '../../realism/prepare';
import { useAppStore } from '../../state/app-store';
import { npcCurtain } from '../../state/npc-store';
import { useTaskStore } from '../../state/task-store';
import { playSound } from '../../systems/audio-events';
import type { SoundId } from '../../systems/audio-events';
import { presetOf } from '../../systems/presets';
import { DEFAULT_AVATAR } from '../../systems/save';
import type { PersonId } from '../../realism/people';
import { Talk } from '../../minigames/classroom/hud';
import type { Caption } from '../../minigames/classroom/hud';
import { Athlete } from '../../minigames/sports/athlete';
import type { Motion, Stance } from '../../minigames/sports/athlete';
import { Players } from '../../minigames/sports/players';
import type { MiniGameContext, Vec3 } from '../../minigames/types';
import { coveredPerson } from '../covered';

// A film set on the campus for the exam week and the project demo: people who
// are moved joint by joint in world coordinates, one camera, and a dispose()
// that puts everything back.

export const { clamp, lerp } = MathUtils;
export const smooth = (t: number) => {
  const k = clamp(t, 0, 1);
  return k * k * (3 - 2 * k);
};
export const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** The yaw that looks from a to b. */
export const facing = (ax: number, az: number, bx: number, bz: number) =>
  Math.atan2(-(bx - ax), -(bz - az));

export type Side = Caption['side'];
const nearest = new Vector3();

export class FilmSet {
  readonly group = new Group();
  readonly players = new Players();
  readonly people: Athlete[] = [];
  private readonly byId = new Map<string, Athlete>();
  readonly talk = new Talk();
  readonly avatar = useAppStore.getState().profile?.avatar ?? DEFAULT_AVATAR;
  readonly camera: PerspectiveCamera;
  readonly drawn = typeof document !== 'undefined';
  private readonly undo: (() => void)[] = [];
  private readonly owned: { dispose(): void }[] = [];
  private readonly eye = new Vector3();
  private readonly aim = new Vector3();
  private fov = 60;
  private filming = false;
  /** Leans the picture to one side (rad). */
  roll = 0;

  constructor(readonly ctx: MiniGameContext) {
    this.camera = ctx.camera as PerspectiveCamera;
    this.group.name = 'film-set';
    ctx.scene.add(this.group);
    const { player } = ctx;
    const feet = player.feet(),
      yaw = player.yaw();
    const { seated } = useTaskStore.getState();
    if (seated) useTaskStore.getState().setSeated(undefined);
    this.onEnd(() => {
      player.teleport(feet);
      player.setYaw(yaw);
      if (seated) useTaskStore.getState().setSeated(seated);
    });
    let top: Object3D = ctx.scene;
    while (top.parent) top = top.parent;
    const body = top.getObjectByName('player-body');
    if (body) {
      const s = body.scale.x;
      body.scale.setScalar(1e-4);
      this.onEnd(() => body.scale.setScalar(s));
    }
    this.onEnd(() => {
      npcCurtain.current = undefined;
    });
    // The signs and hints of the campus stay away (ui/class-hud.css).
    const page = globalThis.document?.documentElement;
    page?.classList.add('playing-class', 'playing-story');
    this.onEnd(() => page?.classList.remove('playing-class', 'playing-story'));
  }

  /** Its shaders are not built yet: nothing of it is seen. */
  cold = false;
  /**
   * Has the driver build the shaders of all that stands here in the background.
   * Built when it is first seen, they stop the picture for seconds, and the
   * button of the start card with it.
   */
  async warm() {
    const gl = this.ctx.renderer;
    if (!gl || !this.drawn) return;
    let top: Object3D = this.ctx.scene;
    while (top.parent) top = top.parent;
    this.cold = true;
    this.group.visible = false;
    this.onEnd(() => (this.cold = false));
    try {
      // The bodies come from a file of their own.
      for (let i = 0; i < 100 && this.cold; i += 1) {
        if (this.people.every((p) => p.here)) break;
        await new Promise((r) => setTimeout(r, 50));
      }
      if (!this.cold) return;
      const { post } = presetOf(useAppStore.getState().settings);
      await askShaders(gl, top as Scene, this.camera, this.group, post);
      await shadersReady(gl);
    } catch {
      // Then each is built when it is first seen.
    } finally {
      this.cold = false;
      this.group.visible = true;
    }
  }

  /** Runs once at the end, the last one first. */
  onEnd(fn: () => void) {
    this.undo.push(fn);
  }
  own<T extends BufferGeometry | Material | Texture | { dispose(): void }>(
    thing: T,
  ): T {
    this.owned.push(thing);
    return thing;
  }

  /** The campus crowd stays away from here. */
  curtain(hides: (at: readonly [number, number, number]) => boolean) {
    npcCurtain.current = hides;
  }

  person(
    id: string,
    body: 'male' | 'female',
    shirt: string,
    stance: Stance,
    more: { person?: PersonId; you?: boolean; parent?: Object3D } = {},
  ): Athlete {
    const known = this.byId.get(id);
    if (known) {
      known.stand(stance);
      known.motion = undefined;
      known.root.visible = true;
      return known;
    }
    const person = coveredPerson(
      more.you ? this.avatar.body : body,
      more.person,
    );
    const a = new Athlete(
      this.players.figure({
        id,
        body: more.you ? this.avatar.body : body,
        shirt,
        avatar: more.you ? this.avatar : undefined,
        ...(person ? { person } : {}),
      }),
      stance,
    );
    this.people.push(a);
    this.byId.set(id, a);
    (more.parent ?? this.group).add(a.root);
    return a;
  }

  /** The player's hidden body goes along, so that the rooms here are loaded. */
  bring(x: number, y: number, z: number) {
    this.ctx.player.teleport([x, y, z]);
  }

  sound(id: SoundId, at?: Vec3, strength = 0.7, delay?: number) {
    playSound(id, {
      strength,
      ...(delay === undefined ? {} : { delay }),
      ...(at ? { at } : {}),
    });
  }

  /** Where somebody is in the picture, for their words. */
  sideOf(p: { x: number; y: number; z: number }): Side {
    nearest.set(p.x, p.y + 1.4, p.z).project(this.camera);
    if (nearest.z > 1) return nearest.x > 0 ? 'left' : 'right';
    return nearest.x < -0.33 ? 'left' : nearest.x > 0.33 ? 'right' : 'top';
  }
  say(
    who: string,
    text: string,
    from?: Athlete,
    tone: Caption['tone'] = 'say',
  ) {
    this.talk.say(who, text, from ? this.sideOf(from.at) : 'top', tone);
  }

  /** The next picture begins at once instead of gliding there. */
  cut() {
    this.filming = false;
  }
  film(
    dt: number,
    at: Readonly<Vector3>,
    look: Readonly<Vector3>,
    fov: number,
    rate = 6,
  ) {
    const { camera } = this;
    if (!this.filming) {
      this.filming = true;
      this.eye.copy(at);
      this.aim.copy(look);
      this.fov = fov;
    }
    const k = ease(rate, dt);
    this.eye.lerp(at, k);
    this.aim.lerp(look, k);
    this.fov += (fov - this.fov) * k;
    camera.position.copy(this.eye);
    camera.up.set(0, 1, 0);
    camera.lookAt(this.aim);
    if (this.roll) camera.rotateZ(this.roll);
    // Narrow windows see the same width.
    const tall = Math.tan((this.fov * Math.PI) / 360);
    const wide = Math.max(tall, (tall * 1.5) / camera.aspect);
    const now = Math.min(105, (Math.atan(wide) * 360) / Math.PI);
    if (Math.abs(now - camera.fov) > 0.01) {
      camera.fov = now;
      camera.updateProjectionMatrix();
    }
  }

  update(dt: number) {
    this.talk.update(dt);
    // The hidden player stands beside chairs and doors: no "Sit" on the screen.
    const tasks = useTaskStore.getState();
    if (tasks.focus) tasks.setFocus(undefined);
    for (let i = 0; i < this.people.length; i += 1) {
      const a = this.people[i]!;
      if (a.root.visible) a.update(dt);
    }
  }

  dispose() {
    for (let i = this.undo.length - 1; i >= 0; i -= 1) this.undo[i]!();
    this.undo.length = 0;
    this.players.dispose();
    for (const o of this.owned) o.dispose();
    this.owned.length = 0;
    this.group.removeFromParent();
    this.group.clear();
  }
}

/**
 * A motion that lasts as long as it is wanted: the rows may be changed every
 * frame, so a hand stays exactly on a pen, a glass or a screwdriver.
 */
export const pose = (tracks: Motion['tracks'], fade = 0.18): Motion => ({
  seconds: 1e6,
  contact: 1e6,
  fade: [fade, 0.3],
  tracks,
});

const inBody = new Vector3();
/** Puts a row of a motion on a place in the world. */
export function handTo(
  who: Athlete,
  row: number[],
  x: number,
  y: number,
  z: number,
) {
  who.local(inBody.set(x, y, z), inBody);
  const k = who.solver.scale;
  row[1] = inBody.x / k;
  row[2] = inBody.y / k;
  row[3] = inBody.z / k;
}

/** First person: the head of this body would be in front of the camera. */
export function headless(who: Athlete, without = true) {
  who.root.getObjectByName('head')?.scale.setScalar(without ? 1e-3 : 1);
}
