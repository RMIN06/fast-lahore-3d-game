import { Vector3 } from 'three';
import type { Mesh } from 'three';
import type { Look } from '../../systems/input-map';
import { aimWithMouse, freeMouse } from '../../state/mouse-lock';
import { noteDaily } from '../../systems/daily';
import { writeKept } from '../../systems/keep';
import { Stands } from '../../world/audio-stands';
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
import { Replay, replayPick } from '../sports/replay';
import { Stage, clamp, ease } from '../sports/stage';
import type { Key } from '../sports/tv';
import { goalAngles, LONG_AGO } from './angles';
import { showKeysOf } from './card';
import { gifted, OURS, THEIRS } from './cast';
import { KEEPER_COLORS, kitOf, TEAM_COLORS } from './colors';
import { Commentary } from './commentary';
import {
  GRIP,
  HELP,
  PACES,
  PassKey,
  Power,
  VIEWS,
  WITH_BALL,
  cornerFor,
  intoRun,
  mateFor,
  timeToBall,
  wayOf,
} from './control';
import type { Side, View, Way } from './control';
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
  BENDS,
  KICKS,
  PLACED,
  POWER,
  TOP,
  chipTime,
  curl,
  falls,
  passFor,
  shotFor,
  verdictOf,
} from './plays';
import { Referee } from './referee';
import { MatchTape } from './replay';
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
import {
  FIRST,
  HALVES,
  LEVELS,
  LEVEL_NAMES,
  SETUP,
  TIMES,
  VIEW_NAMES,
  savedSetup,
} from './saved';
import { FutsalScreen } from './screen';
import { Shelters } from './shelters';
import { SideView } from './sideview';
import type { Seen } from './sideview';
import {
  FRIENDS,
  SKILLS,
  decide,
  keepAway,
  lane,
  newChoice,
  passSpeed,
  places,
  runInto,
  space,
  throughTo,
} from './think';
import type { Asking, Body, Field, Lead, Level, Skill } from './think';

// A futsal match, 3 v 3 or 5 v 5, against students. The ball is only ever
// moved by touches: dribbling is a row of small pushes, a shot happens when the
// foot gets there, and a save when hands meet the ball.
// rules.ts keeps the time and the score, lines.ts sees when the ball is out,
// think.ts decides for the others; here it is all played.

export { KEEPER_COLORS, TEAM_COLORS };
export { savedView } from './saved';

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
/** From the side the leg is seen to swing, and the body turns first (s). */
const SWING = 0.12,
  ROUND = 0.2;
/** Seen from behind: running without a key, and with Shift. */
const PACE = { walk: 3.8, sprint: 4.7 } as const;
/** With the leg drawn back for a shot, and just after a feint. */
const AIMING = { walk: 2.9, sprint: 3.4 } as const,
  BURST = { walk: 4.9, sprint: 5.5 } as const;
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
export interface Kick {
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
  /** So long he runs on into the open, for a pass (s). */
  dash: number;
}

/** Players in a team, with the keeper; two only among friends. */
export type Size = 2 | 3 | 5;
export interface MatchPlan {
  size: Size;
  /** Seconds of a half and how good the others are; left out: you are asked. */
  half?: number;
  level?: Level;
  /** Which time is chosen when you are asked; left out: that of last time. */
  time?: number;
  /** From the side with the keys (left out), or behind you with the mouse. */
  view?: View;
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
    n === 2
      ? [[0.3, 0]]
      : n === 3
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
/**
 * Where somebody turns who should look along `still`: when he runs, along his
 * way, and in between a share of both, so that nobody twitches at walking pace.
 */
export function runYaw({ vx, vz }: { vx: number; vz: number }, still: number) {
  const k = clamp((Math.hypot(vx, vz) - 0.6) / 1.1, 0, 1);
  if (k === 0) return still;
  const by = Math.atan2(-vx, -vz) - still;
  return still + Math.atan2(Math.sin(by), Math.cos(by)) * k * k * (3 - 2 * k);
}

const meeting: Meeting = { time: 0, x: 0, y: 0, z: 0 };
const target: Vec3 = [0, 0, 0],
  v: Vec3 = [0, 0, 0],
  spin: Vec3 = [0, 0, 0];
const gone: Out = { over: 'side', s: 1, a: 0, b: 0, h: 0 };
const choice = newChoice();
const wish = new Vector3();

const VOICES = stylesOf('futsal');
const WORDS =
  'WASD or arrows run · J pass, held: into the run · Hold K and let go in the green: shoot · Space: trick, while J or K is held: over them · Shift sprint · Without the ball: hold J to win it, K slide, L change player · Esc: pause';
const WORDS_BEHIND =
  'WASD run · Shift sprint · Hold left mouse and let go in the green: shoot · Right mouse: pass, or ask for the ball · Space: feint · F: tackle, with Shift: slide · E: change player · Esc: pause';
const SKIP: readonly Key[] = [{ key: 'left', text: 'Go on' }];
const NOTHING: readonly Key[] = [];
// From the side, while it matters what they do.
const HAVE: readonly Key[] = [
  { key: 'J', text: 'Pass, hold: into the run' },
  { key: 'K', text: 'Hold: shoot' },
  { key: 'Space', text: 'Trick' },
  { key: 'Shift', text: 'Sprint' },
];
/** Near the goal the shot is what one should think of. */
const NEAR: readonly Key[] = HAVE.map((k) =>
  k.key === 'K' ? { ...k, tip: true } : k,
);
const PUT: readonly Key[] = [
  { key: 'WASD', text: 'Aim' },
  { key: 'J', text: 'Pass' },
  { key: 'K', text: 'Hold: kick' },
];
/** While the leg is back. */
const SHOOTS: readonly Key[] = [
  { key: 'K', text: 'Let go in the green' },
  { key: 'WS', text: 'Corner' },
  { key: 'Space', text: 'Over the keeper' },
];
const PLAYS: readonly Key[] = [
  { key: 'J', text: 'Let go: into the run' },
  { key: 'Space', text: 'Over their legs' },
];
const COMES: readonly Key[] = [
  { key: 'J', text: 'Pass on at once' },
  { key: 'K', text: 'Hold: shoot at once' },
];
const HUNT: readonly Key[] = [
  { key: 'J', text: 'Hold: win the ball' },
  { key: 'K', text: 'Slide' },
  { key: 'L', text: 'Change player' },
];
const WAIT: readonly Key[] = [
  { key: 'WASD', text: 'Run' },
  { key: 'L', text: 'Change player' },
];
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
const SWAPPED = [TEAM_COLORS[1], TEAM_COLORS[0]] as const;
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
  protected readonly booth = new Booth(this.talk, this.voice, VOICES);
  /** What the people round the court shout; they give way to a speaking voice. */
  protected readonly stands = new Stands(() => Math.max(0.5, this.booth.crowd));
  protected readonly people = new Map<string, Athlete>();
  /** Those who are on the court now, with the referee. */
  private readonly playing: Athlete[] = [];
  private readonly pause: Pause;
  protected readonly entrance: Entrance;
  protected readonly referee: Referee;
  protected readonly replay: MatchTape;
  /** The slow replay of a goal. */
  protected readonly repeat: Replay | undefined;
  private readonly shelters: Shelters;
  private readonly moves: F.Variants;
  private readonly sharpAgain: () => void;
  /** When somebody does something small next (s). */
  protected lively = 1;
  protected party: Party | undefined;
  private level: Level = 'normal';
  private chosen = { ...FIRST };
  /** How you see and play it. */
  protected mode: View;
  /** The screen before the match is open; then both sides walk in. */
  private sets = false;
  protected intro = false;
  protected readonly arrival = new Arrival();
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
  protected readonly bodies: Body[] = [];
  private readonly field: Field;
  private goals: Float32Array;
  protected readonly shown: Mesh;
  protected readonly path: Path;
  private readonly marks: Marks;
  protected readonly charger = new Charger(0.8);
  protected readonly half: number;
  /** Who has the ball at the feet, and which keeper holds it. */
  owner: Man | undefined;
  protected holder: Man | undefined;
  /** Who kicked the ball last, and which team touched it last. */
  protected kicker: Man | undefined;
  protected last: Team = 0;
  /** Nobody has touched the ball since this restart. */
  private direct: RestartKind | undefined;
  /** Seconds a shot may still be on its way. */
  private shot = 0;
  protected holding = 0;
  protected planning = 0;
  protected sorting = 0;
  /** Of each team: who goes for the ball. */
  protected readonly first: [Man | undefined, Man | undefined] = [
    undefined,
    undefined,
  ];
  /** How long you have not gone for a ball that is yours to get. */
  protected lazy = 0;
  /** You asked for the ball: seconds left. */
  protected call = 0;
  /** A pass clicked a little too early: seconds left, and its view. */
  private early = 0;
  /** The pass key from the side line. */
  private readonly pass = new PassKey();
  /** Space while the leg is back: over their legs, or over the keeper. */
  private loft = false;
  private readonly earlyLook: Look = { yaw: 0, pitch: 0 };

  // Playing from the side line (control.ts).
  protected readonly tv: SideView;
  protected readonly power = new Power(0.9, ['shoot', 'primary']);
  /** The held keys on the court. */
  protected readonly way: Way = { a: 0, b: 0 };
  private readonly sight: Seen = { a: 0, b: 0, va: 0, ya: 0, yb: 0 };
  /** The game moves you this frame: a pass comes, or no key is held. */
  protected helped = false;
  /** You have just become this one: he goes on by himself until a key changes. */
  protected readonly guide = { left: 0, forward: 0, right: 0, pass: false };
  /** The mate who would get the pass now. */
  protected next: Man | undefined;
  /** Seconds since the last change of player, and until the game may change. */
  private changed = 9;
  private locked = 0;
  /** J is held, and how long you have been at their ball. */
  private pressing = false;
  private atBall = 0;
  /** How long the one with the ball has had it. */
  private had = 0;
  private hadBy: Man | undefined;

  // A restart: who takes it and how far that is.
  protected taker: Man | undefined;
  private job: 'ball' | 'spot' | 'down' = 'ball';
  protected carried = false;
  /** The ball rolls to its place by itself (yours to take). */
  protected homing = false;
  protected since = 0;
  protected patience = 0;

  // The ball before the present step (court metres).
  private wasA = 0;
  private wasB = 0;
  private wasH = 0;

  protected message = '';
  private tone: 'us' | 'them' | 'plain' = 'plain';
  protected messageTime = 0;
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
  protected shotFar = 0;
  /** Seconds since the last shot left the foot. */
  protected shotAgo = 9;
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
  protected tilt = 0;
  private fov = FOV;
  protected outro = 0;
  protected done: MiniGameResult | undefined;
  private inner: Session | undefined;
  /** Direction your player runs or looks. */
  private heading = 0;
  /** The camera follows this smoothed place; its direction is never late. */
  private readonly eye = new Vector3();
  private back = BACK;

  constructor(
    protected readonly ctx: MiniGameContext,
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
    this.tv = new SideView(stage);
    this.mode = plan.view ?? 'side';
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
    this.replay = new MatchTape(
      () => this.playing,
      this.shown,
      this.pitch.goals.flatMap((g) => g.nets),
    );
    if (ctx.renderer && (!ctx.cast || this.shares))
      this.repeat = new Replay(this.replay, stage, this.shown);
    this.sharpAgain = ctx.renderer ? lighterPicture() : () => {};
    this.pause = new Pause(
      ctx,
      () => [
        ['Restart', () => this.again()],
        ['Change the match', () => this.open()],
        ...this.booth.picks(() => this.pause.show()),
        ...(this.repeat ? [replayPick(() => this.pause.show())] : []),
      ],
      () => !this.sets,
    );
    this.cast(plan.size);
    this.setLevel(plan.level ?? 'normal');
    this.charger.reset(ctx.input);
    this.lineUp();
    if (!plan.half || !plan.level) {
      const kept = savedSetup();
      this.chosen = {
        ...kept,
        time: plan.time ?? kept.time,
        view: plan.view ? VIEWS.indexOf(plan.view) : kept.view,
      };
      this.open();
    }
  }

  /** Somebody of this person's looks. */
  protected body(
    id: string,
    person: (typeof OURS)[number]['person'],
    shirt: string,
    stance: Stance,
    bib: { color: string; number: number },
    stripe = '#3a3d46',
  ): Athlete {
    const { stage } = this;
    const own = `futsal-${id}`;
    if (this.ctx.cast?.(own))
      return stage.athlete(own, shirt, stance, 'other', bib, {
        color: '#1d222c',
        stripe,
      });
    const who = new Athlete(
      stage.players.figure({
        id: own,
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
  private cast(size: Size) {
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
          skill: FRIENDS,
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
          dash: 0,
        });
        bodies.push({ a: 0, b: 0, va: 0, vb: 0, team, keeper, you });
      }
    this.playing.length = 0;
    this.playing.push(...men.map((m) => m.who), this.referee.who);
    this.goals = new Float32Array(men.length * 2);
    this.you = men[size - 1]!;
  }
  protected size: Size = 3;

  // ---------------------------------------------------------- before the match

  /** Opens the screen on which everything can be set. */
  private open() {
    this.pause.close();
    this.myself();
    this.sets = true;
    showKeysOf(VIEWS[this.chosen.view]!);
    this.intro = false;
    this.party = undefined;
    this.repeat?.stop();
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
          options: LEVEL_NAMES,
          at: chosen.level,
        },
        { id: 'view', label: 'View', options: VIEW_NAMES, at: chosen.view },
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
    else if (row === 'view' && VIEWS[i]) this.chosen.view = i;
    else return;
    showKeysOf(VIEWS[this.chosen.view]!);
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
    this.mode = VIEWS[chosen.view]!;
    // Only the view from behind aims with the middle of the picture.
    globalThis.document?.documentElement.classList.toggle(
      'playing-aimed',
      !this.side,
    );
    aimWithMouse(ctx);
    this.again(!ctx.renderer);
    if (!ctx.renderer) return;
    this.enter();
  }
  /** Both sides walk in. */
  protected enter(men?: boolean) {
    this.intro = true;
    const side = (team: Team) =>
      this.men
        .filter((m) => m.team === team)
        .sort((a, b) => Number(b.you) - Number(a.you))
        .map((m) => m.who);
    this.entrance.begin(side(0), side(1).reverse(), men);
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
    this.day = { goals: 0, assists: 0, far: 0 };
    this.party = undefined;
    this.repeat?.stop();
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
    this.power.reset(ctx.input);
    this.talk.begin();
    this.lineUp();
    if (loud) this.whistle();
  }
  /** The two files walk to the middle; a click goes on. */
  protected walkIn(dt: number) {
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
  protected lift = false;
  protected skips() {
    const { input } = this.ctx;
    let hit = false;
    for (const a of ['primary', 'jump', 'secondary', 'pass', 'shoot'] as const)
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

  /** Your goals and passes in this match, for the goal of the day. */
  private day = { goals: 0, assists: 0, far: 0 };
  private dayGoal({ by, pass, metres }: FutsalEvent & { type: 'goal' }) {
    const { day } = this;
    if (by?.you) {
      day.goals += 1;
      day.far = Math.max(day.far, metres ?? 0);
    }
    if (pass?.you) day.assists += 1;
    noteDaily('futsal', day);
  }

  /** Everything worth a word goes through here. */
  protected tell(e: FutsalEvent) {
    if (e.type === 'goal') this.dayGoal(e);
    this.onEvent?.(e);
    this.talk.hear(e);
    this.stands.hear(e);
    const said = feedback(e);
    if (said) {
      this.told = said;
      this.toldTime = 1.5;
    }
  }

  get freeMovement() {
    if (this.inner) return this.inner.freeMovement;
    // From the side the game runs with your body: with weight, on its own keys.
    return !this.side && !this.sets && !this.intro && !this.party;
  }
  /** Seen from the side line and played with the keys alone. */
  get side() {
    return this.mode === 'side';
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
        m.team || this.plan.auto ? SKILLS[level] : FRIENDS,
        m.id.you
          ? undefined
          : (m.team ? THEIRS : OURS)[m.n - (m.team ? this.size : 0)],
      );
  }

  /** The way a team attacks: +1 or −1 along the court. */
  /**
   * From the side you attack to the right all the time: one thing less to
   * think of. (At the other side line trees would stand before the camera.)
   */
  protected fixEnds() {
    if (this.side) this.match.ends = -1;
    this.referee.line = this.side ? 1 : -1;
  }
  /** Your team; only among friends it can be the second one. */
  protected get our(): Team {
    return this.you.team;
  }
  /** Goals: yours first. */
  protected get ours(): [number, number] {
    const [a, b] = this.match.score;
    return this.our ? [b, a] : [a, b];
  }
  /** The side line at which the camera stands: the one without trees. */
  protected get line(): Side {
    return this.dir(this.our) as Side;
  }
  /** Without a key the game moves you when you are of use, and helps with a pass. */
  protected get guides() {
    return true;
  }
  /** Only looks on: nobody here is you, and no key plays. */
  protected get watches() {
    return false;
  }
  /** Behind the name of a restart. */
  protected whose(team: Team): string {
    return team === this.our ? 'for you' : 'for them';
  }
  /** What the two sides are called on the strip, yours first. */
  protected get sides(): readonly [string, string] {
    return ['Your team', 'Others'];
  }
  protected get strip(): readonly [string, string] {
    return this.sides;
  }
  /** Close to the fence the camera behind you goes up, so that you stay in the picture (0..1). */
  protected get lifts() {
    return 0;
  }
  protected dir(team: Team) {
    return attacks(this.match, team);
  }
  /** Does the computer move this one? */
  protected ai(m: Man) {
    return !m.you || this.plan.auto === true;
  }
  /** Does it move him just now? Also you, while you wait for a pass. */
  protected led(m: Man) {
    return this.ai(m) || (m === this.you && this.side && this.helped);
  }

  protected setBall(x: number, y: number, z: number, rolling = true) {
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

  /** Who kicks off. */
  protected starter(team: Team): Man {
    return team === 0
      ? this.you
      : this.men.filter((m) => m.team === 1 && !m.keeper).at(-1)!;
  }

  /** Everybody to their places for a kick-off. */
  protected lineUp() {
    this.fixEnds();
    const { stage, ball, match, ctx, half } = this;
    const team = match.kickoff;
    this.letGo();
    stage.p(0, 0, ball.spec.radius, p);
    this.setBall(p.x, p.y, p.z);
    const taker = this.starter(team);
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
        this.lookAlong(yaw, p);
      }
    }
    this.guide.left = this.locked = this.had = 0;
    this.hadBy = undefined;
    this.changed = 9;
    stop(match, 'kickoff', team, 0, 0).ready = true;
    this.tally.kickoff += 1;
    this.taker = taker;
    taker.think = 0.8 + ctx.random() * 0.5;
    this.replay.clear();
    this.referee.place();
    this.referee.signal('kickoff', this.dir(team));
    this.newPicture();
    this.tell({ type: 'kickoff', team, half: match.half });
  }

  private lookAlong(yaw: number, from: Vector3) {
    this.heading = yaw;
    this.eye.copy(from);
    this.tilt = this.pitchWas = 0;
    this.yawWas = yaw;
  }
  /** The camera jumps to its place; with `yaw` it looks another way from there. */
  protected newPicture(yaw?: number) {
    const { stage, ctx } = this;
    if (yaw !== undefined) this.lookAlong(yaw, this.you.who.at);
    this.back = BACK;
    this.fov = FOV;
    const ahead = this.watches ? 0 : this.dir(this.our);
    this.tv.turn(this.line, this.seen(), ahead);
    if (this.side) this.tv.place(at, look);
    else this.camera(0, yaw ?? ctx.player.yaw(), 0, at, look);
    stage.cutTo(at, look);
  }

  protected say(
    text: string,
    tone: 'us' | 'them' | 'plain' = 'plain',
    time = 2.2,
  ) {
    this.message = text;
    this.tone = tone;
    this.messageTime = time;
  }
  protected whistle(strength = 0.6, long = false) {
    this.stage.sound(long ? 'whistle-long' : 'whistle', this.ball, {
      strength,
    });
  }

  // --------------------------------------------------------------- restarts

  /** The referee stopped play: the ball goes to `team` at (a, b). */
  protected award(kind: RestartKind, team: Team, a: number, b: number) {
    const { match, men } = this;
    this.letGo();
    stop(match, kind, team, a, b);
    this.tally[kind] += 1;
    this.job = 'ball';
    this.whistle(kind === 'kickin' ? 0.45 : 0.6);
    this.tell({ type: 'restart', kind, team });
    this.awarded(kind, team);
    if (kind === 'clearance')
      this.taker = men.find((m) => m.team === team && m.keeper);
    else {
      this.stage.p(a, b, 0, p);
      let best: Man | undefined,
        least = Infinity;
      for (const m of men) {
        if (m.team !== team || m.keeper) continue;
        // You take it when you are about as near as the others.
        const d =
          this.distance(m, p.x, p.z) -
          (m.you && !this.ai(m) && !this.side ? 3 : 0);
        if (d < least) {
          least = d;
          best = m;
        }
      }
      this.taker = best;
      // Seen from the side you always take it yourself.
      if (this.side && team === 0 && best && !best.you) this.become(best);
    }
    for (const m of men) m.think = this.ctx.random() * 0.2;
    this.sorting = 0;
  }

  /** The arm of the referee, and the word for it. */
  protected awarded(kind: RestartKind, team: Team) {
    const ours = team === this.our;
    this.referee.signal(kind, this.dir(team));
    this.say(`${RESTART_NAME[kind]} ${this.whose(team)}`, ours ? 'us' : 'them');
  }

  /** The ball has been kicked: everything goes on. */
  protected live(by: Man) {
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

  protected ready() {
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
  protected fetch(dt: number) {
    const { stage, ball, match, men } = this;
    const r = match.restart!;
    this.since += dt;
    stage.p(r.a, r.b, ball.spec.radius, q);
    const sx = q.x,
      sy = q.y,
      sz = q.z;
    const { you } = this;
    const yours =
      !this.side &&
      r.team === this.our &&
      r.kind !== 'clearance' &&
      !this.ai(you) &&
      !this.carried;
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
              if (m.team === this.our && !m.you && !m.keeper) {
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
      if (this.led(m) && !hands) {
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
    if (!this.led(m)) return;
    this.errand(m, dt, sx, sy, sz);
  }

  protected takeUp(m: Man) {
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
    const to = Math.atan2(-(x - who.at.x), -(z - who.at.z));
    who.face(dt, still ? to : runYaw(who, to), 10);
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

  protected distance(m: Man, x = this.ball.x, z = this.ball.z) {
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
  protected swing(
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
    const lob = how === 'chip' || (!shot && ball.y - stage.court.y > AIR);
    const time = lob
      ? shot
        ? chipTime(d)
        : clamp(d / 9 + (how === 'chip' ? 0.36 : 0.12), 0.3, 1.25)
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
      // Hit with the laces it dips, with the inside it bends round the keeper.
      const over = shot && how === 'laces' ? 12 : 7;
      spin[0] = (dz / d) * over;
      spin[1] =
        shot && how === 'placed'
          ? curl(dx * stage.court.u[0] + dz * stage.court.u[1], stage.b(x, z))
          : 0;
      spin[2] = (-dx / d) * over;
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
      if (this.side && m.you && !this.ai(m)) this.follow(this.mate);
    }
    this.mate = undefined;
    this.direct = undefined;
    this.planning = 0;
    if (match.restart) this.live(m);
    this.shot = shot ? 1.8 : 0;
    // A computer player who has passed runs on: give and go.
    if (!shot && !m.keeper && match.phase === 'play') m.dash = 1.7;
    if (shot && how !== 'chip') this.thump(ball.speed);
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

  /** A hard ball is felt: the picture stops for a blink and shakes a little. */
  protected thump(speed: number) {
    const hard = clamp((speed - 12) / 6, 0, 1);
    if (hard <= 0) return;
    this.tv.shake(hard);
    if (this.stops && this.ctx.renderer) this.stop = 0.02 + hard * 0.03;
  }
  private stop = 0;
  /** Alone the time may stand still for a blink; among friends it cannot. */
  protected get stops() {
    return true;
  }

  /** Who is meant by the next pass. */
  protected mate: Man | undefined;
  /** Metres to the middle of the goal he attacks. */
  protected toGoal(m: Man) {
    const { stage, half } = this;
    const { x, z } = m.who.at;
    return Math.hypot(half * this.dir(m.team) - stage.a(x, z), stage.b(x, z));
  }

  /** Your foot goes for the ball: right place and moment, and it is yours. */
  protected stab(m: Man, d = this.distance(m)) {
    const { ball, stage, owner } = this;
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
      const reach = m.you && this.side ? HELP[this.level].reach : 0.7;
      if (d > this.distance(owner) + reach)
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
      if (m.team !== you.team || m === you) continue;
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
        r!.ready &&
        r!.team === you.team &&
        d < KICK_REACH + 0.25 &&
        !this.kicks(you.team),
      );
    if (match.phase !== 'play') return false;
    return d < (owner && owner.team !== you.team ? CONTROL : KICK_REACH);
  }
  protected kicks(team: Team) {
    for (const m of this.men) if (m.kicking && m.team === team) return true;
    return false;
  }

  protected controls(dt: number) {
    const { ctx, you, ball, match, stage } = this;
    const { who } = you;
    const { input } = ctx;
    if (this.plan.auto) {
      this.eye.copy(who.at);
      return;
    }
    if (this.side) return this.sideControls(dt);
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
      if (!can && this.owner?.team === this.our) {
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
        (click && this.owner && this.owner.team !== this.our
          ? click
          : undefined);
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
  private shoot(power: number, soon: number, over = false) {
    const { you, ball, stage, half, level, ctx } = this;
    const { lines } = this.pitch;
    const h = ball.y - stage.court.y;
    const metres = this.toGoal(you);
    const chips = over && h < AIR && metres < 13;
    const s = this.dir(this.our);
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
      const { help, over: high } = POWER[level];
      let to = b,
        y = p.y - stage.court.y;
      // Just beside the post: easy levels are kind.
      if (wide > 0 && wide < help) to = Math.sign(b) * (lines.post - 0.2);
      if (y > lines.bar - 0.12 && y < lines.bar + help) y = lines.bar - 0.2;
      if (verdict === 'hard') to += (ctx.random() - 0.5) * 0.9;
      if (chips) {
        // Under the bar from above, and never over it.
        y = lines.bar * 0.62;
        to = clamp(to, 0.5 - lines.post, lines.post - 0.5);
        verdict = 'none';
      } else if (power >= high) y = lines.bar + 0.35 + (power - high) * 5;
      stage.p(half * s, to, y, p);
    } else verdict = 'none';
    // From the side line you choose with the power alone.
    const how = chips
      ? 'chip'
      : shotFor(h, power, metres, this.side ? 0 : ctx.random());
    const speed =
      (7.5 + 9 * power) *
      (how === 'volley' ? 1.08 : how === 'header' ? 0.7 : 1);
    this.swing(you, how, 'shot', soon, p.x, p.y, p.z, speed);
    this.tell({ type: 'shot', by: you.id, how, metres, verdict });
  }

  /** Space with the ball: a step-over or a dropped shoulder. */
  protected trick(dt: number, playing: boolean) {
    const { you, ctx, men } = this;
    if (this.side && (this.power.value > 0 || this.pass.waits)) {
      // The leg is back already: now Space means over them.
      const down = ctx.input.isHeld('jump');
      if (down && !this.spaced) this.loft = true;
      this.spaced = down;
      this.feintIn -= dt;
      return;
    }
    if (this.side && this.owner !== you && this.burst > 0) this.burst = 0;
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
      const d = m.team !== you.team ? this.distance(m, who.at.x, who.at.z) : 9;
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
  protected beaten(m: Man, right: boolean) {
    m.stun = 0.85;
    m.cool = Math.max(m.cool, 0.85);
    m.near = 0;
    m.kicking = false;
    m.who.play(right ? F.WRONG_FOOT_L : F.WRONG_FOOT);
  }

  /** Down on the side with the leg out; (dx, dz) is back along the way. */
  protected slideIn(m: Man, dx: number, dz: number) {
    const { who } = m;
    m.slide = 0;
    m.slid = false;
    m.kicking = false;
    m.cool = SLIDE;
    who.yaw = Math.atan2(dx, dz);
    who.play(this.moves.pick('slide', [F.SLIDE, F.SLIDE_L]));
    this.stage.sound('swing', who.at, { strength: 0.3 });
  }
  protected sliding(m: Man, dt: number) {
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
    if (m === this.you) this.drag(m);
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
    stage.p(this.half * this.dir(this.our), 0, 0, p);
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

  /** Seconds until he stands between ball and goal, or has the free ball. */
  private toDefend(m: Man) {
    const { ball, stage, owner } = this;
    if (!owner) return this.timeTo(m);
    const x = ball.x + ball.vx * 0.3,
      z = ball.z + ball.vz * 0.3;
    return timeToBall(
      this.bodies[m.n]!,
      stage.a(x, z),
      stage.b(x, z),
      this.dir(m.team),
      m.skill.chase,
    );
  }

  /** E, L: you go on as the friend who is best placed for the ball. */
  protected change() {
    const { men, you } = this;
    if (you.kicking || you.slide >= 0) return;
    if (this.match.restart && this.taker === you) return;
    let best: Man | undefined,
      least = Infinity;
    for (const m of men) {
      if (m.team !== 0 || m === you || m.keeper || m === this.taker) continue;
      const d = this.toDefend(m);
      if (d < least) {
        least = d;
        best = m;
      }
    }
    if (best) this.become(best);
  }
  /** From now on you are this one; the other goes on by himself. */
  protected become(best: Man) {
    const { you, ctx } = this;
    if (best === you) return;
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
    this.changed = this.atBall = this.burst = 0;
    ctx.player.teleport([best.who.at.x, this.stage.court.y, best.who.at.z]);
    this.sorting = 0;
    if (!this.side) return;
    // The keys that are held were meant for the other one.
    const { forward, right } = ctx.input.axes();
    Object.assign(this.guide, { left: 0.45, forward, right, pass: false });
  }

  // ------------------------------------------------------ from the side line

  /** What the camera follows. */
  protected seen(): Seen {
    const { sight, stage, ball, you } = this;
    // Who only looks on follows the ball.
    const { x, z } = this.watches ? ball : you.who.at;
    sight.a = stage.a(ball.x, ball.z);
    sight.b = stage.b(ball.x, ball.z);
    sight.va = this.along();
    sight.ya = stage.a(x, z);
    sight.yb = stage.b(x, z);
    return sight;
  }

  /** How long somebody has had the ball, and how long nobody. */
  protected clocks(dt: number) {
    const { owner, guide } = this;
    if (owner === this.hadBy) this.had += dt;
    else {
      this.hadBy = owner;
      this.had = 0;
    }
    this.changed += dt;
    this.locked -= dt;
    guide.left -= dt;
  }
  /** They leave him alone: he has only just got the ball. */
  protected spared(m: Man) {
    return (
      m.team === 0 &&
      this.plan.auto !== true &&
      this.hadBy === m &&
      this.had < HELP[this.level].grace
    );
  }

  /** A pass is on its way: from now on you are the one who gets it. */
  protected follow(mate: Man | undefined) {
    if (!mate || mate.keeper) return;
    this.become(mate);
    this.guide.left = 2.6;
    this.guide.pass = true;
  }

  /** The game gives you the one who matters now. */
  protected choose() {
    const { you, owner, holder, men, guide } = this;
    if (owner?.team === 0) return owner.keeper ? undefined : this.become(owner);
    if (you.kicking || you.slide >= 0 || holder) return;
    if (guide.pass && guide.left > 0 && !owner && this.passer) return;
    guide.pass = false;
    // Not while you are at him, and not twice in a moment.
    if (this.locked > 0 || this.changed < 0.45 || this.distance(you) < 1.4)
      return;
    const mine = this.toDefend(you);
    // Who is far behind gives way sooner than who is nearly there.
    let best: Man | undefined,
      least = mine - clamp(0.6 - mine * 0.12, 0.28, 0.5);
    for (const m of men) {
      if (m.team !== 0 || m === you || m.keeper) continue;
      const t = this.toDefend(m);
      if (t < least) {
        least = t;
        best = m;
      }
    }
    if (best) this.become(best);
  }

  /** Who would get the pass now. */
  private receiver(): Man | undefined {
    const { you, stage, ball, bodies, way } = this;
    const a = stage.a(ball.x, ball.z),
      b = stage.b(ball.x, ball.z);
    const n = mateFor(bodies, you.n, way.a, way.b, (i) => {
      const o = bodies[i]!;
      return (
        lane(bodies, you.team, a, b, o.a, o.b, 9) +
        (o.a - a) * this.dir(you.team) * 0.06
      );
    });
    return this.men[n];
  }

  /** Puts `p` where a shot with this power would go. */
  private aimSide(power: number) {
    const { stage, field, ball, way } = this;
    const { corner } = HELP[this.level];
    const other = this.bodies[this.our ? 0 : this.size]!;
    const lift = Math.abs(way.b) > 0.3 ? way.b : 0;
    const b = cornerFor(
      lift,
      other.b,
      stage.b(ball.x, ball.z),
      field.post,
      corner,
    );
    return stage.p(this.half * this.dir(this.our), b, 0.3 + power * 0.95, p);
  }

  /** Everything the keys do while you look from the side line. */
  private sideControls(dt: number) {
    const { ctx, match, way, guide } = this;
    const { input } = ctx;
    const axes = input.axes();
    wayOf(axes, this.tv.side, way);
    const asked = way.a !== 0 || way.b !== 0;
    const play = match.phase === 'play',
      r = match.phase === 'restart' ? match.restart : undefined;
    if (play) this.choose();
    const { you, owner } = this;
    const { who } = you;
    const mine = owner === you,
      has = owner ?? this.holder,
      theirs = has !== undefined && has.team !== you.team;
    const rules = HELP[this.level];
    if (this.coming || this.party || match.phase === 'over') {
      this.power.reset(input);
      this.pass.reset();
      this.next = undefined;
      this.helped = this.pressing = false;
      return this.run(dt, false, true, false);
    }

    // ---- keys
    if (this.lift) {
      this.lift = input.isHeld('shoot') || input.isHeld('primary');
      this.power.reset(input);
    }
    const swap = input.take('swap') ?? input.take('interact');
    if (swap && play && !mine) {
      this.change();
      this.locked = 2.5;
    }
    const hold =
      input.isHeld('pass') ||
      input.isHeld('secondary') ||
      input.isHeld('tackle');
    if (theirs) {
      this.pass.reset();
      input.take('pass');
      input.take('secondary');
      this.power.reset(input);
      const down = input.take('shoot') ?? input.take('primary');
      if (down && play) this.lunge();
    }
    const can = (play || Boolean(r)) && !theirs && this.reach;
    // Shot and pass wait for each other: the one that was let go first counts.
    const passed = theirs ? undefined : this.pass.fire(input, can, EARLY, dt);
    const shot = this.power.fire(input, can, EARLY + dt);
    this.next = can || mine ? this.receiver() : undefined;
    const around = (x: number, z: number) =>
      -(x - who.at.x) * Math.sin(who.yaw) - (z - who.at.z) * Math.cos(who.yaw) <
      0
        ? ROUND
        : SWING;
    if (shot && can) {
      let power = Math.max(rules.soft, shot.power);
      if (!rules.over) power = Math.min(power, POWER[this.level].over - 0.02);
      this.aimSide(power);
      this.pass.reset();
      this.shoot(
        power,
        Math.max(0.03, around(p.x, p.z) - shot.ago),
        this.loft && play,
      );
      this.loft = false;
    } else if (can && this.next) {
      const { at: to } = this.next.who;
      const waits =
        r && r.kind !== 'kickoff' && r.left < 0.4 && this.level === 'easy';
      if (passed !== undefined || waits) {
        const held = passed ?? 0;
        this.pass.reset();
        // The leg went back while the key was down: that time counts.
        const soon = Math.max(0.03, around(to.x, to.z) - held);
        this.passTo(you, this.next, soon, intoRun(held), this.loft);
        this.loft = false;
      }
    }
    this.trick(dt, play && you.slide < 0);
    if (this.power.value === 0 && !this.pass.waits) this.loft = false;

    // ---- who moves you
    this.pressing = play && hold && !mine && !this.holder;
    const same = guide.forward === axes.forward && guide.right === axes.right;
    const guided =
      guide.left > 0 &&
      (same || !asked || (guide.pass && this.level === 'easy'));
    const taking = r !== undefined && r.team === you.team && this.taker === you;
    const dead = taking && r.kind !== 'kickoff';
    this.helped =
      match.phase === 'halftime' ||
      (dead
        ? !r.ready
        : (play || (r !== undefined && !taking)) &&
          !mine &&
          !you.kicking &&
          you.slide < 0 &&
          (this.pressing || (this.guides && (guided || !asked))));
    if (!this.helped && you.slide < 0) this.run(dt, mine, dead, asked);

    // ---- the leg goes back while the power grows
    const { value } = this.power;
    if (value > 0.1 && can && you.slide < 0) {
      if (!who.waiting && !you.kicking)
        who.windUp(
          value < PLACED && this.toGoal(you) < BENDS
            ? F.SHOT_PLACED
            : F.SHOT_LACES,
          0.17,
        );
    } else if (this.pass.held > 0.1 && can && you.slide < 0) {
      if (!who.waiting && !you.kicking) who.windUp(F.PASS_INSIDE, 0.12);
    } else if (who.waiting && (value === 0 || !can)) who.relax();
  }

  /** Your body goes where the keys say: with weight, and never like on rails. */
  private run(dt: number, mine: boolean, dead: boolean, asked: boolean) {
    const { you, way, ball, stage, field, half } = this;
    const { who } = you;
    const o = this.bodies[you.n]!;
    const pace = PACES[this.level];
    const { value } = this.power;
    let top = this.ctx.input.isHeld('sprint') ? pace.sprint : pace.walk;
    if (mine) top *= WITH_BALL;
    if (this.burst > 0) top = pace.sprint * 1.18;
    if (value > 0 && mine) top *= 0.78;
    // A pass is played on the run, for a shot the other foot has to stand.
    if (you.kicking) top *= you.kick.what === 'pass' ? 0.75 : 0.5;
    if (dead || (this.match.phase !== 'play' && !this.match.restart)) top = 0;
    let wa = way.a * top,
      wb = way.b * top;
    if (mine && HELP[this.level].lines) {
      // At the lines you slow down: the ball stays in.
      const room = field.side - 0.62 - Math.abs(o.b);
      if (wb * o.b > 0) wb *= clamp(room / 1.1, 0, 1);
      const end = half - 0.75 - Math.abs(o.a);
      if (wa * o.a > 0 && Math.abs(o.b) > field.post - 0.35)
        wa *= clamp(end / 1.1, 0, 1);
    }
    const { u, v: w } = stage.court;
    who.push(
      dt,
      u[0] * wa + w[0] * wb,
      u[1] * wa + w[1] * wb,
      !asked || top === 0
        ? GRIP.stop
        : !mine
          ? GRIP.start
          : who.vx * (u[0] * wa + w[0] * wb) +
                who.vz * (u[1] * wa + w[1] * wb) <
              0
            ? GRIP.turn
            : GRIP.ball,
    );
    this.pitch.keepInside(who.at, 0.3);
    const speed = Math.hypot(who.vx, who.vz);
    if (you.kicking && you.kick.how === 'heel') this.heading = who.yaw;
    else if (you.kicking)
      this.heading = Math.atan2(
        -(you.kick.x - who.at.x),
        -(you.kick.z - who.at.z),
      );
    else if (dead) {
      const to = asked ? undefined : this.next?.who.at;
      this.heading = to
        ? Math.atan2(-(to.x - who.at.x), -(to.z - who.at.z))
        : Math.atan2(
            -(u[0] * way.a + w[0] * way.b),
            -(u[1] * way.a + w[1] * way.b),
          );
    } else if (value > 0 && speed < 1.6) {
      this.aimSide(value);
      this.heading = Math.atan2(-(p.x - who.at.x), -(p.z - who.at.z));
    } else if (this.jockeys(you) || !mine) {
      const to = Math.atan2(-(ball.x - who.at.x), -(ball.z - who.at.z));
      this.heading = this.jockeys(you) ? to : runYaw(who, to);
    } else if (speed > 0.7) this.heading = Math.atan2(-who.vx, -who.vz);
    who.face(dt, this.heading, 11);
    who.look.set(ball.x, ball.y, ball.z);
    this.drag(you);
  }

  /** No key, a pass that comes, or J: he does what a team-mate would do. */
  protected help(dt: number) {
    const { you, match, owner, holder, guide } = this;
    you.who.look.set(this.ball.x, this.ball.y, this.ball.z);
    if (match.restart) {
      if (this.taker !== you) this.brain(you, dt);
    } else if (owner && owner.team !== you.team)
      if (this.pressing) this.press(dt, owner);
      else this.shadow(dt, owner);
    else if (
      !owner &&
      !holder &&
      ((guide.pass && guide.left > 0) ||
        this.pressing ||
        this.first[you.team] === you)
    )
      this.toBall(dt);
    else this.brain(you, dt);
  }
  /** Runs to a place; looks at the ball when it is near. */
  protected toPlace(
    dt: number,
    x: number,
    z: number,
    top: number,
    stop = true,
  ) {
    const { who } = this.you;
    const dx = x - who.at.x,
      dz = z - who.at.z,
      d = Math.hypot(dx, dz);
    if (stop) who.go(dt, x, z, top, GRIP.start);
    else {
      const v = d > 0.12 ? top / d : 0;
      who.push(dt, dx * v, dz * v, GRIP.ball);
    }
    this.pitch.keepInside(who.at, 0.3);
    this.turn(
      this.you,
      dt,
      this.ball.x,
      this.ball.z,
      this.distance(this.you) < 2.4,
    );
  }
  /** To where the ball can be met first. */
  private toBall(dt: number) {
    const { you, ball, path, stage } = this;
    const { at: here } = you.who;
    const top = PACES[this.level].sprint;
    const i = path.meet(here.x, here.z, top, stage.court.y + 0.6, 0.05);
    // Just before it is there one goes to the ball itself.
    if (this.distance(you) < 1) this.toPlace(dt, ball.x, ball.z, top * 0.6);
    else this.toPlace(dt, path.at[i * 3]!, path.at[i * 3 + 2]!, top);
  }
  /** J: straight at the one with the ball, and the foot in when it is near. */
  private press(dt: number, foe: Man) {
    const { you, ball, stage } = this;
    const far = this.distance(you);
    // Past his shoulder to the ball, not into his back.
    const ahead = clamp(far * 0.3, 0, 0.5);
    const { sprint } = PACES[this.level];
    // Is he in between, you run round him, on the side on which you are.
    let x = ball.x + foe.who.vx * ahead,
      z = ball.z + foe.who.vz * ahead;
    const ox = foe.who.at.x - you.who.at.x,
      oz = foe.who.at.z - you.who.at.z,
      tx = (ball.x - you.who.at.x) / (far || 1),
      tz = (ball.z - you.who.at.z) / (far || 1);
    const before = ox * tx + oz * tz,
      aside = oz * tx - ox * tz;
    if (before > 0.1 && before < far && Math.abs(aside) < 0.6) {
      const by = (aside > 0 ? -1 : 1) * (0.7 - Math.abs(aside));
      x -= tz * by;
      z += tx * by;
    }
    this.toPlace(
      dt,
      x,
      z,
      // Near him not in full flight, but never slower than he runs away.
      far > 0.9
        ? sprint
        : clamp(Math.hypot(foe.who.vx, foe.who.vz) + 0.9, sprint * 0.8, sprint),
      false,
    );
    const { reach, tackle } = HELP[this.level];
    const near = far < 0.45 + reach * 0.9 && ball.y - stage.court.y < 0.55;
    // He pushes it on now and then: that alone does not shake you off.
    this.atBall = near ? this.atBall + dt : Math.max(0, this.atBall - dt * 0.7);
    if (this.atBall < tackle || you.kicking || you.cool > 0) return;
    this.atBall = 0;
    this.swing(you, 'inside', 'tackle', 0.1, ball.x, ball.y, ball.z, 0);
  }
  /** Stays between the ball and the own goal. */
  private shadow(dt: number, foe: Man) {
    const { ball, stage, half } = this;
    stage.p(-this.dir(this.our) * half, 0, 0, p);
    const dx = p.x - ball.x,
      dz = p.z - ball.z,
      l = Math.hypot(dx, dz) || 1;
    const off = Math.min(1.9, l * 0.5);
    this.toPlace(
      dt,
      ball.x + foe.who.vx * 0.3 + (dx / l) * off,
      ball.z + foe.who.vz * 0.3 + (dz / l) * off,
      PACES[this.level].walk,
    );
  }
  /** K without the ball: down to the ball, when you run; else a foot out. */
  private lunge() {
    const { you, ball } = this;
    const { who } = you;
    if (you.kicking || you.slide >= 0 || you.cool > 0) return;
    const speed = Math.hypot(who.vx, who.vz);
    const dx = ball.x + ball.vx * 0.25 - who.at.x,
      dz = ball.z + ball.vz * 0.25 - who.at.z,
      d = Math.hypot(dx, dz) || 1;
    if (speed < 1.8) {
      this.swing(you, 'inside', 'tackle', 0.1, ball.x, ball.y, ball.z, 0);
      return;
    }
    // Towards the ball when it is about where he runs.
    const fits = d < 3.4 && (dx * who.vx + dz * who.vz) / (d * speed) > 0.3;
    if (fits) this.slideIn(you, -dx / d, -dz / d);
    else this.slideIn(you, -who.vx / speed, -who.vz / speed);
  }

  /** The bar of the shot, in both views. */
  private get charge() {
    return this.side ? this.power.value : this.charger.value;
  }

  /** The picture from the side line, and what is marked in it. */
  private drawSide(dt: number) {
    const { stage, tv, marks, screen, you, owner, ball, ctx, match } = this;
    const { y } = stage.court;
    tv.clear(Boolean(ctx.renderer));
    tv.update(dt, this.seen());
    tv.place(at, look);
    stage.film(1, at, look, tv.fov, 1e3);
    const { camera } = ctx;
    camera.updateMatrixWorld?.();
    const { x, z } = you.who.at;
    const over = match.phase === 'over' || Boolean(this.party);
    const name = (t: 'mate' | 'foe', m: Man | undefined) => {
      const o = (m ?? you).who.at;
      screen.tag(t, m && !over ? m.id.name : '', o.x, y + 2.02, o.z, camera);
    };
    const has = owner ?? this.holder;
    if (this.watches) {
      name('mate', has?.team === 0 ? has : undefined);
      name('foe', has?.team === 1 ? has : undefined);
      screen.tag('you', '', x, y, z, camera);
      screen.arrow(false, false, x, y, z, camera);
      screen.power(undefined, x, y, z, camera);
      screen.bar(undefined);
      if (!over) this.spot();
      return;
    }
    const { value } = this.power;
    const next = value > 0 ? undefined : this.next;
    name('mate', next);
    name('foe', has && has.team !== you.team ? has : undefined);
    screen.tag('you', '', x, y, z, camera);
    screen.arrow(!over, owner === you, x, y + 2.05, z, camera);
    const { green, over: high } = POWER[this.level];
    screen.power(
      value > 0 && !over
        ? { green, over: HELP[this.level].over ? high : 1, needle: value }
        : undefined,
      x,
      y + 2.05,
      z,
      camera,
    );
    screen.bar(undefined);
    if (over) return;
    marks.star(x, y, z, owner === you);
    this.spot();
    if (next) {
      // Held on: the mark runs ahead of him, to where the ball will go.
      const into = intoRun(this.pass.held);
      const { at: to } = next.who;
      if (into > 0) {
        const { a, b } = this.leadFor(you, next, 0.05, into);
        stage.p(a, b, 0, p);
      } else p.copy(to);
      marks.passTo(p.x, y, p.z);
      marks.way(ball.x, ball.z, p.x, p.z, y, 0.62, false);
    }
    if ((owner === you && this.toGoal(you) < 12) || value > 0) {
      this.aimSide(Math.max(HELP[this.level].soft, value));
      marks.aim(p.x, p.y, p.z, y, camera);
      if (value > 0) marks.way(ball.x, ball.z, p.x, p.z, y, 0, true);
    }
  }

  /** The ring at the place of a restart. */
  private spot() {
    const { stage, marks, match } = this;
    const r = match.restart;
    if (!r || r.kind === 'kickoff') return;
    stage.p(r.a, r.b, 0, p);
    marks.place(p.x, stage.court.y, p.z, r.team !== this.our);
  }

  private sideKeys(): readonly Key[] {
    const { owner, you, match, holder } = this;
    const r = match.restart;
    if (match.phase === 'halftime' || match.phase === 'over') return NOTHING;
    if (r && r.kind !== 'kickoff')
      return r.team === you.team && this.taker === you ? PUT : WAIT;
    if (owner === you && this.power.value > 0.15) return SHOOTS;
    if (owner === you && this.pass.held > 0.12) return PLAYS;
    if (owner === you || (r && r.team === you.team))
      return !r && this.toGoal(you) < 9 ? NEAR : HAVE;
    if (owner && owner.team !== you.team) return HUNT;
    if (holder || r) return WAIT;
    return this.guide.pass && this.guide.left > 0 ? COMES : HUNT;
  }

  /**
   * Where a pass to `mate` goes, and how fast: to his feet where he will be,
   * or with `into` (0..1) into the open in front of him. Along the court in
   * `meant`.
   */
  private leadFor(m: Man, mate: Man, soon: number, into: number) {
    const { ball, stage, bodies, field, meant: lead, way } = this;
    const a = stage.a(ball.x, ball.z),
      b = stage.b(ball.x, ball.z);
    const o = bodies[mate.n]!;
    if (into > 0 && !mate.keeper) {
      const asks = this.side && m === this.you;
      return throughTo(
        field,
        bodies,
        mate.n,
        a,
        b,
        this.dir(m.team),
        into,
        soon,
        asks ? way : undefined,
        lead,
      );
    }
    lead.a = o.a;
    lead.b = o.b;
    // Twice: where he is when the ball is where he is.
    for (let i = 0; i < 2; i += 1) {
      const far = Math.hypot(lead.a - a, lead.b - b);
      lead.speed = passSpeed(far);
      const t = Math.min(1.1, far / lead.speed + soon) * 0.85;
      lead.a = clamp(o.a + o.va * t, 0.5 - field.half, field.half - 0.5);
      lead.b = clamp(o.b + o.vb * t, 0.4 - field.side, field.side - 0.4);
    }
    return lead;
  }
  private readonly meant: Lead = { a: 0, b: 0, speed: 0 };

  /** Pass to a team-mate; `into` his run, or `over` somebody's legs. */
  private passTo(m: Man, mate: Man, soon: number, into = 0, over = false) {
    const { ball, stage } = this;
    const lead = this.leadFor(m, mate, soon, into);
    const { speed } = lead;
    stage.p(lead.a, lead.b, ball.spec.radius, q);
    const { x, z } = q;
    const far = Math.hypot(x - ball.x, z - ball.z);
    const { at: from, yaw } = m.who;
    const turn = Math.atan2(-(x - from.x), -(z - from.z)) - yaw;
    const how = passFor(
      ball.y - stage.court.y,
      this.match.restart ? 0 : Math.atan2(Math.sin(turn), Math.cos(turn)),
      far,
      over ||
        lane(
          this.bodies,
          m.team,
          stage.a(ball.x, ball.z),
          stage.b(ball.x, ball.z),
          lead.a,
          lead.b,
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
      x,
      stage.court.y + ball.spec.radius,
      z,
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
      this.mate = this.men[choice.to] ?? this.mateBy(m, p.x, p.z);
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

  protected mateBy(m: Man, x: number, z: number): Man | undefined {
    let best: Man | undefined,
      least = Infinity;
    for (const o of this.men) {
      if (o.team !== m.team || o === m) continue;
      const d = this.distance(o, x, z);
      if (d < least) {
        least = d;
        best = o;
      }
    }
    return best;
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
    // A pass of yours: they only get it when it comes right to their feet.
    const cut =
      this.side && !old && this.guide.pass && this.passer?.team === this.our
        ? HELP[this.level].cut
        : 1;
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
        d < mine + 0.12 &&
        !(m.team === 1 && this.spared(old))
      )
        m.near += dt;
      else m.near = Math.max(0, m.near - dt);
      // A fast ball is only met by a foot that is right there.
      const rel = Math.hypot(ball.vx - m.who.vx, ball.vz - m.who.vz);
      const meets = this.first[m.team] === m || !this.ai(m);
      const reach =
        (CONTROL - (meets ? 0.03 : 0.07) * Math.max(0, rel - 3)) *
        (m.team !== this.our ? cut : 1);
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
        // The first touch goes where he wants to go on: the harder the ball,
        // the more of its own speed is left in it.
        const left = clamp(0.06 + (rel - 5) * 0.018, 0.06, 0.18);
        const to = this.wants(best);
        const push = to ? 1.5 : 0;
        ball.vx = who.vx * 0.9 + (ball.vx - who.vx) * left + wish.x * push;
        ball.vz = who.vz * 0.9 + (ball.vz - who.vz) * left + wish.z * push;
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

  /** Where he wants to run, in `wish` (length 1); false: he stands. */
  private wants(m: Man): boolean {
    const { way, stage } = this;
    const { who } = m;
    if (this.side && m === this.you && !this.ai(m)) {
      const { u, v: w } = stage.court;
      wish.set(u[0] * way.a + w[0] * way.b, 0, u[1] * way.a + w[1] * way.b);
      return way.a !== 0 || way.b !== 0;
    }
    if (this.ai(m)) wish.set(m.goal.x - who.at.x, 0, m.goal.z - who.at.z);
    else wish.set(who.vx, 0, who.vz);
    const l = Math.hypot(wish.x, wish.z);
    if (l < 0.4) {
      wish.set(0, 0, 0);
      return false;
    }
    wish.multiplyScalar(1 / l);
    return true;
  }

  /**
   * Touches that keep the ball in front of the feet: small ones when he walks,
   * longer ones in a sprint. It turns before the body does.
   */
  protected dribble(m: Man, dt: number) {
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
    let ux = who.vx / s,
      uz = who.vz / s;
    // Seen from the side it stays closer to your foot.
    const close = this.side && m.you && !this.ai(m);
    if (this.wants(m)) {
      const k = close ? 1.1 : 0.5;
      const x = ux + wish.x * k,
        z = uz + wish.z * k,
        l = Math.hypot(x, z);
      // Right back: the sole pulls it round at once.
      ux = l > 0.25 ? x / l : wish.x;
      uz = l > 0.25 ? z / l : wish.z;
    }
    const ahead = rx * ux + rz * uz,
      aside = -rx * uz + rz * ux;
    const run = clamp((s - 2.6) / 1.6, 0, 1);
    const free = this.burst > 0 && m === this.you ? 0.12 : 0;
    const T = close ? 0.19 + 0.1 * run : 0.26 + 0.07 * run,
      front = (close ? 0.36 + 0.17 * run : 0.42 + 0.14 * run) + free;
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
    if (m.touch > 0 && Math.abs(aside) < (close ? 0.2 : 0.3) && ahead > 0.2)
      return;
    if (m.touch > T - 0.06) return;
    const wx = who.at.x + who.vx * T + ux * front,
      wz = who.at.z + who.vz * T + uz * front;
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
  protected sense() {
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
  protected get running() {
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

  /** A ball that is his to get, and he does not go. */
  protected idles(m: Man) {
    return m === this.you && this.lazy > 0.5;
  }
  /** Does he ask for the ball? */
  protected calling(m: Man) {
    return m.you && this.call > 0;
  }

  /** Who goes for the ball in each team, and where the others go. */
  protected sort() {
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
          if (m.you && !this.led(m) && this.idles(m)) continue;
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
        men[team * this.size]!.skill.nose,
      );
      if (!r && team === having && !holder) this.sendRunner(team);
      for (const m of men) {
        if (m.team !== team || m.keeper || m === first[team]) continue;
        const i = m.n;
        const runs = m.dash > 0 && !r && team === having;
        if (runs) runInto(this.field, this.bodies, i, a, b, dir, goals);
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
        // Away from the ball he walks to his place, into the open he sprints.
        m.top = runs ? m.skill.chase : m.skill.run;
      }
    }
  }
  /** Until the next one leaves his place and runs into the open (s). */
  private nextRun = 1;
  /** Now and then one of those in front runs behind them, when a pass can come. */
  private sendRunner(team: Team) {
    const { men, owner, ctx } = this;
    this.nextRun -= 0.2;
    if (this.nextRun > 0 || !owner || owner.keeper) return;
    const nose = owner.skill.nose;
    this.nextRun = 1.5 + ctx.random() * 1.6 + (1 - nose) * 1.4;
    const dir = this.dir(team);
    let best: Man | undefined,
      most = 0.6;
    for (const m of men) {
      if (m.team !== team || m.keeper || m === owner || !this.led(m)) continue;
      if (m.you) continue;
      const o = this.bodies[m.n]!;
      const left = this.half - o.a * dir;
      if (left < 4.5) continue;
      const open = space(this.bodies, team, o.a + dir * 3.5, o.b);
      const n = open - Math.abs(o.a - this.bodies[owner.n]!.a - dir * 4) * 0.15;
      if (n > most) {
        most = n;
        best = m;
      }
    }
    if (best) best.dash = 1.4;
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
      // What you do with the ball is never decided for you, also not in the
      // picture in which you get it.
      if (m.think <= 0 && !m.kicking && this.ai(m)) {
        m.think = m.skill.think * (0.8 + ctx.random() * 0.4);
        const { ask } = this;
        ask.dead = false;
        ask.noShot = false;
        ask.clock = match.clock;
        ask.had = this.had;
        ask.call = this.men.some((o) => o.team === m.team && this.calling(o));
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
          // On Easy they wait more often than they step in.
          const { nose } = m.skill;
          const step = ctx.random() < 0.42 + 0.3 * nose;
          m.think = (step ? 0.7 : 0.45) + ctx.random() * 0.4;
          m.react = step ? 1 : 0;
        }
        // The ball is too far from his foot: that is the moment.
        if (
          m.react === 0 &&
          this.distance(owner) > 1.02 - m.skill.nose * 0.22 &&
          m.skill.nose > 0
        )
          m.react = 1;
        // You have just got it: they only stand in the way for a while.
        const off = this.spared(owner) ? 2.1 : m.react > 0 ? 0.12 : 1.15;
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
  protected apart(dt: number) {
    const { men } = this;
    const soft = 1 - Math.exp(-dt * 10);
    // The body that walks with the mouse is not ours to push.
    const weight = this.side ? 0.7 : 1;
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
          const fa = !this.ai(men[i]!)
            ? 1 - weight
            : !this.ai(men[j]!)
              ? weight
              : 0.5;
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
            this.pitch.keepInside(a.at, 0.3, 0.08);
          }
          if (fa < 1) {
            b.at.x += (dx * way + sx) * (1 - fa);
            b.at.z += (dz * way + sz) * (1 - fa);
            this.pitch.keepInside(b.at, 0.3, 0.08);
          }
        }
  }

  // ----------------------------------------------------------------- keepers

  /** So long a leg has been going back for a shot at this goal (s). */
  private set = 0;

  protected keep(m: Man, dt: number) {
    const { stage, ball, half, ctx } = this;
    const { who } = m;
    if (this.owner && this.owner.team === m.team) this.set = 0;
    else {
      const aims =
        this.charge > 0.2 && this.owner === this.you && this.our !== m.team;
      let shoots = aims;
      for (const o of this.men)
        if (o.team !== m.team && o.kicking && o.kick.what === 'shot')
          shoots = true;
      this.set = shoots
        ? this.set + dt
        : Math.max(0, Math.min(0.3, this.set) - dt);
    }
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
      const { post, bar } = this.pitch.lines;
      if (
        hit &&
        Math.abs(line) < post + 0.3 &&
        hit.y - stage.court.y < bar + 0.2
      ) {
        // He saw the leg go back: a man who is ready is a little quicker.
        if (m.react === 0)
          m.react =
            (this.set > 0.12 ? 0.19 : 0.25) +
            m.skill.slow +
            ctx.random() * 0.14;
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
          stage.p(keeperA, clamp(cross, 0.45 - post, post - 0.45), 0, p);
          who.go(dt, p.x, p.z, 2.8, 15);
          return;
        }
        m.react = 0;
        this.save(m, hit, facing);
        return;
      }
    }
    m.react = 0;
    const { owner } = this;
    // A touch that got too long in front of him is as good as a loose ball.
    const slack =
      owner !== undefined &&
      owner.team !== m.team &&
      m.skill.nose > 0 &&
      this.distance(owner) > 1.05 - m.skill.nose * 0.3 &&
      this.distance(m) < 1.6 + m.skill.nose;
    const loose =
      this.match.phase === 'play' &&
      m.cool === 0 &&
      (!owner || slack) &&
      ball.speed < 6 &&
      out < 3.8 &&
      Math.abs(b) < 3.2 &&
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
    // On the line that halves the angle between ball and posts, a step off it.
    // Further out when somebody comes alone: that makes the goal small.
    const alone =
      owner !== undefined &&
      owner.team !== m.team &&
      out < 8 &&
      lane(this.bodies, owner.team, a, b, s * half, 0, 12) > 0;
    const g = half * s;
    const { post } = this.pitch.lines;
    const near = Math.hypot(g - a, b - post),
      far = Math.hypot(g - a, b + post);
    const mid = post - (2 * post * near) / (near + far || 1);
    const step = alone
      ? clamp(out * 0.42, 1.2, 2.6)
      : clamp(1.5 - out * 0.05, 0.7, 1.5);
    const k = Math.min(0.75, step / Math.max(1.5, Math.hypot(g - a, b - mid)));
    stage.p(
      g + (a - g) * k,
      clamp(mid + (b - mid) * k, 0.4 - post, post - 0.4),
      0,
      p,
    );
    // The leg goes back: feet still, weight on both of them.
    if (this.set > 0) who.go(dt, p.x, p.z, 1.1, 14);
    else who.go(dt, p.x, p.z, 3.7, 13);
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
        (this.calling(o) ? 3 : 0);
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
    if (this.side && m.team === 0 && !this.plan.auto) this.follow(mate);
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

  protected scored(team: Team) {
    const { kicker, shotFrom, passer, match } = this;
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
    this.rejoice(team, by, pass, own ? last : undefined);
  }
  /** Joy and sorrow: the big word, the crowd, the scorer's run and the replay. */
  protected rejoice(
    team: Team,
    by: Man | undefined,
    pass: Man | undefined,
    own: Man | undefined,
  ) {
    const { stage, men, ctx, ball } = this;
    this.goalWord =
      team === this.our
        ? by?.id.you
          ? 'You scored!'
          : (by?.id.name ?? '')
        : (by?.id.name ?? '');
    if (own) this.goalWord = `Own goal: ${own.id.name}`;
    this.goalFor = team;
    this.goalTime = 3;
    this.scorers.push(team === this.our ? 'us' : 'them');
    this.owner = undefined;
    this.shot = 0;
    this.told = undefined;
    this.whistle(0.8);
    this.referee.signal('goal', this.dir(other(team)));
    stage.sound('applause', ball, {
      strength: (team === this.our ? 0.8 : 0.35) * this.booth.crowd,
    });
    for (const m of men) {
      m.kicking = false;
      m.slide = -1;
    }
    stage.crowd?.react(team, true);
    if (!ctx.renderer) return this.feel(team);
    const guests = men.map((m) => ({
      who: m.who,
      happy: m.team === team,
      man: this.manly(m),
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
      this.repeat && this.onceMore(own !== undefined),
    );
  }
  private seenGoals = 0;
  /** Friends see the replay all together. */
  protected get shares() {
    return false;
  }
  /** What begins the slow replay of the goal that has just been scored. */
  protected onceMore(own: boolean): () => boolean {
    const line = this.replay.now;
    const shot = !own && this.shotAgo < LONG_AGO;
    const kick = line - (shot ? this.shotAgo : 0.8);
    const behind = (this.seenGoals += 1) % 2 === 0;
    const far = shot ? this.shotFar : undefined;
    return () => this.showGoal({ line, kick, behind, far });
  }
  /** `line`, `kick`: moments of the tape; `far`: from how far it was shot (m). */
  protected showGoal(goal: {
    line: number;
    kick: number;
    behind: boolean;
    far: number | undefined;
  }): boolean {
    const { replay: tape, repeat, stage, ball, goalWord, shares } = this;
    const { line, kick, behind, far } = goal;
    const end = stage.a(ball.x, ball.z) > 0 ? 1 : -1;
    const title =
      far === undefined
        ? goalWord
        : `${goalWord === 'You scored!' ? 'Your goal' : goalWord}, ${Math.round(far)} m`;
    const at = tape.thingAt(kick, 0, new Vector3());
    const cues = [
      {
        at: kick,
        play: () => stage.sound('ball-kick', at, { strength: 0.6 }),
      },
      {
        at: line + 0.05,
        play: () => stage.sound('goal-net', ball, { strength: 0.7 }),
      },
    ];
    const { freeSide: free } = this.party!;
    return repeat!.begin(
      title,
      goalAngles(tape, this.pitch, { end, kick, line, free, behind }),
      { cues, shared: shares },
    );
  }
  /** Men hug and shake hands with men only. */
  protected manly(m: Man) {
    const yours = m.id.you || m.who === this.people.get('you');
    return !yours || this.stage.avatar.body === 'male';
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
  protected celebrate(dt: number) {
    const { party, ball, stage, shown, repeat } = this;
    if (!party) return true;
    const skip = this.skips();
    if (repeat) {
      if (repeat.shows) stage.update(dt, ball);
      const now = repeat.update(dt, skip);
      if (now === 'shows') {
        this.draw(dt);
        return false;
      }
      if (now === 'over') return this.cheered();
    }
    this.roll(dt);
    if (!party.again) this.apart(dt);
    this.referee.update(dt, ball);
    if (!party.again) {
      party.update(dt, skip);
      this.jumps();
      stage.update(dt, ball);
      stage.show(shown, ball);
      if (party.live) this.replay.record(dt, shown);
    } else {
      stage.update(dt, ball);
      party.update(dt, skip);
    }
    this.draw(dt);
    return party.over && this.cheered();
  }
  private cheered() {
    this.party = undefined;
    this.lift = true;
    this.match.pause = 0;
    this.goalTime = 0;
    return true;
  }

  /** One side is happy, the other is not. */
  protected feel(team: Team) {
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
  protected smallThings(dt: number) {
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
      if (m.team !== this.our || m.keeper) return;
      const o = this.bodies[m.n]!;
      if (this.toGoal(this.you) < 8 && ctx.random() < 0.5) this.yell('Shoot!');
      else if (space(this.bodies, m.team, o.a, o.b) > 2.4) {
        this.yell('Here!');
        who.play(F.CALL_FOR_IT);
      }
    }
  }

  /** How everybody stands now. */
  protected stances() {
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

  protected finish() {
    const { match } = this;
    const score = this.ours;
    const [you, them] = score;
    if (you === them && this.plan.shootout) {
      // Same court, other game: its result ends the match.
      this.clean();
      this.inner = this.plan.shootout(this.level);
      return;
    }
    this.done = {
      summary: matchSummary({ ...match, score }),
      score: { you, them },
    };
  }

  update(dt: number) {
    if (this.inner) return this.inner.update(dt);
    if (this.done) return;
    const { match, ball, men, pitch, stage } = this;
    if (this.pause.holds(dt)) return this.draw(0);
    if (this.stop > 0) {
      this.stop -= dt;
      return this.draw(0);
    }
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
    this.stands.update(dt, match.phase === 'play');
    // At once: hud() comes ten times a second only, later than the voice.
    this.booth.write(this.screen);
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
    for (const m of men) m.dash = Math.max(0, m.dash - dt);
    const event = tick(match, dt, this.flying);
    if (event) this.shotFrom = undefined;
    if (event === 'over' || event === 'halftime' || event === 'extra')
      this.ended(event);
    else if (event === 'kickoff') {
      this.lineUp();
      this.whistle();
    } else if (event === 'late') {
      const r = late(match.restart!, this.half);
      this.tell({ type: 'four-seconds', team: other(r.team) });
      this.tally.late += 1;
      this.award(r.kind, r.team, r.a, r.b);
      this.say(
        `Four seconds are over: ${RESTART_NAME[r.kind].toLowerCase()} ${this.whose(r.team)}`,
        r.team === this.our ? 'us' : 'them',
      );
    }

    const left = Math.ceil(match.clock);
    if (left <= 10 && left > 0 && left < this.counted) {
      this.counted = left;
      this.tell({ type: 'last-seconds', left });
    } else if (left > 10) this.counted = 11;

    this.clocks(dt);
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
            (r.team === you.team &&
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
    for (const m of men) if (this.led(m)) this.move(m, dt);
    this.stances();
    this.referee.update(dt, ball);
    this.getUp(dt);
    this.apart(dt);
    this.rest(dt);
  }

  /** The time is over: of a half, or of the match. */
  protected ended(event: 'over' | 'halftime' | 'extra') {
    const { match } = this;
    if (event === 'over') {
      this.outro = OUTRO;
      this.whistle(0.9, true);
      const [a, b] = this.ours;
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
        score: [match.score[0], match.score[1]],
        shootout: a === b && Boolean(this.plan.shootout),
      });
      if (a !== b) this.feel(a > b ? this.our : other(this.our));
    } else {
      this.fixEnds();
      this.letGo();
      this.whistle(0.8, true);
      this.say(
        event === 'extra'
          ? 'Level! The next goal wins'
          : this.side
            ? 'Half-time. The others kick off'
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
    }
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
  protected idle(dt: number) {
    const { you, ball } = this;
    const { who } = you;
    const dx = ball.x - who.at.x,
      dz = ball.z - who.at.z,
      d = Math.hypot(dx, dz) || 1;
    const closing = (who.vx * dx + who.vz * dz) / d;
    if (closing > 1.2 || d < 1.4 || (this.side && this.helped)) this.lazy = 0;
    else this.lazy += dt;
  }

  protected move(m: Man, dt: number) {
    const { match, stage, half } = this;
    const { phase } = match;
    if (phase === 'play' || phase === 'restart') {
      const r = match.restart;
      if (m.you && !this.ai(m)) this.help(dt);
      else if (r && this.taker === m) {
        if (r.ready && !m.keeper) this.take(m, dt);
        else if (r.ready) this.keep(m, dt);
      } else if (m.keeper) this.keep(m, dt);
      else this.brain(m, dt);
      if (m === this.you) this.drag(m);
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
    if (m === this.you) this.drag(m);
  }
  /** The walking player goes along with the one you are. */
  private drag(m: Man) {
    const { x, y, z } = m.who.at;
    if (this.side && !this.plan.auto) {
      // Nobody sees it: often enough for sound and world.
      const f = this.ctx.player.feet();
      if (Math.hypot(f[0] - x, f[2] - z) < 0.3) return;
    }
    this.ctx.player.teleport([x, y, z]);
  }

  /** A foot on its way takes the ball with it. */
  protected foot(m: Man, dt: number) {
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
  protected roll(dt: number) {
    const n = this.stage.ticker.due(dt);
    for (let i = 0; i < n; i += 1) {
      const r = this.match.restart;
      if (this.holder || this.carried || this.homing || r?.ready) return;
      this.step();
    }
  }

  /** Headers and leaps leave the ground. */
  protected jumps() {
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
  protected getUp(dt: number) {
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

  protected draw(dt: number) {
    const { stage, ball, men, shown, marks, you, ctx, match, party } = this;
    const { y } = stage.court;
    const { repeat } = this;
    if (!party?.again && !repeat?.shows) stage.show(shown, ball);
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
    if (repeat?.shows) {
      this.tv.clear(false);
      this.shelters.look(repeat.eye);
      screen.untag();
      screen.bar(undefined);
      return;
    }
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
      this.tv.clear(false);
      if (ctx.renderer) this.shelters.look(at);
      stage.film(cut ? 1 : dt, at, look, this.intro ? 44 : 38, 5, 7);
      screen.untag();
      screen.again(party?.again ?? false);
      screen.bar(undefined);
      return;
    }
    screen.again(false);
    if (this.side) return this.drawSide(dt);
    this.tv.clear(false);
    this.camera(dt, yaw, pitch, at, look);
    // No smoothing here: the picture points where the mouse points.
    stage.film(1, at, look, this.fov, 1e3);
    if (ctx.renderer) this.shelters.look(at);
    this.names(yaw);
    if (match.phase === 'over') return;
    marks.me(you.who.at.x, y, you.who.at.z);
    this.spot();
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
      owner?.team === you.team && owner !== you
        ? owner
        : owner === you || this.reach
          ? this.mateAt(yaw)
          : undefined,
    );
    over(
      'foe',
      owner && owner.team !== you.team
        ? owner
        : this.holder && this.holder.team !== you.team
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
    const up = this.lifts * clamp((CLOSER - back) / (CLOSER - 1.4), 0, 1);
    from.y += up * 1.5;
    to.set(
      x - s * 6 + c * (aside - 0.2),
      y + 0.12 - up * 2.6 + Math.tan(pitch) * 8,
      z - c * 6 - s * (aside - 0.2),
    );
  }

  /** What the keys do now, as pictures. */
  protected keys(): readonly Key[] {
    const { owner, you, match } = this;
    if (this.intro || this.party) return SKIP;
    if (this.side) return this.sideKeys();
    // They are known after a while.
    if (this.played > KEYS) return NOTHING;
    const r = match.restart;
    if (match.phase === 'halftime' || match.phase === 'over') return NOTHING;
    if (r && r.kind !== 'kickoff') return r.team === you.team ? DEAD : NOTHING;
    if (owner === you || (r && r.team === you.team)) return WITH;
    if (owner?.team === you.team) return FRIEND;
    return this.reach && !owner ? LOOSE : AGAINST;
  }

  /** The strip at the top, the word in the middle, the keys at the bottom. */
  protected write(text: string) {
    const { screen, match: m, owner, holder, our, ours } = this;
    if (this.sets) return;
    const has = owner ?? holder;
    const r = m.restart;
    screen.duel({
      us: {
        name: this.strip[0],
        score: ours[0],
        note: has?.team === our ? has.id.name : '',
        on: (has ?? r)?.team === our,
      },
      them: {
        name: this.strip[1],
        score: ours[1],
        note: has?.team === other(our) ? has.id.name : '',
        on: (has ?? r)?.team === other(our),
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
      colors: our ? SWAPPED : TEAM_COLORS,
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
        this.goalFor === our ? 'is-us' : 'is-them',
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
    screen.side(this.side);
    screen.keys(this.keys());
    screen.state(`${m.phase}|${r?.kind ?? ''}|${m.half}|${m.clock.toFixed(1)}`);
  }

  hud(): MiniGameHud {
    if (this.inner) return this.inner.hud();
    this.booth.write(this.screen);
    const m = this.match;
    const [us, them] = this.ours;
    const score = `You ${us} – ${them} Them`;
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
    const mine =
      r && r.kind !== 'kickoff' && r.team === this.our ? r : undefined;
    const youTake = mine && this.taker === this.you;
    const text =
      this.messageTime > 0 && !(youTake && mine.ready)
        ? this.message
        : youTake
          ? mine.ready
            ? this.side
              ? `${RESTART_NAME[mine.kind]}: hold a direction and press J, ${Math.ceil(mine.left)}`
              : `${RESTART_NAME[mine.kind]}: kick it, ${Math.ceil(mine.left)}`
            : this.side
              ? `${RESTART_NAME[mine.kind]} for you`
              : `${RESTART_NAME[mine.kind]}: go to the yellow ring`
          : r
            ? `${RESTART_NAME[r.kind]} ${this.whose(r.team)}`
            : '';
    this.write(this.coming ? 'The players are coming…' : text);
    return {
      own: true,
      score,
      status: this.coming
        ? 'The players are coming…'
        : text || `${half} · ${clock}`,
      help: this.side ? WORDS : WORDS_BEHIND,
      ...(this.charge > 0 ? { charge: this.charge } : {}),
    };
  }

  result() {
    if (!this.inner) return this.done;
    const r = this.inner.result();
    if (!r) return undefined;
    const [you, them] = this.ours;
    return {
      ...r,
      summary: `${you}–${them} after the golden goal. ${r.summary}`,
      score: { you, them, ...r.score },
    };
  }

  private clean() {
    this.talk.silence();
    this.booth.leave();
    this.sharpAgain();
    this.repeat?.dispose();
    this.tv.dispose();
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
