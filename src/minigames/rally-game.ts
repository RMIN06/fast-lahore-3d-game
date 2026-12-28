import {
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  RingGeometry,
  Vector3,
} from 'three';
import type { Object3D } from 'three';
import { z } from 'zod';
import { aimWithMouse, freeMouse } from '../state/mouse-lock';
import { readKept, writeKept } from '../systems/keep';
import { Fetching, Greeting, walkTo } from './racket-between';
import type { MeetingPlace } from './racket-between';
import type { HowWon, RacketMoment } from './racket-events';
import {
  BUTTONS,
  Habit,
  best,
  comesBack,
  judge,
  qualityOf,
  stretchOf,
} from './racket-tactics';
import type { Button, Choice, Table } from './racket-tactics';
import { Tape } from './racket-tape';
import { newRally, point, winnerOf } from './rally';
import type { Rally, RallyRules } from './rally';
import { Arrival, sample } from './sports/athlete';
import type { Athlete, Motion, Stance } from './sports/athlete';
import type { BibLook } from './sports/bib';
import type { Court } from './sports/courts';
import { DuelScreen } from './sports/duel';
import { Flight, STEP } from './sports/flight';
import type { BallSpec } from './sports/flight';
import type { Net } from './sports/net';
import { Pause } from './sports/pause';
import { jumpAt } from './sports/racket-motion';
import type { Move } from './sports/racket-motion';
import {
  ARMS_UP,
  CLAP_STRINGS,
  FIST,
  HANG,
  HEAD_BACK,
  LOOK_STRINGS,
  NOD,
  SHADOW,
  SORRY,
  WIPE_BROW,
} from './sports/racket-reactions';
import { Stage, clamp } from './sports/stage';
import type { Streak } from './sports/effects';
import type { PantsLook } from './sports/trackpants';
import type { Key, Tone } from './sports/tv';
import type {
  MiniGameContext,
  MiniGameHud,
  MiniGameResult,
  Session,
  SetupHud,
  Vec3,
} from './types';
import './sports/racket.css';

// A match of one against one, shared by badminton and table tennis. The one
// who has to answer has a moment (timing), a place to aim at (mouse or A/D) and
// three strokes to choose from (racket-tactics.ts). What it comes to is then
// played out for real: every shot is launched so that it flies through the air
// to where it has to go, over the net, into it or out.

/** 0 is you (at −a), 1 the opponent (at +a). */
export type Side = 0 | 1;
export const signOf = (s: Side) => (s === 0 ? -1 : 1);
const otherOf = (s: Side) => (s === 0 ? 1 : 0) as Side;

/** Where and how a shot will be met by the one it goes to. */
export interface Meet {
  /** Row of the sport's table: what can be answered. */
  coming: string;
  /** With what the racket is wound up before the choice is made. */
  motion: Move;
  /** Court place of the meeting and its height above the court. */
  a: number;
  b: number;
  h: number;
  /** Seconds from the launch. */
  time: number;
  /** It lies left of the body: a backhand. */
  left: boolean;
}
/** What the one who hits wants. */
export interface Shot {
  choice: Choice;
  /** Across the court, −1..1. */
  b: number;
  /** How well it was met, 0..1. */
  quality: number;
  /** It went over, but short or high. */
  loose: boolean;
  serve: boolean;
}

export interface Launch {
  v: Vec3;
  spin: Vec3;
}

export interface Foe {
  name: string;
  note: string;
  /** Picks the face (sports/players.ts). */
  id: string;
  shirt: string;
  bib?: BibLook;
  pants?: PantsLook;
  /** What they like to play, as a small push of the choice. */
  likes: Partial<Record<Button, number>>;
  skill: number;
}
export interface ServeKind {
  name: string;
  choice: Choice;
  motion: Move;
}

export interface RallySport {
  name: 'badminton' | 'tabletennis';
  title: string;
  lead: string;
  rules: RallyRules;
  /** Lengths to choose from. */
  points: readonly number[];
  foes: readonly Foe[];
  you: { bib: BibLook; pants: PantsLook };
  /** Timing window (± seconds); the click comes `lead` seconds before the hit. */
  window: number;
  ahead: number;
  ball: BallSpec;
  court(ctx: MiniGameContext): Court;
  /** Table and net, and the thing that flies. */
  build(stage: Stage): { ball: Object3D; net: Net };
  racket(stage: Stage, side: Side): Object3D;
  /** The same in the left hand: where it lies in the frame of that hand. */
  left: { at: Vector3; turn: Quaternion };
  stances: {
    ready: Stance;
    low: Stance;
    /** Walking about with the racket, and with the right hand free. */
    walk: Stance;
    free: Stance;
  };
  /** How somebody waits for this one. */
  waits(meet: Meet): Stance;
  table: Table;
  /** With S held, when there is no other way out. */
  lob?: Choice;
  serves: Readonly<Record<Button, ServeKind>>;
  /** The ball leaves the hand this long before the hit, and goes up so far. */
  toss: Readonly<Record<string, readonly [before: number, up: number]>>;
  /** The movement for a stroke. */
  move(game: RallyGame, side: Side, choice: Choice, meet: Meet): Move;
  /** Serving place, and the place between strokes (metres from the net). */
  serveAt: readonly [number, number];
  home: number;
  /** Fastest run, how fast they really get about in the rules, arm's length. */
  run: number;
  pace: number;
  reach: number;
  /** Where the ring of your aim lies: from the net, half the width, height, size. */
  mark: readonly [a: number, wide: number, h: number, size: number];
  /** Half the width that is played on (m). */
  wide: number;
  shot(game: RallyGame, to: Side, shot: Shot, out: Launch): Meet;
  /** A bad one: into the net or out; `cord` trips over the top of the net. */
  fault(
    game: RallyGame,
    from: Side,
    b: number,
    kind: 'net' | 'out' | 'cord',
    out: Launch,
  ): void;
  /** What the ball touched in the last physics step. */
  touch(game: RallyGame, f: Flight): void;
  /** It has bounced on the table or the ground. */
  bounced(game: RallyGame, f: Flight, speed: number): void;
  /** After the ball or shuttle has been hit. */
  struck(game: RallyGame, side: Side, shot: Shot | undefined): void;
  /** Cameras: the menu, the walk in, the rally, the slow repeat. */
  views: {
    menu(game: RallyGame, at: Vector3, look: Vector3): number;
    walk(game: RallyGame, t: number, at: Vector3, look: Vector3): number;
    play(game: RallyGame, at: Vector3, look: Vector3): number;
    encore(game: RallyGame, side: Side, at: Vector3, look: Vector3): number;
  };
  /** Where both stand in the menu: metres from the net, across. */
  poses: readonly [readonly [number, number], readonly [number, number]];
  meeting: MeetingPlace;
  /** Keeps the way of somebody who walks clear of a table. */
  round?(game: RallyGame, who: Athlete, to: Vector3): void;
  /** More to do after a lost point, where the place allows it. */
  moods?(game: RallyGame, side: Side): readonly Move[];
  /** With S held: the same ball taken further back. */
  retreat?(
    game: RallyGame,
    side: Side,
    meet: Meet,
    now: number,
  ): Meet | undefined;
  canFetch(a: number, b: number): boolean;
  /** How it is taken off the ground; from `hands` on it is in the left hand. */
  take: { move: Move; near: number; by: 'palm' | 'racket'; hands: number };
  /** The shuttle turns its nose; a ball spins. */
  nosed: boolean;
  /** Drawn at real size up to this distance, then larger, up to `most`. */
  readable: readonly [number, number];
  /** The word for a winner of this stroke. */
  shout: Readonly<Record<string, string>>;
}

export type Phase =
  | 'menu'
  | 'walk'
  | 'serve-you'
  | 'serve-them'
  | 'to-them'
  | 'to-you'
  | 'point'
  | 'replay'
  | 'end';

/** The ring stays this far inside the side line. */
const WIDE = 0.85;
/** From the middle to the side line with this much turn of the view (rad). */
const TURN = 0.33;
/** A click this long before the serve is allowed still serves (s). */
const KEEP = 0.3;
/** Speed of the slow repeat, how long before the hit it begins and its length (s). */
const SLOW = 0.32,
  BEFORE = 0.42,
  REPEAT = 2.8;
/** Where the green lies on the bar. */
const GREEN_AT = 0.78;

/** Of whom: "Ali's", "the Lions'". */
const ownOf = (name: string) => `${name}'${name.endsWith('s') ? '' : 's'}`;

export const LEVELS = {
  easy: {
    name: 'Easy',
    window: 1.3,
    skill: 0.86,
    wild: 0.42,
    slow: 1.12,
    run: 0.85,
  },
  normal: {
    name: 'Normal',
    window: 1,
    skill: 0.98,
    wild: 0.2,
    slow: 1,
    run: 1,
  },
  hard: {
    name: 'Hard',
    window: 0.8,
    skill: 1.1,
    wild: 0.07,
    slow: 0.94,
    run: 1.15,
  },
} as const;
type Level = keyof typeof LEVELS;
/** What a level changes. */
export type Strength = Readonly<
  Record<'window' | 'skill' | 'wild' | 'slow' | 'run', number>
>;
const LEVEL_IDS = Object.keys(LEVELS) as Level[];

const setupSchema = z.object({
  level: z.number().int().min(0).max(2),
  foe: z.number().int().min(0).max(2),
});

const ACTIONS = {
  primary: 'left',
  secondary: 'right',
  jump: 'soft',
  interact: 'soft',
} as const;
const ACTION_IDS = Object.keys(ACTIONS) as (keyof typeof ACTIONS)[];

const local = new Vector3(),
  spot = new Vector3(),
  hand = new Vector3(),
  at = new Vector3(),
  look = new Vector3(),
  still = new Quaternion();

/** Joy and grief, never the same twice in a row. */
const HAPPY: readonly Move[] = [FIST, NOD, FIST, WIPE_BROW];
const PROUD: readonly Move[] = [ARMS_UP, FIST];
const SAD: readonly Move[] = [LOOK_STRINGS, HEAD_BACK, HANG, SHADOW, WIPE_BROW];
const FAIR: readonly Move[] = [CLAP_STRINGS, NOD];

export interface Call {
  winner: Side;
  how: HowWon;
  stroke: string;
  why: string;
  wait: number;
}

export class RallyGame implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  readonly stage: Stage;
  readonly flight: Flight;
  readonly players: [Athlete, Athlete];
  readonly net: Net;
  readonly random: () => number;
  phase: Phase = 'menu';
  /** Set by `touch` when the ball or shuttle has come down. */
  landed = false;
  /** The next touch of the net's top lets it trip over. */
  trips = false;
  /** In somebody's hand or on their strings, between two rallies. */
  carried: { side: Side; by: 'palm' | 'racket'; since: number } | undefined;
  /** Every noteworthy moment passes here (racket-events.ts). */
  onMoment: ((m: RacketMoment) => void) | undefined;
  /** Strokes in this rally, the serve included. */
  length = 0;

  /** Speed of the flight; with friends far away it waits a little for their word. */
  protected rate = 1;
  protected readonly rules: RallyRules;
  protected readonly rally: Rally = newRally();
  private readonly screen: DuelScreen;
  private readonly pause: Pause;
  private readonly arrival = new Arrival();
  protected tape: Tape;
  readonly greeting: Greeting;
  private readonly fetching: Fetching;
  protected readonly foes: Athlete[];
  private readonly rackets = new Map<
    Athlete,
    readonly [right: Object3D, left: Object3D]
  >();
  protected chosen: { level: number; foe: number; points: number };

  protected readonly shown: Object3D;
  private readonly streak: Streak;
  private readonly launch: Launch = { v: [0, 0, 0], spin: [0, 0, 0] };
  /** Seconds since the phase began or the ball was hit, at the end of the frame. */
  protected t = 0;
  protected meet: Meet | undefined;
  /** Ball held in the hand before a serve. */
  protected held = true;
  /** Counts down to the moment the racket meets the ball. */
  protected hitIn = Infinity;
  protected after:
    | { good: true; shot: Shot }
    | {
        good: false;
        kind: 'net' | 'out' | 'cord';
        b: number;
        choice: Choice;
      }
    | undefined;
  private swung = false;
  /** You have stepped back from this one. */
  protected fled = false;
  /** A serve asked for before they were in place. */
  private early: Button | undefined;
  /** Decided when you hit: will the opponent get it back? */
  private theirs: 'return' | 'loose' | 'miss' | 'out' = 'return';
  protected fallen: Call | undefined;
  private last: Call | undefined;
  protected lastShot: Shot | undefined;
  /** What you did last, in two words, and for how long it stays. */
  private word = '';
  private wordLeft = 0;
  private told:
    { word: string; sub: string; tone: Tone; sort: string } | undefined;
  private barAt: number | undefined;
  /** How far you have to stretch for this one: the window gets smaller. */
  protected stretch = 0;
  private readonly habits: [Habit, Habit] = [new Habit(), new Habit()];
  /** Where both were when they last hit (metres), and when: see `whereIs`. */
  protected readonly posts: [number, number, number][] = [
    [0, 0, -9],
    [0, 0, -9],
  ];
  /** Seconds of play, counted from hit to hit. */
  protected beat = 0;
  private marks: ('us' | 'them')[] = [];
  /** Yaw of the view that aims at the middle. */
  private middle = 0;
  protected readonly ring: Mesh;
  private readonly ringLook: MeshBasicMaterial;
  protected done: MiniGameResult | undefined;
  /** Where each player is going. */
  protected readonly goal: [Vector3, Vector3] = [new Vector3(), new Vector3()];
  private readonly leaps: { v: number; t: number }[] = [
    { v: 0, t: 9 },
    { v: 0, t: 9 },
  ];
  /** The motion that has already left the ground. */
  private readonly leapt: (Motion | undefined)[] = [undefined, undefined];
  private readonly mood: (Move | undefined)[] = [undefined, undefined];
  private bounce = 0;
  /** The hit that decided the point, on the clock of the tape. */
  private hitAt = 0;
  private encore = 0;
  protected fetched = false;
  /** Where the ball left the hand of the one who serves. */
  private readonly tossed = new Vector3();
  private leftHand = false;

  constructor(
    readonly ctx: MiniGameContext,
    readonly sport: RallySport,
    target: number,
  ) {
    this.random = ctx.random;
    this.chosen = {
      ...readKept(`${sport.name}-setup`, setupSchema, { level: 0, foe: 0 }),
      points: Math.max(0, sport.points.indexOf(target)),
    };
    this.rules = { ...sport.rules, target };
    const stage = (this.stage = new Stage(ctx, sport.court(ctx), 5));
    stage.feel = 'plain';
    stage.hidePlayer();
    stage.watch(sport.name);
    stage.equip(sport.name, () => ({
      left: String(this.rally.score[0]),
      right: String(this.rally.score[1]),
      ...(this.looksOn && {
        names: [this.sideName(0), this.sideName(1)] as const,
      }),
      line: `First to ${this.rules.target}`,
    }));
    const { ball, net } = sport.build(stage);
    this.shown = ball;
    stage.root.add(ball);
    this.net = net;
    this.flight = new Flight(sport.ball);
    this.flight.onGround = (speed) => sport.bounced(this, this.flight, speed);
    this.streak = stage.streak(sport.ball.radius);
    this.streak.strength = 0.3;
    const { walk } = sport.stances;
    const you = stage.athlete(
      `${sport.name}-you`,
      stage.avatar.outfitColor,
      walk,
      'you',
      sport.you.bib,
      sport.you.pants,
    );
    this.foes = sport.foes.map((f) =>
      stage.athlete(f.id, f.shirt, walk, 'other', f.bib, f.pants),
    );
    this.arm(you, 0);
    this.foes.forEach((who) => this.arm(who, 1));
    this.players = [you, this.foes[this.chosen.foe] ?? this.foes[0]!];
    this.tape = new Tape(this.players, [ball, this.racketOf(you)]);
    this.greeting = new Greeting(this, sport.meeting);
    this.fetching = new Fetching(this);
    this.screen = new DuelScreen(sport.name);
    this.serveKeys = [
      ...BUTTONS.map((b) => ({ key: KEY[b], text: sport.serves[b].name })),
      { key: 'A D', text: 'Aim' },
    ];
    this.pause = new Pause(
      ctx,
      () =>
        this.phase === 'menu'
          ? []
          : [
              [
                'Restart',
                () => {
                  this.pause.close();
                  this.start();
                },
              ],
            ],
      () => this.phase !== 'menu',
    );
    this.ringLook = new MeshBasicMaterial({
      color: '#ffd23f',
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      toneMapped: false,
      side: DoubleSide,
    });
    const size = sport.mark[3];
    this.ring = new Mesh(
      stage.shop.own(
        new RingGeometry(size * 0.76, size, 32).rotateX(-Math.PI / 2),
      ),
      this.ringLook,
    );
    this.ring.renderOrder = 4;
    stage.root.add(this.ring);
    if (typeof document !== 'undefined')
      // A click beside the menu must not take the mouse away from it.
      ctx.listen(document, 'pointerlockchange', () => {
        if (this.phase === 'menu' || this.pause.open) freeMouse();
      });
    this.open();
  }

  /** A racket for the right hand, and one for the left when the right is given. */
  protected arm(who: Athlete, side: Side) {
    const right = this.sport.racket(this.stage, side),
      left = this.sport.racket(this.stage, side);
    who.holdThing(right);
    who.wear(this.leftOf(left), 'hand_l', 'middle_01_l');
    left.visible = false;
    this.rackets.set(who, [right, left]);
  }
  protected racketOf = (who: Athlete) => this.rackets.get(who)![0];
  private leftOf(o: Object3D): Object3D {
    const { at: place, turn } = this.sport.left;
    const holder = new Mesh();
    holder.visible = false;
    o.position.copy(place);
    o.quaternion.copy(turn);
    holder.add(o);
    return holder;
  }
  /** The racket goes to the other hand: the right one greets. */
  carry(side: Side, where: 'left' | 'right') {
    const [right, left] = this.rackets.get(this.players[side])!;
    right.visible = where === 'right';
    left.visible = where === 'left';
    this.leftHand = where === 'left';
  }

  // ------------------------------------------------------------ before the match

  protected open() {
    this.phase = 'menu';
    this.t = 0;
    freeMouse();
    this.pose();
  }
  /** Both wait at the net, facing the camera. */
  private pose() {
    const { stage, sport } = this;
    this.foes.forEach((f, i) => (f.root.visible = i === this.chosen.foe));
    this.players[1] = this.foes[this.chosen.foe]!;
    this.tape.cast(1, this.players[1], this.racketOf(this.players[1]));
    sport.poses.forEach(([a, b], s) => {
      const who = this.players[s as Side];
      stage.p(a, b, 0, spot);
      who.stand(sport.stances.walk);
      sport.views.menu(this, at, look);
      who.place(
        spot.x,
        stage.court.y,
        spot.z,
        Math.atan2(-(at.x - spot.x), -(at.z - spot.z)),
      );
      who.look.copy(at);
    });
    this.flight.place(...stage.v3(0, 0, -3));
  }
  private settings(): SetupHud {
    const { sport, chosen } = this;
    return {
      title: sport.title,
      lead: sport.lead,
      rows: [
        {
          id: 'level',
          label: 'Level',
          options: LEVEL_IDS.map((l) => LEVELS[l].name),
          at: chosen.level,
        },
        {
          id: 'points',
          label: 'Points',
          options: sport.points.map(String),
          at: chosen.points,
        },
        {
          id: 'foe',
          label: 'Opponent',
          options: sport.foes.map((f) => f.name),
          at: chosen.foe,
        },
      ],
      go: 'Play',
      foes: {
        title: 'Who they are',
        names: sport.foes.map((f) => [f.name, f.note]),
      },
    };
  }
  act(id: string) {
    if (this.phase !== 'menu' || this.pause.open) return;
    if (id === 'go') return this.walkIn();
    const [row, to] = id.split(':');
    const i = Number(to);
    if (row !== 'level' && row !== 'points' && row !== 'foe') return;
    this.chosen = { ...this.chosen, [row]: i };
    const { level, foe } = this.chosen;
    if (row !== 'points') writeKept(`${this.sport.name}-setup`, { level, foe });
    if (row === 'foe') this.pose();
  }
  protected get level(): Strength {
    return LEVELS[LEVEL_IDS[this.chosen.level]!];
  }
  /** One wins, a team win. */
  protected readonly wins: string = 'wins';
  /** Somebody only looks on: nobody on the court is "you". */
  protected get looksOn() {
    return false;
  }
  /** Whom the camera goes with: the figure of the one at this keyboard. */
  get viewer(): Athlete {
    return this.players[0];
  }
  /** Side 0 is played from this keyboard now. */
  protected get mine() {
    return true;
  }
  /** What the screen calls a side. */
  protected sideName(side: Side) {
    return side ? this.foe.name : 'You';
  }
  /** Both may shake hands; otherwise they greet with the hand on the heart. */
  get men() {
    return this.stage.avatar.body === 'male';
  }
  get foe(): Foe {
    return this.sport.foes[this.chosen.foe]!;
  }

  protected walkIn() {
    const { stage, sport } = this;
    this.rules.target = sport.points[this.chosen.points]!;
    this.phase = 'walk';
    this.t = 0;
    this.greeting.begin(true);
    sport.views.walk(this, 0, at, look);
    stage.cutTo(at, look);
    this.tell(
      `${this.sideName(0)} – ${this.sideName(1)}`,
      `First to ${this.rules.target}${this.leave}`,
    );
    stage.crowd?.applaud();
    stage.sound('applause', stage.p(0, 0, 1, spot), { strength: 0.5 });
    if (!this.looksOn) aimWithMouse(this.ctx);
    this.forget();
  }
  /** The first point, also after a restart. */
  protected start() {
    this.rules.target = this.sport.points[this.chosen.points]!;
    Object.assign(this.rally, newRally());
    this.marks = [];
    this.wordLeft = 0;
    this.habits.forEach((h) => h.clear());
    this.told = this.last = undefined;
    this.done = undefined;
    this.carry(0, 'right');
    this.carry(1, 'right');
    this.next(true);
    if (!this.looksOn) aimWithMouse(this.ctx);
    this.happens({
      kind: 'begin',
      foe: this.sideName(1),
      points: this.rules.target,
    });
  }

  escape(): boolean {
    if (this.done) return false;
    return this.pause.toggle();
  }
  get quit() {
    return this.pause.left;
  }
  /** Nothing that was pressed before counts now. */
  private forget() {
    for (const a of ACTION_IDS) this.ctx.input.consume(a);
  }
  /** Said where a click skips what is shown. */
  protected readonly leave: string = '. Click to skip';
  protected get skips() {
    let yes = false;
    for (const a of ['primary', 'jump', 'interact'] as const)
      if (this.ctx.input.consume(a)) yes = true;
    return yes;
  }

  private happens(m: RacketMoment) {
    this.onMoment?.(m);
    if (m.kind === 'match-point')
      this.say(
        this.looksOn
          ? `Match point for ${this.sideName(m.side)}`
          : m.side === 0
            ? 'Match point for you'
            : 'Match point for them',
        2.4,
      );
    else if (m.kind === 'deuce') this.say('Deuce: two points in a row', 2.4);
  }
  private say(word: string, seconds = 1) {
    this.word = word;
    this.wordLeft = seconds;
  }
  protected tell(word: string, sub = '', tone: Tone = 'plain', sort = '') {
    this.told = { word, sub, tone, sort };
  }

  // --------------------------------------------------------------------- serving

  get serving(): Side {
    return this.rally.server;
  }

  /** On to the next point. */
  protected next(jump = false) {
    this.toServe(jump);
  }
  protected toServe(jump: boolean) {
    const { sport, stage } = this;
    const server = this.rally.server;
    // Even points from the right side, odd ones from the left, as in both games.
    const odd = this.rally.score[server] % 2 === 1 ? -1 : 1;
    for (const s of [0, 1] as const) {
      const g = signOf(s);
      const a = g * (s === server ? sport.serveAt[0] : sport.home);
      const b = -g * odd * sport.serveAt[1];
      stage.p(a, b, 0, this.goal[s]);
      const m = this.players[s];
      if (jump)
        m.place(this.goal[s].x, stage.court.y, this.goal[s].z, this.facing(s));
      m.stand(sport.stances.ready);
      this.posts[s] = [Math.abs(a), b, this.beat - 9];
    }
    this.phase = server === 0 ? 'serve-you' : 'serve-them';
    this.t = 0;
    this.length = 0;
    this.early = undefined;
    this.held = true;
    this.landed = this.trips = false;
    this.carried = undefined;
    this.meet = undefined;
    this.hitIn = Infinity;
    this.after = undefined;
    this.fallen = undefined;
    this.barAt = undefined;
    this.told = undefined;
    this.streak.clear();
    this.forget();
    this.keepPlayerNear();
  }

  /** The walking player waits where you stand, so leaving the game is smooth. */
  private keepPlayerNear() {
    const { stage } = this;
    const { x, z: depth } = this.goal[0];
    this.ctx.player.teleport([x, stage.court.y, depth]);
    this.ctx.player.setYaw(stage.yaw);
    this.middle = stage.yaw;
  }

  /** Aim across the court, −1 left to +1 right: the keys, or this view. */
  private aim(yaw = this.ctx.player.yaw()) {
    const { input } = this.ctx;
    const keys =
      Number(input.isHeld('moveRight')) - Number(input.isHeld('moveLeft'));
    return keys || clamp((this.middle - yaw) / TURN, -1, 1);
  }
  /** Turning further than the side line gives nothing; the way back starts at once. */
  private follow() {
    const yaw = this.ctx.player.yaw();
    this.middle = clamp(this.middle, yaw - TURN, yaw + TURN);
    const [a, wide, h, size] = this.sport.mark;
    const b = clamp(this.aim() * WIDE, -1, 1) * wide;
    this.stage.p(a, b, h + 0.012, this.ring.position);
    const { phase } = this;
    this.ring.visible =
      size > 0 &&
      this.mine &&
      (phase === 'serve-you' ||
        phase === 'to-you' ||
        (phase === 'to-them' && !this.fallen));
  }
  /**
   * Where your shot goes, in half court widths: to the ring when it is timed
   * well (`quality` 1), somewhere near it when not.
   */
  private across(aim: number, quality: number) {
    const off = (this.random() - 0.5) * 0.9 * (1 - quality);
    return clamp(aim * WIDE + off, -1, 1);
  }

  /** The first press of this frame, with its button. */
  private press(keep = 0) {
    const { input } = this.ctx;
    let first: { button: Button; ago: number; yaw: number } | undefined;
    for (const a of ACTION_IDS) {
      const p = input.take(a, keep);
      if (p && (!first || p.ago > first.ago))
        first = { button: ACTIONS[a], ago: p.ago, yaw: p.yaw };
    }
    return first;
  }

  /**
   * Begin a serve: the ball leaves the hand and is hit at contact. It began
   * `ago` seconds before the end of this frame of `dt`.
   */
  protected serve(
    side: Side,
    kind: ServeKind,
    b: number,
    ago: number,
    dt: number,
  ) {
    const m = this.players[side];
    m.play(kind.motion, ago);
    this.hitIn = kind.motion.contact - ago + dt;
    this.after = {
      good: true,
      shot: {
        choice: kind.choice,
        b,
        quality: 0.75,
        loose: false,
        serve: true,
      },
    };
    this.happens({ kind: 'serve', side, stroke: kind.choice.stroke });
  }

  // ------------------------------------------------------------------- the rally

  /** The ball is met: it gets a new path. */
  protected strike(side: Side) {
    const { sport, flight: f, stage, launch, after } = this;
    this.after = undefined;
    this.hitIn = Infinity;
    if (!after) return;
    this.held = false;
    const to = otherOf(side);
    const { meet } = this;
    // Where this one stands now, for the next answer.
    if (meet) {
      this.beat += meet.time;
      this.posts[side] = [Math.abs(meet.a), meet.b, this.beat];
    } else this.beat += 1;
    this.meet = undefined;
    this.landed = false;
    this.length += 1;
    this.hitAt = this.tape.now;
    launch.spin[0] = launch.spin[1] = launch.spin[2] = 0;
    const choice = after.good ? after.shot.choice : after.choice;
    if (after.good) {
      const { shot } = after;
      const slow = side === 1 ? this.level.slow : 1;
      this.lastShot = shot;
      const next = (this.meet = sport.shot(
        this,
        to,
        slow === 1
          ? shot
          : { ...shot, choice: { ...choice, time: choice.time * slow } },
        launch,
      ));
      this.phase = to === 0 ? 'to-you' : 'to-them';
      this.t = 0;
      this.swung = this.fled = false;
      this.barAt = undefined;
      this.send(to, next);
      this.stretch = this.need(to, next);
      if (to === 1) this.decide(shot);
      else this.forget();
      this.habits[side].add(choice.stroke);
      this.happens({
        kind: 'stroke',
        side,
        stroke: choice.stroke,
        quality: shot.quality,
        rally: this.length,
      });
    } else {
      this.trips = after.kind === 'cord';
      sport.fault(this, side, after.b, after.kind, launch);
      const winner = after.kind === 'cord' ? side : to;
      this.fall({
        winner,
        how: after.kind,
        stroke: choice.stroke,
        why:
          after.kind === 'cord'
            ? 'Net cord! It fell over'
            : `${choice.name} ${after.kind === 'net' ? 'into the net' : 'out'}`,
        wait: 1.5,
      });
    }
    f.launch(...launch.v, ...launch.spin);
    sport.struck(this, side, after.good ? after.shot : undefined);
    // The one who has hit goes back to the middle; the other one gets ready.
    stage.p(signOf(side) * sport.home, 0, 0, this.goal[side]);
    if (!this.players[to].busy) this.leap(to, 1.05);
  }

  /** Will the other side get back what `by` has hit? */
  protected decide(shot: Shot, by: Side = 0) {
    const { random, level, foe } = this;
    const { stroke, attack } = shot.choice;
    const chance = comesBack({
      skill: level.skill + foe.skill,
      attack: attack * (shot.loose ? 0.4 : 1),
      quality: shot.quality,
      stretch: this.stretch,
      known: this.habits[by].known(stroke),
    });
    const luck = random();
    if (luck < chance) {
      // Only just got there: what comes back is an invitation.
      this.theirs =
        random() < 0.08 + 0.75 * this.stretch + attack * shot.quality * 0.35
          ? 'loose'
          : 'return';
    } else this.theirs = random() < 0.62 ? 'miss' : 'out';
  }

  /** Half the time in which a click still counts: less for a hard one or far away. */
  private get window() {
    const { choice, quality } = this.lastShot!;
    return (
      this.sport.window *
      this.level.window *
      (1 - 0.35 * this.stretch) *
      (1 - 0.3 * choice.attack * quality)
    );
  }

  /** Somebody has to get to where the ball will be. */
  private send(side: Side, meet: Meet) {
    const m = this.players[side];
    const yaw = this.facing(side);
    // Stand so that the motion's own meeting point lies on the ball's path.
    m.meetPoint(meet.motion, local);
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    this.stage.p(meet.a, meet.b, 0, spot);
    this.goal[side].set(
      spot.x - (c * local.x + s * local.z),
      0,
      spot.z - (-s * local.x + c * local.z),
    );
  }

  facing(side: Side) {
    return this.stage.yaw + (side ? Math.PI : 0);
  }

  /** Where somebody is by the rules (metres from the net, across), at this hit. */
  private whereIs(side: Side): [number, number] {
    const [a, b, when] = this.posts[side]!;
    const { sport } = this;
    const way = Math.hypot(a - sport.home, b);
    if (way < 0.01) return [a, b];
    const run = sport.pace * 0.8 * Math.max(0, this.beat - when - 0.35);
    const k = clamp(run / way, 0, 1);
    return [a + (sport.home - a) * k, b * (1 - k)];
  }
  /** How far they have to stretch for it, 0..1. */
  private need(side: Side, meet: Meet) {
    const { sport } = this;
    const [a, b] = this.whereIs(side);
    return stretchOf(
      Math.hypot(Math.abs(meet.a) - a, meet.b - b),
      meet.time,
      sport.pace * (side ? this.level.run : 1),
      sport.reach,
    );
  }

  /** The rally is decided; the point counts once the ball is down. */
  protected fall(call: Call) {
    this.fallen = call;
  }

  protected award(call: Call) {
    const { winner, how } = call;
    const { stage, rally, rules } = this;
    const score = rally.score;
    point(rally, rules, winner);
    this.last = call;
    this.phase = 'point';
    this.t = 0;
    // A late click belongs to the rally: it must not skip what comes now.
    this.forget();
    this.encore = 0;
    this.fetched = false;
    this.marks.push(winner ? 'them' : 'us');
    if (this.marks.length > 9) this.marks.shift();
    stage.crowd?.react(winner, rally.over || this.length > 9);
    const shout =
      how === 'smash' || how === 'winner'
        ? this.sport.shout[call.stroke]
        : undefined;
    if (shout)
      this.tell(shout, call.why, 'plain', winner === 0 ? 'is-us' : 'is-them');
    else
      this.tell(
        winner === 0 && !this.looksOn
          ? 'Your point'
          : `${ownOf(this.sideName(winner))} point`,
        call.why,
        winner === 0 ? 'good' : 'bad',
      );
    stage.sound('applause', this.players[winner].at, {
      strength: rally.over ? 0.7 : Math.min(0.5, 0.18 + this.length * 0.02),
    });
    this.happens({
      kind: 'point',
      side: winner,
      how,
      stroke: call.stroke,
      rally: this.length,
      score,
    });
    for (const s of [0, 1] as const) {
      const won = s === winner;
      const great = shout !== undefined || this.length > 11;
      this.react(
        s,
        won
          ? how === 'cord'
            ? [SORRY]
            : rally.over || great
              ? PROUD
              : HAPPY
          : great && this.random() < 0.55
            ? FAIR
            : [...SAD, ...(this.sport.moods?.(this, s) ?? [])],
      );
      this.players[s].stand(this.sport.stances.walk);
      this.goal[s].copy(this.players[s].at);
    }
    if (rally.over) return;
    for (const s of [0, 1] as const) {
      const me = score[s] + 1,
        them = score[otherOf(s)];
      const wins =
        (rules.cap !== undefined && me >= rules.cap) ||
        (me >= rules.target && me - them >= 2);
      if (wins) this.happens({ kind: 'match-point', side: s, score });
    }
    if (score[0] === score[1] && score[0] >= rules.target - 1)
      this.happens({ kind: 'deuce', score });
  }
  private matchPoint() {
    const { rules, rally } = this;
    return ([0, 1] as const).find((s) => {
      const me = rally.score[s] + 1,
        them = rally.score[otherOf(s)];
      return (
        !rally.over &&
        ((rules.cap !== undefined && me >= rules.cap) ||
          (me >= rules.target && me - them >= 2))
      );
    });
  }
  private react(s: Side, from: readonly Move[]) {
    const fresh = from.filter((m) => m !== this.mood[s]);
    const list = fresh.length ? fresh : from;
    const m = (this.mood[s] = list[Math.floor(this.random() * list.length)]!);
    this.players[s].play(m);
  }

  // ------------------------------------------------------------------- the frame

  update(dt: number) {
    if (this.done) return;
    if (this.pause.holds(dt)) return;
    this.t += dt * this.rate;
    this.wordLeft -= dt;
    const { phase } = this;
    if (phase === 'menu') this.waits();
    else if (phase === 'walk') this.walks(dt);
    else if (phase === 'end') this.ends(dt);
    else if (phase === 'replay') {
      this.repeats(dt);
      return this.draw();
    } else this.plays(dt);
    this.leaping(dt);
    this.stage.update(dt, this.shown.position);
    this.drawBall(dt);
    if (this.phase !== 'menu' && this.phase !== 'walk') this.tape.record(dt);
    this.film(dt);
    this.draw();
  }

  private waits() {
    const { ctx, stage, players } = this;
    this.arrival.waits(0, stage.athletes, ctx.renderer);
    // Now and then one of them looks at the strings or tries a stroke.
    if (this.t > 3.4) {
      this.t = 0;
      const s = (this.random() < 0.5 ? 0 : 1) as Side;
      if (!players[s].busy) this.react(s, [LOOK_STRINGS, SHADOW, WIPE_BROW]);
    }
  }
  protected walks(dt: number) {
    this.greeting.update(dt);
    if (this.greeting.over || (this.t > 0.4 && this.skips)) this.start();
  }
  /** After the last point: the hands over the net, then the result. */
  protected ends(dt: number) {
    this.greeting.update(dt);
    if (this.t < 1 || !(this.greeting.over || this.skips)) return;
    const w = winnerOf(this.rally, this.rules);
    const [a, b] = this.rally.score;
    this.done = {
      summary: w === 0 ? `You won ${a}–${b}` : `You lost ${a}–${b}`,
      score: { you: a, them: b },
    };
  }

  private plays(dt: number) {
    this.follow();
    const flying = dt * this.rate;
    if (this.phase === 'point') this.rests(dt);
    else this.turns(flying);
    if (this.phase === 'replay' || this.phase === 'end') return;
    this.move(dt);
    this.fly(flying);
    if (this.fallen) {
      const f = this.fallen;
      f.wait -= dt;
      if (this.landed) f.wait = Math.min(f.wait, 0.25);
      if (f.wait <= 0) {
        this.fallen = undefined;
        this.award(f);
      }
    }
  }
  /** The one whose turn it is does something. */
  protected turns(dt: number) {
    const { phase, sport } = this;
    if (phase === 'serve-you') {
      if (this.hitIn === Infinity && this.t > 0.45) {
        const p = this.press(KEEP);
        // Asked for while still on the way: it comes when they stand there.
        if (p && !this.placed) this.early = p.button;
        else if (this.placed && (p || this.early))
          this.serve(
            0,
            sport.serves[p?.button ?? this.early!],
            this.across(this.aim(p?.yaw), 1),
            Math.min(p?.ago ?? 0, dt),
            dt,
          );
      }
    } else if (phase === 'serve-them') {
      this.theirServe(dt);
    } else if (phase === 'to-you' && !this.fallen) this.yourTurn(dt);
    else if (phase === 'to-them' && !this.fallen) this.theirTurn(dt);
  }
  protected theirServe(dt: number, side: Side = 1) {
    if (this.hitIn !== Infinity || this.t <= 1.2 || !this.placed) return;
    const { serves } = this.sport;
    const kind = serves[BUTTONS[Math.floor(this.random() * BUTTONS.length)]!];
    this.serve(side, kind, (this.random() * 2 - 1) * 0.7, 0, dt);
  }
  /** Both stand where the serve finds them. */
  protected get placed() {
    return this.players.every((p, i) => {
      const g = this.goal[i as Side];
      return Math.hypot(g.x - p.at.x, g.z - p.at.z) < 0.3;
    });
  }

  /** Back from the table for this one; false when it is too late for that. */
  protected flee(side: Side) {
    const { sport, meet } = this;
    this.fled = true;
    const later = meet && sport.retreat?.(this, side, meet, this.t);
    if (!later) return false;
    this.meet = later;
    this.send(side, later);
    // One step back is a second more to get there.
    this.stretch *= 0.4;
    this.players[side].relax();
    return true;
  }

  private yourTurn(dt: number) {
    const { meet, ctx, sport, random } = this;
    if (!meet || this.swung) return;
    if (!this.fled && ctx.input.isHeld('moveBack') && this.flee(0)) return;
    const window = this.window;
    const now = this.t - (meet.time - sport.ahead);
    const you = this.players[0];
    const before = meet.motion.contact + 0.12;
    const g = this.goal[0];
    const far = Math.hypot(g.x - you.at.x, g.z - you.at.z);
    const left = meet.time - this.t;
    if (!you.busy && left < before && (far < 0.3 || left < 0.3))
      you.windUp(meet.motion, 0.15);
    const press = this.press();
    const late = press ? now - press.ago : now;
    if (press && late < -window) {
      // Much too early: no stroke yet, there is time for the right one.
      this.say('Too early, wait for it');
      return;
    }
    // It is down, or past you.
    if (this.landed || late > window) {
      you.relax();
      this.barAt = window * 1.3;
      const { choice } = this.lastShot!;
      const hard = choice.attack > 0.5 || this.stretch > 0.35;
      this.fall({
        winner: 1,
        how: hard ? (choice.attack > 0.5 ? 'smash' : 'winner') : 'missed',
        stroke: choice.stroke,
        why: hard ? 'You could not reach it' : 'You missed it',
        wait: 1.5,
      });
      return;
    }
    if (!press) return;
    this.swung = true;
    this.barAt = late;
    const aim = this.aim(press.yaw);
    const quality = qualityOf(late, window);
    const lob =
      sport.lob && meet.coming !== 'high' && ctx.input.isHeld('moveBack')
        ? sport.lob
        : undefined;
    const choice = lob ?? sport.table[meet.coming]![press.button];
    const verdict = judge(choice, quality, late, aim, random());
    const move = sport.move(this, 0, choice, meet);
    // They meet where the ball comes to you, or at once when you are late.
    const wait = Math.max(meet.time - this.t, 0.05 - press.ago);
    you.playFor(move, Math.max(0.03, wait));
    this.stage.sound('swing', you.at, {
      strength: 0.25 + choice.attack * 0.35,
    });
    const b = this.across(aim, quality);
    this.say(
      choice.need > 1
        ? `Too low for a ${choice.name.toLowerCase()}`
        : quality > 0.7
          ? 'Perfect!'
          : `${quality > 0.4 ? 'A bit' : 'Too'} ${late < 0 ? 'early' : 'late'}`,
    );
    // Now and then the tape helps.
    const cord = verdict === 'good' && this.length > 3 && random() < 0.025;
    this.after =
      cord || verdict === 'net' || verdict === 'out'
        ? {
            good: false,
            kind: cord ? 'cord' : (verdict as 'net' | 'out'),
            b,
            choice,
          }
        : {
            good: true,
            shot: {
              choice,
              b,
              quality,
              loose: verdict === 'loose',
              serve: false,
            },
          };
    this.hitIn = Math.max(0, wait + dt);
  }

  protected theirTurn(dt: number, side: Side = 1) {
    const { meet, random, sport, level, foe } = this;
    if (!meet || this.swung) return;
    const left = meet.time - this.t;
    const them = this.players[side];
    const late = this.theirs === 'miss' ? 0.17 : 0;
    if (left > meet.motion.contact + 0.05) return;
    this.swung = true;
    // Their choice: clever as their level, coloured by what they like.
    const [a, b] = this.whereIs(otherOf(side));
    const wide = sport.wide * (b > 0 ? -0.8 : 0.8);
    const quality = 0.62 + random() * 0.36;
    const button = best(
      sport.table[meet.coming]!,
      { a, b, run: sport.pace, reach: sport.reach, skill: 0.9 },
      quality,
      wide,
      this.habits[side],
      foe.likes,
      () => (random() - 0.5) * level.wild,
    );
    const lob =
      sport.lob &&
      meet.coming !== 'high' &&
      this.stretch > 0.45 &&
      random() < 0.6
        ? sport.lob
        : undefined;
    const choice = lob ?? sport.table[meet.coming]![button];
    const move = sport.move(this, side, choice, meet);
    // Too late: the racket comes through behind the ball.
    them.playFor(move, left + late);
    if (late) {
      this.fall(this.missed(side, foe.name));
      return;
    }
    // Clever ones play away from you, the others somewhere.
    const away = random() > level.wild * 1.6 && this.stretch < 0.6;
    const over = away
      ? (b > 0 ? -1 : 1) * (0.45 + random() * 0.45)
      : (random() * 2 - 1) * 0.8;
    const cord = this.length > 3 && random() < 0.02;
    this.after =
      this.theirs === 'out'
        ? {
            good: false,
            kind: random() < 0.55 ? 'net' : 'out',
            b: over,
            choice,
          }
        : cord
          ? { good: false, kind: 'cord', b: over, choice }
          : {
              good: true,
              shot: {
                choice,
                b: over,
                quality,
                loose: this.theirs === 'loose',
                serve: false,
              },
            };
    this.hitIn = left + dt;
  }

  /** `name` on `side` did not get the last shot back. */
  protected missed(side: Side, name: string): Call {
    const { choice, serve } = this.lastShot!;
    const { attack, stroke } = choice;
    return {
      winner: otherOf(side),
      how: serve
        ? 'ace'
        : attack > 0.5
          ? 'smash'
          : this.stretch > 0.3
            ? 'winner'
            : 'missed',
      stroke,
      why:
        attack > 0.5 || this.stretch > 0.3
          ? `${choice.name}: ${name} could not reach it`
          : `${name} missed it`,
      wait: 1.5,
    };
  }

  // ------------------------------------------------------------ between two rallies

  private get great() {
    const c = this.last;
    return (
      c !== undefined &&
      (c.how === 'smash' || c.how === 'winner') &&
      (this.sport.shout[c.stroke] !== undefined || this.length > 9)
    );
  }
  protected fetch() {
    return this.fetching.begin();
  }
  protected rests(dt: number) {
    const skip = this.t > 0.35 && this.skips;
    if (this.rally.over) {
      if (this.great && !this.encore && this.t > 0.9 && !skip)
        return this.again();
      if (this.t > 1.6 || skip) this.finish();
      return;
    }
    if (skip) return this.next();
    if (this.great && !this.encore && this.t > 0.95) return this.again();
    if (this.t < 1.5) return;
    if (!this.fetched) {
      this.fetched = true;
      this.told = undefined;
      if (!this.fetch()) return this.next();
    }
    this.fetching.update(dt);
    if (this.fetching.step === 'done') this.next();
  }
  private finish() {
    const won = winnerOf(this.rally, this.rules) === 0;
    const [a, b] = this.rally.score;
    this.phase = 'end';
    this.t = 0;
    this.carried = undefined;
    this.greeting.begin(false);
    this.stage.crowd?.applaud();
    this.stage.sound('applause', this.stage.p(0, 0, 1, spot), {
      strength: 0.8,
    });
    this.tell(
      won && !this.looksOn
        ? 'You win!'
        : `${this.sideName(won ? 0 : 1)} ${this.wins}`,
      `${a} – ${b}${this.leave && '. Click to go on'}`,
      'plain',
      won ? 'is-us' : 'is-them',
    );
    this.happens({
      kind: 'end',
      side: won ? 0 : 1,
      score: this.rally.score,
    });
  }

  /** The slow repeat of the winning hit. */
  private again() {
    this.phase = 'replay';
    this.encore = Math.max(this.tape.from, this.hitAt - BEFORE);
    this.t = 0;
    const { sport, stage } = this;
    this.streak.clear();
    this.tape.show(this.encore);
    sport.views.encore(this, this.last!.winner, at, look);
    stage.cutTo(at, look);
    // Small and low: the picture belongs to the stroke.
    this.told = undefined;
    this.say(this.leave ? 'Again, slowly · click to skip' : 'Again, slowly', 9);
  }
  protected repeats(dt: number) {
    const { stage, shown, sport } = this;
    this.tape.show(this.encore + this.t * SLOW);
    const fov = sport.views.encore(this, this.last!.winner, at, look);
    stage.film(dt, at, look, fov, 5, 6);
    stage.readable(shown, ...sport.readable);
    this.streak.update(
      dt,
      shown.position.x,
      shown.position.y,
      shown.position.z,
      14,
      this.ctx.camera,
    );
    stage.crowd?.update(dt * SLOW, shown.position, this.ctx.camera);
    if (this.t < REPEAT && !this.skips) return;
    this.phase = 'point';
    this.t = 1;
    this.wordLeft = 0;
    this.streak.clear();
    sport.views.play(this, at, look);
    stage.cutTo(at, look);
  }

  // -------------------------------------------------------------------- the bodies

  private leap(side: Side, v: number) {
    const l = this.leaps[side]!;
    if (jumpAt(l.v, l.t) > 0) return;
    l.v = v;
    l.t = 0;
  }
  private leaping(dt: number) {
    for (const s of [0, 1] as const) {
      const m = this.players[s],
        l = this.leaps[s]!;
      const up = (m.motion as Move | undefined)?.up;
      if (!up) this.leapt[s] = undefined;
      else if (m.t >= up.at && !m.waiting && this.leapt[s] !== m.motion) {
        this.leapt[s] = m.motion;
        this.leap(s, up.v);
      }
      l.t += dt;
      m.hop = jumpAt(l.v, l.t);
    }
  }

  protected move(dt: number) {
    const { sport, phase, stage } = this;
    const between = phase === 'point';
    const { ready, low, walk } = sport.stances;
    this.bounce += dt;
    const down = this.bounce % 0.62 < 0.31;
    for (const s of [0, 1] as const) {
      const m = this.players[s],
        g = this.goal[s];
      const meet =
        this.meet && phase === (s === 0 ? 'to-you' : 'to-them') && !this.fallen
          ? this.meet
          : undefined;
      if (between) {
        if (this.fetched && this.fetching.step !== 'done') continue;
        m.push(dt, 0, 0, 9);
        m.face(dt, this.facing(s), 3);
        continue;
      }
      const d = Math.hypot(g.x - m.at.x, g.z - m.at.z);
      // Feet that a stroke has planted stay where they are.
      const step = m.motion?.tracks.step;
      const planted =
        step !== undefined &&
        Math.max(sample(step, m.t, 1), sample(step, m.t, 2)) > 0.5;
      if (planted || (this.held && this.serving === s && m.busy))
        m.push(dt, 0, 0, 26);
      else if (this.held) {
        // To the serve they walk, further ways with the face ahead.
        sport.round?.(this, m, spot.copy(g));
        walkTo(
          m,
          dt,
          sport.round ? spot.x : g.x,
          sport.round ? spot.z : g.z,
          this.facing(s),
          3.2,
        );
        m.stand(d > 0.5 ? walk : down ? low : ready);
        m.look.copy(this.players[otherOf(s)].at).setY(stage.court.y + 1.35);
        continue;
      } else {
        // Just as fast as it takes to be there in time.
        const left = meet
          ? Math.max(0.1, meet.time - this.t - meet.motion.contact * 0.8)
          : 9;
        const top = meet
          ? clamp((d / left) * 1.5, 1.6, sport.run)
          : sport.pace * 0.85;
        m.go(dt, g.x, g.z, top);
      }
      // Running back one turns the shoulder; for the stroke one is square again.
      const f = this.flight;
      const back =
        meet && meet.time - this.t > 0.45 && d > 0.8
          ? Math.sign(Math.abs(meet.a) - Math.abs(stage.a(m.at.x, m.at.z)))
          : 0;
      m.face(dt, this.facing(s) + (back > 0 ? -0.55 : 0), 7);
      if (!m.busy || m.waiting)
        m.stand(
          meet && (d < 1.2 || meet.time - this.t < 0.7)
            ? sport.waits(meet)
            : down
              ? low
              : ready,
        );
      m.look.set(f.x, f.y, f.z);
    }
  }

  private fly(dt: number) {
    const { flight: f, stage, sport } = this;
    let n = stage.ticker.due(dt);
    if (this.carried) return this.carries(dt);
    if (this.held) {
      const server = this.players[this.serving];
      this.hitIn -= dt;
      server.palm(0, hand);
      const { motion } = server;
      const serving = this.after?.good ? this.after.shot.choice.stroke : '';
      const [leave, up] = sport.toss[serving] ?? [0.14, 0];
      hand.y += sport.ball.radius + 0.012;
      if (motion && this.hitIn < leave) {
        // Out of the hand and to where the racket meets it.
        server.world(server.meetPoint(motion, local), spot);
        const k = clamp(1 - this.hitIn / leave, 0, 1);
        hand.lerpVectors(this.tossed, spot, k);
        hand.y += up * 4 * k * (1 - k);
      } else this.tossed.copy(hand);
      f.place(hand.x, hand.y, hand.z);
      if (this.hitIn > 0) return;
      const late = -this.hitIn;
      f.place(spot.x, spot.y, spot.z);
      this.strike(this.serving);
      // It has been flying for the rest of the frame.
      this.t = late;
      n = Math.floor(late / STEP);
    }
    for (let i = 0; i < n; i += 1) {
      this.hitIn -= STEP;
      if (this.hitIn <= 0) {
        this.strike(this.phase === 'to-you' ? 0 : 1);
        this.t = (n - i + stage.ticker.share) * STEP;
      }
      f.step(STEP);
      sport.touch(this, f);
    }
    // The racket goes to where the ball will be when they meet.
    const m = this.players[this.phase === 'to-you' ? 0 : 1];
    if (this.meet && m.busy && this.after) {
      m.aiming = true;
      const wait = Math.max(0, this.hitIn);
      m.aim.set(f.x + f.vx * wait, f.y + f.vy * wait, f.z + f.vz * wait);
      if (wait > 0.05) stage.p(this.meet.a, this.meet.b, this.meet.h, m.aim);
    }
  }
  /** In a hand or on the strings, on its way back to the serve. */
  private carries(dt: number) {
    const c = this.carried!;
    const { flight: f, sport } = this;
    const who = this.players[c.side];
    c.since += dt;
    if (c.by === 'racket') who.tip(0.47, spot);
    else {
      who.palm(0, spot);
      spot.y += sport.ball.radius + 0.012;
    }
    // A short way from where it was, then it stays.
    const k = clamp(c.since / 0.18, 0, 1);
    hand.set(f.x, f.y, f.z).lerp(spot, k);
    f.place(hand.x, hand.y, hand.z);
  }

  private film(dt: number) {
    const { sport, stage, phase } = this;
    const { views } = sport;
    if (phase === 'menu')
      stage.film(dt, at, look, views.menu(this, at, look), 6);
    else if (phase === 'walk' || phase === 'end')
      stage.film(
        dt,
        at,
        look,
        views.walk(this, phase === 'end' ? 9 : this.t, at, look),
        phase === 'end' ? 1.8 : 3,
      );
    else stage.film(dt, at, look, views.play(this, at, look), 2.8, 3.4);
  }

  private drawBall(dt: number) {
    const { stage, flight: f, shown, sport } = this;
    const { phase } = this;
    shown.visible = phase !== 'menu' && phase !== 'walk' && phase !== 'end';
    if (this.held || this.carried) {
      shown.position.set(f.x, f.y, f.z);
      if (sport.nosed) shown.quaternion.slerp(still.set(1, 0, 0, 0), 0.3);
      this.streak.clear();
    } else {
      stage.show(shown, f, sport.nosed ? { rate: 32, dt } : undefined);
      this.streak.update(
        dt,
        shown.position.x,
        shown.position.y,
        shown.position.z,
        f.speed,
        this.ctx.camera,
      );
    }
    stage.readable(shown, ...sport.readable);
    const { spots } = stage;
    spots.put(
      0,
      f.x,
      f.floor,
      f.z,
      sport.ball.radius * 1.6,
      f.y - f.floor,
      shown.visible ? 0.5 : 0,
    );
    for (const s of [0, 1] as const) {
      const m = this.players[s];
      spots.put(1 + s, m.at.x, stage.court.y, m.at.z, 0.34, m.hop, 0.32);
    }
  }

  // --------------------------------------------------------------------- the screen

  private draw() {
    const { screen, phase, rally, told, sport } = this;
    if (told) screen.big(told.word, told.sub, told.tone, told.sort);
    else screen.big('');
    if (phase === 'menu' || phase === 'walk') {
      screen.duel(undefined);
      screen.keys([]);
      screen.word('');
      screen.bar(undefined);
      return;
    }
    const point = this.matchPoint();
    const running = phase === 'to-you' || phase === 'to-them';
    screen.duel({
      us: {
        name: this.sideName(0),
        score: rally.score[0],
        note: this.serving === 0 ? 'serve' : '',
        on: this.serving === 0,
      },
      them: {
        name: this.sideName(1),
        score: rally.score[1],
        note: this.serving === 1 ? 'serves' : '',
        on: this.serving === 1,
      },
      middle:
        point !== undefined && !running
          ? [
              'Match point',
              point === 0 && !this.looksOn
                ? 'for you'
                : `for ${this.sideName(point)}`,
            ]
          : this.length > 1
            ? [`Rally ${this.length}`, `first to ${this.rules.target}`]
            : [`To ${this.rules.target}`, 'points'],
      last: point !== undefined,
      marks: this.marks,
      colors: [sport.you.bib.color, this.foe.bib?.color ?? this.foe.shirt],
    });
    screen.word(this.wordLeft > 0 ? this.word : this.prompt());
    screen.keys(this.keys());
    this.drawBar();
  }
  /** While there is nothing else to say. */
  protected prompt(): string {
    return this.phase === 'serve-you' && this.hitIn === Infinity
      ? 'Your serve'
      : '';
  }
  private drawBar() {
    const { meet, sport, screen } = this;
    if (this.phase !== 'to-you' || !meet || !this.mine) {
      screen.bar(undefined);
      return;
    }
    const moment = Math.max(0.1, meet.time - sport.ahead);
    const { window } = this;
    const w = (s: number) => clamp(GREEN_AT * (1 + s / moment), 0, 1);
    screen.bar({
      bat: true,
      fair: [w(-window * 0.85), w(window * 0.85)],
      green: [w(-window * 0.32), w(window * 0.32)],
      needle: w(this.barAt ?? this.t - moment),
    });
  }
  private keys(): readonly Key[] {
    const { sport, phase, meet } = this;
    if (!this.mine) return [];
    if (phase === 'serve-you' && this.hitIn === Infinity) return this.serveKeys;
    if (phase !== 'to-you' || !meet || this.fallen || this.swung) return [];
    if (this.keysFor === meet) return this.keyList;
    this.keysFor = meet;
    const row = sport.table[meet.coming]!;
    const [a, b] = this.whereIs(1);
    const tip = best(
      row,
      {
        a,
        b,
        run: sport.pace * this.level.run,
        reach: sport.reach,
        skill: this.level.skill,
      },
      // As well as somebody hits it who is not perfect.
      0.66,
      sport.wide * (b > 0 ? -0.8 : 0.8),
      this.habits[0],
    );
    const flee = sport.lob && meet.coming !== 'high' && this.stretch > 0.45;
    this.keyList = [
      ...BUTTONS.map((k) => ({
        key: KEY[k],
        text: row[k].name,
        tip: k === tip && !flee,
      })),
      ...(sport.lob
        ? [{ key: 'S', text: 'Hold: lob', tip: Boolean(flee) }]
        : []),
    ];
    return this.keyList;
  }
  /**
   * What the strip under the picture leaves out: the strokes stand there, over
   * the bar, because one has to read them while the ball comes.
   */
  private around(): NonNullable<MiniGameHud['keys']> {
    switch (this.phase) {
      case 'walk':
        return SKIP;
      case 'replay':
        return SKIP;
      case 'point':
        return this.rally.over ? GO_ON : NEXT;
      case 'end':
        return GO_ON;
      case 'serve-them':
        return PAUSE;
      default:
        return AIM;
    }
  }
  private readonly serveKeys: readonly Key[];
  private keysFor: Meet | undefined;
  private keyList: readonly Key[] = [];

  hud(): MiniGameHud {
    const { sport, phase, rally } = this;
    const [a, b] = rally.score;
    const paused = this.pause.hud(
      sport.title,
      phase === 'menu'
        ? 'The match has not begun yet.'
        : `You ${a} – ${b} ${this.foe.name}, first to ${this.rules.target}.`,
    );
    if (paused) return paused;
    if (phase === 'menu')
      return {
        own: true,
        score: sport.title,
        status: '',
        help: 'Arrow keys and Enter work too',
        setup: this.settings(),
      };
    return {
      own: true,
      score: `You ${a} – ${b} Them`,
      status:
        phase === 'serve-you'
          ? this.looksOn
            ? `${this.sideName(0)} serves`
            : 'Your serve'
          : phase === 'serve-them'
            ? `${this.foe.name} serves`
            : phase === 'point' || phase === 'end'
              ? `${this.told?.word ?? 'Next point'}`
              : phase === 'to-you' && !this.fallen && !this.looksOn
                ? 'Your turn: hit when the needle is in the green'
                : `Rally ${this.length}`,
      keys: this.around(),
      help: 'Hit when the needle is in the green: left, right mouse or Space are three strokes · aim with the mouse or A and D · Esc: pause',
    };
  }

  result() {
    return this.done;
  }

  /** For tests. */
  get state() {
    const { meet, sport } = this;
    return {
      /** Seconds to the right moment for a click. */
      left:
        this.phase === 'to-you' && meet && !this.fallen
          ? meet.time - sport.ahead - this.t
          : undefined,
      tip: this.keyList.find((k) => k.tip)?.key,
      coming: meet?.coming,
      held: this.held,
      busy: this.hitIn < Infinity,
      ring: this.ring.position,
      score: this.rally.score,
      placed: this.placed,
      fallen: this.fallen?.why,
      leftHand: this.leftHand,
    };
  }

  dispose() {
    this.ringLook.dispose();
    this.screen.dispose();
    this.stage.dispose();
  }
}

type KeyLines = NonNullable<MiniGameHud['keys']>;
const PAUSE: KeyLines = [['Esc', 'pause']];
// Short words only: a wider bar would cover his points at the right end of the strip.
const AIM: KeyLines = [['Mouse', 'aim'], ...PAUSE];
const SKIP: KeyLines = [['Click', 'skip'], ...PAUSE];
const NEXT: KeyLines = [['Click', 'next'], ...PAUSE];
const GO_ON: KeyLines = [['Click', 'go on'], ...PAUSE];

const KEY: Readonly<Record<Button, string>> = {
  left: 'left',
  right: 'right',
  soft: 'Space',
};
