import { z } from 'zod';
import { Duel, KITS, PANTS } from '../../minigames/basketball/duel';
import {
  LEVELS,
  newDuel,
  otherSide,
} from '../../minigames/basketball/duel-rules';
import type { Side } from '../../minigames/basketball/duel-rules';
import { Man } from '../../minigames/basketball/man';
import type { Shot } from '../../minigames/basketball/man';
import type { Moment } from '../../minigames/basketball/moments';
import { FOES } from '../../minigames/basketball/people';
import type { Motion } from '../../minigames/sports/athlete';
import * as motions from '../../minigames/sports/motion-basketball';
import { COURT_EASY } from '../../minigames/sports/motion-basketball';
import type { MiniGameHud } from '../../minigames/types';
import { aimWithMouse } from '../../state/mouse-lock';
import { DEFAULT_AVATAR, OUTFIT_COLORS } from '../../systems/save';
import type { SharedContext } from '../contract';
import type { Member } from '../protocol';
import { hiddenFriends } from '../scene/hidden';
import { Names } from './names';
import { placeFor } from './order';
import type { TurnSign } from './order';
import type { Team } from './rally-rules';

// One against one for friends, on the match of the game for one. With more
// friends the next two come on after every basket. Everybody moves his own body
// and sends it. The ball has one "keeper": the computer of whoever had it last.
// Only the keeper says what becomes of the ball; every such word has a number,
// and the others ask him ("I have it", "blocked", "stolen"). So there is always
// one truth, and nobody has to be the server.

/** First to so many points. */
const POINTS = 11;
/** The own body is sent so often (s). */
const BODY = 0.07;
/** Nothing heard for so long: he is not there (s). */
const SILENT = 8;
/** The first ball waits so long for friends who are still loading (s). */
const GATHER = 14;

const num = z.number().min(-1e4).max(1e4);
const count = z.number().int().min(0).max(9999);
const three = z.tuple([num, num, num]);
const team = z.union([z.literal(0), z.literal(1)]);
const kind = z.enum(['jumper', 'fadeaway', 'layup', 'floater']);

/** A shot as it begins. */
const shotStart = z.strictObject({
  kind,
  metres: num,
  outside: z.boolean(),
  pressure: num,
  side: z.union([z.literal(1), z.literal(-1)]),
});

export const duelEvent = z.discriminatedUnion('k', [
  z.strictObject({ k: z.literal('here') }),
  /** The own body, of the ball after check `n`. */
  z.strictObject({
    k: z.literal('me'),
    team,
    n: count,
    at: z.tuple([num, num, num, num, num]),
    pose: z.enum(['free', 'hold', 'dribble', 'carry', 'guard', 'box', 'wait']),
    side: z.union([z.literal(1), z.literal(-1)]),
    low: num,
    up: num,
    cross: z.enum(['front', 'legs', 'back', 'spin']).optional(),
    /** What the body does, and since when. */
    act: z.string().max(30).optional(),
    t: num,
    stun: z.boolean(),
  }),
  /** The button is down for a shot. */
  z.strictObject({
    k: z.literal('begin'),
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
    c: count,
    ball: team,
    /** Who plays: places in the teams. */
    pair: z.tuple([count, count]),
    /** Baskets so far: team and points. */
    log: z
      .string()
      .max(80)
      .regex(/^([ab][23])*$/),
  }),
  z.strictObject({
    k: z.literal('shot'),
    c: count,
    how: shotStart,
    at: z.number().min(0).max(1),
    timing: z.enum(['perfect', 'good', 'early', 'late']),
    p: three,
    v: three,
    w: three,
  }),
  z.strictObject({ k: z.literal('basket'), c: count, clean: z.boolean() }),
  z.strictObject({
    k: z.literal('take'),
    c: count,
    team,
    rebound: z.boolean(),
  }),
  z.strictObject({
    k: z.literal('loose'),
    c: count,
    what: z.enum(['steal', 'block']),
    p: three,
    v: three,
    w: three,
  }),
]);
type Event = z.infer<typeof duelEvent>;
type Of<K extends Event['k']> = Extract<Event, { k: K }>;
type Word = Of<'check' | 'shot' | 'basket' | 'take' | 'loose'>;

const nameOf = new Map<Motion, string>(),
  motionOf = new Map<string, Motion>();
for (const [name, m] of Object.entries(motions))
  if (typeof m === 'object' && 'contact' in m) {
    nameOf.set(m as Motion, name);
    motionOf.set(name, m as Motion);
  }
const near = (x: number) => Math.round(x * 1000) / 1000;
const nothing = () => undefined;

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
  private readonly bodies = new Map<Man, { e: Of<'me'>; at: number }>();
  private readonly labels: Names;
  private time = 0;
  private nextBody = 0;
  private nextHere = 0;
  private sent = '';
  private asked = 0;
  private readonly own: Team;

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
    this.level = 'normal';
    this.plan = LEVELS.normal;
    this.match = newDuel(POINTS);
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
      `First to ${POINTS}`,
      'plain',
      '',
      3,
    );
    room.onEvent((id, e) => this.listen(id, e));
    aimWithMouse(room);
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
    return this.mover(m) === this.room.you;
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
      case 'me':
        if (e.n === this.n)
          this.bodies.set(this.man(this.sideOf(e.team)), { e, at: this.time });
        return;
      case 'begin': {
        const m = this.man(this.sideOf(e.team));
        if (e.c !== this.c) return;
        if (this.phase === 'check') this.hurry();
        if (this.owner === m && !m.shot) this.raise(m, e.how);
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
      default:
        if (e.c <= this.c) return;
        this.early.set(e.c, e);
        this.heed();
    }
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
      this.apply(e);
    }
    for (const c of early.keys()) if (c <= this.c) early.delete(c);
  }
  private apply(e: Word) {
    const { f, owner } = this;
    if (e.k === 'check') {
      this.open(e.ball, e.pair, e.log);
      return;
    }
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
      if (!this.owner && this.toGet) this.got(m, 0.16);
    } else if (e.what === 'steal') {
      const { owner } = this;
      if (owner && owner !== m && !owner.shot) this.steals(m, owner);
    } else if (this.place === 'shot' && this.from && this.from.man !== m)
      this.swat(this.from.man);
  }

  // ---------------------------------------------------------------- the ball

  /** Only the keeper begins a new ball; the others wait for his word. */
  protected override check(ball: Side) {
    if (!this.leads || !this.ready) return;
    // The first ball is for the first team, on every screen.
    const t = this.n ? this.teamOf(this.man(ball)) : 0;
    const { log } = this;
    const pair = this.nextPair();
    this.c += 1;
    this.send({ k: 'check', c: this.c, ball: t, pair, log });
    this.open(t, pair, log);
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
    this.match = newDuel(POINTS);
    for (let i = 0; i < log.length; i += 2) {
      const by = this.sideOf(log[i] === 'a' ? 0 : 1);
      this.match[by] += Number(log[i + 1]);
      this.match.marks.push(by);
    }
    this.n = this.c;
    this.pair = pair;
    this.bodies.clear();
    this.asked = 0;
    this.stand();
    const ball = this.sideOf(t);
    super.check(ball);
    this.keeper = this.man(ball);
    if (!this.active) this.say(`${this.nameAt(t)} has the ball`, 2);
  }
  /** The ball of the check is in his hands at once. */
  private hurry() {
    const man = this.man(this.attack);
    man.h.pose = 'hold';
    this.rival(man).h.pose = 'guard';
    this.owner = man;
    this.place = 'held';
    this.phase = 'live';
  }
  protected override got(m: Man, soft: number) {
    if (this.leads) {
      const rebound = Boolean(this.from);
      super.got(m, soft);
      this.c += 1;
      this.send({ k: 'take', c: this.c, team: this.teamOf(m), rebound });
      this.keeper = m;
    } else if (this.time > this.asked) {
      this.asked = this.time + 0.3;
      this.send({ k: 'ask', c: this.c, what: 'grab' });
    }
  }
  protected override grabs(m: Man) {
    if (this.moves(m)) super.grabs(m);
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
    this.c += 1;
    this.send({ k: 'loose', c: this.c, what, ...this.flight() });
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
    this.send({ k: 'begin', c: this.c, team: this.teamOf(m), how: howOf(m) });
  }
  protected override letGo(m: Man) {
    const shot = m.shot!;
    if (!this.moves(m)) return;
    const { c } = this;
    const how = howOf(m);
    super.letGo(m);
    // A computer's hand may have been on it at once: that word has gone out.
    if (this.owner || this.c !== c) return;
    this.c += 1;
    this.send({
      k: 'shot',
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
    this.c += 1;
    this.send({ k: 'basket', c: this.c, clean: !this.touched });
    this.basketBy(by, points);
  }
  private basketBy(by: Man, points: number) {
    this.log += (this.teamOf(by) ? 'b' : 'a') + String(points);
    super.score(by, points);
  }
  protected override moment(m: Moment) {
    super.moment(m);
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

  // -------------------------------------------------------------- the bodies

  protected override play(dt: number) {
    if (this.active) super.play(dt);
    else this.follow(dt, this.you);
  }
  protected override think(dt: number) {
    if (this.robot && this.moves(this.them)) super.think(dt);
    else this.follow(dt, this.them);
  }
  /** A friend's body goes where he says it is. */
  private follow(dt: number, m: Man) {
    const { who, h } = m;
    const told = this.bodies.get(m);
    const { shot } = m;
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
    if (!told) {
      who.push(dt, 0, 0, 10);
      return;
    }
    const { e, at } = told;
    const [x, y, yaw, vx, vz] = e.at;
    const late = Math.min(0.25, this.time - at);
    const dx = x + vx * late - m.at.x,
      dz = y + vz * late - m.at.z;
    if (Math.hypot(dx, dz) > 2.5) {
      m.at.x += dx;
      m.at.z += dz;
    }
    who.push(dt, vx + dx * 8, vz + dz * 8, 45);
    who.face(dt, yaw, 14);
    who.look.set(this.f.x, this.f.y, this.f.z);
    h.low = e.low;
    h.up = e.up;
    if (e.stun) m.stun = Math.max(m.stun, 0.15);
    if (shot) return;
    const act = e.act ? motionOf.get(e.act) : undefined;
    if (act && (who.motion !== act || e.t < who.t - 0.6)) {
      // Only once, also when his next word is late.
      h.act(act, e.t + late);
      e.act = undefined;
    }
    if (e.pose === 'dribble' && h.pose !== 'dribble') h.put(e.side);
    else h.pose = e.pose;
    if (e.cross && !h.cross) h.switchHand(e.cross);
    else if (!e.cross && !h.cross) h.side = e.side;
    if (this.owner === m) this.cleared ||= this.isOutside(m.at);
  }
  private tellBodies() {
    const men = [this.you, this.them].filter((m) => this.moves(m));
    const acts = men.map(({ shot, who }) =>
      shot || !who.motion ? undefined : nameOf.get(who.motion),
    );
    const news = men.map(({ h }, i) => [acts[i], h.pose, h.cross]).join();
    if (this.time < this.nextBody && news === this.sent) return;
    this.nextBody = this.time + BODY;
    this.sent = news;
    men.forEach((m, i) => this.tellBody(m, acts[i]));
  }
  private tellBody(you: Man, act: string | undefined) {
    const { who, h } = you;
    this.send({
      k: 'me',
      team: this.teamOf(you),
      n: this.n,
      at: [you.at.x, you.at.z, who.yaw, who.vx, who.vz].map(near) as [
        number,
        number,
        number,
        number,
        number,
      ],
      pose: h.pose,
      side: h.side,
      low: near(h.low),
      up: near(h.up),
      ...(h.cross ? { cross: h.cross } : {}),
      ...(act ? { act } : {}),
      t: near(who.t),
      stun: you.stun > 0,
    });
  }

  override update(dt: number) {
    this.time += dt;
    if (this.time >= this.nextHere) {
      this.nextHere = this.time + 2;
      this.send({ k: 'here' });
    }
    const keeper = this.memberOf(this.keeper);
    const gone = this.n > 0 && keeper && 'id' in keeper && !this.there(keeper);
    super.update(dt);
    if (this.phase === 'live') this.tellBodies();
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
  protected override words() {
    super.words();
    if (this.active || this.phase === 'walk') return;
    this.screen.keys([]);
    this.screen.shot(undefined, 0, 'You watch: your turn comes');
  }
  override hud(): MiniGameHud {
    const hud = super.hud();
    const leave = ['Esc', 'leave'] as const;
    return {
      ...hud,
      keys: this.active
        ? [...(hud.keys ?? []).filter((k) => k[0] !== 'Esc'), leave]
        : [leave],
      help: (hud.help ?? '').replace('Esc pause', 'Esc exit'),
    };
  }
  protected override finish() {
    super.finish();
    const { you, them } = this.match;
    const solo = this.roster.every((t) => t.length < 2);
    if (!solo)
      this.done = {
        summary: `Your team ${you > them ? 'won' : 'lost'} ${you}–${them}`,
        score: { you, them },
      };
  }
  override dispose() {
    for (const m of this.roster.flat())
      if ('id' in m) hiddenFriends.delete(m.id);
    this.labels.dispose();
    super.dispose();
  }
}

const same = (a: Member, b: Member) =>
  'id' in a ? 'id' in b && a.id === b.id : 'bot' in b && a.bot === b.bot;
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
