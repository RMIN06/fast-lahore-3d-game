import { Mesh, MeshBasicMaterial, RingGeometry, Vector3 } from 'three';
import { z } from 'zod';
import {
  bowlerOf,
  chooseBall,
  chooseField,
  LEVELS,
  moveField,
  placeField,
  reachOf,
} from '../../minigames/cricket/ai';
import {
  delivery,
  KINDS,
  release,
  RUNUP,
  kindOf,
} from '../../minigames/cricket/bowling';
import type { Delivery } from '../../minigames/cricket/bowling';
import {
  FIELDS as LAYOUTS,
  loadOwn,
  RULES,
  spotsOf,
} from '../../minigames/cricket/fields';
import { SITS, bench, seatsOf } from '../../minigames/cricket/bench';
import type { Seat } from '../../minigames/cricket/bench';
import { Cricket } from '../../minigames/cricket/game';
import type { Keys } from '../../minigames/cricket/keys';
import { now, overs, situation } from '../../minigames/cricket/match';
import type { Side } from '../../minigames/cricket/match';
import { isNight } from '../../minigames/cricket/night';
import { BOWLERS, US } from '../../minigames/cricket/people';
import type { BallKind, Batter } from '../../minigames/cricket/people';
import type { Light } from '../../minigames/cricket/night';
import { ARMS, FIELDING } from '../../minigames/cricket/play';
import type { Input, Play, Setup } from '../../minigames/cricket/play';
import { settled } from '../../minigames/cricket/review';
import type { Decision } from '../../minigames/cricket/review';
import type { Athlete } from '../../minigames/sports/athlete';
import { CRICKET } from '../../minigames/sports/courts';
import { STEP } from '../../minigames/sports/flight';
import { CLAP, FREE_HANDS } from '../../minigames/sports/motion-cricket';
import { clamp } from '../../minigames/sports/stage';
import type { MiniGameHud, Session } from '../../minigames/types';
import { aimWithMouse } from '../../state/mouse-lock';
import { rng } from '../../systems/npc';
import type { SharedContext } from '../contract';
import type { Match, Member } from '../protocol';
import { Hiding } from '../scene/hidden';
import { setup as ROWS } from './setup/cricket';
import { Calls, callSchema } from './calls';
import type { Call } from './calls';
import {
  BATTING,
  FIELDING as POSTS,
  clean,
  LOG,
  LONGEST,
  codeOf,
  face,
  insteadOf,
  isOver,
  keeperOf,
  merge,
  partsOf,
  resultOf,
  rolesOf,
  rulesFor,
  runnerOf,
  scoreAfter,
  scoreBefore,
  turn,
  viewOf,
  wished,
  wordOf,
} from './cricket-rules';
import type { Role, Roles, Rules, View, Wishes } from './cricket-rules';
import { Names } from './names';
import { nearestAllowed, useCricketField } from './cricket-field';
import type { CricketFieldState } from './cricket-field';
import { does, useTurnStore } from './order';
import type { TurnSign } from './order';

// Cricket for two teams: the cricket game for one, and this puts in from
// outside what the friends do. The bowler's computer tells the run-up and the
// ball, the batter's computer tells the clicks and how far it has played. The
// others play the same ball from the same words, never further than the batter
// has got, so all see the same. His result counts; all agree on the log
// (cricket-rules.ts). The umpire sees the same on all screens; whoever lost his
// decision may ask for a review, and that word goes to everybody. Nothing waits
// for anybody for ever: the "chief", the host or the next friend who is heard,
// plays for those who are gone. Somebody in no team only looks on: he hears the
// same words, says nothing, and nobody waits for him.

/** So far the others are behind the batter (s). */
const BEHIND = 0.15;
/** The run-up starts this much later for the batter: the ball is there in time. */
const BUFFER = 0.1;
/** How often the batter tells how far he is (s). */
const TELL = 0.1;
/** The computer never dawdles: so long after everybody could be ready (s). */
const COMPUTER_THINKS = 0.3;
/** The bowler waits so long for a batter who is not at the crease yet. */
const READY = 12;
/** The same for the very first ball: some still watch the teams walk in. */
const WALKING = 30;
/** The chief gives the bowler this much more than his time, for the line. */
const GRACE = 6;
/** The clock of the chief is told this often while the bowler has time (s). */
const TICK = 1;
/**
 * The bowler runs in already, and here somebody is still on his way: so long
 * the run-up waits for him, then he is there. The computer bowls only when all
 * stand, and the batter himself may wait longer: the others follow him (s).
 */
const CATCHES_UP = 0.6,
  STROLLS = 4;
/** He may still watch the last ball and the break: so long for his word that he can begin. */
const WATCHING = 15;
/** No word of the batter in the middle of a ball: the chief plays it on. */
const STALL = 5;
/** The run-up is over and no ball has come. */
const NO_BALL = 1.5;
/** Nothing heard from a friend for so long: the computer plays for him. */
const SILENT = 15;
/** A fielder walks to his place (m/s). */
const WALK = 5.5;
const HERE = 2;
/** The batter calls, and the friend who runs says nothing for so long: they go. */
const CALLED = 0.7;
/** The same when a computer player bats. */
const THINKS = 0.9;
/** A batter from the bench who is late is seen from here on (m from his crease). */
const ON_HIS_WAY = 26;
/** How fast the next batter runs in, and the longest wait for him (m/s, s). */
const COMES = 9,
  WALKS_IN = 6;
/** How often the map and the list of roles hear what is new (s). */
const DRAWN = 0.2;
/** Pressed twice in the hurry: that is one run, not two (s). */
const TWICE = 0.35;
/** So long a captain can say yes when somebody asks to bat or to bowl (s). */
const ASKED = 20;
/** Clicks, calls and steps of the fielders that one ball can need; and in one word. */
const INPUTS = 900;
const AT_ONCE = 30;
/** A friend in the field tells this often where he runs (s). */
const STEPS = 0.13;
/** How fast he runs, and with Shift; how quickly he gets there (m/s, m/s²). */
const JOG = 5.6,
  SPRINT = 7.4,
  GRIP = 16;
/** Without a key for so long his man goes on by himself (s). */
const LETS_GO = 0.9;
/** So long his hand shows a ball that nobody has confirmed (s). */
const CLAIM = 0.7;

/** All friends run and hit alike. */
const FRIEND: Batter = US[0]!;
const TEAM: readonly Batter[] = US.map(() => FRIEND);

const ball = z
  .number()
  .int()
  .min(0)
  .max(LONGEST - 1);
const seconds = z.number().min(0).max(60);
/** The five places of the field: degrees and metres, as the batter sees them. */
const field = z
  .array(z.tuple([z.number().min(-180).max(180), z.number().min(0).max(200)]))
  .length(CRICKET.fields.normal.length);
const metres = z.number().min(-120).max(120);
const pace = z.number().min(-12).max(12);
const man = z.number().int().min(0).max(12);
const end = z.union([z.literal(1), z.literal(-1)]);
/** A friend runs himself; and reaches for the ball, `said` seconds into it. */
const moves = { x: metres, z: metres, vx: pace, vz: pace };
const grab = { x: metres, z: metres, said: seconds };
const input = z.discriminatedUnion('do', [
  z.strictObject({
    at: seconds,
    do: z.literal('swing'),
    aim: z.number().min(-10).max(10),
    how: z.enum(['ground', 'loft', 'block']),
    foot: z.enum(['front', 'back']).optional(),
    special: z.boolean().optional(),
  }),
  z.strictObject({ at: seconds, do: z.enum(['run', 'back']) }),
  z.strictObject({ at: seconds, do: z.literal('field'), man, said: seconds }),
  z.strictObject({ at: seconds, do: z.literal('go'), man, ...moves }),
  z.strictObject({ at: seconds, do: z.literal('take'), man, ...grab }),
  z.strictObject({ at: seconds, do: z.literal('throw'), man, end }),
]);
/** Where a friend stands in the field; null: his usual place. */
const spot = z.tuple([metres, metres]);
const place = z.number().int().min(0).max(7);
/** Where the last boundaries went: the computer moves its men there. */
const hits = z
  .array(
    z.strictObject({
      deg: z.number().min(-720).max(720),
      high: z.boolean(),
    }),
  )
  .max(2);
const role = z.enum([...BATTING, ...POSTS]);
const wishes = z.array(role.nullable()).max(8);
export const cricketEvent = z.discriminatedUnion('k', [
  /** From the batter: he stands at the crease. */
  z.strictObject({ k: z.literal('set'), b: ball }),
  /** From the bowler: the ball is up on his screen, his time runs. */
  z.strictObject({ k: z.literal('up'), b: ball }),
  /** From the bowler: he runs in, or has stopped. */
  z.strictObject({
    k: z.literal('run'),
    b: ball,
    on: z.boolean(),
    field,
    keep: place.nullable(),
  }),
  /**
   * From the bowler, or from the chief for the computer: the field as it stands
   * now, so that all see it before he runs in. `lock`: he runs in, and it stays
   * like this until the ball is dead; `own` is where the friends stand then.
   * Pages from before 29 December 2026 do not know this word and leave it out.
   */
  z.strictObject({
    k: z.literal('plan'),
    b: ball,
    field,
    keep: place.nullable(),
    hits,
    own: z.array(spot.nullable()).max(8).optional(),
    lock: z.boolean(),
    /** How far the keeper stands behind the stumps for this bowler's ball (m). */
    back: z.number().min(0).max(12),
    limit: seconds,
  }),
  /** From the chief: so much time the bowler has left. New as well. */
  z.strictObject({
    k: z.literal('clock'),
    b: ball,
    left: seconds,
    limit: seconds,
  }),
  /** From a fielder: he looks for another place on his map. New as well. */
  z.strictObject({ k: z.literal('sets'), b: ball, on: z.boolean() }),
  /** From the bowler: the ball has left the hand. */
  z.strictObject({
    k: z.literal('bowl'),
    b: ball,
    field,
    kind: z.enum(KINDS.map((k) => k.id) as [BallKind, ...BallKind[]]),
    x: z.number().min(-20).max(20),
    z: z.number().min(-3).max(3),
    time: z.number().min(0.2).max(4),
    swing: z.number().min(-50).max(50),
    turn: z.number().min(-50).max(50),
    noball: z.boolean(),
    hits,
    /** Where the friends of the bowler stand, in the order of his team. */
    own: z.array(spot.nullable()).max(8),
    /** The friend who keeps wicket; null: the computer. */
    keep: place.nullable(),
    /** How far from the right moment (s). */
    slip: z.number().min(-0.6).max(0.5),
  }),
  /** From the batter: he has played until `t`, and these are his clicks. */
  z.strictObject({
    k: z.literal('bat'),
    b: ball,
    t: seconds,
    list: z.array(input).max(AT_ONCE),
  }),
  /** From the batter: what became of it. */
  z.strictObject({
    k: z.literal('ball'),
    b: ball,
    code: z.string().regex(/^[0-9a-y]$/),
  }),
  /** From the batter or the bowler: does he ask for a review? */
  z.strictObject({ k: z.literal('ask'), b: ball, yes: z.boolean() }),
  /** From a fielder: he stands there now. */
  z.strictObject({ k: z.literal('stand'), at: spot }),
  /** From a fielder: he clicked so far into the ball. */
  z.strictObject({ k: z.literal('field'), b: ball, said: seconds }),
  /** From a fielder who runs himself: where he is, that he grabs, where he throws. */
  z.strictObject({ k: z.literal('go'), b: ball, ...moves }),
  z.strictObject({ k: z.literal('take'), b: ball, ...grab }),
  z.strictObject({ k: z.literal('throw'), b: ball, end }),
  /** From everybody, always again: I am here, and this is what I know. */
  z.strictObject({
    k: z.literal('here'),
    log: z.string().regex(LOG),
    wishes: z.tuple([wishes, wishes]).optional(),
  }),
  /** From the friend who runs: run, or stay and back. From the batter: he calls for it. */
  z.strictObject({
    k: z.literal('call'),
    b: ball,
    do: z.enum(['run', 'back']),
  }),
  /** A quick call (calls.ts). Pages from before 30 December 2026 leave it out. */
  z.strictObject({ k: z.literal('say'), w: callSchema }),
  /** What somebody wants to do; a captain may say it for his whole team. */
  z.strictObject({ k: z.literal('wish'), who: place, role }),
]);
type CricketEvent = z.infer<typeof cricketEvent>;
type Plan = Extract<CricketEvent, { k: 'plan' }>;

/** The balls of the match that goes on here with one friend more (again.ts). */
const keptSchema = z.object({ log: z.string().regex(LOG) });
/** Round the names, the same on every screen. */
const COLOURS = ['#3b82c4', '#c4503f'] as const;

/** Hundredths are enough on the line. */
const short = (n: number) => Math.round(n * 100) / 100;
const facing = new Vector3();

type Spot = z.infer<typeof spot>;
type Field = z.infer<typeof field>;
type Hits = { deg: number; high: boolean }[];
interface Bowl {
  delivery: Delivery;
  field: Field;
  hits: Hits;
  own: (Spot | null)[];
  keep: number | null;
  slip: number;
}
/** What the batter has told about one ball. */
interface Told {
  t: number;
  heard: number;
  list: Input[];
  /** So many of them are in the play. */
  used: number;
}
const LEAVES = ['Esc', 'leave'] as const;
const WATCHES: Keys = [['Esc', 'stop watching']];
const WALKS: Keys = [
  ['W A S D', 'walk to your place'],
  ['F', 'map of the field'],
  ['L', 'who does what'],
];
const LIST: Keys = [['L', 'who does what']];
const RUNS: Keys = [
  ['W', 'run'],
  ['S', 'stay, or go back'],
];
const CALLS = [
  ['moveForward', 'run'],
  ['jump', 'run'],
  ['moveBack', 'back'],
] as const;
const FIELDS: Keys = [
  ['W A S D', 'run'],
  ['Shift', 'faster'],
  ['Left click', 'catch or pick up'],
];
const THROWS: Keys = [
  ['Left click', 'throw to the nearer wicket'],
  ['1', 'throw to the keeper'],
  ['2', 'throw to the bowler'],
];

type Place = [team: 0 | 1, index: number];

const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
const LEVEL_IDS = Object.keys(LEVELS) as (keyof typeof LEVELS)[];
/** Night with and without lamps; "as outside" goes by the clock. */
const LIGHTS: readonly (Light | undefined)[] = [undefined, 'dark', 'lit'];
/** What was chosen on the start screen, or the usual answer. */
export const chosenOf = (ctx: SharedContext, id: string): number =>
  ctx.choice?.(id) ?? ROWS.find((r) => r.id === id)!.first;

/** The figures of the game for one, for the friends beside you. */
const SPARE = ['you', 'ours-1', 'ours-2', 'theirs-1', 'theirs-2'];
const idOf = (i: number) => SPARE[i] ?? `friend-${i}`;

const placesOf = ({ match, you }: SharedContext) => {
  const all = match.teams.flatMap((t, side) =>
    t.map((_, i): Place => [side as 0 | 1, i]),
  );
  const isYou = ([t, i]: Place) => {
    const m = match.teams[t][i]!;
    return 'id' in m && m.id === you;
  };
  const own = all.find(isYou);
  /** In the order of the figures of the game for one: you come first. */
  return { own, all: own ? [own, ...all.filter((p) => !isYou(p))] : all };
};

export class SharedCricket extends Cricket {
  /** Every ball that is decided, as far as this computer knows. */
  log = '';
  /** The ball on this screen. */
  at = 0;
  roles: Roles;
  readonly rules: Rules;
  /** The voices that were wanted last. */
  private spoken = '';
  private readonly sides: View;
  private time = 0;
  /** When this ball came up. */
  private came = 0;
  /** The batter is at the crease for this ball. */
  private set = -1;
  /** The bowler can begin with this ball. */
  private up = -1;
  private picks: Match['picks'];
  private readonly runs = new Map<
    number,
    { field: Field; keep: number | null }
  >();
  /** The field of this ball, as the bowler has sent it. */
  private given: Field | undefined;
  /** What the bowler has told about his field, by ball. */
  private readonly plans = new Map<number, Plan>();
  /** The ball for which everybody here has his place already. */
  private fixed = -1;
  private fixedAt = 0;
  /** The ball for which the chief has told the field of the computer. */
  private planFor = -1;
  /** Friends who have their map open, and for which ball. */
  private readonly setting = new Map<string, number>();
  private nextTick = 0;
  private tickedLimit = 0;
  /** What you had chosen for the ball before. */
  private mine: Cricket['field'] | undefined;
  /** Who has asked for a review, and who has not. */
  private readonly reviews = new Map<number, boolean>();
  private dice = () => 0.5;
  /** What the players have asked for, by team and place, and when it changed. */
  private wishes: [Wishes, Wishes] = [[], []];
  private wishedAt = -9;
  /** Places of the friends who run and keep wicket for this ball. */
  private runner: number | undefined;
  private keep: number | undefined;
  /** How far back the keeper stands, before the ball itself is known (m). */
  private keeperAt: number | undefined;
  /** The ball the computer has chosen for its bowler. */
  private robots: Delivery | undefined;
  /** The batter has called; the friend who runs has not answered yet. */
  private shout: { do: 'run' | 'back'; t: number } | undefined;
  /** The friend who runs has said no. */
  private stays = false;
  private wanted: number | undefined;
  private ranLast = -9;
  /** For a captain: somebody wants to bat or bowl. */
  private request:
    { who: number; role: 'bat' | 'bowl'; until: number } | undefined;
  /** Whether your team bat the next ball; what was chosen before is for the other part. */
  private batsNext: boolean | undefined;
  private readonly deliveries = new Map<number, Bowl>();
  private readonly words = new Map<number, Told>();
  /** Taken over from a batter who went silent. */
  private taken = -1;
  /** Of your own batting: what the others have, and until when it was played. */
  private sent = 0;
  private sentAt = 0;
  private before = 0;
  /** For each input the step in which it was heard here. */
  private readonly steps: number[] = [];
  /** When the ball left the hand here. */
  private leftAt = 0;
  /** The log with this ball, as it was counted on this screen. */
  private counted: string | undefined;
  /** What this computer has seen itself, for tests. */
  saw: string | undefined;
  /** Where friends stand in the field, by id; and as the bowler has seen it for this ball. */
  private readonly stands = new Map<string, Spot>();
  private own: (Spot | null)[] | undefined;
  private walked = false;
  private nextStand = 0;
  private clicked = -1;
  /** Your own man while you run yourself: before anybody else knows it. */
  private me:
    { x: number; z: number; vx: number; vz: number; idle: number } | undefined;
  private nextStep = 0;
  /** You have grabbed the ball; the batter's computer has still to say yes. */
  private grabbed = -9;
  /** Where the batters sit who wait; and who sits there now. */
  private readonly seating: Seat[];
  private readonly waiting = new Set<Athlete>();
  private readonly labels: Names;
  private readonly ringOfYou: Mesh;
  private readonly ringOfBall: Mesh<RingGeometry, MeshBasicMaterial>;
  /** The men who have moved for this ball. */
  private moved: Hits = [];
  private readonly heard = new Map<string, number>();
  private nextHere = 0;
  private readonly hidden: Hiding;
  private playing: { teams?: Match['teams']; ids: ReadonlySet<string> } = {
    ids: new Set(),
  };
  private readonly shouts: Calls<string>;
  /** Everybody who plays, by team and place. */
  private readonly figures: [Athlete[], Athlete[]] = [[], []];
  /** Bats at the other end when a team has only one. */
  private readonly spare: Athlete;

  constructor(readonly room: SharedContext) {
    super(
      {
        ...room,
        cast: (id) => {
          const place = placesOf(room).all.find(
            (_, i) => id === `cricket-${idOf(i)}`,
          );
          return place && room.lookOf(room.match.teams[place[0]][place[1]]!);
        },
      },
      'match',
    );
    this.rules = rulesFor(chosenOf(room, 'overs'), chosenOf(room, 'wickets'));
    this.level = LEVEL_IDS[chosenOf(room, 'level')] ?? 'normal';
    this.ownVoices();
    const { own, all } = placesOf(room);
    const { bodies } = this;
    const base = [...bodies.ours, ...bodies.theirs];
    all.forEach(([team, i], n) => {
      this.figures[team][i] =
        base[n] ?? bodies.batter(idOf(n), '#5f86a8', 0x16324f);
    });
    this.spare = base[all.length] ?? bodies.keeper;
    this.sides = viewOf(
      room.match,
      own?.[0] ?? 0,
      room.nameOf,
      () => room.match.picks,
      this.rules,
    );
    this.sides.run = (side, bat) => {
      const t = (side === 'you') === (this.ownTeam() === 0) ? 0 : 1;
      return runnerOf(room.match.teams[t], bat, this.wishes[t]);
    };
    const most = Math.max(...room.match.teams.map((t) => t.length)) - 2;
    this.seating = seatsOf(this.ground, Math.max(0, most));
    for (const part of bench(this.stage, this.seating))
      this.stage.root.add(part);
    this.labels = new Names(this.stage.root, true);
    const { shop } = this.stage;
    this.ringOfYou = new Mesh(
      shop.own(new RingGeometry(0.5, 0.62, 40).rotateX(-Math.PI / 2)),
      shop.material(
        'own-mark',
        () =>
          new MeshBasicMaterial({
            color: '#7be495',
            transparent: true,
            opacity: 0.8,
            depthWrite: false,
            toneMapped: false,
          }),
      ),
    );
    this.ringOfYou.renderOrder = 4;
    this.ringOfBall = new Mesh(
      shop.own(new RingGeometry(1.5, 1.72, 48).rotateX(-Math.PI / 2)),
      // Of its own, because it changes its colour.
      new MeshBasicMaterial({
        color: '#ffd24a',
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.ringOfBall.visible = false;
    this.stage.root.add(this.ringOfYou, this.ringOfBall);
    this.hidden = new Hiding(this.friends().filter((id) => id !== room.you));
    this.shouts = new Calls('cricket', room.watching ? undefined : this.onCall);
    const kept = keptSchema.safeParse(room.kept).data;
    if (kept) this.log = clean(kept.log, this.rules);
    this.roles = this.rolesAt(this.log);
    if (room.renderer && !kept) this.comeIn();
    else this.nextBall();
    room.onEvent((id, event) => this.listen(id, event));
    aimWithMouse(room);
  }
  /** Both teams walk in and greet each other, on every computer by itself. */
  private comeIn() {
    this.next = delivery(this.ground, 'fast', 0, 0);
    this.play = this.newPlay();
    this.place();
    const { teams, rules } = this;
    const each = `${rules.overs} overs each`;
    this.walkIn(teams ? `${teams.you} v ${teams.them}: ${each}` : each, () =>
      this.nextBall(),
    );
  }
  protected override files(): [Athlete[], Athlete[], boolean] {
    const { teams } = this.room.match;
    const { fielders } = this.bodies;
    const own = this.ownTeam();
    const men = [own, own ? 0 : 1].map((t) => {
      const m = teams[t]![0];
      return !m || this.room.lookOf(m)?.body !== 'female';
    });
    // At least three on each side.
    const file = (t: 0 | 1, from: number) => {
      const team = this.figures[t];
      return [
        ...team,
        ...fielders.slice(from, from + Math.max(0, 3 - team.length)),
      ];
    };
    return [file(own, 0), file(own ? 0 : 1, 2), men.every(Boolean)];
  }
  /** The same light for everybody; "as outside" at night has the lamps on. */
  protected override lamps() {
    // While the game for one is being built, this one has no fields yet.
    const light = LIGHTS[chosenOf(this.ctx as SharedContext, 'light')];
    this.chosen = {
      ...this.chosen,
      light: light ?? (isNight() ? 'lit' : undefined),
    };
    super.lamps();
  }
  override get glides() {
    return true;
  }
  override get looksOn() {
    return this.room.watching === true;
  }
  /** Who neither bats, runs nor fields sees it as on television. */
  override get tv() {
    if (this.looksOn) return true;
    return !this.yours && !this.youRun && this.batting && !this.inField;
  }
  private get inField() {
    return this.ownTeam() === this.fielding;
  }
  /** No questions: the seed has tossed, and the first ball is in the constructor. */
  protected override begin() {}

  /** Everybody for himself, and also during the match. */
  private ownVoices() {
    const { choice } = this.room;
    if (!choice) return;
    const voice = chosenOf(this.room, 'voice'),
      style = chosenOf(this.room, 'style');
    const want = `${voice}/${style}`;
    if (want === this.spoken) return;
    this.spoken = want;
    this.speak(voice, style);
  }
  protected override get teams() {
    const names = this.room.teamNames;
    if (!names) return undefined;
    const own = this.ownTeam();
    // Whoever plays sees which of the two names is his.
    const mark = this.looksOn ? '' : ' (you)';
    return { you: `${names[own]}${mark}`, them: names[own ? 0 : 1] };
  }
  protected override opening() {
    const { teams } = this;
    if (!teams) return super.opening();
    const team = teams[now(this.match!).side];
    return this.at
      ? { word: `${team} bat now`, sub: this.need() }
      : { word: `${team} bat first`, sub: 'They won the toss' };
  }
  private need() {
    return situation(this.match!);
  }

  private rolesAt(log: string) {
    return rolesOf(this.room.match, log, this.rules);
  }
  private ends(log: string) {
    return isOver(log, this.rules);
  }
  private ownTeam(): 0 | 1 {
    const { teams } = this.room.match;
    return teams[1].some((m) => this.isYou(m)) ? 1 : 0;
  }
  // The commentators know no friends by name.
  override get named() {
    return false;
  }
  override get weBat() {
    return this.roles.side === this.ownTeam();
  }
  /** What to bowl at him is for the bowler to find out. */
  protected override get tip() {
    return undefined;
  }

  // ----------------------------------------------------------------- friends

  /** Your own quick call: here at once, and to all the others. */
  private readonly onCall = (w: Call) => {
    if (this.intro || !this.send({ k: 'say', w })) return;
    this.callsOut(this.room.you, w);
  };
  private callsOut(id: string, w: Call) {
    this.shouts.hear(id, w);
    if (w !== 'well') return;
    const at = this.placeOf(id);
    const who = at && this.figures[at[0]][at[1]];
    if (!who) return;
    this.stage.sound('applause', who.at, { strength: 0.3 });
    // Whoever bats, runs or has something to do keeps his hands for it.
    if (this.phase !== 'play' && this.phase !== 'runup' && !who.busy)
      if (!this.bodies.pair.includes(who)) who.play(CLAP);
  }
  /** How it stands, for a friend who comes in (again.ts). */
  carriesOn(now: boolean): unknown {
    const { log, at, phase } = this;
    if (!this.match || this.intro || this.ends(log)) return undefined;
    const calm = phase === 'ready' ? !this.locked : log.length > at;
    // Everybody has seen the ball and its replay.
    if (!now && (!calm || phase === 'replay' || phase === 'result'))
      return undefined;
    return { log } satisfies z.infer<typeof keptSchema>;
  }

  private friends = () =>
    this.room.match.teams.flatMap((t) =>
      t.flatMap((m) => ('id' in m ? m.id : [])),
    );
  private there(id: string) {
    const { you, present } = this.room;
    return (
      id === you ||
      (present().has(id) && this.time - (this.heard.get(id) ?? 0) < SILENT)
    );
  }
  /** The first who is there: the host, or whoever comes after him. */
  private chief(but?: string): string {
    const { match, you } = this.room;
    if (match.host !== but && this.there(match.host)) return match.host;
    for (const team of match.teams)
      for (const m of team)
        if ('id' in m && m.id !== but && this.there(m.id)) return m.id;
    return this.looksOn ? match.host : you;
  }
  private get isChief() {
    return !this.looksOn && this.chief() === this.room.you;
  }
  private isYou(m: Member) {
    return 'id' in m && m.id === this.room.you;
  }
  private plays(m: Member) {
    return 'id' in m && this.there(m.id);
  }
  /** You bowl this ball with your own hands. */
  private get youBowl() {
    const { bowler, helped } = this.roles;
    return this.isYou(bowler) && !helped;
  }
  /** This computer decides what the batter does. */
  private get decides() {
    if (this.log.length !== this.at) return false;
    const { batter } = this.roles;
    return (
      this.taken === this.at ||
      (this.plays(batter) ? this.isYou(batter) : this.isChief)
    );
  }
  protected override get yours() {
    return this.isYou(this.roles.batter);
  }
  protected override get robotBats() {
    return this.decides && !this.yours;
  }

  // ------------------------------------------------------------ who does what

  /** The friend who runs for himself; undefined: the batter decides. */
  private get friendRuns(): Member | undefined {
    const { runner, roles } = this;
    const m =
      runner === undefined
        ? undefined
        : this.room.match.teams[roles.side][runner];
    return m && this.plays(m) ? m : undefined;
  }
  get youRun() {
    const m = this.friendRuns;
    return m !== undefined && this.isYou(m);
  }
  protected override get callsRuns() {
    return this.youRun || (this.yours && !this.friendRuns);
  }
  private assign() {
    const { side, bat, bowl } = this.roles;
    const { teams } = this.room.match;
    const other = side ? 0 : 1;
    this.runner = runnerOf(teams[side], bat, this.wishes[side]);
    this.keep = keeperOf(teams[other], bowl, this.wishes[other]);
  }
  /** Your own team and your place in it; asked in every picture, so it is kept. */
  private get seatOfYou(): Place | undefined {
    const { teams } = this.room.match;
    if (teams !== this.seatedIn) {
      this.seatedIn = teams;
      this.ownSeat = placesOf(this.room).own;
    }
    return this.ownSeat;
  }
  private seatedIn: Match['teams'] | undefined;
  private ownSeat: Place | undefined;
  private leads(id: string, team: 0 | 1) {
    return this.room.match.captains[team] === id;
  }
  /**
   * Somebody of your team wants another part: you, or whom you as the captain
   * name. Who bats and who bowls is in the order of the room: that is for the
   * captain alone (order.ts), the others ask him.
   */
  wish(who: number, role: Role) {
    const own = this.seatOfYou;
    const { you, match } = this.room;
    if (!own || !match.teams[own[0]][who]) return;
    const leads = this.leads(you, own[0]);
    if (who !== own[1] && !leads) return;
    const swap = this.swapFor(own[0], who, role);
    const first = role === 'bat' || role === 'bowl';
    // Without a line nobody would know of it: then it does not count here either.
    if (!(first && leads) && !this.send({ k: 'wish', who, role })) {
      this.word = 'No line to your friends just now';
      return;
    }
    if (!first) this.takes(own[0], who, role);
    if (!swap) return;
    if (leads) useTurnStore.setState({ wanted: swap.who });
    else this.word = 'Your captain has been asked';
  }
  /**
   * Who has to bat or bowl then: the one who wants to, or, when the batter or
   * the bowler himself wants something else, the one who comes in for him.
   */
  private swapFor(team: 0 | 1, who: number, role: Role) {
    if (this.ends(this.log)) return undefined;
    const r = this.rolesAt(this.log);
    const bats = team === r.side;
    const part: 'bat' | 'bowl' = bats ? 'bat' : 'bowl';
    if (role === 'bat' || role === 'bowl')
      return role === part ? { who, role: part } : undefined;
    if (who !== (bats ? r.bat : r.bowl)) return undefined;
    const other = insteadOf(
      this.room.match.teams[team],
      who,
      role,
      this.wishes[team],
    );
    return other === undefined ? undefined : { who: other, role: part };
  }
  private takes(team: 0 | 1, who: number, role: Role) {
    this.wishes[team] = wished(this.wishes[team], who, role);
    this.wishedAt = this.time;
    this.seats();
  }
  /** The wishes have changed: at once, as long as the ball has not begun. */
  private seats() {
    const { at, runner, keep } = this;
    if (this.locked || this.taking || !this.match) return;
    if (this.phase !== 'ready') return;
    this.assign();
    if (runner === this.runner && keep === this.keep) return;
    this.play = this.newPlay();
    face(this.match, this.sides, at);
    this.place(true);
    if (this.youBowl) this.planned();
  }
  /** The captain says yes to the one who has asked. */
  private grants() {
    const own = this.seatOfYou;
    if (!own || this.ends(this.log)) return;
    const r = this.rolesAt(this.log);
    const bats = r.side === own[0];
    if (this.batsNext !== undefined && bats !== this.batsNext) {
      // The teams have changed: whoever was to bat is not put in to bowl.
      this.request = undefined;
      if (this.leads(this.room.you, own[0]))
        useTurnStore.setState({ wanted: undefined });
    }
    this.batsNext = bats;
    const { request } = this;
    if (!request) return;
    if (
      this.time > request.until ||
      request.who === (bats ? r.bat : r.bowl) ||
      (request.role === 'bat') !== bats
    )
      this.request = undefined;
    // In a review E is something else, and an old E is no answer.
    else if (this.phase !== 'appeal' && this.ctx.input.take('interact')) {
      useTurnStore.setState({ wanted: request.who });
      this.request = undefined;
    }
  }

  // ------------------------------------------- the map and the list of roles

  private nextDraw = 0;
  /** What stands in the store of the screen (cricket-field.ts) now. */
  private drawn = '';
  /** Keys that open them, what was wished there, and what they show. */
  private desk() {
    const own = this.seatOfYou;
    if (!own || this.looksOn || !this.match) return;
    const { input } = this.ctx;
    const { open, wantPlace, wantLayout, wantRole } =
      useCricketField.getState();
    if (wantPlace || wantLayout || wantRole)
      useCricketField.setState({
        wantPlace: undefined,
        wantLayout: undefined,
        wantRole: undefined,
      });
    if (wantRole) {
      const who = this.room.match.teams[own[0]].findIndex(
        (m, i) => this.keyOf(m, own[0], i) === wantRole.id,
      );
      if (who >= 0) this.wish(who, wantRole.role);
    }
    if (wantPlace) this.goTo([wantPlace.x, wantPlace.z]);
    const layout = LAYOUTS.find((l) => l.id === wantLayout);
    const k = this.myMan;
    if (layout && this.free(k)) {
      const at = placeField(this.ground, spotsOf(layout.id, this.ground))[k];
      if (at) this.goTo([at[0], at[1]]);
      this.layout = layout.id;
    }
    // While the ball is on its way nobody looks at a map.
    const calm = this.phase === 'ready' && !this.taking && !this.locked;
    const mayPlace = calm && this.free(k);
    let next = open;
    if (input.consume('swap')) next = open === 'roles' ? undefined : 'roles';
    // The bowler sets his whole field with F, but only before he runs in.
    if ((!this.youBowl || !calm) && input.consume('tackle') && !this.youBowl)
      next = open === 'map' || !mayPlace ? undefined : 'map';
    if (next === 'map' && !mayPlace) next = undefined;
    // Batter and bowler need the mouse as soon as somebody runs in.
    const busy =
      this.phase === 'play' ||
      (this.phase === 'runup' && (this.yours || this.youBowl));
    if (next === 'roles' && (busy || this.editor.open)) next = undefined;
    if (next !== open) useCricketField.setState({ open: next });
    // The bowler waits for whoever still looks for his place.
    if ((next === 'map') !== this.mapOpen) {
      this.mapOpen = next === 'map';
      this.send({ k: 'sets', b: this.at, on: this.mapOpen });
    }
    if (this.time < this.nextDraw) return;
    this.nextDraw = this.time + DRAWN;
    const shown = this.onDesk(own);
    const text = JSON.stringify(shown);
    if (text === this.drawn) return;
    this.drawn = text;
    useCricketField.setState(shown);
  }
  /** Your map is open, as the others have heard it. */
  private mapOpen = false;
  /** The ready layout that you took last. */
  private layout: string | undefined;
  private keyOf(m: Member, team: 0 | 1, i: number) {
    return 'id' in m ? m.id : `bot-${team}-${i}`;
  }
  /** You have chosen another place: your man walks there, the others see it. */
  private goTo(to: Spot) {
    const k = this.myMan;
    if (this.phase !== 'ready' || this.locked || !this.free(k)) return;
    const at = this.fit(to, this.besides(k));
    this.stands.set(this.room.you, at);
    this.play.stand(k, ...at);
    this.walked = true;
  }
  private onDesk([team]: Place) {
    const { teams } = this.room.match;
    const { roles, play } = this;
    const bats = team === roles.side;
    const first = bats ? roles.bat : roles.bowl,
      second = bats ? this.mate : this.keep;
    const parts = partsOf(teams[team], first, second, bats);
    const { length: size } = teams[team];
    const men = teams[this.fielding].map((m, i) => ({ m, i }));
    const friend = (k: number) => {
      const seat = men.find(({ i }) => this.seatMan(i) === k);
      return (
        seat && { ...seat, key: this.keyOf(seat.m, this.fielding, seat.i) }
      );
    };
    return {
      places: play.men.map((at, k) => {
        const f = friend(k);
        return {
          id: f?.key ?? `man-${k}`,
          name: f && 'id' in f.m ? this.room.nameOf(f.m) : 'Computer',
          x: short(at.x),
          z: short(at.z),
          mine: f !== undefined && this.isYou(f.m),
          bot: !f || 'bot' in f.m,
        };
      }),
      // "Own" is the drawing of the bowler alone.
      layouts: this.free(this.myMan)
        ? LAYOUTS.filter((l) => l.id !== 'own')
        : [],
      layout: this.layout,
      roles: teams[team].map((m, i) => ({
        id: this.keyOf(m, team, i),
        name: this.room.nameOf(m),
        role: parts[i]!,
      })),
      // Two cannot leave the pitch to one, and one alone does everything.
      free:
        size < 2
          ? []
          : !bats
            ? POSTS
            : size > 2
              ? BATTING
              : BATTING.filter((r) => r !== 'wait'),
      mayDecide: this.leads(this.room.you, team),
    } satisfies Partial<CricketFieldState>;
  }

  /** You call: as the one who runs it counts, as the batter he hears it. */
  protected override call(t: number, what: 'run' | 'back') {
    const { play, at } = this;
    if (this.youRun) {
      if (what === 'run' && t - this.ranLast < TWICE) return;
      if (what === 'run') this.ranLast = t;
      this.answers(what);
      this.send({ k: 'call', b: at, do: what });
      if (this.decides) play.call(t, what);
      this.word = what === 'run' ? 'You: RUN!' : 'You: NO, STAY!';
    } else if (this.friendRuns) {
      // Before the ball is hit W and S are the feet.
      if (play.phase !== 'live') return;
      this.shout = { do: what, t: play.t };
      this.send({ k: 'call', b: at, do: what });
      this.word = what === 'run' ? 'You call: RUN!' : 'You call: BACK!';
    } else super.call(t, what);
  }
  private answers(what: 'run' | 'back') {
    this.shout = undefined;
    this.stays = what === 'back';
  }
  /** He has not answered: they do what the batter has called. */
  private unanswered() {
    const { shout, play } = this;
    if (!shout || !this.decides || play.t - shout.t < CALLED) return;
    this.shout = undefined;
    play.call(play.t, shout.do);
  }
  protected override wants(play: Play, nerve: number) {
    const yes = super.wants(play, nerve);
    if (!this.friendRuns) return yes;
    if (!yes || this.stays) {
      this.wanted = undefined;
      return false;
    }
    this.wanted ??= play.t;
    if (play.t - this.wanted < THINKS) return false;
    this.wanted = undefined;
    return true;
  }

  private send(event: CricketEvent): boolean {
    return !this.looksOn && this.room.send(event);
  }

  private listen(id: string, raw: unknown) {
    const parsed = cricketEvent.safeParse(raw);
    if (!parsed.success || !this.friends().includes(id)) return;
    this.heard.set(id, this.time);
    const e = parsed.data;
    const { you } = this.room;
    if (e.k === 'say') return this.callsOut(id, e.w);
    const chief = this.chief();
    // After a pause the chief himself has to hear what happened without him.
    const trusted = id === chief || (chief === you && id === this.chief(you));
    if (e.k === 'stand') {
      this.stands.set(id, e.at);
      this.moves(id, e.at);
      return;
    }
    if (e.k === 'sets') {
      if (e.on) this.setting.set(id, e.b);
      else this.setting.delete(id);
      return;
    }
    if (e.k === 'clock') {
      if (trusted && e.b === this.at && this.phase === 'ready')
        this.limit.hear(e.left, e.limit);
      return;
    }
    if (e.k === 'field') {
      const man = this.manOf(id);
      if (man === undefined || !this.decides || e.b !== this.at) return;
      this.play.field(this.play.t, man, e.said);
      return;
    }
    if (e.k === 'go' || e.k === 'take' || e.k === 'throw') {
      const man = this.manOf(id);
      const { k, b, ...rest } = e;
      if (man === undefined || !this.decides || b !== this.at) return;
      this.play.feed({ ...rest, do: k, at: this.play.t, man } as Input);
      return;
    }
    // Everybody decides the ball after the last one that is known.
    const next = this.log.length;
    const roles = this.ends(this.log) ? undefined : this.rolesAt(this.log);
    const his = (m: Member | undefined) => m && 'id' in m && m.id === id;
    if (e.k === 'ask') {
      if (roles && e.b === next && (his(roles.batter) || his(roles.bowler)))
        this.reviews.set(e.b, e.yes);
      return;
    }
    if (e.k === 'wish') {
      const at = this.friends().includes(id) ? this.placeOf(id) : undefined;
      if (!at || !this.room.match.teams[at[0]][e.who]) return;
      if (e.who !== at[1] && !this.leads(id, at[0])) return;
      const swap = this.swapFor(at[0], e.who, e.role);
      if (e.role !== 'bat' && e.role !== 'bowl')
        this.takes(at[0], e.who, e.role);
      if (swap && this.leads(you, at[0]))
        this.request = { ...swap, until: this.time + ASKED };
      return;
    }
    if (e.k === 'call') {
      const runs = this.friendRuns;
      if (e.b !== this.at || this.phase !== 'play') return;
      if (his(runs)) {
        this.answers(e.do);
        if (this.decides) this.play.call(this.play.t, e.do);
      } else if (!his(this.roles.batter)) return;
      this.word = `${id === you ? 'You' : this.nameOf(id)}: ${e.do === 'run' ? 'RUN!' : 'NO, STAY!'}`;
      return;
    }
    if (e.k === 'here') {
      // For those who came later; what was asked for just now is newer.
      if (e.wishes && id === chief && this.time - this.wishedAt > 2 * HERE) {
        this.wishes = e.wishes;
        this.seats();
      }
      if (trusted)
        this.log =
          id === chief
            ? merge(this.log, e.log, this.rules)
            : merge(e.log, this.log, this.rules);
      // One ball more from its own batter: his word was lost on the way.
      else if (
        his(roles?.batter) &&
        e.log.length > next &&
        e.log.startsWith(this.log)
      )
        this.log += e.log[next]!;
      return;
    }
    if (!roles || e.b !== next) return;
    const bowls = ['up', 'plan', 'run', 'bowl'].includes(e.k);
    if (!trusted && !his(bowls ? roles.bowler : roles.batter)) return;
    switch (e.k) {
      case 'set':
        this.set = e.b;
        break;
      case 'up':
        this.up = e.b;
        if (this.at === e.b) this.limit.spent = 0;
        break;
      case 'plan':
        this.plans.set(e.b, e);
        if (this.at === e.b && !this.locked) this.follows(e);
        break;
      case 'run':
        if (e.on) this.runs.set(e.b, { field: e.field, keep: e.keep });
        else {
          this.runs.delete(e.b);
          this.loosens();
        }
        break;
      case 'bowl': {
        const { x, z, kind, time, swing, turn, noball } = e;
        const { field, hits, own, keep, slip } = e;
        if (this.deliveries.has(e.b) || x < release(this.ground)[0] + 1) return;
        this.deliveries.set(e.b, {
          delivery: { kind, x, z, time, swing, turn, noball },
          field,
          hits,
          own,
          keep,
          slip,
        });
        break;
      }
      case 'bat': {
        const told = this.toldOf(e.b);
        told.t = Math.max(told.t, e.t);
        told.heard = this.time;
        if (told.list.length < INPUTS) told.list.push(...e.list);
        break;
      }
      case 'ball':
        this.log += e.code;
    }
  }
  private toldOf(b: number): Told {
    let told = this.words.get(b);
    if (!told) {
      told = { t: 0, heard: this.time, list: [], used: 0 };
      this.words.set(b, told);
    }
    return told;
  }

  // ------------------------------------------------------------------- balls

  /** The first ball that is not decided comes up on this screen. */
  protected override nextBall() {
    const { room, log } = this;
    if (this.ends(log)) {
      this.at = log.length - 1;
      this.counted = log;
      this.match = scoreAfter(log, this.sides);
      return super.onwards();
    }
    this.at = log.length;
    this.comes.clear();
    for (const m of [
      this.runs,
      this.deliveries,
      this.words,
      this.reviews,
      this.plans,
    ])
      for (const b of m.keys()) if (b < this.at) m.delete(b);
    this.match = scoreBefore(log, this.sides);
    this.asking.close();
    if (this.editor.open) this.editor.leave();
    if (now(this.match).marks.length === 0) {
      this.past = [];
      this.hits = [];
      this.asking.innings(this.match.rules.overs);
    }
    this.roles = this.rolesAt(log);
    this.assign();
    this.shout = this.wanted = undefined;
    this.stays = false;
    this.ranLast = -9;
    // What was pressed in another part of the game chooses no ball.
    if (this.batting && this.youBowl)
      for (const n of DIGITS) this.ctx.input.consume(`choice${n}`);
    this.batting = !this.youBowl;
    this.field = this.batting
      ? chooseField(this.state)
      : (this.mine ??= loadOwn(this.ground) ? 'own' : 'normal');
    this.given = undefined;
    this.moved = [];
    this.own = this.keeperAt = this.robots = undefined;
    this.balls += 1;
    this.live.begin();
    this.announcer.before(this.match);
    this.counted = this.saw = undefined;
    this.came = this.time;
    this.fixed = -1;
    this.mark.x = this.markX(0);
    this.mark.z = -0.15;
    this.next = this.myBall();
    const { batter, bowler, helped } = this.roles;
    const who = (m: Member) => (this.isYou(m) ? 'you' : room.nameOf(m));
    this.bowlerNow = {
      ...BOWLERS[0]!,
      name: helped ? 'The computer' : room.nameOf(bowler),
      note: `to ${who(batter)}`,
    };
    const plan = this.plans.get(this.at);
    if (plan) this.takesPlan(plan);
    this.prepare();
    if (plan) this.limit.hear(plan.limit, plan.limit);
    this.planned();
    if (helped) this.word = 'Two extras: the computer bowls this ball';
    else if (this.batting)
      this.word = this.isYou(batter)
        ? `${who(bowler)} bowls to you`
        : `${who(bowler)} bowls to ${who(batter)}`;
  }

  /** The same for everybody: only what came over the line may differ. */
  protected override setup(): Setup {
    return {
      ground: this.ground,
      delivery: this.next!,
      field: this.stood(
        placeField(
          this.ground,
          moveField(this.given ?? spotsOf(this.field, this.ground), this.moved),
        ),
      ),
      legs: [FRIEND.legs, FRIEND.legs],
      // A friend plays by the rules of the player in the game for one.
      ...('id' in this.roles.batter
        ? {
            power: 1,
            aid: {
              window: LEVELS[this.level].window,
              luck: rng(this.room.match.seed * 31 + this.at)(),
            },
          }
        : { power: FRIEND.power }),
      skill: FIELDING[this.level],
      ...(this.keeperAt !== undefined && { back: this.keeperAt }),
    };
  }
  protected override team() {
    return TEAM;
  }
  /** Who stands at the other end: the friend who runs, else a computer player. */
  private get mate(): number | undefined {
    return this.mateOf(this.roles, this.runner);
  }
  private mateOf({ side, bat }: Roles, runner: number | undefined) {
    if (runner !== undefined) return runner;
    const i = this.room.match.teams[side].findIndex(
      (m, k) => k !== bat && 'bot' in m,
    );
    return i < 0 ? undefined : i;
  }
  protected override seat() {
    const { side, bat } = this.roles;
    const team = this.figures[side];
    const { mate = -1 } = this;
    this.bodies.pair = [team[bat]!, team[mate] ?? this.spare];
  }
  protected override place(soft = false) {
    if (soft) this.comesIn();
    super.place(soft);
    const { pair } = this.bodies;
    const before = new Set(this.waiting);
    this.waiting.clear();
    if (this.intro) return;
    for (const who of this.figures[this.roles.side]) {
      if (!who || pair.includes(who)) continue;
      const seat = this.seating[this.waiting.size];
      if (!seat) continue;
      this.waiting.add(who);
      who.root.visible = true;
      if ((soft && before.has(who)) || this.comes.has(who)) continue;
      // Whoever was on the pitch just now walks there; the others are there.
      if (soft && this.wasIn.has(who)) continue;
      this.sits(who, seat);
    }
    this.wasIn.clear();
    for (const who of pair) this.wasIn.add(who);
  }
  /** On their way in from the bench since the last ball was over. */
  private readonly comes = new Set<Athlete>();
  /** The ball is decided and somebody else bats or runs now: he gets up at once. */
  private calledIn() {
    this.comes.clear();
    const { log, phase, roles } = this;
    if (log.length <= this.at || (phase !== 'result' && phase !== 'replay'))
      return;
    if (this.ends(log)) return;
    const next = this.rolesAt(log);
    if (next.side !== roles.side) return;
    const { side, bat } = next;
    const runner = runnerOf(
      this.room.match.teams[side],
      bat,
      this.wishes[side],
    );
    for (const i of [bat, this.mateOf(next, runner) ?? -1]) {
      const who = this.figures[side][i];
      if (who && this.waiting.has(who)) this.comes.add(who);
    }
  }
  /**
   * The next batter runs in from the bench. The bowler waits for him; only when
   * the ball has begun elsewhere he comes into the picture on his way.
   */
  private comesIn() {
    const { stage, ground, at } = this;
    this.seat();
    const late = this.runs.has(at) || this.deliveries.has(at);
    this.bodies.pair.forEach((who, i) => {
      if (!this.waiting.has(who)) return;
      stage.p(i ? -ground.crease : ground.crease, 0, 0, facing);
      const x = who.at.x - facing.x,
        z = who.at.z - facing.z;
      const far = Math.hypot(x, z);
      if (!late)
        this.wait = Math.max(
          this.wait,
          Math.min(WALKS_IN, far / COMES + 0.7 - RUNUP),
        );
      const most = late ? ON_HIS_WAY : far;
      const near = Math.min(1, most / Math.max(1, far));
      who.place(
        facing.x + x * near,
        stage.court.y,
        facing.z + z * near,
        who.yaw,
      );
    });
  }
  /** Who has batted or run in the ball before. */
  private readonly wasIn = new Set<Athlete>();
  private sits(who: Athlete, { a, b }: Seat) {
    const { stage } = this;
    stage.p(a, b, 0, facing);
    who.stand(SITS);
    who.place(facing.x, stage.court.y, facing.z, stage.yaw);
  }
  /** Those who wait walk to the bench and sit down. */
  private rests(dt: number) {
    const { stage } = this;
    let i = 0;
    for (const who of this.waiting) {
      const { a, b } = this.seating[i++]!;
      const comes = this.comes.has(who);
      if (comes) {
        const { crease } = this.ground;
        stage.p(crease, 0, 0, facing);
        // Not into the picture of the repeat.
        if (Math.hypot(facing.x - who.at.x, facing.z - who.at.z) < ON_HIS_WAY) {
          who.push(dt, 0, 0);
          continue;
        }
        stage.p(-crease, 1.5, 0, facing);
      } else stage.p(a, b, 0, facing);
      const left = Math.hypot(facing.x - who.at.x, facing.z - who.at.z);
      if (left > 0.15) {
        who.stand(FREE_HANDS);
        who.go(dt, facing.x, facing.z, comes ? 7.5 : left > 3 ? 5.5 : 1.6);
        who.face(
          dt,
          Math.atan2(-(facing.x - who.at.x), -(facing.z - who.at.z)),
          7,
        );
      } else {
        who.stand(SITS);
        who.follow(dt, facing.x, facing.z);
        who.face(dt, stage.yaw, 5);
      }
    }
  }
  /** The friends in the field stand where they have gone to. */
  private stood(field: readonly (readonly [number, number])[]) {
    const own = this.own ?? this.standing();
    const { bowl } = this.roles;
    const men = own.filter((_, i) => i !== bowl && i !== this.keep);
    const friends = men.flatMap((at) => (at ? [this.fit(at)] : []));
    if (!friends.length) return field;
    let n = 0;
    // The others make room: a friend stands where he has said.
    return field.map((f, k) => {
      if (men[k]) return friends[n++]!;
      const near = friends.some(
        (o) => Math.hypot(f[0] - o[0], f[1] - o[1]) < RULES.apart,
      );
      return near ? this.fit([f[0], f[1]], friends) : f;
    });
  }
  private get fielding(): 0 | 1 {
    return this.roles.side === 0 ? 1 : 0;
  }
  private standing(): (Spot | null)[] {
    return this.room.match.teams[this.fielding].map(
      (m) => ('id' in m && this.stands.get(m.id)) || null,
    );
  }
  /**
   * Where a friend may stand: the rules of the map (cricket-field.ts). Only
   * his own computer keeps him off the others too; what it says is then right
   * everywhere, wherever the others stand by then.
   */
  private fit([x, z]: Spot, others?: readonly Spot[]): Spot {
    const to = nearestAllowed(x, z, others);
    return [to.x, to.z];
  }
  private besides(k: number): Spot[] {
    return this.play.men
      .slice(0, this.play.keeper)
      .flatMap((m, i): Spot[] => (i === k ? [] : [[m.x, m.z]]));
  }
  /** Number of your own man in the field, if your team fields. */
  private get myMan(): number | undefined {
    return this.manOf(this.room.you);
  }
  /** Number of a friend among the men in the field, if his team fields. */
  private manOf(id: string): number | undefined {
    const i = this.room.match.teams[this.fielding].findIndex(
      (m) => 'id' in m && m.id === id,
    );
    return i < 0 ? undefined : this.seatMan(i);
  }
  /** The same by his place in the team. */
  private seatMan(i: number): number {
    const { bowl } = this.roles;
    if (i === bowl) return this.play.bowler;
    const { keep = Infinity } = this;
    if (i === keep) return this.play.keeper;
    return i - Number(bowl < i) - Number(keep < i);
  }
  private placeOf(id: string): Place | undefined {
    for (const t of [0, 1] as const) {
      const i = this.room.match.teams[t].findIndex(
        (m) => 'id' in m && m.id === id,
      );
      if (i >= 0) return [t, i];
    }
    return undefined;
  }
  private nameOf(id: string) {
    return this.room.nameOf({ id });
  }
  /** A fielder who chooses his place: not the bowler, not the keeper. */
  private free(k: number | undefined): k is number {
    return k !== undefined && k < this.play.keeper;
  }
  /** He has gone to another place, and is seen walking there. */
  private moves(id: string, at: Spot) {
    const k = this.manOf(id);
    if (!this.free(k) || this.own || this.locked) return;
    if (this.phase === 'ready') this.play.stand(k, ...this.fit(at));
  }
  /** Before the ball you walk to where you want to stand. */
  private walk(dt: number) {
    const k = this.myMan;
    if (!this.free(k)) return;
    const { forward, right } = this.ctx.input.axes();
    const man = this.play.men[k]!;
    if (forward || right) {
      // Seen from behind the bat: forward is towards the bowler.
      const to = this.fit(
        [man.x - forward * WALK * dt, man.z - right * WALK * dt],
        this.besides(k),
      );
      this.play.stand(k, ...to);
      this.stands.set(this.room.you, to);
      this.walked = true;
    }
    if (!this.walked || this.time < this.nextStand) return;
    this.walked = false;
    this.nextStand = this.time + 0.1;
    this.send({ k: 'stand', at: this.stands.get(this.room.you)! });
  }
  // ------------------------------------------------------ your man in the field

  override whereIs(k: number) {
    return this.me && k === this.myMan ? this.me : this.play.men[k]!;
  }
  private get ownMan(): Athlete | undefined {
    const k = this.myMan;
    return k === undefined ? undefined : this.bodies.men[k];
  }
  override get followed() {
    const { phase } = this;
    if (phase === 'ready' || phase === 'replay' || phase === 'review')
      return undefined;
    if (phase === 'end' || phase === 'break' || this.intro || this.taking)
      return undefined;
    // Bowler and keeper see the ball from their own end until they run.
    return this.me || this.free(this.myMan) ? this.ownMan : undefined;
  }
  protected override get claims() {
    return this.time - this.grabbed < CLAIM && !this.play.flying
      ? this.ownMan
      : undefined;
  }
  /** You run yourself: at once on your screen, a moment later for the others. */
  private fields(dt: number) {
    const k = this.myMan;
    const { play, ctx } = this;
    if (k === undefined || this.phase !== 'play' || play.phase !== 'live') {
      this.me = undefined;
      return;
    }
    const { forward, right } = ctx.input.axes();
    if (forward || right) {
      if (!this.me) {
        const { x, z, vx, vz } = play.men[k]!;
        this.me = { x, z, vx, vz, idle: 0 };
      }
      this.me.idle = 0;
    } else if (this.me) this.me.idle += dt;
    const { me } = this;
    if (!me) return;
    if (me.idle > LETS_GO && play.holder !== k) {
      this.me = undefined;
      return;
    }
    // Forward is where the camera looks.
    const { u, v } = this.stage.court;
    ctx.camera.getWorldDirection(facing);
    let a = facing.x * u[0] + facing.z * u[1],
      b = facing.x * v[0] + facing.z * v[1];
    const l = Math.hypot(a, b) || 1;
    a /= l;
    b /= l;
    // To the right of it, whichever way the pitch is turned.
    const turn = Math.sign(u[0] * v[1] - u[1] * v[0]) || 1;
    let x = a * forward - b * turn * right,
      z = b * forward + a * turn * right;
    const long = Math.hypot(x, z);
    const top = long
      ? (ctx.input.isHeld('sprint') ? SPRINT : JOG) / Math.max(1, long)
      : 0;
    x = x * top - me.vx;
    z = z * top - me.vz;
    const more = Math.hypot(x, z),
      g = more > GRIP * dt ? (GRIP * dt) / more : 1;
    me.vx += x * g;
    me.vz += z * g;
    const { crease } = this.ground;
    const dx = crease - me.x - me.vx * dt,
      dz = -me.z - me.vz * dt;
    const angle = Math.atan2(dz, dx);
    const d = Math.min(Math.hypot(dx, dz), reachOf(this.ground, angle) - 0.3);
    me.x = crease - Math.cos(angle) * d;
    me.z = -Math.sin(angle) * d;
    if (this.time < this.nextStep) return;
    this.nextStep = this.time + STEPS;
    this.does(k, {
      do: 'go',
      x: short(me.x),
      z: short(me.z),
      vx: short(me.vx),
      vz: short(me.vz),
    });
  }
  /** Into the play here, or to the computer that decides this ball. */
  private does(
    k: number,
    what:
      | Omit<Input & { do: 'go' }, 'at' | 'man'>
      | Omit<Input & { do: 'take' }, 'at' | 'man'>
      | Omit<Input & { do: 'throw' }, 'at' | 'man'>,
  ) {
    const { play, at } = this;
    if (this.decides) return play.feed({ ...what, at: play.t, man: k });
    const { do: does, ...rest } = what;
    this.send({ k: does, b: at, ...rest } as CricketEvent);
  }
  /** The mouse button of a fielder: catch or pick up, then throw. */
  private grab() {
    const k = this.myMan;
    const { play } = this;
    if (k === undefined || play.phase !== 'live') return;
    if (play.holder === k || this.claims) return this.hurl();
    if (play.holder >= 0 || play.flying) return;
    const { x, z } = this.whereIs(k);
    const { ball } = play;
    const far = Math.hypot(ball.x - x, ball.z - z);
    if (far > ARMS.reach || ball.y > ARMS.high) {
      if (!this.me) return this.help();
      this.word = far > ARMS.reach ? 'Too far: run to it' : 'Too high: wait';
      return;
    }
    this.grabbed = this.time;
    this.bodies.grabs(this.bodies.men[k]!, !play.bounces);
    // Whoever has not moved himself takes the ball with his own hands all the same.
    this.me ??= { x, z, vx: 0, vz: 0, idle: 0 };
    this.does(k, { do: 'go', x: short(x), z: short(z), vx: 0, vz: 0 });
    this.does(k, {
      do: 'take',
      x: short(x),
      z: short(z),
      said: short(play.t),
    });
  }
  private hurl(end?: 1 | -1) {
    const k = this.myMan;
    if (k === undefined) return;
    if (this.play.holder !== k && !this.claims) return;
    this.does(k, {
      do: 'throw',
      end: end ?? this.play.weaker(this.whereIs(k)),
    });
  }
  /** Your man runs for the ball: a click in time makes his hands sure and quick. */
  private help() {
    const k = this.myMan;
    const { play, at } = this;
    if (k === undefined || play.phase !== 'live') return;
    if (k !== play.chaser && k !== play.holder) return;
    if (this.clicked === at) return;
    this.clicked = at;
    if (this.decides) play.field(play.t, k, play.t);
    else this.send({ k: 'field', b: at, said: play.t });
  }

  /** The friends of the bowler field first, then the others. */
  protected override crew() {
    const { bowl } = this.roles;
    const { keep } = this;
    const { fielders, keeper } = this.bodies;
    const team = this.figures[this.fielding];
    const men = team.filter((_, i) => i !== bowl && i !== keep);
    return [
      ...men,
      ...fielders.slice(men.length),
      keep === undefined ? keeper : team[keep]!,
      team[bowl]!,
    ];
  }
  /** Only the side that bats wears pads (see `update`). */
  protected override dress() {
    for (const who of this.figures[this.roles.side])
      for (const o of this.bodies.kit.get(who)!) o.visible = true;
  }

  // -------------------------------------------------------------- the bowler

  /** Before the run-up: the bowler sets his mark, or somebody bowls for him. */
  protected override ready() {
    if (this.taking && this.takesField()) return;
    const { at, roles, time } = this;
    const { batter } = roles;
    if (this.yours && this.wait < 0 && this.set !== at) {
      this.set = at;
      this.send({ k: 'set', b: at });
    }
    if (
      this.set !== at &&
      // Who joins in the middle of a ball has missed that word.
      !this.deliveries.has(at) &&
      !this.runs.has(at) &&
      this.plays(batter) &&
      !this.yours &&
      time - this.came < (at ? READY : WALKING)
    ) {
      this.limit.spent = 0;
      this.wait = Math.max(this.wait, 0.05);
    }
    const mine = this.youBowl && !this.deliveries.has(at);
    if (mine) {
      if (this.wait < 0 && this.up !== at) {
        this.up = at;
        this.limit.spent = 0;
        this.send({ k: 'up', b: at });
      }
      super.ready();
      if (this.isRunning) this.tellRun(true);
      return;
    }
    this.ctx.input.consume('primary');
    if (this.deliveries.has(at) || this.runs.has(at)) {
      this.takesPlaces();
      if (this.wait >= 0) return;
      // Nobody walks about any more when the bowler sets off.
      if (!this.bodies.settled) {
        const patience =
          this.runs.has(at) || !this.decides ? CATCHES_UP : STROLLS;
        if (time - this.fixedAt < patience) return;
        this.bodies.settle();
      }
      this.phase = 'runup';
      this.clock = -RUNUP - (this.decides ? BUFFER : BUFFER + BEHIND);
      return;
    }
    if (!this.isChief) return;
    const { spent, limit } = this.limit;
    if (this.humanBowls) {
      const grace = GRACE + (this.up === at ? 0 : WATCHING);
      if (spent > limit + grace) this.robotBowls();
      return;
    }
    // All shall see the field of the computer before its bowler runs in.
    if (this.planFor !== at) {
      this.planFor = at;
      this.moved = this.hits.slice(-2);
      this.next = this.robots = this.robotBall();
      this.play = this.newPlay();
      this.tellPlan(false);
    }
    // Once the ball is told, the batter's computer waits for nobody here.
    if (
      spent > COMPUTER_THINKS + STROLLS ||
      (spent > COMPUTER_THINKS && this.bodies.settled)
    )
      this.robotBowls();
  }
  /** A friend bowls this ball, and he is there. */
  private get humanBowls() {
    const { bowler, helped } = this.roles;
    return this.plays(bowler) && !helped;
  }

  // ------------------------------------------------ the field and its lock

  override get locked(): boolean {
    if (super.locked) return true;
    const { at } = this;
    if (this.phase !== 'ready') return false;
    if (this.runs.has(at) || this.deliveries.has(at)) return true;
    return this.humanBowls && this.limit.over;
  }
  /** The bowler's own time; for all the others it runs as well. */
  protected override get counts() {
    return this.phase === 'ready' && !this.taking && !this.coming
      ? this.wait < 0
      : false;
  }
  protected override get clockFor() {
    if (!this.counts || !this.humanBowls || this.locked) return undefined;
    if (this.set !== this.at && !this.yours) return undefined;
    const { bowler } = this.roles;
    return {
      who: this.isYou(bowler)
        ? 'Your field, your ball'
        : `${this.room.nameOf(bowler)} sets the field`,
      left: this.limit.left,
      limit: this.limit.limit,
    };
  }
  /** The bowler has another field: the others see it at once. */
  protected override planned() {
    if (!this.youBowl || this.deliveries.has(this.at)) return;
    this.mine = this.field;
    this.tellPlan(false);
  }
  private tellPlan(lock: boolean) {
    this.send({
      k: 'plan',
      b: this.at,
      field: this.spots(),
      keep: this.keep ?? null,
      hits: this.moved,
      ...(this.own && { own: this.own }),
      lock,
      back: kindOf(this.next!.kind).back,
      limit: this.limit.limit,
    });
  }
  /** What the bowler has told about his field, for the next `newPlay`. */
  private takesPlan({ field, keep, hits, own, lock, back }: Plan) {
    this.given = field;
    this.keeperAt = back;
    this.moved = hits;
    if (lock) this.own = own;
    this.keep = keep ?? undefined;
  }
  /** The same while the ball is up here: they walk there. */
  private follows(plan: Plan) {
    const { keep } = this;
    if (this.phase !== 'ready' || this.taking || !this.match) {
      if (this.taking) this.takesPlan(plan);
      return;
    }
    this.takesPlan(plan);
    if (!this.limit.over)
      this.limit.limit = Math.max(this.limit.limit, plan.limit);
    this.play = this.newPlay();
    if (keep !== this.keep) this.place(true);
  }
  /** He runs in: from now on everybody stays where the bowler has seen him. */
  private takesPlaces() {
    const { at } = this;
    if (this.fixed === at) return;
    this.fixed = at;
    this.fixedAt = this.time;
    const b = this.deliveries.get(at);
    const run = this.runs.get(at);
    const plan = this.plans.get(at);
    this.given = b?.field ?? run!.field;
    this.moved = b?.hits ?? [];
    this.own = b?.own ?? (plan?.lock ? plan.own : undefined);
    this.keeperAt = b ? kindOf(b.delivery.kind).back : plan?.back;
    this.keeps(b ? b.keep : run!.keep);
    this.play = this.newPlay();
  }
  /** He has stopped and goes back to his mark: they may move again. */
  private loosens() {
    this.fixed = -1;
    this.own = undefined;
    if (this.phase === 'ready' && this.match) this.play = this.newPlay();
  }
  /** Somebody still looks for his place on the map. */
  protected override holdsUp() {
    if (!this.limit.over)
      for (const [id, b] of this.setting)
        if (b === this.at && this.there(id) && this.manOf(id) !== undefined)
          return `${this.nameOf(id)} still chooses a place…`;
    return super.holdsUp();
  }
  /** The clock of the chief counts for everybody. */
  private ticks() {
    const {
      limit,
      limit: { limit: most },
    } = this;
    if (!this.isChief || !this.humanBowls || this.up !== this.at) return;
    if (this.phase !== 'ready' || this.locked) return;
    if (this.time < this.nextTick && most === this.tickedLimit) return;
    this.nextTick = this.time + TICK;
    this.tickedLimit = most;
    this.send({ k: 'clock', b: this.at, left: short(limit.left), limit: most });
  }

  /** Who keeps wicket for this ball, as the bowler has seen it. */
  private keeps(keep: number | null) {
    if (this.keep === (keep ?? undefined)) return;
    this.keep = keep ?? undefined;
    this.play = this.newPlay();
    this.place(true);
  }
  /** Asked after calls that may change the phase. */
  private get isReady() {
    return this.phase === 'ready';
  }
  private get isRunning() {
    return this.phase === 'runup';
  }
  private tellRun(on: boolean) {
    this.mine = this.field;
    if (on) {
      // Whatever a friend says from now on is for the next ball.
      this.own = this.standing();
      this.tellPlan(true);
    } else this.loosens();
    this.send({
      k: 'run',
      b: this.at,
      on,
      field: this.spots(),
      keep: this.keep ?? null,
    });
  }
  private spots(): Field {
    // The field of a bowler who has gone stands as he has left it.
    if (this.given && !this.youBowl) return this.given;
    return spotsOf(this.field, this.ground).map(([deg, m]) => [deg, m]);
  }
  private robotBall(): Delivery {
    const { ground, state, past, roles } = this;
    const over = Math.floor(now(this.match!).balls / 6);
    return roles.helped
      ? delivery(ground, 'fast', this.markX(0), -0.15)
      : chooseBall(
          ground,
          bowlerOf(over, BOWLERS),
          this.level,
          state,
          past,
          this.ctx.random,
        );
  }
  private robotBowls() {
    this.putBowl({
      delivery: this.robots ?? this.robotBall(),
      field: this.spots(),
      hits: this.moved,
      own: this.standing(),
      keep: this.keep ?? null,
      slip: 0,
    });
  }
  private putBowl(b: Bowl) {
    this.deliveries.set(this.at, b);
    const { kind, x, z, time, swing, turn, noball } = b.delivery;
    this.send({
      k: 'bowl',
      b: this.at,
      field: b.field,
      kind,
      x,
      z,
      time,
      swing,
      turn,
      noball,
      hits: b.hits,
      own: b.own,
      keep: b.keep,
      slip: clamp(b.slip, -0.6, 0.5),
    });
  }

  protected override runup() {
    if (this.youBowl && !this.deliveries.has(this.at)) {
      super.runup();
      if (this.isReady) this.tellRun(false);
      return;
    }
    for (const a of ['primary', 'secondary', 'jump'] as const)
      this.ctx.input.consume(a);
    const b = this.deliveries.get(this.at);
    if (!b) {
      const late = this.clock > NO_BALL;
      if (late) this.runs.delete(this.at);
      if (this.runs.has(this.at)) return;
      // He has stopped.
      this.phase = 'ready';
      this.wait = 0.25;
      this.clock = -RUNUP;
      this.loosens();
      this.place(true);
      return;
    }
    if (this.clock < b.slip) return;
    // However long the word took: the ball begins now.
    this.clock = this.clock - b.slip > 0.1 ? 0 : this.clock - b.slip;
    this.next = b.delivery;
    this.keeperAt = undefined;
    this.given = b.field;
    this.moved = b.hits;
    this.own = b.own;
    this.keeps(b.keep);
    this.slip = b.slip;
    this.play = this.newPlay();
    this.answer();
    this.leaves();
    this.go(this.clock);
  }

  protected override answer() {
    if (this.robotBats) super.answer();
  }

  /** The ball leaves the hand, on every screen. */
  protected override leaves() {
    if (!this.deliveries.has(this.at))
      this.putBowl({
        delivery: this.next!,
        field: this.spots(),
        hits: [],
        own: this.own ?? this.standing(),
        keep: this.keep ?? null,
        slip: this.slip,
      });
    this.sent = this.before = 0;
    this.steps.length = 0;
    this.sentAt = -1;
    this.leftAt = this.time;
    super.leaves();
  }

  // -------------------------------------------------------------- the batter

  protected override hands() {
    if (this.decides && this.yours) return super.hands();
    if (this.youRun)
      for (const [key, what] of CALLS) {
        const e = this.press(key);
        if (e) this.call(e.t, what);
      }
    if (this.ctx.input.consume('primary')) this.grab();
    if (this.ctx.input.consume('choice1')) this.hurl(1);
    if (this.ctx.input.consume('choice2')) this.hurl(-1);
    for (const a of [
      'primary',
      'secondary',
      'jump',
      'moveForward',
      'moveBack',
    ] as const)
      this.ctx.input.consume(a);
  }

  /** Tells the others how far the ball is and what was done until then. */
  private tellBat(always = false) {
    const { play, steps } = this;
    while (steps.length < play.inputs.length) steps.push(this.before);
    // Also when friends in the field have moved: the room takes 30 words a second
    // from one player, and nobody plays further than he has been told anyway.
    if (!always && this.time - this.sentAt < TELL) return;
    const from = this.sent;
    const fresh = play.inputs.slice(from, from + AT_ONCE);
    this.sent += fresh.length;
    this.sentAt = this.time;
    this.send({
      k: 'bat',
      b: this.at,
      t: play.t,
      // A call counts from the step in which it was heard here.
      list: fresh.map((i, n) =>
        i.do === 'swing' ? i : { ...i, at: Math.max(i.at, steps[from + n]!) },
      ),
    });
  }

  /** Behind the batter: puts in his clicks, and never plays further than he. */
  private follow(dt: number) {
    const { play, at } = this;
    const told = this.toldOf(at);
    while (told.used < told.list.length) {
      const i = told.list[told.used++]!;
      play.feed(i);
    }
    this.sent = play.inputs.length;
    if (this.log.length > at) return; // decided: nothing more can come
    const quiet = this.time - Math.max(told.heard, this.leftAt);
    if (quiet > STALL && this.isChief) {
      this.taken = at;
      return;
    }
    // Until the ball is at the bat no click changes its way.
    const { bat } = play.plan;
    const most = Math.max(told.t, bat - 2 * STEP);
    const rate = told.t
      ? clamp(
          1 +
            (told.t + this.time - told.heard - this.clock - BEHIND) *
              (this.clock < bat ? 1 : 2),
          0.6,
          1.5,
        )
      : this.batting
        ? 1
        : 0.75;
    const step = clamp(most - this.clock, 0, dt * rate);
    // The game itself adds a whole frame.
    this.clock += step - dt;
  }

  // --------------------------------------------------------------- the result

  protected override over(play: Play) {
    if (this.decides) this.tellBat(true);
    // The umpire's eye is the same on every screen.
    this.dice = rng(this.room.match.seed * 131 + this.at * 7 + 1);
    super.over(play);
  }
  override chance() {
    return this.dice();
  }
  /** Whoever lost the decision may ask: the batter, or the bowler. */
  override asker(_side: Side, out: boolean) {
    const { batter, bowler, helped } = this.roles;
    const m = out ? batter : bowler;
    if (!out && helped) return 'nobody';
    if (this.isYou(m)) return 'you';
    if ('bot' in m) return 'computer';
    return this.there(m.id) ? 'friend' : 'nobody';
  }
  override askerName(out: boolean) {
    const { batter, bowler } = this.roles;
    return `${this.room.nameOf(out ? batter : bowler)} asks`;
  }
  override says(yes: boolean) {
    this.send({ k: 'ask', b: this.at, yes });
  }
  override asked() {
    return this.reviews.get(this.at);
  }
  override settle(play: Play, decision?: Decision) {
    if (decision) play.done = settled(play.done!, decision);
    const seen = (this.saw = codeOf(play.done!));
    if (this.decides) {
      this.log += seen;
      this.send({ k: 'ball', b: this.at, code: seen });
    }
    // The word of the batter counts, whatever this computer has seen.
    const code = this.log[this.at] ?? seen;
    if (code !== seen) {
      const r = resultOf(code);
      play.done = { ...r, word: wordOf(r) };
    }
    this.counted = this.log.slice(0, this.at) + code;
    super.settle(play, code === seen ? decision : undefined);
    face(this.match!, this.sides, this.at + 1);
  }
  /** His word came after the ball was over here, and it is another one. */
  private correct() {
    const { counted, log, at } = this;
    if (counted === undefined || log.length <= at || log.startsWith(counted))
      return;
    this.counted = log.slice(0, at + 1);
    if (this.phase === 'break' || this.phase === 'end') return this.nextBall();
    this.match = scoreAfter(this.counted, this.sides);
    this.told = { word: wordOf(resultOf(log[at]!)), sub: '', tone: 'plain' };
  }

  protected override onwards() {
    if (this.log.length <= this.at) {
      this.word = 'One moment…';
      // The batter has gone silent after his last word.
      if (this.isChief && this.counted !== undefined) {
        const code = this.counted[this.at]!;
        this.log += code;
        this.send({ k: 'ball', b: this.at, code });
      }
      return;
    }
    this.correct();
    if (this.ends(this.log)) this.here();
    super.onwards();
  }
  /** The next ball has begun: nobody watches the repeat to its end. */
  private hurries() {
    const n = this.at + 1;
    if (this.phase !== 'result' && this.phase !== 'replay') return;
    if (this.log.length !== n) return;
    if (!this.runs.has(n) && !this.deliveries.has(n)) return;
    this.quick = true;
    this.onwards();
  }
  private here() {
    const { log, wishes } = this;
    const some = wishes.some((w) => w.some(Boolean));
    const copy = (w: Wishes) => w.map((r) => r ?? null);
    this.send({
      k: 'here',
      log,
      ...(some && { wishes: [copy(wishes[0]), copy(wishes[1])] }),
    });
  }
  /** A captain has put somebody in for this very ball: it begins again. */
  private heed() {
    const { picks } = this.room.match;
    if (picks === this.picks || !this.match) return;
    this.picks = picks;
    if (this.log.length !== this.at || this.ends(this.log)) return;
    const { bat, bowl } = this.rolesAt(this.log);
    if (bat === this.roles.bat && bowl === this.roles.bowl) return;
    this.runs.delete(this.at);
    this.deliveries.delete(this.at);
    this.words.delete(this.at);
    this.set = this.up = -1;
    this.nextBall();
  }
  /** Not after the last ball: all see the end together. */
  override skips() {
    return !this.looksOn && super.skips() && !this.ends(this.log);
  }

  // ------------------------------------------------------------------- frame

  override update(dt: number) {
    if (this.result()) return;
    this.time += dt;
    this.shouts.update(dt);
    const { teams } = this.room.match;
    if (this.playing.teams !== teams)
      this.playing = { teams, ids: new Set(this.friends()) };
    this.hidden.update(this.playing.ids, this.time);
    if (this.time >= this.nextHere) {
      this.nextHere = this.time + HERE;
      this.here();
    }
    this.ownVoices();
    this.grants();
    this.desk();
    this.ticks();
    this.correct();
    this.heed();
    this.hurries();
    // The others are a whole ball further, or it was over before it came here.
    // Who looks on is a little late and sees a short ball to its end all the same.
    const sees = this.looksOn && this.deliveries.has(this.at);
    const waits =
      !this.match ||
      (!sees && (this.phase === 'ready' || this.phase === 'runup'));
    if (
      this.phase !== 'end' &&
      (this.log.length > this.at + 1 ||
        this.log.length < this.at ||
        (waits && this.log.length > this.at))
    )
      this.nextBall();
    if (this.phase === 'play') this.unanswered();
    if (this.phase === 'play' && !this.decides) this.follow(dt);
    else if (this.phase === 'play') this.before = this.play.t;
    if (this.phase === 'ready' && !this.locked) this.walk(dt);
    this.fields(dt);
    super.update(dt);
    if (this.match) {
      this.calledIn();
      this.rests(dt);
    }
    this.label();
    if (!this.match) return;
    if (this.phase === 'play' && this.decides) this.tellBat();
    this.figures[this.fielding].forEach((who, i) =>
      // A friend at the wicket wears the pads and the gloves.
      this.bodies.kit.get(who)!.forEach((o, n) => {
        o.visible = i === this.keep && n > 1;
      }),
    );
  }

  /** Names over the friends, and a ring round your own feet. */
  private label() {
    const { teams } = this.room.match;
    // Where a high ball comes down, for those who may catch it.
    const down =
      this.phase === 'play' && this.myMan !== undefined && this.play.lands;
    this.ringOfBall.visible = Boolean(down);
    if (down) {
      this.stage.p(down[0], down[1], 0.02, this.ringOfBall.position);
      const { x, z } = this.whereIs(this.myMan!);
      const there = Math.hypot(x - down[0], z - down[1]) < ARMS.reach;
      this.ringOfBall.material.color.setHex(there ? 0x7be495 : 0xffd24a);
    }
    for (const t of [0, 1] as const)
      teams[t].forEach((m, i) => {
        const man = this.figures[t][i];
        if (!man) return;
        this.labels.put(
          man.root,
          'id' in m ? this.room.nameOf(m) : 'Computer',
          'id' in m ? this.shouts.of(m.id) : undefined,
          COLOURS[t],
        );
        if (!this.isYou(m)) return;
        this.ringOfYou.visible = man.root.visible;
        this.ringOfYou.position.set(
          man.at.x,
          this.stage.court.y + 0.015,
          man.at.z,
        );
      });
    this.labels.update(this.ctx.camera);
    // The replay is a picture without words.
    if (!this.repeats?.shows) return;
    this.labels.show(false);
    this.ringOfYou.visible = this.ringOfBall.visible = false;
  }

  // --------------------------------------------------------------------- hud

  override hud(): MiniGameHud {
    const { roles, room, phase } = this;
    const base = super.hud();
    if (!this.match) return base;
    const who = (m: Member, does: string) =>
      this.isYou(m) ? `you ${does}` : `${room.nameOf(m)} ${does}s`;
    const waits = phase === 'ready' && this.youBowl && this.set === this.at;
    const left = Math.ceil(this.limit.left);
    return {
      ...base,
      status: [
        `Over ${overs(now(this.match!).balls)} of ${this.rules.overs}`,
        `${who(roles.batter, 'bat')}, ${this.friendRuns ? `${who(this.friendRuns, 'run')}, ` : ''}${roles.helped ? 'the computer bowls' : who(roles.bowler, 'bowl')}`,
        waits
          ? `your ball: ${left} s`
          : this.phase === 'play' &&
              this.play.phase === 'live' &&
              this.play.chaser === this.myMan
            ? this.me
              ? 'YOUR BALL! Click when you are at it'
              : 'YOUR BALL! Run with W A S D, click when you are at it'
            : situation(this.match!),
      ].join(' · '),
      help: this.looksOn
        ? 'You watch this match · Esc: stop watching'
        : this.yours || !this.batting
          ? base.help?.replace('Esc: pause', 'Esc: leave')
          : this.youRun
            ? 'You run at the other end. W: run · S: stay, or go back before the middle · Esc: leave'
            : this.myMan === undefined
              ? 'You wait on the bench: your turn to bat comes · Esc: leave'
              : 'You field. W A S D: before the ball walk to your place, after the hit run to the ball. Click: catch or pick up, then throw · Esc: leave',
    };
  }
  protected override keys(): Keys {
    const { request } = this;
    const keys = this.handKeys();
    if (!request || this.looksOn || this.phase === 'appeal') return keys;
    const m = this.room.match.teams[this.ownTeam()][request.who];
    return m
      ? [['E', `yes: ${does(this.room.nameOf(m), request.role)}`], ...keys]
      : keys;
  }
  private handKeys(): Keys {
    const { phase } = this;
    if (this.looksOn) return WATCHES;
    if (this.youRun && phase === 'play') return RUNS;
    if (phase === 'play' && this.myMan !== undefined) {
      if (this.play.phase !== 'live') return [];
      const has = this.play.holder === this.myMan || this.claims;
      return has ? THROWS : FIELDS;
    }
    if (phase === 'play' && this.batting && !this.yours) return [];
    if ((phase === 'ready' || phase === 'runup') && !this.taking) {
      if (this.yours) return super.keys();
      if (this.batting) return this.free(this.myMan) ? WALKS : LIST;
    }
    return super.keys().map((k) => (k[0] === 'Esc' ? LEAVES : k));
  }
  /** All the others play on: no pause. Only the plan of the field closes. */
  override escape() {
    return this.editor.open && super.escape();
  }

  /** What you do for this ball; undefined: you only look on. */
  private partIn({ side, bat, bowl, helped }: Roles): Role | undefined {
    const own = this.seatOfYou;
    if (!own) return undefined;
    const [t, i] = own;
    const team = this.room.match.teams[t];
    const wishes = this.wishes[t];
    // Too many extras: he fields while the computer bowls for him.
    if (t !== side && i === bowl) return helped ? 'field' : 'bowl';
    const second =
      t === side ? runnerOf(team, bat, wishes) : keeperOf(team, bowl, wishes);
    return partsOf(team, t === side ? bat : bowl, second, t === side)[i];
  }

  /** Who bats and bowls now, and what changes with the next ball. */
  turnSign(): TurnSign | undefined {
    const { log, at, room } = this;
    if (this.ends(log)) return undefined;
    // After a ball the sign is already about the next one.
    const r = this.rolesAt(log);
    let later = log,
      then: Roles | undefined,
      balls = 0;
    // The first ball at which somebody else plays, if no more wickets fall.
    do {
      later += '0';
      balls += 1;
      then = this.ends(later) ? undefined : this.rolesAt(later);
    } while (
      then?.side === r.side &&
      then.bat === r.bat &&
      then.bowl === r.bowl
    );
    const name = (m: Member) => room.nameOf(m);
    const change = !then
      ? 'the match ends'
      : then.side !== r.side
        ? 'the teams change sides'
        : [
            then.bat !== r.bat && does(name(then.batter), 'bat'),
            then.bowl !== r.bowl && does(name(then.bowler), 'bowl'),
          ]
            .filter(Boolean)
            .join(', ');
    const own = room.match.teams.findIndex((t) => t.some((m) => this.isYou(m)));
    const bats = own === r.side;
    const size = room.match.teams[own === 1 ? 1 : 0].length;
    const m = scoreBefore(log, this.sides);
    const undecided = log.length === at;
    const { teams } = room.match;
    const second = runnerOf(teams[r.side], r.bat, this.wishes[r.side]);
    const runs = second === undefined ? undefined : teams[r.side][second];
    const part = this.partIn(r);
    const comes =
      part === 'wait' &&
      then?.side === r.side &&
      (this.isYou(then.batter) ||
        runnerOf(teams[r.side], then.bat, this.wishes[r.side]) ===
          this.seatOfYou?.[1]);
    // While the ball is in play there is only one short line.
    const plays = undecided && this.phase !== 'ready';
    return {
      now: part
        ? `You ${part === 'keep' ? 'keep wicket' : part}`
        : `${does(name(r.batter), 'bat')}, ${runs ? `${does(name(runs), 'run')}, ` : ''}${r.helped ? 'the computer bowls' : does(name(r.bowler), 'bowl')}`,
      next: plays
        ? undefined
        : `${change} ${balls > 1 ? `in ${balls} balls` : 'after this ball'}`,
      you:
        part === 'bat' || part === 'run' || part === 'bowl'
          ? 'now'
          : comes
            ? 'next'
            : undefined,
      pick:
        own < 0 || (plays && useTurnStore.getState().wanted === undefined)
          ? undefined
          : {
              does: bats ? 'bats' : 'bowls',
              who: bats ? r.bat : r.bowl,
              size,
              open: !undecided || (this.phase === 'ready' && !this.locked),
              order: {
                team: own === 1 ? 1 : 0,
                role: bats ? 'bat' : 'bowl',
                from: log.length,
                n: turn(size, now(m).balls, this.rules),
              },
            },
    };
  }

  override dispose() {
    this.hidden.end();
    this.shouts.dispose();
    useCricketField.setState(useCricketField.getInitialState(), true);
    this.labels.dispose();
    this.ringOfBall.material.dispose();
    super.dispose();
  }
}

export const startCricket = (ctx: SharedContext): Session =>
  new SharedCricket(ctx);
