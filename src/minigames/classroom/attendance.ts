import {
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Shape,
  ShapeGeometry,
  Vector3,
} from 'three';
import type { Object3D, PerspectiveCamera } from 'three';
import { fxLoop, fxPlay, fxWant } from '../../fx/sound';
import type { FxLoop } from '../../fx/sound';
import { heartbeat, shake, slowMotion } from '../../fx/screen';
import { noteResult } from '../../systems/best-results';
import type { Noted } from '../../systems/best-results';
import { useAppStore } from '../../state/app-store';
import { reward } from '../../state/conduct-store';
import { flat } from '../../state/flat';
import { npcCurtain, walkMap } from '../../state/npc-store';
import { taskData, useTaskStore } from '../../state/task-store';
import { playSound } from '../../systems/audio-events';
import type { DoorState } from '../../systems/doors';
import { campusFurniture } from '../../systems/fixtures';
import { furnitureColliders } from '../../systems/furniture-colliders';
import { cameraArmLength } from '../../systems/player-controller';
import type { Pace } from '../../systems/player-controller';
import { DEFAULT_AVATAR } from '../../systems/save';
import { loadedCampus } from '../../world/campus';
import { interiorLayouts } from '../../world/interiors';
import { HEAD_HANDS } from '../sports/motion-basketball';
import { KNEE_SLIDE, SHOULDER, SHOULDER_L } from '../sports/motion-futsal';
import { Players } from '../sports/players';
import type { MiniGameContext, MiniGameResult, Session, Vec3 } from '../types';
import { ground, pointAlong } from '../world/routes';
import { insideBuilding } from '../world/rain/van';
import { venueOf } from '../venue';
import type { Venue } from '../venue';
import { Talk } from './hud';
import type { Card, ClassroomHud } from './hud';
import {
  COST,
  FAR,
  NEAR,
  along,
  arrive,
  excuse,
  fairSeconds,
  graceLeft,
  lengthOf,
  newRoll,
  rollStars,
  secondsLeft,
  tickRoll,
} from './roll';
import type { Roll } from './roll';
import { fillSeats } from './room';
import {
  FALL,
  FALL_HIT,
  FALL_LONG,
  LATE,
  PANTING,
  PRESENT,
  WINDMILL,
  fallHop,
} from './rush-body';
import { clearOf, freeAt, planCourse } from './rush-course';
import type { Course } from './rush-course';
import { WetFloor } from './rush-floor';
import { Papers } from './rush-papers';
import { Passers } from './rush-people';
import type { Passer } from './rush-people';
import { RushPhone } from './rush-phone';
import { LateRunner } from './rush-steps';
import { LeafLens, leafMapOf } from './rush-view';
import { CUT, ClassStage, clamp, ease, wrap } from './stage';
import { TeacherActor } from './teacher';
import { TEACHERS } from './teachers';
import type { Teacher } from './teachers';

// Attendance rush: the bell has rung, Zain films the register for you, and the
// room is somewhere else on the campus. Shoulders, a wet floor, stairs, a door
// that is just closing, and then thirty faces.

export type Phase =
  | 'ready'
  | 'run'
  | 'slip'
  | 'fall'
  | 'push'
  | 'dive'
  | 'in'
  | 'said'
  | 'lost'
  | 'end';

const ARROWS = 11,
  GAP = 1.5;
/** The class moves when the player is this near (m). */
const OPEN = 34;
export const PACE: Pace = { walk: 2, sprint: 5.4 };
const STILL: Pace = { walk: 0, sprint: 0 };
/** The door begins to close here, and falls shut so many seconds later. */
const CLOSING = 9.5,
  SHUT = 1.95;
/** So near one can slide in (m). */
const SLIDE_FROM = 5.2;
const SLIP_LONG = 1.5;
/** Faster than this the shoes lose the wet floor (m/s). */
const CAREFUL = 3;
const TOUCH = 0.52;
/** Looks for a straight line along the way, the longest first (m). */
const LOOKS = [2.4, 1.5, 0.9, 0.5, 0.25] as const;

/** Zain only says what is true: somebody is late, and runs. */
const EXCUSES = [
  'Sir, they are running here, one minute please!',
  'Sir, late, yes. But faster than the bus!',
  'Sir, no good reason. Only very fast legs!',
];
const BUMPED = [
  'Oye! Dekh ke, yaar!',
  'Arre! My assignment!',
  'Oye, is there a fire?',
  'Bhai, the class will not run away!',
];
const BUMPED_F = [
  'Oye! Dekh ke, yaar!',
  'Arre! My assignment!',
  'Oye, is there a fire?',
  'Yaar, the class will not run away!',
];

/** A friend in the room wins so many seconds for you. */
const TALKS = 4;

export class AttendanceRush implements Session {
  private readonly talk = new Talk();
  private readonly who: Teacher;
  private readonly me: string;
  private readonly body: 'male' | 'female';
  private readonly arrows: Group | undefined;
  private readonly players = new Players();
  private readonly you: LateRunner;
  private readonly papers: Papers;
  private readonly owned: { dispose(): void }[] = [];
  private readonly undo: (() => void)[] = [];
  private readonly lens: { fov: number; near: number };
  private phone!: RushPhone;
  private passers: Passers | undefined;
  private floors: WetFloor[] = [];
  private stage: ClassStage | undefined;
  private teacher: TeacherActor | undefined;
  private steps: FxLoop | undefined;

  phase: Phase = 'ready';
  private t = 0;
  private done = 0;
  private clock = 0;
  room!: Venue;
  path: Vec3[] = [];
  course!: Course;
  roll!: Roll;
  private find = 0;
  private distance = 0;
  private spare = 0;
  private outcome: MiniGameResult | undefined;
  private won = false;
  private there = false;

  /** World place of the feet in this frame, and the last one. */
  private readonly feet = new Vector3();
  private readonly was = new Vector3();
  private speed = 0;
  private side = 0;
  /** 1 right after a shoulder: slow feet. */
  private stun = 0;
  private bumps = 0;
  private falls = 0;
  private breath = 0;
  private spaced = false;
  private asked = 0;
  // Sliding: direction, speed, and how far the body leans (−1…1).
  private readonly way = new Vector3();
  private rush = 0;
  private tilt = 0;
  private tips = 1;
  private saves = 0;
  // The door.
  private door: { at: Vec3; state: DoorState | undefined } | undefined;
  private closing = -1;
  private pushed = false;
  private readonly from = new Vector3();
  private readonly through = new Vector3();
  private readonly inside = new Vector3();
  private slid = 0;
  private long = 0;
  // The picture.
  private readonly eye = new Vector3();
  private readonly aim = new Vector3();
  private fov = 62;
  private lean = 0;
  private cut = true;
  private pitch = 0;
  private yawSeen = 0;
  private mouse = 0;
  private flank = 1;
  // Where the arrows lead the eyes.
  private looking = 0;
  private ahead = false;
  private readonly goalAt = new Vector3();

  private readonly spot = { x: 0, y: 0, z: 0, yaw: 0 };
  private readonly p = new Vector3();

  constructor(
    private readonly ctx: MiniGameContext,
    private readonly mode: string,
  ) {
    this.who = TEACHERS[Math.floor(ctx.random() * TEACHERS.length)]!;
    const { profile } = useAppStore.getState();
    const name = profile?.displayName?.trim().split(/\s+/)[0];
    this.me = name ? name.slice(0, 14) : 'You';
    const avatar = profile?.avatar ?? DEFAULT_AVATAR;
    this.body = avatar.body;
    // First, so that nothing is left in the campus when it fails.
    if (!this.choose())
      throw new Error(
        'the walking map is not ready yet. Try again in a moment.',
      );
    fxWant('class', 'heart');
    const camera = ctx.camera as PerspectiveCamera;
    this.lens = { fov: camera.fov, near: camera.near };

    // Somebody who sat down stands up first.
    if (useTaskStore.getState().seated) {
      const free = walkMap.query && ground(walkMap.query, ctx.player.feet(), 3);
      useTaskStore.getState().setSeated(undefined);
      if (free) ctx.player.teleport(free);
    }
    this.you = new LateRunner(
      this.players.figure({
        id: 'you',
        body: avatar.body,
        shirt: avatar.outfitColor,
        avatar,
      }),
      LATE,
    );
    this.you.holdThing(this.folder());
    ctx.scene.add(this.you.root);
    this.papers = new Papers(ctx.scene, ctx.random);
    if (mode === 'arrows') this.arrows = this.chevrons();
    this.hideBody();
    globalThis.document?.documentElement.classList.add('playing-rush');
    if (typeof window !== 'undefined')
      ctx.listen(window, 'keydown', (e) => {
        // In the run Space also makes the walking player hop.
        if (e.code === 'Space' && !e.repeat) this.spaced = true;
      });
    this.yawSeen = ctx.player.yaw();
    this.lay();
    this.place(true);
  }

  // ------------------------------------------------------------- the session

  get freeMovement() {
    return this.phase === 'run';
  }
  readonly ownsCamera = true;
  /** The host compares the numbers and keeps a copy. */
  get pace(): Pace {
    if (this.phase !== 'run') return STILL;
    const k = 1 - 0.68 * this.stun;
    this.now.walk = PACE.walk! * k;
    this.now.sprint = PACE.sprint! * k;
    return { ...this.now };
  }
  private readonly now = { walk: 2, sprint: 5.4 };

  private own<T extends { dispose(): void }>(o: T): T {
    this.owned.push(o);
    return o;
  }
  private folder() {
    const g = new Group();
    const add = (w: number, h: number, d: number, color: string, z = 0) => {
      const m = new Mesh(
        this.own(new BoxGeometry(w, h, d)),
        this.own(new MeshStandardMaterial({ color, roughness: 0.7 })),
      );
      m.position.set(0, 0.13, z);
      m.castShadow = true;
      g.add(m);
    };
    add(0.23, 0.31, 0.007, '#1f7a5c', 0.012);
    add(0.23, 0.31, 0.007, '#1f7a5c', -0.012);
    add(0.215, 0.3, 0.018, '#f4f2ea');
    return g;
  }
  /**
   * Eleven small meshes. As instances their places are a buffer, written while
   * the graphics chip still reads the last picture from it; the wait for that
   * took half of every frame (see also realism/held).
   */
  private chevrons() {
    const v = new Shape();
    v.moveTo(-0.3, -0.12);
    v.lineTo(0, 0.2);
    v.lineTo(0.3, -0.12);
    v.lineTo(0.3, -0.28);
    v.lineTo(0, 0.04);
    v.lineTo(-0.3, -0.28);
    // Lies on the floor, the tip to −z.
    const shape = this.own(new ShapeGeometry(v).rotateX(-Math.PI / 2));
    const paint = this.own(
      new MeshBasicMaterial({
        color: '#ffc978',
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
        // Seen from above only. Both sides of something see-through would be drawn
        // twice, and three.js looks up the shader anew each time.
      }),
    );
    const arrows = new Group();
    for (let i = 0; i < ARROWS; i += 1) arrows.add(new Mesh(shape, paint));
    arrows.name = 'arrows';
    arrows.visible = false;
    this.ctx.scene.add(arrows);
    return arrows;
  }
  /** The walking body of the campus is not drawn: this game has its own. */
  private hideBody() {
    let top: Object3D = this.ctx.scene;
    while (top.parent) top = top.parent;
    const body = top.getObjectByName('player-body');
    if (!body) return;
    const s = body.scale.x;
    body.scale.setScalar(1e-4);
    this.undo.push(() => body.scale.setScalar(s));
  }

  /**
   * A classroom that is a good run away from here; one on another floor is
   * better. False without a way: the walking map is away for a moment while the
   * people of the campus are made again.
   */
  private choose(): boolean {
    const { ctx } = this;
    const { route } = walkMap;
    const layouts = interiorLayouts(loadedCampus.campus);
    const rooms = layouts
      .flatMap((l) => l.floors.flatMap((f) => f.rooms))
      .filter((r) => r.kind === 'classroom');
    const from = ctx.from ?? ctx.player.feet();
    let best: { venue: Venue; path: Vec3[]; off: number } | undefined;
    for (let i = 0; i < 18 && best?.off !== 0; i += 1) {
      const r = rooms[Math.floor(ctx.random() * rooms.length)]!;
      const venue = venueOf(loadedCampus.campus, layouts, {
        space: r.spaceId,
      })!;
      const path = route?.(from, [venue.center[0], venue.y, venue.center[1]]);
      if (!path || path.length < 2) continue;
      const d = lengthOf(path);
      const off =
        (d < NEAR ? NEAR - d : d > FAR ? d - FAR : 0) +
        // The first dozen looks for stairs.
        (i < 12 && Math.abs(venue.y - from[1]) < 1.5 ? 0.5 : 0);
      if (!best || off < best.off) best = { venue, path, off };
    }
    if (!best) return false;
    this.room = best.venue;
    this.path = best.path;
    this.distance = lengthOf(best.path);
    return true;
  }

  /** Everything that stands on the way to this room. */
  private lay() {
    const { ctx, room } = this;
    this.clear();
    const layouts = interiorLayouts(loadedCampus.campus);
    // A floor of a building is higher than the ground or inside its walls.
    const inside = ([x, , z]: Vec3) => {
      for (const l of layouts) {
        const { origin, u, v } = l.frame;
        const a = (x - origin[0]) * u[0] + (z - origin[1]) * u[1],
          b = (x - origin[0]) * v[0] + (z - origin[1]) * v[1];
        for (const f of l.floors)
          for (const r of f.rooms) {
            const c = r.rect;
            if (
              a > c.u0 - 3.4 &&
              a < c.u1 + 3.4 &&
              b > c.v0 - 3.4 &&
              b < c.v1 + 3.4
            )
              return true;
          }
      }
      return false;
    };
    // What stands in the corridors: bins, benches, plants.
    const clear = clearOf(
      furnitureColliders(
        campusFurniture(loadedCampus.campus, layouts).filter((f) => !f.spaceId),
      ),
    );
    this.course = planCourse(
      this.path,
      walkMap.query,
      ctx.random,
      inside,
      clear,
    );
    const crowds = this.course.marks.filter((m) => m.kind === 'crowd');
    this.passers = new Passers(ctx.scene, this.body, this.path, crowds);
    this.floors = this.course.marks
      .filter((m) => m.kind === 'wet')
      .map((m) => new WetFloor(ctx.scene, this.path, m, ctx.random));
    this.phone = new RushPhone(ctx.scene, this.who.shirt, this.who.name);

    // Where the door is, and the first two steps behind it.
    const id = `door:${room.id}`;
    const leaf = taskData().fixtures.find((f) => f.id === id);
    const last = this.path[this.path.length - 1]!;
    const at: Vec3 = leaf ? [...leaf.position] : this.edge();
    const { doors } = useTaskStore.getState();
    this.door = { at, state: leaf && doors?.doors.get(id) };
    this.through.set(at[0], at[1], at[2]);
    const dx = last[0] - at[0],
      dz = last[2] - at[2],
      d = Math.hypot(dx, dz) || 1;
    // Straight in: along the side of the room that the door is not on.
    const { u, v } = room;
    const au = dx * u[0] + dz * u[1],
      av = dx * v[0] + dz * v[1];
    const n =
      Math.abs(au) / room.length > Math.abs(av) / room.width
        ? [u[0] * Math.sign(au), u[1] * Math.sign(au)]
        : [v[0] * Math.sign(av), v[1] * Math.sign(av)];
    const deep = Math.min(1.9, d);
    const goal: Vec3 = [at[0] + n[0]! * deep, room.y, at[2] + n[1]! * deep];
    const free = walkMap.query && ground(walkMap.query, goal, 1.5);
    this.inside.set(free?.[0] ?? goal[0], room.y, free?.[2] ?? goal[2]);
    this.closing = -1;
    this.ready = 0;
    this.pushed = false;

    this.people();
    // The corridors belong to those who are late.
    npcCurtain.current = () => true;
  }
  /** Without a door leaf: where the way comes into the room. */
  private edge(): Vec3 {
    const p: Vec3 = [...this.path[this.path.length - 1]!];
    for (let d = this.distance; d > this.distance - 14; d -= 0.25) {
      const { at } = pointAlong(this.path, d);
      if (!this.within(at, 0)) return [at[0], this.room.y, at[2]];
    }
    return p;
  }

  /** The best in this browser, noted when the report card comes. */
  private noted: Noted | undefined;
  private go(phase: Phase) {
    if (phase === 'end')
      this.noted = noteResult('attendance', this.mode, {
        stars: rollStars(this.roll, this.spare),
        spare: Math.round(this.spare),
      });
    this.phase = phase;
    this.t = 0;
    this.done = 0;
    this.spaced = false;
    const { input } = this.ctx;
    for (const a of [
      'interact',
      'jump',
      'tackle',
      'choice1',
      'choice2',
    ] as const)
      input.consume(a);
  }
  /** A moment of a scene, once. */
  private at(seconds: number, n: number): boolean {
    if (this.done >= n || this.t < seconds) return false;
    this.done = n;
    return true;
  }

  private begin() {
    // The way starts where the player stands now.
    this.reroute();
    const trouble = this.course.marks.reduce<number>(
      (n, m) => n + COST[m.kind],
      COST.door,
    );
    const seconds = fairSeconds(
      this.path,
      PACE.sprint!,
      this.mode === 'arrows',
      trouble,
    );
    this.roll = newRoll(this.me, seconds, this.ctx.random);
    this.bumps = this.falls = this.stun = 0;
    this.talk.clear();
    this.talk.say(
      this.who.name,
      'Settle down. I will read the register.',
      'top',
      'say',
      3,
    );
    this.murmur(0.8);
    playSound('bell', { strength: 0.5 });
    // Off we go: the eyes turn to where the way leads.
    if (this.arrows && along(this.path, 1.2, this.spot)) {
      this.ctx.player.setYaw(this.spot.yaw);
      this.yawSeen = this.spot.yaw;
    } else this.ctx.player.setYaw(this.ctx.player.yaw());
    this.phone.draw(this.roll, this.me);
    this.steps = fxLoop('fx-class-tense', { gain: 0 });
    this.go('run');
  }

  private reroute() {
    const path = walkMap.route?.(this.ctx.player.feet(), [
      this.room.center[0],
      this.room.y,
      this.room.center[1],
    ]);
    if (path && path.length > 1) this.path = path;
    this.distance = lengthOf(this.path);
  }

  private within([x, y, z]: readonly number[], margin: number) {
    const { center, u, v, length, width } = this.room;
    const dx = x! - center[0],
      dz = z! - center[1];
    return (
      Math.abs(y! - this.room.y) < 1.2 &&
      Math.abs(dx * u[0] + dz * u[1]) < length / 2 - margin &&
      Math.abs(dx * v[0] + dz * v[1]) < width / 2 - margin
    );
  }

  /** The class and its teacher; they only move when somebody could see them. */
  private people() {
    const stage = (this.stage = new ClassStage(this.ctx, this.room, true));
    const seats = fillSeats(stage.room, undefined, 22, this.room.id);
    stage.work = 'write';
    stage.fill(seats);
    stage.bring(seats);
    const teacher = (this.teacher = new TeacherActor(
      stage,
      this.who,
      this.ctx.random,
    ));
    teacher.board.fill(3);
    const { lectern } = stage.room;
    teacher.body.place(lectern.x, 0, lectern.z - 0.5, Math.PI);
    teacher.stay(lectern.x, lectern.z - 0.5, 0, stage.room.depth);
    stage.frame.visible = false;
  }

  // ------------------------------------------------------------------- frame

  /** Behind the start card: somebody has just understood what time it is. */
  whileCard(dt: number) {
    this.clock += dt;
    this.stage?.warmOnCard(this.clock);
    this.place(false);
    this.you.stand(LATE);
    this.you.push(dt, 0, 0);
    this.you.update(dt);
    this.portrait(dt, 2.3, 0.5 + Math.sin(this.clock * 0.25) * 0.25, 1.1, 46);
    this.show(dt);
  }

  update(dt: number) {
    this.t += dt;
    this.clock += dt;
    this.talk.update(dt);
    this.place(false);
    this.play(dt);
    this.move(dt);
    this.lesson(dt);
    // The class is not drawn yet, but it goes on coming in.
    if (!this.stage?.frame.visible) this.stage?.arrive();
    this.passers?.update(dt, this.ctx.player.feet());
    for (const f of this.floors) {
      f.things.visible = this.phase !== 'fall';
      f.update(dt);
    }
    this.papers.update(dt);
    this.sense(dt);
    this.camera(dt);
    this.passers?.clearLens(this.ctx.camera.position);
    this.show(dt);
    this.spaced = false;
  }

  /** Where the player has come to since the last frame. */
  private place(first: boolean) {
    const [x, y, z] = this.ctx.player.feet();
    this.was.copy(this.feet);
    this.feet.set(x, y, z);
    if (first) {
      this.was.copy(this.feet);
      this.you.place(x, y, z, this.ctx.player.yaw());
    }
  }
  private space() {
    const jump = this.ctx.input.consume('jump');
    return this.spaced || jump;
  }

  private play(dt: number) {
    const { ctx } = this;
    switch (this.phase) {
      case 'ready':
        // The start card has said it all.
        if (this.t > 0.1) this.begin();
        break;
      case 'run':
        this.running(dt);
        break;
      case 'slip':
        this.slipping(dt);
        break;
      case 'fall':
        this.falling(dt);
        break;
      case 'push':
        this.pushing(dt);
        break;
      case 'dive':
      case 'in':
      case 'said':
        this.entering(dt);
        break;
      case 'lost':
        this.losing();
        break;
      default:
        if (this.t < 0.6) break;
        if (this.space() || ctx.input.consume('choice1')) this.act('again');
        else if (ctx.input.consume('choice2')) this.act('leave');
    }
    if (
      this.phase === 'run' ||
      this.phase === 'slip' ||
      this.phase === 'fall' ||
      this.phase === 'push'
    )
      this.register(dt);
  }

  // ----------------------------------------------------------------- the run

  private running(dt: number) {
    const { ctx, roll } = this;
    const feet = ctx.player.feet();
    this.find -= dt;
    if (this.find <= 0) {
      this.find = 0.35;
      this.reroute();
    }
    this.stun = Math.max(0, this.stun - dt / 0.75);
    this.steer(dt);
    this.squeeze(dt);
    if (ctx.input.consume('tackle') && excuse(roll)) {
      const line = EXCUSES[Math.floor(ctx.random() * EXCUSES.length)]!;
      this.talk.say(
        'Zain',
        line.replace('Sir', this.title),
        'right',
        'whisper',
        4,
      );
      this.talk.say(
        this.who.name,
        'Hmm. A few seconds, not more.',
        'top',
        'say',
        3,
      );
      fxPlay('fx-class-mumble-low', { gain: 0.7, cutoff: 2600 });
      this.phone.draw(roll, this.me);
    }
    this.asked -= dt;
    if (ctx.input.consume('interact') && this.asked <= 0) this.callOut();
    for (const p of this.passers?.all ?? []) if (this.touch(p)) break;
    for (const f of this.floors) {
      if (f.kick(feet)) {
        fxPlay('fx-class-skid', { at: feet, gain: 0.7, rate: 1.3 });
        this.talk.say(
          'Cleaner',
          'Oye! I put that there for you!',
          'right',
          'shout',
          2.4,
        );
      }
      if (!f.used && this.speed > CAREFUL && f.holds(feet)) return this.slip(f);
    }
    this.atDoor(dt);
  }

  /** With arrows the view turns with the way when the mouse is still. */
  private steer(dt: number) {
    const { player, input } = this.ctx;
    const yaw = player.yaw();
    const moved = wrap(yaw - this.yawSeen);
    if (Math.abs(moved) > 0.002) this.mouse = 0.8;
    else this.mouse -= dt;
    // Only what the mouse has moved since the last frame: `setYaw` levels the view.
    const up = player.pitch();
    if (up) {
      this.pitch = clamp(this.pitch + up, -0.4, 0.45);
      player.setYaw(yaw);
    }
    this.yawSeen = yaw;
    if (!this.arrows || this.mouse > 0) return;
    if (input.axes().forward <= 0) return;
    if ((this.looking -= dt) <= 0) {
      this.looking = 0.08;
      this.lookOut();
    }
    if (!this.ahead) return;
    const want = Math.atan2(
      -(this.goalAt.x - this.feet.x),
      -(this.goalAt.z - this.feet.z),
    );
    const by = clamp(wrap(want - yaw) * 7, -3.6, 3.6) * dt;
    if (Math.abs(by) < 1e-5) return;
    player.setYaw(yaw + by);
    this.yawSeen = player.yaw();
  }

  /**
   * A bench or a bin on the way holds the walking player, and the map does not
   * know it: after a moment one squeezes past, along the way.
   */
  private squeeze(dt: number) {
    const { feet, was, spot } = this;
    const { forward } = this.ctx.input.axes();
    const moved = Math.hypot(feet.x - was.x, feet.z - was.z);
    const slow = forward > 0 && moved < 0.7 * dt && this.stun < 0.5;
    this.jam = slow ? this.jam + dt : Math.max(0, this.jam - dt * 3);
    if (this.jam < 0.3) return;
    const first = this.path[0]!;
    const gone = Math.hypot(feet.x - first[0], feet.z - first[2]);
    if (!along(this.path, gone + 0.8, spot)) return;
    const dx = spot.x - feet.x,
      dz = spot.z - feet.z,
      d = Math.hypot(dx, dz);
    const yaw = this.ctx.player.yaw();
    // Only for those who want to go there, not for a nose at a wall.
    if (d < 0.05 || -dx * Math.sin(yaw) - dz * Math.cos(yaw) < d * 0.25) return;
    this.jams += dt;
    this.glide(dt, (dx / d) * 2.4, (dz / d) * 2.4);
  }
  private jam = 0;
  /** Seconds spent squeezing (looked at in tests). */
  jams = 0;

  /** The farthest point of the way that one can run to in a straight line. */
  private lookOut() {
    const { feet } = this;
    const { query } = walkMap;
    const first = this.path[0]!;
    const gone = Math.hypot(feet.x - first[0], feet.z - first[2]);
    const from = query?.findNearestPoly(
      { x: feet.x, y: feet.y, z: feet.z },
      { halfExtents: { x: 0.6, y: 1, z: 0.6 } },
    );
    this.ahead = false;
    for (const far of LOOKS) {
      if (!along(this.path, gone + far, this.spot)) continue;
      this.ahead = true;
      this.goalAt.set(this.spot.x, this.spot.y, this.spot.z);
      if (!query || !from?.nearestRef) return;
      const hit = query.raycast(from.nearestRef, from.nearestPoint, {
        x: this.spot.x,
        y: this.spot.y,
        z: this.spot.z,
      });
      if (!hit.success || hit.t >= 1) return;
    }
  }

  /** "Side please!": those ahead go to the wall. */
  private callOut() {
    this.asked = 2.2;
    fxPlay(`fx-class-side-${this.low}`);
    this.talk.say('You', 'Side please! Side!', 'top', 'shout', 1.5);
    const [x, , z] = this.ctx.player.feet();
    const yaw = this.ctx.player.yaw();
    for (const p of this.passers?.all ?? []) {
      if (!p.used || p.hit >= 0) continue;
      const dx = p.at[0] - x,
        dz = p.at[2] - z,
        d = Math.hypot(dx, dz);
      if (d > 9 || -dx * Math.sin(yaw) - dz * Math.cos(yaw) < d * 0.3) continue;
      p.giveWay();
    }
  }

  /** A shoulder. True: somebody has been met. */
  private touch(p: Passer): boolean {
    if (!p.used || p.hit >= 0) return false;
    const { feet } = this;
    if (Math.abs(p.at[1] - feet.y) > 1.2) return false;
    const dx = p.at[0] - feet.x,
      dz = p.at[2] - feet.z,
      d = Math.hypot(dx, dz);
    if (d > TOUCH) return false;
    const { yaw } = this.you;
    // Which shoulder: positive at the right.
    const right = dx * Math.cos(yaw) - dz * Math.sin(yaw) >= 0 ? 1 : -1;
    const hard = clamp(this.speed / 5, 0.3, 1);
    // They go sideways, never along: nobody gets carried through the corridor.
    p.bump(
      Math.cos(yaw) * right * 2.6 * hard - Math.sin(yaw) * 1.1 * hard,
      -Math.sin(yaw) * right * 2.6 * hard - Math.cos(yaw) * 1.1 * hard,
      -right,
    );
    this.bumps += 1;
    this.stun = Math.max(this.stun, hard);
    this.you.play(right > 0 ? SHOULDER : SHOULDER_L);
    this.lean -= right * 0.07 * hard;
    shake(0.05 * hard, 0.35);
    const at: Vec3 = [p.at[0], p.at[1] + 1.3, p.at[2]];
    fxPlay('fx-class-bump', { at, gain: 0.6 + 0.5 * hard });
    fxPlay(`fx-class-oye-${p.low ? 'low' : 'high'}`, { at, delay: 0.18 });
    const lines = this.body === 'male' ? BUMPED : BUMPED_F;
    this.talk.say(
      'Somebody',
      lines[this.bumps % lines.length]!,
      right > 0 ? 'right' : 'left',
      'shout',
      2.2,
    );
    if (hard > 0.6) {
      this.papers.burst(
        at,
        feet.y,
        9,
        -Math.sin(yaw) * this.speed * 0.5,
        -Math.cos(yaw) * this.speed * 0.5,
      );
      fxPlay('fx-class-papers', { at, gain: 0.9 });
    }
    return true;
  }

  // ----------------------------------------------------------- the wet floor

  private slip(f: WetFloor) {
    f.used = true;
    const { feet, was } = this;
    const dx = feet.x - was.x,
      dz = feet.z - was.z,
      d = Math.hypot(dx, dz);
    const ax = -Math.sin(f.yaw),
      az = -Math.cos(f.yaw);
    // More or less along the corridor, whichever way it was.
    const s = d > 0 && dx * ax + dz * az < 0 ? -1 : 1;
    this.way
      .set(ax * s * 1.5 + (d ? dx / d : 0), 0, az * s * 1.5 + (d ? dz / d : 0))
      .normalize();
    this.rush = Math.min(5, this.speed);
    this.tips = this.ctx.random() < 0.5 ? -1 : 1;
    this.tilt = this.tips * 0.12;
    this.saves = 0;
    this.you.play(WINDMILL, 0, WINDMILL.seconds / SLIP_LONG);
    fxPlay('fx-class-slip');
    fxPlay('fx-class-gasp', { gain: 0.6 });
    slowMotion(0.55, 0.45);
    this.go('slip');
    this.talk.say('Cleaner', 'Beta! Geela hai!', 'right', 'shout', 2);
  }

  /** Moves over the floor without the walking player; walls hold. */
  private glide(dt: number, vx: number, vz: number) {
    const { query } = walkMap;
    const [x, y, z] = this.ctx.player.feet();
    const to: Vec3 = [x + vx * dt, y, z + vz * dt];
    if (query) {
      const free = ground(query, to, 0.6);
      // No floor there: stay.
      if (!free || Math.abs(free[1] - y) > 0.5) return;
      to[0] = free[0];
      to[2] = free[2];
    }
    this.ctx.player.teleport(to);
    this.feet.set(to[0], to[1], to[2]);
  }

  private slipping(dt: number) {
    const { input } = this.ctx;
    this.rush = Math.max(2.6, this.rush - 1.3 * dt);
    this.glide(dt, this.way.x * this.rush, this.way.z * this.rush);
    // A falls to the left, D to the right; the other key brings one back.
    const { right } = input.axes();
    this.tilt += (this.tips * (0.86 + this.saves * 0.2) + right * 2.6) * dt;
    if (this.tilt * this.tips < -0.06 && this.saves < 3) {
      this.saves += 1;
      this.tips = -this.tips;
      fxPlay('fx-class-slip', { gain: 0.5, rate: 1.2 });
    }
    if (Math.abs(this.tilt) > 1) return this.fall();
    if (this.t < SLIP_LONG) return;
    this.talk.cheer('Saved!', true, 1.2);
    fxPlay('fx-class-breath-out');
    this.go('run');
    this.find = 0;
  }

  /** The feet go first. */
  private fall() {
    this.falls += 1;
    this.you.play(FALL);
    fxPlay('fx-class-slip', { rate: 0.85 });
    slowMotion(0.32, 0.55);
    // From the side that has more room.
    const yaw = Math.atan2(-this.way.x, -this.way.z);
    const free = freeAt(walkMap.query, this.ctx.player.feet(), yaw);
    this.flank = free.right >= free.left ? 1 : -1;
    this.cut = true;
    this.go('fall');
  }
  private falling(dt: number) {
    const { feet } = this;
    this.rush = Math.max(0, this.rush - (this.t < FALL_HIT ? 1 : 4.4) * dt);
    this.glide(dt, this.way.x * this.rush, this.way.z * this.rush);
    if (this.at(0.16, 1)) {
      this.papers.burst(
        [feet.x, feet.y + 1.2, feet.z],
        feet.y,
        22,
        this.way.x * 3,
        this.way.z * 3,
        3.8,
      );
      fxPlay('fx-class-papers');
    }
    if (this.at(FALL_HIT, 2)) {
      fxPlay('fx-class-fall');
      shake(0.09, 0.5);
    }
    if (this.at(FALL_HIT + 0.35, 3)) {
      fxPlay('fx-class-laughter', {
        gain: 0.8,
        at: [feet.x + this.way.x * 3, feet.y + 1.4, feet.z + this.way.z * 3],
      });
      this.talk.say(
        'Somebody',
        'Sambhal ke, yaar! Hahaha!',
        'left',
        'shout',
        2.2,
      );
    }
    if (this.at(1.5, 4))
      this.talk.say('You', 'I am fine. I am fine!', 'top', 'say', 1.8);
    if (this.t < FALL_LONG - 0.1) return;
    this.go('run');
    this.cut = true;
    this.find = 0;
  }

  // ---------------------------------------------------------------- the door

  private toDoor() {
    const { feet, door } = this;
    return Math.abs(feet.y - door!.at[1]) > 1.2
      ? Infinity
      : Math.hypot(feet.x - door!.at[0], feet.z - door!.at[2]);
  }
  /** Round the corner it is farther than as the crow flies. */
  private wayToDoor() {
    const last = this.path[this.path.length - 1]!,
      { at } = this.door!;
    return Math.max(
      this.toDoor(),
      this.distance - Math.hypot(last[0] - at[0], last[2] - at[2]) - 1,
    );
  }
  private get open() {
    return this.door?.state?.forced ?? this.door?.state?.openness ?? 1;
  }
  private swing(to: number) {
    const s = this.door?.state;
    if (s) s.forced = clamp(to, 0, 1);
  }

  private atDoor(dt: number) {
    const d = this.wayToDoor();
    const { door } = this;
    if (door!.state && !this.pushed) {
      if (this.closing < 0 && d < CLOSING && this.leads(this.toDoor())) {
        this.closing = 0;
        fxPlay('fx-class-closing', { at: this.high(door!.at), gain: 1.3 });
        this.talk.say('Zain', 'The door! THE DOOR!', 'right', 'shout', 2);
      }
      if (this.closing >= 0) {
        const before = this.open;
        this.closing += dt / SHUT;
        this.swing(1 - Math.min(1, this.closing) ** 1.4);
        if (before > 0 && this.open <= 0)
          fxPlay('fx-class-bang', { at: this.high(door!.at), gain: 0.7 });
      }
    }
    if (this.within([this.feet.x, this.feet.y, this.feet.z], 0.15))
      return this.enter(false);
    if (d < CLOSING && this.leads(this.toDoor())) {
      // Pressed a little early counts as well.
      if (this.space()) this.ready = 1.6;
      this.ready -= dt;
      if (
        this.ready > 0 &&
        d < SLIDE_FROM &&
        this.open > 0.08 &&
        this.speed > 2
      )
        return this.enter(true);
    }
    if (this.toDoor() < 0.95 && this.open < 0.45 && door!.state && !this.pushed)
      this.go('push');
  }
  private ready = 0;
  /** Is it this side of the door, and not a wall or a floor away from it? */
  private leads(d: number) {
    const { length, width } = this.room;
    return this.distance < d * 1.4 + Math.hypot(length, width) / 2 + 1.5;
  }
  private high([x, y, z]: Vec3): Vec3 {
    return [x, y + 1.3, z];
  }

  /** Shut. It is only a door. */
  private pushing(dt: number) {
    const { door, feet } = this;
    if (this.at(0, 1)) {
      this.you.play(SHOULDER, 0, 0.8);
      this.you.vx = this.you.vz = 0;
    }
    if (this.at(0.25, 2)) {
      fxPlay('fx-class-bump', { at: this.high(door!.at) });
      shake(0.05, 0.3);
      this.talk.say('You', 'Uff. Open, please…', 'top', 'whisper', 1.4);
    }
    if (this.at(0.95, 3)) {
      this.you.play(SHOULDER_L);
      fxPlay('fx-class-creak', { at: this.high(door!.at), gain: 1.4 });
    }
    if (this.t > 1) this.swing(this.open + dt * 2.6);
    this.you.look.set(door!.at[0], feet.y + 1.2, door!.at[2]);
    if (this.t < 1.4) return;
    this.pushed = true;
    this.swing(1);
    this.enter(false);
  }

  // --------------------------------------------------------------- in the room

  /** Whoever is there talks with the teacher until his friends come. */
  forFriends() {
    return this.there ? [1] : [];
  }
  fromFriend(_fact: number, name: string) {
    if (!this.roll) return false;
    if (this.roll.over) return true;
    this.roll.next += TALKS;
    this.talk.cheer(`${name} is there and talks with the teacher: +${TALKS} s`);
    return true;
  }

  /** Through the door: on the knees, or on the last breath. */
  private enter(slide: boolean) {
    const { roll } = this;
    this.spare = secondsLeft(roll);
    arrive(roll);
    this.there = true;
    this.from.copy(this.feet);
    this.long =
      this.from.distanceTo(this.through) + this.through.distanceTo(this.inside);
    if (this.within([this.from.x, this.from.y, this.from.z], 0.1)) {
      this.through.copy(this.from);
      this.long = Math.max(0.3, this.from.distanceTo(this.inside));
    }
    this.slid = 0;
    this.rush = slide ? 6.4 : 3.2;
    this.dived = slide;
    this.round = false;
    this.stun = 0;
    this.steps?.stop(0.4);
    this.steps = undefined;
    heartbeat(0);
    if (slide) {
      this.you.play(KNEE_SLIDE);
      fxPlay('fx-class-skid');
      slowMotion(0.5, 0.6);
      this.talk.clear();
    }
    this.go('dive');
  }
  private dived = false;
  /** The lens stands still and looks after the player. */
  private round = false;

  private entering(dt: number) {
    const { from, through, inside, stage, teacher, who, roll, talk } = this;
    if (this.slid < this.long) {
      const k = this.slid / this.long;
      const v = Math.max(0.5, this.rush * Math.sqrt(Math.max(0, 1 - k)));
      this.slid = Math.min(this.long, this.slid + v * dt);
      const a = from.distanceTo(through);
      const first = this.slid < a;
      const [p, q, l, s] = first
        ? [from, through, a, this.slid]
        : [through, inside, this.long - a, this.slid - a];
      const f = l > 0 ? Math.min(1, s / l) : 1;
      this.ctx.player.teleport([
        p.x + (q.x - p.x) * f,
        this.phase === 'dive' && first ? this.feet.y : this.room.y,
        p.z + (q.z - p.z) * f,
      ]);
      const [x, y, z] = this.ctx.player.feet();
      this.feet.set(x, y, z);
      this.way.set(q.x - p.x, 0, q.z - p.z).normalize();
      // Nobody closes a door on somebody who is under way.
      if (this.phase === 'dive') this.swing(Math.max(this.open, 0.5));
      if (this.phase === 'dive' && !first && s > 0.25) {
        this.go('in');
        this.cut = true;
        this.see(true);
        stage!.glance(1, ...this.inRoom(1), 8);
      }
    } else if (this.phase === 'dive') {
      this.go('in');
      this.cut = true;
      this.see(true);
    }
    if (this.phase === 'in') {
      if (this.at(0.45, 1)) {
        this.swing(1);
        fxPlay('fx-class-bang', { at: this.high(this.door!.at), gain: 0.8 });
        fxPlay('fx-class-gasp', { at: stage!.world(0, 1.2, 4), delay: 0.1 });
        stage!.glance(1, ...this.inRoom(1), 9);
      }
      if (this.at(1.5, 2)) {
        const late = roll.over === 'late';
        talk.say(
          who.name,
          late
            ? `${this.me}. I have called you ${roll.calls} times.`
            : `${this.me}?`,
          'top',
          'say',
          6,
        );
        fxPlay(`fx-class-name-${this.theirs}`, {
          at: stage!.world(teacher!.x, 1.6, teacher!.z),
          gain: 1.6,
        });
      }
      if (this.t > 1.7 && (this.space() || this.t > 6.5)) this.present();
      return;
    }
    if (this.phase !== 'said') return;
    if (this.at(0.7, 1)) {
      fxPlay('fx-class-laughter', { at: stage!.world(0, 1.2, 4.5) });
      stage!.react('social.sitLaugh', 12, 2.8, this.ctx.random);
    }
    if (this.at(1.5, 2)) {
      talk.say(
        who.name,
        roll.over === 'late'
          ? 'We had almost given you away. Late. Sit down.'
          : this.falls
            ? 'In time, and with half a floor on your back. Sit down.'
            : this.spare > 8
              ? 'In time, and even smiling. Sit down.'
              : 'One moment later and… sit down.',
        'top',
        'say',
        3.4,
      );
      fxPlay(`fx-class-mumble-${this.theirs}`, {
        at: stage!.world(teacher!.x, 1.6, teacher!.z),
        gain: 1.4,
      });
    }
    if (this.at(2.3, 3)) {
      fxPlay('fx-class-tickoff', { gain: 1.4 });
      talk.cheer(
        roll.over === 'present' ? 'Present!' : 'Late, but present',
        true,
        1.8,
      );
      stage!.react('crowd.sitApplaud', 8, 2, this.ctx.random);
      if (!this.won) {
        this.won = true;
        reward({
          mission: 'attendance',
          points: 10,
          bombs: 1,
          text: 'Mission done: +1 bomb',
        });
      }
    }
    if (this.t > 4.2) this.go('end');
  }

  private present() {
    this.go('said');
    this.cut = true;
    this.talk.clear();
    this.talk.say('You', `Present, ${this.title}!`, 'top', 'shout', 2);
    this.you.play(PRESENT);
    fxPlay(`fx-class-present-${this.low}`);
  }

  // ---------------------------------------------------------------- too late

  private losing() {
    if (this.at(0.2, 1)) {
      this.you.play(HEAD_HANDS);
      fxPlay('fx-class-breath-out');
    }
    if (this.at(1.6, 2)) {
      this.talk.say(
        'Zain',
        'Yaar… he wrote it with the red pen.'.replace(
          'he',
          this.who.body === 'male' ? 'he' : 'she',
        ),
        'right',
        'whisper',
        3,
      );
      fxPlay('fx-class-mumble-low', { gain: 0.6, cutoff: 2600 });
    }
    if (this.t > 3.6) this.go('end');
  }

  // ------------------------------------------------------------ the register

  private register(dt: number) {
    const { roll, talk, who } = this;
    const e = tickRoll(roll, dt);
    if (!e) return;
    if (e.what === 'name') {
      this.murmur();
      if (e.number % 2 === 0)
        fxPlay(`fx-class-here-${e.number % 4 ? 'low' : 'high'}`, {
          gain: 0.8,
          cutoff: 2600,
          delay: 0.9,
        });
      talk.say(who.name, `${e.number}. ${e.name}?`, 'top', 'say', 1.8);
    } else if (e.what === 'you') {
      this.murmur(1.4);
      talk.say(
        who.name,
        e.call === 1
          ? `${roll.mine + 1}. ${this.me}?`
          : e.call === 2
            ? `${this.me}?! Has anybody seen ${this.me}?`
            : `${this.me}! For the last time!`,
        'top',
        e.call > 1 ? 'shout' : 'say',
        3,
      );
      if (e.call === 1)
        talk.say('Zain', 'RUN! That is you!', 'right', 'shout', 2.4);
      this.phone.buzz();
      playSound('notice');
    } else {
      talk.say(who.name, `${this.me}: absent. Next!`, 'top', 'shout', 3);
      this.murmur(1.4);
      fxPlay('fx-class-tickoff', { gain: 1.4, delay: 0.5 });
      this.phone.draw(roll, this.me, 'ABSENT');
      this.steps?.stop(0.4);
      this.steps = undefined;
      this.cut = true;
      return this.go('lost');
    }
    this.phone.draw(roll, this.me);
  }
  /** The teacher out of a small loudspeaker: only the rise and fall of words. */
  private murmur(gain = 1) {
    fxPlay(`fx-class-name-${this.theirs}`, { gain, cutoff: 2600 });
  }
  private get theirs() {
    return this.who.body === 'male' ? 'low' : 'high';
  }
  private get low() {
    return this.body === 'male' ? 'low' : 'high';
  }
  private get title() {
    return this.who.body === 'male' ? 'Sir' : "Ma'am";
  }

  // --------------------------------------------------------------- the bodies

  private move(dt: number) {
    const { you, feet, was, phase } = this;
    const dx = feet.x - was.x,
      dz = feet.z - was.z;
    let d = Math.hypot(dx, dz);
    if (d > 2) d = 0;
    this.speed += (d / Math.max(dt, 1e-3) - this.speed) * ease(14, dt);
    const inside = phase === 'in' || phase === 'said' || phase === 'end';
    const still = inside && this.slid >= this.long;
    you.stand(still && phase === 'in' && !you.busy ? PANTING : LATE);
    you.follow(dt, feet.x, feet.z);
    // Stairs: the body goes up like a lift, the feet like on steps.
    you.at.y += (feet.y - you.at.y) * (phase === 'run' ? ease(16, dt) : 1);
    let yaw = you.yaw;
    if (phase === 'slip' || phase === 'fall' || phase === 'dive')
      yaw = Math.atan2(-this.way.x, -this.way.z);
    else if (inside && this.teacher && !still)
      yaw = Math.atan2(-this.way.x, -this.way.z);
    else if (inside && this.teacher && phase !== 'end') {
      const [x, , z] = this.stage!.world(this.teacher.x, 0, this.teacher.z);
      yaw = Math.atan2(-(x - feet.x), -(z - feet.z));
    } else if (phase === 'run' && this.speed > 0.5) {
      const view = this.ctx.player.yaw();
      const goes = Math.atan2(-dx, -dz);
      // Sideways the chest still looks ahead.
      yaw = d > 0 ? view + clamp(wrap(goes - view), -0.9, 0.9) : view;
    } else if (phase === 'run') yaw = this.ctx.player.yaw();
    you.face(dt, yaw, 11);
    const ahead = 6;
    if (phase !== 'push')
      you.look.set(
        feet.x - Math.sin(yaw) * ahead,
        feet.y + (phase === 'fall' ? 2 : 1.45),
        feet.z - Math.cos(yaw) * ahead,
      );
    you.hop = phase === 'fall' ? fallHop(this.t) : 0;
    you.update(dt);
    // Knees and shoes on the last metres; the walking player has its own steps.
    if (you.footfall && phase !== 'run' && !you.busy)
      playSound('step-tile', { at: [feet.x, feet.y, feet.z], strength: 0.6 });
    if (phase === 'slip') you.root.rotation.z = -this.tilt * 0.42;
    else you.root.rotation.z *= Math.exp(-dt * 9);
  }

  private inRoom(up: number): [number, number, number] {
    const { room } = this.stage!;
    const c = Math.cos(room.yaw),
      s = Math.sin(room.yaw);
    const dx = this.feet.x - room.origin[0],
      dz = this.feet.z - room.origin[2];
    return [c * dx - s * dz, up, s * dx + c * dz];
  }
  private see(on: boolean) {
    if (this.stage) this.stage.frame.visible = on;
  }

  private lesson(dt: number) {
    const { stage, teacher, phase } = this;
    if (!stage || !teacher) return;
    const inside = phase === 'in' || phase === 'said' || phase === 'end';
    const near =
      inside ||
      phase === 'dive' ||
      (this.distance < OPEN && Math.abs(this.feet.y - this.room.y) < 2.5);
    this.see(near);
    if (!near) return;
    const [px, , pz] = this.inRoom(0);
    if (inside && this.roll?.over !== 'absent') {
      // Everybody turns to the one who comes in.
      teacher.stay(teacher.x, teacher.z, px, pz);
      stage.attention.set(px, phase === 'in' ? 1.1 : 1.5, pz);
      stage.allEyes = true;
      stage.work = undefined;
    } else {
      stage.attention.set(teacher.x, 1.5, teacher.z);
      stage.allEyes = false;
      stage.work = 'write';
    }
    teacher.update(dt, px, pz);
    stage.update(dt);
  }

  // -------------------------------------------------------------- what is felt

  private sense(dt: number) {
    const { phase, roll } = this;
    if (phase !== 'run' && phase !== 'slip') {
      if (phase === 'in' && this.t > 0.6 && (this.breath -= dt) <= 0) {
        this.breath = 0.62;
        fxPlay('fx-class-pant', { gain: 1.2 });
      }
      return;
    }
    const fast = clamp((this.speed - 2.5) / 2.6, 0, 1);
    const late = roll.calls > 0 ? 1 : clamp(1 - secondsLeft(roll) / 16, 0, 1);
    if ((this.breath -= dt * (0.6 + 0.6 * fast)) <= 0) {
      this.breath = 0.62;
      if (fast > 0.2)
        fxPlay('fx-class-pant', {
          gain: 0.35 + 0.65 * fast,
          rate: 0.95 + 0.12 * late,
        });
    }
    heartbeat(late > 0.05 ? 90 + 60 * late : 0, 0.3 + 0.5 * late);
    this.steps?.set({ gain: late * 0.8 });
  }

  // ----------------------------------------------------------------- picture

  /** From in front: somebody with a face. `turn`: 0 = straight ahead of them. */
  private portrait(
    dt: number,
    far: number,
    turn: number,
    y: number,
    fov: number,
  ) {
    const { feet, you } = this;
    const a = you.yaw + Math.PI + turn;
    this.aim.set(feet.x, feet.y + y, feet.z);
    // `a` is the way back from the face, so the lens stands in front of it.
    this.shot(dt, a, 0.08, far, fov, 5);
  }

  /** The lens stands `far` behind `aim`, seen along `yaw`, and never in a wall. */
  private shot(
    dt: number,
    yaw: number,
    up: number,
    far: number,
    fov: number,
    rate: number,
  ) {
    const { ctx, aim, p } = this;
    const back: Vec3 = [
      Math.sin(yaw) * Math.cos(up),
      Math.sin(up),
      Math.cos(yaw) * Math.cos(up),
    ];
    const arm =
      (ctx.R as unknown) && (ctx.world as unknown)
        ? cameraArmLength(
            ctx.R,
            ctx.world,
            [aim.x, aim.y, aim.z],
            back,
            far,
            ctx.player.collider,
          )
        : far;
    p.set(back[0], back[1], back[2]).multiplyScalar(arm).add(aim);
    const camera = ctx.camera as PerspectiveCamera;
    const jump = this.cut;
    if (this.cut) {
      this.eye.copy(p);
      this.fov = fov;
      this.cut = false;
    } else {
      this.eye.lerp(p, ease(rate, dt));
      // Round a corner the lens goes along the wall, never through it.
      const d = this.eye.distanceTo(aim);
      if (d > 0.3 && (ctx.R as unknown) && (ctx.world as unknown)) {
        p.copy(this.eye).sub(aim).divideScalar(d);
        const free = cameraArmLength(
          ctx.R,
          ctx.world,
          [aim.x, aim.y, aim.z],
          [p.x, p.y, p.z],
          d,
          ctx.player.collider,
        );
        if (free < d) this.eye.copy(aim).addScaledVector(p, free);
      }
      this.fov += (fov - this.fov) * ease(4.5, dt);
    }
    if ((ctx.R as unknown) && (ctx.world as unknown)) this.keepOff(yaw);
    camera.position.copy(this.outOfLeaves(dt, jump));
    camera.up.set(0, 1, 0);
    // Above a bush the lens still looks along the way, not down at the grass.
    camera.lookAt(aim.x, aim.y + 0.5 * this.leaves.lift, aim.z);
    this.lean *= Math.exp(-dt * 5);
    camera.rotateZ(this.lean + this.side);
    if (Math.abs(camera.fov - this.fov) > 0.02 || camera.near !== 0.04) {
      camera.fov = this.fov;
      camera.near = 0.04;
      camera.updateProjectionMatrix();
    }
  }

  /** A wide lens so near a wall would look behind it: a hand's width off. */
  private keepOff(yaw: number) {
    const { ctx, eye } = this;
    for (let s = -1; s < 2; s += 2) {
      const x = Math.cos(yaw) * s,
        z = -Math.sin(yaw) * s;
      const hit = ctx.world.castRay(
        new ctx.R.Ray({ x: eye.x, y: eye.y, z: eye.z }, { x, y: 0, z }),
        0.28,
        true,
        undefined,
        undefined,
        ctx.player.collider,
      );
      if (!hit) continue;
      eye.x -= x * (0.28 - hit.timeOfImpact);
      eye.z -= z * (0.28 - hit.timeOfImpact);
    }
  }

  /** Over the right shoulder, as far as the wall there allows (m). */
  private laneAt(yaw: number, dt: number) {
    const { ctx, feet } = this;
    let lane = 0.34;
    if ((ctx.R as unknown) && (ctx.world as unknown))
      lane =
        cameraArmLength(
          ctx.R,
          ctx.world,
          [feet.x, feet.y + 1.3, feet.z],
          [Math.cos(yaw), 0, -Math.sin(yaw)],
          lane + 0.2,
          ctx.player.collider,
        ) - 0.2;
    lane = clamp(lane, 0, 0.34);
    // Away from a wall at once, back slowly.
    this.lane =
      lane < this.lane ? lane : this.lane + (lane - this.lane) * ease(4, dt);
    return this.lane;
  }
  private lane = 0.34;

  /** No bush and no crown between the lens and the runner (rush-view.ts). */
  private outOfLeaves(dt: number, jump: boolean) {
    const { ctx, aim, eye, leaves, lensAt, lensTo } = this;
    aim.toArray(lensTo);
    eye.toArray(lensAt);
    leaves.move(
      dt,
      lensTo,
      lensAt,
      !insideBuilding(loadedCampus.campus, aim.x, aim.z),
      jump,
    );
    const { p } = this;
    p.fromArray(lensAt);
    if (!(leaves.lift || leaves.side) || !(ctx.R as unknown)) return p;
    // Higher or to the side there may be a wall.
    p.sub(aim);
    const d = p.length();
    p.divideScalar(d);
    const free = cameraArmLength(
      ctx.R,
      ctx.world,
      lensTo,
      [p.x, p.y, p.z],
      d,
      ctx.player.collider,
    );
    return p.multiplyScalar(Math.min(d, free)).add(aim);
  }
  private readonly leaves = new LeafLens(leafMapOf(flat.plants));
  private readonly lensAt: Vec3 = [0, 0, 0];
  private readonly lensTo: Vec3 = [0, 0, 0];

  private camera(dt: number) {
    const { feet, phase, aim, you } = this;
    const view = this.ctx.player.yaw();
    const fast = clamp((this.speed - 1.6) / 3.8, 0, 1);
    this.side *= Math.exp(-dt * 6);
    switch (phase) {
      case 'run':
      case 'push':
      case 'slip': {
        // Low behind the shoulder; speed opens the lens and pulls it down.
        const slip = phase === 'slip' ? 1 : 0;
        const { steps } = you;
        const beat = Math.sin(steps.phase * Math.PI * 4);
        const yaw = slip ? Math.atan2(-this.way.x, -this.way.z) : view;
        const lane = this.laneAt(yaw, dt);
        aim.set(
          feet.x + Math.cos(yaw) * lane,
          you.at.y + 1.32 - 0.14 * fast - 0.3 * slip + beat * 0.022 * fast,
          feet.z - Math.sin(yaw) * lane,
        );
        if (slip) this.side = this.tilt * 0.16;
        else
          this.side +=
            Math.sin(steps.phase * Math.PI * 2) * 0.006 * fast * ease(20, dt);
        this.shot(
          dt,
          yaw,
          0.1 - 0.13 * fast - this.pitch - 0.06 * slip,
          2.75 - 0.35 * fast,
          60 + 24 * fast * fast + 4 * slip,
          22,
        );
        break;
      }
      case 'fall': {
        const yaw = Math.atan2(-this.way.x, -this.way.z);
        aim.set(feet.x, feet.y + (this.t < 1.7 ? 0.62 : 0.8), feet.z);
        // From the floor, a little in front: the soles come first.
        this.shot(
          dt,
          yaw + this.flank * (2.72 - this.t * 0.1),
          0.05 + this.t * 0.05,
          3,
          54,
          9,
        );
        break;
      }
      case 'dive': {
        const { through, inside, way } = this;
        const dx = inside.x - through.x,
          dz = inside.z - through.z;
        aim.set(feet.x, feet.y + (this.dived ? 0.62 : 1.1), feet.z);
        // A door at the side: the corridor is too narrow for a lens behind the
        // back. It stays where it is and looks after the one who slides in.
        if (
          !this.cut &&
          Math.hypot(through.x - feet.x, through.z - feet.z) < 0.8 &&
          (this.round || way.x * dx + way.z * dz < 0.8 * Math.hypot(dx, dz))
        ) {
          this.round = true;
          this.ctx.camera.position.copy(this.eye);
          this.ctx.camera.lookAt(aim);
          break;
        }
        this.shot(dt, Math.atan2(-way.x, -way.z), 0.03, 2.3, 74, 16);
        break;
      }
      case 'in':
        this.overTheDesk(dt);
        break;
      case 'said':
      case 'end':
        if (this.roll.over === 'absent') this.portrait(dt, 2.6, 0.5, 1.2, 48);
        else this.answer(dt);
        break;
      default:
        this.portrait(dt, 2.5, 0.35 + this.t * 0.06, 1.25, 46);
    }
  }

  /** Over the shoulder of the teacher: thirty faces turn round. */
  private overTheDesk(dt: number) {
    const { stage, teacher } = this;
    const [x, , z] = this.inRoom(0);
    const { room } = stage!;
    const s = x > teacher!.x ? -1 : 1;
    const cx = clamp(
        teacher!.x + s * 0.5,
        -room.width / 2 + 0.3,
        room.width / 2 - 0.3,
      ),
      cz = 0.24;
    const far = Math.hypot(x - cx, z - cz);
    this.filming(
      dt,
      cx,
      1.74,
      cz,
      x,
      z,
      0.9,
      30 + 90 / Math.max(4, far) - this.t * 1.1,
    );
  }
  /** From the rows: the arm goes up. */
  private answer(dt: number) {
    const { stage, teacher } = this;
    const [x, , z] = this.inRoom(0);
    const dx = teacher!.x * 0.4 - x,
      dz = teacher!.z - z,
      d = Math.hypot(dx, dz) || 1;
    const far = Math.min(
      3 + (this.phase === 'end' ? 0.4 : this.t * 0.1),
      d - 0.6,
    );
    const { width } = stage!.room;
    this.filming(
      dt,
      clamp(x + (dx / d) * far, -width / 2 + 0.3, width / 2 - 0.3),
      1.42,
      Math.max(0.3, z + (dz / d) * far),
      x,
      z,
      1.32,
      50,
    );
  }
  /** A lens in the room that looks at a place in it. */
  private filming(
    dt: number,
    cx: number,
    cy: number,
    cz: number,
    x: number,
    z: number,
    y: number,
    fov: number,
  ) {
    const rate = this.cut ? CUT : 8;
    this.cut = false;
    const d = Math.hypot(x - cx, z - cz) || 1;
    this.stage!.film(
      dt,
      cx,
      cy,
      cz,
      Math.atan2(x - cx, -(z - cz)),
      Math.atan2(y - cy, d),
      fov,
      rate,
    );
    this.eye.copy(this.ctx.camera.position);
  }

  /** Arrows on the floor, and the phone in the hand. */
  private show(dt: number) {
    const { arrows, phase } = this;
    const running = phase === 'run' || phase === 'slip';
    this.phone.update(
      dt,
      this.ctx.camera as PerspectiveCamera,
      Math.sin(this.you.steps.phase * Math.PI * 2) *
        clamp(this.speed / 5, 0, 1),
      running || phase === 'push' || (phase === 'lost' && this.t < 2.6),
    );
    if (!arrows) return;
    arrows.visible = running;
    if (!running) return;
    const { spot, path, feet } = this;
    const first = path[0]!;
    // The path is a moment old: skip what has been walked since.
    const gone = Math.hypot(
      feet.x - first[0],
      feet.y - first[1],
      feet.z - first[2],
    );
    const flow = (this.clock * 1.4) % GAP;
    for (let i = 0; i < ARROWS; i += 1) {
      const ahead = gone + 1.4 + i * GAP + flow;
      const arrow = arrows.children[i]!;
      arrow.visible = along(path, ahead, spot);
      if (arrow.visible) {
        arrow.position.set(spot.x, spot.y + 0.05, spot.z);
        const edge = Math.min(
          1,
          (ARROWS - i - flow / GAP) / 3,
          i + flow / GAP + 0.3,
        );
        arrow.scale.setScalar(Math.max(0.01, edge));
        arrow.rotation.y = spot.yaw;
      }
    }
  }

  // --------------------------------------------------------------------- hud

  act(id: string) {
    if (this.phase !== 'end') return;
    if (id === 'again') {
      if (!this.choose()) {
        this.talk.cheer('One moment, please', false, 2);
        return;
      }
      this.lay();
      this.place(true);
      this.cut = true;
      this.go('ready');
    } else if (id === 'leave') {
      const { over } = this.roll;
      this.outcome = {
        summary:
          over === 'present'
            ? `Present, with ${Math.round(this.spare)} seconds to spare`
            : over === 'late'
              ? 'Late, but present'
              : 'Marked absent',
        score: {
          present: Number(over !== 'absent'),
          spare: Math.round(this.spare),
          stars: rollStars(this.roll, this.spare),
        },
      };
    }
  }

  private card(): Card | undefined {
    if (this.phase !== 'end') return undefined;
    const { over } = this.roll;
    return {
      kicker: this.room.label,
      title:
        over === 'present'
          ? 'Present!'
          : over === 'late'
            ? 'Late, but present'
            : 'Marked absent',
      lines: [
        over === 'absent'
          ? 'Zain says there is a make-up class. On Saturday. At eight.'
          : over === 'late'
            ? 'The whole class has seen how fast you can run.'
            : `${Math.round(this.spare)} seconds to spare.`,
      ],
      stats: [
        { label: 'Shoulders met', value: String(this.bumps) },
        { label: 'Falls', value: String(this.falls) },
      ],
      stars: rollStars(this.roll, this.spare),
      best: this.noted && {
        isNew: this.noted.isNew,
        text: this.noted.best.text,
      },
      actions: [
        {
          id: 'again',
          label: over === 'absent' ? 'Try again' : 'Next class',
          key: 'Space',
        },
        { id: 'leave', label: 'Enough running', key: '2' },
      ],
    };
  }

  private goal(): string | undefined {
    switch (this.phase) {
      case 'run': {
        const { feet } = this;
        const at: Vec3 = [feet.x, feet.y, feet.z];
        if (this.wayToDoor() < CLOSING && this.leads(this.toDoor()))
          return this.closing >= 0 && !this.pushed
            ? 'The door is closing! Press Space to slide in'
            : `Into ${this.room.label}!`;
        for (const f of this.floors) {
          if (f.used) continue;
          const far = f.far(at);
          if (far < 4) return 'Wet floor: let go of Shift and walk';
          if (far < 11) return 'A wet floor ahead!';
        }
        return this.roll.calls > 0
          ? `They call you! Run to ${this.room.label}`
          : `Run to ${this.room.label} before your name is read`;
      }
      case 'slip':
        return this.tips < 0
          ? 'You tip to the left: press D'
          : 'You tip to the right: press A';
      case 'push':
        return 'The door is shut. You push it open...';
      case 'in':
        return this.t > 1.5
          ? `Press Space: "Present, ${this.title}!"`
          : undefined;
      default:
        return undefined;
    }
  }

  /** What a hand can do now: at the door, at a wet floor, and on the way. */
  private keys(): ClassroomHud['keys'] {
    const { feet, roll } = this;
    switch (this.phase) {
      case 'run': {
        const run = { key: 'W + Shift', label: 'run' };
        if (this.wayToDoor() < CLOSING && this.leads(this.toDoor()))
          return this.closing >= 0 && !this.pushed
            ? [{ key: 'Space', label: 'slide in' }, run]
            : [run];
        const at: Vec3 = [feet.x, feet.y, feet.z];
        const wet = this.floors.some((f) => !f.used && f.far(at) < 11);
        return [
          wet ? { key: 'Let go of Shift', label: 'walk, wet floor' } : run,
          { key: 'A D', label: 'dodge' },
          { key: 'E', label: '"Side please!"' },
          ...(roll.excused ? [] : [{ key: 'F', label: 'Zain asks for time' }]),
        ];
      }
      case 'slip':
        return [{ key: this.tips < 0 ? 'D' : 'A', label: 'keep your balance' }];
      case 'in':
        return this.t > 1.5
          ? [{ key: 'Space', label: `"Present, ${this.title}!"` }]
          : [];
      default:
        return [];
    }
  }

  hud() {
    const { phase, roll } = this;
    const live =
      phase === 'run' ||
      phase === 'slip' ||
      phase === 'fall' ||
      phase === 'push';
    const left = live ? secondsLeft(roll) : 0;
    const total = live ? Math.max(1, roll.mine * 2) : 1;
    const called = live && roll.calls > 0;
    const goal = this.goal();
    const classroom: ClassroomHud = {
      chips: live
        ? [
            { label: 'Room', value: this.room.label },
            { label: 'To go', value: `${Math.round(this.distance)} m` },
          ]
        : [],
      clock: live
        ? called
          ? {
              left: Math.max(0, graceLeft(roll)),
              total: 10,
              label: 'until "absent"!',
            }
          : { left, total, label: 'until your name' }
        : undefined,
      meters: [],
      captions: this.talk.shown,
      toast: this.talk.toast,
      card: this.card(),
      keys: this.keys(),
      state: [
        phase,
        this.room.id,
        live ? roll.read : 0,
        live ? roll.mine : 0,
        live ? roll.calls : 0,
        Math.round(this.distance),
      ].join('|'),
    };
    return {
      score: live ? `${Math.ceil(left)} s` : '',
      status: goal ?? this.room.label,
      help: 'Shift run · E side please · F excuse · Space slide · Esc menu',
      goal,
      classroom,
    };
  }

  result() {
    return this.outcome;
  }

  /** The people and things of one run. */
  private clear() {
    if (this.door?.state) this.door.state.forced = undefined;
    this.door = undefined;
    this.stage?.dispose();
    this.stage = this.teacher = undefined;
    this.passers?.dispose();
    this.passers = undefined;
    for (const f of this.floors) f.dispose();
    this.floors = [];
    (this.phone as RushPhone | undefined)?.dispose();
    npcCurtain.current = undefined;
  }

  dispose() {
    globalThis.document?.documentElement.classList.remove('playing-rush');
    this.steps?.stop();
    this.clear();
    this.papers.dispose();
    this.you.root.removeFromParent();
    this.players.dispose();
    for (const o of this.owned) o.dispose();
    for (const u of this.undo) u();
    const camera = this.ctx.camera as PerspectiveCamera;
    camera.fov = this.lens.fov;
    camera.near = this.lens.near;
    camera.updateProjectionMatrix();
    this.arrows?.removeFromParent();
  }
}

export const startAttendance = (ctx: MiniGameContext, mode: string): Session =>
  new AttendanceRush(ctx, mode);
export const game = { start: startAttendance };
