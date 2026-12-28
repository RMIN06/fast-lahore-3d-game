import { Vector3 } from 'three';
import { showKeysOf } from '../../minigames/futsal/card';
import type { Side, View } from '../../minigames/futsal/control';
import type { FutsalEvent as Told } from '../../minigames/futsal/events';
import {
  FutsalMatch,
  KEEPER_COLORS,
  TEAM_COLORS,
  savedView,
} from '../../minigames/futsal/match';
import type { Man } from '../../minigames/futsal/match';
import { KICKS, TOP } from '../../minigames/futsal/plays';
import type { Restart, Team } from '../../minigames/futsal/rules';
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
import { DEFAULT_AVATAR } from '../../systems/save';
import type { Avatar } from '../../systems/save';
import type { SharedContext } from '../contract';
import { hiddenFriends } from '../scene/hidden';
import {
  Age,
  GUESS,
  KINDS,
  MOST_TOLD,
  PER_SECOND,
  PHASES,
  canReach,
  drivers,
  futsalEvent,
  glide,
  packed,
  sizeOf,
  turned,
  unpacked,
  whole,
} from './futsal-wire';
import type { FutsalEvent, FutsalState, WireTold } from './futsal-wire';

// One futsal match for everybody: the match of the game for one, with a friend
// in every man. The leading computer (the host, or the next friend while
// nothing is heard of him) plays the real match and tells the others twelve
// times a second how it stands. They move their own man at once and say where
// he is; everything else runs on by its speed until the next message and glides
// to where that puts it. So everybody always knows enough to go on alone when
// the leading one is gone. The walk in, the joy after a goal and the slow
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
/** Farther off than this is another place, not a small mistake (m). */
const JUMP = 3;
/** A friend asks for the ball for so long, as the game for one has it (s). */
const CALL = 1.5;
/** His foot may be this much farther off: what he sees is a little old (m). */
const LATE = 0.5;
/** Two friends do not stand nearer to each other (m), as the men of the game for one. */
const BODY = 0.6;
/** A friend in goal catches only so near to it (m). */
const BOX = 5;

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

/** Where a man was, how fast he ran, and when that was on this computer. */
interface Mark {
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  at: number;
}

const p = new Vector3(),
  q = new Vector3();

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
  private teams: unknown;
  /** The host as this computer knows him. */
  private host: string;
  private readonly places: Mark[];
  /** Until when each man asks for the ball. */
  private readonly asked: number[] = [];
  private readonly heard = new Map<string, number>();
  private readonly ages = new Map<string, Age>();
  private readonly noises: [number, number][] = [];
  /** What has happened since the last message. */
  private readonly words: WireTold[] = [];
  /** Who has just fallen for your trick; -1: nobody. */
  private fooled = -1;
  private readonly cards = new Map<readonly Key[], readonly Key[]>();
  /** So far the ball on the screen is from where it should be; soon it is there. */
  private readonly off = new Vector3();
  private ownUntil = 0;
  private readonly hidden: string[];
  private readonly play: (
    id: SoundId,
    at: { x: number; y: number; z: number },
    options?: SoundOptions,
  ) => void;

  constructor(
    private readonly room: SharedContext,
    view: View = savedView(),
  ) {
    const quick = room.match.mode === 'quick';
    super(
      { ...room, cast: cast(room) },
      {
        size: sizeOf(room.match),
        half: quick ? 45 : 120,
        level: 'normal',
        view,
        extra: quick ? 30 : 120,
      },
    );
    this.teams = room.match.teams;
    this.host = room.match.host;
    this.crew = drivers(room.match);
    this.places = this.men.map(() => ({
      x: 0,
      z: 0,
      yaw: 0,
      vx: 0,
      vz: 0,
      at: 0,
    }));
    this.hidden = this.crew.flatMap((id) => (id && id !== room.you ? id : []));
    this.hidden.forEach((id) => hiddenFriends.add(id));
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
          m === this.you
            ? 'You'
            : id
              ? room.nameOf({ id })
              : m.id.you
                ? 'Asad'
                : m.id.name,
        you: m === this.you,
        keeper: m.keeper,
      };
      // Both teams are equally good.
      m.skill = SKILLS.normal;
      m.hard = 1;
    }
    this.lineUp();
    this.c = 0;
    // Nothing is kicked before everybody is there.
    this.match.phase = 'goal';
    room.onEvent((id, event) => this.hear(id, event));
    showKeysOf(view, false);
    // Only the view from behind aims with the middle of the picture.
    globalThis.document?.documentElement.classList.toggle(
      'playing-aimed',
      !this.side,
    );
    aimWithMouse(room);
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
    if (match.host !== but && this.there(match.host, LEADERLESS, WAIT))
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
    }
    for (let i = 0; i < this.men.length; i += 1) {
      const m = this.men[i]!;
      m.you =
        m === this.you || (this.leading && this.there(this.crew[i], SILENT));
    }
  }
  /** The ball is at your own feet: what you see of it is right. */
  private get mine() {
    return (
      this.time < this.ownUntil ||
      (this.owner === this.you && this.match.phase === 'play')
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
      if (id === leader || (leader === you && id === this.leader(you)))
        this.learn(e, this.age(id, e.t));
      return;
    }
    this.heard.set(id, this.time);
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
    this.put(
      i,
      clamp(a, -long, long),
      clamp(b, -wide, wide),
      yaw,
      va,
      vb,
      this.age(id, e.t),
    );
  }
  private age(id: string, sent: number) {
    let age = this.ages.get(id);
    if (!age) this.ages.set(id, (age = new Age()));
    return age.of(sent / 1000, this.time);
  }
  private put(
    i: number,
    a: number,
    b: number,
    yaw: number,
    va: number,
    vb: number,
    age: number,
  ) {
    const mark = this.places[i]!;
    const { u, v } = this.stage.court;
    this.stage.p(a / 100, b / 100, 0, p);
    mark.x = p.x;
    mark.z = p.z;
    mark.yaw = yaw / 100;
    mark.vx = (u[0] * va + v[0] * vb) / 100;
    mark.vz = (u[1] * va + v[1] * vb) / 100;
    mark.at = this.time - age;
  }

  /** His foot was there before his word: the ball comes back to it. */
  private friendKicks(
    m: Man,
    e: Extract<FutsalEvent, { k: 'shot' | 'pass' | 'tackle' }>,
  ) {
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
      return;
    if (e.k === 'tackle') {
      if (match.phase === 'play' && m.cool <= 0 && this.owner !== m)
        this.swing(m, 'inside', 'tackle', 0.05, ball.x, ball.y, ball.z, 0);
      return;
    }
    const r = match.phase === 'restart' ? match.restart : undefined;
    const may = r
      ? r.ready && r.team === m.team && !this.kicks(m.team)
      : match.phase === 'play';
    if (!may || m.cool > 0.6) return;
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
        whole(match.clock, 30_000),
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

  /** The match as the leader has it, `age` seconds ago. */
  private learn(e: FutsalState, age: number) {
    const { match, men } = this;
    // Whoever leads again is ahead of what is still on its way to him.
    this.n = e.n + (this.leading ? PER_SECOND : 0);
    const [a, b, half, clock, pause, phase, kickoff, far, begun] = e.g;
    const { phase: was, restart: old } = match;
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
    }
    if (e.c !== this.c) {
      this.lineUp();
      this.c = e.c;
    }
    const now = PHASES[phase]!;
    // You have just taken the kick-in, and the leader does not know yet.
    if (!(this.time < this.ownUntil && was === 'play' && now === 'restart')) {
      match.phase = now;
      match.restart = this.learnRestart(e.r);
    }
    e.m.forEach(([x, z, yaw, vx, vz, motion, t, aims], i) => {
      this.put(i, x, z, yaw, vx, vz, age);
      const m = men[i]!;
      if (this.leading && m !== this.you) {
        // You were away and lead again: from where the others have got to.
        const mark = this.places[i]!;
        m.who.at.x = mark.x;
        m.who.at.z = mark.z;
      }
      // At the walk in and after a goal every computer moves them by itself.
      if (!this.party && !this.intro)
        this.acts(m, MOTIONS[motion], t / 100 + age, aims === 1);
    });
    if (!this.party) this.learnBall(e, age);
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
      this.party = undefined;
      this.shown.visible = true;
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

  private acts(m: Man, motion: Motion | undefined, t: number, aims: boolean) {
    const { who } = m;
    if (!motion) return;
    if (
      m === this.you &&
      (m.kicking || m.slide >= 0 || who.waiting || OWN.has(motion))
    )
      return;
    if (t + 0.15 > motion.seconds) return;
    if (who.motion === motion && Math.abs(who.t - t) < 0.4) return;
    who.play(motion, t);
    who.aiming = aims;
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

  private learnBall(e: FutsalState, age: number) {
    const { ball, stage, pitch, off } = this;
    const { u, v } = stage.court;
    const [a, b, h, va, vb, vh, wx, wy, wz] = e.b;
    const [rolling, inside, , holder, , , carried, homing] = e.h;
    this.carried = carried === 1;
    this.homing = homing === 1;
    stage.p(a / 100, b / 100, h / 100, p);
    q.set(ball.x, ball.y, ball.z);
    if (this.mine && p.distanceTo(q) < JUMP) return;
    off.add(q);
    ball.place(p.x, p.y, p.z);
    ball.launch(
      (u[0] * va + v[0] * vb) / 100,
      vh / 100,
      (u[1] * va + v[1] * vb) / 100,
      wx,
      wy,
      wz,
    );
    ball.rolling = rolling === 1;
    // It has gone on since then.
    if (holder < 0 && inside === 0 && !carried && !homing && !e.r?.[4])
      for (let left = age; left >= STEP; left -= STEP) {
        ball.step(STEP);
        pitch.fence(ball);
      }
    pitch.placed(ball);
    pitch.inside = inside as -1 | 0 | 1;
    off.sub(q.set(ball.x, ball.y, ball.z));
    if (off.length() > JUMP) off.set(0, 0, 0);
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
    this.party = undefined;
    // Only your own man takes you with him to his place.
    for (const m of this.men) m.you = m === this.you;
    super.lineUp();
    // The game for one has its first kick-off before this class is ready.
    if (!this.places) return;
    this.c += 1;
    this.off.set(0, 0, 0);
    this.ownUntil = 0;
    this.men.forEach(({ who: { at, yaw } }, i) => {
      const { x, z } = at;
      Object.assign(this.places[i]!, {
        x,
        z,
        yaw,
        vx: 0,
        vz: 0,
        at: this.time,
      });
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
    super.stab(m, m === this.you ? d : Math.max(0, d - LATE));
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

  /** Runs on from the last mark. */
  private glideOn(i: number, dt: number) {
    const { who } = this.men[i]!;
    const mark = this.places[i]!;
    const { ball } = this;
    const age = this.time - mark.at;
    const on = Math.min(GUESS, age),
      moves = age > GUESS ? 0 : 1;
    let x = mark.x + mark.vx * on - who.at.x,
      z = mark.z + mark.vz * on - who.at.z;
    // The leader lets nobody jump; the others show what he says.
    if (this.leading || Math.hypot(x, z) < JUMP) {
      x = glide(x, mark.vx * moves, dt);
      z = glide(z, mark.vz * moves, dt);
    }
    who.follow(dt, who.at.x + x, who.at.z + z);
    who.look.set(ball.x, ball.y, ball.z);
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
    this.named();
    const leads = this.leader() === this.room.you;
    const anew = leads && !this.leading;
    this.leading = leads;
    if (anew) this.takeOver();
    this.meet();
    if (!this.started) this.wait(dt);
    else if (leads) {
      this.friends(dt);
      this.taking();
      super.update(dt);
    } else this.echo(dt);
    if (this.time < this.due && !this.done) return;
    // Slow pictures do not make fewer messages.
    this.due = Math.max(this.due + 1 / PER_SECOND, this.time);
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
    this.controls(dt);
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
    if (this.room.renderer) return this.comeIn();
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
    you.cool = Math.max(0, you.cool - dt);
    this.clocks(dt);
    this.controls(dt);
    if (you.slide >= 0) this.sliding(you, dt);
    if (you.kicking) this.foot(you, dt);
    this.roll(dt);
    if (this.homing) {
      ball.x += ball.vx * dt;
      ball.z += ball.vz * dt;
    }
    for (let i = 0; i < men.length; i += 1) {
      if (men[i] === you) continue;
      const { who } = men[i]!;
      this.glideOn(i, dt);
      who.face(dt, this.places[i]!.yaw, 13);
      if (who.aiming) who.aim.set(ball.x, ball.y, ball.z);
    }
    if (this.owner === you) {
      if (you.kicking) this.owner = undefined;
      else if (playing) this.dribble(you, dt);
    }
    this.idle(dt);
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
    if (this.led(you)) this.lead(dt);
    this.stances();
    for (const m of men)
      if (m.keeper)
        m.who.stand(this.holder === m ? F.KEEPER_HOLDS : F.KEEPER_SET);
    this.referee.update(dt, ball);
    this.getUp(dt);
    if (this.side) this.apart(dt);
    this.jumps();
    stage.update(dt, ball);
    const held = this.holder ?? (this.carried ? this.taker : undefined);
    if (held) {
      carry(held.who, true, ball, p);
      this.pitch.placed(ball);
      this.off.set(0, 0, 0);
    }
    this.draw(dt);
    if (this.room.renderer && playing) this.replay.record(dt, this.shown);
  }
  /** Your man goes by himself while you hold no key. */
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
    const { off, shown, stage, ball } = this;
    if (off.lengthSq() < 1e-6 || this.party) return;
    off.multiplyScalar(Math.exp(-10 * dt));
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
  protected override ended(event: Parameters<FutsalMatch['ended']>[0]) {
    super.ended(event);
    if (event === 'halftime')
      this.say(
        `Half-time. ${this.match.kickoff === this.our ? 'Your team kicks' : 'The others kick'} off`,
        'plain',
        3,
      );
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
      own = all.filter((k) => k.text !== 'Change player');
      this.cards.set(all, own);
    }
    return own;
  }

  override hud(): MiniGameHud {
    const hud = super.hud();
    const { you, started } = this;
    const part = you.keeper
      ? `You are the keeper in ${you.team ? 'green' : 'yellow'}, you catch by yourself near the goal`
      : `You play in ${you.team ? 'red' : 'blue'}`;
    return {
      ...hud,
      status: started ? hud.status : WAITING,
      help: `${part} · ${hud
        .help!.replace(/(, L| · E:) change player/, '')
        .replace('Esc: pause', 'Esc: leave')}`,
    };
  }

  override dispose() {
    this.hidden.forEach((id) => hiddenFriends.delete(id));
    super.dispose();
  }
}

export const startFutsal = (ctx: SharedContext): Session =>
  new SharedFutsal(ctx);
