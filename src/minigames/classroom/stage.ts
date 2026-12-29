import {
  Group,
  HalfFloatType,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera as Lens,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from 'three';
import { film } from '../../state/film';
import type { Look, Press } from '../../systems/input-map';
import type {
  BufferGeometry,
  Material,
  Object3D,
  PerspectiveCamera,
  Scene,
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
import { seatAt } from '../../state/seats';
import { DEFAULT_AVATAR } from '../../systems/save';
import { loadedCampus } from '../../world/campus';
import { CharacterRig } from '../../world/character-mesh';
import { npcLook } from '../../world/npc-meshes';
import { actSpec } from '../../realism/acts';
import type { ActName, HeldSpec } from '../../realism/acts';
import { heldMaker, HeldThings } from '../../realism/held';
import type { PersonId } from '../../realism/people';
import { Athlete } from '../sports/athlete';
import type { Stance } from '../sports/athlete';
import { Players } from '../sports/players';
import type { MiniGameContext, Vec3 } from '../types';
import type { Venue } from '../venue';
import { bagDown } from './bag-down';
import { WallClock } from './clock';
import { clutterFor, clutterShape, labClutter } from './clutter';
import { closeUp } from './fine-hands';
import { Talk } from './hud';
import { actOf, pairAct } from './mates';
import type { Work } from './mates';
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
  /** Stands in front of the chair (applause of the whole class). */
  up: boolean;
  /** Something they do once, instead of their work. */
  act: ActName | undefined;
  /** Seconds since it began; it waits below 0. */
  actTime: number;
  actFor: number;
  /** Looks at `turnTo` for so long (s). */
  turn: number;
  readonly turnTo: Vector3;
  /** Turns with the whole body when `turnTo` is behind the chair. */
  round: boolean;
  /** Height of the chair (m). */
  readonly height: number;
  readonly body: 'male' | 'female';
  /** Casts a shadow. */
  shade: boolean;
  /** Who sits on the next chair: men whisper with men, women with women. */
  friend: { side: 'L' | 'R'; first: boolean; habit: number } | undefined;
}

/** What lies in front of people who are not writing now. */
const NOTEBOOK = (
  [actSpec('study.write')?.held ?? []].flat() as HeldSpec[]
).filter((n) => n.thing === 'study.notebook');
/** Chairs this close share a desk (m). */
const NEXT = 0.8;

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

/** `rate` of `film` for a cut to another place. */
export const CUT = 1000;

/** Frames that a face of the class, or the shaders, may take. */
const PATIENCE = 240;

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
  /** Books and pens in hands; their places are the world's. */
  private readonly things = new Group();
  readonly players = new Players();
  readonly talk = new Talk();
  readonly athletes: Athlete[] = [];
  /** Bodies whose hands are seen from close by, until they have fine ones. */
  readonly close: Athlete[] = [];
  readonly mates: Mate[] = [];
  readonly avatar = useAppStore.getState().profile?.avatar ?? DEFAULT_AVATAR;
  /** Where the class looks (room frame). */
  readonly attention = new Vector3(0.8, 1.5, 0.6);
  /** The mouse, since the game began: right and up are positive (rad). */
  readonly view = { yaw: 0, pitch: 0 };
  /** Limits of the view. */
  readonly limit = { yaw: 1.1, up: 0.5, down: 0.7 };
  /** What the class does with its hands; undefined: only listens. */
  work: Work | undefined;
  /** Everybody looks at `attention`, nobody into the notes. */
  allEyes = false;
  /** Notebooks lie on the desks. */
  notes = true;
  /** The class stops in the middle of its movement; the others go on. */
  frozen = false;
  private readonly hands: HeldThings;
  private readonly clock: WallClock | undefined;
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
  /** What is still made for the class, a piece in each frame; true = once more. */
  private readonly coming: (() => boolean | void)[] = [];
  /** The same object for everybody, every frame. */
  private readonly moving: Parameters<CharacterRig['move']>[0] = {
    state: 'sit',
    distance: 0,
    dt: 0,
  };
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
    const furniture = campusFurniture(loadedCampus.campus, layouts);
    const room = classroomOf(venue, fixtures, furniture);
    if (!room) throw new Error('this room has no board or no chairs.');
    this.room = room;
    open.add(this);
    this.frame.name = 'classroom';
    this.frame.position.set(...room.origin);
    this.frame.rotation.y = room.yaw;
    ctx.scene.add(this.frame);
    this.hands = this.own(new HeldThings(this.things));
    this.things.name = 'classroom-things';
    // Hands tell where they are in the world, so this group undoes the frame.
    this.frame.updateWorldMatrix(true, false);
    this.things.matrixAutoUpdate = false;
    this.things.matrix.copy(this.frame.matrixWorld).invert();
    this.frame.add(this.things);
    this.clock = WallClock.of(this, furniture);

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
    if (more.you) this.close.push(a);
    return a;
  }

  /**
   * The rest of the class: cheap people who sit, look and write. They are there
   * at once, but come into the picture one face after the other (`arrive`): to
   * get all of them ready in one frame stopped the game for seconds.
   */
  fill(seats: readonly Seat[]) {
    if (typeof document === 'undefined') return;
    const faces = new Map<PersonId, CharacterRig[]>();
    seats.forEach((seat, i) => {
      const { body, look } = mateLook(seat);
      const rig = new CharacterRig(body, look);
      const same = faces.get(rig.person);
      if (same) same.push(rig);
      else faces.set(rig.person, [rig]);
      rig.group.visible = false;
      rig.group.name = `classmate:${i}`;
      rig.group.position.set(seat.x, 0, seat.z);
      rig.minLevel = i < 4 ? 0 : 1;
      rig.lookAt = new Vector3();
      this.frame.add(rig.group);
      this.mates.push({
        rig,
        seat,
        look: rig.lookAt,
        habit: (hash(`habit:${seat.id}`) % 1000) / 1000,
        bored: false,
        up: false,
        act: undefined,
        actTime: 0,
        actFor: 0,
        turn: 0,
        turnTo: new Vector3(),
        round: false,
        body,
        shade: i < 6,
        height: seatAt(worldOf(this.room, seat.x, 0, seat.z))?.height ?? 0.46,
        friend: undefined,
      });
    });
    for (const a of this.mates)
      for (const b of this.mates)
        if (
          !a.friend &&
          !b.friend &&
          a.body === b.body &&
          b.seat.x > a.seat.x &&
          b.seat.x - a.seat.x < NEXT &&
          Math.abs(a.seat.z - b.seat.z) < 0.2
        ) {
          const habit = (a.habit + b.habit) / 2;
          a.friend = { side: 'R', first: habit < 0.5, habit };
          b.friend = { side: 'L', first: habit >= 0.5, habit };
        }
    for (const rigs of faces.values()) {
      this.coming.push(() => {
        for (const rig of rigs) this.undo.push(bagDown(rig));
      });
      // The files may still be on their way; nobody waits for them for ever.
      let left = PATIENCE;
      let built: (() => boolean) | undefined;
      this.coming.push(() => {
        if (!rigs.every((r) => r.ready) && (left -= 1) > 0) return true;
        if (!built) {
          this.upload(rigs[0]!);
          built = this.build(rigs[0]!.group);
        }
        if (!built() && (left -= 1) > 0) return true;
        for (const rig of rigs) rig.group.visible = true;
        return false;
      });
    }
  }

  /** The pictures of a body go to the graphics chip before it is drawn. */
  private upload(rig: CharacterRig) {
    const { renderer } = this.ctx;
    if (!renderer) return;
    rig.group.traverse((o) => {
      const m = (o as Partial<Mesh>).material as
        MeshStandardMaterial | undefined;
      if (m?.map) renderer.initTexture(m.map);
      if (m?.normalMap) renderer.initTexture(m.normalMap);
    });
  }

  /**
   * Lets the graphics chip build the shaders of these things beside the game,
   * which goes on; the answer tells whether they are ready. Whoever draws a
   * thing before that waits for its shaders: half a second for each.
   */
  private build(what: Object3D): () => boolean {
    const { renderer } = this.ctx;
    if (!renderer) return () => true;
    let used = new Set<Material>();
    this.apart((top, lens) => {
      used = renderer.compile(what, lens, top as Scene);
    });
    return () => {
      for (const m of used) {
        const { currentProgram } = renderer.properties.get(m) as {
          currentProgram?: { isReady(): boolean };
        };
        if (currentProgram && !currentProgram.isReady()) return false;
        used.delete(m);
      }
      return true;
    };
  }

  /** The class is complete. */
  get here() {
    return this.coming.length === 0;
  }

  /**
   * One more piece of the class. `update` and `warmOnCard` do it; a game whose
   * class is not drawn yet calls it itself.
   */
  arrive() {
    const next = this.coming[0];
    if (next && !next()) this.coming.shift();
  }

  /**
   * Only those who sit nearest to this place are drawn in full (`fine`) and
   * cast a shadow (`shades`): each shadow draws the body a second time.
   */
  nearest(x: number, z: number, fine: number, shades: number) {
    const far = (m: Mate) => Math.hypot(m.seat.x - x, m.seat.z - z);
    [...this.mates]
      .sort((a, b) => far(a) - far(b))
      .forEach((m, i) => {
        m.rig.minLevel = i < fine ? 0 : 1;
        m.shade = i < shades;
      });
  }

  /**
   * Everything that these people brought lies on their desks and beside them;
   * nobody has a bag on the back (bag-down.ts).
   */
  bring(seats: readonly Seat[]) {
    if (typeof document === 'undefined') return;
    this.coming.push(() => this.lay(seats));
  }
  private lay(seats: readonly Seat[]) {
    const { room } = this;
    const shape = clutterShape(
      room.pc
        ? labClutter(seats, room.pc === 'bench' ? 0.6 : 0.39)
        : clutterFor(room, seats),
    );
    if (!shape) return;
    const mesh = new Mesh(
      this.own(shape),
      this.own(
        new MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }),
      ),
    );
    mesh.name = 'class-things';
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.visible = false;
    this.frame.add(mesh);
    const built = this.build(mesh);
    let left = PATIENCE;
    this.coming.push(() => {
      if (!built() && (left -= 1) > 0) return true;
      mesh.visible = true;
      return false;
    });
  }

  /** This one does something once, `delay` seconds from now. */
  play(m: Mate, act: ActName, seconds: number, delay = 0) {
    m.act = act;
    m.actTime = -delay;
    m.actFor = seconds;
  }

  /** A share of the class (0..1) looks at a place for a while. */
  glance(share: number, x: number, y: number, z: number, seconds: number) {
    for (const m of this.mates)
      if ((m.habit * 7.3) % 1 < share && !m.act) {
        m.turn = seconds * (0.7 + m.habit * 0.6);
        m.turnTo.set(x, y, z);
      }
  }

  /** Everybody stops working and looks at one place, for so long (s). */
  stare(x: number, y: number, z: number, seconds: number) {
    for (const m of this.mates) {
      m.act = undefined;
      m.turn = seconds;
      m.turnTo.set(x, y, z);
    }
  }

  /** Up to `count` people who are free do this, one after the other. */
  react(act: ActName, count: number, seconds: number, random: () => number) {
    const free = this.mates.filter((m) => !m.act);
    for (let i = 0; i < count && free.length; i += 1) {
      const [m] = free.splice(Math.floor(random() * free.length), 1);
      this.play(m!, act, seconds, random() * 0.7);
    }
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
    roll = 0,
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
    // A cut: the lens is there at once as well.
    if (rate >= CUT) this.fov = fov;
    this.fov += (fov - this.fov) * ease(5, dt);
    if (Math.abs(camera.fov - this.fov) > 0.02) {
      camera.fov = this.fov;
      camera.updateProjectionMatrix();
    }
    const p = worldOf(this.room, this.eyeNow.x, this.eyeNow.y, this.eyeNow.z);
    camera.position.set(p[0], p[1], p[2]);
    camera.rotation.order = 'YXZ';
    camera.rotation.set(pitch, this.room.yaw - yaw, roll);
  }

  // ------------------------------------------------------------------- frame

  /**
   * Draws the whole class once into a tiny picture that nobody sees: shaders,
   * shapes and textures are ready before the lens turns to them, so the first
   * look at thirty people does not freeze the game. For the start card.
   */
  warm() {
    if (!this.ctx.renderer) return;
    const { frame } = this;
    // Also what comes later, such as the ring round a goal: whatever is drawn
    // for the first time in the middle of the game stops it.
    const hidden: Object3D[] = [];
    const culled: Object3D[] = [];
    frame.traverse((o) => {
      if (o.visible) return;
      hidden.push(o);
      o.visible = true;
    });
    for (const h of hidden)
      h.traverse((o) => {
        if (!o.frustumCulled) return;
        culled.push(o);
        o.frustumCulled = false;
      });
    this.apart((top, lens) => this.ctx.renderer!.render(top, lens));
    for (const o of hidden) o.visible = false;
    for (const o of culled) o.frustumCulled = true;
  }
  /** Something for the renderer that nobody sees, set up as for a real picture. */
  private apart(what: (top: Object3D, lens: Lens) => void) {
    const { renderer } = this.ctx;
    if (!renderer) return;
    let top: Object3D = this.frame;
    while (top.parent) top = top.parent;
    const { room } = this;
    const lens = new Lens(95, 16 / 9, 0.05, 60);
    lens.position.set(...worldOf(room, 0, 1.9, 0.2));
    lens.lookAt(...worldOf(room, 0, 0.9, room.depth * 0.6));
    lens.updateMatrixWorld();
    if (film.on) {
      // The same kind of picture as the film the game is drawn into.
      const small = new WebGLRenderTarget(64, 36, { type: HalfFloatType });
      const before = renderer.getRenderTarget();
      renderer.setRenderTarget(small);
      what(top, lens);
      renderer.setRenderTarget(before);
      small.dispose();
    } else {
      // Without film the game draws straight to the screen, with other shaders:
      // those of the film would have to be built, all of them, for a minute. A
      // corner of the screen, before the real picture of this frame covers it.
      const view = renderer.getViewport(new Vector4());
      renderer.setViewport(0, 0, 64, 36);
      what(top, lens);
      renderer.setViewport(view);
    }
  }
  /**
   * For every frame of the start card: the shaders are built while the things
   * of the game are still hidden, the class comes in, then `warm`, twice: a
   * teacher or a friend may come a moment later.
   */
  warmOnCard(clock: number) {
    this.onCard = true;
    const { frame } = this;
    if (!this.built) {
      this.standIn();
      this.built = this.build(frame);
      this.hid = frame.visible;
      frame.visible = false;
    }
    if (this.waits > 0) {
      this.waits = this.built() ? 0 : this.waits - 1;
      if (this.waits > 0) return;
      this.unhide();
    }
    if (!this.here) return this.arrive();
    if (this.warmed > 1 || clock < this.warmAt) return;
    // Bodies that came after the first look at the shaders have their own.
    if (!this.late) {
      this.late = this.build(frame);
      this.lateLeft = PATIENCE;
    }
    if (!this.late() && (this.lateLeft -= 1) > 0) return;
    this.late = undefined;
    this.warmed += 1;
    this.warmAt = clock + 1.2;
    this.warm();
  }
  /**
   * Books and pens are made when a hand takes the first one, in the middle of a
   * picture that then waits a second for their shader. A notebook that nobody
   * sees, of the same kind (realism/held), has it built with the rest.
   */
  private standIn() {
    const shape = this.ctx.renderer && heldMaker('study.notebook')?.();
    if (!shape) return;
    const mesh = new Mesh(
      this.own(shape),
      this.own(
        new MeshStandardMaterial({
          name: 'held',
          vertexColors: true,
          roughness: 0.7,
        }),
      ),
    );
    mesh.receiveShadow = true;
    mesh.visible = false;
    this.frame.add(mesh);
  }
  private unhide() {
    this.waits = 0;
    if (this.hid) this.frame.visible = true;
    this.hid = false;
  }
  private built: (() => boolean) | undefined;
  /** Frames left to wait for the shaders, and whether `frame` is hidden for it. */
  private waits = PATIENCE;
  private hid = false;
  private late: (() => boolean) | undefined;
  private lateLeft = 0;
  private warmed = 0;
  private warmAt = 0.4;
  /** `warmOnCard` was called in this frame. */
  private onCard = false;

  /** Everybody's body in this frame; call after the game has moved them. */
  update(dt: number) {
    if (!this.onCard) {
      // Started before all was ready: then it is shown as it is, and the menu
      // of a running game hides nothing.
      this.built ??= () => true;
      if (this.waits > 0) this.unhide();
      this.arrive();
    }
    this.onCard = false;
    if (!this.frozen) this.time += dt;
    if (!this.guest) this.mouse();
    this.talk.update(dt);
    for (let i = 0; i < this.athletes.length; i += 1) {
      const a = this.athletes[i]!;
      if (a.root.visible) a.update(dt);
    }
    for (let i = this.close.length - 1; i >= 0; i -= 1)
      if (closeUp(this.close[i]!, (g) => this.own(g))) this.close.splice(i, 1);
    this.clock?.update();
    const { frame, hands } = this;
    hands.begin();
    for (let i = 0; i < this.mates.length; i += 1)
      this.live(this.mates[i]!, this.frozen ? 0 : dt);
    hands.end();
    frame.updateMatrixWorld();
  }

  /** One of the class: work, a whisper, a look round. */
  private live(m: Mate, dt: number) {
    let act: ActName | undefined;
    if (m.act) {
      m.actTime += dt;
      if (m.actTime >= m.actFor) m.act = undefined;
      else if (m.actTime >= 0) act = m.act;
    }
    if (m.turn > 0) m.turn -= dt;
    else if (!act && !m.bored && !m.up && this.work)
      act =
        (m.friend && this.work === 'write'
          ? pairAct(m.friend.side, m.friend.first, m.friend.habit, this.time)
          : undefined) ?? actOf(this.work, m.habit, this.time);
    // Some follow the lesson, some look into their notes now and then.
    const beat = Math.sin(this.time * (0.13 + m.habit * 0.1) + m.habit * 40);
    // PersonRig reads the look in its parent's frame, like its own place.
    if (m.turn > 0) m.look.copy(m.turnTo);
    else if (
      m.bored ||
      (!this.work && !this.allEyes && beat > 0.55 - m.habit * 0.4)
    )
      m.look.set(m.seat.x + 0.05, 0.75, m.seat.z - 0.62);
    else m.look.copy(this.attention);
    this.twist(
      m,
      act === undefined && (this.allEyes || (m.round && m.turn > 0)),
      dt,
    );
    // The head belongs to the clip while there is one.
    m.rig.lookAt = act ? undefined : m.look;
    const { moving } = this;
    const place = m.rig.group.position;
    // On the chair until the applause has reached this row.
    const up = m.up && !(m.act && m.actTime < 0);
    place.z += (m.seat.z - (up ? 0.3 : 0) - place.z) * ease(6, dt);
    moving.state = up ? 'idle' : 'sit';
    moving.lively = up;
    moving.dt = dt;
    moving.act = act;
    moving.actTime = act && act === m.act ? m.actTime : undefined;
    moving.table = this.room.tablet ? 0.7135 : 0.76;
    moving.seat = m.height;
    moving.activity = m.bored ? 'phone' : 'none';
    m.rig.move(moving);
    // Every frame: the body may have come only now.
    m.rig.castShadow = m.shade;
    this.hands.add(
      m.rig,
      this.notes && !this.room.pc && !m.up ? NOTEBOOK : undefined,
    );
  }

  /** Somebody behind the class: the whole body turns on the chair, then the head. */
  private twist(m: Mate, on: boolean, dt: number) {
    const { group } = m.rig;
    const want = on
      ? Math.atan2(-(m.look.x - m.seat.x), -(m.look.z - m.seat.z))
      : 0;
    const behind = Math.abs(want) > 1.2;
    const body = behind
      ? Math.sign(want) * Math.min(1.15, want * want * 0.4)
      : 0;
    group.rotation.y += (body - group.rotation.y) * ease(5 + m.habit * 3, dt);
    if (!behind) return;
    // As far round as a neck goes; the eyes do the rest.
    const a = Math.sign(want) * Math.min(Math.abs(want), 1.15 + 1.5);
    m.look.set(
      m.seat.x - Math.sin(a) * 3,
      m.look.y,
      m.seat.z - Math.cos(a) * 3,
    );
  }

  /** For things that a game changes outside of its own room. */
  onEnd(undo: () => void) {
    this.undo.push(undo);
  }

  /** Where a speaker is on the screen, for the captions. */
  sideOf(x: number, z: number, fromX: number, fromZ: number) {
    const a = Math.atan2(x - fromX, fromZ - z) - this.view.yaw;
    return a < -0.35 ? 'left' : a > 0.35 ? 'right' : 'top';
  }

  dispose() {
    open.delete(this);
    this.coming.length = 0;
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
