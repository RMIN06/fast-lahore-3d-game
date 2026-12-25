import { z } from 'zod';
import {
  bowlerOf,
  chooseBall,
  chooseField,
  moveField,
  placeField,
} from '../../minigames/cricket/ai';
import type { FieldName } from '../../minigames/cricket/ai';
import {
  delivery,
  kindOf,
  release,
  RUNUP,
} from '../../minigames/cricket/bowling';
import type { Delivery } from '../../minigames/cricket/bowling';
import { Cricket, spotsOf } from '../../minigames/cricket/game';
import { overs, now, situation } from '../../minigames/cricket/match';
import { BOWLERS, US } from '../../minigames/cricket/people';
import type { Batter } from '../../minigames/cricket/people';
import { FIELDING } from '../../minigames/cricket/play';
import type { Play, Setup } from '../../minigames/cricket/play';
import type { Athlete } from '../../minigames/sports/athlete';
import { STEP } from '../../minigames/sports/flight';
import { clamp } from '../../minigames/sports/stage';
import type { MiniGameHud, Session } from '../../minigames/types';
import { aimWithMouse } from '../../state/mouse-lock';
import type { SharedContext } from '../contract';
import type { Member } from '../protocol';
import { hiddenFriends } from '../scene/hidden';
import {
  LOG,
  LONGEST,
  codeOf,
  face,
  isOver,
  merge,
  resultOf,
  rolesOf,
  scoreAfter,
  scoreBefore,
  viewOf,
  wordOf,
} from './cricket-rules';
import type { Roles, View } from './cricket-rules';

// Cricket for two teams: the cricket game for one, and this puts in from
// outside what the friends do. The bowler's computer tells the run-up and the
// ball, the batter's computer tells the clicks and how far it has played. The
// others play the same ball from the same words, never further than the batter
// has got, so all see the same. His result counts; all agree on the log
// (cricket-rules.ts). Nothing waits for anybody for ever: the "chief", the host
// or the next friend who is heard, plays for those who are gone.

/** So far the others are behind the batter (s). */
const BEHIND = 0.15;
/** The run-up starts this much later for the batter: the ball is there in time. */
const BUFFER = 0.1;
/** How often the batter tells how far he is (s). */
const TELL = 0.1;
/** Time to bowl a ball; then the computer bowls it. */
const AIMING = 12;
const COMPUTER_THINKS = 1.2;
/** The bowler waits so long for a batter who is not at the crease yet. */
const READY = 8;
/** The chief gives the bowler this much more, for the line. */
const GRACE = 4;
/** He may still watch the last ball and the break: so long for his word that he can begin. */
const WATCHING = 15;
/** No word of the batter in the middle of a ball: the chief plays it on. */
const STALL = 5;
/** The run-up is over and no ball has come. */
const NO_BALL = 1.5;
/** Nothing heard from a friend for so long: the computer plays for him. */
const SILENT = 15;
const HERE = 2;
/** Clicks and calls that one ball can need. */
const INPUTS = 60;

/** All friends run and hit alike. */
const FRIEND: Batter = US[0]!;
const TEAM: readonly Batter[] = US.map(() => FRIEND);

const ball = z
  .number()
  .int()
  .min(0)
  .max(LONGEST - 1);
const seconds = z.number().min(0).max(60);
const field = z.enum(['attack', 'normal', 'defend']);
const input = z.discriminatedUnion('do', [
  z.strictObject({
    at: seconds,
    do: z.literal('swing'),
    aim: z.number().min(-10).max(10),
    how: z.enum(['ground', 'loft', 'block']),
  }),
  z.strictObject({ at: seconds, do: z.enum(['run', 'back']) }),
]);
export const cricketEvent = z.discriminatedUnion('k', [
  /** From the batter: he stands at the crease. */
  z.strictObject({ k: z.literal('set'), b: ball }),
  /** From the bowler: the ball is up on his screen, his time runs. */
  z.strictObject({ k: z.literal('up'), b: ball }),
  /** From the bowler: he runs in, or has stopped. */
  z.strictObject({ k: z.literal('run'), b: ball, on: z.boolean(), field }),
  /** From the bowler: the ball has left the hand. */
  z.strictObject({
    k: z.literal('bowl'),
    b: ball,
    field,
    kind: z.enum(['fast', 'swing', 'offspin', 'legspin']),
    x: z.number().min(-20).max(20),
    z: z.number().min(-3).max(3),
    time: z.number().min(0.4).max(2.5),
    noball: z.boolean(),
    /** Where the last boundaries went: the computer moves its men there. */
    hits: z
      .array(
        z.strictObject({
          deg: z.number().min(-720).max(720),
          high: z.boolean(),
        }),
      )
      .max(2),
    /** How far from the right moment (s). */
    slip: z.number().min(-0.6).max(0.5),
  }),
  /** From the batter: he has played until `t`, and these are his clicks. */
  z.strictObject({
    k: z.literal('bat'),
    b: ball,
    t: seconds,
    list: z.array(input).max(INPUTS),
  }),
  /** From the batter: what became of it. */
  z.strictObject({
    k: z.literal('ball'),
    b: ball,
    code: z.string().regex(/^[0-9a-y]$/),
  }),
  /** From everybody, always again: I am here, and this is what I know. */
  z.strictObject({ k: z.literal('here'), log: z.string().regex(LOG) }),
]);
type CricketEvent = z.infer<typeof cricketEvent>;
type Input = z.infer<typeof input>;

type Hits = { deg: number; high: boolean }[];
interface Bowl {
  delivery: Delivery;
  field: FieldName;
  hits: Hits;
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
type Place = [team: 0 | 1, index: number];

/** The figures of the game for one, for the friends beside you. */
const SPARE = ['ours-1', 'ours-2', 'theirs-1', 'theirs-2'];
const idOf = (i: number) => SPARE[i] ?? `friend-${i}`;

const placesOf = ({ match, you }: SharedContext) => {
  const all = match.teams.flatMap((t, side) =>
    t.map((_, i): Place => [side as 0 | 1, i]),
  );
  const isYou = ([t, i]: Place) => {
    const m = match.teams[t][i]!;
    return 'id' in m && m.id === you;
  };
  return { you: all.find(isYou), others: all.filter((p) => !isYou(p)) };
};

export class SharedCricket extends Cricket {
  /** Every ball that is decided, as far as this computer knows. */
  log = '';
  /** The ball on this screen. */
  at = 0;
  roles: Roles;
  private readonly sides: View;
  private time = 0;
  /** When the bowler could begin. */
  private since = 0;
  /** When this ball came up. */
  private came = 0;
  /** The batter is at the crease for this ball. */
  private set = -1;
  /** The bowler can begin with this ball. */
  private up = -1;
  private readonly runs = new Map<number, FieldName>();
  private readonly deliveries = new Map<number, Bowl>();
  private readonly words = new Map<number, Told>();
  /** Taken over from a batter who went silent. */
  private taken = -1;
  /** Of your own batting: what the others have, and until when it was played. */
  private sent = 0;
  private sentAt = 0;
  private before = 0;
  /** When the ball left the hand here. */
  private left = 0;
  /** The log with this ball, as it was counted on this screen. */
  private counted: string | undefined;
  /** What this computer has seen itself, for tests. */
  seen: string | undefined;
  /** The men who have moved for this ball. */
  private moved: Hits = [];
  private readonly heard = new Map<string, number>();
  private nextHere = 0;
  private readonly hidden: string[];
  /** Everybody who plays, by team and place. */
  private readonly figures: [Athlete[], Athlete[]] = [[], []];
  /** Bats at the other end when a team has only one. */
  private readonly spare: Athlete;

  constructor(readonly room: SharedContext) {
    super(
      {
        ...room,
        cast: (id) => {
          const { you, others } = placesOf(room);
          const place =
            id === 'cricket-you'
              ? you
              : others.find((_, i) => id === `cricket-${idOf(i)}`);
          return place && room.lookOf(room.match.teams[place[0]][place[1]]!);
        },
      },
      'match',
    );
    const { you, others } = placesOf(room);
    const base = [...this.ours.slice(1), ...this.theirs];
    if (you) this.figures[you[0]][you[1]] = this.you;
    others.forEach(([team, i], n) => {
      this.figures[team][i] =
        base[n] ?? this.batter(idOf(n), '#5f86a8', 0x16324f);
    });
    this.spare = base[others.length] ?? this.keeper;
    this.sides = viewOf(room.match, you?.[0] ?? 0, room.nameOf);
    this.hidden = this.friends().filter((id) => id !== room.you);
    this.hidden.forEach((id) => hiddenFriends.add(id));
    this.roles = rolesOf(room.match, '');
    this.nextBall();
    room.onEvent((id, event) => this.listen(id, event));
    aimWithMouse(room);
  }
  /** No questions: the seed has tossed, and the first ball is in the constructor. */
  protected override begin() {}

  // ----------------------------------------------------------------- friends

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
    return you;
  }
  private get isChief() {
    return this.chief() === this.room.you;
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

  private send(event: CricketEvent) {
    this.room.send(event);
  }

  private listen(id: string, raw: unknown) {
    const parsed = cricketEvent.safeParse(raw);
    if (!parsed.success || !this.friends().includes(id)) return;
    this.heard.set(id, this.time);
    const e = parsed.data;
    const { you, match } = this.room;
    const chief = this.chief();
    // After a pause the chief himself has to hear what happened without him.
    const trusted = id === chief || (chief === you && id === this.chief(you));
    // Everybody decides the ball after the last one that is known.
    const next = this.log.length;
    const roles = isOver(this.log) ? undefined : rolesOf(match, this.log);
    const his = (m: Member | undefined) => m && 'id' in m && m.id === id;
    if (e.k === 'here') {
      if (trusted)
        this.log =
          id === chief ? merge(this.log, e.log) : merge(e.log, this.log);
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
    const bowls = e.k === 'up' || e.k === 'run' || e.k === 'bowl';
    if (!trusted && !his(bowls ? roles.bowler : roles.batter)) return;
    switch (e.k) {
      case 'set':
        this.set = e.b;
        break;
      case 'up':
        this.up = e.b;
        if (this.at === e.b) this.since = this.time;
        break;
      case 'run':
        if (e.on) this.runs.set(e.b, e.field);
        else this.runs.delete(e.b);
        break;
      case 'bowl': {
        const { x, z, kind, time, noball, field, hits, slip } = e;
        if (this.deliveries.has(e.b) || x < release(this.ground)[0] + 1) return;
        const { swing, turn } = kindOf(kind);
        this.deliveries.set(e.b, {
          delivery: { kind, x, z, time, swing, turn, noball },
          field,
          hits,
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
    if (isOver(log)) {
      this.at = log.length - 1;
      this.counted = log;
      this.match = scoreAfter(log, this.sides);
      return super.onwards();
    }
    this.at = log.length;
    for (const m of [this.runs, this.deliveries, this.words])
      for (const b of m.keys()) if (b < this.at) m.delete(b);
    this.match = scoreBefore(log, this.sides);
    if (now(this.match).marks.length === 0) {
      this.past = [];
      this.hits = [];
    }
    this.roles = rolesOf(room.match, log);
    this.batting = !this.youBowl;
    this.field = chooseField(this.state);
    this.moved = [];
    this.balls += 1;
    this.counted = this.seen = undefined;
    this.since = this.came = this.time;
    this.mark.x = this.markX(0);
    this.mark.z = -0.15;
    this.next = this.myBall();
    this.prepare();
    const { batter, bowler, helped } = this.roles;
    const who = (m: Member) => (this.isYou(m) ? 'you' : room.nameOf(m));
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
      field: placeField(
        this.ground,
        moveField(spotsOf(this.field), this.moved),
      ),
      legs: [FRIEND.legs, FRIEND.legs],
      skill: FIELDING.normal,
    };
  }
  protected override team() {
    return TEAM;
  }
  protected override seat() {
    const { side, bat } = this.roles;
    const team = this.figures[side];
    this.pair = [
      team[bat]!,
      team.length > 1 ? team[(bat + 1) % team.length]! : this.spare,
    ];
  }
  /** The friends of the bowler field first, then the others. */
  protected override side() {
    const { side, bowl } = this.roles;
    const team = this.figures[side === 0 ? 1 : 0];
    return [
      ...team.filter((_, i) => i !== bowl),
      ...this.fielders.slice(team.length - 1),
      this.keeper,
      team[bowl]!,
    ];
  }
  /** Only the side that bats wears pads (see `update`). */
  protected override dress() {
    for (const who of this.figures[this.roles.side])
      for (const o of this.kit.get(who)!) o.visible = true;
  }

  // -------------------------------------------------------------- the bowler

  /** Before the run-up: the bowler sets his mark, or somebody bowls for him. */
  protected override ready() {
    const { at, roles, time } = this;
    const { batter, bowler } = roles;
    if (this.yours && this.wait < 0 && this.set !== at) {
      this.set = at;
      this.send({ k: 'set', b: at });
    }
    if (
      this.set !== at &&
      this.plays(batter) &&
      !this.yours &&
      time - this.came < READY
    ) {
      this.since = time;
      this.wait = Math.max(this.wait, 0.05);
    }
    const mine = this.youBowl && !this.deliveries.has(at);
    if (mine) {
      if (this.since < time && this.up !== at) {
        this.up = at;
        this.send({ k: 'up', b: at });
      }
      super.ready();
      if (this.isReady) {
        if (time - this.since > AIMING) this.robotBowls();
      } else this.tellRun(true);
      return;
    }
    this.ctx.input.consume('primary');
    if (this.deliveries.has(at) || this.runs.has(at)) {
      if (this.wait >= 0) return;
      const b = this.deliveries.get(at);
      this.field = b?.field ?? this.runs.get(at)!;
      this.moved = b?.hits ?? [];
      // His men take their places while he runs in: the batter looks for gaps.
      this.play = this.newPlay();
      this.phase = 'runup';
      this.clock = -RUNUP - (this.decides ? BUFFER : BUFFER + BEHIND);
    } else if (
      this.isChief &&
      time - this.since >
        (this.plays(bowler) && !roles.helped
          ? AIMING + GRACE + (this.up === at ? 0 : WATCHING)
          : COMPUTER_THINKS)
    )
      this.robotBowls();
  }
  /** Asked after calls that may change the phase. */
  private get isReady() {
    return this.phase === 'ready';
  }
  private tellRun(on: boolean) {
    this.send({ k: 'run', b: this.at, on, field: this.field });
  }

  private robotBowls() {
    const { ground, state, past, roles } = this;
    const over = Math.floor(now(this.match!).balls / 6);
    this.field = chooseField(state);
    this.putBowl({
      delivery: roles.helped
        ? delivery(ground, 'fast', this.markX(0), -0.15)
        : chooseBall(
            ground,
            bowlerOf(over, BOWLERS),
            this.level,
            state,
            past,
            this.ctx.random,
          ),
      field: this.field,
      hits: this.hits.slice(-2),
      slip: 0,
    });
  }
  private putBowl(b: Bowl) {
    this.deliveries.set(this.at, b);
    const { kind, x, z, time, noball } = b.delivery;
    this.send({
      k: 'bowl',
      b: this.at,
      field: b.field,
      kind,
      x,
      z,
      time,
      noball,
      hits: b.hits,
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
      this.place();
      return;
    }
    if (this.clock < b.slip) return;
    // However long the word took: the ball begins now.
    this.clock = this.clock - b.slip > 0.1 ? 0 : this.clock - b.slip;
    this.next = b.delivery;
    this.field = b.field;
    this.moved = b.hits;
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
        field: this.field,
        hits: [],
        slip: this.slip,
      });
    this.sent = this.before = 0;
    this.sentAt = -1;
    this.left = this.time;
    super.leaves();
  }

  // -------------------------------------------------------------- the batter

  protected override hands() {
    if (this.decides && this.yours) return super.hands();
    for (const a of ['primary', 'secondary', 'jump', 'moveForward'] as const)
      this.ctx.input.consume(a);
  }

  /** Tells the others how far the ball is and what was done until then. */
  private tellBat(always = false) {
    const { play } = this;
    if (
      !always &&
      play.inputs.length === this.sent &&
      this.time - this.sentAt < TELL
    )
      return;
    const fresh = play.inputs.slice(this.sent);
    this.sent = play.inputs.length;
    this.sentAt = this.time;
    this.send({
      k: 'bat',
      b: this.at,
      t: play.t,
      // A call counts from the step in which it was heard here.
      list: fresh.map((i) =>
        i.do === 'swing' ? i : { ...i, at: Math.max(i.at, this.before) },
      ),
    });
  }

  /** Behind the batter: puts in his clicks, and never plays further than he. */
  private follow(dt: number) {
    const { play, at } = this;
    const told = this.toldOf(at);
    while (told.used < told.list.length) {
      const i = told.list[told.used++]!;
      if (i.do === 'swing') play.swing(i.at, i.aim, i.how);
      else play.call(i.at, i.do);
    }
    this.sent = play.inputs.length;
    if (this.log.length > at) return; // decided: nothing more can come
    const quiet = this.time - Math.max(told.heard, this.left);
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
    const seen = (this.seen = codeOf(play.done!));
    if (this.decides) {
      this.tellBat(true);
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
    super.over(play);
    face(this.match!, this.sides);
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
    if (isOver(this.log)) this.send({ k: 'here', log: this.log });
    super.onwards();
  }
  /** Not after the last ball: all see the end together. */
  protected override skips() {
    return super.skips() && !isOver(this.log);
  }

  // ------------------------------------------------------------------- frame

  override update(dt: number) {
    if (this.result()) return;
    this.time += dt;
    if (this.time >= this.nextHere) {
      this.nextHere = this.time + HERE;
      this.send({ k: 'here', log: this.log });
    }
    this.correct();
    // The others are a whole ball further, or it was over before it came here.
    const waits = this.phase === 'ready' || this.phase === 'runup';
    if (
      this.phase !== 'end' &&
      (this.log.length > this.at + 1 ||
        this.log.length < this.at ||
        (waits && this.log.length > this.at))
    )
      this.nextBall();
    if (this.phase === 'play' && !this.decides) this.follow(dt);
    else if (this.phase === 'play') this.before = this.play.t;
    super.update(dt);
    if (this.phase === 'play' && this.decides) this.tellBat();
    for (const who of this.figures[this.roles.side === 0 ? 1 : 0])
      for (const o of this.kit.get(who)!) o.visible = false;
  }

  // --------------------------------------------------------------------- hud

  override hud(): MiniGameHud {
    const { roles, room, phase } = this;
    const base = super.hud();
    const who = (m: Member, does: string) =>
      this.isYou(m) ? `you ${does}` : `${room.nameOf(m)} ${does}s`;
    const waits = phase === 'ready' && this.youBowl && this.set === this.at;
    const left = Math.ceil(Math.max(0, AIMING - this.time + this.since));
    return {
      ...base,
      status: [
        `Over ${overs(now(this.match!).balls)} of 2`,
        `${who(roles.batter, 'bat')}, ${roles.helped ? 'the computer bowls' : who(roles.bowler, 'bowl')}`,
        waits ? `your ball: ${left} s` : situation(this.match!),
      ].join(' · '),
      help:
        this.yours || !this.batting ? base.help : `${this.turn()} · Esc exit`,
    };
  }
  /** What a watcher waits for. */
  private turn(): string {
    const { match } = this.room;
    // As if no ball would bring more than one legal ball.
    for (let log = this.log; !isOver(log); log += '0') {
      const r = rolesOf(match, log);
      if (r.side !== this.roles.side) return 'Your team changes sides soon';
      if (this.isYou(r.batter)) return 'You bat next';
      if (this.isYou(r.bowler)) return 'You bowl next';
    }
    return 'Watch your friends play';
  }

  override dispose() {
    this.hidden.forEach((id) => hiddenFriends.delete(id));
    super.dispose();
  }
}

export const startCricket = (ctx: SharedContext): Session =>
  new SharedCricket(ctx);
