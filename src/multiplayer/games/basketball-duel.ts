import type { Vector3 } from 'three';
import { z } from 'zod';
import { Duel, KIND_WORD, KITS, PANTS } from '../../minigames/basketball/duel';
import {
  LEVELS,
  newDuel,
  otherSide,
  winnerOf,
} from '../../minigames/basketball/duel-rules';
import type { Side } from '../../minigames/basketball/duel-rules';
import { CROSS } from '../../minigames/basketball/hooper';
import type { Cross } from '../../minigames/basketball/hooper';
import { inside } from '../../minigames/basketball/hoop';
import { Man } from '../../minigames/basketball/man';
import type { Shot } from '../../minigames/basketball/man';
import type { Moment } from '../../minigames/basketball/moments';
import { FOES } from '../../minigames/basketball/people';
import type { Motion } from '../../minigames/sports/athlete';
import * as motions from '../../minigames/sports/motion-basketball';
import { COURT_EASY } from '../../minigames/sports/motion-basketball';
import { clamp } from '../../minigames/sports/stage';
import type { MiniGameHud } from '../../minigames/types';
import { aimWithMouse } from '../../state/mouse-lock';
import { DEFAULT_AVATAR, OUTFIT_COLORS } from '../../systems/save';
import type { SharedContext } from '../contract';
import type { Member } from '../protocol';
import { hiddenFriends } from '../scene/hidden';
import { BodyTrack, Clock, turned } from './basketball-line';
import type { Shown } from './basketball-line';
import { CLICK, MouseAsk } from './futsal-mouse';
import { Names } from './names';
import { placeFor } from './order';
import type { TurnSign } from './order';
import { TEAM } from './rally-rules';
import type { Team } from './rally-rules';
import { FIRST, LEVELS as LEVEL_IDS, POINTS } from './setup/basketball';
import { sideName } from './table';

// One against one for friends, on the match of the game for one. With more
// friends the next two come on after every basket. Everybody moves his own body
// and sends it. The ball has one "keeper": the computer of whoever had it last.
// Only the keeper says what becomes of the ball; every such word has a number,
// and the others ask him ("I have it", "blocked", "stolen"). So there is always
// one truth, and nobody has to be the server.
// What a friend does, his body, his shot and his ball, is shown by one clock a
// moment late (basketball-line.ts), so that all of it fits together.

/** The own body is sent so often (s). */
const BODY = 0.07;
/** Nothing heard for so long: he is not there (s). */
const SILENT = 8;
/** The first ball waits so long for friends who are still loading (s). */
const GATHER = 14;
/** The keeper says this often how things stand, for those who come later (s). */
const NOW = 1;
/** Words are missing for so long: what the keeper says now counts (s). */
const LOST = 1.5;
/** About so much later than the first word all others may come: in the match, and when watching (s). */
const LATER = { plays: 0.1, watches: 0.35 };
/** The ball stays in the hand so long without an answer of its keeper (s). */
const WISH = 0.8;
/** So long one may keep the ball without a shot; the last seconds are counted (s). */
const LIMIT = 20,
  COUNTED = 5;
/** Whoever stands with the ball in both hands begins to dribble: then it can be stolen (s). */
const STANDS = 1.5;

const num = z.number().min(-1e4).max(1e4);
const count = z.number().int().min(0).max(9999);
const three = z.tuple([num, num, num]);
const team = z.union([z.literal(0), z.literal(1)]);
const kind = z.enum(['jumper', 'fadeaway', 'layup', 'floater']);
const pair = z.tuple([count, count]);
/** Baskets so far: team and points. */
const log = z
  .string()
  .max(80)
  .regex(/^([ab][23])*$/);
/** The clock of whoever says it: things are shown in the time in which they happened. */
const s = num;
const flight = { p: three, v: three, w: three };

/** A shot as it begins. */
const shotStart = z.strictObject({
  kind,
  metres: num,
  outside: z.boolean(),
  pressure: num,
  side: z.union([z.literal(1), z.literal(-1)]),
});

/** A body: see `Stand` in basketball-line.ts. */
const body = z.strictObject({
  team,
  at: z.tuple([num, num, num, num, num]),
  pose: z.enum(['free', 'hold', 'dribble', 'carry', 'guard', 'box', 'wait']),
  side: z.union([z.literal(1), z.literal(-1)]),
  low: num.optional(),
  up: num.optional(),
  cross: z.tuple([z.enum(['front', 'legs', 'back', 'spin']), num]).optional(),
  act: z.tuple([z.string().max(30), count, num, num]).optional(),
  stun: z.literal(true).optional(),
});

export const duelEvent = z.discriminatedUnion('k', [
  z.strictObject({ k: z.literal('here') }),
  /** The own body (and the computer's), of the ball after check `n`. */
  z.strictObject({ k: z.literal('me'), s, n: count, b: z.array(body).max(2) }),
  /** The button is down for a shot. */
  z.strictObject({
    k: z.literal('begin'),
    s,
    c: count,
    team,
    how: shotStart,
  }),
  /** The other one went the wrong way. */
  z.strictObject({
    k: z.literal('fool'),
    n: count,
    stun: z.number().min(0).max(2),
    v: z.tuple([num, num]),
    act: z.string().max(30).optional(),
  }),
  /** To the keeper: my hand is on the loose ball, the shot, the dribble. */
  z.strictObject({
    k: z.literal('ask'),
    c: count,
    what: z.enum(['grab', 'swat', 'steal']),
  }),
  // ---- only the keeper, with the number of the word
  z.strictObject({
    k: z.literal('check'),
    s,
    c: count,
    ball: team,
    /** Who plays: places in the teams. */
    pair,
    log,
    /** The other one had the ball for too long. */
    late: z.literal(true).optional(),
  }),
  z.strictObject({
    k: z.literal('shot'),
    s,
    c: count,
    how: shotStart,
    at: z.number().min(0).max(1),
    timing: z.enum(['perfect', 'good', 'early', 'late']),
    ...flight,
  }),
  z.strictObject({
    k: z.literal('basket'),
    s,
    c: count,
    clean: z.boolean(),
  }),
  z.strictObject({
    k: z.literal('take'),
    s,
    c: count,
    team,
    rebound: z.boolean(),
  }),
  z.strictObject({
    k: z.literal('loose'),
    s,
    c: count,
    what: z.enum(['steal', 'block']),
    ...flight,
  }),
  /** How things stand after word `c`, for whoever has not heard the words. */
  z.strictObject({
    k: z.literal('now'),
    s,
    c: count,
    n: count,
    /** Who attacks, who had the ball last, and who has it. */
    ball: team,
    keeper: team,
    owner: team.optional(),
    cleared: z.boolean(),
    pair,
    log,
    ...flight,
  }),
]);
type Event = z.infer<typeof duelEvent>;
type Of<K extends Event['k']> = Extract<Event, { k: K }>;
type Word = Of<'check' | 'shot' | 'basket' | 'take' | 'loose'>;
type Timed = Word | Of<'begin' | 'now'>;

/** What comes from one computer. */
interface Wire {
  clock: Clock;
  /** Words that are shown when their time has come. */
  queue: Timed[];
  bodies: [BodyTrack, BodyTrack];
}
/** What this screen has shown of a body that is moved elsewhere. */
interface Seen {
  /** Whose words they were. */
  by: string;
  on: boolean;
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** From where he should be to where he is drawn; gone after a moment. */
  ex: number;
  ez: number;
  /** Number of his last motion, and when the last change of hands began. */
  act: number;
  motion: Motion | undefined;
  cross: number;
  how: Cross | undefined;
  /** For so long he has dribbled with the other hand than here (s). */
  wrong: number;
}

const nameOf = new Map<Motion, string>(),
  motionOf = new Map<string, Motion>();
for (const [name, m] of Object.entries(motions))
  if (typeof m === 'object' && 'contact' in m) {
    nameOf.set(m as Motion, name);
    motionOf.set(name, m as Motion);
  }
const near = (x: number) => Math.round(x * 1000) / 1000;
const nothing = () => undefined;
const told = {} as Shown;

export class SharedDuel extends Duel {
  /** Filled while the match for one is being built. */
  declare private lines: [Man[], Man[]];
  readonly room: SharedContext;
  /** The teams of the start: who has left keeps his place. */
  private readonly roster: [Member[], Member[]];
  /** Number of the last word about the ball, and of the last check. */
  c = 0;
  n = 0;
  log = '';
  private pair: [number, number] = [0, 0];
  /** Whoever had the ball last: his computer speaks for the ball. */
  private keeper: Man;
  /** Words that came before the one they follow. */
  private readonly early = new Map<number, Word>();
  private readonly heard = new Map<string, number>();
  private readonly wires = new Map<string, Wire>();
  private readonly seen = new Map<Man, Seen>();
  private readonly speeds = new Map<
    Man,
    { n: number; x: number; z: number; vx: number; vz: number }
  >();
  /** Your hand is on the loose ball; its keeper has not said yet that it is yours. */
  private wish: { m: Man; until: number } | undefined;
  private readonly labels: Names;
  private mouse: MouseAsk | undefined;
  private time = 0;
  private nextBody = 0;
  /** Who had the ball in the last picture, and how. */
  private readonly last: {
    m: Man | undefined;
    x: number;
    z: number;
    way: Cross | 'hands' | 'floor';
  } = { m: undefined, x: 0, z: 0, way: 'hands' };
  private nextHere = 0;
  private nextNow = 0;
  /** Since when the keeper speaks of words that have not come. */
  private lostSince: number | undefined;
  /** The last word was yours: you repeat it, also when the ball is his now. */
  private spoke = false;
  private sent = '';
  private asked = 0;
  /** Which ball it is, since when he has it, and the second that was counted last. */
  private readonly has = { c: -1, since: 0, told: 0 };
  /** For so long you stand with the ball in both hands (s). */
  private stands = 0;
  private readonly own: Team;
  /** First to so many points. */
  private readonly points: number;

  constructor(room: SharedContext) {
    super({
      ...room,
      // The walking player stays where he is: many play here at once.
      player: { ...room.player, teleport: nothing },
      cast: (id) => {
        const m = JSON.parse(id) as Member;
        const us = room.match.teams[teamOf(room)].some((o) => same(o, m));
        // The sleeves under the shirt never have the colour of the other team.
        return {
          ...(room.lookOf(m) ?? DEFAULT_AVATAR),
          outfitColor: us ? SLEEVES.us : SLEEVES.them,
        };
      },
    });
    this.room = room;
    this.roster = startOf(room);
    this.own = teamOf(room);
    this.keeper = this.you;
    this.labels = new Names(this.stage.root);
    for (const m of room.match.teams.flat())
      if ('id' in m && m.id !== room.you) hiddenFriends.add(m.id);
    const { choice } = room;
    this.level = LEVEL_IDS[choice?.('level') ?? FIRST.level] ?? 'normal';
    this.plan = LEVELS[this.level];
    this.points = POINTS[choice?.('points') ?? FIRST.points] ?? 11;
    this.match = newDuel(this.points);
    this.pair = this.nextPair();
    this.stand();
    this.keeper = this.man(this.sideOf(0));
    this.entrance.men = room.match.teams
      .flat()
      .every((m) => room.lookOf(m)?.body !== 'female');
    this.phase = 'walk';
    this.entrance.begin(this.you, this.them);
    this.owner = this.you;
    this.place = 'held';
    this.cut = true;
    this.tell(
      `${this.nameAt(this.own)} v ${this.nameAt(this.own ? 0 : 1)}`,
      `First to ${this.points}`,
      'plain',
      '',
      3,
    );
    room.onEvent((id, e) => this.listen(id, e));
    if (!room.watching) aimWithMouse(room);
    this.mouse = new MouseAsk(room);
  }
  // Called by the constructor of the match for one, before the fields are here.
  protected override people(): [Man, readonly Man[]] {
    const room = this.ctx as SharedContext;
    const own = teamOf(room);
    this.lines = [[], []];
    for (const t of [0, 1] as const) {
      const us = t === own;
      const kit = KITS[us ? 0 : 1];
      const team = room.match.teams[t];
      this.lines[t] = (team.length ? team : [{ bot: 1 }]).map(
        (m, i) =>
          new Man(
            us ? 'you' : 'them',
            this.stage.athlete(
              JSON.stringify(m),
              kit,
              COURT_EASY,
              us && !i ? 'you' : 'other',
              { color: kit, number: 10 + i },
              us ? PANTS.you : PANTS.them,
            ),
            room.random,
          ),
      );
    }
    const [you, ...more] = this.lines[own];
    return [you!, [...this.lines[own ? 0 : 1], ...more]];
  }
  /** No menu and no pause: all friends play on. */
  protected override menu() {}
  override escape() {
    return false;
  }

  // ----------------------------------------------------------------- friends

  private there(m: Member | undefined): m is { id: string } {
    if (!m || !('id' in m)) return false;
    const { you, present } = this.room;
    if (m.id === you) return true;
    const last = this.heard.get(m.id) ?? GATHER - SILENT;
    return present().has(m.id) && this.time - last < SILENT;
  }
  private teamOf(m: Man): Team {
    return m.side === 'you' ? this.own : this.own ? 0 : 1;
  }
  private sideOf(t: Team): Side {
    return t === this.own ? 'you' : 'them';
  }
  private memberOf(m: Man): Member | undefined {
    const t = this.teamOf(m);
    return this.roster[t][this.lines[t].indexOf(m)];
  }
  private nameAt(t: Team, i = this.pair[t]) {
    const m = this.roster[t][i];
    return this.there(m) ? this.room.nameOf(m) : 'Computer';
  }
  /** Whose computer moves this one of the two. */
  private mover(m: Man): string {
    const own = this.memberOf(m);
    if (this.there(own)) return own.id;
    const other = this.memberOf(m === this.you ? this.them : this.you);
    if (this.there(other)) return other.id;
    const all = this.roster.flat().filter((x) => this.there(x)) as {
      id: string;
    }[];
    return all[0]?.id ?? this.room.you;
  }
  private moves(m: Man) {
    return !this.room.watching && this.mover(m) === this.room.you;
  }
  protected override fixed(m: Man) {
    return !this.moves(m);
  }
  private teamName(t: Team) {
    return this.room.teamNames?.[t] ?? TEAM[t];
  }
  /** Everybody sees which side is his own. */
  private inScore(t: Team) {
    return sideName(this.room, t, this.own);
  }
  /** One alone has his own name, more of them that of the team. */
  private called(t: Team) {
    return this.roster[t].length > 1 ? this.teamName(t) : this.nameAt(t, 0);
  }
  /** You are one of the two. */
  get active() {
    const m = this.memberOf(this.you);
    return m !== undefined && 'id' in m && m.id === this.room.you;
  }
  private get leads() {
    return this.moves(this.keeper);
  }
  protected override get robot() {
    return !this.there(this.memberOf(this.them));
  }

  /** The next two; who has left is passed over. */
  private nextPair(n = this.log.length / 2): [number, number] {
    const { picks } = this.room.match;
    const at = (t: Team) => {
      const line = this.roster[t];
      const size = Math.max(1, line.length);
      const first = placeFor(picks, t, 'play', n, n, size);
      for (let k = 0; k < size; k += 1)
        if (this.there(line[(first + k) % size])) return (first + k) % size;
      return first;
    };
    return [at(0), at(1)];
  }
  /** The two go on, the others watch from the side. */
  private stand() {
    const { stage, hoop, lines, pair, own } = this;
    this.you = lines[own][pair[own]] ?? lines[own][0]!;
    const far = own ? 0 : 1;
    this.them = lines[far][pair[far]] ?? lines[far][0]!;
    this.foe = {
      ...FOES[0]!,
      name: this.nameAt(far),
      ...(this.robot ? {} : { feet: 1, shot: 1, block: 1, hands: 1 }),
    };
    for (const line of lines)
      line.forEach((m, i) => {
        m.who.root.visible = true;
        if (m === this.you || m === this.them) return;
        m.reset();
        const b = (m.side === 'you' ? -1 : 1) * (stage.court.width / 2 - 0.6);
        const a = hoop.a - 7 - i;
        const p = stage.p(a, b, 0, m.way);
        m.who.place(p.x, stage.court.y, p.z, stage.yawTo(a, b, hoop.a - 4, 0));
      });
  }

  // ------------------------------------------------------------------- words

  private send(e: Event) {
    this.room.send(e);
  }
  private listen(id: string, raw: unknown) {
    const parsed = duelEvent.safeParse(raw);
    if (!parsed.success) return;
    const member = this.roster.flat().some((m) => 'id' in m && m.id === id);
    if (!member || id === this.room.you) return;
    this.heard.set(id, this.time);
    const e = parsed.data;
    switch (e.k) {
      case 'here':
        return;
      case 'me': {
        const { clock, bodies } = this.wireOf(id);
        let before: number | undefined;
        for (const { team, ...stand } of e.b)
          before = bodies[team].push(e.s, e.n, stand);
        // Between two bodies he is known exactly, and well for a moment more:
        // half of the way to the next one he goes on without it.
        clock.hear(this.time, (e.s + (before ?? e.s)) / 2);
        return;
      }
      case 'fool': {
        const { you } = this;
        if (!this.active || e.n !== this.n || this.phase !== 'live') return;
        you.stun = e.stun;
        [you.who.vx, you.who.vz] = e.v;
        const act = e.act && motionOf.get(e.act);
        if (act) you.h.act(act);
        this.say('He fooled you: get back in front', 1.4);
        return;
      }
      case 'ask':
        this.answer(id, e);
        return;
      default: {
        const { clock, queue } = this.wireOf(id);
        clock.hear(this.time, e.s);
        let i = queue.length;
        while (i > 0 && queue[i - 1]!.s > e.s) i -= 1;
        queue.splice(i, 0, e);
        if (this.mine(e)) for (const w of queue.splice(0)) this.hear(id, w);
      }
    }
  }
  private wireOf(id: string): Wire {
    let wire = this.wires.get(id);
    if (!wire) {
      const { watches, plays } = LATER;
      wire = {
        clock: new Clock(this.room.watching ? watches : plays),
        queue: [],
        bodies: [new BodyTrack(), new BodyTrack()],
      };
      this.wires.set(id, wire);
    }
    return wire;
  }
  /** The answer to what your own hand did: it must not wait. */
  private mine(e: Timed) {
    if (!this.active) return false;
    if (e.k === 'take') return this.sideOf(e.team) === 'you';
    return e.k === 'loose' && this.keeper !== this.you;
  }
  /** What the others have said is heard when their clock comes to it. */
  private playback(dt: number) {
    for (const [id, { clock, queue }] of this.wires) {
      clock.tick(dt, this.time);
      while (queue.length) {
        const e = queue[0]!;
        const late = clock.shown - e.s;
        // The word before it may come from somebody else, on a slower line.
        if (late < 0 || (e.k === 'begin' && e.c > this.c && late < 0.5)) break;
        queue.shift();
        this.hear(id, e);
      }
    }
  }
  private hear(id: string, e: Timed) {
    if (e.k === 'now') this.adopt(id, e);
    else if (e.k !== 'begin') {
      if (e.c <= this.c) return;
      this.early.set(e.c, e);
      this.heed();
    } else {
      const m = this.man(this.sideOf(e.team));
      if (e.c !== this.c) return;
      if (this.phase === 'check') this.hurry();
      if (this.owner === m && !m.shot) this.raise(m, e.how);
    }
  }
  /** Whoever comes in the middle, or has lost words, goes on from here. */
  private adopt(id: string, e: Of<'now'>) {
    const { f } = this;
    if (e.c < this.c) return;
    if (e.c === this.c) {
      // While the line was cut each played on by himself, and both came to the
      // same number: what the first of the list says counts.
      const other = e.log !== this.log || e.keeper !== this.teamOf(this.keeper);
      if (!other || this.placeOf(id) > this.placeOf(this.room.you)) return;
    } else if (
      !this.room.watching &&
      (this.lostSince ??= this.time) > this.time - LOST
    )
      return;
    // After a cut line both may have come to the same number by themselves.
    if (e.n !== this.n || e.log !== this.log) {
      this.c = e.n;
      this.open(e.ball, e.pair, e.log);
    }
    this.c = e.c;
    this.spoke = false;
    this.lostSince = undefined;
    for (const c of this.early.keys()) if (c <= e.c) this.early.delete(c);
    this.wish = undefined;
    // It was the last basket that was missed.
    if (winnerOf(this.match)) return this.goOn();
    this.phase = 'live';
    this.t = 0;
    this.attack = this.sideOf(e.ball);
    this.keeper = this.man(this.sideOf(e.keeper));
    this.from = undefined;
    f.place(...e.p);
    f.launch(...e.v, ...e.w);
    if (e.owner === undefined) {
      this.owner = undefined;
      this.place = 'loose';
      for (const m of this.men) m.h.pose = 'free';
    } else this.take(this.man(this.sideOf(e.owner)), 0.1);
    this.cleared = e.cleared;
  }
  /** In the list of all players; who only watches comes last. */
  private placeOf(id: string) {
    const i = this.roster.flat().findIndex((m) => 'id' in m && m.id === id);
    return i < 0 ? Infinity : i;
  }
  private raise(m: Man, how: z.infer<typeof shotStart>) {
    m.h.side = how.side;
    m.begin(how.kind, how.metres, how.outside, NO_ZONE, how.pressure);
  }
  private manOf(id: string) {
    return [this.you, this.them].find((m) => {
      const who = this.memberOf(m);
      return who && 'id' in who && who.id === id;
    });
  }
  /** Words in their order. A new ball needs nothing of what was before it. */
  private heed() {
    const { early } = this;
    for (const [c, e] of early)
      if (e.k === 'check' && c > this.c) this.c = c - 1;
    for (;;) {
      const e = early.get(this.c + 1);
      if (!e) break;
      early.delete(e.c);
      this.c = e.c;
      this.spoke = false;
      this.lostSince = undefined;
      this.apply(e);
    }
    for (const c of early.keys()) if (c <= this.c) early.delete(c);
  }
  private apply(e: Word) {
    const { f, owner } = this;
    this.wish = undefined;
    if (e.k === 'check') {
      this.open(e.ball, e.pair, e.log);
      if (e.late) this.tellLate();
      return;
    }
    // While the line was cut a basket fell only here: what he says is about a ball
    // that does not exist here. His next check or `now` brings both together.
    if (this.phase === 'score' || this.phase === 'replay') return;
    // Your own throw to him may still be in the air here.
    if (this.phase === 'check') this.hurry();
    if (e.k === 'take') {
      const m = this.man(this.sideOf(e.team));
      super.got(m, 0.16);
      this.keeper = m;
      return;
    }
    if (e.k === 'basket') {
      if (!this.from) return;
      this.touched = !e.clean;
      this.basketBy(this.from.man, this.from.points);
      return;
    }
    const fly = () => {
      // From the hand as it is drawn here to where it was there.
      const { off } = this;
      off.set(f.x - e.p[0], f.y - e.p[1], f.z - e.p[2]);
      if (off.length() > 1) off.set(0, 0, 0);
      f.place(...e.p);
      f.launch(...e.v, ...e.w);
    };
    if (e.k === 'shot') {
      if (!owner) return;
      if (!owner.shot) this.raise(owner, e.how);
      const shot = owner.shot!;
      shot.at = e.at;
      shot.outcome = { timing: e.timing, good: false, long: 0 };
      owner.who.rate = 1;
      owner.who.t = Math.max(owner.who.t, shot.motion.contact);
      owner.shy = 0.5;
      this.owner = undefined;
      this.flying = 0;
      this.touched = false;
      this.from = { man: owner, shot, points: shot.outside ? 3 : 2 };
      this.place = 'shot';
      fly();
      this.stage.sound('swing', f, { strength: 0.25 });
      // Whoever jumped here at the right moment has blocked it.
      const guard = this.rival(owner);
      if (this.moves(guard) && super.stops(owner, shot))
        this.send({ k: 'ask', c: this.c, what: 'swat' });
      return;
    }
    const had = this.keeper;
    this.owner = undefined;
    if (had.shot) had.shot.at ??= 1;
    had.who.rate = 1;
    if (e.what === 'steal') super.steals(this.rival(had), had);
    else super.swat(had);
    fly();
  }
  /** Somebody else has his hand on the ball that is yours to decide. */
  private answer(id: string, e: Of<'ask'>) {
    const m = this.manOf(id);
    if (!m || !this.leads || e.c !== this.c || this.phase !== 'live') return;
    if (e.what === 'grab') {
      // He is drawn a moment late: the ball needs so long to his hands.
      if (!this.owner && this.toGet) this.got(m, 0.3);
    } else if (e.what === 'steal') {
      const { owner } = this;
      if (owner && owner !== m && !owner.shot) this.steals(m, owner);
    } else if (this.place === 'shot' && this.from && this.from.man !== m)
      this.swat(this.from.man);
  }

  // ---------------------------------------------------------------- the ball

  /** Only the keeper begins a new ball; the others wait for his word. */
  protected override check(ball: Side, late = false) {
    if (!this.leads || !this.ready) return;
    // The first ball is for the first team, on every screen.
    const t = this.n ? this.teamOf(this.man(ball)) : 0;
    const { log } = this;
    const pair = this.nextPair();
    this.count();
    this.send({
      k: 'check',
      s: this.stamp,
      c: this.c,
      ball: t,
      pair,
      log,
      ...(late ? { late } : {}),
    });
    this.open(t, pair, log);
    if (late) this.tellLate();
  }
  private tellLate() {
    const ball = this.man(this.attack);
    const mine = ball === this.you && this.active;
    this.tell(
      'Time is up',
      mine ? 'Your ball' : `Ball for ${this.nameAt(this.teamOf(ball))}`,
      'plain',
      '',
      1.8,
    );
  }
  /**
   * Between friends no computer shoots after a while: without a limit the match
   * could stand still for ever. Everybody counts, the keeper decides.
   */
  private limit() {
    const { has, owner, phase } = this;
    // Whoever plays alone against the computer has all the time he wants.
    const friends = this.roster.flat().filter((m) => this.there(m)).length > 1;
    if (!friends || phase !== 'live' || !owner || has.c !== this.c) {
      has.c = this.c;
      has.since = this.time;
      has.told = COUNTED + 1;
      return;
    }
    if (owner.shot) return;
    const left = LIMIT - this.time + has.since;
    if (left <= 0) {
      this.check(otherSide(this.attack), true);
      return;
    }
    const n = Math.ceil(left);
    if (n >= has.told) return;
    has.told = n;
    const mine = owner === this.you && this.active;
    this.say(`${mine ? 'Shoot' : 'Time to shoot'}: ${n} s`, 1.1);
  }
  /** The own clock, for the others. */
  private get stamp() {
    return near(this.time);
  }
  private get ready() {
    return (
      this.time > GATHER ||
      this.n > 0 ||
      this.roster
        .flat()
        .every(
          (m) =>
            !('id' in m) ||
            m.id === this.room.you ||
            !this.room.present().has(m.id) ||
            this.heard.has(m.id),
        )
    );
  }
  private open(t: Team, pair: [number, number], log: string) {
    this.log = log;
    this.match = newDuel(this.points);
    for (let i = 0; i < log.length; i += 2) {
      const by = this.sideOf(log[i] === 'a' ? 0 : 1);
      this.match[by] += Number(log[i + 1]);
      this.match.marks.push(by);
    }
    this.n = this.c;
    this.pair = pair;
    this.seen.clear();
    this.wish = undefined;
    this.asked = 0;
    this.stand();
    const ball = this.sideOf(t);
    super.check(ball);
    this.keeper = this.man(ball);
  }
  /** The ball of the check is in his hands at once. */
  private hurry() {
    this.take(this.man(this.attack), 0.12);
    this.phase = 'live';
    this.t = 0;
  }
  protected override got(m: Man, soft: number) {
    if (this.leads) {
      const rebound = Boolean(this.from);
      super.got(m, soft);
      this.count();
      this.send({
        k: 'take',
        s: this.stamp,
        c: this.c,
        team: this.teamOf(m),
        rebound,
      });
      this.keeper = m;
    } else if (this.time > this.asked) {
      this.asked = this.time + 0.3;
      this.send({ k: 'ask', c: this.c, what: 'grab' });
      // It stays in the hand until the answer is here.
      const { f } = this;
      this.wish = { m, until: this.time + WISH };
      this.caught.set(f.x, f.y, f.z);
      this.glue = soft;
    }
  }
  /** From the dribble into both hands and back it goes quickly, and does not jump. */
  protected override handles(m: Man) {
    const { h, who } = m;
    const way =
      h.pose !== 'dribble' || who.busy ? 'hands' : (h.cross ?? 'floor');
    const { last, f } = this;
    if (last.m === m && way !== last.way && this.glue < PICKUP) {
      this.caught.set(f.x, f.y, f.z);
      this.glue = PICKUP;
    }
    // On its way it runs along with him.
    if (last.m === m && this.glue > 0) {
      this.caught.x += m.at.x - last.x;
      this.caught.z += m.at.z - last.z;
    }
    last.x = m.at.x;
    last.z = m.at.z;
    last.m = m;
    last.way = way;
  }
  protected override get holder() {
    return this.owner ?? this.wish?.m;
  }
  protected override grabs(m: Man) {
    if (this.moves(m) && !this.wish) super.grabs(m);
  }
  protected override steals(m: Man, o: Man) {
    if (this.leads) {
      super.steals(m, o);
      this.tellLoose('steal');
    } else this.send({ k: 'ask', c: this.c, what: 'steal' });
  }
  protected override stops(m: Man, shot: Shot) {
    // A friend says himself whether his jump was in time.
    return this.moves(this.rival(m)) && super.stops(m, shot);
  }
  protected override swat(m: Man) {
    super.swat(m);
    this.tellLoose('block');
  }
  private tellLoose(what: 'steal' | 'block') {
    this.count();
    this.send({
      k: 'loose',
      s: this.stamp,
      c: this.c,
      what,
      ...this.flight(),
    });
  }
  /** The next word is yours. */
  private count() {
    this.c += 1;
    this.spoke = true;
  }
  private flight() {
    const { x, y, z: h, vx, vy, vz, wx, wy, wz } = this.f;
    return {
      p: [x, y, h] as [number, number, number],
      v: [vx, vy, vz] as [number, number, number],
      w: [wx, wy, wz] as [number, number, number],
    };
  }
  protected override shoot(m: Man, plan?: number) {
    super.shoot(m, plan);
    this.send({
      k: 'begin',
      s: this.stamp,
      c: this.c,
      team: this.teamOf(m),
      how: howOf(m),
    });
  }
  protected override letGo(m: Man) {
    const shot = m.shot!;
    if (!this.moves(m)) return;
    const { c } = this;
    const how = howOf(m);
    super.letGo(m);
    // A computer's hand may have been on it at once: that word has gone out.
    if (this.owner || this.c !== c) return;
    this.count();
    this.send({
      k: 'shot',
      s: this.stamp,
      c: this.c,
      how,
      at: shot.at!,
      timing: shot.outcome!.timing,
      ...this.flight(),
    });
  }
  protected override score(by: Man, points: number) {
    if (!this.leads) {
      // His word is on its way: until then the ball just falls.
      this.place = 'dead';
      return;
    }
    this.count();
    this.send({
      k: 'basket',
      s: this.stamp,
      c: this.c,
      clean: !this.touched,
    });
    this.basketBy(by, points);
  }
  private basketBy(by: Man, points: number) {
    this.log += (this.teamOf(by) ? 'b' : 'a') + String(points);
    super.score(by, points);
  }
  // -------------------------------------------------------------- the bodies

  protected override play(dt: number) {
    if (!this.active) {
      this.follow(dt, this.you);
      return;
    }
    super.play(dt);
    const { you } = this;
    const { h, who } = you;
    const both = this.owner === you && h.pose === 'hold' && !who.busy;
    this.stands = both && !you.shot ? this.stands + dt : 0;
    if (this.stands > STANDS && !this.robot) h.put(h.side);
  }
  protected override think(dt: number) {
    if (this.robot && this.moves(this.them)) super.think(dt);
    else this.follow(dt, this.them);
  }
  /** A friend's body goes where he says it is, and does what he does. */
  private follow(dt: number, m: Man) {
    const { who, h, shot } = m;
    if (shot) {
      const { contact } = shot.motion;
      shot.t += dt;
      // He hangs in the air until his word comes that the hand is open.
      if (shot.at === undefined && who.t > contact - 0.02) {
        who.t = contact - 0.01;
        who.rate = 0;
      }
      if (this.owner !== m && !who.busy) m.shot = undefined;
    }
    const by = this.mover(m);
    const wire = this.wires.get(by);
    const track = wire?.bodies[this.teamOf(m)];
    const now = wire?.clock.shown ?? 0;
    const seen = this.seenOf(m, by);
    if (!track?.at(now, this.n, told)) {
      seen.on = false;
      who.push(dt, 0, 0, 10);
      return;
    }
    this.carry(dt, m, seen);
    who.look.set(this.f.x, this.f.y, this.f.z);
    h.low = told.low;
    h.up = told.up;
    if (told.stand.stun) m.stun = Math.max(m.stun, 0.15);
    if (this.owner === m) this.cleared ||= this.isOutside(m.at);
    this.begins(m, seen, track, now);
    const { pose, side, cross } = told.stand;
    if (m.shot || (h.cross && h.pose === 'dribble' && pose === 'dribble'))
      return;
    if (pose !== 'dribble') h.pose = pose;
    else if (h.pose !== 'dribble') h.put(side);
    if (cross || side === h.side) seen.wrong = 0;
    else if (h.pose !== 'dribble') h.side = side;
    else if ((seen.wrong += dt) > WRONG) {
      // His change of hands was missed: the ball goes over now, it does not jump.
      h.switchHand('front');
      seen.wrong = 0;
    }
  }
  private seenOf(m: Man, by: string): Seen {
    let seen = this.seen.get(m);
    if (seen?.by !== by) {
      const start = { x: 0, z: 0, vx: 0, vz: 0, ex: 0, ez: 0 };
      seen = {
        by,
        on: false,
        ...start,
        act: -1,
        motion: undefined,
        cross: -Infinity,
        how: undefined,
        wrong: 0,
      };
      this.seen.set(m, seen);
    }
    return seen;
  }
  /** Along his way (`told`); what turns out to be wrong goes away softly. */
  private carry(dt: number, m: Man, seen: Seen) {
    const { who, at, h } = m;
    const { x, z, vx, vz } = told;
    if (!seen.on) {
      seen.ex = at.x - x;
      seen.ez = at.z - z;
    } else {
      const dx = x - seen.x - ((seen.vx + vx) / 2) * dt,
        dz = z - seen.z - ((seen.vz + vz) / 2) * dt;
      if (Math.hypot(dx, dz) > 0.02 + 12 * dt * dt) {
        seen.ex -= dx;
        seen.ez -= dz;
      }
    }
    seen.on = true;
    Object.assign(seen, { x, z, vx, vz });
    if (Math.hypot(seen.ex, seen.ez) > FAR) seen.ex = seen.ez = 0;
    const left = Math.exp(-SOFT * dt);
    seen.ex *= left;
    seen.ez *= left;
    who.push(dt, vx - seen.ex * SOFT, vz - seen.ez * SOFT, 60);
    at.x = x + seen.ex;
    at.z = z + seen.ez;
    const turn = turned(told.yaw + h.spin - who.yaw);
    who.yaw += clamp(turn, -TURN * dt, TURN * dt);
  }
  /**
   * Motions and changes of hands begin when he began them: the word about them
   * is known here before its time has come.
   */
  private begins(m: Man, seen: Seen, { list }: BodyTrack, now: number) {
    const { who, h } = m;
    for (const { s, n, stand } of list) {
      if (n !== this.n) continue;
      const { cross, act, side } = stand;
      if (cross) {
        const [how, share] = cross;
        const start = s - share * CROSS[how];
        const again = how === seen.how ? 0.3 : 0.05;
        if (start <= now && start > seen.cross + again) {
          seen.how = how;
          seen.cross = start;
          if (h.pose !== 'dribble') h.put(side);
          h.cross = undefined;
          h.side = side;
          h.switchHand(how);
          h.crossed = clamp((now - start) / CROSS[how], 0, 0.9);
        }
      }
      if (!act || act[1] <= seen.act) continue;
      const [name, nth, t, rate] = act;
      const at = (now - s) * rate + t;
      if (at < 0) continue;
      seen.act = nth;
      const motion = motionOf.get(name);
      // Half of a motion looks worse than none.
      if (!motion || at > HALF) continue;
      // Begun here already: you made him fall.
      const own = who.motion !== seen.motion ? who.motion : undefined;
      if (own === motion && Math.abs(who.t - at) < 0.8) continue;
      // What he did before that comes too late.
      if (own && m.stun > 0) continue;
      seen.motion = motion;
      if (this.owner !== m) m.shot = undefined;
      if (!m.shot) h.act(motion, at, rate);
    }
  }
  /** How fast the bodies here really go: pushed away or at a wall one runs and stays. */
  private measure(dt: number) {
    for (const m of [this.you, this.them]) {
      const { x, z } = m.at;
      const was = this.speeds.get(m);
      if (!was || was.n !== this.n) {
        this.speeds.set(m, { n: this.n, x, z, vx: 0, vz: 0 });
        continue;
      }
      was.vx += ((x - was.x) / dt - was.vx) * 0.5;
      was.vz += ((z - was.z) / dt - was.vz) * 0.5;
      was.x = x;
      was.z = z;
    }
  }
  private tellBodies() {
    const men = [this.you, this.them].filter((m) => this.moves(m));
    const news = men
      .map(({ h, shot }) => [h.acts, h.pose, h.cross, !shot])
      .join();
    if (!men.length || (this.time < this.nextBody && news === this.sent))
      return;
    this.nextBody = this.time + BODY;
    this.sent = news;
    this.send({
      k: 'me',
      s: this.stamp,
      n: this.n,
      b: men.map((m) => this.bodyOf(m)),
    });
  }
  private bodyOf(m: Man): Of<'me'>['b'][number] {
    const { who, h, shot, at } = m;
    const speed = this.speeds.get(m) ?? who;
    // A shot has words of its own.
    const act = shot || !who.motion ? undefined : nameOf.get(who.motion);
    return {
      team: this.teamOf(m),
      at: [
        near(at.x),
        near(at.z),
        near(turned(who.yaw - h.spin)),
        near(speed.vx),
        near(speed.vz),
      ],
      pose: h.pose,
      side: h.side,
      ...(h.low ? { low: near(h.low) } : {}),
      ...(h.up ? { up: near(h.up) } : {}),
      // One that was broken off stays there without the dribble.
      ...(h.cross && h.pose === 'dribble'
        ? { cross: [h.cross, near(h.crossed)] }
        : {}),
      ...(act ? { act: [act, h.acts, near(who.t), near(who.rate)] } : {}),
      ...(m.stun > 0 ? { stun: true } : {}),
    };
  }
  /** How things stand: whoever comes in the middle needs no other word. */
  private tellNow() {
    if (!(this.leads || this.spoke) || this.time < this.nextNow) return;
    this.nextNow = this.time + NOW;
    const { owner } = this;
    this.send({
      k: 'now',
      s: this.stamp,
      c: this.c,
      n: this.n,
      ball: this.teamOf(this.man(this.attack)),
      keeper: this.teamOf(this.keeper),
      ...(owner ? { owner: this.teamOf(owner) } : {}),
      cleared: this.cleared,
      pair: this.pair,
      log: this.log,
      ...this.flight(),
    });
  }
  /** Those who wait for their turn look at the ball, and are glad with their team. */
  private rest(dt: number) {
    const { f, stage } = this;
    let spot = 3;
    for (const line of this.lines)
      for (const m of line) {
        if (m === this.you || m === this.them) continue;
        const { who } = m;
        who.push(dt, 0, 0);
        who.look.set(f.x, f.y, f.z);
        m.h.update(dt);
        if (spot < 5)
          stage.spots.put(
            spot++,
            who.at.x,
            stage.court.y,
            who.at.z,
            0.34,
            who.hop,
            0.34,
          );
      }
  }

  override update(dt: number) {
    this.time += dt;
    if (this.time >= this.nextHere) {
      this.nextHere = this.time + 2;
      this.send({ k: 'here' });
    }
    this.playback(dt);
    if (this.wish && this.time > this.wish.until) {
      this.wish = undefined;
      this.f.launch(0, 0, 0);
    }
    if (!this.holder) this.last.m = undefined;
    this.rest(dt);
    const keeper = this.memberOf(this.keeper);
    const gone = this.n > 0 && keeper && 'id' in keeper && !this.there(keeper);
    super.update(dt);
    this.limit();
    if (this.phase === 'live') {
      this.measure(dt);
      this.tellBodies();
    }
    // The last basket is told again and again: no other word comes after it.
    if (this.phase === 'live' || (this.n && winnerOf(this.match)))
      this.tellNow();
    // The keeper has left, or one of the two: a new ball for the same side.
    const lost = [this.you, this.them].some((m) => {
      const who = this.memberOf(m);
      return who && 'id' in who && !this.there(who);
    });
    if (
      (gone || lost) &&
      this.leads &&
      this.phase === 'live' &&
      String(this.nextPair()) !== String(this.pair)
    )
      this.check(this.attack);
    else if (gone && this.leads && this.phase === 'live' && !this.owner)
      this.check(otherSide(this.attack));
    this.name();
  }
  private name() {
    this.lines.forEach((line, t) =>
      line.forEach((m, i) =>
        this.labels.put(m.who.root, this.nameAt(t as Team, i)),
      ),
    );
    this.labels.update(this.ctx.camera);
  }

  // ------------------------------------------------------------------ screen

  turnSign(): TurnSign | undefined {
    const { roster, own, pair, phase, log } = this;
    if (roster[0].length < 2 && roster[1].length < 2) return undefined;
    if (phase === 'end') return undefined;
    const n =
      log.length / 2 + (phase === 'score' || phase === 'replay' ? 0 : 1);
    const next = this.nextPair(n);
    const line = (p: [number, number]) =>
      `${this.nameAt(0, p[0])} against ${this.nameAt(1, p[1])}`;
    const mine = roster[own].findIndex(
      (m) => 'id' in m && m.id === this.room.you,
    );
    return {
      now: line(pair),
      next: `${line(next)}, after this basket`,
      you: pair[own] === mine ? 'now' : next[own] === mine ? 'next' : undefined,
      pick: {
        does: 'plays next for your team',
        who: next[own],
        size: roster[own].length,
        order: { team: own, role: 'play', from: n, n },
        open: true,
      },
    };
  }
  protected override speak(m: Moment) {
    if (this.active) return super.speak(m);
    const by = 'by' in m ? this.nameAt(this.teamOf(this.man(m.by))) : '';
    const sort = 'by' in m && m.by === 'you' ? 'is-us' : 'is-them';
    switch (m.what) {
      case 'basket':
        return this.tell(
          m.points === 3 ? 'Three!' : m.clean ? 'Swish!' : `+${m.points}`,
          `${by}: ${KIND_WORD[m.kind].toLowerCase()}`,
          'plain',
          sort,
          1.7,
        );
      case 'block':
        return this.tell('Blocked!', by, 'plain', '', 1.4);
      case 'steal':
        return this.tell('Stolen!', by, 'plain', '', 1.3);
      case 'rebound':
        return this.say(`${by} has the rebound`, 1.4);
      case 'check':
        return this.say(
          `${this.nameAt(this.teamOf(this.man(m.ball)))} has the ball`,
        );
      default:
    }
  }
  protected override moment(m: Moment) {
    super.moment(m);
    if (m.what === 'basket')
      for (const line of this.lines)
        for (const o of line)
          if (o !== this.you && o !== this.them && o.side === m.by) o.joy();
    if (m.what !== 'cross' || !m.fooled || this.robot) return;
    const { stun, who } = this.them;
    const act = m.fell && who.motion && nameOf.get(who.motion);
    this.send({
      k: 'fool',
      n: this.n,
      stun,
      v: [near(who.vx), near(who.vz)],
      ...(act ? { act } : {}),
    });
  }
  protected override names(): [[string, string], [string, string]] {
    const { own } = this;
    const far = own ? 0 : 1;
    return [
      [this.inScore(own), this.nameAt(own)],
      [this.teamName(far), this.nameAt(far)],
    ];
  }
  protected override wins(won: Side) {
    const t = this.teamOf(this.man(won));
    return won === 'you' && this.active && this.roster[t].length < 2
      ? 'You win!'
      : `${this.called(t)} wins`;
  }
  protected override words() {
    super.words();
    if (this.phase === 'walk') return;
    if (!this.active) this.screen.keys([]);
    else if (this.mouse?.missing) this.screen.keys([CLICK]);
  }

  private readonly seat = { a: 0, b: 0, set: false };
  /** Whoever does not play sees the half court from the side, where he stands. */
  protected override aside(dt: number, at: Vector3, look: Vector3) {
    const { stage, hoop, phase, seat, you, them, f } = this;
    if (this.active || !/check|live|score/.test(phase)) {
      seat.set = false;
      return undefined;
    }
    const x = (you.at.x + them.at.x + f.x) / 3,
      z = (you.at.z + them.at.z + f.z) / 3;
    const a = clamp(stage.a(x, z), hoop.a - 9, hoop.a - 2) * 0.65,
      b = clamp(stage.b(x, z), -3, 3) * 0.5;
    const k = seat.set ? 1 - Math.exp(-2.5 * dt) : 1;
    seat.a += (a + (hoop.a - 3.4) * 0.35 - seat.a) * k;
    seat.b += (b - seat.b) * k;
    seat.set = true;
    const half = stage.court.width / 2;
    stage.p(hoop.a - 5 + (seat.a - hoop.a + 4.5) * 0.4, -half + 0.2, 2.7, at);
    inside(stage.court, at, 0.35);
    stage.p(seat.a, seat.b, 1.35, look);
    return 56;
  }

  override hud(): MiniGameHud {
    const hud = super.hud();
    const { watching } = this.room;
    const { you, them, to } = this.match;
    const [a, b] = this.own ? [them, you] : [you, them];
    const leave = ['Esc', watching ? 'stop watching' : 'leave'] as const;
    const ball = this.nameAt(this.teamOf(this.man(this.attack)));
    return {
      ...hud,
      score: `${this.inScore(0)} ${a} – ${b} ${this.inScore(1)}`,
      ...(this.active
        ? {}
        : { status: `First to ${to} · ${ball} has the ball` }),
      keys: this.active
        ? [...(hud.keys ?? []).filter((k) => k[0] !== 'Esc'), leave]
        : [leave],
      help: this.active
        ? (hud.help ?? '').replace('Esc pause', 'Esc: leave')
        : watching
          ? 'You watch · Esc: stop watching'
          : 'You watch: your turn comes · Esc: leave',
    };
  }
  protected override finish() {
    super.finish();
    const { you, them } = this.match;
    const { own } = this;
    const far = own ? 0 : 1;
    if (this.room.watching)
      this.done = {
        summary: `${this.called(own)} ${you > them ? 'won' : 'lost'} ${you}–${them} against ${this.called(far)}`,
        score: { you, them },
      };
    else if (this.roster.some((t) => t.length > 1))
      this.done = {
        summary: `Your team ${you > them ? 'won' : 'lost'} ${you}–${them}`,
        score: { you, them },
      };
  }
  override dispose() {
    for (const m of this.roster.flat())
      if ('id' in m) hiddenFriends.delete(m.id);
    this.labels.dispose();
    this.mouse?.dispose();
    super.dispose();
  }
}

const same = (a: Member, b: Member) =>
  'id' in a ? 'id' in b && a.id === b.id : 'bot' in b && a.bot === b.bot;
/** A mistake of his place on this screen goes away at this rate; more metres are a jump. */
const SOFT = 9,
  FAR = 2.5;
/** A motion that is known only so late is not shown (s). */
const HALF = 0.35;
/** The other hand for longer than this is not only the line (s). */
const WRONG = 0.15;
/** The ball goes from the floor to both hands in this time (s). */
const PICKUP = 0.18;
/** Nobody turns faster than this (rad/s). */
const TURN = 18;
/** Blue and red, as the shirts. */
const SLEEVES = { us: OUTFIT_COLORS[0], them: OUTFIT_COLORS[2] };
const NO_ZONE: Shot['zone'] = { green: [0, 0], fair: [0, 0] };
const howOf = (m: Man): z.infer<typeof shotStart> => {
  const { kind, metres, outside, pressure } = m.shot!;
  return { kind, metres, outside, pressure, side: m.h.side };
};
const teamOf = (room: SharedContext): Team =>
  room.match.teams[1].some((m) => 'id' in m && m.id === room.you) ? 1 : 0;
const startOf = ({ match }: SharedContext): [Member[], Member[]] => [
  match.teams[0].length ? [...match.teams[0]] : [{ bot: 1 }],
  match.teams[1].length ? [...match.teams[1]] : [{ bot: 1 }],
];
