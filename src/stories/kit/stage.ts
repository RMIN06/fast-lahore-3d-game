import {
  AdditiveBlending,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
} from 'three';
import type { Object3D } from 'three';
import type {
  MiniGameContext,
  MiniGameHud,
  MiniGameResult,
  Session,
  StoryHud,
  Vec3,
} from '../../minigames/types';
import { yawTo } from '../../minigames/kit';
import { playSound } from '../../systems/audio-events';
import type { SoundId } from '../../systems/audio-events';
import type { Weather } from '../../systems/weather';
import { useMiniGameStore } from '../../state/minigame-store';
import { usePlayerStore } from '../../state/player-store';
import { Cast } from './cast';
import type { Actor } from './cast';
import { clearNear } from './ground';
import type { Spot } from './places';
import { StoryTime } from './time';

// A story is a script: a generator that says what happens, one step after the
// other. Every `yield` waits for the next frame and gives its length back.
//
//   function* script(s: Stage): Script {
//     yield* s.go(spot, 'Meet Hira at the library');
//     const i = yield* s.ask('Hira', 'Tea first?', ['Always', 'After the quiz']);
//     return { summary: i ? 'Disciplined.' : 'Warm.', score: {} };
//   }

/** Steps inside a story; may give a value back. */
export type Step<T = void> = Generator<void, T, number>;
export type Script = Step<MiniGameResult>;

const CHOICES = [
  'choice1',
  'choice2',
  'choice3',
  'choice4',
  'choice5',
  'choice6',
  'choice7',
  'choice8',
  'choice9',
] as const;
/** A key pressed this soon after a line appears was meant for the line before (s). */
const GUARD = 0.25;
/** Talk to somebody this near (m). */
const REACH = 2.7;
/** Farther than this, a story offers to skip the walk (m). */
const SKIP_FROM = 22;
const TOAST_S = 5;
/** The view follows a new speaker for at most this long (s). */
const TURN_S = 0.8;

/** A soft ring and a column of light over the place to go to. */
class Beacon {
  readonly group = new Group();
  private readonly ring = new Mesh(
    new RingGeometry(0.42, 0.58, 40).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({
      color: '#ffc978',
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      side: DoubleSide,
    }),
  );
  private readonly beam = new Mesh(
    new CylinderGeometry(0.5, 0.5, 14, 24, 1, true).translate(0, 7, 0),
    new MeshBasicMaterial({
      color: '#ffb95e',
      transparent: true,
      opacity: 0.1,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      fog: false,
    }),
  );
  constructor() {
    this.group.name = 'npc:story-beacon';
    this.group.add(this.ring, this.beam);
    this.group.visible = false;
  }
  at(p: Vec3 | undefined, time: number, near: number) {
    this.group.visible = p !== undefined;
    if (!p) return;
    this.group.position.set(p[0], p[1] + 0.05, p[2]);
    const s = 1 + 0.12 * Math.sin(time * 2.6);
    this.ring.scale.set(s, 1, s);
    // The light fades close by, where it would only be in the way.
    this.beam.material.opacity = 0.11 * Math.min(1, Math.max(0, near - 3) / 8);
  }
  dispose() {
    this.group.removeFromParent();
    for (const m of [this.ring, this.beam]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}

export class Stage {
  readonly cast: Cast;
  readonly time = new StoryTime();
  /** Everything a story draws. */
  readonly group = new Group();
  /** Seconds since the start. */
  clock = 0;
  kicker = '';
  goal = '';
  meters?: StoryHud['meters'] | undefined;
  notes?: StoryHud['notes'] | undefined;
  table?: StoryHud['table'] | undefined;
  private talk?: StoryHud['talk'] | undefined;
  private toasted?: { id: number; text: string; until: number } | undefined;
  private veil?: StoryHud['veil'] | undefined;
  private prompts: [string, string][] = [];
  private target?: Vec3 | undefined;
  private guest?: Session | undefined;
  private lines = 0;
  private asked = 0;
  private readonly beacon?: Beacon;
  private readonly after: (() => void)[] = [];
  private readonly frame = new Set<(dt: number) => void>();
  /** The camera belongs to the story while this is set. */
  camera?: (() => void) | undefined;
  /** The player stands still (looking at a screen, posing). */
  still = false;
  /** What the player has reached so far, for the table of friends. */
  count = () => 0;

  constructor(
    readonly ctx: MiniGameContext,
    /** Tests run without a screen. */
    readonly drawn: boolean,
  ) {
    this.cast = new Cast(drawn);
    this.group.name = 'story';
    ctx.scene.add(this.group);
    this.group.add(this.cast.group);
    if (drawn) {
      this.beacon = new Beacon();
      this.group.add(this.beacon.group);
    }
  }

  get feet(): Vec3 {
    return this.ctx.player.feet();
  }
  random = () => this.ctx.random();
  /** `what`: named things are the same for friends, whatever each has done before. */
  private luck = (what?: string) =>
    (what ? this.ctx.luck?.(what) : undefined) ?? this.ctx.random;
  pick = <T>(list: readonly T[], what?: string): T =>
    list[Math.floor(this.luck(what)() * list.length)]!;
  shuffle = <T>(list: readonly T[], what?: string): T[] => {
    const random = this.luck(what);
    const out = [...list];
    for (let i = out.length - 1; i > 0; i -= 1) {
      const k = Math.floor(random() * (i + 1));
      [out[i], out[k]] = [out[k]!, out[i]!];
    }
    return out;
  };

  /** Runs once when the story ends, however it ends. */
  onEnd(fn: () => void): void {
    this.after.push(fn);
  }
  /** Runs every frame until the returned function is called. */
  each(fn: (dt: number) => void): () => void {
    this.frame.add(fn);
    return () => void this.frame.delete(fn);
  }
  sound(id: SoundId, strength?: number, at?: Vec3): void {
    playSound(id, { strength, at });
  }
  toast(text: string): void {
    this.toasted = { id: ++this.lines, text, until: this.clock + TOAST_S };
    playSound('notice', { strength: 0.4 });
  }
  /** Marks a place on the ground. */
  mark(at: Vec3 | undefined): void {
    this.target = at;
  }
  /** The marked place, for the arrow and for tests. */
  get aim(): Vec3 | undefined {
    return this.target;
  }
  prompt(key: string, does: string): void {
    this.prompts.push([key, does]);
  }

  distance(p: Vec3): number {
    const f = this.feet;
    // Another floor is not near.
    return Math.hypot(p[0] - f[0], (p[1] - f[1]) * 2, p[2] - f[2]);
  }

  /** Put the player down, looking at something. */
  put(at: Vec3, look?: Vec3): void {
    const free = clearNear(at, { to: 5, open: false }) ?? at;
    this.ctx.player.teleport(free);
    if (look) this.ctx.player.setYaw(yawTo(free, look));
  }

  // ---- Steps ----

  *wait(seconds: number): Step {
    let left = seconds;
    while (left > 0) left -= yield;
  }

  /** Another small game inside the story: plays it to its end. */
  *play(game: Session): Step<MiniGameResult> {
    this.guest = game;
    try {
      let result = game.result();
      while (!result) {
        game.update(yield);
        result = game.result();
      }
      return result;
    } finally {
      this.guest = undefined;
      game.dispose();
    }
  }

  /** Sit on a seat and look around from there; the returned function stands up. */
  sit(spot: Spot): () => void {
    const { ctx } = this;
    const player = usePlayerStore.getState();
    const { mode } = player;
    player.setMode('first');
    ctx.player.teleport(spot.position);
    ctx.player.setYaw(spot.yaw);
    this.still = true;
    this.camera = () => {
      const [x, y, z] = spot.position;
      ctx.camera.position.set(x, y + 1.2, z);
      ctx.camera.rotation.set(ctx.player.pitch(), ctx.player.yaw(), 0, 'YXZ');
    };
    let up = false;
    const stand = () => {
      if (up) return;
      up = true;
      this.camera = undefined;
      this.still = false;
      usePlayerStore.getState().setMode(mode);
      this.put(spot.position);
      ctx.player.setYaw(spot.yaw);
    };
    this.onEnd(stand);
    return stand;
  }

  /** True once when a key or click of "go on" came. */
  private onward(): boolean {
    const { input } = this.ctx;
    let hit = false;
    for (const a of ['choice1', 'interact', 'primary'] as const)
      if (input.consume(a)) hit = true;
    return hit;
  }

  private show(talk: Omit<NonNullable<StoryHud['talk']>, 'id'>): void {
    this.talk = { id: ++this.lines, ...talk };
    this.asked = this.clock;
    for (const c of CHOICES) this.ctx.input.consume(c);
    this.ctx.input.consume('interact');
    this.ctx.input.consume('primary');
  }

  private voice(speaker: string | Actor): {
    speaker: string;
    about?: string;
    actor?: Actor;
  } {
    if (typeof speaker === 'string') {
      const actor = this.cast.actors.find((a) => a.info.name === speaker);
      return actor ? this.voice(actor) : { speaker };
    }
    return {
      speaker: speaker.info.name,
      ...(speaker.info.about ? { about: speaker.info.about } : {}),
      actor: speaker,
    };
  }

  /** One line; goes on with 1, E or a click. */
  *say(speaker: string | Actor, text: string): Step {
    yield* this.line(speaker, text, []);
  }

  /** A line with answers; gives the number of the chosen one (0 first). */
  *ask(
    speaker: string | Actor,
    text: string,
    options: readonly string[],
    more: { picture?: HTMLCanvasElement; mono?: boolean } = {},
  ): Step<number> {
    return yield* this.line(speaker, text, options, more);
  }

  private *line(
    who: string | Actor,
    text: string,
    options: readonly string[],
    more: { picture?: HTMLCanvasElement; mono?: boolean } = {},
  ): Step<number> {
    const { speaker, about, actor } = this.voice(who);
    this.show({
      speaker,
      ...(about ? { about } : {}),
      text,
      options: [...options],
      ...more,
    });
    this.sound('talk-next', 0.35);
    const before = actor?.activity;
    if (actor) {
      actor.activity = 'talk';
      if (!actor.sitting && !actor.walking) actor.face = this.feet;
    }
    let answer = -1;
    let turning = TURN_S;
    while (answer < 0) {
      const dt = yield;
      if (actor && turning > 0) turning = this.turnTo(actor, dt, turning - dt);
      if (this.clock - this.asked < GUARD) {
        this.onward();
        continue;
      }
      if (!options.length) {
        if (this.onward()) answer = 0;
      } else
        for (let i = 0; i < options.length; i += 1)
          if (this.ctx.input.consume(CHOICES[i]!)) answer = i;
    }
    if (actor) actor.activity = before ?? 'none';
    this.talk = undefined;
    return answer;
  }

  /** Turn the player's view to a speaker outside of it; gives the time left. */
  private turnTo(actor: Actor, dt: number, left: number): number {
    if (this.camera || actor.hidden) return 0;
    const f = this.feet;
    const dx = actor.position[0] - f[0],
      dz = actor.position[2] - f[2];
    const far = Math.hypot(dx, dz);
    if (far < 0.4 || far > 9) return 0;
    const yaw = this.ctx.player.yaw();
    const off = Math.atan2(-dx, -dz) - yaw;
    const turn = Math.atan2(Math.sin(off), Math.cos(off));
    // Whoever is in view already may stay at the side of it.
    if (left > TURN_S - 0.05 && Math.abs(turn) < 0.5) return 0;
    this.ctx.player.setYaw(yaw + turn * Math.min(1, dt * 7));
    return Math.abs(turn) < 0.04 ? 0 : left;
  }

  /** Shows a talk panel that the script itself changes and closes. */
  panel(talk: Omit<NonNullable<StoryHud['talk']>, 'id'>): void {
    this.show(talk);
  }
  closePanel(): void {
    this.talk = undefined;
  }
  /** The number key pressed in this frame (0 first), or −1. */
  key(count: number): number {
    let hit = -1;
    for (let i = 0; i < count; i += 1)
      if (this.ctx.input.consume(CHOICES[i]!)) hit = i;
    return hit;
  }

  /** Several lines of [speaker, text]. */
  *lines_(lines: readonly (readonly [string, string])[]): Step {
    for (const [who, text] of lines) yield* this.say(who, text);
  }

  /** Walk to a place; far ones may be skipped with 1. */
  *go(
    to: Spot | { position: Vec3; label: string },
    goal: string,
    { near = 3, there }: { near?: number; there?: () => boolean } = {},
  ): Step {
    this.goal = goal;
    this.mark(to.position);
    this.key(1);
    while (this.distance(to.position) > near && !there?.()) {
      if (this.distance(to.position) > SKIP_FROM) {
        this.prompt('1', 'Skip the walk');
        if (this.key(1) === 0) {
          yield* this.dark(() => {
            // Somebody sits on a seat: stand before it, not behind.
            const free =
              'sit' in to && to.sit
                ? this.before(to)
                : (clearNear(to.position, { from: 1.2, to: 5 }) ?? to.position);
            this.put(free, to.position);
          });
          break;
        }
      }
      yield;
    }
    this.mark(undefined);
  }

  /** Wait until the player talks to one of these people; gives who. */
  *meet(ids: readonly string[], goal?: string): Step<Actor> {
    if (goal !== undefined) this.goal = goal;
    this.ctx.input.consume('interact');
    const people = ids.map((id) => this.cast.get(id)!);
    for (const p of people) p.calls = true;
    if (people.length === 1) this.mark(people[0]!.position);
    for (;;) {
      const p = this.facing(people);
      if (p) {
        this.prompt('E', `Talk to ${p.info.name}`);
        if (this.ctx.input.consume('interact')) {
          for (const q of people) q.calls = false;
          this.mark(undefined);
          return p;
        }
      } else if (
        people.length === 1 &&
        this.distance(people[0]!.position) > SKIP_FROM
      ) {
        this.prompt('1', 'Skip the walk');
        if (this.key(1) === 0) {
          const at = people[0]!;
          yield* this.dark(() => this.put(this.before(at), at.position));
        }
      }
      yield;
    }
  }

  /** A free place in front of somebody, or beside them if there is none. */
  private before({ position, yaw }: { position: Vec3; yaw: number }): Vec3 {
    for (let turn = 0; turn < 8; turn += 1) {
      const a = yaw + (turn % 2 ? 1 : -1) * Math.ceil(turn / 2) * 0.35;
      for (const r of [1.9, 2.3, 1.5, 2.8]) {
        const p: Vec3 = [
          position[0] - Math.sin(a) * r,
          position[1],
          position[2] - Math.cos(a) * r,
        ];
        const free = clearNear(p, { to: 0 });
        if (free) return free;
      }
    }
    return clearNear(position, { from: 1.5, to: 5, facing: yaw }) ?? position;
  }

  /** The person in front of the player and near enough to talk to. */
  facing(people: readonly Actor[]): Actor | undefined {
    const f = this.feet,
      yaw = this.ctx.player.yaw();
    let best: Actor | undefined,
      least = Infinity;
    for (const a of people) {
      if (a.hidden || Math.abs(a.position[1] - f[1]) > 1.5) continue;
      const dx = a.position[0] - f[0],
        dz = a.position[2] - f[2];
      const d = Math.hypot(dx, dz);
      if (d > REACH) continue;
      const off = Math.atan2(-dx, -dz) - yaw;
      const turn = Math.abs(Math.atan2(Math.sin(off), Math.cos(off)));
      if (turn > 1.1 && d > 0.9) continue;
      const score = d + turn;
      if (score < least) [best, least] = [a, score];
    }
    return best;
  }

  /** Dark for a moment while things change places. */
  *dark(change: () => void): Step {
    this.veil = { title: '', text: '', open: true };
    yield* this.wait(0.45);
    change();
    yield* this.wait(0.35);
    this.veil = { title: '', text: '', open: false };
    yield* this.wait(0.3);
    this.veil = undefined;
  }

  /** The light of a camera, gone at once. */
  *flash(): Step {
    this.veil = { title: '', text: '', open: true, flash: true };
    yield* this.wait(0.2);
    this.veil = { title: '', text: '', open: false, flash: true };
    yield* this.wait(0.5);
    this.veil = undefined;
  }

  /**
   * A card between two scenes; `change` happens behind it, and `settled` a
   * moment later, when the people of the campus stand where the new hour puts
   * them.
   */
  *chapter(
    title: string,
    text: string,
    change?: () => void,
    settled?: () => void,
  ): Step {
    this.goal = '';
    this.veil = { title, text, open: true };
    yield* this.wait(0.7);
    change?.();
    if (settled) {
      yield* this.wait(0.4);
      settled();
    }
    this.onward();
    const from = this.clock;
    // Long enough to read; a key goes on sooner.
    const enough = 1.6 + text.length * 0.035;
    while (this.clock - from < enough) {
      yield;
      if (this.clock - from > 0.8 && this.onward()) break;
    }
    this.veil = { title, text, open: false };
    yield* this.wait(0.5);
    this.veil = undefined;
  }

  /** The hour (weekday 0 Monday, minutes) and weather of the scene. */
  at(day: number, minutes: number, weather?: Weather): void {
    this.time.hold(day, minutes, weather);
  }

  // ---- The session's side ----

  update(dt: number): void {
    this.clock += dt;
    this.time.tick(dt);
    for (const fn of this.frame) fn(dt);
    const feet = this.feet;
    this.cast.update(dt, feet);
    this.beacon?.at(
      this.target,
      this.clock,
      this.target ? this.distance(this.target) : 0,
    );
    if (this.toasted && this.clock > this.toasted.until)
      this.toasted = undefined;
    this.camera?.();
  }
  /** Prompts are offered anew in every frame. */
  nextFrame(): void {
    this.prompts = [];
  }

  hud(): StoryHud {
    const guest = this.guest?.hud();
    const out: StoryHud = {
      kicker: this.kicker,
      goal: guest ? `${guest.score}: ${guest.status}` : this.goal,
      prompts: this.talk ? [] : [...this.prompts],
    };
    if (this.target && !this.talk) {
      const f = this.feet;
      const dx = this.target[0] - f[0],
        dz = this.target[2] - f[2];
      out.way = {
        metres: Math.round(Math.hypot(dx, dz)),
        turn: this.ctx.player.yaw() - Math.atan2(-dx, -dz),
      };
    }
    if (this.meters) out.meters = this.meters;
    if (this.notes) out.notes = this.notes;
    if (this.table) out.table = this.table;
    if (this.talk) out.talk = this.talk;
    if (this.toasted)
      out.toast = { id: this.toasted.id, text: this.toasted.text };
    if (this.veil) out.veil = this.veil;
    return out;
  }

  /** Objects a story adds itself. */
  add<T extends Object3D>(object: T): T {
    this.group.add(object);
    return object;
  }

  dispose(): void {
    // One that fails must not keep the clock, the cast and the rest from
    // being put back.
    for (const fn of this.after.splice(0).reverse())
      try {
        fn();
      } catch (error) {
        console.error(error);
      }
    this.frame.clear();
    this.camera = undefined;
    this.beacon?.dispose();
    this.cast.dispose();
    this.time.release();
    this.group.removeFromParent();
  }
}

export class StorySession implements Session {
  readonly stage: Stage;
  private readonly script: Script;
  private done?: MiniGameResult;

  constructor(
    ctx: MiniGameContext,
    script: (stage: Stage) => Script,
    drawn = typeof document !== 'undefined',
  ) {
    this.stage = new Stage(ctx, drawn);
    try {
      this.script = script(this.stage);
      this.script.next(); // up to the first wait
    } catch (error) {
      this.stage.dispose();
      throw error;
    }
  }

  get ownsCamera() {
    return this.stage.camera !== undefined;
  }
  get freeMovement() {
    return !this.stage.still;
  }
  /** The player rig reads both from the store. */
  private share() {
    const { active } = useMiniGameStore.getState();
    if (
      active &&
      (active.ownsCamera !== this.ownsCamera ||
        active.freeMovement !== this.freeMovement)
    )
      useMiniGameStore.setState({
        active: {
          ...active,
          ownsCamera: this.ownsCamera,
          freeMovement: this.freeMovement,
        },
      });
  }

  update(dt: number): void {
    if (this.done) return;
    this.stage.nextFrame();
    const step = this.script.next(dt);
    this.stage.update(dt);
    this.share();
    if (step.done) this.done = step.value;
  }

  hud(): MiniGameHud {
    const story = this.stage.hud();
    return {
      score: story.goal,
      status: story.kicker,
      help: 'Esc leaves the story',
      story,
    };
  }

  result(): MiniGameResult | undefined {
    return this.done;
  }
  dispose(): void {
    this.stage.dispose();
  }
}
