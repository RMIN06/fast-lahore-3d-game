import { Group, MathUtils, Vector3 } from 'three';
import type { Look, Press } from '../../systems/input-map';
import type {
  BufferGeometry,
  Material,
  Object3D,
  PerspectiveCamera,
  Texture,
} from 'three';
import { useAppStore } from '../../state/app-store';
import { npcCurtain } from '../../state/npc-store';
import { taskData, useTaskStore } from '../../state/task-store';
import { playSound } from '../../systems/audio-events';
import type { SoundId } from '../../systems/audio-events';
import { campusFurniture } from '../../systems/fixtures';
import type { Fixture } from '../../systems/fixtures';
import { hash } from '../../systems/npc';
import { DEFAULT_AVATAR } from '../../systems/save';
import { loadedCampus } from '../../world/campus';
import { CharacterRig } from '../../world/character-mesh';
import { npcLook } from '../../world/npc-meshes';
import type { PersonId } from '../../realism/people';
import { Athlete } from '../sports/athlete';
import type { Stance } from '../sports/athlete';
import { Players } from '../sports/players';
import type { MiniGameContext, Vec3 } from '../types';
import type { Venue } from '../venue';
import { Talk } from './hud';
import { classroomOf, worldOf } from './room';
import type { Classroom, Seat } from './room';

// What every classroom game needs: the room in its own frame, a class that
// belongs to the game (the walking crowd stays outside meanwhile), a camera at
// the player's seat, and one dispose() that puts everything back.

export const { clamp } = MathUtils;
export const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Names for people of the class; first names only, nobody real is meant. */
export const NAMES = {
  male: ['Hamza', 'Bilal', 'Usman', 'Tipu', 'Zain', 'Danish', 'Saad', 'Fahad'],
  female: ['Zoya', 'Hira', 'Maham', 'Iqra', 'Noor', 'Sana', 'Areeba', 'Mina'],
} as const;

interface Mate {
  rig: CharacterRig;
  seat: Seat;
  look: Vector3;
  habit: number;
  /** Takes out a phone instead of listening (presentation). */
  bored: boolean;
}

const flat = new Vector3();

/** An invented classmate, the same one on the same seat every time. */
export function mateLook({ id: seat }: Pick<Seat, 'id'>) {
  const id = `class:${seat}`;
  return npcLook({
    id,
    archetype: 'student',
    body: hash(id) % 5 < 2 ? 'female' : 'male',
    spawn: [0, 0, 0],
    spawnAt: 0,
    activities: [],
  });
}

const earlier = (a: Press | undefined, b: Press | undefined) =>
  !a ? b : !b || a.ago > b.ago ? a : b;

/** Stages in use, until they are disposed. */
const open = new Set<ClassStage>();

/** Starts a game; if that fails half-way, the stage still puts everything back. */
export function onStage<Game>(start: () => Game): Game {
  try {
    return start();
  } catch (error) {
    for (const stage of open) stage.dispose();
    throw error;
  }
}

export class ClassStage {
  readonly room: Classroom;
  /** The room's frame: x right, y up, z away from the board. */
  readonly frame = new Group();
  readonly players = new Players();
  readonly talk = new Talk();
  readonly athletes: Athlete[] = [];
  readonly mates: Mate[] = [];
  readonly avatar = useAppStore.getState().profile?.avatar ?? DEFAULT_AVATAR;
  /** Where the class looks (room frame). */
  readonly attention = new Vector3(0.8, 1.5, 0.6);
  /** The mouse, since the game began: right and up are positive (rad). */
  readonly view = { yaw: 0, pitch: 0 };
  /** Limits of the view. */
  readonly limit = { yaw: 1.1, up: 0.5, down: 0.7 };
  private readonly keys = new Set<string>();
  private readonly fresh = new Set<string>();
  private readonly owned: { dispose(): void }[] = [];
  private readonly undo: (() => void)[] = [];
  private readonly last = { yaw: 0, pitch: 0 };
  private readonly eye = new Vector3();
  private readonly eyeNow = new Vector3();
  private filming = false;
  private fov = 0;
  private time = 0;
  /** Seat the player was sitting on before the game. */
  readonly ownSeat: Fixture | undefined;

  /**
   * `guest`: the player walks in on their own feet, so camera, body and seat
   * stay theirs; only the class belongs to the game.
   */
  constructor(
    readonly ctx: MiniGameContext,
    venue: Venue = ctx.venue,
    private readonly guest = false,
  ) {
    const { fixtures, layouts } = taskData();
    const room = classroomOf(
      venue,
      fixtures,
      campusFurniture(loadedCampus.campus, layouts),
    );
    if (!room) throw new Error('this room has no board or no chairs.');
    this.room = room;
    open.add(this);
    this.frame.name = 'classroom';
    this.frame.position.set(...room.origin);
    this.frame.rotation.y = room.yaw;
    ctx.scene.add(this.frame);

    this.crowd();
    this.last.yaw = ctx.player.yaw();
    this.last.pitch = ctx.player.pitch();
    if (guest) return;
    const page = globalThis.document?.documentElement;
    page?.classList.add('playing-class');
    this.undo.push(() => page?.classList.remove('playing-class'));
    this.settle();
    this.ownSeat = this.stand();
    const hold = (e: KeyboardEvent, on: boolean) => {
      // The pause menu has the keys to itself.
      if (on && useAppStore.getState().overlay) return;
      if (on && !this.keys.has(e.code)) this.fresh.add(e.code);
      if (on) this.keys.add(e.code);
      else this.keys.delete(e.code);
      if (e.code.startsWith('Arrow') || e.code === 'Enter') e.preventDefault();
    };
    // Unit tests play without a page.
    if (typeof window === 'undefined') return;
    ctx.listen(window, 'keydown', (e) => hold(e, true));
    ctx.listen(window, 'keyup', (e) => hold(e, false));
    ctx.listen(window, 'blur', () => this.keys.clear());
  }

  // -------------------------------------------------- the player and the crowd

  /** The body of the walking player is not drawn during the game. */
  private settle() {
    let top: Object3D = this.ctx.scene;
    while (top.parent) top = top.parent;
    const body = top.getObjectByName('player-body');
    if (!body) return;
    const s = body.scale.x;
    body.scale.setScalar(1e-4);
    this.undo.push(() => body.scale.setScalar(s));
  }

  /** Nobody of the campus crowd is drawn in this room while the game runs. */
  private crowd() {
    const { room } = this;
    const c = Math.cos(room.yaw),
      s = Math.sin(room.yaw);
    npcCurtain.current = ([x, y, z]) => {
      const dx = x - room.origin[0],
        dz = z - room.origin[2];
      const across = c * dx - s * dz,
        along = s * dx + c * dz;
      return (
        Math.abs(y - room.origin[1]) < 1.5 &&
        Math.abs(across) < room.width / 2 + 0.3 &&
        along > -0.3 &&
        along < room.depth + 0.3
      );
    };
    this.undo.push(() => {
      npcCurtain.current = undefined;
    });
  }

  /** Keys must not make the seated player stand up in the middle of a game. */
  private stand(): Fixture | undefined {
    const { player } = this.ctx;
    const feet = player.feet(),
      yaw = player.yaw();
    const { seated } = useTaskStore.getState();
    if (seated) useTaskStore.getState().setSeated(undefined);
    this.undo.push(() => {
      player.teleport(feet);
      player.setYaw(yaw);
      if (seated) useTaskStore.getState().setSeated(seated);
    });
    return seated;
  }

  // ----------------------------------------------------------------- people

  /** Somebody who is moved joint by joint: the teacher, close friends, "you". */
  athlete(
    id: string,
    body: 'male' | 'female',
    shirt: string,
    stance: Stance,
    more: { person?: PersonId; you?: boolean } = {},
  ): Athlete {
    const a = new Athlete(
      this.players.figure({
        id,
        body: more.you ? this.avatar.body : body,
        shirt,
        avatar: more.you ? this.avatar : undefined,
        ...(more.person ? { person: more.person } : {}),
      }),
      stance,
    );
    this.athletes.push(a);
    this.frame.add(a.root);
    return a;
  }

  /** The rest of the class: cheap people who sit, look and write. */
  fill(seats: readonly Seat[]) {
    if (typeof document === 'undefined') return;
    seats.forEach((seat, i) => {
      const { body, look } = mateLook(seat);
      const rig = new CharacterRig(body, look);
      rig.group.name = `classmate:${i}`;
      rig.group.position.set(seat.x, 0, seat.z);
      rig.minLevel = i < 4 ? 0 : 1;
      rig.castShadow = i < 6;
      rig.lookAt = new Vector3();
      this.frame.add(rig.group);
      this.mates.push({
        rig,
        seat,
        look: rig.lookAt,
        habit: (hash(`habit:${seat.id}`) % 1000) / 1000,
        bored: false,
      });
    });
  }

  // ------------------------------------------------------------------ things

  /** Frees a geometry, material or texture at the end. */
  own<T extends BufferGeometry | Material | Texture | { dispose(): void }>(
    thing: T,
  ): T {
    this.owned.push(thing);
    return thing;
  }

  sound(
    id: SoundId,
    x?: number,
    y = 1.2,
    z = 0,
    strength = 0.7,
    delay?: number,
  ) {
    playSound(id, {
      strength,
      ...(delay === undefined ? {} : { delay }),
      ...(x === undefined ? {} : { at: worldOf(this.room, x, y, z) }),
    });
  }

  world(x: number, y: number, z: number): Vec3 {
    return worldOf(this.room, x, y, z);
  }

  // ---------------------------------------------------------------- controls

  held(...codes: string[]) {
    return codes.some((c) => this.keys.has(c));
  }
  /** True once per press; asks both the game's own keys and this list. */
  pressed(...codes: string[]) {
    let hit = false;
    for (const c of codes) if (this.fresh.delete(c)) hit = true;
    return hit;
  }
  /**
   * Space, once per press; with a page the stage's own list counts. Where the
   * moment matters, use `strike`.
   */
  space() {
    const jump = this.ctx.input.consume('jump');
    return typeof window === 'undefined' ? jump : this.pressed('Space');
  }
  /** Space or a click with its own moment; the earlier one of two. */
  strike(): Press | undefined {
    this.fresh.delete('Space');
    const { input } = this.ctx;
    return earlier(input.take('jump'), input.take('primary'));
  }
  /** Letting go of either. */
  released(): Press | undefined {
    const { input } = this.ctx;
    return earlier(input.released('jump'), input.released('primary'));
  }
  /** The view at the moment of a press, before this frame has turned it. */
  viewAt(look: Look): Look {
    return {
      yaw: clamp(
        this.view.yaw - wrap(look.yaw - this.last.yaw),
        -this.limit.yaw,
        this.limit.yaw,
      ),
      pitch: clamp(
        this.view.pitch + look.pitch - this.last.pitch,
        -this.limit.down,
        this.limit.up,
      ),
    };
  }
  /** −1…1 from A/D and the arrow keys; up is positive. */
  axes() {
    const { forward, right } = this.ctx.input.axes();
    return {
      right: clamp(
        right +
          Number(this.held('ArrowRight')) -
          Number(this.held('ArrowLeft')),
        -1,
        1,
      ),
      up: clamp(
        forward + Number(this.held('ArrowUp')) - Number(this.held('ArrowDown')),
        -1,
        1,
      ),
    };
  }
  /** Presses from before a card or a new part must not count for it. */
  forget() {
    this.fresh.clear();
    for (const a of ['jump', 'interact', 'primary', 'secondary'] as const)
      this.ctx.input.consume(a);
    for (let i = 1; i <= 9; i += 1) this.ctx.input.consume(`choice${i as 1}`);
  }

  // ------------------------------------------------------------------ camera

  /** Follows the mouse within the limits of somebody who sits. */
  private mouse() {
    const { player } = this.ctx;
    const yaw = player.yaw(),
      pitch = player.pitch();
    this.view.yaw = clamp(
      this.view.yaw - wrap(yaw - this.last.yaw),
      -this.limit.yaw,
      this.limit.yaw,
    );
    this.view.pitch = clamp(
      this.view.pitch + pitch - this.last.pitch,
      -this.limit.down,
      this.limit.up,
    );
    this.last.yaw = yaw;
    // At the end of its range the look gives no more; start again in the middle.
    if (Math.abs(pitch) > 1.2) {
      player.setYaw(yaw);
      this.last.pitch = player.pitch();
    } else this.last.pitch = pitch;
  }

  /** Camera in the room's frame; `yaw` to the right and `pitch` up (rad). */
  film(
    dt: number,
    x: number,
    y: number,
    z: number,
    yaw: number,
    pitch: number,
    fov: number,
    rate = 14,
  ) {
    const camera = this.ctx.camera as PerspectiveCamera;
    this.eye.set(x, y, z);
    if (!this.filming) {
      this.filming = true;
      this.eyeNow.copy(this.eye);
      const old = camera.fov,
        near = camera.near;
      this.fov = fov;
      camera.near = 0.04;
      this.undo.push(() => {
        camera.fov = old;
        camera.near = near;
        camera.updateProjectionMatrix();
      });
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    this.eyeNow.lerp(this.eye, ease(rate, dt));
    this.fov += (fov - this.fov) * ease(5, dt);
    if (Math.abs(camera.fov - this.fov) > 0.02) {
      camera.fov = this.fov;
      camera.updateProjectionMatrix();
    }
    const p = worldOf(this.room, this.eyeNow.x, this.eyeNow.y, this.eyeNow.z);
    camera.position.set(p[0], p[1], p[2]);
    camera.rotation.order = 'YXZ';
    camera.rotation.set(pitch, this.room.yaw - yaw, 0);
  }

  // ------------------------------------------------------------------- frame

  /** Everybody's body in this frame; call after the game has moved them. */
  update(dt: number) {
    this.time += dt;
    if (!this.guest) this.mouse();
    this.talk.update(dt);
    for (let i = 0; i < this.athletes.length; i += 1) {
      const a = this.athletes[i]!;
      if (a.root.visible) a.update(dt);
    }
    const { frame } = this;
    for (let i = 0; i < this.mates.length; i += 1) {
      const m = this.mates[i]!;
      // Some follow the lesson, some look into their notes now and then.
      const beat = Math.sin(this.time * (0.13 + m.habit * 0.1) + m.habit * 40);
      if (m.bored || beat > 0.55 - m.habit * 0.4)
        flat.set(m.seat.x + 0.05, 0.75, m.seat.z - 0.62);
      else flat.copy(this.attention);
      // PersonRig reads the look in its parent's frame, like its own place.
      m.look.copy(flat);
      m.rig.move({
        state: 'sit',
        distance: 0,
        dt,
        activity: m.bored ? 'phone' : 'none',
      });
    }
    frame.updateMatrixWorld();
  }

  /** Where a speaker is on the screen, for the captions. */
  sideOf(x: number, z: number, fromX: number, fromZ: number) {
    const a = Math.atan2(x - fromX, fromZ - z) - this.view.yaw;
    return a < -0.35 ? 'left' : a > 0.35 ? 'right' : 'top';
  }

  dispose() {
    open.delete(this);
    for (let i = this.undo.length - 1; i >= 0; i -= 1) this.undo[i]!();
    this.undo.length = 0;
    for (const m of this.mates) m.rig.dispose();
    this.mates.length = 0;
    this.players.dispose();
    for (const o of this.owned) o.dispose();
    this.owned.length = 0;
    this.frame.removeFromParent();
    this.frame.clear();
  }
}
