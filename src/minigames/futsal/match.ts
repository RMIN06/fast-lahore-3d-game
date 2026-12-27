import { Vector3 } from 'three';
import type { Mesh } from 'three';
import { z } from 'zod';
import type { Look } from '../../systems/input-map';
import { aimWithMouse, freeMouse } from '../../state/mouse-lock';
import { readKept, writeKept } from '../../systems/keep';
import { CommentaryVoice, stylesOf } from '../../world/commentary-voice';
import { lighterPicture } from '../cricket/sharpness';
import { Charger } from '../kit';
import type {
  MiniGameContext,
  MiniGameHud,
  MiniGameResult,
  Session,
  SetupHud,
  Vec3,
} from '../types';
import { Arrival, Athlete, sample } from '../sports/athlete';
import type { Motion, Stance } from '../sports/athlete';
import { Booth, savedStyle, savedVoice } from '../sports/commentary-setup';
import { futsalCourt, toEdge } from '../sports/courts';
import { BALLS, Flight, STEP, meetPlane, solveLaunch } from '../sports/flight';
import type { Meeting } from '../sports/flight';
import { Path, carry } from '../sports/keeping';
import {
  CATCH,
  EASY,
  FUTSAL_READY,
  PICK_UP,
  SAVE_LOW,
  THROW,
} from '../sports/motion';
import { CLAP } from '../sports/motion-cricket';
import * as F from '../sports/motion-futsal';
import { Pause } from '../sports/pause';
import { Stage, clamp, ease } from '../sports/stage';
import type { Key } from '../sports/tv';
import { gifted, OURS, THEIRS } from './cast';
import { KEEPER_COLORS, kitOf, TEAM_COLORS } from './colors';
import { Commentary } from './commentary';
import { Entrance } from './entrance';
import { feedback } from './events';
import type { FutsalEvent, Kicked, Said, Who } from './events';
import { crossed, ruling } from './lines';
import type { Out } from './lines';
import { Marks } from './marks';
import { Party } from './party';
import { Pitch } from './pitch';
import {
  AIR,
  KICKS,
  POWER,
  TOP,
  falls,
  passFor,
  shotFor,
  verdictOf,
} from './plays';
import { Referee } from './referee';
import { Replay } from './replay';
import {
  AWAY,
  RESTART_NAME,
  attacks,
  clockText,
  goal,
  late,
  matchSummary,
  newMatch,
  other,
  resume,
  stop,
  tick,
} from './rules';
import type { Match, RestartKind, Team } from './rules';
import { FutsalScreen } from './screen';
import { Shelters } from './shelters';
import {
  SKILLS,
  decide,
  keepAway,
  lane,
  newChoice,
  places,
  space,
} from './think';
import type { Asking, Body, Field, Level, Skill } from './think';

// A futsal match, 3 v 3 or 5 v 5, against students. The ball is only ever
// moved by touches: dribbling is a row of small pushes, a shot happens when the
// foot gets there, and a save when hands meet the ball.
// rules.ts keeps the time and the score, lines.ts sees when the ball is out,
// think.ts decides for the others; here it is all played.

export { KEEPER_COLORS, TEAM_COLORS };

/** How near the ball must be for a kick, and to be controlled. */
const KICK_REACH = 1.35;
const CONTROL = 0.95;
/** Two bodies are never nearer than this (m, middle to middle) ... */
const BODY = 0.66;
/** ... and give way to each other from here on. */
const ROOM = 0.75;
/** A click or release this much too early still counts (s). */
const EARLY = 0.35;
/** From letting go of the button to the ball leaving the foot (s). */
const SHOT_DELAY = 0.06;
const PASS_DELAY = 0.06;
/** Running without a key, and with Shift; the others run 4.1 to 4.8. */
const PACE = { walk: 4.2, sprint: 5.2 } as const;
/** With the leg drawn back for a shot, and just after a feint. */
const AIMING = { walk: 3.1, sprint: 3.7 } as const,
  BURST = { walk: 5.3, sprint: 6 } as const;
/** A slide: seconds until he stands again, and how fast it begins (m/s). */
const SLIDE = 1.6,
  SLIDES = 6.2;
/** The camera: metres behind you, above the ground, and its angle. */
const BACK = 5.9,
  CLOSER = 4.7,
  HIGH = 2.95,
  FOV = 41;
/** The keys are shown for so many seconds of play. */
const KEYS = 45;
/** The view turns by itself when the mouse has rested this long (s). */
const RESTED = 1.1;
/** Full time is seen for a moment before the result card comes. */
const OUTRO = 3,
  LAST_WORDS = 5;
const RUBBER = 0x24241f;

/** The kick a foot is on its way to. */
interface Kick {
  what: 'shot' | 'pass' | 'tackle';
  how: Kicked;
  /** Where the ball shall go. */
  x: number;
  y: number;
  z: number;
  speed: number;
  /** Seconds until the foot is there. */
  wait: number;
}

export interface Man {
  /** Number in the list of all. */
  n: number;
  /** For everybody who is told about it. */
  id: Who;
  /** Times the speed of his shots. */
  hard: number;
  /** Seconds since he slid into a tackle; below 0: he stands. */
  slide: number;
  slid: boolean;
  /** Sent the wrong way: so long he cannot follow (s). */
  stun: number;
  /** Seconds he has been standing still with the ball. */
  still: number;
  who: Athlete;
  team: Team;
  you: boolean;
  keeper: boolean;
  skill: Skill;
  /** Place at the kick-off for a team that attacks +a. */
  home: readonly [number, number];
  /** Hands off the ball for this long. */
  cool: number;
  /** Seconds to the next decision and to the next touch of the ball. */
  think: number;
  touch: number;
  /** How long this player has been nearer to the ball than its owner. */
  near: number;
  /** Where to run and how fast. */
  goal: Vector3;
  top: number;
  kick: Kick;
  kicking: boolean;
  /** Keeper: time left before reacting, and the save that is on. */
  react: number;
  saving: boolean;
}

export interface MatchPlan {
  size: 3 | 5;
  /** Seconds of a half and how good the others are; left out: you are asked. */
  half?: number;
  level?: Level;
  /** Which time is chosen when you are asked; left out: that of last time. */
  time?: number;
  /** Seconds of golden goal after a draw. */
  extra: number;
  /** Penalties, when it is still level after that. */
  shootout?: (level: Level) => Session;
  /** The computer plays for you too (tests). */
  auto?: boolean;
}

/** Places at the kick-off, keeper first, for a team that attacks `dir`. */
export function formation(
  n: number,
  dir: 1 | -1,
  half: number,
): [number, number][] {
  const field: [number, number][] =
    n === 3
      ? [
          [0.45, -3],
          [0.15, 3],
        ]
      : [
          [0.55, -4],
          [0.55, 4],
          [0.2, -2.5],
          [0.1, 2.5],
        ];
  return [
    [-dir * (half - 0.8), 0],
    ...field.map(([a, b]): [number, number] => [-dir * half * a, b * dir]),
  ];
}

const p = new Vector3(),
  q = new Vector3(),
  at = new Vector3(),
  look = new Vector3();
const meeting: Meeting = { time: 0, x: 0, y: 0, z: 0 };
const target: Vec3 = [0, 0, 0],
  v: Vec3 = [0, 0, 0],
  spin: Vec3 = [0, 0, 0];
const gone: Out = { over: 'side', s: 1, a: 0, b: 0, h: 0 };
const choice = newChoice();

const HALVES = [45, 120, 300, 600] as const;
const TIMES = ['2 x 45 s', '2 x 2 min', '2 x 5 min', '2 x 10 min'];
const LEVELS = ['easy', 'normal', 'hard'] as const;
const VOICES = stylesOf('futsal');
const SETUP = 'futsal-setup';
const setupSchema = z.object({
  time: z.number().int().min(0).max(3),
  level: z.number().int().min(0).max(2),
});
const HELP =
  'WASD run · Shift sprint · Hold left mouse and let go in the green: shoot · Right mouse: pass, or ask for the ball · Space: feint · F: tackle, with Shift: slide · E: change player · Esc: pause';
const SKIP: readonly Key[] = [{ key: 'left', text: 'Go on' }];
const NOTHING: readonly Key[] = [];
const WITH: readonly Key[] = [
  { key: 'left', text: 'Hold: shoot' },
  { key: 'right', text: 'Pass' },
  { key: 'Space', text: 'Feint' },
  { key: 'Shift', text: 'Sprint' },
];
const DEAD: readonly Key[] = [
  { key: 'right', text: 'Pass' },
  { key: 'left', text: 'Hold: kick' },
];
const FRIEND: readonly Key[] = [
  { key: 'right', text: 'Ask for the ball' },
  { key: 'E', text: 'Change player' },
];
const LOOSE: readonly Key[] = [
  { key: 'left', text: 'Shoot' },
  { key: 'right', text: 'Pass' },
];
const AGAINST: readonly Key[] = [
  { key: 'F', text: 'Tackle' },
  { key: 'Shift + F', text: 'Slide' },
  { key: 'E', text: 'Change player' },
];
const TONE = { us: 'good', them: 'bad', plain: 'plain' } as const;
const NOBODY = { color: '#16171b', number: 0 } as const;

/** Touches while running: across the body, away from it, straight on. */
const TOUCH: readonly (readonly [Motion, Motion])[] = [
  [F.TOUCH_INSIDE, F.TOUCH_INSIDE_L],
  [F.TOUCH_OUTSIDE, F.TOUCH_OUTSIDE_L],
  [F.TOUCH_AHEAD, F.TOUCH_AHEAD_L],
];
const TOUCHES = new Set<Motion>(TOUCH.flat());

/** The middle of a body: in a dive it is far from the feet. */
export function hips(who: Athlete, out: Vector3) {
  const { x, z } = who.posture.hip;
  const c = Math.cos(who.yaw),
    n = Math.sin(who.yaw);
  return out.set(who.at.x + c * x + n * z, who.at.y, who.at.z - n * x + c * z);
}

export class FutsalMatch implements Session {
  readonly stage: Stage;
  readonly pitch: Pitch;
  readonly ball = new Flight(BALLS.futsal);
  readonly men: Man[] = [];
  readonly screen = new FutsalScreen();
  /** Everything that happens passes here once (events.ts). */
  onEvent: ((e: FutsalEvent) => void) | undefined;
  private readonly voice = new CommentaryVoice('futsal', savedStyle(VOICES));
  /** What the commentators say. */
  readonly talk = new Commentary(savedVoice(), this.voice, undefined, true);
  private readonly booth = new Booth(this.talk, this.voice, VOICES);
  private readonly people = new Map<string, Athlete>();
  /** Those who are on the court now, with the referee. */
  private readonly playing: Athlete[] = [];
  private readonly pause: Pause;
  private readonly entrance: Entrance;
  private readonly referee: Referee;
  private readonly replay: Replay;
  private readonly shelters: Shelters;
  private readonly moves: F.Variants;
  private readonly sharpAgain: () => void;
  /** When somebody does something small next (s). */
  private lively = 1;
  private party: Party | undefined;
  private level: Level = 'normal';
  private chosen = { time: 1, level: 1 };
  /** The screen before the match is open; then both sides walk in. */
  private sets = false;
  private intro = false;
  private readonly arrival = new Arrival();
  private coming = false;
  readonly match: Match;
  /** The one you are now (E changes it). */
  you!: Man;
  /** What happened so far, for tests. */
  readonly tally = {
    shots: 0,
    passes: 0,
    saves: 0,
    kickin: 0,
    corner: 0,
    clearance: 0,
    free: 0,
    kickoff: 0,
    late: 0,
  };
  private readonly bodies: Body[] = [];
  private readonly field: Field;
  private goals: Float32Array;
  private readonly shown: Mesh;
  private readonly path: Path;
  private readonly marks: Marks;
  private readonly charger = new Charger(0.8);
  private readonly half: number;
  /** Who has the ball at the feet, and which keeper holds it. */
  private owner: Man | undefined;
  private holder: Man | undefined;
  /** Who kicked the ball last, and which team touched it last. */
  private kicker: Man | undefined;
  private last: Team = 0;
  /** Nobody has touched the ball since this restart. */
  private direct: RestartKind | undefined;
  /** Seconds a shot may still be on its way. */
  private shot = 0;
  private holding = 0;
  private planning = 0;
  private sorting = 0;
  /** Of each team: who goes for the ball. */
  private readonly first: [Man | undefined, Man | undefined] = [
    undefined,
    undefined,
  ];
  /** How long you have not gone for a ball that is yours to get. */
  private lazy = 0;
  /** You asked for the ball: seconds left. */
  private call = 0;
  /** A pass clicked a little too early: seconds left, and its view. */
  private early = 0;
  private readonly earlyLook: Look = { yaw: 0, pitch: 0 };

  // A restart: who takes it and how far that is.
  private taker: Man | undefined;
  private job: 'ball' | 'spot' | 'down' = 'ball';
  private carried = false;
  /** The ball rolls to its place by itself (yours to take). */
  private homing = false;
  private since = 0;
  private patience = 0;

  // The ball before the present step (court metres).
  private wasA = 0;
  private wasB = 0;
  private wasH = 0;

  private message = '';
  private tone: 'us' | 'them' | 'plain' = 'plain';
  private messageTime = 0;
  /** Two to five words about the last thing you did. */
  private told: Said | undefined;
  private toldTime = 0;
  /** What a friend shouts. */
  private shout = '';
  private shoutTime = 0;
  /** Who gave the last pass to his own side. */
  private passer: Man | undefined;
  private shotFrom: Man | undefined;
  private shotHow: Kicked = 'laces';
  private shotFar = 0;
  /** Seconds since the last shot left the foot. */
  private shotAgo = 9;
  private posted = false;
  private counted = 11;
  /** Feints: until the next one, how many lately, and the run after it. */
  private feintIn = 0;
  private feints = 0;
  private burst = 0;
  private spaced = false;
  /** The view: when the mouse moved last, and the tilt it had. */
  private rested = 0;
  private yawWas = 0;
  private pitchWas = 0;
  private tilt = 0;
  private fov = FOV;
  private outro = 0;
  private done: MiniGameResult | undefined;
  private inner: Session | undefined;
  /** Direction your player runs or looks. */
  private heading = 0;
  /** The camera follows this smoothed place; its direction is never late. */
  private readonly eye = new Vector3();
  private back = BACK;

  constructor(
    private readonly ctx: MiniGameContext,
    private readonly plan: MatchPlan,
  ) {
    const stage = (this.stage = new Stage(
      ctx,
      futsalCourt(ctx.venue),
      12,
      true,
    ));
    this.pitch = new Pitch(stage);
    stage.watch('futsal');
    stage.equip('futsal', () => {
      const { score, clock, half } = this.match;
      return {
        left: String(score[0]),
        right: String(score[1]),
        line: `${half === 3 ? 'Extra time' : half === 2 ? '2nd half' : '1st half'}  ${clockText(clock)}`,
      };
    });
    this.half = this.pitch.half;
    this.field = {
      half: this.half,
      side: stage.court.width / 2,
      post: this.pitch.lines.post,
    };
    this.match = newMatch(plan.half ?? HALVES[1], plan.extra);
    this.moves = new F.Variants(ctx.random);
    stage.hidePlayer();
    stage.enclose();
    this.shown = stage.shop.ball('futsal');
    stage.root.add(this.shown);
    this.marks = new Marks(stage.root, AWAY);
    this.ball.floor = stage.court.y;
    this.ball.onGround = (speed) => {
      if (speed < 0.8) return;
      stage.sound('ball-bounce', this.ball, {
        ball: 'futsal',
        surface: 'turf',
        strength: clamp(speed / 8, 0.08, 0.8),
      });
      if (speed > 3)
        stage.dust.crumbs(
          this.ball.x,
          stage.court.y,
          this.ball.z,
          0.25,
          RUBBER,
          ctx.random,
        );
    };
    this.path = new Path(this.ball);
    this.goals = new Float32Array(0);
    const black = this.body('referee', 'student_m4', '#16171b', F.REFEREE, {
      ...NOBODY,
    });
    this.referee = new Referee(black, stage, this.pitch.lines.side, this.half);
    this.entrance = new Entrance(stage, black);
    this.shelters = new Shelters(stage);
    this.replay = new Replay(() => this.playing);
    this.sharpAgain = ctx.renderer ? lighterPicture() : () => {};
    this.pause = new Pause(
      ctx,
      () => [
        ['Restart', () => this.again()],
        ['Change the match', () => this.open()],
        ...this.booth.picks(() => this.pause.show()),
      ],
      () => !this.sets,
    );
    this.cast(plan.size);
    this.setLevel(plan.level ?? 'normal');
    this.charger.reset(ctx.input);
    this.lineUp();
    if (!plan.half || !plan.level) {
      const kept = readKept(SETUP, setupSchema, { time: 1, level: 1 });
      this.chosen = { ...kept, time: plan.time ?? kept.time };
      this.open();
    }
  }

  /** Somebody of this person's looks. */
  private body(
    id: string,
    person: (typeof OURS)[number]['person'],
    shirt: string,
    stance: Stance,
    bib: { color: string; number: number },
    stripe = '#3a3d46',
  ): Athlete {
    const { stage } = this;
    const who = new Athlete(
      stage.players.figure({
        id: `futsal-${id}`,
        body: 'male',
        person,
        shirt,
        bib: bib.number ? bib : undefined,
        pants: { color: '#1d222c', stripe },
      }),
      stance,
    );
    stage.athletes.push(who);
    stage.root.add(who.root);
    return who;
  }

  /** Both sides with `size` players; who has been made stays for later. */
  private cast(size: 3 | 5) {
    const { stage, men, bodies, people } = this;
    this.size = size;
    this.letGo();
    for (const who of people.values()) who.root.visible = false;
    men.length = bodies.length = 0;
    for (const team of [0, 1] as const)
      for (let i = 0; i < size; i += 1) {
        const you = team === 0 && i === size - 1;
        const keeper = i === 0;
        const p = you ? undefined : (team ? THEIRS : OURS)[i]!;
        const key = you ? 'you' : `${team}-${i}`;
        const kit = kitOf(team, keeper, p?.number ?? 10);
        let who = people.get(key);
        if (!who) {
          who = p
            ? this.body(
                key,
                p.person,
                kit.color,
                keeper ? F.KEEPER_SET : FUTSAL_READY,
                kit,
                TEAM_COLORS[team],
              )
            : stage.athlete('futsal-you', kit.color, FUTSAL_READY, 'you', kit, {
                color: '#1d222c',
                stripe: TEAM_COLORS[team],
              });
          people.set(key, who);
        }
        who.root.visible = true;
        men.push({
          n: men.length,
          id: { name: p?.name ?? 'You', team, you, keeper },
          hard: p?.hard ?? 1,
          slide: -1,
          slid: false,
          stun: 0,
          still: 0,
          who,
          team,
          you,
          keeper,
          skill: SKILLS.normal,
          home: formation(size, 1, this.half)[i]!,
          cool: 0,
          think: 0,
          touch: 0,
          near: 0,
          goal: new Vector3(),
          top: 0,
          kick: {
            what: 'pass',
            how: 'inside',
            x: 0,
            y: 0,
            z: 0,
            speed: 0,
            wait: 0,
          },
          kicking: false,
          react: 0,
          saving: false,
        });
        bodies.push({ a: 0, b: 0, va: 0, vb: 0, team, keeper, you });
      }
    this.playing.length = 0;
    this.playing.push(...men.map((m) => m.who), this.referee.who);
    this.goals = new Float32Array(men.length * 2);
    this.you = men[size - 1]!;
  }
  private size: 3 | 5 = 3;

  // ---------------------------------------------------------- before the match

  /** Opens the screen on which everything can be set. */
  private open() {
    this.pause.close();
    this.myself();
    this.sets = true;
    this.intro = false;
    this.party = undefined;
    this.screen.again(false);
    const { match } = this;
    Object.assign(match, newMatch(match.halfSeconds, match.extra));
    this.lineUp();
    this.talk.begin();
    freeMouse();
  }
  private settings(): SetupHud {
    const { chosen, size } = this;
    return {
      title: 'Play futsal',
      lead: 'Two halves with a referee. Whoever has more goals at the end wins.',
      rows: [
        {
          id: 'players',
          label: 'Players',
          options: ['3 v 3', '5 v 5'],
          at: size === 3 ? 0 : 1,
        },
        { id: 'time', label: 'Time', options: TIMES, at: chosen.time },
        {
          id: 'level',
          label: 'Level',
          options: ['Easy', 'Normal', 'Hard'],
          at: chosen.level,
        },
        ...this.booth.rows(),
      ],
      go: 'Kick off',
      foes: {
        title: 'The others',
        names: THEIRS.slice(0, size).map((p) => [p.name, p.note] as const),
      },
    };
  }
  act(id: string) {
    if (this.inner) return this.inner.act?.(id);
    if (!this.sets) return;
    if (id === 'go') return this.begin();
    const [row, to] = id.split(':');
    const i = Number(to);
    if (this.booth.act(row, i)) return;
    if (row === 'players') {
      this.cast(i ? 5 : 3);
      return this.lineUp();
    }
    if (row === 'time' && HALVES[i]) this.chosen.time = i;
    else if (row === 'level' && LEVELS[i]) this.chosen.level = i;
    else return;
    writeKept(SETUP, this.chosen);
  }
  /** Everything is set: walk in, then the first kick-off. */
  private begin() {
    const { ctx, match, plan, chosen } = this;
    this.sets = false;
    // An old click must not end the entrance at once.
    this.skips();
    match.halfSeconds = HALVES[chosen.time]!;
    // A short match has a short golden goal.
    match.extra = chosen.time === 0 ? Math.min(30, plan.extra) : plan.extra;
    this.setLevel(LEVELS[chosen.level]!);
    aimWithMouse(ctx);
    this.again(!ctx.renderer);
    if (!ctx.renderer) return;
    this.intro = true;
    const side = (team: Team) =>
      this.men
        .filter((m) => m.team === team)
        .sort((a, b) => Number(b.you) - Number(a.you))
        .map((m) => m.who);
    this.entrance.begin(side(0), side(1).reverse());
    this.shown.visible = false;
    this.tell({ type: 'walkin' });
  }
  /** Into your own body again, if you went on as a friend (E). */
  private myself() {
    if (this.you.who === this.people.get('you')) return;
    this.cast(this.size);
    this.setLevel(this.level);
  }
  /** The same match from the start. */
  private again(loud = true) {
    const { match, ctx } = this;
    this.pause.close();
    this.myself();
    this.goalTime = 0;
    Object.assign(match, newMatch(match.halfSeconds, match.extra));
    this.party = undefined;
    this.intro = false;
    this.shown.visible = true;
    this.screen.again(false);
    this.told = undefined;
    this.message = '';
    this.outro = 0;
    this.scorers.length = 0;
    this.counted = 11;
    for (const k of Object.keys(this.tally) as (keyof typeof this.tally)[])
      this.tally[k] = 0;
    this.charger.reset(ctx.input);
    this.talk.begin();
    this.lineUp();
    if (loud) this.whistle();
  }
  /** The two files walk to the middle; a click goes on. */
  private walkIn(dt: number) {
    const { entrance, stage } = this;
    entrance.update(dt);
    stage.update(dt, this.ball);
    this.draw(dt);
    if (!entrance.over && !this.skips()) return;
    this.intro = false;
    this.shown.visible = true;
    this.lift = true;
    this.lineUp();
    this.whistle();
  }
  /** The button that went on is still down: letting it go is no shot. */
  private lift = false;
  private skips() {
    const { input } = this.ctx;
    let hit = false;
    for (const a of ['primary', 'jump', 'secondary'] as const)
      hit = input.consume(a) || hit;
    return hit;
  }

  /** Esc: the match waits. */
  escape(): boolean {
    if (this.done) return false;
    if (this.inner) return this.inner.escape?.() ?? false;
    this.talk.silence();
    return this.pause.toggle();
  }
  get quit(): boolean {
    return this.inner?.quit ?? this.pause.left;
  }

  /** Everything worth a word goes through here. */
  private tell(e: FutsalEvent) {
    this.onEvent?.(e);
    this.talk.hear(e);
    const said = feedback(e);
    if (said) {
      this.told = said;
      this.toldTime = 1.5;
    }
  }

  get freeMovement() {
    if (this.inner) return this.inner.freeMovement;
    return !this.sets && !this.intro && !this.party;
  }
  get ownsCamera() {
    return this.inner?.ownsCamera ?? true;
  }
  get pace() {
    if (this.inner) return this.inner.pace;
    if (this.burst > 0) return BURST;
    return this.charger.value > 0.1 && this.owner === this.you ? AIMING : PACE;
  }

  private setLevel(level: Level) {
    // Your friends are always as good as normal students.
    this.level = level;
    for (const m of this.men)
      m.skill = gifted(
        SKILLS[m.team ? level : 'normal'],
        m.id.you
          ? undefined
          : (m.team ? THEIRS : OURS)[m.n - (m.team ? this.size : 0)],
      );
  }

  /** The way a team attacks: +1 or −1 along the court. */
  private dir(team: Team) {
    return attacks(this.match, team);
  }
  /** Does the computer move this one? */
  private ai(m: Man) {
    return !m.you || this.plan.auto === true;
  }

  private setBall(x: number, y: number, z: number, rolling = true) {
    const { ball, stage } = this;
    ball.place(x, y, z);
    ball.rolling = rolling;
    this.pitch.placed(ball);
    this.wasA = stage.a(x, z);
    this.wasB = stage.b(x, z);
    this.wasH = y - stage.court.y;
    this.planning = 0;
  }

  /** Who has the ball at the feet. */
  get feet() {
    return this.owner;
  }
  /** Lays the ball down somewhere (court metres), free for everybody. */
  drop(a: number, b: number) {
    this.owner = undefined;
    this.stage.p(a, b, this.ball.spec.radius, p);
    this.setBall(p.x, p.y, p.z);
  }

  private letGo() {
    this.owner = this.holder = this.taker = this.kicker = undefined;
    this.first[0] = this.first[1] = undefined;
    this.carried = this.homing = false;
    this.shot = this.since = this.patience = 0;
    this.direct = undefined;
    this.passer = this.shotFrom = undefined;
    for (const m of this.men) {
      m.slide = -1;
      m.stun = m.still = 0;
      m.kicking = false;
      m.near = m.touch = 0;
      m.react = 0;
    }
  }

  /** Everybody to their places for a kick-off. */
  private lineUp() {
    const { stage, ball, match, ctx, half } = this;
    const team = match.kickoff;
    this.letGo();
    stage.p(0, 0, ball.spec.radius, p);
    this.setBall(p.x, p.y, p.z);
    const taker =
      team === 0
        ? this.you
        : this.men.filter((m) => m.team === 1 && !m.keeper).at(-1)!;
    for (const m of this.men) {
      const dir = this.dir(m.team);
      const a = m === taker ? -dir * 1.1 : m.home[0] * dir,
        b = m === taker ? 0 : m.home[1] * dir;
      stage.p(a, b, 0, p);
      m.who.stand(m.keeper ? F.KEEPER_SET : FUTSAL_READY);
      m.who.place(p.x, stage.court.y, p.z, stage.yawTo(a, b, 0, 0));
      m.goal.copy(p);
      m.cool = 0;
      m.think = ctx.random() * 0.3;
      m.saving = false;
      m.top = 0;
      if (m.you) {
        ctx.player.teleport([p.x, stage.court.y, p.z]);
        // Look at the goal you attack.
        const yaw = stage.yawTo(a, b, dir * half, 0);
        ctx.player.setYaw(yaw);
        this.heading = yaw;
        this.eye.copy(p);
        this.tilt = this.pitchWas = 0;
        this.yawWas = yaw;
      }
    }
    stop(match, 'kickoff', team, 0, 0).ready = true;
    this.tally.kickoff += 1;
    this.taker = taker;
    taker.think = 0.8 + ctx.random() * 0.5;
    this.back = BACK;
    this.fov = FOV;
    this.replay.clear();
    this.referee.place();
    this.referee.signal('kickoff', this.dir(team));
    this.camera(0, ctx.player.yaw(), 0, at, look);
    stage.cutTo(at, look);
    this.tell({ type: 'kickoff', team, half: match.half });
  }

  private say(
    text: string,
    tone: 'us' | 'them' | 'plain' = 'plain',
    time = 2.2,
  ) {
    this.message = text;
    this.tone = tone;
    this.messageTime = time;
  }
  private whistle(strength = 0.6, long = false) {
    this.stage.sound(long ? 'whistle-long' : 'whistle', this.ball, {
      strength,
    });
  }

  // --------------------------------------------------------------- restarts

  /** The referee stopped play: the ball goes to `team` at (a, b). */
  private award(kind: RestartKind, team: Team, a: number, b: number) {
    const { match, men } = this;
    this.letGo();
    stop(match, kind, team, a, b);
    this.tally[kind] += 1;
    this.job = 'ball';
    this.whistle(kind === 'kickin' ? 0.45 : 0.6);
    this.referee.signal(kind, this.dir(team));
    this.tell({ type: 'restart', kind, team });
    this.say(
      `${RESTART_NAME[kind]} ${team === 0 ? 'for you' : 'for them'}`,
      team === 0 ? 'us' : 'them',
    );
    if (kind === 'clearance')
      this.taker = men.find((m) => m.team === team && m.keeper);
    else {
      this.stage.p(a, b, 0, p);
      let best: Man | undefined,
        least = Infinity;
      for (const m of men) {
        if (m.team !== team || m.keeper) continue;
        // You take it when you are about as near as the others.
        const d = this.distance(m, p.x, p.z) - (m.you && !this.ai(m) ? 3 : 0);
        if (d < least) {
          least = d;
          best = m;
        }
      }
      this.taker = best;
    }
    for (const m of men) m.think = this.ctx.random() * 0.2;
    this.sorting = 0;
  }

  /** The ball has been kicked: everything goes on. */
  private live(by: Man) {
    const r = this.match.restart;
    if (!r) return;
    this.direct = r.kind;
    this.stage.p(r.a, r.b, 0, p);
    // Who stood too near has no use of it.
    for (const m of this.men)
      if (m.team !== r.team && this.distance(m, p.x, p.z) < AWAY - 0.4)
        m.cool = 0.8;
    by.cool = r.kind === 'kickoff' ? 0.5 : 1.2;
    this.last = by.team;
    this.taker = undefined;
    this.carried = this.homing = false;
    this.sorting = 0;
    resume(this.match);
  }

  private ready() {
    const { match, ctx } = this;
    const r = match.restart!;
    this.homing = this.carried = false;
    r.ready = true;
    if (this.taker) this.taker.think = 0.5 + ctx.random() * 0.8;
  }

  /** Round the goal, not through its net. */
  private round(m: Man, x: number, z: number, out: Vector3) {
    const { stage, half } = this;
    const side = this.field.post + 0.75;
    const a = stage.a(x, z),
      b = stage.b(x, z);
    const ma = stage.a(m.who.at.x, m.who.at.z),
      mb = stage.b(m.who.at.x, m.who.at.z);
    out.set(x, 0, z);
    const s = Math.sign(Math.abs(a) > Math.abs(ma) ? a : ma) || 1;
    const behind = (n: number) => n * s > half - 0.05;
    if (!behind(a) && !behind(ma)) return out;
    const e = Math.sign(behind(a) ? b || mb || 1 : mb || 1);
    if (behind(a) && !behind(ma) && Math.abs(b) < side && mb * e < side - 0.15)
      return stage.p(s * (half - 0.35), e * side, 0, out);
    if (!behind(a) && behind(ma) && mb * e < side - 0.15)
      return stage.p(ma, e * side, 0, out);
    return out;
  }

  /** Fetching the ball and putting it down. */
  private fetch(dt: number) {
    const { stage, ball, match, men } = this;
    const r = match.restart!;
    this.since += dt;
    stage.p(r.a, r.b, ball.spec.radius, q);
    const sx = q.x,
      sy = q.y,
      sz = q.z;
    const { you } = this;
    const yours =
      r.team === 0 && r.kind !== 'clearance' && !this.ai(you) && !this.carried;
    if (yours) {
      const d = this.distance(you, sx, sz);
      if (d < 1.6 && this.job === 'ball') this.taker = you;
      if (this.taker === you && !this.homing) {
        if (d < 1.6 || this.distance(you) < 1.1) this.homing = true;
        else {
          const to = you.who;
          const closing =
            (to.vx * (sx - to.at.x) + to.vz * (sz - to.at.z)) / (d || 1);
          this.patience += closing > 1.2 ? 0 : dt;
          if (this.patience > 1.6) {
            // You have something better to do: a friend takes it.
            let least = Infinity;
            for (const m of men)
              if (m.team === 0 && !m.you && !m.keeper) {
                const n = this.distance(m, sx, sz);
                if (n < least) {
                  least = n;
                  this.taker = m;
                }
              }
          }
        }
      }
    }
    const m = this.taker!;
    // Far behind the goal or over the fence: it comes back by itself.
    if (this.pitch.lost(ball) || (this.since > 5 && !this.carried))
      this.homing = true;
    if (this.homing) {
      const hands = r.kind === 'clearance';
      if (this.ai(m) && !hands) {
        m.who.go(dt, sx, sz + 0.5, 4.8, 12);
        this.turn(m, dt, sx, sz);
      }
      if (hands) q.set(m.who.at.x, sy, m.who.at.z);
      const dx = q.x - ball.x,
        dz = q.z - ball.z,
        d = Math.hypot(dx, dz);
      const go = Math.min(d, clamp(d * 2.5, 1.5, 7) * dt);
      if (hands ? d < 0.8 : d < 0.03) {
        if (hands) {
          this.homing = false;
          this.takeUp(m);
        } else {
          this.setBall(sx, sy, sz);
          this.ready();
        }
        return;
      }
      const x = ball.x + (dx / d) * go,
        z = ball.z + (dz / d) * go;
      const y = ball.y + (sy - ball.y) * Math.min(1, dt * 6);
      ball.place(x, y, z);
      ball.vx = (dx / d) * (go / Math.max(dt, 1e-3));
      ball.vz = (dz / d) * (go / Math.max(dt, 1e-3));
      return;
    }
    if (!this.ai(m)) return;
    this.errand(m, dt, sx, sy, sz);
  }

  private takeUp(m: Man) {
    this.carried = true;
    this.job = 'spot';
    this.stage.sound('ball-catch', this.ball, { strength: 0.3 });
    if (m.keeper) this.last = m.team;
  }

  /** The computer's taker: to the ball, to the place, down with it. */
  private errand(m: Man, dt: number, sx: number, sy: number, sz: number) {
    const { stage, ball, match } = this;
    const r = match.restart!;
    const { who } = m;
    who.look.set(ball.x, ball.y, ball.z);
    if (this.job === 'ball') {
      const d = this.distance(m);
      const low = ball.y - stage.court.y < 1.1;
      if (who.motion === PICK_UP) {
        who.push(dt, 0, 0);
        who.aim.set(ball.x, ball.y, ball.z);
        // The ball lies still under the hands.
        const k = Math.min(1, dt * 10);
        ball.vx -= ball.vx * k;
        ball.vz -= ball.vz * k;
        if (who.untilContact <= 0) {
          if (d < 1.4) this.takeUp(m);
          else who.motion = undefined;
        }
      } else if (d < 0.85 && low && ball.speed < 4) {
        who.playFor(PICK_UP, 0.22);
        who.aiming = true;
      } else {
        this.round(m, ball.x + ball.vx * 0.25, ball.z + ball.vz * 0.25, p);
        const near = p.x === ball.x + ball.vx * 0.25;
        const dx = p.x - who.at.x,
          dz = p.z - who.at.z,
          l = Math.hypot(dx, dz) || 1;
        const k = near ? Math.max(0, l - 0.45) / l : 1;
        who.go(dt, who.at.x + dx * k, who.at.z + dz * k, 4.9, 12);
        this.turn(m, dt, ball.x, ball.z);
      }
      return;
    }
    // Stand outside the line, looking in; the keeper in front of the goal.
    const dir = this.dir(m.team);
    const e = Math.sign(r.b) || 1,
      s = Math.sign(r.a) || 1;
    if (r.kind === 'clearance') stage.p(-dir * (this.half - 1.6), 0, 0, q);
    else if (r.kind === 'corner') stage.p(r.a + s * 0.34, r.b + e * 0.34, 0, q);
    else if (r.kind === 'kickin') stage.p(r.a, r.b + e * 0.5, 0, q);
    else stage.p(r.a - dir * 0.55, r.b, 0, q);
    const gx = q.x,
      gz = q.z;
    if (this.job === 'spot') {
      this.round(m, gx, gz, p);
      const left = who.go(dt, p.x, p.z, 4.2, 12);
      if (left > 0.6) this.turn(m, dt, p.x, p.z);
      else this.turn(m, dt, sx, sz, true);
      const there = p.x === gx && p.z === gz && left < 0.22;
      if (r.kind === 'clearance') {
        if (!there && this.since < 7) return;
        this.ready();
        this.holder = m;
        this.holding = 0.5 + this.ctx.random() * 0.8;
        return;
      }
      if (there || this.since > 7) {
        this.job = 'down';
        who.playFor(PICK_UP, 0.3);
        who.aiming = true;
      }
      return;
    }
    who.push(dt, 0, 0);
    this.turn(m, dt, sx, sz, true);
    who.aim.set(sx, sy, sz);
    if (who.untilContact <= 0 || !who.busy) {
      this.setBall(sx, sy, sz);
      this.ready();
    }
  }

  private turn(m: Man, dt: number, x: number, z: number, still = false) {
    const { who } = m;
    const run = !still && who.vx * who.vx + who.vz * who.vz > 1.4;
    who.face(
      dt,
      run
        ? Math.atan2(-who.vx, -who.vz)
        : Math.atan2(-(x - who.at.x), -(z - who.at.z)),
      10,
    );
  }

  /** The ball lies ready and one of the computer's players kicks it. */
  private take(m: Man, dt: number) {
    const { ball, match, ctx, stage } = this;
    const r = match.restart!;
    const { who } = m;
    who.look.set(ball.x, ball.y, ball.z);
    if (m.kicking) {
      who.push(dt, 0, 0);
      return;
    }
    const d = this.distance(m);
    if (d > 0.75) {
      const k = (d - 0.5) / d;
      who.go(
        dt,
        who.at.x + (ball.x - who.at.x) * k,
        who.at.z + (ball.z - who.at.z) * k,
        3.4,
        12,
      );
    } else who.push(dt, 0, 0);
    this.turn(m, dt, ball.x, ball.z, true);
    m.think -= dt;
    if (m.think > 0 || d > 1.1) return;
    m.think = 0.2;
    const dir = this.dir(m.team);
    this.ask.dead = true;
    this.ask.noShot = r.kind === 'kickin' || r.kind === 'kickoff';
    decide(
      this.field,
      this.bodies,
      m.n,
      r.a,
      r.b,
      dir,
      m.skill,
      this.ask,
      ctx.random,
      choice,
    );
    // Wait a moment for somebody to get free, but not for four seconds.
    if (choice.value < 1.05 && this.waited(dt) < 1.6) return;
    if (choice.value === -Infinity) {
      // Nobody at a good distance: towards the middle, up the court.
      stage.p(r.a + dir * 5, r.b * 0.3, ball.spec.radius, p);
      this.swing(m, 'inside', 'pass', 0.2, p.x, p.y, p.z, 9);
    } else this.does(m);
  }
  /** Seconds the ball has been lying ready. */
  private waited(dt: number) {
    this.patience += dt + 0.2;
    return this.patience;
  }
  private readonly ask: Asking = {
    dead: false,
    noShot: false,
    clock: 0,
    call: false,
  };

  // ------------------------------------------------------------------- kicks

  private distance(m: Man, x = this.ball.x, z = this.ball.z) {
    return Math.hypot(x - m.who.at.x, z - m.who.at.z);
  }

  /** Somebody of a team has touched the ball. */
  private touched(m: Man) {
    this.last = m.team;
    if (this.passer && this.passer.team !== m.team) this.passer = undefined;
    if (m === this.kicker) return;
    this.direct = undefined;
    this.shot = 0;
  }

  /** Swing the foot; the ball leaves when it arrives. */
  private swing(
    m: Man,
    how: Kicked,
    what: Kick['what'],
    soon: number,
    x: number,
    y: number,
    z: number,
    speed: number,
  ) {
    const { kick, who } = m;
    kick.how = how;
    kick.what = what;
    kick.x = x;
    kick.y = y;
    kick.z = z;
    kick.speed = speed;
    kick.wait = soon;
    m.kicking = true;
    // The foot on whose side the ball lies when he looks where it shall go.
    const yaw =
      how === 'heel' ? who.yaw : Math.atan2(-(x - who.at.x), -(z - who.at.z));
    const right =
      (this.ball.x - who.at.x) * Math.cos(yaw) -
        (this.ball.z - who.at.z) * Math.sin(yaw) >
      -0.04;
    const [r, l] = what === 'tackle' ? [F.TACKLE, F.TACKLE_L] : KICKS[how];
    who.playFor(right ? r : l, Math.max(soon, 0.05));
    who.aiming = true;
    who.aim.set(this.ball.x, this.ball.y, this.ball.z);
  }

  /** The foot is there. */
  private strike(m: Man) {
    const { ball, stage, match } = this;
    m.kicking = false;
    if (m.kick.what === 'tackle') return this.stab(m);
    m.cool = 0.5;
    if (
      this.distance(m) > KICK_REACH + 0.2 ||
      ball.y - stage.court.y > TOP + 0.15 ||
      this.holder ||
      this.carried
    )
      return;
    const { x, y, z, speed, what, how } = m.kick;
    const dx = x - ball.x,
      dz = z - ball.z,
      d = Math.hypot(dx, dz) || 1;
    const shot = what === 'shot';
    // Over somebody's leg, or down again from the air.
    const lob = !shot && (how === 'chip' || ball.y - stage.court.y > AIR);
    const time = lob
      ? clamp(d / 9 + (how === 'chip' ? 0.36 : 0.12), 0.3, 1.25)
      : Math.max(0.06, d / speed);
    const ground = y - stage.court.y < ball.spec.radius + 0.02;
    if (!lob && (!shot || (ground && time > 0.5))) {
      ball.launch((dx / d) * speed, 0, (dz / d) * speed);
      ball.y = Math.max(ball.y, stage.court.y + ball.spec.radius);
      ball.rolling = ball.y - stage.court.y < ball.spec.radius + 0.03;
    } else {
      // Solved with drag and spin, so it goes where the mark is.
      target[0] = x;
      target[1] = y;
      target[2] = z;
      spin[0] = (dz / d) * 7;
      spin[1] = 0;
      spin[2] = (-dx / d) * 7;
      solveLaunch(ball, target, time, v, spin);
      ball.launch(v[0], v[1], v[2], spin[0], spin[1], spin[2]);
    }
    this.owner = undefined;
    this.kicker = m;
    this.touched(m);
    if (shot) {
      this.shotFrom = m;
      this.shotHow = how;
      this.shotFar = this.toGoal(m);
      this.shotAgo = 0;
      this.posted = false;
    } else {
      this.passer = m;
      this.shotFrom = undefined;
      this.tell({ type: 'pass', by: m.id, to: this.mate?.id, how });
    }
    this.mate = undefined;
    this.direct = undefined;
    this.planning = 0;
    if (match.restart) this.live(m);
    this.shot = shot ? 1.8 : 0;
    this.tally[shot ? 'shots' : 'passes'] += 1;
    stage.sound('ball-kick', ball, { strength: clamp(speed / 15, 0.3, 1) });
    if (shot)
      stage.dust.crumbs(
        ball.x,
        stage.court.y,
        ball.z,
        0.6,
        RUBBER,
        this.ctx.random,
      );
  }

  /** Who is meant by the next pass. */
  private mate: Man | undefined;
  /** Metres to the middle of the goal he attacks. */
  private toGoal(m: Man) {
    const { stage, half } = this;
    const { x, z } = m.who.at;
    return Math.hypot(half * this.dir(m.team) - stage.a(x, z), stage.b(x, z));
  }

  /** Your foot goes for the ball: right place and moment, and it is yours. */
  private stab(m: Man) {
    const { ball, stage, owner } = this;
    const d = this.distance(m);
    m.cool = 0.35;
    if (d > 1.35 || ball.y - stage.court.y > 0.6 || this.holder) {
      if (owner?.team !== m.team)
        this.tell({
          type: 'missed-tackle',
          by: m.id,
          verdict: owner ? 'early' : 'late',
        });
      return;
    }
    if (owner && owner.team !== m.team) {
      // Not through the other one's body.
      if (d > this.distance(owner) + 0.7)
        return this.tell({
          type: 'missed-tackle',
          by: m.id,
          verdict: 'late',
        });
      this.tell({ type: 'tackle', by: m.id, from: owner.id, slide: false });
      if (!owner.who.busy)
        owner.who.play(
          this.moves.pick('beaten', [F.WRONG_FOOT, F.WRONG_FOOT_L]),
        );
      owner.cool = 0.8;
      owner.kicking = false;
    } else if (owner) return;
    m.cool = 0;
    m.near = 0;
    this.owner = m;
    m.touch = 0;
    this.kicker = undefined;
    this.touched(m);
    stage.sound('ball-kick', ball, { strength: 0.4 });
  }

  /** Is a shot still on its way when the time runs out? */
  private get flying() {
    if (this.shot <= 0 || this.owner || this.holder || !this.kicker)
      return false;
    const { u } = this.stage.court;
    const to =
      (this.ball.vx * u[0] + this.ball.vz * u[1]) * this.dir(this.last);
    return to > 3;
  }

  // -------------------------------------------------------------------- you

  /** Camera and the point it looks at, for a view. */
  view(yaw: number, pitch: number, from: Vector3, to: Vector3) {
    this.camera(0, yaw, pitch, from, to);
  }

  /** Where the middle of the picture points: goal, ground or fence. */
  private aimAt(yaw: number, pitch: number, out: Vector3) {
    const { stage, half } = this;
    const { lines } = this.pitch;
    this.camera(0, yaw, pitch, at, look);
    const y0 = at.y - stage.court.y;
    const a0 = stage.a(at.x, at.z),
      b0 = stage.b(at.x, at.z);
    const da = stage.a(look.x, look.z) - a0,
      db = stage.b(look.x, look.z) - b0,
      dy = look.y - at.y;
    const r = lines.r;
    let t = Infinity,
      h = r;
    if (dy < -1e-4) t = (r - y0) / dy;
    // The mouth of the goal and a little around it.
    if (Math.abs(da) > 1e-4) {
      const g = (Math.sign(da) * half - a0) / da;
      const b = b0 + db * g,
        y = y0 + dy * g;
      if (
        g > 0 &&
        g < t &&
        Math.abs(b) < lines.post + 1.2 &&
        y < lines.bar + 1.2
      ) {
        t = g;
        h = Math.max(r, y);
      }
    }
    const far = toEdge(stage.court, a0, b0, da, db);
    if (far < t) {
      t = far;
      h = clamp(y0 + dy * far, r, 5);
    }
    return stage.p(a0 + da * t, b0 + db * t, h, out);
  }

  /** The friend you look at: the smallest angle wins. */
  private mateAt(yaw: number): Man | undefined {
    const { you } = this;
    let best: Man | undefined,
      least = Infinity;
    for (const m of this.men) {
      if (m.team !== 0 || m === you) continue;
      const dx = m.who.at.x - you.who.at.x,
        dz = m.who.at.z - you.who.at.z;
      const d = Math.hypot(dx, dz) || 1;
      const off = Math.acos(
        clamp((-dx * Math.sin(yaw) - dz * Math.cos(yaw)) / d, -1, 1),
      );
      // Back to the keeper only when you really look there.
      const n = off + d * 0.012 + (m.keeper ? 0.5 : 0);
      if (n < least) {
        least = n;
        best = m;
      }
    }
    return best;
  }

  /** May you kick the ball now? */
  private get reach() {
    const { you, match, ball, owner } = this;
    if (you.kicking || this.holder || this.carried || you.cool > 0.6)
      return false;
    if (ball.y - this.stage.court.y > TOP || you.slide >= 0) return false;
    const d = this.distance(you);
    const r = match.restart;
    if (match.phase === 'restart')
      return Boolean(
        r!.ready && r!.team === 0 && d < KICK_REACH + 0.25 && !this.kicks(0),
      );
    if (match.phase !== 'play') return false;
    return d < (owner && owner.team === 1 ? CONTROL : KICK_REACH);
  }
  private kicks(team: Team) {
    for (const m of this.men) if (m.kicking && m.team === team) return true;
    return false;
  }

  private controls(dt: number) {
    const { ctx, you, ball, match, stage } = this;
    const { who } = you;
    const { input } = ctx;
    if (this.plan.auto) {
      this.eye.copy(who.at);
      return;
    }
    const f = you.slide >= 0 ? who.at.toArray() : ctx.player.feet();
    if (you.slide < 0) who.follow(dt, f[0], f[2]);
    this.steer(dt);
    const yaw = ctx.player.yaw();
    const speed = Math.hypot(who.vx, who.vz);
    this.eye.lerp(p.set(f[0], stage.court.y, f[2]), ease(18, dt));
    this.call = Math.max(0, this.call - dt);
    const playing = match.phase === 'play' || match.phase === 'restart';

    const can = playing && this.reach;
    // The ball is seen where it was at the end of the last frame.
    const keep = EARLY + dt;
    if (this.lift) {
      this.lift = input.isHeld('primary');
      this.charger.reset(input);
    }
    const shot = this.charger.fire(input, can, keep);
    const click = input.take('secondary', keep);
    if (click && playing) {
      this.early = EARLY - click.ago + dt;
      this.earlyLook.yaw = click.yaw;
      this.earlyLook.pitch = click.pitch;
      if (!can && this.owner?.team === 0) {
        this.call = 1.5;
        if (!who.busy) who.play(F.CALL_FOR_IT, 0.1);
        this.yell('Here!');
      }
    }
    if (shot && can) {
      this.aimAt(shot.yaw, shot.pitch + this.tilt, p);
      this.early = 0;
      this.shoot(shot.power, Math.max(0, SHOT_DELAY - shot.ago));
    } else if (this.early > 0 && can) {
      const mate = this.mateAt(this.earlyLook.yaw);
      const ago = click ? click.ago : 0;
      this.early = 0;
      if (mate) this.passTo(you, mate, Math.max(0, PASS_DELAY - ago));
    } else {
      this.early -= dt;
      const stabs =
        input.take('tackle', 0.1) ??
        (click && this.owner?.team === 1 ? click : undefined);
      // A ball won with the right button is not passed on at once.
      if (stabs && stabs === click) this.early = 0;
      if (
        stabs &&
        input.isHeld('sprint') &&
        speed > 3.6 &&
        match.phase === 'play' &&
        !you.kicking &&
        you.slide < 0 &&
        this.owner !== you
      )
        this.slideIn(you, -who.vx / speed, -who.vz / speed);
      else if (
        stabs &&
        match.phase === 'play' &&
        !you.kicking &&
        you.cool <= 0 &&
        this.owner !== you
      )
        this.swing(
          you,
          'inside',
          'tackle',
          Math.max(0, 0.08 - stabs.ago),
          ball.x,
          ball.y,
          ball.z,
          0,
        );
    }
    if (input.take('interact') && playing) this.change();
    // Leg back while the button is held and the ball is at the feet.
    this.trick(dt, playing);
    if (this.charger.value > 0.12 && can && speed < 3.4 && you.slide < 0) {
      if (!who.waiting && !you.kicking)
        who.windUp(
          this.charger.value < 0.62 && this.toGoal(you) < 7.5
            ? F.SHOT_PLACED
            : F.SHOT_LACES,
          0.17,
        );
    } else if (who.waiting && (this.charger.value === 0 || speed > 4))
      who.relax();

    // The body turns where it runs; for a kick it turns where you look.
    if (you.slide >= 0) return;
    if (this.jockeys(you))
      this.heading = Math.atan2(-(ball.x - who.at.x), -(ball.z - who.at.z));
    else if (you.kicking && you.kick.how === 'heel') this.heading = who.yaw;
    else if (you.kicking)
      this.heading = Math.atan2(
        -(you.kick.x - who.at.x),
        -(you.kick.z - who.at.z),
      );
    else if (this.charger.value > 0 || speed < 0.8) this.heading = yaw;
    else this.heading = Math.atan2(-who.vx, -who.vz);
    this.you.who.face(dt, this.heading, 14);
    this.you.who.look.set(ball.x, ball.y, ball.z);
  }

  /** Your shot at `p`, with what the power does to it. */
  private shoot(power: number, soon: number) {
    const { you, ball, stage, half, level, ctx } = this;
    const { lines } = this.pitch;
    const h = ball.y - stage.court.y;
    const metres = this.toGoal(you);
    const s = this.dir(0);
    // In the air the ball sets the moment: holding on for it is no mistake.
    if (h > AIR) power = Math.min(power, POWER[level].over - 0.02);
    // Along the ground towards the goal: it is meant for the goal.
    if (p.y - stage.court.y < 0.25) {
      const from = stage.a(ball.x, ball.z) * s,
        to = stage.a(p.x, p.z) * s,
        b0 = stage.b(ball.x, ball.z);
      const line =
        b0 +
        ((stage.b(p.x, p.z) - b0) * (half - from)) / Math.max(0.5, to - from);
      if (
        to > from + 1.5 &&
        half - from < 11 &&
        Math.abs(line) < lines.post + 0.6
      )
        stage.p(half * s, line, 0.35 + power * 0.5, p);
    }
    const b = stage.b(p.x, p.z);
    let verdict = verdictOf(power, level);
    const wide = Math.abs(b) - (lines.post - 0.16);
    if (stage.a(p.x, p.z) * s > half - 0.2 && wide < 1.4) {
      const { help, over } = POWER[level];
      let to = b,
        y = p.y - stage.court.y;
      // Just beside the post: easy levels are kind.
      if (wide > 0 && wide < help) to = Math.sign(b) * (lines.post - 0.2);
      if (y > lines.bar - 0.12 && y < lines.bar + help) y = lines.bar - 0.2;
      if (verdict === 'hard') to += (ctx.random() - 0.5) * 0.9;
      if (power >= over) y = lines.bar + 0.35 + (power - over) * 5;
      stage.p(half * s, to, y, p);
    } else verdict = 'none';
    const how = shotFor(h, power, metres, ctx.random());
    const speed =
      (7.5 + 9 * power) *
      (how === 'volley' ? 1.08 : how === 'header' ? 0.7 : 1);
    this.swing(you, how, 'shot', soon, p.x, p.y, p.z, speed);
    this.tell({ type: 'shot', by: you.id, how, metres, verdict });
  }

  /** Space with the ball: a step-over or a dropped shoulder. */
  private trick(dt: number, playing: boolean) {
    const { you, ctx, men } = this;
    this.feintIn -= dt;
    this.burst = Math.max(0, this.burst - dt);
    if (this.feintIn < -9) this.feints = 0;
    const down = ctx.input.isHeld('jump');
    const press = down && !this.spaced;
    this.spaced = down;
    if (!press || !playing || this.feintIn > 0 || you.kicking) return;
    if (this.owner !== you) return;
    const { who } = you;
    let foe: Man | undefined,
      least = Infinity;
    for (const m of men) {
      const d = m.team === 1 ? this.distance(m, who.at.x, who.at.z) : 9;
      if (d < least) {
        least = d;
        foe = m;
      }
    }
    this.feintIn = 1.1;
    const right = ctx.random() < 0.5;
    who.play(
      this.moves.pick(
        'feint',
        right ? [F.STEP_OVER, F.BODY_FEINT] : [F.STEP_OVER_L, F.BODY_FEINT_L],
      ),
    );
    if (!foe || least > 3.4) return;
    const front =
      (-(foe.who.at.x - who.at.x) * Math.sin(who.yaw) -
        (foe.who.at.z - who.at.z) * Math.cos(who.yaw)) /
      (least || 1);
    const gone = falls(least, front, this.level, this.feints, ctx.random());
    this.feints += 1;
    if (gone) {
      this.beaten(foe, right);
      this.burst = 0.7;
    }
    this.tell({ type: 'feint', by: you.id, past: gone ? foe.id : undefined });
  }
  /** He goes where the feint went: to his left when it was to your right. */
  private beaten(m: Man, right: boolean) {
    m.stun = 0.85;
    m.cool = Math.max(m.cool, 0.85);
    m.near = 0;
    m.kicking = false;
    m.who.play(right ? F.WRONG_FOOT_L : F.WRONG_FOOT);
  }

  /** Down on the side with the leg out; (dx, dz) is back along the way. */
  private slideIn(m: Man, dx: number, dz: number) {
    const { who } = m;
    m.slide = 0;
    m.slid = false;
    m.kicking = false;
    m.cool = SLIDE;
    who.yaw = Math.atan2(dx, dz);
    who.play(this.moves.pick('slide', [F.SLIDE, F.SLIDE_L]));
    this.stage.sound('swing', who.at, { strength: 0.3 });
  }
  private sliding(m: Man, dt: number) {
    const { ball, stage, men } = this;
    const { who } = m;
    m.slide += dt;
    if (m.slide > SLIDE) {
      m.slide = -1;
      m.cool = 0;
      return;
    }
    const fx = -Math.sin(who.yaw),
      fz = -Math.cos(who.yaw);
    const v = SLIDES * Math.max(0, 1 - m.slide / 0.8);
    who.push(dt, fx * v, fz * v, 200);
    this.pitch.keepInside(who.at, 0.4);
    if (m.you) this.drag(m);
    if (m.slid || m.slide < 0.12 || m.slide > 0.7) return;
    if (this.match.phase !== 'play' || this.holder) return;
    const near = Math.hypot(
      ball.x - who.at.x - fx * 0.75,
      ball.z - who.at.z - fz * 0.75,
    );
    const { owner } = this;
    if (near < 0.55 && ball.y - stage.court.y < 0.5) {
      m.slid = true;
      if (owner?.team === m.team) return;
      if (owner) {
        owner.cool = 0.9;
        owner.kicking = false;
        if (!owner.who.busy) owner.who.play(F.WRONG_FOOT);
        this.tell({ type: 'tackle', by: m.id, from: owner.id, slide: true });
      }
      this.owner = undefined;
      this.kicker = undefined;
      this.touched(m);
      ball.launch(fx * (v * 0.5 + 1.4), 0.3, fz * (v * 0.5 + 1.4));
      this.planning = 0;
      stage.sound('ball-kick', ball, { strength: 0.5 });
      stage.dust.crumbs(
        ball.x,
        stage.court.y,
        ball.z,
        0.8,
        RUBBER,
        this.ctx.random,
      );
      return;
    }
    // The man before the ball: a foul.
    for (const o of men) {
      if (o.team === m.team || o !== owner) continue;
      const d = Math.hypot(
        o.who.at.x - who.at.x - fx * 0.35,
        o.who.at.z - who.at.z - fz * 0.35,
      );
      if (d > 0.5) continue;
      m.slid = true;
      this.tell({ type: 'foul', by: m.id, on: o.id });
      o.who.play(F.WRONG_FOOT);
      const edge = this.half - 6.5;
      this.award(
        'free',
        o.team,
        clamp(stage.a(o.who.at.x, o.who.at.z), -edge, edge),
        clamp(
          stage.b(o.who.at.x, o.who.at.z),
          -this.field.side + 0.5,
          this.field.side - 0.5,
        ),
      );
      return;
    }
  }

  /** Low and sideways in front of the man with the ball. */
  private jockeys(m: Man) {
    const { owner } = this;
    if (!owner || owner.team === m.team || m.keeper || m.kicking) return false;
    const { vx, vz } = m.who;
    return (
      this.distance(m, owner.who.at.x, owner.who.at.z) < 2.7 &&
      vx * vx + vz * vz < 7.5
    );
  }

  /** The view comes round to ball and goal when the mouse is left alone. */
  private steer(dt: number) {
    const { ctx, you, ball, stage, match } = this;
    const { player } = ctx;
    const yaw = player.yaw(),
      pitch = player.pitch();
    if (yaw !== this.yawWas || pitch !== this.pitchWas) this.rested = 0;
    else this.rested += dt;
    this.yawWas = yaw;
    this.pitchWas = pitch;
    // Without a screen nobody looks.
    if (!ctx.renderer || this.rested < RESTED || this.charger.value > 0) return;
    if (match.phase !== 'play' || you.kicking) return;
    const { x, z } = you.who.at;
    stage.p(this.half * this.dir(0), 0, 0, p);
    const gx = p.x - x,
      gz = p.z - z,
      g = Math.hypot(gx, gz) || 1;
    const bx = ball.x - x,
      bz = ball.z - z,
      b = Math.hypot(bx, bz) || 1;
    // With the ball at your feet the goal counts, else mostly the ball.
    const k = this.owner === you ? 0 : clamp(b / 3, 0, 1) * 0.72;
    const dx = (gx / g) * (1 - k) + (bx / b) * k,
      dz = (gz / g) * (1 - k) + (bz / b) * k;
    const turn = Math.atan2(-dx, -dz) - yaw;
    const off = Math.atan2(Math.sin(turn), Math.cos(turn));
    const want = Math.sign(off) * Math.max(0, Math.abs(off) - 0.14);
    if (want === 0) return;
    const step = clamp(want * 1.5, -1.15, 1.15) * dt;
    // Turning by hand sets the tilt back: what it was is kept here.
    this.tilt = (this.tilt + pitch) * (1 - ease(0.8, dt));
    player.setYaw(yaw + step);
    this.yawWas = player.yaw();
    this.pitchWas = player.pitch();
  }

  /** What a friend calls, for a moment. */
  private yell(text: string) {
    this.shout = text;
    this.shoutTime = 1.1;
  }

  /** E: you go on as the friend nearest to the ball. */
  private change() {
    const { men, you, ctx } = this;
    if (you.kicking || you.slide >= 0) return;
    if (this.match.restart && this.taker === you) return;
    let best: Man | undefined,
      least = Infinity;
    for (const m of men) {
      if (m.team !== 0 || m === you || m.keeper || m === this.taker) continue;
      const d = this.distance(m);
      if (d < least) {
        least = d;
        best = m;
      }
    }
    if (!best) return;
    you.you = false;
    best.you = true;
    this.bodies[you.n]!.you = false;
    this.bodies[best.n]!.you = true;
    you.id.you = false;
    best.id.you = true;
    // The names stay with who plays: "You" is always the one you move.
    [you.id.name, best.id.name] = [best.id.name, you.id.name];
    you.who.relax();
    you.goal.copy(you.who.at);
    you.top = 3;
    you.think = 0.1;
    this.you = best;
    this.lazy = 0;
    ctx.player.teleport([best.who.at.x, this.stage.court.y, best.who.at.z]);
    this.sorting = 0;
  }

  /** Pass along the ground to a team-mate, a little ahead of the run. */
  private passTo(m: Man, mate: Man, soon: number) {
    const { ball, stage } = this;
    const far = Math.hypot(mate.who.at.x - ball.x, mate.who.at.z - ball.z);
    const speed = clamp(6 + far * 0.42, 7, 12);
    const t = far / speed + soon;
    const { at: from, yaw } = m.who;
    const turn =
      Math.atan2(-(mate.who.at.x - from.x), -(mate.who.at.z - from.z)) - yaw;
    const { stage: st } = this;
    const how = passFor(
      ball.y - stage.court.y,
      this.match.restart ? 0 : Math.atan2(Math.sin(turn), Math.cos(turn)),
      far,
      lane(
        this.bodies,
        m.team,
        st.a(ball.x, ball.z),
        st.b(ball.x, ball.z),
        st.a(mate.who.at.x, mate.who.at.z),
        st.b(mate.who.at.x, mate.who.at.z),
        speed,
      ) < -0.1,
      this.ctx.random(),
    );
    this.mate = mate;
    this.swing(
      m,
      how,
      'pass',
      soon,
      mate.who.at.x + mate.who.vx * t * 0.8,
      stage.court.y + ball.spec.radius,
      mate.who.at.z + mate.who.vz * t * 0.8,
      speed,
    );
  }

  /** A computer player does what `choice` says. */
  private does(m: Man) {
    const { stage, ball, ctx } = this;
    if (choice.what === 'shoot') {
      stage.p(choice.a, choice.b, Math.max(ball.spec.radius, choice.h), p);
      const metres = this.toGoal(m);
      const how = shotFor(
        ball.y - stage.court.y,
        clamp((choice.speed - 9) / 9, 0, 1),
        metres,
        ctx.random(),
      );
      const speed = choice.speed * m.hard;
      this.swing(m, how, 'shot', 0.24, p.x, p.y, p.z, speed);
      this.tell({ type: 'shot', by: m.id, how, metres, verdict: 'none' });
    } else if (choice.what === 'pass') {
      stage.p(choice.a, choice.b, ball.spec.radius, p);
      // Not everybody hits it straight.
      const turn = (ctx.random() - 0.5) * 2 * m.skill.pass;
      const dx = p.x - ball.x,
        dz = p.z - ball.z;
      const far = Math.hypot(dx, dz);
      const round = Math.atan2(-dx, -dz) - m.who.yaw;
      const how = passFor(
        ball.y - stage.court.y,
        this.match.restart ? 0 : Math.atan2(Math.sin(round), Math.cos(round)),
        far,
        far > 7 && ctx.random() < 0.14,
        ctx.random(),
      );
      // The friend nearest to where it goes.
      this.mate = undefined;
      let least = Infinity;
      for (const o of this.men) {
        if (o.team !== m.team || o === m) continue;
        const d = this.distance(o, p.x, p.z);
        if (d < least) {
          least = d;
          this.mate = o;
        }
      }
      this.swing(
        m,
        how,
        'pass',
        0.2,
        ball.x + dx - dz * turn,
        p.y,
        ball.z + dz + dx * turn,
        choice.speed,
      );
    } else {
      stage.p(choice.a, choice.b, 0, m.goal);
      m.top = m.skill.run * 0.96;
      this.theirTrick(m);
    }
  }

  /** Now and then the others try a step-over too. */
  private theirTrick(m: Man) {
    const { ctx, men } = this;
    const { who } = m;
    if (who.busy || ctx.random() > 0.13) return;
    for (const o of men) {
      if (o.team === m.team || o.keeper || o.slide >= 0) continue;
      const dx = o.who.at.x - who.at.x,
        dz = o.who.at.z - who.at.z,
        d = Math.hypot(dx, dz);
      if (d > 2.2 || d < 0.9 || dx * who.vx + dz * who.vz < 0) continue;
      const right = ctx.random() < 0.5;
      who.play(right ? F.STEP_OVER : F.STEP_OVER_L);
      const past = ctx.random() < 0.45;
      if (past && this.ai(o)) this.beaten(o, right);
      // You are only a moment too late.
      else if (past) o.cool = Math.max(o.cool, 0.3);
      this.tell({ type: 'feint', by: m.id, past: past ? o.id : undefined });
      return;
    }
  }

  // ----------------------------------------------------------------- control

  /** The foot goes out for a ball that comes, so that it is met and not hit. */
  private receive(m: Man) {
    const { ball, stage } = this;
    const { who } = m;
    if (who.busy || m.kicking || m.cool > 0 || m.keeper || m.slide >= 0) return;
    const h = ball.y - stage.court.y;
    if (h > 0.4) return;
    const dx = who.at.x - ball.x,
      dz = who.at.z - ball.z,
      d = Math.hypot(dx, dz);
    const vx = ball.vx - who.vx,
      vz = ball.vz - who.vz,
      v = Math.hypot(vx, vz);
    if (d > 3 || v < 3) return;
    // By how much it would pass him.
    if (Math.abs(dx * vz - dz * vx) / v > 0.65 || dx * vx + dz * vz < 0) return;
    const soon = (d - 0.42) / v;
    if (soon > 0.15 || soon < 0) return;
    const right = -dx * Math.cos(who.yaw) + dz * Math.sin(who.yaw) > 0 ? 0 : 1;
    who.playFor(
      (v < 7.5 && this.moves.pick('trap', [0, 1])
        ? [F.TRAP_SOLE, F.TRAP_SOLE_L]
        : [F.TRAP_INSIDE, F.TRAP_INSIDE_L])[right]!,
      Math.max(0.05, soon),
    );
    who.aiming = true;
    who.aim.set(ball.x, ball.y, ball.z);
  }

  /** Who has the ball at the feet now. */
  private settle(dt: number) {
    const { ball, men, stage } = this;
    const low = ball.y - stage.court.y < 0.55 && this.pitch.inside === 0;
    if (
      this.owner &&
      (!low || this.distance(this.owner) > 1.25 || this.owner.kicking)
    )
      this.owner = undefined;
    const old = this.owner;
    const mine = old ? this.distance(old) : Infinity;
    let best: Man | undefined,
      least = Infinity;
    for (const m of men) {
      if (m.cool > 0 || m.kicking || m.keeper) continue;
      const d = this.distance(m);
      if (
        old &&
        m !== old &&
        m.team !== old.team &&
        d < 0.85 &&
        d < mine + 0.12
      )
        m.near += dt;
      else m.near = Math.max(0, m.near - dt);
      // A fast ball is only met by a foot that is right there.
      const rel = Math.hypot(ball.vx - m.who.vx, ball.vz - m.who.vz);
      const meets = this.first[m.team] === m || !this.ai(m);
      const reach = CONTROL - (meets ? 0.03 : 0.07) * Math.max(0, rel - 3);
      if (d < reach && d < least) {
        least = d;
        best = m;
      }
    }
    if (!low || this.holder) return;
    if (!old) {
      if (!best) return;
      // A hard ball cannot be stopped dead: it is only slowed.
      const { who } = best;
      const rel = Math.hypot(ball.vx - who.vx, ball.vz - who.vz);
      if (rel > 12) return;
      if (rel > 3.5) {
        ball.vx = who.vx + (ball.vx - who.vx) * 0.2;
        ball.vz = who.vz + (ball.vz - who.vz) * 0.2;
        stage.sound('ball-kick', ball, { strength: 0.16 });
      }
      this.owner = best;
      const { passer } = this;
      if (rel > 3.5 && passer?.team === best.team && passer !== best)
        this.tell({ type: 'control', by: best.id, from: passer.id });
      this.touched(best);
      best.touch = 0.06;
      best.think = this.ai(best)
        ? best.skill.think * (0.5 + this.ctx.random() * 0.7)
        : 0;
      return;
    }
    // A tackle: somebody of the other side was nearer for long enough.
    for (const m of men) {
      const need = this.ai(m) ? m.skill.tackle : 0.45;
      if (m.near > need - 0.17 && !m.who.busy && m.slide < 0) {
        m.who.playFor(F.TACKLE, Math.max(0.05, need - m.near));
        m.who.aiming = true;
      }
      if (m.who.motion === F.TACKLE) m.who.aim.set(ball.x, ball.y, ball.z);
      if (m.near > need) {
        m.near = 0;
        this.tell({ type: 'tackle', by: m.id, from: old.id, slide: false });
        if (!old.who.busy) old.who.play(F.WRONG_FOOT, 0.05, 1.2);
        old.cool = 0.7;
        this.owner = m;
        this.touched(m);
        m.touch = 0;
        m.think = 0.2;
        stage.sound('ball-kick', ball, { strength: 0.3 });
        return;
      }
    }
  }

  /** Small pushes that keep the ball half a metre ahead. */
  private dribble(m: Man, dt: number) {
    const { ball, stage } = this;
    const { who } = m;
    const s = Math.hypot(who.vx, who.vz);
    const rx = ball.x - who.at.x,
      rz = ball.z - who.at.z;
    this.last = m.team;
    this.kicker = m;
    m.touch -= dt;
    m.still = s < 0.7 ? m.still + dt : 0;
    if (s < 0.7) {
      // Standing: the sole is on it, and rolls it across now and then.
      if (m.still > 1.6 && !who.busy && !this.match.restart) {
        m.still = 0.4;
        who.play(F.SOLE_ROLL);
      }
      const roll =
        who.motion === F.SOLE_ROLL
          ? sample(F.SOLE_ROLL.tracks.footR!, who.t, 1)
          : 0.07;
      const c = Math.cos(who.yaw),
        n = Math.sin(who.yaw);
      const dx = who.at.x - n * 0.4 + c * roll - ball.x,
        dz = who.at.z - c * 0.4 - n * roll - ball.z;
      const d = Math.hypot(dx, dz);
      const want = d < 0.05 ? 0 : Math.min(3.2, d * 7);
      const k = Math.min(1, dt * 14);
      ball.vx += ((d > 0 ? (dx / d) * want : 0) - ball.vx) * k;
      ball.vz += ((d > 0 ? (dz / d) * want : 0) - ball.vz) * k;
      ball.rolling = ball.y - stage.court.y < 0.12;
      return;
    }
    const ux = who.vx / s,
      uz = who.vz / s;
    const ahead = rx * ux + rz * uz,
      aside = -rx * uz + rz * ux;
    const T = 0.3;
    if (
      m.touch < 0.13 &&
      m.touch > 0 &&
      s > 1.4 &&
      (!who.busy || (TOUCHES.has(who.motion!) && who.untilContact < 0))
    ) {
      // The foot that swings forward now meets it.
      const i = (who.steps.phase + 0.15) % 1 > 0.5 ? 0 : 1;
      const side = aside * (i ? -1 : 1);
      const kind = side > 0.1 ? 0 : side < -0.12 ? 1 : 2;
      who.playFor(TOUCH[kind]![i]!, Math.max(0.05, m.touch));
      who.aiming = true;
    }
    if (TOUCHES.has(who.motion!)) who.aim.set(ball.x, ball.y, ball.z);
    if (m.touch > 0 && Math.abs(aside) < 0.3 && ahead > 0.2) return;
    if (m.touch > T - 0.06) return;
    const wx = who.at.x + who.vx * T + ux * 0.5,
      wz = who.at.z + who.vz * T + uz * 0.5;
    let vx = (wx - ball.x) / T,
      vz = (wz - ball.z) / T;
    const fast = Math.hypot(vx, vz),
      most = s + 3.8;
    if (fast > most) {
      vx *= most / fast;
      vz *= most / fast;
    }
    ball.vx = vx * 1.04;
    ball.vz = vz * 1.04;
    ball.rolling = ball.y - stage.court.y < 0.13;
    m.touch = T;
    stage.sound('ball-kick', ball, { strength: 0.1 });
  }

  // ------------------------------------------------------------------ brains

  /** Everybody as think.ts sees them. */
  private sense() {
    const { stage } = this;
    const { u, v: w } = stage.court;
    for (const m of this.men) {
      const { who } = m,
        o = this.bodies[m.n]!;
      o.a = stage.a(who.at.x, who.at.z);
      o.b = stage.b(who.at.x, who.at.z);
      o.va = who.vx * u[0] + who.vz * u[1];
      o.vb = who.vx * w[0] + who.vz * w[1];
    }
  }

  /** Seconds until a man who runs free is in front of the goal; 0: nobody is. */
  private get running() {
    const { owner, bodies, half } = this;
    if (!owner || owner.keeper || this.match.phase !== 'play') return 0;
    const dir = this.dir(owner.team);
    const { a, b, va } = bodies[owner.n]!;
    const left = half - a * dir - 5;
    if (left < 1 || left > 13 || va * dir < 2.6) return 0;
    for (const o of bodies) {
      const ahead = (o.a - a) * dir;
      if (o.team === owner.team || o.keeper || ahead < -0.4 || ahead > 5)
        continue;
      if (Math.abs(o.b - b) < 2.2) return 0;
    }
    return left / (va * dir);
  }

  /** Seconds until somebody can be at the ball. */
  private timeTo(m: Man) {
    const { path, stage } = this;
    const { at: here } = m.who;
    const i = path.meet(
      here.x,
      here.z,
      m.skill.chase,
      stage.court.y + 0.6,
      0.05,
    );
    const d = Math.hypot(
      path.at[i * 3]! - here.x,
      path.at[i * 3 + 2]! - here.z,
    );
    return Math.max(i * path.gap, d / m.skill.chase);
  }

  /** Who goes for the ball in each team, and where the others go. */
  private sort() {
    const { men, match, owner, holder, stage, ball, goals, first } = this;
    const r = match.phase === 'restart' ? match.restart! : undefined;
    const soon: [number, number] = [Infinity, Infinity];
    for (const team of [0, 1] as const) {
      const old = first[team];
      let best: Man | undefined,
        least = Infinity;
      if (r) best = r.team === team ? this.taker : undefined;
      else if (owner?.team === team) best = owner;
      else if (holder) best = undefined;
      else
        for (const m of men) {
          if (m.team !== team || m.keeper) continue;
          // You go yourself, or a friend does when you do not.
          if (m.you && !this.ai(m) && this.lazy > 0.5) continue;
          let t = this.timeTo(m);
          if (owner) {
            // Best from between the ball and the own goal.
            const o = this.bodies[m.n]!;
            t = this.distance(m) / m.skill.chase;
            if ((o.a - stage.a(ball.x, ball.z)) * this.dir(team) > 0.4)
              t += 0.45;
          }
          if (m === old) t -= 0.3;
          if (t < least) {
            least = t;
            best = m;
          }
        }
      first[team] = best;
      soon[team] = least;
    }
    const having: Team = r
      ? r.team
      : owner
        ? owner.team
        : holder
          ? holder.team
          : soon[0] < soon[1]
            ? 0
            : 1;
    const a = r ? r.a : stage.a(ball.x, ball.z),
      b = r ? r.b : stage.b(ball.x, ball.z);
    for (const team of [0, 1] as const) {
      const dir = this.dir(team);
      places(
        this.field,
        this.bodies,
        team,
        first[team]?.n ?? -1,
        team === having,
        a,
        b,
        dir,
        goals,
      );
      for (const m of men) {
        if (m.team !== team || m.keeper || m === first[team]) continue;
        const i = m.n;
        if (r?.kind === 'kickoff')
          goals[i * 2] = Math.min(goals[i * 2]! * dir, -0.6) * dir;
        if (r && r.team !== team) keepAway(goals, i, r.a, r.b, AWAY + 0.2, dir);
        // Their keeper has it in the hands: nobody stands at his feet.
        if (holder && holder.team !== team)
          keepAway(goals, i, a, b, AWAY + 0.5, dir);
        if (r?.kind === 'kickoff')
          goals[i * 2] = Math.min(goals[i * 2]! * dir, -0.6) * dir;
        stage.p(
          clamp(goals[i * 2]!, -this.half + 0.6, this.half - 0.6),
          clamp(goals[i * 2 + 1]!, -this.field.side, this.field.side),
          0,
          m.goal,
        );
        m.top = m.skill.run;
      }
    }
  }

  private brain(m: Man, dt: number) {
    const { stage, ball, ctx, match, owner } = this;
    const { who } = m;
    if (m.slide >= 0) return;
    if (m.stun > 0) {
      // Sent the wrong way: he has to stop first.
      who.push(dt, 0, 0, 7);
      return;
    }
    m.think -= dt;
    const v = who.vx * who.vx + who.vz * who.vz;
    who.look.set(ball.x, ball.y, ball.z);
    if (match.phase === 'play' && owner === m) {
      if (m.think <= 0 && !m.kicking) {
        m.think = m.skill.think * (0.8 + ctx.random() * 0.4);
        const { ask } = this;
        ask.dead = false;
        ask.noShot = false;
        ask.clock = match.clock;
        ask.call = m.team === 0 && this.call > 0;
        decide(
          this.field,
          this.bodies,
          m.n,
          stage.a(ball.x, ball.z),
          stage.b(ball.x, ball.z),
          this.dir(m.team),
          m.skill,
          ask,
          ctx.random,
          choice,
        );
        this.does(m);
      }
    } else if (
      match.phase === 'play' &&
      m === this.first[m.team] &&
      !this.holder
    ) {
      m.top = m.skill.chase;
      if (owner && owner.team !== m.team) {
        // Stay between the ball and the own goal, then step in.
        stage.p(-this.dir(m.team) * this.half, 0, 0, p);
        const dx = p.x - ball.x,
          dz = p.z - ball.z,
          l = Math.hypot(dx, dz) || 1;
        if (m.think <= 0) {
          if (
            this.level !== 'easy' &&
            m.cool === 0 &&
            v > 9 &&
            this.distance(m) < 1.9 &&
            this.distance(m) > 1.1 &&
            ctx.random() < 0.09
          ) {
            const far = this.distance(m);
            this.slideIn(
              m,
              (who.at.x - ball.x) / far,
              (who.at.z - ball.z) / far,
            );
            return;
          }
          const step = ctx.random() < 0.68;
          m.think = (step ? 0.7 : 0.45) + ctx.random() * 0.4;
          m.react = step ? 1 : 0;
        }
        const off = m.react > 0 ? 0.12 : 1.1;
        m.goal.set(
          ball.x + owner.who.vx * 0.2 + (dx / l) * off,
          0,
          ball.z + owner.who.vz * 0.2 + (dz / l) * off,
        );
      } else {
        const i = this.path.meet(
          who.at.x,
          who.at.z,
          m.skill.chase,
          stage.court.y + 0.6,
          0.05,
        );
        m.goal.fromArray(this.path.at, i * 3);
      }
    }
    let gx = m.goal.x,
      gz = m.goal.z;
    // Room for the others.
    for (const o of this.men) {
      if (o === m) continue;
      const dx = who.at.x - o.who.at.x,
        dz = who.at.z - o.who.at.z,
        d = Math.hypot(dx, dz);
      if (d < 0.8 && d > 1e-3) {
        const k = (0.8 - d) * (owner === m ? 0.6 : 1.6);
        gx += (dx / d) * k;
        gz += (dz / d) * k;
      }
    }
    const left = who.go(dt, gx, gz, m.kicking ? 1.6 : m.top, 11);
    const v2 = who.vx * who.vx + who.vz * who.vz;
    if (m.kicking && m.kick.how === 'heel') return;
    const face = m.kicking
      ? Math.atan2(-(m.kick.x - who.at.x), -(m.kick.z - who.at.z))
      : v2 > 1.4 && left > 0.4 && !this.jockeys(m)
        ? Math.atan2(-who.vx, -who.vz)
        : Math.atan2(-(ball.x - who.at.x), -(ball.z - who.at.z));
    who.face(dt, face, 9);
  }

  /** Two who run side by side for the ball lean on each other. */
  private shoulders(m: Man, n: Man, dx: number, dz: number) {
    const a = m.who,
      b = n.who;
    if (this.shoved > 0 || m.team === n.team || this.match.phase !== 'play')
      return;
    if (a.busy || b.busy || m.kicking || n.kicking || m.keeper || n.keeper)
      return;
    // Both run, the same way.
    if (Math.hypot(a.vx, a.vz) < 2 || Math.hypot(b.vx, b.vz) < 2) return;
    if (a.vx * b.vx + a.vz * b.vz < 3) return;
    const right = dx * Math.cos(a.yaw) - dz * Math.sin(a.yaw),
      other = -dx * Math.cos(b.yaw) + dz * Math.sin(b.yaw);
    if (Math.abs(right) < 0.7 || right * other > 0) return;
    this.shoved = 1.6;
    a.play(right > 0 ? F.SHOULDER : F.SHOULDER_L);
    b.play(other > 0 ? F.SHOULDER : F.SHOULDER_L);
  }

  /**
   * Nobody stands inside somebody else. From `ROOM` on they give way softly,
   * nearer than `BODY` at once. You are never pushed: the others step aside.
   */
  private apart(dt: number) {
    const { men } = this;
    const soft = 1 - Math.exp(-dt * 10);
    for (let round = 0; round < 6; round += 1)
      for (let i = 0; i < men.length; i += 1)
        for (let j = i + 1; j < men.length; j += 1) {
          const a = men[i]!.who,
            b = men[j]!.who;
          hips(a, p);
          hips(b, q);
          let dx = q.x - p.x,
            dz = q.z - p.z;
          let d = Math.hypot(dx, dz);
          if (d >= ROOM) continue;
          if (d < 1e-3) {
            dx = d = 1e-3;
            dz = 0;
          }
          dx /= d;
          dz /= d;
          const fa = !this.ai(men[i]!) ? 0 : !this.ai(men[j]!) ? 1 : 0.5;
          let way = Math.max(0, BODY - d);
          if (round === 0) {
            this.shoulders(men[i]!, men[j]!, dx, dz);
            way = Math.max(way, (ROOM - d) * soft);
            // They do not go on running into each other.
            const closing = (a.vx - b.vx) * dx + (a.vz - b.vz) * dz;
            if (closing > 0) {
              a.vx -= dx * closing * fa;
              a.vz -= dz * closing * fa;
              b.vx += dx * closing * (1 - fa);
              b.vz += dz * closing * (1 - fa);
            }
          }
          if (way <= 0) continue;
          // Who is held by the fence cannot give way: out along it, inwards.
          const far = way * (round === 0 ? 0.2 : 1.2);
          const [cx, cz] = this.stage.court.center;
          const side =
            (cz - (p.z + q.z) / 2) * dx - (cx - (p.x + q.x) / 2) * dz > 0
              ? far
              : -far;
          const sx = -dz * side,
            sz = dx * side;
          if (fa > 0) {
            a.at.x += (sx - dx * way) * fa;
            a.at.z += (sz - dz * way) * fa;
            this.pitch.keepInside(a.at, 0.3);
          }
          if (fa < 1) {
            b.at.x += (dx * way + sx) * (1 - fa);
            b.at.z += (dz * way + sz) * (1 - fa);
            this.pitch.keepInside(b.at, 0.3);
          }
        }
  }

  // ----------------------------------------------------------------- keepers

  private keep(m: Man, dt: number) {
    const { stage, ball, half, ctx } = this;
    const { who } = m;
    // s: the way to the own goal.
    const s = -this.dir(m.team);
    who.look.set(ball.x, ball.y, ball.z);
    const facing = stage.yaw + (s < 0 ? 0 : Math.PI);
    if (this.holder === m) {
      this.holding -= dt;
      who.push(dt, 0, 0);
      const mate = this.outlet(m);
      const to = mate
        ? Math.atan2(-(mate.who.at.x - who.at.x), -(mate.who.at.z - who.at.z))
        : facing;
      who.face(dt, to, 7);
      if (this.holding <= 0 && !who.busy)
        who.play(this.moves.pick('out', [F.ROLL_OUT, THROW]));
      if (
        (who.motion === THROW || who.motion === F.ROLL_OUT) &&
        who.untilContact <= 0
      )
        this.rollOut(m, mate);
      return;
    }
    const a = stage.a(ball.x, ball.z),
      b = stage.b(ball.x, ball.z);
    const out = half - a * s;
    const coming =
      (ball.vx * stage.court.u[0] + ball.vz * stage.court.u[1]) * s;
    const keeperA = stage.a(who.at.x, who.at.z);
    if (m.saving) {
      who.push(dt, 0, 0, 6);
      if (!who.busy) m.saving = false;
      return;
    }
    if (
      this.match.phase === 'play' &&
      coming > 4.5 &&
      this.pitch.inside === 0 &&
      a * s < keeperA * s
    ) {
      stage.p(keeperA - s * 0.28, 0, 0, p);
      const hit = meetPlane(
        ball,
        p.x,
        p.z,
        stage.court.u[0],
        stage.court.u[1],
        meeting,
        1.2,
      );
      const cross = hit ? stage.b(hit.x, hit.z) : 9;
      // Where it would cross the goal line decides whether it is worth it.
      const line =
        cross +
        ((stage.b(ball.x + ball.vx, ball.z + ball.vz) - b) / coming) *
          (half - keeperA * s);
      if (hit && Math.abs(line) < 1.8 && hit.y - stage.court.y < 2.35) {
        if (m.react === 0) m.react = 0.24 + m.skill.slow + ctx.random() * 0.17;
        m.react -= dt;
        who.face(dt, facing, 10);
        if (m.react > 0) {
          who.push(dt, 0, 0, 10);
          return;
        }
        // Seen it: small steps towards its line, then the save in time.
        m.react = -1;
        const wide = Math.abs(cross - stage.b(who.at.x, who.at.z)) > 0.5;
        if (hit.time > (wide ? 0.45 : 0.34)) {
          stage.p(keeperA, clamp(cross, -1, 1), 0, p);
          who.go(dt, p.x, p.z, 2.4, 14);
          return;
        }
        m.react = 0;
        this.save(m, hit, facing);
        return;
      }
    }
    m.react = 0;
    const loose =
      this.match.phase === 'play' &&
      m.cool === 0 &&
      !this.owner &&
      ball.speed < 5 &&
      out < 3.6 &&
      Math.abs(b) < 3 &&
      this.pitch.inside === 0;
    if (loose) {
      // Comes out and picks it up.
      const d = this.distance(m);
      const k = Math.max(0, d - 0.45) / (d || 1);
      who.go(
        dt,
        who.at.x + (ball.x - who.at.x) * k,
        who.at.z + (ball.z - who.at.z) * k,
        4.6,
      );
      who.face(dt, Math.atan2(-(ball.x - who.at.x), -(ball.z - who.at.z)), 10);
      if (d < 0.95 && !who.busy) {
        who.playFor(ball.y - stage.court.y < 0.6 ? PICK_UP : CATCH, 0.22);
        who.aiming = true;
      }
      if (who.busy) {
        who.aim.set(ball.x, ball.y, ball.z);
        if (who.untilContact <= 0 && d < 1) this.hold(m);
      }
      return;
    }
    // On the line from the ball to the middle of the goal, a step off it.
    // Further out when somebody comes alone: that makes the goal small.
    const { owner } = this;
    const alone =
      owner !== undefined &&
      owner.team !== m.team &&
      out < 8 &&
      lane(this.bodies, owner.team, a, b, s * half, 0, 12) > 0;
    const step = alone ? 2.3 : clamp(1.5 - out * 0.05, 0.7, 1.5);
    const g = half * s;
    const k = step / Math.max(1.5, Math.hypot(g - a, b));
    stage.p(g + (a - g) * k, clamp(b * k, -1.15, 1.15), 0, p);
    who.go(dt, p.x, p.z, 3.5, 12);
    who.face(dt, Math.atan2(-(ball.x - who.at.x), -(ball.z - who.at.z)), 7);
  }

  private save(m: Man, hit: Meeting, facing: number) {
    const { who } = m;
    const { stage } = this;
    m.saving = true;
    // To the keeper's own right?
    const c = Math.cos(facing),
      n = Math.sin(facing);
    const right = c * (hit.x - who.at.x) - n * (hit.z - who.at.z);
    const h = hit.y - stage.court.y;
    const wide = Math.abs(right);
    // Near ones with a quick step, the others with a dive.
    const near = wide < 0.95;
    const { shotFrom, ball } = this;
    const close =
      shotFrom !== undefined &&
      this.distance(shotFrom, who.at.x, who.at.z) < 4.2;
    const motion = near
      ? h < 0.5
        ? close
          ? F.SPREAD
          : SAVE_LOW
        : h < 0.85
          ? SAVE_LOW
          : h < 1.4 && wide < 0.45
            ? F.CHEST_CATCH
            : h > 1.4 && ball.speed > 12
              ? F.PUNCH
              : CATCH
      : h < 0.8
        ? right > 0
          ? F.SAVE_LOW_R
          : F.SAVE_LOW_L
        : right > 0
          ? F.SAVE_HIGH_R
          : F.SAVE_HIGH_L;
    const time = Math.max(0.12, hit.time);
    who.playFor(motion, time);
    who.aiming = true;
    who.aim.set(hit.x, Math.max(hit.y, stage.court.y + 0.12), hit.z);
    const extra = near
      ? Math.max(0, wide - 0.12)
      : clamp(wide - 1.5, -0.55, 0.45);
    // `push` slows this down with a grip of 6, so start faster.
    const v0 =
      clamp((extra * 6) / (1 - Math.exp(-6 * time)), -3.4, 3.4) *
      Math.sign(right);
    who.vx += c * v0;
    who.vz -= n * v0;
  }

  /** Hands on the ball: held, or pushed away when it is too hard. */
  private hands(m: Man) {
    const { ball, stage, ctx } = this;
    const { who } = m;
    if (
      this.holder ||
      m.cool > 0 ||
      !who.busy ||
      Math.abs(who.untilContact) > 0.24
    )
      return;
    const r = ball.spec.radius + 0.15;
    let near = Infinity;
    for (const i of [0, 1] as const) {
      who.palm(i, p);
      near = Math.min(
        near,
        Math.hypot(p.x - ball.x, p.y - ball.y, p.z - ball.z),
      );
    }
    if (near > r) return;
    const speed = ball.speed;
    this.kicker = undefined;
    this.touched(m);
    const { shotFrom } = this;
    const from =
      this.shotAgo < 2.5 && shotFrom?.team !== m.team ? shotFrom : undefined;
    if (this.shot > -1) this.tally.saves += 1;
    const punched = who.motion === F.PUNCH;
    const caught =
      !punched && (speed < 7.5 || (speed < 12.5 && ctx.random() < 0.55));
    if (from)
      this.tell({
        type: 'save',
        by: m.id,
        from: from.id,
        how: caught
          ? 'catch'
          : punched
            ? 'punch'
            : who.motion === F.SPREAD
              ? 'legs'
              : 'parry',
      });
    this.shotFrom = undefined;
    if (caught) {
      this.hold(m);
      return;
    }
    const s = -this.dir(m.team);
    const { u, v: w } = stage.court;
    const away = Math.sign(stage.b(ball.x, ball.z)) || 1;
    const along = -s * (1.5 + ctx.random() * 2),
      side = away * (3 + ctx.random() * 3);
    ball.launch(
      u[0] * along + w[0] * side,
      1 + ctx.random() * 2,
      u[1] * along + w[1] * side,
    );
    m.cool = 0.4;
    this.planning = 0;
    stage.sound('ball-catch', ball, { strength: 1 });
  }

  private hold(m: Man) {
    this.holder = m;
    this.owner = undefined;
    this.kicker = undefined;
    this.touched(m);
    this.sorting = 0;
    this.holding = 0.5 + this.ctx.random() * 0.4;
    m.who.stand(F.KEEPER_HOLDS);
    this.stage.sound('ball-catch', this.ball, { strength: 0.8 });
  }

  /** Free team-mate for the throw. */
  private outlet(m: Man): Man | undefined {
    let best: Man | undefined,
      score = -Infinity;
    for (const o of this.men) {
      if (o.team !== m.team || o === m) continue;
      const d = this.distance(o, m.who.at.x, m.who.at.z);
      const n =
        Math.min(
          5,
          space(this.bodies, m.team, this.bodies[o.n]!.a, this.bodies[o.n]!.b),
        ) -
        Math.abs(d - 7) * 0.2 +
        (o.you && this.call > 0 ? 3 : 0);
      if (n > score) {
        score = n;
        best = o;
      }
    }
    return best;
  }
  private rollOut(m: Man, mate: Man | undefined) {
    const { ball, stage } = this;
    m.who.palm(1, p);
    m.who.stand(F.KEEPER_SET);
    this.setBall(p.x, p.y, p.z, false);
    if (mate)
      q.set(
        mate.who.at.x + mate.who.vx * 0.5,
        0,
        mate.who.at.z + mate.who.vz * 0.5,
      );
    else stage.p(0, 0, 0, q);
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    const k = Math.max(0.3, (d - 2) / d);
    target[0] = p.x + (q.x - p.x) * k;
    target[1] = stage.court.y + ball.spec.radius;
    target[2] = p.z + (q.z - p.z) * k;
    solveLaunch(ball, target, clamp((d * k) / 10, 0.35, 1.2), v);
    ball.launch(...v);
    this.holder = undefined;
    this.kicker = undefined;
    this.last = m.team;
    this.live(m);
    m.cool = 0.8;
    this.planning = 0;
    stage.sound('swing', p, { strength: 0.3 });
  }

  // -------------------------------------------------------------------- ball

  private step() {
    const { ball, pitch, stage } = this;
    const before = this.along();
    ball.step(STEP);
    pitch.step(ball);
    if (this.shotAgo < 2 && !this.posted && before * this.along() < 0) {
      const { x, z } = ball;
      if (
        Math.abs(Math.abs(stage.a(x, z)) - this.half) < 0.35 &&
        Math.abs(stage.b(x, z)) < pitch.lines.post + 0.25 &&
        pitch.inside === 0 &&
        this.shotFrom
      ) {
        this.posted = true;
        this.tell({ type: 'miss', by: this.shotFrom.id, way: 'post' });
      }
    }
    const h = ball.y - stage.court.y;
    if (h <= 1.8 && pitch.inside === 0)
      // Legs and bodies in the way of a hard ball.
      for (let i = 0; i < this.men.length; i += 1) {
        const m = this.men[i]!;
        if (m === this.owner || m.cool > 0.25 || m.kicking) continue;
        const dx = ball.x - m.who.at.x,
          dz = ball.z - m.who.at.z;
        const d = Math.hypot(dx, dz),
          r = ball.spec.radius + 0.17;
        if (d >= r || d < 1e-4) continue;
        ball.x = m.who.at.x + (dx / d) * r;
        ball.z = m.who.at.z + (dz / d) * r;
        const hit = ball.collide(dx / d, 0, dz / d, 0.3, 0.3);
        if (hit > 0 && this.match.phase === 'play') {
          const { shotFrom } = this;
          if (
            hit > 3 &&
            shotFrom &&
            shotFrom.team !== m.team &&
            this.shotAgo < 2
          ) {
            if (m.keeper)
              this.tell({
                type: 'save',
                by: m.id,
                from: shotFrom.id,
                how: 'legs',
              });
            else {
              this.tell({ type: 'block', by: m.id, from: shotFrom.id });
              if (!m.who.busy) m.who.play(F.BLOCK, 0.12);
            }
            this.shotFrom = undefined;
          }
          this.touched(m);
          if (this.kicker !== m) this.kicker = undefined;
        }
        if (hit > 3)
          stage.sound('ball-kick', ball, {
            strength: clamp(hit / 18, 0.15, 0.7),
          });
      }
    this.watch();
  }

  /** Speed of the ball along the court. */
  private along() {
    const { u } = this.stage.court;
    return this.ball.vx * u[0] + this.ball.vz * u[1];
  }

  /** The referee looks at the lines after every small step of the ball. */
  private watch() {
    const { ball, pitch, stage, match } = this;
    const a = stage.a(ball.x, ball.z),
      b = stage.b(ball.x, ball.z),
      h = ball.y - stage.court.y;
    const { wasA, wasB, wasH } = this;
    this.wasA = a;
    this.wasB = b;
    this.wasH = h;
    if (match.phase !== 'play') return;
    const out = crossed(pitch.lines, wasA, wasB, wasH, a, b, h, gone);
    if (!out) return;
    const said = ruling(pitch.lines, out, this.last, match.ends, this.direct);
    if (said.goal !== undefined) return this.scored(said.goal);
    const { shotFrom } = this;
    if (
      shotFrom &&
      this.shotAgo < 2.5 &&
      Math.abs(a) > this.half &&
      !this.posted
    )
      this.tell({
        type: 'miss',
        by: shotFrom.id,
        way:
          h > pitch.lines.bar && Math.abs(b) < pitch.lines.post + 0.4
            ? 'over'
            : 'wide',
      });
    this.shotFrom = undefined;
    this.award(said.kind, said.team, said.a, said.b);
  }

  private scored(team: Team) {
    const { kicker, shotFrom, passer, match, stage, men, ctx, ball } = this;
    if (!goal(match, team)) return;
    const last = kicker ?? shotFrom;
    // Run over the line with the ball: no shot to tell about.
    const shot = this.owner !== last;
    const own = last !== undefined && last.team !== team;
    const by = own ? undefined : last;
    const pass =
      by && passer && passer !== by && passer.team === team
        ? passer
        : undefined;
    this.goalWord =
      team === 0
        ? by?.you
          ? 'You scored!'
          : (by?.id.name ?? '')
        : (by?.id.name ?? '');
    if (own) this.goalWord = `Own goal: ${last.id.name}`;
    this.goalFor = team;
    this.goalTime = 3;
    this.scorers.push(team === 0 ? 'us' : 'them');
    this.owner = undefined;
    this.shot = 0;
    this.told = undefined;
    this.whistle(0.8);
    this.referee.signal('goal', this.dir(other(team)));
    stage.sound('applause', ball, {
      strength: (team === 0 ? 0.8 : 0.35) * this.booth.crowd,
    });
    for (const m of men) {
      m.kicking = false;
      m.slide = -1;
    }
    stage.crowd?.react(team, true);
    this.tell({
      type: 'goal',
      team,
      by: by?.id,
      pass: pass?.id,
      own,
      how: by && shot ? this.shotHow : undefined,
      metres: by && shot ? this.shotFar : undefined,
      score: [match.score[0], match.score[1]],
    });
    if (!ctx.renderer) return this.feel(team);
    const man = (m: Man) => !m.id.you || stage.avatar.body === 'male';
    const guests = men.map((m) => ({
      who: m.who,
      happy: m.team === team,
      man:
        m.who === this.people.get('you')
          ? stage.avatar.body === 'male'
          : man(m),
      keeper: m.keeper,
    }));
    let hero = by?.n ?? -1,
      least = Infinity;
    if (hero < 0)
      for (const m of men)
        if (m.team === team && !m.keeper && this.distance(m) < least) {
          least = this.distance(m);
          hero = m.n;
        }
    this.party = new Party(
      stage,
      this.pitch,
      this.replay,
      this.moves,
      guests,
      guests[hero]!,
      pass?.who,
      stage.a(ball.x, ball.z) > 0 ? 1 : -1,
      this.shown.position,
    );
  }
  private goalWord = '';
  private goalFor: Team = 0;
  private goalTime = 0;
  /** Whose the goals were, oldest first. */
  /** Until two may lean on each other again. */
  private shoved = 0;
  /** Seconds of play so far. */
  private played = 0;
  private scorers: ('us' | 'them')[] = [];

  /** The scorer's run and the replay; true when it is over. */
  private celebrate(dt: number) {
    const { party, ball, stage, shown } = this;
    if (!party) return true;
    this.roll(dt);
    const skip = this.skips();
    if (!party.again) this.apart(dt);
    this.referee.update(dt, ball);
    if (!party.again) {
      party.update(dt, skip, shown);
      this.jumps();
      stage.update(dt, ball);
      stage.show(shown, ball);
      if (party.live) this.replay.record(dt, shown);
    } else {
      stage.update(dt, ball);
      party.update(dt, skip, shown);
    }
    this.draw(dt);
    if (!party.over) return false;
    this.party = undefined;
    this.lift = true;
    this.match.pause = 0;
    this.goalTime = 0;
    return true;
  }

  /** One side is happy, the other is not. */
  private feel(team: Team) {
    for (const m of this.men) {
      if (m.saving || m.who.busy) continue;
      m.who.play(
        m.team === team
          ? this.moves.pick('glad', [F.LEAP, F.KEEPER_FIST, CLAP])
          : this.moves.pick('sad', [
              F.HANDS_ON_HEAD,
              F.HANDS_ON_HIPS,
              F.WAVE_OFF,
            ]),
        0,
        0.9 + this.ctx.random() * 0.2,
      );
    }
  }

  /** Small things people do while the game waits, and calls for the ball. */
  private smallThings(dt: number) {
    const { ctx, men, match, owner, moves } = this;
    this.shoutTime -= dt;
    this.toldTime -= dt;
    this.goalTime -= dt;
    this.shotAgo += dt;
    this.shoved -= dt;
    if (this.match.phase === 'play') this.played += dt;
    this.lively -= dt;
    if (this.lively > 0) return;
    this.lively = 0.9 + ctx.random() * 1.4;
    const m =
      men[Math.min(men.length - 1, Math.floor(ctx.random() * men.length))]!;
    const { who } = m;
    if (who.busy || m.kicking || m.saving || this.holder === m) return;
    const slow = who.vx * who.vx + who.vz * who.vz < 0.1;
    const late = match.clock < match.halfSeconds * 0.4 || match.half > 1;
    if (match.phase === 'halftime' || match.phase === 'over') {
      if (slow)
        who.play(
          moves.pick('rest', [
            F.OUT_OF_BREATH,
            F.WIPE_SWEAT,
            F.HANDS_ON_HIPS,
            F.TIE_SHOE,
          ]),
        );
    } else if (match.phase === 'restart') {
      if (!slow || m === this.taker || (m.you && !this.ai(m))) return;
      if (match.restart?.kind === 'kickoff') return;
      const mine = match.restart?.team === m.team;
      who.play(
        moves.pick(
          'wait',
          mine
            ? [
                F.CALL_FOR_IT,
                late ? F.OUT_OF_BREATH : F.WIPE_SWEAT,
                F.WIPE_SWEAT,
              ]
            : [F.ARGUE, F.WIPE_SWEAT, late ? F.OUT_OF_BREATH : F.HANDS_ON_HIPS],
        ),
      );
    } else if (match.phase === 'play' && owner === this.you && m !== owner) {
      if (m.team !== 0 || m.keeper) return;
      const o = this.bodies[m.n]!;
      if (this.toGoal(this.you) < 8 && ctx.random() < 0.5) this.yell('Shoot!');
      else if (space(this.bodies, 0, o.a, o.b) > 2.4) {
        this.yell('Here!');
        who.play(F.CALL_FOR_IT);
      }
    }
  }

  /** How everybody stands now. */
  private stances() {
    const { owner, match } = this;
    for (const m of this.men) {
      if (m.keeper) continue;
      const { who } = m;
      const v = who.vx * who.vx + who.vz * who.vz;
      who.stand(
        match.phase === 'halftime' || match.phase === 'over'
          ? EASY
          : owner === m && v > 1
            ? F.WITH_BALL
            : owner === m && m.still > 0.35 && !match.restart
              ? F.SOLE_ON_BALL
              : this.jockeys(m)
                ? F.JOCKEY
                : FUTSAL_READY,
      );
    }
  }

  // ------------------------------------------------------------------- frame

  private finish() {
    const { match } = this;
    const [you, them] = match.score;
    if (you === them && this.plan.shootout) {
      // Same court, other game: its result ends the match.
      this.clean();
      this.inner = this.plan.shootout(this.level);
      return;
    }
    this.done = { summary: matchSummary(match), score: { you, them } };
  }

  update(dt: number) {
    if (this.inner) return this.inner.update(dt);
    if (this.done) return;
    const { match, ball, men, pitch, stage } = this;
    if (this.pause.holds(dt)) return this.draw(0);
    this.messageTime -= dt;
    this.sense();
    if (this.sets) return this.waits(dt);
    this.coming =
      !this.arrival.over &&
      this.arrival.waits(
        dt,
        men.map((m) => m.who),
        this.ctx.renderer,
      );
    if (this.coming) {
      this.controls(dt);
      this.rest(dt, true);
      return;
    }
    this.talk.update(dt, match.phase === 'play', this.running);
    if (this.intro) return this.walkIn(dt);
    this.smallThings(dt);
    if (this.party && !this.celebrate(dt)) return;
    if (match.phase === 'over') {
      this.outro -= dt;
      // The commentators may finish; a click goes on.
      if (
        this.outro <= 0 &&
        (!this.talk.busy || this.outro < -LAST_WORDS || this.skips())
      )
        return this.finish();
      this.controls(dt);
      this.roll(dt);
      this.apart(dt);
      this.rest(dt);
      return;
    }
    this.shot -= dt;
    const event = tick(match, dt, this.flying);
    if (event) this.shotFrom = undefined;
    if (event === 'over') {
      this.outro = OUTRO;
      this.whistle(0.9, true);
      const [a, b] = match.score;
      this.letGo();
      this.say(
        a === b
          ? this.plan.shootout
            ? 'Full time. It goes to penalties'
            : 'Full time'
          : a > b
            ? 'Full time. You win!'
            : 'Full time. They win',
        a === b ? 'plain' : a > b ? 'us' : 'them',
        OUTRO,
      );
      this.referee.signal('time', 1);
      this.tell({
        type: 'full-time',
        score: [a, b],
        shootout: a === b && Boolean(this.plan.shootout),
      });
      if (a !== b) this.feel(a > b ? 0 : 1);
    } else if (event === 'halftime' || event === 'extra') {
      this.letGo();
      this.whistle(0.8, true);
      this.say(
        event === 'extra'
          ? 'Level! The next goal wins'
          : 'Half-time. Change of ends',
        'plain',
        3,
      );
      this.referee.signal('time', 1);
      this.tell(
        event === 'extra'
          ? { type: 'golden-goal' }
          : { type: 'halftime', score: [match.score[0], match.score[1]] },
      );
    } else if (event === 'kickoff') {
      this.lineUp();
      this.whistle();
    } else if (event === 'late') {
      const r = late(match.restart!, this.half);
      this.tell({ type: 'four-seconds', team: other(r.team) });
      this.tally.late += 1;
      this.award(r.kind, r.team, r.a, r.b);
      this.say(
        `Four seconds are over: ${RESTART_NAME[r.kind].toLowerCase()} ${r.team === 0 ? 'for you' : 'for them'}`,
        r.team === 0 ? 'us' : 'them',
      );
    }

    const left = Math.ceil(match.clock);
    if (left <= 10 && left > 0 && left < this.counted) {
      this.counted = left;
      this.tell({ type: 'last-seconds', left });
    } else if (left > 10) this.counted = 11;

    this.controls(dt);
    for (const m of men) {
      if (m.slide >= 0) this.sliding(m, dt);
      this.receive(m);
      m.stun = Math.max(0, m.stun - dt);
      m.cool = Math.max(0, m.cool - dt);
      if (m.kicking) this.foot(m, dt);
    }
    this.roll(dt);

    const phase = match.phase;
    if (phase === 'play') {
      this.settle(dt);
      if (this.owner) this.dribble(this.owner, dt);
      // A ball that has left the world comes back at the middle line.
      if (pitch.lost(ball)) {
        stage.p(0, Math.sign(this.wasB) * this.field.side, 0, p);
        this.award('kickin', other(this.last), 0, stage.b(p.x, p.z));
      }
    } else if (phase === 'restart') {
      const r = match.restart!;
      if (!r.ready) this.fetch(dt);
      else {
        this.since += dt;
        // Walk off with it at the kick-off, or wait too long: play goes on.
        const { you } = this;
        if (
          r.kind === 'kickoff' &&
          (this.since > 6 ||
            (r.team === 0 &&
              !this.ai(you) &&
              this.distance(you) < 0.75 &&
              Math.hypot(you.who.vx, you.who.vz) > 1))
        ) {
          this.live(you);
          // It stays at your feet: you do not run past it.
          you.cool = 0;
        }
      }
    }
    this.planning -= dt;
    if (this.planning <= 0) {
      this.planning = 0.12;
      this.path.plan(ball, pitch.fence);
    }
    this.idle(dt);
    this.sorting -= dt;
    if (this.sorting <= 0 && (phase === 'play' || phase === 'restart')) {
      this.sorting = 0.2;
      this.sort();
    }
    for (const m of men) if (this.ai(m)) this.move(m, dt);
    this.stances();
    this.referee.update(dt, ball);
    this.getUp(dt);
    this.apart(dt);
    this.rest(dt);
  }

  /** The screen before the match: you stand there, waiting. */
  private waits(dt: number) {
    const { stage, men } = this;
    for (const m of men) {
      m.who.push(dt, 0, 0, 9);
      m.who.stand(EASY);
    }
    stage.update(dt, this.ball);
    this.draw(dt);
  }

  /** Do you go for the ball when you are the one to go? */
  private idle(dt: number) {
    const { you, ball } = this;
    const { who } = you;
    const dx = ball.x - who.at.x,
      dz = ball.z - who.at.z,
      d = Math.hypot(dx, dz) || 1;
    const closing = (who.vx * dx + who.vz * dz) / d;
    if (closing > 1.2 || d < 1.4) this.lazy = 0;
    else this.lazy += dt;
  }

  private move(m: Man, dt: number) {
    const { match, stage, half } = this;
    const { phase } = match;
    if (phase === 'play' || phase === 'restart') {
      const r = match.restart;
      if (r && this.taker === m) {
        if (r.ready && !m.keeper) this.take(m, dt);
        else if (r.ready) this.keep(m, dt);
      } else if (m.keeper) this.keep(m, dt);
      else this.brain(m, dt);
      if (m.you) this.drag(m);
      return;
    }
    if (phase === 'halftime') {
      // Over to the other end.
      const dir = this.dir(m.team);
      stage.p(m.home[0] * dir * (m.keeper ? 0.9 : 1), m.home[1] * dir, 0, p);
      const left = m.who.go(dt, p.x, p.z, 3.4, 8);
      if (left > 0.5) this.turn(m, dt, p.x, p.z);
      else {
        stage.p(dir * half, 0, 0, p);
        this.turn(m, dt, p.x, p.z);
      }
    } else m.who.push(dt, 0, 0, 5);
    if (m.you) this.drag(m);
  }
  /** Tests: the walking player goes along with the computer's. */
  private drag(m: Man) {
    const { x, y, z } = m.who.at;
    this.ctx.player.teleport([x, y, z]);
  }

  /** A foot on its way takes the ball with it. */
  private foot(m: Man, dt: number) {
    const { ball, match } = this;
    const { who, kick } = m;
    kick.wait -= dt;
    who.aim.set(ball.x, ball.y, ball.z);
    if (kick.wait <= dt * 0.5) this.strike(m);
    else if (
      match.phase === 'play' &&
      kick.what !== 'tackle' &&
      this.distance(m) < 1.3 &&
      !this.holder
    ) {
      const dx = kick.x - who.at.x,
        dz = kick.z - who.at.z,
        d = Math.hypot(dx, dz) || 1;
      const s = 0.42 / d;
      const k = Math.min(1, dt * 12);
      ball.vx += (who.vx + (who.at.x + dx * s - ball.x) * 6 - ball.vx) * k;
      ball.vz += (who.vz + (who.at.z + dz * s - ball.z) * 6 - ball.vz) * k;
    }
  }

  /** The ball goes on for this frame. */
  private roll(dt: number) {
    const n = this.stage.ticker.due(dt);
    for (let i = 0; i < n; i += 1) {
      const r = this.match.restart;
      if (this.holder || this.carried || this.homing || r?.ready) return;
      this.step();
    }
  }

  /** Headers and leaps leave the ground. */
  private jumps() {
    for (const { who } of this.men)
      who.hop = (who.motion as F.Move | undefined)?.hop?.(who.t) ?? 0;
  }
  /** Bodies, hands and picture. */
  private rest(dt: number, still = false) {
    const { stage, men, ball, match } = this;
    if (match.phase === 'over' || still)
      for (const m of men) if (this.ai(m)) m.who.push(dt, 0, 0, 5);
    this.jumps();
    stage.update(dt, this.ball);
    if (match.phase === 'play')
      for (const m of men) if (m.keeper) this.hands(m);
    const held = this.holder ?? (this.carried ? this.taker : undefined);
    if (held) {
      carry(held.who, true, ball, p);
      this.pitch.placed(ball);
      this.wasA = stage.a(ball.x, ball.z);
      this.wasB = stage.b(ball.x, ball.z);
      this.wasH = ball.y - stage.court.y;
    }
    this.draw(dt);
    if (this.ctx.renderer && match.phase === 'play')
      this.replay.record(dt, this.shown);
  }

  /** A dive ends beside the place where it began: the feet go there at once. */
  private getUp(dt: number) {
    for (const { who } of this.men) {
      const shift = (who.motion as F.Move | undefined)?.shift;
      // Before it fades: the fading would draw the body back again.
      const end = shift
        ? who.motion!.seconds - (who.motion!.fade?.[1] ?? 0.25)
        : 0;
      if (!shift || who.t + dt * who.rate < end) continue;
      const k = shift * who.solver.scale;
      const { x, y, z } = who.at,
        { look: eyes } = who;
      const [lx, ly, lz] = [eyes.x, eyes.y, eyes.z];
      who.place(
        x + Math.cos(who.yaw) * k,
        y,
        z - Math.sin(who.yaw) * k,
        who.yaw,
      );
      eyes.set(lx, ly, lz);
      who.posture.hip.x -= k;
      this.pitch.keepInside(who.at, 0.3);
    }
  }

  private draw(dt: number) {
    const { stage, ball, men, shown, marks, you, ctx, match, party } = this;
    const { y } = stage.court;
    if (!party?.again) stage.show(shown, ball);
    const b = shown.position;
    stage.spots.put(0, b.x, y, b.z, 0.12, b.y - y, shown.visible ? 0.5 : 0);
    for (let i = 0; i < 10; i += 1) {
      const m = men[i]?.who.root.position;
      stage.spots.put(i + 1, m?.x ?? 0, y, m?.z ?? 0, 0.34, 0, m ? 0.32 : 0);
    }
    const { position: ref } = this.referee.who.root;
    stage.spots.put(11, ref.x, y, ref.z, 0.34, 0, 0.32);
    marks.clear(dt);
    const yaw = ctx.player.yaw(),
      pitch = ctx.player.pitch() + this.tilt;
    const { screen } = this;
    if (this.sets || this.intro || (party && !party.live)) {
      let cut = false;
      if (this.sets) {
        // You from the front, between the two parts of the menu.
        const { at: me, yaw: to } = you.who;
        const s = -Math.sin(to),
          c = -Math.cos(to);
        // The menu covers the left half: you stand right of the middle.
        at.set(me.x + s * 3.9 - c * 0.72, y + 1.2, me.z + c * 3.9 + s * 0.72);
        look.set(me.x - c * 0.72, y + 0.86, me.z + s * 0.72);
        cut = true;
      } else if (this.intro) {
        this.entrance.view(at, look);
        cut = this.entrance.t < 0.1;
      } else cut = party!.view(at, look);
      if (cut) stage.cutTo(at, look);
      if (ctx.renderer) this.shelters.look(at);
      stage.film(cut ? 1 : dt, at, look, this.intro ? 44 : 38, 5, 7);
      screen.untag();
      screen.again(party?.again ?? false);
      screen.bar(undefined);
      return;
    }
    screen.again(false);
    this.camera(dt, yaw, pitch, at, look);
    // No smoothing here: the picture points where the mouse points.
    stage.film(1, at, look, this.fov, 1e3);
    if (ctx.renderer) this.shelters.look(at);
    this.names(yaw);
    if (match.phase === 'over') return;
    marks.me(you.who.at.x, y, you.who.at.z);
    const r = match.restart;
    if (r && r.kind !== 'kickoff') {
      stage.p(r.a, r.b, 0, p);
      marks.place(p.x, y, p.z, r.team === 1);
    }
    const { value } = this.charger;
    const near = this.owner === you || value > 0 || this.reach;
    const { green, over } = POWER[this.level];
    screen.bar(
      value > 0 && !party
        ? { fair: [green[0] - 0.22, over], green, over, needle: value }
        : undefined,
    );
    if (!near) return;
    this.aimAt(yaw, pitch, p);
    marks.aim(p.x, p.y, p.z, y, ctx.camera);
    const mate = this.mateAt(yaw);
    if (mate) marks.passTo(mate.who.at.x, y, mate.who.at.z);
  }

  /** You, the friend who would get the pass, and the other one with the ball. */
  private names(yaw: number) {
    const { screen, you, owner, ctx } = this;
    const { camera } = ctx;
    // The view has just been moved: names belong to the new one.
    camera.updateMatrixWorld?.();
    const over = (t: 'you' | 'mate' | 'foe', m: Man | undefined) => {
      const { x, y, z } = (m ?? you).who.at;
      screen.tag(t, m?.id.name ?? '', x, y + 2.02, z, camera);
    };
    over('you', owner === you ? undefined : you);
    over(
      'mate',
      owner?.team === 0 && !owner.you
        ? owner
        : owner === you || this.reach
          ? this.mateAt(yaw)
          : undefined,
    );
    over(
      'foe',
      owner?.team === 1
        ? owner
        : this.holder?.team === 1
          ? this.holder
          : undefined,
    );
  }

  /** Behind you, turned with the mouse, always inside the fence. */
  private camera(
    dt: number,
    yaw: number,
    tilt: number,
    from: Vector3,
    to: Vector3,
  ) {
    const { stage, eye } = this;
    const { x, z } = eye;
    const { y } = stage.court;
    const pitch = clamp(tilt, -0.7, 0.6);
    const s = Math.sin(yaw),
      c = Math.cos(yaw);
    if (dt > 0) {
      const { u, v: w } = stage.court;
      const room = toEdge(
        stage.court,
        stage.a(x, z),
        stage.b(x, z),
        s * u[0] + c * u[1],
        s * w[0] + c * w[1],
      );
      // Nearer in front of the goal; never moving while you aim.
      const near = clamp((this.toGoal(this.you) - 5) / 5, 0, 1);
      const want = clamp(room - 0.4, 1.4, CLOSER + (BACK - CLOSER) * near);
      if (this.charger.value === 0 || want < this.back)
        this.back += (want - this.back) * ease(want < this.back ? 9 : 3, dt);
      // Close behind you more has to fit into the picture.
      this.fov +=
        (FOV + clamp(CLOSER - this.back, 0, 4) * 5 - this.fov) * ease(6, dt);
    }
    const { back } = this;
    const k = back / BACK;
    // A little to the right, so that the ball is not hidden behind you; close
    // to the goal more, for the keeper.
    const aside = 0.6 + Math.min(0.5, (1 - k) * 2.4);
    from.set(
      x + s * back + c * aside,
      y + 1.75 + (HIGH - 1.75) * k + (1 - k) * 0.7 - pitch * 1.1,
      z + c * back - s * aside,
    );
    this.pitch.keepInside(from, 0.4);
    to.set(
      x - s * 6 + c * (aside - 0.2),
      y + 0.12 + Math.tan(pitch) * 8,
      z - c * 6 - s * (aside - 0.2),
    );
  }

  /** What the keys do now, as pictures. */
  private keys(): readonly Key[] {
    const { owner, you, match } = this;
    if (this.intro || this.party) return SKIP;
    // They are known after a while.
    if (this.played > KEYS) return NOTHING;
    const r = match.restart;
    if (match.phase === 'halftime' || match.phase === 'over') return NOTHING;
    if (r && r.kind !== 'kickoff') return r.team === 0 ? DEAD : NOTHING;
    if (owner === you || (r && r.team === 0)) return WITH;
    if (owner?.team === 0) return FRIEND;
    return this.reach && !owner ? LOOSE : AGAINST;
  }

  /** The strip at the top, the word in the middle, the keys at the bottom. */
  private write(text: string) {
    const { screen, match: m, owner, holder } = this;
    if (this.sets) return;
    const has = owner ?? holder;
    const r = m.restart;
    screen.duel({
      us: {
        name: 'Your team',
        score: m.score[0],
        note: has?.team === 0 ? has.id.name : '',
        on: has?.team === 0 || (!has && r?.team === 0),
      },
      them: {
        name: 'Others',
        score: m.score[1],
        note: has?.team === 1 ? has.id.name : '',
        on: has?.team === 1 || (!has && r?.team === 1),
      },
      middle: [
        clockText(m.clock),
        m.phase === 'halftime'
          ? 'Half-time'
          : m.half === 3
            ? 'Golden goal'
            : m.half === 1
              ? '1st half'
              : '2nd half',
      ],
      last: m.clock <= 10,
      marks: this.scorers.slice(-6),
      colors: TEAM_COLORS,
    });
    const { party, told } = this;
    if (this.intro)
      screen.big(
        this.entrance.t < 3.4 ? 'Futsal' : '',
        `${this.size} v ${this.size}`,
      );
    else if (this.goalTime > 0 && !party?.again)
      screen.big(
        'GOAL',
        this.goalWord,
        'plain',
        this.goalFor === 0 ? 'is-us' : 'is-them',
      );
    else if (party) screen.big('');
    else if (m.phase === 'over' || m.phase === 'halftime') {
      const [word, ...sub] = this.message.split('. ');
      screen.big(
        this.messageTime > 0 ? word! : '',
        sub.join('. '),
        TONE[this.tone],
      );
    } else if (told && this.toldTime > 0)
      screen.big(told.word, told.sub, told.tone);
    else screen.big('');
    // Half-time and the end stand there in big letters already.
    const ends = m.phase === 'over' || m.phase === 'halftime';
    screen.word(party || this.intro || ends ? '' : text);
    screen.call(this.shoutTime > 0 && !party ? this.shout : '', 'yes');
    screen.keys(this.keys());
    screen.state(`${m.phase}|${r?.kind ?? ''}|${m.half}|${m.clock.toFixed(1)}`);
  }

  hud(): MiniGameHud {
    if (this.inner) return this.inner.hud();
    this.booth.write(this.screen);
    const m = this.match;
    const score = `You ${m.score[0]} – ${m.score[1]} Them`;
    const paused = this.pause.hud(score, 'The match waits for you.');
    if (paused) return paused;
    if (this.sets)
      return {
        own: true,
        score,
        status: 'Before the match',
        help: 'Arrow keys and Enter work too',
        setup: this.settings(),
      };
    const r = m.phase === 'restart' ? m.restart : undefined;
    const half =
      m.half === 3 ? 'Golden goal' : m.half === 1 ? '1st half' : '2nd half';
    const clock = clockText(m.clock);
    const mine = r && r.kind !== 'kickoff' && r.team === 0 ? r : undefined;
    const youTake = mine && this.taker === this.you;
    const text =
      this.messageTime > 0 && !(youTake && mine.ready)
        ? this.message
        : youTake
          ? mine.ready
            ? `${RESTART_NAME[mine.kind]}: kick it, ${Math.ceil(mine.left)}`
            : `${RESTART_NAME[mine.kind]}: go to the yellow ring`
          : r
            ? `${RESTART_NAME[r.kind]} ${r.team === 0 ? 'for you' : 'for them'}`
            : '';
    this.write(this.coming ? 'The players are coming…' : text);
    return {
      own: true,
      score,
      status: this.coming
        ? 'The players are coming…'
        : text || `${half} · ${clock}`,
      help: HELP,
      ...(this.charger.value > 0 ? { charge: this.charger.value } : {}),
    };
  }

  result() {
    if (!this.inner) return this.done;
    const r = this.inner.result();
    if (!r) return undefined;
    const [you, them] = this.match.score;
    return {
      ...r,
      summary: `${you}–${them} after the golden goal. ${r.summary}`,
      score: { you, them, ...r.score },
    };
  }

  private clean() {
    this.talk.silence();
    this.sharpAgain();
    this.shelters.dispose();
    this.screen.dispose();
    this.marks.dispose();
    this.stage.dispose();
  }
  dispose() {
    if (this.inner) this.inner.dispose();
    else this.clean();
  }
}
