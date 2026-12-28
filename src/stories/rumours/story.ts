import { Vector3 } from 'three';
import type { Mesh } from 'three';
import { yawTo } from '../../minigames/kit';
import type { MiniGameResult, Vec3 } from '../../minigames/types';
import {
  bearing,
  pointAlong,
  progressOn,
  wayLength,
} from '../../minigames/world/routes';
import {
  CALL_FOR_IT,
  HANDS_ON_HEAD,
  LEAP,
  OUT_OF_BREATH,
} from '../../minigames/sports/motion-futsal';
import { DISMAY, EASY } from '../../minigames/sports/motion';
import {
  CLAP,
  EXPLAIN,
  GIGGLE,
  NOD,
  POINT,
  SHAKE,
  whisper,
} from '../../minigames/classroom/poses';
import { clearFx, lookTo } from '../../fx/screen';
import { fxLoop, fxPlay, fxWant } from '../../fx/sound';
import type { FxLoop } from '../../fx/sound';
import { dcNotice, reward } from '../../state/conduct-store';
import { npcCurtain, walkMap } from '../../state/npc-store';
import { usePlayerStore } from '../../state/player-store';
import { readKept, writeKept } from '../../systems/keep';
import { FAIR } from '../../systems/weather';
import { loadedCampus } from '../../world/campus';
import { isClear, openPlace } from '../kit/ground';
import { capture, polaroid } from '../kit/photo';
import type { Script, Stage, Step } from '../kit/stage';
import type { StoryStart } from '../defs';
import { Clouds, Drops } from '../live/fx3d';
import { LiveSession } from '../live/session';
import type { Live } from '../live/session';
import { ownBody, Troupe } from '../live/troupe';
import type { Person } from '../live/troupe';
import { rumourData } from './data';
import type { Rumour } from './data';
import { noticeBoard } from './props';
import { START, TAP } from './poses';
import { Case, choose } from './rules';
import { makeSet } from './sets';
import type { Kit, RumourSet } from './sets/base';
import { Mist, Whisper } from './thread';
import { z } from 'zod';

// "Catch the whisper": a rumour runs from ear to ear as a thread of light. The
// player runs after it, sees every telling acted out around them, walks through
// the scene while it stands still and points at the one thing that was added.
// At the end stands the one who began it, and runs.

/** A quiet forenoon with people about. */
const DAY = 1,
  HOUR = 10 * 60 + 40;
const OPEN = 7;
const PACE = {
  chase: { walk: 2.6, sprint: 6.7 },
  look: { walk: 2.3, sprint: 4.2 },
};
/** The whisper: usual speed, tired speed after two ears, and how it waits (m/s, m). */
const RUN = 5.5,
  TIRED = 4.7,
  EAR_S = 2.1,
  GRAB = 2.3;
/** How far the runner is away when the last run begins (m). */
const LEAD = 10;
/** After so long the runner has no breath left (s). */
const BREATH_S = 40;

const last = z.string();
const v = new Vector3(),
  u = new Vector3();
const vec = (p: Vector3): Vec3 => [p.x, p.y, p.z];

let found: Vec3[] | undefined;
/** The open places of the story, from the areas of the campus; looked up once. */
export function sites(): Vec3[] {
  if (found) return found;
  const { campus } = loadedCampus;
  found = rumourData.places.map(({ area, at }) => {
    const a = campus.areas.find((x) => x.id.endsWith(area));
    if (!a?.polygon) throw new Error(`There is no area "${area}"`);
    const xs = a.polygon.map((p) => p[0]),
      zs = a.polygon.map((p) => p[1]);
    const x = Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * at[0],
      y = Math.min(...zs) + (Math.max(...zs) - Math.min(...zs)) * at[1];
    const free = openPlace([x, 0, y], OPEN, 30) ?? openPlace([x, 0, y], 5, 40);
    if (!free) throw new Error(`No open ground in "${area}"`);
    return free;
  });
  return found;
}
const route = (from: Vec3, to: Vec3): Vec3[] =>
  walkMap.route?.(from, to) ?? [from, to];

/** The story that runs, for looking into it during development and tests. */
export const now: { it: Whisperer | undefined } = { it: undefined };

class Whisperer {
  readonly troupe: Troupe;
  readonly you: Person;
  readonly case_: Case;
  readonly set: RumourSet;
  readonly kit: Kit;
  readonly places = sites();
  private readonly mist: Mist | undefined;
  private readonly thread: Whisper | undefined;
  private readonly clouds: Clouds | undefined;
  private readonly drops: Drops | undefined;
  private board: Mesh | undefined;
  frozen = false;
  /** The one who began it runs away. */
  running = false;
  /** Where the whisper flies now. */
  readonly whisperAt = new Vector3();
  /** Photo of the telling before. */
  private photo: HTMLCanvasElement | undefined;
  private noise: FxLoop | undefined;
  private readonly bodies: ReturnType<
    Stage['ctx']['world']['createRigidBody']
  >[] = [];
  private curtain: Vec3 | undefined;

  constructor(
    readonly s: Stage,
    readonly live: Live,
    readonly rumour: Rumour,
  ) {
    const { drawn } = s;
    fxWant('rumours', 'laughs', 'farewell');
    this.case_ = new Case(rumour);
    this.troupe = new Troupe(drawn);
    s.add(this.troupe.group);
    for (const c of rumourData.cast) this.troupe.add({ ...c });
    this.you = this.troupe.addYou();
    this.you.hidden = true;
    if (drawn) {
      this.clouds = new Clouds(s.group, s.random);
      this.drops = new Drops(s.group, s.random);
      this.mist = new Mist(s.group);
      this.thread = new Whisper(s.group, s.random, rumour.words);
    }
    this.kit = {
      at: new Vector3(...this.places[0]!),
      people: this.players(0),
      clouds: this.clouds,
      drops: this.drops,
      random: s.random,
    };
    this.set = makeSet(rumour.id, this.kit);
    s.add(this.set.group);
    if (drawn) {
      const g = noticeBoard(this.set.shop);
      this.board = g as unknown as Mesh;
      s.add(g);
      g.visible = false;
    }
    const mine = (at: readonly [number, number, number]) =>
      this.curtain !== undefined &&
      Math.hypot(at[0] - this.curtain[0], at[2] - this.curtain[2]) < 17;
    const before = npcCurtain.current;
    npcCurtain.current = mine;
    s.each((dt) => this.frame(dt));
    s.onEnd(() => {
      if (npcCurtain.current === mine) npcCurtain.current = before;
      this.walls([]);
      this.noise?.stop(0.2);
      this.set.dispose();
      this.troupe.dispose();
      this.mist?.dispose();
      this.thread?.dispose();
      this.clouds?.dispose();
      this.drops?.dispose();
      clearFx();
    });
  }

  private get high(): number {
    return this.s.ctx.renderer?.domElement.height ?? 720;
  }
  person = (id: string): Person => this.troupe.get(id);

  private frame(dt: number): void {
    const { s } = this;
    const { player } = s.ctx;
    if (!this.frozen) {
      this.troupe.update(dt, s.feet, player.yaw());
      this.clouds?.update(dt, this.high);
      this.drops?.update(dt);
    } else
      // Only those outside of the picture breathe on.
      for (const p of this.troupe.people)
        if (!this.kit.people.includes(p)) p.update(dt);
    this.mist?.update(dt);
    this.thread?.update(dt, s.ctx.camera, this.high);
    if (this.noise && this.thread)
      this.noise.set({
        gain: this.thread.glow,
        at: vec(this.thread.head),
        ref: 5,
      });
  }
  /** Who acts at a level: the main person, then four who neither tell it nor are needed elsewhere. */
  private players(level: number): Person[] {
    const { rumour } = this;
    const teller = rumour.tellings[level - 1]?.who;
    const first =
      level === 0 ? [rumour.witness] : level === 3 ? [rumour.starter] : [];
    const rest = rumourData.cast
      .map((c) => c.id)
      .filter(
        (id) => id !== rumour.main && id !== teller && !first.includes(id),
      );
    const four = [...first, ...this.s.shuffle(rest)].slice(0, 4);
    return [rumour.main, ...four].map(this.person);
  }
  private laugh(p: Person, gain = 0.8): void {
    fxPlay(p.body === 'female' ? 'fx-laughs-woman' : 'fx-laughs-man', {
      at: [p.at.x, p.head, p.at.z],
      gain,
      rate: 0.93 + this.s.random() * 0.14,
    });
  }
  /** Solid middles of the big things, so that nobody walks through a car of pastry. */
  private walls(
    list: readonly (readonly [number, number, number, number?])[],
  ): void {
    const { world, R } = this.s.ctx;
    for (const b of this.bodies.splice(0)) world.removeRigidBody(b);
    const { at } = this.kit;
    for (const [x, zz, r, h = 2.4] of list) {
      const b = world.createRigidBody(
        R.RigidBodyDesc.fixed().setTranslation(
          at.x + x,
          at.y + h / 2,
          at.z + zz,
        ),
      );
      world.createCollider(R.ColliderDesc.cylinder(h / 2, r), b);
      this.bodies.push(b);
    }
  }

  // ---- the whole story ----

  /** `skip`: begin with this telling, 4 with the run after the starter (for looking at one scene). */
  *play(skip = 0): Script {
    const { s, live, rumour, case_ } = this;
    s.at(DAY, HOUR, FAIR);
    const first = this.places[0]!;
    this.scene(0, first);
    this.curtain = first;
    s.put([first[0], first[1], first[2] + 5.4], first);
    s.still = true;
    // Behind the start card: once round the scene of the truth.
    let turn = -0.35;
    live.card = (dt) => {
      turn += dt * 0.07;
      this.frame(dt);
      s.time.tick(dt);
    };
    live.film((eye, target) => {
      eye.set(
        first[0] + Math.sin(turn) * 4.6,
        first[1] + 1.6,
        first[2] + Math.cos(turn) * 4.6,
      );
      target.set(first[0], first[1] + 0.85, first[2]);
    });
    yield;
    live.card = undefined;

    if (!skip) yield* this.truth();
    while (case_.level < skip - 1 && !case_.over) case_.next();
    let from = this.places[case_.level]!;
    while (!case_.over) {
      const level = case_.level + 1;
      const to = this.places[level]!;
      if (level !== skip) yield* this.chase(from, to, level);
      case_.next();
      yield* this.tale(level, to);
      yield* this.accuse(level);
      from = to;
    }
    if (skip > 3) this.scene(3, this.places[3]!);
    yield* this.starter(this.places[2]!);
    return this.end(rumour);
  }

  private scene(level: number, at: Vec3): void {
    this.kit.at.set(...at);
    this.kit.people = this.players(level);
    for (const p of this.troupe.people) p.hidden = !this.kit.people.includes(p);
    this.set.begin(level, this.case_.shown(level));
    this.set.group.visible = true;
    this.mist?.mesh.position.set(...at);
  }
  /** Camera in the scene, in the measures of the stage. */
  private shoot(glide = 0): void {
    const { at } = this.kit;
    this.live.film((eye, target) => {
      this.set.shot(
        Math.min(this.set.time, this.set.long(this.set.level)),
        eye,
        target,
      );
      eye.add(at);
      target.add(at);
    }, glide);
  }
  /** Runs the scene and reads its lines over it. */
  private *run(level: number, who: string, lines: readonly string[]): Step {
    const { set, live } = this;
    const long = set.long(level);
    let said = 0;
    while (set.time < long) {
      const at = 0.35 + (said * (long - 0.8)) / lines.length;
      if (said < lines.length && set.time >= at) {
        live.say(who, lines[said]!, (long - 0.8) / lines.length - 0.1);
        said += 1;
      }
      set.step(yield);
    }
    live.hush();
  }

  private *truth(): Step {
    const { live, rumour, set, s } = this;
    live.goal = 'Look closely: this is what really happened.';
    live.chapter(rumour.truth.when, rumour.title);
    this.shoot(1.1);
    yield* this.run(0, 'You see', rumour.truth.lines);
    yield* this.snap('What really happened');
    set.hush();
    // The first ear.
    const witness = this.person(rumour.witness);
    const ear =
      this.kit.people.find(
        (p) => p !== witness && p.body === witness.body && p.id !== rumour.main,
      ) ??
      this.troupe.people.find(
        (p) =>
          p !== witness &&
          p.body === witness.body &&
          p !== this.you &&
          p.id !== rumour.main,
      )!;
    const { at } = this.kit;
    ear.hidden = witness.hidden = false;
    ear.put(at.x + 2.72, at.z + 2.6, Math.PI * 0.86);
    witness.put(at.x + 2.05, at.z + 2.6, -Math.PI / 2 - 0.25);
    live.film((eye, target) => {
      eye.set(at.x + 2.0, at.y + 1.62, at.z + 4.7);
      target.set(at.x + 2.4, at.y + 1.5, at.z + 2.6);
    });
    yield* s.wait(0.35);
    witness.play(whisper(1));
    fxPlay('fx-rumours-psst', { at: vec(witness.at) });
    this.thread?.start(witness.faceNow(v, 0.16));
    this.noise ??= s.drawn
      ? fxLoop('fx-rumours-thread', { gain: 0 })
      : undefined;
    const talk = live.says(witness.name, rumour.truth.whisper, 0.3);
    let t = 0;
    for (let r = talk.next(); !r.done; r = talk.next(yield)) {
      t += 1 / 60;
      if (this.thread)
        ear.faceNow(this.thread.head, 0.17).y += Math.sin(t * 9) * 0.03;
    }
    ear.play(HANDS_ON_HEAD);
    fxPlay('fx-laughs-gasp', { at: vec(ear.at), gain: 0.8 });
    live.big('It is out!', 'bad');
    yield* s.wait(0.7);
  }

  /** A photo of what is on the screen now, to compare with later. */
  private *snap(label: string): Step {
    const { s, live } = this;
    live.photo = undefined;
    const canvas = yield* capture(s, 480, 300);
    if (canvas) this.photo = polaroid(canvas, label);
    if (this.photo) live.photo = { canvas: this.photo, label: '', large: true };
    s.sound('shutter', 0.7);
    lookTo({ white: 0.8 }, 0);
    lookTo({ white: 0 }, 0.35);
    yield* s.wait(this.photo ? 1.1 : 0.2);
    live.photo = undefined;
  }

  // ---- the chase ----

  private *chase(from: Vec3, to: Vec3, level: number): Step {
    const { s, live, rumour, case_ } = this;
    const { player, input } = s.ctx;
    this.rest();
    const teller = this.person(rumour.tellings[level - 1]!.who);
    const path = route(from, to);
    const long = wayLength(path);
    // Three pairs along the way; the first of each is the next ear.
    const others = s.shuffle(
      this.troupe.people.filter(
        (p) => p !== this.you && p !== teller && p.id !== rumour.main,
      ),
    );
    const ears = [0.3, 0.55, 0.8].map((share, i) => {
      const { at, yaw } = pointAlong(path, long * share);
      const side = i % 2 ? 1 : -1;
      const put = (p: Person, out: number, ahead: number) => {
        let x = at[0] + Math.cos(yaw) * out * side - Math.sin(yaw) * ahead,
          y = at[2] - Math.sin(yaw) * out * side - Math.cos(yaw) * ahead;
        if (!isClear([x, at[1], y], 0.3))
          [x, y] = [
            at[0] - Math.sin(yaw) * ahead,
            at[2] - Math.cos(yaw) * ahead,
          ];
        p.put(x, y, yaw + Math.PI);
        p.hidden = false;
        return p;
      };
      const a = put(others[i * 2]!, 0.8, 0),
        b = put(others[i * 2 + 1]!, 1.5, 0.9);
      a.see(b);
      b.see(a);
      return { person: a, friend: b, at: long * share, done: false };
    });
    for (const p of this.troupe.people)
      if (p !== this.you && p !== teller && !others.slice(0, 6).includes(p))
        p.hidden = true;
    teller.hidden = true;
    if (this.board) {
      this.board.position.set(to[0] + 2.2, to[1], to[2] + 1.5);
      this.board.rotation.y = 0.2;
      this.board.visible = true;
    }
    this.set.group.visible = false;
    if (this.mist) this.mist.want = 0;
    this.curtain = to;
    lookTo({ grey: 0, edges: 0 }, 0.5);

    s.still = false;
    s.camera = undefined;
    live.pace = PACE.chase;
    const begin = pointAlong(path, 3.2);
    player.setYaw(yawTo(s.feet, begin.at));
    if (this.thread) this.thread.heat = level;
    for (const a of ['interact', 'primary'] as const) input.consume(a);

    let d = 1.5,
      rest = 0.6,
      heard = 0,
      t = 0,
      almost = 0,
      caught = false;
    const head = this.whisperAt;
    live.big('Run!', 'plain');
    // It cannot be had before two have heard it: the key for it comes then.
    live.keys = [
      ['W + Shift', 'Run'],
      ['Mouse', 'Steer'],
    ];
    while (d < long && !caught) {
      const dt = yield;
      t += dt;
      const feet = s.feet;
      const me = progressOn(path, feet[0], feet[2]).along;
      const gap = d - me;
      const next = ears.find((e) => !e.done);
      let bx: number, by: number, bz: number;
      if (next && d >= next.at - 0.01) {
        // Round and round an ear, until it is told.
        rest += dt;
        const p = next.person;
        p.faceNow(v, 0);
        const a = rest * 5.4;
        bx = v.x + Math.sin(a) * 0.34;
        bz = v.z + Math.cos(a) * 0.34;
        by = v.y + Math.sin(rest * 3) * 0.12;
        if (rest - dt <= 0) {
          fxPlay('fx-rumours-psst', { at: vec(p.at), vital: true });
          p.play(whisper(1));
          next.friend.see(p);
          this.thread?.word(v, 1.1);
        }
        if (rest > EAR_S && (gap < 17 || rest > 9)) {
          next.done = true;
          heard += 1;
          if (heard === 2)
            live.keys = [
              ['W + Shift', 'Run'],
              ['E or click', 'Grab it'],
            ];
          rest = 0;
          p.play(s.pick([HANDS_ON_HEAD, GIGGLE, POINT]));
          next.friend.play(GIGGLE);
          fxPlay('fx-laughs-gasp', { at: vec(p.at) });
          this.laugh(next.friend, 0.7);
          live.say(p.name, s.pick(rumour.words), 1.4);
        }
      } else {
        rest = -1e-6;
        const tired = heard >= 2;
        let speed = tired ? TIRED : RUN;
        if (gap > 12) speed *= Math.max(0.2, 1 - (gap - 12) / 9);
        // It must not be had before it has been told twice.
        if (!tired && gap < 3.5) speed = 7.4;
        if (almost > 0) speed = 9;
        d += speed * dt;
        const { at, yaw } = pointAlong(path, d);
        const wave = Math.sin(t * 2.3) * 0.5;
        bx = at[0] + Math.cos(yaw) * wave;
        bz = at[2] - Math.sin(yaw) * wave;
        by = at[1] + 1.45 + Math.sin(t * 3.7) * 0.28;
      }
      almost = Math.max(0, almost - dt);
      if (t < dt * 1.5) head.set(bx, by, bz);
      head.lerp(v.set(bx, by, bz), Math.min(1, dt * 9));
      this.thread?.head.copy(head);

      const near = Math.hypot(head.x - feet[0], head.z - feet[2]);
      let grab = input.consume('interact');
      if (input.consume('primary')) grab = true;
      if (heard >= 2 && (near < 1.05 || (grab && near < GRAB))) caught = true;
      else if (near < 1.7 && almost <= 0 && heard < 2 && t > 2) {
        almost = 0.7;
        live.big('Almost!', 'plain');
        fxPlay('fx-rumours-psst', { at: vec(head) });
        this.thread?.burst(head, 14, 2);
      } else if (grab) fxPlay('fx-farewell-throw', { gain: 0.4 });
      live.goal =
        near > 22
          ? 'Run after the whisper: follow the arrow!'
          : heard >= 2
            ? 'It is getting tired. Catch it now!'
            : 'Run after the whisper!';
      live.chips = [
        ['Ears', `${heard} of 3`],
        ['Telling', `${level} of 3`],
      ];
      live.way = {
        metres: Math.round(near),
        turn: bearing(
          feet,
          player.yaw(),
          ahead(path, feet, near, [head.x, 0, head.z]),
        ),
      };
      live.aim = heard >= 2 && near < GRAB ? { on: true } : undefined;
      live.meter = {
        label: 'Before it is pinned up',
        value: Math.max(0, 1 - d / long),
        tone: d / long > 0.85 ? 'bad' : 'warn',
      };
    }
    live.way = live.meter = live.aim = undefined;
    live.keys = [];
    live.chips = [];
    if (caught) {
      case_.caught += 1;
      fxPlay('fx-rumours-caught', { vital: true });
      this.thread?.burst(head, 60, 4);
      for (let i = 0; i < 4; i += 1)
        this.thread?.word(v.copy(head).setY(head.y + i * 0.14), 1.2);
      live.big('Got it!', 'good');
      live.goal = '';
      yield* s.wait(0.55);
    } else {
      live.goal = 'Too late: it is on the notice board.';
      this.board?.getWorldPosition(u);
      fxPlay('fx-rumours-pin', { at: vec(u), vital: true });
      this.thread?.head.set(u.x, u.y + 1.5, u.z);
      live.big('Pinned!', 'bad');
      yield* s.wait(1.1);
    }
  }

  // ---- a telling, acted out ----

  private *tale(level: number, at: Vec3): Step {
    const { s, live, case_ } = this;
    const { player } = s.ctx;
    const tale = case_.telling;
    lookTo({ white: 1 }, 0.28);
    fxPlay('fx-rumours-swirl', { vital: true });
    yield* s.wait(0.32);
    if (this.thread) this.thread.want = 0;
    if (this.board) this.board.visible = false;
    this.scene(level, at);
    this.set.group.visible = false;
    for (const p of this.kit.people) p.hidden = true;
    s.still = true;
    player.teleport([at[0], at[1], at[2] + 6.4]);
    player.setYaw(0);
    const teller = this.person(tale.who);
    teller.hidden = false;
    teller.put(at[0] + 0.35, at[2] + 4.7, Math.PI - 0.15);
    teller.watch(at[0], at[1] + 1.6, at[2] + 6.4);
    if (this.mist) {
      this.mist.want = this.mist.thick = 1;
      this.mist.speed = 1 + level * 0.6;
    }
    live.film((eye, target) => {
      eye.set(at[0] - 0.12, at[1] + 1.58, at[2] + 6.45);
      target.set(at[0] + 0.22, at[1] + 1.5, at[2] + 4.7);
    });
    lookTo({ white: 0 }, 0.5);
    live.goal = 'Listen. One thing in this telling is new.';
    yield* s.wait(0.3);
    fxPlay('fx-rumours-psst', { at: vec(teller.at) });
    teller.play(level % 2 ? whisper(-1) : EXPLAIN);
    yield* live.says(teller.name, tale.hello, 0.1);
    // Out of the words comes the picture.
    lookTo({ white: 0.9 }, 0.18);
    fxPlay('fx-rumours-swirl', { rate: 1.25 });
    yield* s.wait(0.2);
    teller.put(at[0] + 3.4, at[2] + 5.6, 0.45);
    this.set.group.visible = true;
    for (const p of this.kit.people) p.hidden = false;
    lookTo({ white: 0 }, 0.4);
    this.shoot();
    yield* this.run(level, teller.name, tale.lines);

    this.set.hush();
    this.frozen = true;
    fxPlay('fx-rumours-freeze', { vital: true });
    lookTo({ grey: 0.32, edges: 0.35 }, 0.5);
    live.big('Stop!', 'plain');
    const old = this.photo;
    yield* s.wait(0.35);
    live.hush();
    const now = yield* capture(s, 480, 300);
    this.next = now ? polaroid(now, `As ${teller.name} tells it`) : undefined;
    if (old) live.photo = { canvas: old, label: '', large: false };
  }
  private next: HTMLCanvasElement | undefined;

  // ---- walking through it ----

  private *accuse(level: number): Step {
    const { s, live, case_, set } = this;
    const { player, input, camera } = s.ctx;
    const { at } = this.kit;
    this.walls(set.solids());
    usePlayerStore.getState().setMode('first');
    live.ease(0);
    s.camera = undefined;
    s.still = false;
    live.pace = PACE.look;
    player.teleport([at.x, at.y, at.z + 6.2]);
    player.setYaw(0);
    const right = case_.telling.add;
    for (const a of ['interact', 'primary', 'secondary'] as const)
      input.consume(a);
    let over: string | undefined,
      look = 0,
      shimmer = 0,
      told = 0;
    const { photo } = live;
    live.keys = [
      ['W A S D', 'Walk round it'],
      ['Click or E', 'That one!'],
      ...(photo
        ? ([['Hold F', 'The photo of before']] as [string, string][])
        : []),
    ];
    for (;;) {
      const dt = yield;
      live.goal = 'Walk round. Click the ONE thing that was added.';
      live.chips = [
        ['Telling', `${level} of 3`],
        ['Wrong', `${case_.wrong}`],
      ];
      if (live.photo)
        live.photo = { ...live.photo, large: input.isHeld('tackle') };
      // The mist is as far as one gets.
      const f = s.feet;
      const dx = f[0] - at.x,
        dz = f[2] - at.z,
        r = Math.hypot(dx, dz);
      if (r > 11.5)
        player.teleport([at.x + (dx / r) * 11.3, f[1], at.z + (dz / r) * 11.3]);
      look -= dt;
      if (look <= 0) {
        look = 0.08;
        over = set.under(camera);
      }
      live.over = over ? case_.label(over) : undefined;
      live.aim = { on: over !== undefined };
      if (case_.hint) {
        shimmer -= dt;
        if (shimmer < 0) {
          shimmer = 0.09;
          set.middle(right, v);
          v.x += (s.random() - 0.5) * 0.7;
          v.y += (s.random() - 0.3) * 0.7;
          v.z += (s.random() - 0.5) * 0.7;
          this.thread?.burst(v, 1, 0.4);
        }
      }
      let hit = input.consume('primary');
      if (input.consume('interact')) hit = true;
      if (!hit) continue;
      if (!over) {
        const p = this.pointed();
        if (p && told < 9) {
          told += 1;
          live.say(
            p.name,
            s.pick([
              'I was really there!',
              'Me? I only stand here.',
              'I am not a rumour, yaar.',
            ]),
          );
        } else fxPlay('fx-rumours-tap', { gain: 0.35 });
        continue;
      }
      const verdict = case_.accuse(over);
      if (!verdict) {
        live.say('You', 'I had that one already.', 1.6);
        continue;
      }
      live.over = undefined;
      live.aim = undefined;
      if (verdict.verdict === 'right') {
        yield* this.solved(over, verdict.line);
        return;
      }
      yield* this.mocked(over, verdict.line, verdict.notice);
      for (const a of ['interact', 'primary'] as const) input.consume(a);
    }
  }
  fromFriend(fact: number, name: string): boolean {
    const news = this.case_.friend(fact);
    if (!news) return news === undefined;
    this.live.say(
      name,
      news.right
        ? 'I have found it! Look where it shimmers.'
        : `Not this: ${this.case_.label(news.id)}. It was there before.`,
    );
    return true;
  }
  /** Somebody of the scene in the middle of the picture. */
  private pointed(): Person | undefined {
    const { camera } = this.s.ctx;
    camera.getWorldDirection(u);
    v.copy(camera.position).addScaledVector(u, 12);
    return this.kit.people.find(
      (p) => !p.hidden && p.touches(camera.position, v, 0.05),
    );
  }

  /** Right: it bursts like a soap bubble, and the whisper leaves from there. */
  private *solved(id: string, why: string): Step {
    const { s, live, set } = this;
    set.middle(id, v);
    const from = v.clone();
    fxPlay('fx-rumours-caught', { vital: true, at: vec(from) });
    s.sound('checkpoint', 0.8);
    live.big('That one!', 'good');
    this.thread?.start(from);
    this.thread?.burst(from, 70, 4.5);
    const small = set.vanish(id);
    let t = 0;
    while (t < 0.6) {
      t += yield;
      small(
        Math.max(0, t < 0.18 ? 1 + t * 0.8 : 1.14 - ((t - 0.18) / 0.42) * 1.14),
      );
    }
    fxPlay('fx-rumours-pop', { at: vec(from), vital: true });
    this.clouds?.burst(from, '#ffe2b0', undefined, 24, 1.2);
    this.frozen = false;
    lookTo({ grey: 0, edges: 0 }, 0.8);
    live.goal = '';
    live.photo = undefined;
    live.keys = [];
    for (const [i, p] of this.kit.people.entries())
      p.play(i % 2 ? DISMAY : NOD);
    let turn = 0;
    const talk = live.says('The truth', why, 0.2);
    for (let r = talk.next(); !r.done; r = talk.next(yield)) {
      turn += 0.05;
      if (this.thread)
        this.thread.head.set(
          from.x + Math.sin(turn) * 0.5,
          from.y + 0.2 + turn * 0.03,
          from.z + Math.cos(turn) * 0.5,
        );
    }
    this.walls([]);
    if (this.next) this.photo = this.next;
  }

  /** Wrong: the rumour takes it up, and everybody points at you. */
  private *mocked(id: string, line: string, notice: boolean): Step {
    const { s, live, set } = this;
    const grow = set.swell(id);
    set.middle(id, v);
    fxPlay('fx-rumours-grow', { at: vec(v), vital: true });
    live.big('Wrong one!', 'bad');
    const f = s.feet;
    this.frozen = false;
    lookTo({ red: 0.22 }, 0.15);
    for (const [i, p] of this.kit.people.entries()) {
      p.watch(f[0], f[1] + 1.6, f[2]);
      p.play(i % 2 ? POINT : GIGGLE, 0.9 + s.random() * 0.2);
    }
    const loud = s.pick(this.kit.people);
    fxPlay('fx-laughs-crowd', { at: vec(loud.at), gain: 1, vital: true });
    this.laugh(this.kit.people[0]!);
    live.say(s.pick(this.kit.people.slice(1)).name, line, 3);
    let t = 0;
    while (t < 2.6) {
      t += yield;
      const k = Math.min(1, t / 0.7);
      grow(k * (1 + 0.35 * Math.sin(k * Math.PI)));
      if (t > 0.5) lookTo({ red: 0 }, 0.5);
    }
    if (notice) dcNotice('Blamed the wrong thing twice');
    this.frozen = true;
    fxPlay('fx-rumours-freeze', { gain: 0.6 });
  }

  /** Down from bicycles and out of poses: the scene is over. */
  private rest(): void {
    for (const p of this.troupe.people) {
      p.lift = 0;
      p.quiet = false;
      p.stand(EASY);
    }
  }

  // ---- the one who began it ----

  private *starter(to: Vec3): Step {
    const { s, live, rumour, set } = this;
    const { player, input } = s.ctx;
    const who = this.person(rumour.starter);
    const { at } = this.kit;
    const same = who.body === ownBody();
    // The thread goes back into the mouth it came from.
    s.still = true;
    who.hidden = false;
    who.put(at.x - 1.6, at.z + 1.8, Math.PI);
    who.watch(at.x, at.y + 1.6, at.z + 6);
    live.goal = 'Where does the whisper go now?';
    const head = this.thread?.head ?? new Vector3(at.x, at.y + 1, at.z);
    live.film((eye, target) => {
      eye.set(at.x - 0.7, at.y + 1.6, at.z + 4.4);
      target.set(at.x - 1.5, at.y + 1.45, at.z + 1.8);
    }, 0.8);
    let t = 0;
    while (t < 1.7) {
      t += yield;
      who.faceNow(u, 0.3);
      head.lerp(u, Math.min(1, t * 0.09));
    }
    this.thread?.burst(head, 40, 3);
    if (this.thread) this.thread.want = 0;
    fxPlay('fx-laughs-gasp', { at: vec(who.at), vital: true });
    who.play(HANDS_ON_HEAD);
    live.big(`${who.name}!`, 'bad');
    yield* live.says(
      who.name,
      s.pick([
        'Me? No! I have a class! Bye!',
        'Who, me? Oh! I hear my bus!',
        'It was not... I must go. NOW.',
      ]),
      0,
    );

    // Off it goes, through everybody.
    if (this.mist) this.mist.want = 0;
    this.curtain = undefined;
    set.group.visible = false;
    const path = route(vec(who.at), to);
    // Longer than one leg: on to the next place, or back again.
    path.push(...route(to, this.places[1]!).slice(1));
    const long = wayLength(path);
    const crowd = this.troupe.people.filter((p) => p !== who && p !== this.you);
    this.rest();
    crowd.forEach((p, i) => {
      const { at: q, yaw } = pointAlong(path, 12 + i * 7.5);
      const side = (i % 2 ? 1 : -1) * (0.55 + (i % 3) * 0.35);
      const x = q[0] + Math.cos(yaw) * side,
        y = q[2] - Math.sin(yaw) * side;
      const free = isClear([x, q[1], y], 0.3);
      p.put(free ? x : q[0], free ? y : q[2], yaw + Math.PI);
      p.hidden = false;
    });
    const waved = new Set<Person>();
    s.camera = undefined;
    s.still = false;
    live.pace = PACE.chase;
    player.teleport([at.x + 0.4, at.y, at.z + 4.6]);
    // Bad conscience has a good start.
    let start = Math.min(9, long / 4),
      lead = pointAlong(path, start);
    // The way may lead past the player: the start counts from there.
    while (
      start < long / 3 &&
      Math.hypot(lead.at[0] - (at.x + 0.4), lead.at[2] - (at.z + 4.6)) < LEAD
    )
      lead = pointAlong(path, (start += 0.5));
    who.put(lead.at[0], lead.at[2], lead.yaw);
    player.setYaw(yawTo(s.feet, vec(who.at)));
    input.consume('interact');
    input.consume('primary');
    who.heading = undefined;
    this.running = true;
    live.big('After them!', 'plain');
    live.keys = [
      ['W + Shift', 'Run'],
      ...(same ? ([['E', 'Tap on the shoulder']] as [string, string][]) : []),
    ];
    let d = 0,
      puff = 7.5,
      spent = 0,
      gaveUp = false;
    for (;;) {
      const dt = yield;
      spent += dt;
      const f = s.feet;
      const near = who.far(f[0], f[2]);
      if (!gaveUp) {
        puff -= dt;
        if (puff < -1.5) puff = 4.5 + s.random() * 2;
        else if (puff < 0 && puff + dt >= 0) {
          who.play(OUT_OF_BREATH, 1.6);
          live.say(
            who.name,
            s.pick([
              'Huff... my bag...',
              'Wait... my shoe...',
              'I never... do sports...',
            ]),
            1.4,
          );
        }
        const tired = Math.min(1, spent / BREATH_S);
        const speed =
          puff < 0 ? 1.7 : (6.3 - 2.3 * tired) * (near > 14 ? 0.6 : 1);
        // So far ahead that nobody brakes for it: full speed needs three metres.
        d = Math.min(long, progressOn(path, who.at.x, who.at.z).along + 3.4);
        const { at: p } = pointAlong(path, d);
        who.go(p[0], p[2], speed);
        gaveUp = spent > BREATH_S || d > long - 2;
        if (gaveUp) {
          who.way = undefined;
          who.play(OUT_OF_BREATH);
          live.say(who.name, 'I give up... I cannot run any more...');
        }
      } else if (spent > BREATH_S + 18) {
        // Nobody comes? Then the bad conscience does.
        if (near < 1.9) break;
        who.go(f[0], f[2], 2);
      } else {
        who.way = undefined;
        who.watch(f[0], f[1] + 1.6, f[2]);
        if (!who.athlete.busy) who.play(OUT_OF_BREATH);
      }
      for (const p of crowd)
        if (!waved.has(p) && apartFrom(p, who) < 4.5) {
          waved.add(p);
          p.see(who);
          p.play(s.pick([POINT, LEAP, CALL_FOR_IT]));
          if (waved.size % 2) this.laugh(p, 0.7);
          else fxPlay('fx-laughs-yelp', { at: vec(p.at), gain: 0.7 });
        }
      live.way = {
        metres: Math.round(near),
        turn: bearing(
          f,
          player.yaw(),
          ahead(path, f, near, [who.at.x, 0, who.at.z]),
        ),
      };
      live.chips = [['Running away', who.name]];
      // In front: the way of the runner and the way to the player are the same.
      const before =
        (-Math.sin(who.yaw) * (f[0] - who.at.x) -
          Math.cos(who.yaw) * (f[2] - who.at.z)) /
        Math.max(near, 0.1);
      if (same) {
        live.goal =
          near < 1.9
            ? 'Now! Tap on the shoulder: E'
            : `${who.name} began it. Catch up!`;
        live.aim = near < 1.9 ? { on: true } : undefined;
        if (
          (near < 1.9 && input.consume('interact')) ||
          (near < 1.9 && input.consume('primary')) ||
          near < 0.75
        )
          break;
      } else {
        live.goal = `${who.name} began it. Get in front and block the way!`;
        if (near < 2.4 && (before > 0.35 || gaveUp)) break;
      }
      if (near > 3) {
        input.consume('interact');
        input.consume('primary');
      }
    }
    live.way = live.aim = undefined;
    live.keys = [];
    live.chips = [];
    live.goal = '';
    yield* this.confess(who, same, crowd);
  }

  private *confess(who: Person, same: boolean, crowd: Person[]): Step {
    const { s, live, rumour, you } = this;
    const { player } = s.ctx;
    s.still = true;
    who.way = undefined;
    const { yaw } = who;
    const ax = -Math.sin(yaw),
      az = -Math.cos(yaw);
    const x = who.at.x,
      y = who.at.y,
      zz = who.at.z;
    who.athlete.vx = who.athlete.vz = 0;
    // The camera stands on the free side.
    const wide = (side: number, out: number, ahead: number): Vec3 => [
      x + Math.cos(yaw) * side * out + ax * ahead,
      y,
      zz - Math.sin(yaw) * side * out + az * ahead,
    ];
    const side = isClear(wide(1, 3.6, 0.4), 0.4) ? 1 : -1;
    const stand = same ? -0.62 : 1.5;
    you.hidden = false;
    // Nobody stands between the two and the camera; they come running in a moment.
    for (const p of crowd) if (p.far(x, zz) < 6) p.hidden = true;
    player.teleport([x + ax * stand, y, zz + az * stand]);
    player.setYaw(same ? yaw : yaw + Math.PI);
    you.put(x + ax * stand, zz + az * stand, same ? yaw : yaw + Math.PI);
    live.film((eye, target) => {
      // From half in front: the hand and the face it frightens.
      const e = wide(side, 1.75, 1.05);
      eye.set(e[0], y + 1.58, e[2]);
      target.set(x + ax * stand * 0.35, y + 1.3, zz + az * stand * 0.35);
    });
    if (same) {
      you.play(TAP);
      yield* s.wait(0.42);
      fxPlay('fx-rumours-tap', {
        at: [x, y + 1.4, zz],
        vital: true,
        gain: 1.2,
      });
      who.play(START);
      live.big('Caught!', 'good');
    } else {
      who.play(START);
      fxPlay('fx-laughs-yelp', { at: [x, y + 1.5, zz], vital: true });
      live.big('Stopped!', 'good');
      yield* s.wait(0.3);
    }
    s.sound('checkpoint', 0.8);
    yield* s.wait(1);
    // Turns round to the player; the others come running.
    live.film((eye, target) => {
      const e = wide(side, 2.75, 0.5);
      eye.set(e[0], y + 1.6, e[2]);
      target.set(x + ax * stand * 0.3, y + 1.28, zz + az * stand * 0.3);
    }, 0.9);
    who.heading = same ? yaw + Math.PI : yaw;
    crowd.forEach((p, i) => {
      const a = ((i - (crowd.length - 1) / 2) / crowd.length) * 2.5;
      const c = Math.cos(a) * -side,
        k = Math.sin(a);
      const goal: Vec3 = [
        x + Math.cos(yaw) * c * 2 + ax * k * 2.2,
        y,
        zz - Math.sin(yaw) * c * 2 + az * k * 2.2,
      ];
      const away: Vec3 = [
        x + Math.cos(yaw) * c * 5.5 + ax * k * 6,
        y,
        zz - Math.sin(yaw) * c * 5.5 + az * k * 6,
      ];
      const begin = isClear(away, 0.3) ? away : goal;
      p.put(begin[0], begin[2], 0);
      p.hidden = false;
      p.heading = undefined;
      p.go(goal[0], goal[2], 3.4 + s.random());
    });
    live.goal = `${who.name} tells how it began.`;
    yield* s.wait(1.2);
    for (const p of crowd) p.see(who);
    for (const [i, line] of rumour.confession.entries()) {
      who.play(i ? EXPLAIN : SHAKE);
      yield* live.says(who.name, line);
      if (i === rumour.confession.length - 1) break;
    }
    for (const [i, p] of crowd.entries()) {
      p.see(who);
      p.play(i % 3 === 0 ? CLAP : i % 3 === 1 ? GIGGLE : POINT);
    }
    you.play(GIGGLE);
    who.play(DISMAY);
    live.goal = '';
    fxPlay('fx-laughs-crowd', { at: [x, y + 1.5, zz], vital: true, gain: 1.2 });
    this.laugh(crowd[0]!);
    s.sound('well-done', 0.8);
    live.chapter('The truth', rumour.ending);
    const slow = 0.12;
    let t = 0;
    live.film((eye, target) => {
      const e = wide(side, 3.1 + t * 0.35, 0.7 + t * slow);
      eye.set(e[0], y + 1.6 + t * 0.12, e[2]);
      target.set(x, y + 1.25, zz);
    });
    while (t < 3.8) {
      t += yield;
      if (t > 1.7 && t - 1 / 30 < 1.72)
        for (const p of crowd) if (!p.athlete.busy) p.play(GIGGLE);
    }
  }

  private end(rumour: Rumour): MiniGameResult {
    const { case_ } = this;
    reward({
      mission: 'rumours',
      points: 10,
      bombs: 1,
      text: 'Mission done: +1 bomb',
    });
    writeKept('rumour-last', rumour.id);
    const { wrong, caught, stars } = case_;
    return {
      summary:
        wrong === 0
          ? 'You found every lie at the first look.'
          : `The rumour is dead. It grew ${wrong === 1 ? 'once' : `${wrong} times`} because of you.`,
      score: { stars, wrong, caught },
      details: [
        `Rumour: ${rumour.title}`,
        `Whispers caught before the notice board: ${caught} of 3`,
        `Wrong ones blamed: ${wrong}`,
        rumour.ending,
      ],
    };
  }
}

/** Where the arrow points: far away along the paths, not through walls and beds. */
function ahead(path: Vec3[], feet: Vec3, near: number, there: Vec3): Vec3 {
  if (near < 9) return there;
  const { along } = progressOn(path, feet[0], feet[2]);
  return pointAlong(path, along + 6).at;
}

const apartFrom = (a: Person, b: Person) =>
  Math.hypot(a.at.x - b.at.x, a.at.z - b.at.z);

/** Days since a fixed one, by the calendar in Lahore. */
export const dayNumber = (now: number): number =>
  Math.floor((now + 5 * 3_600_000) / 86_400_000);

export const start: StoryStart = (ctx, mode) => {
  const { rumours } = rumourData;
  const before = readKept('rumour-last', last, '');
  // For looking at one of them: `robot`, or `robot-2` for its second telling.
  const [id, skip] = mode.split('-');
  const asked = rumours.find((r) => r.id === id);
  const i = choose(
    rumours.map((r) => r.id),
    dayNumber(Date.now()),
    // Friends have the same rumour, whatever each of them has heard before.
    ctx.luck ? undefined : before || undefined,
    mode === 'old',
    ctx.luck?.('rumour') ?? ctx.random,
  );
  const rumour = asked ?? rumours[i]!;
  let mine: Whisperer | undefined;
  const session = new LiveSession(ctx, (s, live) => {
    mine = now.it = new Whisperer(s, live, rumour);
    s.onEnd(() => (now.it = undefined));
    return now.it.play(Number(skip) || 0);
  });
  return Object.assign(session, {
    forFriends: () => mine?.case_.facts ?? [],
    fromFriend: (fact: number, name: string) =>
      mine?.fromFriend(fact, name) ?? false,
  });
};
