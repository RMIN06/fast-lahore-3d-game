import { Vector3 } from 'three';
import { z } from 'zod';
import { showKeysOf } from '../../minigames/futsal/card';
import { VIEWS } from '../../minigames/futsal/control';
import type { Side, View } from '../../minigames/futsal/control';
import type { FutsalEvent as Told } from '../../minigames/futsal/events';
import {
  FutsalMatch,
  KEEPER_COLORS,
  TEAM_COLORS,
  savedView,
} from '../../minigames/futsal/match';
import type { Man } from '../../minigames/futsal/match';
import { LONG_AGO } from '../../minigames/futsal/angles';
import { KICKS, TOP } from '../../minigames/futsal/plays';
import type { Restart, Team } from '../../minigames/futsal/rules';
import { HALVES, LEVELS } from '../../minigames/futsal/saved';
import { SKILLS } from '../../minigames/futsal/think';
import type { Motion } from '../../minigames/sports/athlete';
import { STEP } from '../../minigames/sports/flight';
import { carry } from '../../minigames/sports/keeping';
import { CATCH, PICK_UP, SAVE_LOW, THROW } from '../../minigames/sports/motion';
import { CLAP } from '../../minigames/sports/motion-cricket';
import * as F from '../../minigames/sports/motion-futsal';
import { clamp } from '../../minigames/sports/stage';
import type { Key } from '../../minigames/sports/tv';
import type { MiniGameHud, Session } from '../../minigames/types';
import type { SoundId, SoundOptions } from '../../systems/audio-events';
import { aimWithMouse } from '../../state/mouse-lock';
import { keepsKey } from '../../ui/arrow-focus';
import { DEFAULT_AVATAR } from '../../systems/save';
import type { Avatar } from '../../systems/save';
import type { SharedContext } from '../contract';
import { Hiding } from '../scene/hidden';
import { useSideStore } from '../side';
import { Calls } from './calls';
import type { Call } from './calls';
import { CLICK, MouseAsk } from './futsal-mouse';
import { Line, SPRINT, Track, ahead, newMark, stride } from './futsal-smooth';
import type { Mark } from './futsal-smooth';
import {
  KINDS,
  MOST_TOLD,
  PER_SECOND,
  PHASES,
  canReach,
  drivers,
  futsalEvent,
  packed,
  sizeOf,
  turned,
  unpacked,
  whole,
} from './futsal-wire';
import type { FutsalEvent, FutsalState, WireTold } from './futsal-wire';
import { Names } from './names';

// One futsal match for everybody: the match of the game for one, with a friend
// in every man. The leading computer (the host, or the next friend while
// nothing is heard of him) plays the real match and tells the others twelve
// times a second how it stands. They move their own man at once and say where
// he is; everything else is drawn a little in the past, between two messages
// that are both there (futsal-smooth.ts), so that nobody jumps. Everybody always
// knows enough to go on alone when the leading one is gone. Who only watches
// hears the same messages, plays nobody and sends nothing. The walk in, the joy after a goal and the slow
// repeat are played on every computer by itself.

/** So long the others may take to load the game; then it begins without them (s). */
const WAIT = 12;
/** Nothing heard for so long: the computer moves his man, or somebody else leads. */
const SILENT = 3;
const LEADERLESS = 4;
/** More messages than a host without a line can have counted alone. */
const NAMED = 20_000;
/** After your kick the ball you see is right until the leader can have heard of it. */
const OWN_KICK = 0.45;
/** A friend's kick that cannot be played at once is tried for so long (s). */
const OWED = 0.3;
type FriendKick = Extract<FutsalEvent, { k: 'shot' | 'pass' | 'tackle' }>;
/** How softly a man comes ahead of what was told, and back (1/s). */
const SOFT_LEAD = 9;
/** Farther off than this is another place, not a small mistake (m). */
const JUMP = 3;
/** A mistake up to here is made good by gliding while the game goes on (m). */
const GLIDES = 9;
/** A friend asks for the ball for so long, as the game for one has it (s). */
const CALL = 1.5;
/** His foot may be this much farther off: what he sees is a little old (m). */
const LATE = 0.5;
/** Two friends do not stand nearer to each other (m), as the men of the game for one. */
const BODY = 0.6;
/** A friend in goal catches only so near to it (m). */
const BOX = 5;

/** From how a match stood when a friend came in (again.ts). */
const keptSchema = z.object({
  score: z.tuple([z.number().int().min(0), z.number().int().min(0)]),
  half: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  clock: z.number().min(0).max(600),
  kickoff: z.union([z.literal(0), z.literal(1)]),
});
/** No shot was seen: so long before the line the replay begins with the foot (s). */
const NO_SHOT = 0.8;
/** The ball crosses the line on this screen at most so long before the news of it (s). */
const CROSSED = 1.2;

/** All that a body does here. The number is what travels; 0 is none. */
const NAMED_MOTIONS: readonly (readonly [string, Motion])[] = [
  ...Object.entries({ ...F, PICK_UP, CATCH, SAVE_LOW, THROW, CLAP }),
]
  .filter((e): e is [string, Motion & (typeof e)[1]] => 'contact' in e[1])
  .sort(([a], [b]) => (a < b ? -1 : 1));
const MOTIONS = [undefined, ...NAMED_MOTIONS.map(([, m]) => m)];
/** Tricks and tackles with the left foot. */
const LEFT = new Set(
  NAMED_MOTIONS.flatMap(([n, m]) => (n.endsWith('_L') ? m : [])),
);
const FEINTS = new Set<Motion | undefined>([
  F.STEP_OVER,
  F.STEP_OVER_L,
  F.BODY_FEINT,
  F.BODY_FEINT_L,
]);
/** What your own man does he does at once: nobody has to tell him. */
const OWN = new Set<Motion | undefined>([
  ...Object.values(KICKS).flat(),
  F.TACKLE,
  F.TACKLE_L,
  F.SLIDE,
  F.SLIDE_L,
  ...FEINTS,
  F.TOUCH_INSIDE,
  F.TOUCH_INSIDE_L,
  F.TOUCH_OUTSIDE,
  F.TOUCH_OUTSIDE_L,
  F.TOUCH_AHEAD,
  F.TOUCH_AHEAD_L,
  F.SOLE_ROLL,
]);
const SAVES = new Set<Motion | undefined>([
  CATCH,
  SAVE_LOW,
  F.SAVE_HIGH_L,
  F.SAVE_HIGH_R,
  F.SAVE_LOW_L,
  F.SAVE_LOW_R,
  F.SPREAD,
  F.PUNCH,
  F.CHEST_CATCH,
]);
const isSave = (m: Motion | undefined) => SAVES.has(m);
const SOUNDS: readonly (readonly [SoundId, SoundOptions])[] = [
  ['ball-kick', {}],
  ['ball-bounce', { ball: 'futsal', surface: 'turf' }],
  ['ball-bounce', { ball: 'futsal', surface: 'wood' }],
  ['ball-catch', {}],
  ['whistle', {}],
  ['whistle-long', {}],
  ['applause', {}],
  ['goal-post', {}],
  ['goal-net', {}],
  ['swing', {}],
];
/** You hear your own touches at once, and not again when the leader tells of them. */
const isTouch = (id: SoundId) => id === 'ball-kick' || id === 'ball-bounce';

const WAITING = 'Waiting for your friends…';
const NO_KEYS: readonly Key[] = [];

/** The rows of the start screen that everybody may change during the match. */
const OWN_ROWS = ['view', 'voice', 'style'] as const;
const CAMERA_KEY: Key = { key: 'V', text: 'Camera' };

/** From so near the ball may be yours soon: it is drawn as it is now, not in the past (m). */
const NEAR = 7;
/** The clock of the ball goes so much faster or slower meanwhile, and at most so far ahead (s). */
const WARP = 0.4;
const MOST_AHEAD = 0.6;
/**
 * What is left of a mistake of the ball disappears so quickly (1/s), at most with
 * so many metres a second; a bigger one is no mistake but another place (m).
 */
const SOFT = 8;
const SOFT_MOST = 12;
const PUT = 5;
/** Only along the ground: a ball that was high in the air is seen to come down. */
const elsewhere = (mistake: Vector3) => Math.hypot(mistake.x, mistake.z) > PUT;
/** A dive ends beside the place where it began. Not at the same moment on every computer (s). */
const RISING = 0.35;
const RISEN = 0.45;

const p = new Vector3(),
  q = new Vector3();
const step = { x: 0, z: 0 };

/** Friends as they look, in the colours of their team. */
const cast = (ctx: SharedContext) => {
  const { teams } = ctx.match;
  const size = sizeOf(ctx.match);
  return (id: string): Avatar | undefined => {
    // The game for one calls its striker so.
    const striker = id === 'futsal-you';
    const [, team = 0, i = 0] = striker
      ? [0, 0, size - 1]
      : id.split('-').map(Number);
    // The referee is nobody's friend.
    if (Number.isNaN(team)) return undefined;
    const member = teams[team as Team][size - 1 - i];
    const look = member && ctx.lookOf(member);
    if (!look && !striker) return undefined;
    const shirts = i === 0 ? KEEPER_COLORS : TEAM_COLORS;
    return {
      ...(look ?? DEFAULT_AVATAR),
      // The sports draw any colour; only the wardrobe knows six.
      outfitColor: shirts[team as Team] as string as Avatar['outfitColor'],
    };
  };
};

export class SharedFutsal extends FutsalMatch {
  /** Kick-offs, and messages about the match so far. */
  private c = 0;
  private n = 0;
  private time = 0;
  private due = 0;
  private started = false;
  private entered = false;
  private leading = false;
  /** Who moves which man. */
  private crew: (string | undefined)[];
  private friendsHere: ReadonlySet<string | undefined>;
  private teams: unknown;
  /** The host as this computer knows him. */
  private host: string;
  /** Where every man is on the screen just now, as his computer told it. */
  private readonly places: Mark[];
  private readonly tracks: Track[];
  /** So far each man is drawn ahead of what was told (m). */
  private readonly leads: { x: number; z: number }[];
  /** Until when each of them gets up from a dive. */
  private readonly rose: number[] = [];
  /** Places and speeds before the bodies are pushed apart. */
  private readonly stood = new Float64Array(40);
  private readonly lines = new Map<string, Line>();
  /** States of the leader whose moment has not come on the screen yet. */
  private readonly news: { e: FutsalState; line: Line }[] = [];
  /** The motions of the leader that have been played: which, and when it began. */
  private readonly acted: { motion: number; began: number }[];
  private readonly ballTrack = new Track();
  private readonly ballMark = newMark();
  /** The ball is so far ahead of the men (s); how it was drawn last, and from what. */
  private ahead = 0;
  private drawn: 'own' | 'known' | 'guessed' = 'own';
  private guess: Mark | undefined;
  /** This computer has heard how the match stands. */
  private knows = false;
  /** What was chosen last in the own rows. */
  private readonly picked: Partial<Record<string, number>> = {};
  /** Until when each man asks for the ball. */
  private readonly asked: number[] = [];
  private readonly heard = new Map<string, number>();
  private readonly noises: [number, number][] = [];
  /** What has happened since the last message. */
  private readonly words: WireTold[] = [];
  /** Who has just fallen for your trick; -1: nobody. */
  private fooled = -1;
  private mouse: MouseAsk | undefined;
  private readonly cards = new Map<readonly Key[], readonly Key[]>();
  /** So far the ball on the screen is from where it should be; soon it is there. */
  private readonly off = new Vector3();
  private ownUntil = 0;
  private readonly hidden: Hiding;
  /** Names over the friends in the colour of their team, and what they call. */
  private readonly labels: Names;
  private readonly calls: Calls<Man>;
  /** Named by their sign: the screen does not name them once more. */
  private readonly signed = new Set<string>();
  /** The match goes on from another one: nobody walks in. */
  private readonly goesOn: boolean = false;
  /** When the foot was at the ball, by number of the goal, as the leader says. */
  private readonly goalNews = new Map<
    number,
    { ago: number | null; far: number }
  >();
  /** Who does not want to see the replay to its end. */
  private readonly bored = new Set<string>();
  private readonly play: (
    id: SoundId,
    at: { x: number; y: number; z: number },
    options?: SoundOptions,
  ) => void;

  constructor(
    private readonly room: SharedContext,
    view: View = VIEWS[room.choice?.('view') ?? -1] ?? savedView(),
  ) {
    const time = room.choice?.('time') ?? (room.match.mode === 'quick' ? 0 : 1);
    const half = HALVES[time] ?? HALVES[1];
    const level = LEVELS[room.choice?.('level') ?? 1] ?? 'normal';
    super(
      {
        ...room,
        cast: cast(room),
        // Your body stays where it is while you look on.
        ...(room.watching
          ? { player: { ...room.player, teleport: () => {} } }
          : {}),
      },
      {
        size: sizeOf(room.match),
        half,
        level,
        view: room.watching ? 'side' : view,
        extra: half < 60 ? 30 : 120,
      },
    );
    this.teams = room.match.teams;
    this.host = room.match.host;
    this.crew = drivers(room.match);
    this.friendsHere = new Set(this.crew);
    this.places = this.men.map(() => newMark());
    this.tracks = this.men.map(() => new Track());
    this.leads = this.men.map(() => ({ x: 0, z: 0 }));
    this.acted = this.men.map(() => ({ motion: 0, began: 0 }));
    this.hidden = new Hiding(
      this.crew.flatMap((id) => (id && id !== room.you ? id : [])),
    );
    this.labels = new Names(this.stage.root, true);
    this.calls = new Calls('futsal', room.watching ? undefined : this.onCall);
    const tag = this.screen.tag.bind(this.screen);
    this.screen.tag = (which, name, ...where) =>
      tag(which, this.signed.has(name) ? '' : name, ...where);
    const { stage } = this;
    this.play = stage.sound.bind(stage);
    stage.sound = (id, at, options = {}) => {
      if (this.leading) {
        const i = SOUNDS.findIndex(
          ([s, o]) => s === id && o.surface === options.surface,
        );
        if (i >= 0 && this.noises.length < 8)
          this.noises.push([i, whole(options.strength ?? 1, 100)]);
      } else if (!(isTouch(id) && this.mine)) return;
      this.play(id, at, options);
    };
    this.you = this.men[Math.max(0, this.crew.indexOf(room.you))]!;
    for (const m of this.men) {
      const id = this.crew[m.n];
      m.id = {
        // For everybody his own team is the first one.
        team: m.team === this.our ? 0 : 1,
        name:
          m === this.you && !room.watching
            ? 'You'
            : id
              ? room.nameOf({ id })
              : m.id.you
                ? 'Asad'
                : m.id.name,
        you: m === this.you && !room.watching,
        keeper: m.keeper,
      };
      // Both teams are equally good.
      m.skill = SKILLS[level];
      m.hard = 1;
    }
    const kept = keptSchema.safeParse(room.kept).data;
    if (kept) {
      Object.assign(this.match, kept);
      this.goesOn = this.entered = true;
    }
    this.lineUp();
    this.c = 0;
    // Nothing is kicked before everybody is there.
    this.match.phase = 'goal';
    room.onEvent((id, event) => this.hear(id, event));
    for (const row of OWN_ROWS) this.picked[row] = room.choice?.(row);
    this.voices();
    this.see(this.mode);
    globalThis.document?.addEventListener('keydown', this.onKey);
    this.mouse = new MouseAsk(room);
  }

  // ------------------------------------------------- what everybody has alone

  /** V: the other camera, on this screen only. */
  private readonly onKey = (event: KeyboardEvent) => {
    if (event.code !== 'KeyV' || event.repeat || keepsKey(event)) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    this.otherCamera();
  };
  otherCamera() {
    if (this.done) return;
    const { room, tv } = this;
    const at = room.watching ? (tv.near ? 0 : 1) : 1 - VIEWS.indexOf(this.mode);
    this.pickView(at);
    if (!room.choice) return;
    this.picked.view = at;
    useSideStore.getState().chooseOwn('futsal', 'view', at);
  }
  /** Who looks on has no man to stand behind: he sees it from nearer. */
  private pickView(at: number) {
    if (this.room.watching) this.tv.near = at;
    else this.see(VIEWS[at] ?? 'side');
  }
  private see(mode: View) {
    const { room, you, referee, stage, screen } = this;
    const { who } = you;
    this.mode = mode;
    showKeysOf(mode, false);
    referee.line = this.side ? 1 : -1;
    // Only the view from behind aims with the middle of the picture.
    globalThis.document?.documentElement.classList.toggle(
      'playing-aimed',
      !this.side,
    );
    if (room.watching) return;
    aimWithMouse(room);
    // What was held down for the other camera is no shot in this one.
    this.charger.reset(room.input);
    this.power.reset(room.input);
    if (who.waiting) who.relax();
    screen.untag();
    screen.bar(undefined);
    const { x, y, z } = who.at;
    room.player.teleport([x, y, z]);
    // Before the first kick-off nobody has turned round yet.
    if (!this.started) return;
    const a = stage.a(x, z),
      b = stage.b(x, z);
    const yaw = stage.yawTo(a, b, this.dir(this.our) * this.half, 0);
    room.player.setYaw(yaw);
    this.newPicture(yaw);
  }
  /** The start screen can be changed during the match, too. */
  private heedRows() {
    const { room, picked } = this;
    if (!room.choice) return;
    let voices = false;
    for (const row of OWN_ROWS) {
      const at = room.choice(row);
      if (at === undefined || at === picked[row]) continue;
      picked[row] = at;
      if (row === 'view') this.pickView(at);
      else voices = true;
    }
    if (voices) this.voices();
  }
  private voices() {
    for (const { id, at } of this.booth.rows()) {
      const want = this.picked[id];
      if (want !== undefined && want !== at) this.booth.act(id, want);
    }
  }

  // ------------------------------------------------- calls, names, the replay

  /** Your own quick call: here at once, and to all the others. */
  private readonly onCall = (w: Call) => {
    if (this.done || this.intro || !this.room.send({ k: 'say', w })) return;
    this.calls.hear(this.you, w);
    this.callsOut(this.you, w);
    // "Pass!" is also what the men of the computer listen to.
    if (w !== 'ball' || this.owner === this.you) return;
    this.call = CALL;
    if (!this.leading)
      this.room.send({ k: 'call', c: this.c } satisfies FutsalEvent);
  };
  private callsOut(m: Man, w: Call) {
    const { who } = m;
    if (w !== 'well') return;
    this.play('applause', who.at, { strength: 0.3 });
    if (!who.busy && !m.kicking && this.owner !== m && this.holder !== m)
      who.play(CLAP);
  }
  private label() {
    const { labels, men, crew, room, calls, party, intro } = this;
    this.signed.clear();
    for (const m of men) {
      const id = crew[m.n];
      const own = m === this.you && !room.watching;
      const word = calls.of(m);
      const colours = m.keeper ? KEEPER_COLORS : TEAM_COLORS;
      labels.put(
        m.who.root,
        // You are marked already; what you call is seen by you as well.
        id && (!own || word) ? room.nameOf({ id }) : undefined,
        word,
        colours[m.team],
      );
      if (id && !own) this.signed.add(m.id.name);
    }
    labels.update(this.ctx.camera);
    // The entrance, the joy and the replay are pictures without words.
    labels.show(!party && !intro);
  }

  protected override get shares() {
    return true;
  }
  private get goalsSoFar() {
    const [a, b] = this.match.score;
    return a + b;
  }
  protected override rejoice(...what: Parameters<FutsalMatch['rejoice']>) {
    this.bored.clear();
    if (this.leading) {
      const [, by, , own] = what;
      const shot = by !== undefined && !own && this.shotAgo < LONG_AGO;
      const goal = {
        ago: shot ? Math.max(0, whole(this.shotAgo, 10)) : null,
        far: clamp(Math.round(this.shotFar * 10) / 10, 0, 60),
      };
      this.goalNews.set(this.goalsSoFar, goal);
      // Before the news of the goal itself.
      this.room.send({
        k: 'goal',
        n: Math.max(1, this.goalsSoFar),
        ...goal,
      } satisfies FutsalEvent);
    }
    super.rejoice(...what);
  }
  /**
   * The same replay for all: the leader tells how long before the line the foot
   * was at the ball, and every tape knows when the ball crossed its line. All see
   * the match equally long after him, so nobody has to wait for anybody.
   */
  protected override onceMore() {
    const n = this.goalsSoFar;
    const now = this.replay.now;
    return () => {
      const goal = this.goalNews.get(n);
      const line = this.crossed(now);
      const ago = goal?.ago ?? null;
      return this.showGoal({
        line,
        kick: line - (ago === null ? NO_SHOT : ago / 100),
        // The same picture everywhere.
        behind: n % 2 === 0,
        far: goal && ago !== null ? goal.far : undefined,
      });
    };
  }
  /** The moment of this tape at which the ball was over the line. */
  private crossed(now: number) {
    const { replay, stage, half } = this;
    const from = Math.max(replay.from, now - CROSSED);
    for (let t = from; t < replay.to; t += 1 / 60) {
      replay.thingAt(t, 0, q);
      if (Math.abs(stage.a(q.x, q.z)) > half) return t;
    }
    return Math.min(now, replay.to);
  }
  protected override celebrate(dt: number) {
    const { repeat, bored, room } = this;
    if (repeat?.wants && !this.watches && !bored.has(room.you)) {
      bored.add(room.you);
      room.send({
        k: 'skip',
        n: Math.max(1, this.goalsSoFar),
      } satisfies FutsalEvent);
    }
    // Everybody ends it when he hears of it, or when the leader plays again.
    if (repeat && bored.size && this.crew.every((id) => this.isBored(id)))
      repeat.finish();
    return super.celebrate(dt);
  }
  private isBored(id: string | undefined) {
    return !id || this.bored.has(id) || !this.there(id, SILENT);
  }
  private endParty() {
    this.party = undefined;
    this.repeat?.stop();
  }

  /** How it stands, for a friend who comes in (again.ts). */
  carriesOn(now: boolean): unknown {
    const { match, party, intro, started } = this;
    const { phase, restart, score, half, clock, kickoff } = match;
    if (!started || intro || phase === 'over' || this.done) return undefined;
    if (!now && (party || phase === 'play')) return undefined;
    const has = phase === 'play' ? this.last : restart?.team;
    return { score, half, clock, kickoff: has ?? kickoff } satisfies z.infer<
      typeof keptSchema
    >;
  }

  // ----------------------------------------------------------------- friends

  /** Heard of lately; `since` counts as heard while he may still be loading. */
  private there(id: string | undefined, silent: number, since = -Infinity) {
    const { you, present } = this.room;
    return (
      id !== undefined &&
      (id === you ||
        (present().has(id) &&
          this.time - (this.heard.get(id) ?? since) < silent))
    );
  }
  /** Whose match counts: the host's, or that of the first friend who is there. */
  private leader(but?: string): string {
    const { match, you } = this.room;
    // His first picture may take five seconds: he is loading, not away.
    const silent = this.time < WAIT ? WAIT : LEADERLESS;
    if (match.host !== but && this.there(match.host, silent, WAIT))
      return match.host;
    for (const id of this.crew)
      if (id !== but && this.there(id, LEADERLESS, WAIT)) return id!;
    return you;
  }
  /**
   * The server names another host when the first one has lost the line: from
   * then on the match of the new one is the newest, whatever the other counts.
   */
  private named() {
    const { match, you } = this.room;
    if (match.host === this.host) return;
    this.host = match.host;
    if (match.host === you) this.n += NAMED;
  }
  /** Marks the men who are moved by a friend at the moment. */
  private meet() {
    const { match } = this.room;
    if (match.teams !== this.teams) {
      this.teams = match.teams;
      this.crew = drivers(match);
      this.friendsHere = new Set(this.crew);
    }
    for (let i = 0; i < this.men.length; i += 1) {
      const m = this.men[i]!;
      m.you =
        (m === this.you && !this.watches) ||
        (this.leading && this.there(this.crew[i], SILENT));
    }
  }
  /** The ball is at your own feet: what you see of it is right. */
  private get mine() {
    return (
      !this.watches &&
      (this.time < this.ownUntil ||
        (this.owner === this.you && this.match.phase === 'play'))
    );
  }

  private hear(id: string, raw: unknown) {
    const i = this.crew.indexOf(id);
    const parsed = futsalEvent.safeParse(raw);
    if (!parsed.success || i < 0 || this.done) return;
    const e = parsed.data;
    this.named();
    if (e.k === 's') {
      if (e.m.length !== this.men.length) return;
      const { you } = this.room;
      const leader = this.leader();
      if (e.n <= this.n) {
        // Whoever was away and leads again has to hear how the match stands.
        if (
          e.n < this.n - PER_SECOND &&
          id === leader &&
          you === this.leader(id)
        )
          this.report();
        return;
      }
      this.heard.set(id, this.time);
      if (
        id === leader ||
        this.watches ||
        (leader === you && id === this.leader(you))
      )
        this.receiveState(e, id);
      return;
    }
    this.heard.set(id, this.time);
    if (e.k === 'goal') {
      if (id === this.leader()) this.goalNews.set(e.n, e);
      return;
    }
    if (e.k === 'skip') {
      if (e.n === this.goalsSoFar) this.bored.add(id);
      return;
    }
    if (e.k === 'say') {
      const m = this.men[i]!;
      this.calls.hear(m, e.w);
      this.callsOut(m, e.w);
      return;
    }
    // A place from before the last kick-off is of no use.
    if (!this.leading || e.c !== this.c) return;
    if (e.k !== 'me') {
      const m = this.men[i]!;
      if (e.k === 'call') this.asked[i] = this.time + CALL;
      else if (e.k === 'feint') this.friendFeints(m, e);
      else if (e.k === 'slide') this.friendSlides(m, e.yaw / 100);
      else this.friendKicks(m, e);
      return;
    }
    const { length, width } = this.stage.court;
    const [a, b, yaw, va, vb] = e.p;
    const long = length * 50 + 300,
      wide = width * 50 + 300;
    const line = this.lineOf(id, e.t);
    this.tracks[i]!.add(
      line,
      this.mark(
        e.t,
        e.c,
        clamp(a, -long, long),
        clamp(b, -wide, wide),
        va,
        vb,
        {
          yaw: yaw / 100,
        },
      ),
    );
  }

  /** The line of this friend, with a message he sent at `sent` (ms). */
  private lineOf(id: string, sent: number) {
    let line = this.lines.get(id);
    if (!line) this.lines.set(id, (line = new Line()));
    if (!line.hear(sent / 1000, this.time)) {
      // His clock began anew.
      for (const t of this.tracks) if (t.line === line) t.clear();
      if (this.ballTrack.line === line) this.ballTrack.clear();
    }
    return line;
  }
  private mark(
    sent: number,
    c: number,
    a: number,
    b: number,
    va: number,
    vb: number,
    more: Partial<Mark>,
  ): Mark {
    const { u, v } = this.stage.court;
    this.stage.p(a / 100, b / 100, 0, p);
    return newMark({
      at: sent / 1000,
      c,
      x: p.x,
      z: p.z,
      vx: (u[0] * va + v[0] * vb) / 100,
      vz: (u[1] * va + v[1] * vb) / 100,
      ...more,
    });
  }

  /**
   * News of the leader. The places are written down at once; the rest counts
   * when its moment comes on the screen, so that a whistle, a goal and a kick
   * fit to what is seen.
   */
  private receiveState(e: FutsalState, id: string) {
    const line = this.lineOf(id, e.t);
    // Whoever leads again is ahead of what is still on its way to him. Not who
    // led meanwhile: he would not hear the next second of the leader.
    const again = this.leading && this.leader() === this.room.you;
    this.n = e.n + (again ? PER_SECOND : 0);
    e.m.forEach(([a, b, yaw, va, vb, motion, t, on], i) =>
      this.tracks[i]!.add(
        line,
        this.mark(e.t, e.c, a, b, va, vb, {
          yaw: yaw / 100,
          motion,
          t: t / 100,
          on: on === 1,
        }),
      ),
    );
    const [a, b, h, va, vb, vh, wx, wy, wz] = e.b;
    this.ballTrack.add(
      line,
      this.mark(e.t, e.c, a, b, va, vb, {
        y: this.stage.court.y + h / 100,
        vy: vh / 100,
        wx,
        wy,
        wz,
        on: e.h[0] === 1,
      }),
    );
    this.news.push({ e, line });
    // What you wait for yourself comes at once: the ball, your kick-in, the start.
    const { n } = this.you;
    const you =
      !this.watches &&
      ((e.h[2] === n && this.owner !== this.you) ||
        (e.h[3] === n && this.holder !== this.you) ||
        (e.r?.[6] === n && e.r[4] === 1 && !this.match.restart?.ready));
    if (this.leading || !this.knows || you) this.catchUp(true);
  }
  private catchUp(all = false) {
    const { news } = this;
    while (news.length) {
      const { e, line } = news[0]!;
      if (!all && e.t / 1000 > line.at) return;
      news.shift();
      this.learn(e);
    }
  }

  /**
   * A kick of a friend that could not be played yet: on this computer he, or
   * the ball, is a little behind what he sees. It is tried again for a moment.
   */
  private readonly owed = new Map<Man, { e: FriendKick; until: number }>();
  private friendKicks(m: Man, e: FriendKick) {
    this.owed.delete(m);
    if (!this.friendKick(m, e) && e.k !== 'tackle')
      this.owed.set(m, { e, until: this.time + OWED });
  }
  private kicksOwed() {
    for (const [m, { e, until }] of this.owed)
      if (this.time > until || e.c !== this.c || this.friendKick(m, e))
        this.owed.delete(m);
  }

  /** His foot was there before his word: the ball comes back to it. */
  private friendKick(m: Man, e: FriendKick): boolean {
    const { ball, stage, match } = this;
    const { y } = stage.court;
    const far = this.distance(m);
    const { vx, vz } = m.who;
    if (
      !this.started ||
      this.holder ||
      this.carried ||
      m.kicking ||
      m.slide >= 0 ||
      ball.y - y > TOP ||
      !canReach(far, Math.max(ball.speed, Math.hypot(vx, vz)))
    )
      return false;
    if (e.k === 'tackle') {
      if (match.phase === 'play' && m.cool <= 0 && this.owner !== m)
        this.swing(m, 'inside', 'tackle', 0.05, ball.x, ball.y, ball.z, 0);
      return true;
    }
    const r = match.phase === 'restart' ? match.restart : undefined;
    const may = r
      ? r.ready && r.team === m.team && !this.kicks(m.team)
      : match.phase === 'play';
    if (!may || m.cool > 0.6) return false;
    const [a, b, h] = e.to;
    stage.p(a / 100, b / 100, Math.max(ball.spec.radius, h / 100), p);
    const { x, y: up, z } = p;
    if (far > 1.1) this.toFoot(m, x, z);
    if (e.k === 'pass') this.mate = this.mateBy(m, x, z);
    this.swing(m, e.how, e.k, 0.05, x, up, z, e.v / 100);
    if (e.k === 'shot')
      this.tell({
        type: 'shot',
        by: m.id,
        how: e.how,
        metres: this.toGoal(m),
        verdict: e.verdict,
      });
    return true;
  }
  private friendFeints(m: Man, e: Extract<FutsalEvent, { k: 'feint' }>) {
    const motion = MOTIONS[e.how];
    if (!motion || !FEINTS.has(motion) || this.owner !== m || m.kicking) return;
    m.who.play(motion);
    const foe = this.men[e.past];
    const falls =
      foe &&
      foe.team !== m.team &&
      this.distance(foe, m.who.at.x, m.who.at.z) < 5;
    if (falls) this.beaten(foe, !LEFT.has(motion));
    // Far from everybody it is not worth a word.
    if (
      this.men.some(
        (o) =>
          o.team !== m.team && this.distance(o, m.who.at.x, m.who.at.z) < 3.4,
      )
    )
      this.tell({ type: 'feint', by: m.id, past: falls ? foe.id : undefined });
  }
  private friendSlides(m: Man, yaw: number) {
    if (this.match.phase !== 'play' || m.slide >= 0 || m.keeper) return;
    this.slideIn(m, Math.sin(yaw), Math.cos(yaw));
  }

  /** The ball lies in front of his foot, on the way to (x, z); it is seen to roll there. */
  private toFoot({ who: { at } }: Man, x: number, z: number) {
    const { ball, off, stage } = this;
    const dx = x - at.x,
      dz = z - at.z,
      d = Math.hypot(dx, dz) || 1;
    off.add(q.set(ball.x, ball.y, ball.z));
    this.setBall(
      at.x + (dx / d) * 0.42,
      stage.court.y + ball.spec.radius,
      at.z + (dz / d) * 0.42,
    );
    off.sub(q.set(ball.x, ball.y, ball.z));
  }

  // ------------------------------------------------------------------- state

  /** A speed in the directions of the court. */
  private alongOf(x: number, z: number) {
    const { u } = this.stage.court;
    return x * u[0] + z * u[1];
  }
  private acrossOf(x: number, z: number) {
    const { v } = this.stage.court;
    return x * v[0] + z * v[1];
  }
  private placeOf({ who: { at, yaw, vx, vz } }: Man) {
    const { stage } = this;
    return [
      whole(stage.a(at.x, at.z), 6000),
      whole(stage.b(at.x, at.z), 6000),
      whole(turned(yaw), 700),
      whole(this.alongOf(vx, vz), 1500),
      whole(this.acrossOf(vx, vz), 1500),
    ] as const;
  }

  private report() {
    const { match, ball, stage, pitch, men } = this;
    const who = (m: Man | undefined) => m?.n ?? -1;
    const r = match.phase === 'restart' ? match.restart : undefined;
    const spin = (w: number) => Math.round(clamp(w, -999, 999)) || 0;
    const sent = this.room.send({
      k: 's',
      n: this.n + 1,
      t: Math.round(this.time * 1000),
      c: this.c,
      g: [
        ...match.score,
        match.half,
        whole(match.clock, 60_000),
        Math.max(0, whole(match.pause, 1000)),
        PHASES.indexOf(match.phase),
        match.kickoff,
        match.ends > 0 ? 1 : 0,
        this.started ? (this.intro ? 1 : 2) : 0,
      ],
      b: [
        whole(stage.a(ball.x, ball.z), 6000),
        whole(stage.b(ball.x, ball.z), 6000),
        whole(ball.y - stage.court.y, 6000),
        whole(this.alongOf(ball.vx, ball.vz), 4000),
        whole(this.acrossOf(ball.vx, ball.vz), 4000),
        whole(ball.vy, 4000),
        spin(ball.wx),
        spin(ball.wy),
        spin(ball.wz),
      ],
      h: [
        ball.rolling ? 1 : 0,
        pitch.inside,
        who(this.owner),
        who(this.holder),
        who(this.kicker),
        this.last,
        this.carried ? 1 : 0,
        this.homing ? 1 : 0,
      ],
      r: r
        ? [
            KINDS.indexOf(r.kind),
            r.team,
            whole(r.a, 6000),
            whole(r.b, 6000),
            r.ready ? 1 : 0,
            whole(r.left, 1000),
            who(this.taker),
          ]
        : null,
      m: men.map((m) => [
        ...this.placeOf(m),
        // A leg that only waits is his own affair.
        m.who.waiting ? 0 : Math.max(0, MOTIONS.indexOf(m.who.motion)),
        m.who.motion ? whole(m.who.t, 1000) : 0,
        m.who.aiming ? 1 : 0,
      ]),
      s: this.noises.splice(0),
      e: this.words.splice(0),
    } satisfies FutsalState);
    // What nobody has heard of does not count: the others play on meanwhile.
    if (sent) this.n += 1;
  }

  /** The match as the leader has it. */
  private learn(e: FutsalState) {
    const { match, men } = this;
    const [a, b, half, clock, pause, phase, kickoff, far, begun] = e.g;
    const { phase: was, restart: old, score: before } = match;
    // Of what those hear who only watch, something may get lost: a goal not.
    const missed =
      this.watches && this.knows && a + b > before[0] + before[1]
        ? a > before[0]
          ? 0
          : 1
        : undefined;
    this.knows = true;
    match.score = [a, b];
    match.half = half as 1 | 2 | 3;
    match.ends = far ? 1 : -1;
    match.clock = clock / 100;
    match.pause = pause / 100;
    match.kickoff = kickoff as Team;
    this.started = begun > 0;
    if (begun === 1 && !this.entered) this.comeIn();
    if (begun === 2 && this.intro) {
      this.intro = false;
      this.shown.visible = true;
      this.lift = true;
    }
    if (e.c !== this.c) {
      // Everybody is put to his place, and that counts one more.
      this.c = e.c - 1;
      this.lineUp();
    }
    const now = PHASES[phase]!;
    // You have just taken the kick-in, and the leader does not know yet.
    if (!(this.time < this.ownUntil && was === 'play' && now === 'restart')) {
      match.phase = now;
      match.restart = this.learnRestart(e.r);
    }
    if (this.leading)
      // You were away and lead again: from where the others have got to.
      men.forEach(({ who }, i) => {
        const mark = this.tracks[i]!.newest;
        if (!mark || (men[i] === this.you && !this.watches)) return;
        who.at.x = mark.x;
        who.at.z = mark.z;
      });
    if (!this.party) this.learnBall(e);
    const [, , owner, holder, kicker, last] = e.h;
    this.owner = men[owner];
    // You have just kicked it, and the leader does not know yet.
    if (this.time < this.ownUntil && this.owner === this.you)
      this.owner = undefined;
    this.holder = men[holder];
    this.kicker = men[kicker];
    this.last = last as Team;
    this.leading = false;
    // The others play again: no more joy and no slow repeat.
    if (this.party && (now === 'play' || now === 'restart')) {
      this.endParty();
      this.shown.visible = true;
      this.lift = true;
      this.screen.again(false);
    }
    const r = match.restart;
    if (
      r &&
      r.kind !== 'kickoff' &&
      (was !== 'restart' || old?.kind !== r.kind || old.team !== r.team)
    )
      this.awarded(r.kind, r.team);
    if (was !== now && now === 'halftime')
      this.ended(half === 3 ? 'extra' : 'halftime');
    if (was !== now && now === 'over') this.ended(now);
    for (const w of e.e) this.heed(w);
    if (missed !== undefined && !e.e.some((w) => w.type === 'goal'))
      this.heed({
        type: 'goal',
        team: missed,
        ...(men[kicker]?.team === missed ? { by: kicker } : {}),
        own: false,
        score: [a, b],
      });
    for (const [i, loud] of e.s) {
      const sound = SOUNDS[i];
      if (sound && !(isTouch(sound[0]) && this.mine))
        this.play(sound[0], this.ball, { ...sound[1], strength: loud / 100 });
    }
  }

  private learnRestart(r: FutsalState['r']): Restart | undefined {
    this.taker = r ? this.men[r[6]] : undefined;
    if (!r) return undefined;
    const [kind, team, a, b, ready, left] = r;
    return {
      kind: KINDS[kind]!,
      team: team as Team,
      a: a / 100,
      b: b / 100,
      ready: ready === 1,
      left: left / 100,
    };
  }

  /** Plays what the leader says that this man does, from the moment it began. */
  private acts(m: Man, mark: Mark) {
    const { who } = m;
    const motion = MOTIONS[mark.motion];
    if (!motion) return;
    if (
      m === this.you &&
      !this.watches &&
      (m.kicking || m.slide >= 0 || who.waiting || OWN.has(motion))
    )
      return;
    const began = mark.at - mark.t,
      done = this.acted[m.n]!;
    // Once is enough, also when it was over here a little sooner.
    if (done.motion === mark.motion && Math.abs(done.began - began) < 0.35)
      return;
    done.motion = mark.motion;
    done.began = began;
    if (mark.t + 0.15 > motion.seconds) return;
    if (who.motion === motion && Math.abs(who.t - mark.t) < 0.3) return;
    who.play(motion, mark.t);
    who.aiming = mark.on;
  }

  // ----------------------------------------------------------- what is told

  /**
   * Everything worth a word: the leader's match tells it to everybody. Your own
   * shot and trick get their word at once.
   */
  protected override tell(e: Told) {
    // The game for one tells of its first kick-off before this class is ready.
    if (!this.words) return;
    const { c, men, you, room } = this;
    if (this.leading) {
      const w = packed(
        e,
        men.map((m) => m.id),
      );
      if (this.words.length < MOST_TOLD) this.words.push(w);
      return this.heed(w);
    }
    if ((e.type !== 'shot' && e.type !== 'feint') || e.by !== you.id) return;
    super.tell(e);
    if (e.type === 'feint') {
      this.fooled = men.findIndex((m) => m.id === e.past);
      return;
    }
    const { x, y, z, speed } = you.kick;
    room.send({
      k: 'shot',
      c,
      to: this.markOf(x, y, z),
      v: clamp(whole(speed, 2000), 300, 2000),
      how: e.how,
      verdict: e.verdict,
    } satisfies FutsalEvent);
  }
  private markOf(x: number, y: number, z: number): [number, number, number] {
    const { stage } = this;
    return [
      whole(stage.a(x, z), 6000),
      whole(stage.b(x, z), 6000),
      Math.max(0, whole(y - stage.court.y, 700)),
    ];
  }
  /** On the leading computer and on all the others. */
  private heed(w: WireTold) {
    const { men, you, leading } = this;
    // You had your word already.
    if (!leading && (w.type === 'shot' || w.type === 'feint') && w.by === you.n)
      return;
    const e = unpacked(
      w,
      men.map((m) => m.id),
      this.our,
    );
    if (!e) return;
    super.tell(e);
    if (leading || w.type !== 'goal') return;
    const by = w.by === undefined ? undefined : men[w.by],
      pass = w.pass === undefined ? undefined : men[w.pass];
    this.rejoice(w.team as Team, by, pass, w.own ? this.kicker : undefined);
  }

  private learnBall(e: FutsalState) {
    const { ball, pitch } = this;
    const [rolling, inside, , , , , carried, homing] = e.h;
    this.carried = carried === 1;
    this.homing = homing === 1;
    if (!this.mine) {
      pitch.inside = inside as -1 | 0 | 1;
      return;
    }
    // In the hands of a keeper it is where he stands on this screen (`caught`).
    const by = this.men[e.h[3]] ?? (this.carried ? this.taker : undefined);
    if (by && by === this.inHand) return;
    // Your own ball is right, as long as the leader does not have it elsewhere.
    const m = this.ballTrack.newest;
    if (!m || Math.hypot(m.x - ball.x, m.y - ball.y, m.z - ball.z) < JUMP)
      return;
    this.off.add(q.set(ball.x - m.x, ball.y - m.y, ball.z - m.z));
    if (elsewhere(q)) this.off.set(0, 0, 0);
    this.putBall(m);
    ball.rolling = rolling === 1;
  }
  private putBall(m: Mark) {
    const { ball, pitch } = this;
    const { inside } = pitch;
    ball.place(m.x, m.y, m.z);
    ball.launch(m.vx, m.vy, m.vz, m.wx, m.wy, m.wz);
    ball.rolling = m.on;
    pitch.placed(ball);
    pitch.inside = inside;
  }

  /**
   * The ball of the leader. At somebody's feet it is as old as the men are on
   * this screen. A free ball that you may get runs ahead to where it is now, but
   * its clock only goes a little faster meanwhile: it never jumps.
   */
  private rolls(dt: number) {
    const { ball, off, ballTrack, ballMark: m, you } = this;
    const { line } = ballTrack;
    if (this.mine || !line || Number.isNaN(line.at)) {
      this.drawn = 'own';
      return this.roll(dt);
    }
    const x = ball.x + ball.vx * dt,
      y = ball.y,
      z = ball.z + ball.vz * dt;
    if (this.drawn === 'own') this.ahead = this.aheadBy(line);
    const free =
      !this.owner && !this.holder && !this.carried && !this.match.restart;
    const want =
      free && !this.watches && this.distance(you) < NEAR ? line.behind : 0;
    const most = WARP * dt;
    this.ahead += clamp(want - this.ahead, -most, most);
    const late = ballTrack.at(m, line.at + this.ahead);
    if (late < 0) return this.roll(dt);
    if (late === 0) {
      this.putBall(m);
      q.set(x - m.x, y - m.y, z - m.z);
      // Also when the leader has laid it before the foot of a friend who kicked it.
      if (this.drawn !== 'known' || q.lengthSq() > 0.36) off.add(q);
      this.drawn = 'known';
    } else {
      const from = ballTrack.newest!;
      if (this.drawn === 'guessed' && this.guess === from) return this.roll(dt);
      this.putBall(from);
      if (!this.holder && !this.carried && !this.match.restart?.ready)
        this.runOn(Math.min(late, MOST_AHEAD));
      off.add(q.set(x - ball.x, y - ball.y, z - ball.z));
      this.drawn = 'guessed';
      this.guess = from;
    }
    // Each mistake for itself: some small ones together are no other place. In the
    // middle of play nobody lays it elsewhere: there a ball you had only here glides.
    const playing = this.match.phase === 'play' && !this.match.restart;
    if (elsewhere(q) && !(playing && q.lengthSq() < GLIDES * GLIDES))
      off.set(0, 0, 0);
  }
  /** So much later, without a sound. */
  private runOn(time: number) {
    const { ball, pitch } = this;
    const { onGround } = ball;
    ball.onGround = undefined;
    for (let left = time; left >= STEP; left -= STEP) {
      ball.step(STEP);
      if (pitch.inside === 0) pitch.fence(ball);
    }
    ball.onGround = onGround;
  }
  /** Your kick was here before it was at the leader's: the ball is ahead of his. */
  private aheadBy(line: Line) {
    const { ball } = this;
    const m = this.ballTrack.newest;
    const v = m ? m.vx * m.vx + m.vz * m.vz : 0;
    if (!m || v < 4) return 0;
    const t = ((ball.x - m.x) * m.vx + (ball.z - m.z) * m.vz) / v;
    return clamp(m.at + t - line.at, 0, MOST_AHEAD);
  }

  // ------------------------------------------------------------------- match

  /** Everybody sees the same ends all the time: from the side nobody changes. */
  protected override fixEnds() {
    this.match.ends = -1;
    this.referee.line = this.side ? 1 : -1;
  }
  /** At the other side line the camera of the second team stood in a tree. */
  protected override get line(): Side {
    return -1;
  }
  /** The time of the others goes on. */
  protected override get stops() {
    return false;
  }
  /** Your man stands where you left him: only keys and the referee move him. */
  protected override get guides() {
    return false;
  }
  protected override get lifts() {
    return 1;
  }
  protected override starter(team: Team) {
    return this.men[((team + 1) * this.men.length) / 2 - 1]!;
  }

  protected override lineUp() {
    // A button from the time of the joy is still down: letting it go is no shot.
    if (this.party) this.lift = true;
    this.endParty();
    // Only your own man takes you with him to his place.
    for (const m of this.men) m.you = m === this.you;
    super.lineUp();
    // The game for one has its first kick-off before this class is ready.
    if (!this.places) return;
    this.c += 1;
    this.off.set(0, 0, 0);
    this.ownUntil = this.ahead = 0;
    this.drawn = 'known';
    this.ballTrack.keep(this.c);
    this.men.forEach(({ who: { at, yaw } }, i) => {
      this.tracks[i]!.keep(this.c);
      const { x, z } = at;
      Object.assign(this.places[i]!, { x, z, yaw, vx: 0, vz: 0, motion: 0 });
      this.leads[i]!.x = this.leads[i]!.z = 0;
    });
  }

  protected override calling(m: Man) {
    if (m === this.you) return this.call > 0;
    return m.you && (this.asked[m.n] ?? 0) > this.time;
  }

  /** Whoever asks for the ball counts, not every friend of his team. */
  protected override sense() {
    super.sense();
    for (const m of this.men) {
      let others = false;
      for (const o of this.men)
        if (o !== m && o.team === m.team && this.calling(o)) others = true;
      this.bodies[m.n]!.you = m.you && (!others || this.calling(m));
    }
  }

  /** Every friend is his man, with his own face: nobody changes. */
  protected override change() {}
  protected override become() {}
  protected override choose() {}
  protected override follow() {}
  /** Nobody is left alone with the ball for longer than somebody else. */
  protected override spared() {
    return false;
  }
  /** A friend who does not go for the ball: then the computer's man goes. */
  protected override idles(m: Man) {
    if (m === this.you) return super.idles(m);
    const { at, vx, vz } = m.who;
    const dx = this.ball.x - at.x,
      dz = this.ball.z - at.z,
      d = Math.hypot(dx, dz) || 1;
    return d > 1.4 && (vx * dx + vz * dz) / d < 1.2;
  }
  protected override manly(m: Man) {
    const id = this.crew[m.n];
    return !id || this.room.lookOf({ id })?.body !== 'female';
  }

  /** Only the leader is the referee. */
  protected override award(...what: Parameters<FutsalMatch['award']>) {
    if (!this.leading) return;
    super.award(...what);
    const [kind, team, a, b] = what;
    if (kind === 'clearance') return;
    // The friend who is nearest to the place takes it, when there is one.
    this.stage.p(a, b, 0, p);
    let least = Infinity;
    for (const m of this.men) {
      if (!m.you || m.team !== team || m.keeper) continue;
      const d = this.distance(m, p.x, p.z);
      if (d >= least) continue;
      least = d;
      this.taker = m;
    }
  }

  /** The game cannot lead another friend to the ball: it comes to the place. */
  protected override fetch(dt: number) {
    const { taker: m, stage, ball } = this;
    if (!m?.you || (m === this.you && this.side)) return super.fetch(dt);
    const r = this.match.restart!;
    if (r.kind === 'clearance') {
      this.since += dt;
      const home = this.inGoal(m);
      if (this.since < (home ? 0.9 : 3)) return;
      stage.p(-this.dir(m.team) * (this.half - 1.6), 0, ball.spec.radius, p);
      this.setBall(p.x, p.y, p.z);
      return this.ready();
    }
    if (m !== this.you) {
      stage.p(r.a, r.b, 0, p);
      if (this.since > 3 || this.distance(m, p.x, p.z) < 4) this.homing = true;
    }
    super.fetch(dt);
  }
  /** What another friend does with a ball that lies ready, only by going there. */
  private taking() {
    const { taker: m } = this;
    const r = this.match.restart;
    if (!m?.you || !r?.ready || this.holder) return;
    if (r.kind === 'clearance') {
      if (!this.inGoal(m)) return;
      this.holder = m;
      this.holding = 0.5;
      m.who.stand(F.KEEPER_HOLDS);
      return;
    }
    const { vx, vz } = m.who;
    if (r.kind !== 'kickoff' || m === this.you || this.distance(m) > 0.75)
      return;
    if (Math.hypot(vx, vz) < 1) return;
    this.live(m);
    m.cool = 0;
  }

  protected override swing(...what: Parameters<FutsalMatch['swing']>) {
    super.swing(...what);
    const [m, how, kind, soon, x, y, z, speed] = what;
    if (m !== this.you || this.leading) return;
    const { c, room } = this;
    if (kind === 'tackle') {
      room.send({ k: kind, c } satisfies FutsalEvent);
      return;
    }
    this.ownUntil = this.time + soon + OWN_KICK;
    // A shot goes out with its word (tell).
    if (kind === 'pass')
      room.send({
        k: kind,
        c,
        to: this.markOf(x, y, z),
        v: clamp(whole(speed, 1300), 300, 1300),
        how,
      } satisfies FutsalEvent);
  }
  protected override trick(dt: number, playing: boolean) {
    const { you, leading, room, c } = this;
    const { who } = you;
    this.fooled = -1;
    const was = who.motion,
      since = who.t;
    super.trick(dt, playing);
    if (leading || !who.motion || who.t !== 0) return;
    if (!FEINTS.has(who.motion) || (was === who.motion && since === 0)) return;
    room.send({
      k: 'feint',
      c,
      how: MOTIONS.indexOf(who.motion),
      past: this.fooled,
    } satisfies FutsalEvent);
  }
  protected override slideIn(m: Man, dx: number, dz: number) {
    super.slideIn(m, dx, dz);
    if (m !== this.you || this.leading) return;
    const yaw = whole(turned(m.who.yaw), 700);
    this.room.send({ k: 'slide', c: this.c, yaw } satisfies FutsalEvent);
  }
  protected override sliding(m: Man, dt: number) {
    // Whom and what it hits is for the leader to say.
    if (!this.leading) m.slid = true;
    super.sliding(m, dt);
  }

  protected override stab(m: Man, d = this.distance(m)) {
    // Whose ball it is now is for the leader to say.
    if (!this.leading) {
      m.cool = 0.35;
      return;
    }
    super.stab(m, m === this.you ? d : Math.max(0, d - this.lateBy(m)));
    if (this.owner === m && d > 1.1) this.toFoot(m, this.ball.x, this.ball.z);
  }

  /**
   * You step out of another friend's man. Half of the way is his, on his own
   * computer: so nobody is moved by somebody else's line.
   */
  private giveWay() {
    const { men, you, pitch } = this;
    const { player } = this.room;
    const [x, y, z] = player.feet();
    p.set(x, y, z);
    for (let i = 0; i < men.length; i += 1) {
      const m = men[i]!;
      if (m === you || !this.there(this.crew[i], SILENT)) continue;
      const dx = p.x - m.who.at.x,
        dz = p.z - m.who.at.z;
      const d = Math.hypot(dx, dz);
      // The last centimetres do not count: the player is not placed for ever.
      if (d > BODY - 0.03) continue;
      const way = (BODY - d) / 2;
      // On one spot each has a side of his own.
      p.x += d < 1e-3 ? (you.n < m.n ? -way : way) : (dx / d) * way;
      p.z += d < 1e-3 ? 0 : (dz / d) * way;
    }
    if (p.x === x && p.z === z) return;
    pitch.keepInside(p, 0.3);
    player.teleport([p.x, y, p.z]);
  }

  protected override controls(dt: number) {
    const { you, leading } = this;
    const { who } = you;
    // Seen from the side all bodies give way by themselves.
    if (!this.side) this.giveWay();
    const saves = leading
      ? you.keeper && this.guard(you, dt)
      : you.keeper && isSave(who.motion);
    const { yaw } = who;
    super.controls(dt);
    if (!leading && this.call === CALL)
      this.room.send({ k: 'call', c: this.c } satisfies FutsalEvent);
    if (!saves) return;
    // A save turns the body, not the mouse.
    who.yaw = yaw;
    if (!leading) who.face(dt, this.places[this.men.indexOf(you)]!.yaw, 13);
  }

  /** With J a friend in goal goes where a keeper belongs. */
  protected override help(dt: number) {
    const { you, ball, stage, half, owner } = this;
    if (!you.keeper) return super.help(dt);
    if (this.match.restart && this.taker === you) return;
    const g = -this.dir(you.team) * half;
    const a = stage.a(ball.x, ball.z),
      b = stage.b(ball.x, ball.z);
    const loose =
      !owner && ball.speed < 5 && Math.abs(g - a) < 3.6 && Math.abs(b) < 3;
    if (loose && this.match.phase === 'play')
      return this.toPlace(dt, ball.x, ball.z, 4.4);
    const k = 1.1 / Math.max(1.5, Math.hypot(g - a, b));
    stage.p(g + (a - g) * k, clamp(b * k, -1.15, 1.15), 0, p);
    this.toPlace(dt, p.x, p.z, 3.5);
  }

  /** The computer's keepers are always where they belong. */
  private inGoal(m: Man) {
    const { x, z } = m.who.at;
    const { pitch, stage } = this;
    return (
      !m.you ||
      (pitch.half + stage.a(x, z) * this.dir(m.team) < BOX &&
        Math.abs(stage.b(x, z)) < BOX)
    );
  }

  /**
   * A friend in goal walks himself; catching, diving and throwing out come by
   * themselves, as the computer's keepers do it. True while that turns him.
   */
  private guard(m: Man, dt: number): boolean {
    const { who } = m;
    const { x, z } = who.at;
    const { vx, vz, yaw } = who;
    if (
      !this.started ||
      m.kicking ||
      !(
        m.saving ||
        this.holder === m ||
        (this.match.phase === 'play' && this.inGoal(m))
      )
    ) {
      m.react = 0;
      return false;
    }
    this.keep(m, dt);
    who.at.x = x;
    who.at.z = z;
    who.vx = vx;
    who.vz = vz;
    if (m.saving || m.react !== 0 || this.holder === m) return true;
    who.yaw = yaw;
    return false;
  }

  /** A man of somebody else goes on to where he is in the picture now. */
  private glideOn(i: number, dt: number) {
    const { who } = this.men[i]!;
    const mark = this.places[i]!;
    const { ball } = this;
    const track = this.tracks[i]!;
    track.read(mark);
    // The leader needs what his friends said; the others see the run in time.
    const soon =
      this.leading || mark.motion
        ? 0
        : ahead(
            track.line?.behind ?? 0,
            Math.hypot(mark.x - ball.x, mark.z - ball.z),
            Math.max(0, (track.line?.at ?? 0) - (track.newest?.at ?? 0)),
          );
    // It comes and goes softly: at a turn, at a kick and near the ball.
    const lead = this.leads[i]!;
    const k = 1 - Math.exp(-SOFT_LEAD * dt);
    const was = Math.hypot(lead.x, lead.z);
    lead.x += (mark.vx * soon - lead.x) * k;
    lead.z += (mark.vz * soon - lead.z) * k;
    // While it grows he is seen to run faster: never faster than people sprint.
    const spare = Math.max(0, SPRINT - Math.hypot(mark.vx, mark.vz));
    const long = Math.hypot(lead.x, lead.z),
      most = was + spare * dt;
    if (long > most) {
      lead.x *= most / long;
      lead.z *= most / long;
    }
    const x = mark.x + lead.x - who.at.x,
      z = mark.z + lead.z - who.at.z;
    const gap = Math.hypot(x, z);
    // Up again he waits for his place, but not when he is doing the next thing.
    const next = MOTIONS[mark.motion] as F.Move | undefined;
    const waits = !next || !!next.shift;
    if (waits && gap > RISEN && (this.rose[i] ?? 0) > this.time)
      step.x = step.z = 0;
    // The leader lets nobody jump; the others show what he says.
    else if (this.leading || gap < JUMP)
      stride(x, z, dt, Math.hypot(mark.vx, mark.vz), step, track.line?.paused);
    else {
      step.x = x;
      step.z = z;
    }
    who.follow(dt, who.at.x + step.x, who.at.z + step.z);
    who.look.set(ball.x, ball.y, ball.z);
  }
  /** Behind the news of his friend a man is so much nearer to the ball in truth (m). */
  private lateBy(m: Man) {
    const { line } = this.tracks[m.n]!;
    const { vx, vz } = m.who;
    return Math.min(1.1, LATE + (line?.behind ?? 0) * Math.hypot(vx, vz));
  }

  /** The leader's friends move their men. */
  private friends(dt: number) {
    if (this.party || this.intro) return;
    for (let i = 0; i < this.men.length; i += 1) {
      const m = this.men[i]!;
      if (!m.you || m === this.you || m.slide >= 0) continue;
      this.glideOn(i, dt);
      if (m.keeper && this.guard(m, dt)) continue;
      const { yaw } = this.places[i]!;
      const { x, z } = m.kick;
      const { at } = m.who;
      const to = m.kicking ? Math.atan2(at.x - x, at.z - z) : yaw;
      m.who.face(dt, to, 13);
    }
  }

  /** From now on this computer plays the match, from where it stands. */
  private takeOver() {
    for (const m of this.men) {
      m.goal.copy(m.who.at);
      m.think = 0.2;
      m.cool = m.near = m.touch = m.react = m.top = 0;
      if (m !== this.you) m.kicking = false;
      m.saving = m.keeper && isSave(m.who.motion);
    }
    this.holding = 0.6;
    this.planning = this.sorting = this.since = this.patience = 0;
    const r = this.match.restart;
    if (!r) return;
    if (r.kind === 'kickoff') this.taker ??= this.starter(r.team);
    // Half-way to the place: fetched once more.
    else if (!r.ready || !this.taker) this.award(r.kind, r.team, r.a, r.b);
  }

  // ------------------------------------------------------------------- frame

  override update(dt: number) {
    if (this.done) return;
    this.time += dt;
    this.calls.update(dt);
    this.hidden.update(this.friendsHere, this.time);
    this.named();
    for (const line of this.lines.values()) line.step(dt, this.time);
    const leads = !this.watches && this.leader() === this.room.you;
    const anew = leads && !this.leading;
    this.catchUp(leads);
    this.leading = leads;
    if (anew) this.takeOver();
    this.meet();
    if (!this.started) this.wait(dt);
    else if (leads) {
      this.friends(dt);
      this.kicksOwed();
      this.taking();
      super.update(dt);
    } else this.echo(dt);
    if (this.time < this.due && !this.done) return;
    // Slow pictures do not make fewer messages.
    this.due = Math.max(this.due + 1 / PER_SECOND, this.time);
    this.heedRows();
    if (this.watches) return;
    if (leads) this.report();
    else
      this.room.send({
        k: 'me',
        t: Math.round(this.time * 1000),
        c: this.c,
        p: [...this.placeOf(this.you)],
      } satisfies FutsalEvent);
  }

  /** Until everybody has the game on his screen, but not for ever. */
  private wait(dt: number) {
    const { present, you } = this.room;
    this.friends(dt);
    if (!this.watches) this.controls(dt);
    this.stage.update(dt);
    this.draw(dt);
    if (!this.leading) return;
    const { arrival, men } = this;
    if (
      !arrival.over &&
      arrival.waits(
        dt,
        men.map((m) => m.who),
        this.room.renderer,
      )
    )
      return;
    if (this.time < WAIT)
      for (const id of present()) if (id !== you && !this.heard.has(id)) return;
    this.started = true;
    if (this.room.renderer && !this.goesOn) return this.comeIn();
    this.lineUp();
    this.whistle();
  }

  /** Both teams walk in and greet each other, on every computer by itself. */
  private comeIn() {
    this.entered = true;
    this.talk.begin();
    // The friends first; the first of each team is its captain.
    for (const m of this.men) m.you = this.crew[m.n] !== undefined;
    const captains = ([0, 1] as const).map((t) => {
      const team = this.men.filter((m) => m.team === t);
      return team.find((m) => m.you) ?? team[0]!;
    });
    this.enter(captains.every((m) => this.manly(m)));
  }
  protected override walkIn(dt: number) {
    if (this.leading) return super.walkIn(dt);
    if (!this.entrance.over) this.entrance.update(dt);
    this.stage.update(dt, this.ball);
    this.draw(dt);
  }
  /** One click does not end it for all the others. */
  protected override skips() {
    super.skips();
    return false;
  }

  /** Somebody else leads: your own man, and the others as you were told. */
  private echo(dt: number) {
    const { men, you, ball, match, stage } = this;
    this.booth.write(this.screen);
    if (this.intro) return this.walkIn(dt);
    const { phase, restart: r } = match;
    const playing = phase === 'play';
    this.messageTime -= dt;
    this.sense();
    this.talk.update(dt, playing, this.running);
    this.stands.update(dt, playing);
    // What they do meanwhile is told, too.
    this.lively = 9;
    this.smallThings(dt);
    if (this.party && !this.celebrate(dt)) return;
    if (playing || phase === 'restart')
      match.clock = Math.max(0, match.clock - dt);
    if (r?.ready && r.kind !== 'kickoff') r.left = Math.max(0, r.left - dt);
    if (phase === 'over') {
      this.outro -= dt;
      if (this.outro <= 0 && (!this.talk.busy || this.outro < -5))
        return this.finish();
    }
    const { watches } = this;
    if (!watches) {
      you.cool = Math.max(0, you.cool - dt);
      this.clocks(dt);
      this.controls(dt);
      if (you.slide >= 0) this.sliding(you, dt);
      if (you.kicking) this.foot(you, dt);
    }
    this.offWas.copy(this.off);
    this.rolls(dt);
    for (let i = 0; i < men.length; i += 1) {
      const m = men[i]!,
        mark = this.places[i]!;
      const { who } = m;
      if (m === you && !watches) this.tracks[i]!.read(mark);
      else {
        this.glideOn(i, dt);
        who.face(dt, mark.yaw, 13);
      }
      this.acts(m, mark);
      if (who.aiming && !(m === you && you.kicking))
        who.aim.set(ball.x, ball.y, ball.z);
    }
    if (!watches) {
      if (this.owner === you) {
        if (you.kicking) this.owner = undefined;
        else if (playing) this.dribble(you, dt);
      }
      this.idle(dt);
    }
    this.planning -= dt;
    if (this.planning <= 0) {
      this.planning = 0.12;
      this.path.plan(ball, this.pitch.fence);
    }
    this.sorting -= dt;
    if (this.sorting <= 0 && (playing || phase === 'restart')) {
      this.sorting = 0.2;
      this.sort();
    }
    if (!watches && this.led(you)) this.lead(dt);
    this.stances();
    for (const m of men)
      if (m.keeper)
        m.who.stand(this.holder === m ? F.KEEPER_HOLDS : F.KEEPER_SET);
    this.referee.update(dt, ball);
    this.getUp(dt);
    if (this.side && !watches) this.stepAside(dt);
    this.jumps();
    stage.update(dt, ball);
    const held = this.holder ?? (this.carried ? this.taker : undefined);
    if (held) {
      carry(held.who, true, ball, p);
      this.pitch.placed(ball);
      this.caught(held);
    }
    this.inHand = held;
    this.draw(dt);
    if (this.room.renderer && playing) this.replay.record(dt, this.shown);
  }
  /** In whose hands the ball was in the last picture, and what was left of its mistake. */
  private inHand: Man | undefined;
  private readonly offWas = new Vector3();
  /** A keeper has it: it comes into his hands from where it was seen, and stays there. */
  private caught(by: Man) {
    const { off, offWas, ball, shown } = this;
    if (by === this.inHand) off.copy(offWas);
    else if (this.holder !== by) off.set(0, 0, 0);
    else {
      off.copy(shown.position).sub(q.set(ball.x, ball.y, ball.z));
      if (elsewhere(off)) off.set(0, 0, 0);
    }
  }
  /** You give way to the others; where they are is for their computer to say. */
  private stepAside(dt: number) {
    const { men, you, stood } = this;
    men.forEach(({ who }, i) => {
      stood[i * 4] = who.at.x;
      stood[i * 4 + 1] = who.at.z;
      stood[i * 4 + 2] = who.vx;
      stood[i * 4 + 3] = who.vz;
    });
    this.apart(dt);
    men.forEach((m, i) => {
      if (m === you) return;
      const { who } = m;
      who.at.x = stood[i * 4]!;
      who.at.z = stood[i * 4 + 1]!;
      who.vx = stood[i * 4 + 2]!;
      who.vz = stood[i * 4 + 3]!;
    });
  }
  /** The feet of somebody who dived go to his body, a little sooner or later than at his place. */
  protected override getUp(dt: number) {
    const { men, rose, time } = this;
    if (!rose) return super.getUp(dt);
    for (const { n, who } of men) {
      const motion = who.motion as F.Move | undefined;
      if (motion?.shift && who.t > motion.seconds - 0.25 - RISING)
        rose[n] = time + RISING;
    }
    super.getUp(dt);
  }
  /** Your man goes by himself while the referee needs him. */
  private lead(dt: number) {
    const { you, stage } = this;
    const { restart: r } = this.match;
    if (!r || this.taker !== you) return this.move(you, dt);
    if (r.ready || r.kind === 'clearance') return;
    stage.p(r.a, r.b, 0, p);
    this.toPlace(dt, p.x, p.z + 0.5, 4.4);
  }
  protected override feel(team: Team) {
    if (this.leading) super.feel(team);
  }

  protected override draw(dt: number) {
    super.draw(dt);
    // The game for one draws before this class is ready.
    if (this.labels) this.label();
    const { off, shown, stage, ball } = this;
    if (off.lengthSq() < 1e-6 || this.party) return;
    const far = off.length();
    off.setLength(Math.max(far * Math.exp(-SOFT * dt), far - SOFT_MOST * dt));
    const { position } = shown;
    const floor = stage.court.y;
    position.add(off);
    position.y = Math.max(position.y, floor + ball.spec.radius);
    const { x, y, z } = position;
    stage.spots.put(0, x, floor, z, 0.12, y - floor, 0.5);
  }

  // -------------------------------------------------------------------- news

  protected override scored(team: Team) {
    if (this.leading) super.scored(team);
  }
  protected override get watches() {
    return (this.ctx as SharedContext).watching === true;
  }
  /** As they were called on the start screen, your own team first. */
  protected override get sides(): readonly [string, string] {
    const { teamNames } = this.ctx as SharedContext;
    if (!teamNames) return this.watches ? ['Team A', 'Team B'] : super.sides;
    return this.our ? [teamNames[1], teamNames[0]] : teamNames;
  }
  /** On the strip everybody sees which team is his. */
  protected override get strip(): readonly [string, string] {
    const { sides } = this;
    return this.watches || !(this.ctx as SharedContext).teamNames
      ? sides
      : [`${sides[0]} (you)`, sides[1]];
  }
  protected override whose(team: Team) {
    return this.watches ? `for ${this.sides[team]}` : super.whose(team);
  }
  protected override ended(event: Parameters<FutsalMatch['ended']>[0]) {
    super.ended(event);
    const [ours, theirs] = this.ours;
    const { sides, watches } = this;
    if (event === 'halftime') {
      const own = this.match.kickoff === this.our;
      const who = watches
        ? `${sides[own ? 0 : 1]} kicks`
        : own
          ? 'Your team kicks'
          : 'The others kick';
      this.say(`Half-time. ${who} off`, 'plain', 3);
    } else if (event === 'over' && watches && ours !== theirs)
      this.say(
        `Full time. ${sides[ours > theirs ? 0 : 1]} wins!`,
        'plain',
        this.messageTime,
      );
  }
  protected override finish() {
    super.finish();
    if (!this.done || !this.watches) return;
    const [a, b] = this.ours;
    this.done.summary = `${this.sides[0]} ${a}–${b} ${this.sides[1]}`;
  }

  /** All the others play on: no pause. */
  override escape() {
    return false;
  }
  protected override write(text: string) {
    super.write(this.started ? text : WAITING);
  }
  protected override keys() {
    if (this.intro || this.party) return NO_KEYS;
    const all = super.keys();
    let own = this.cards.get(all);
    if (!own) {
      own = [
        ...(this.watches ? [] : all.filter((k) => k.text !== 'Change player')),
        CAMERA_KEY,
      ];
      this.cards.set(all, own);
    }
    // From the side line the keys do it all.
    if (!this.side && this.mouse?.missing) return [CLICK, ...own];
    return own;
  }

  override hud(): MiniGameHud {
    const hud = super.hud();
    const { you, started, ours, strip, watches } = this;
    const status = started ? hud.status : WAITING;
    const score =
      watches || this.room.teamNames
        ? `${strip[0]} ${ours[0]} – ${ours[1]} ${strip[1]}`
        : hud.score;
    if (watches)
      return {
        ...hud,
        score,
        status,
        help: 'You watch this match · V: nearer or farther · Esc: stop watching',
      };
    const part = you.keeper
      ? `You are the keeper in ${you.team ? 'green' : 'yellow'}, you catch by yourself near the goal`
      : `You play in ${you.team ? 'red' : 'blue'}`;
    return {
      ...hud,
      score,
      status,
      help: `${part} · ${hud
        .help!.replace(/(, L| · E:) change player/, '')
        .replace('Esc: pause', 'V: camera · Esc: leave')}`,
    };
  }

  override dispose() {
    globalThis.document?.removeEventListener('keydown', this.onKey);
    this.mouse?.dispose();
    this.hidden.end();
    this.calls.dispose();
    this.labels.dispose();
    super.dispose();
  }
}

export const startFutsal = (ctx: SharedContext): Session =>
  new SharedFutsal(ctx);
