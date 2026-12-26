import { z } from 'zod';
import { Mesh, MeshBasicMaterial, RingGeometry } from 'three';
import type { Vector3 } from 'three';
import { RallyGame, signOf } from '../match/rally-game';
import type { RallySport, Side } from '../match/rally-game';
import { sport as badminton } from '../match/badminton/game';
import { sport as tabletennis } from '../match/tabletennis/game';
import type { Athlete } from '../../minigames/sports/athlete';
import type { MiniGameHud, Session } from '../../minigames/types';
import { rng } from '../../systems/npc';
import { DEFAULT_AVATAR, OUTFIT_COLORS } from '../../systems/save';
import type { Avatar } from '../../systems/save';
import type { SharedContext } from '../contract';
import type { Member } from '../protocol';
import { hiddenFriends } from '../scene/hidden';
import { Names } from './names';
import {
  TEAM,
  hitter,
  merge,
  other,
  rallyOf,
  resultOf,
  striker,
} from './rally-rules';
import type { Doubles, Team } from './rally-rules';

// Badminton and table tennis for two teams, one or two a side, all of them on
// the court all the time. Every computer plays the game for
// one, with its own team on the near side, and this session puts in from
// outside what the others do. A stroke is decided where it is made: a click
// becomes a word, and with the same luck the ball flies the same way
// everywhere. Who misses says so, and that is the point. The ball that flies to
// a friend is a little slower on the other screens, by the time his answer
// needs. Nothing waits for anybody for ever: the "chief", the host or the next
// friend who is heard, plays for those who are gone.

/** Time to serve; then the computer serves. */
const SERVE = 8;
const COMPUTER_THINKS = 1.2;
/** No word about a ball for so long: it is lost. */
const LOST = 5;
/** Nothing heard from a friend for so long: the computer plays for him. */
const SILENT = 10;
const HERE = 2;
/** How much later than here a friend sees the ball (s): a guess, the most, a reserve. */
const LAG = { guess: 0.25, most: 0.8, spare: 0.08 };

/** Speed of a ball whose fate is known. */
const SLOWEST = 0.6;

const about = {
  /** Point and stroke; 0 is the serve. */
  p: z.number().int().min(0).max(998),
  n: z.number().int().min(0).max(999),
  /** Seconds of flight he had seen when he decided. */
  seen: z.number().min(0).max(10),
};
const hit = {
  ...about,
  k: z.literal('hit'),
  /** The racket meets the ball so long after the best moment (s). */
  off: z.number().min(-1).max(1),
  /** Where it goes across the court, from the ring he aimed at; as Team A sees it. */
  b: z.number().min(-1).max(1),
};
export const rallyEvent = z.union([
  z.strictObject({
    ...hit,
    good: z.literal(true),
    hard: z.number().min(0).max(1),
  }),
  z.strictObject({
    ...hit,
    good: z.literal(false),
    kind: z.enum(['net', 'out']),
  }),
  z.strictObject({ ...about, k: z.literal('miss') }),
  /** From everybody, always again: I am here, and this is what I know. */
  z.strictObject({
    k: z.literal('here'),
    log: z
      .string()
      .max(999)
      .regex(/^[01]*$/),
  }),
]);
type RallyEvent = z.infer<typeof rallyEvent>;
type Word = Exclude<RallyEvent, { k: 'here' }>;

const COMPUTER_LOOK: Avatar = {
  ...DEFAULT_AVATAR,
  outfitColor: OUTFIT_COLORS[3],
};
const nothing = () => undefined;
const key = (p: number, n: number) => p * 1000 + n;

export class SharedRally extends RallyGame {
  /** Every point that is decided, as far as this computer knows. */
  log = '';
  /** The point on this screen, and its next stroke. */
  at = 0;
  stroke = 0;
  /** Your team; it plays on the near side. */
  readonly team: Team;
  private readonly luck: { next: () => number };
  /** Everybody on the court, near side first, and where he goes. */
  private readonly sides: [Athlete[], Athlete[]] = [[], []];
  private readonly goals = new Map<Athlete, Vector3>();
  private readonly how: Doubles;
  private readonly names: Names;
  /** Marks your own figure where there are two. */
  private readonly mark: Mesh | undefined;
  private readonly words = new Map<number, Word>();
  private readonly heard = new Map<string, number>();
  private readonly lags = new Map<string, number>();
  private readonly hidden: string[];
  private time = 0;
  /** When the last stroke was made here, or the point began. */
  private struckAt = 0;
  private nextHere = 0;

  constructor(
    readonly room: SharedContext,
    sport: RallySport,
    target: number,
  ) {
    const { teams } = room.match;
    const mine = teams[1].some((m) => 'id' in m && m.id === room.you) ? 1 : 0;
    const near = teams[mine][0]!,
      far = teams[other(mine)][0]!;
    const luck = { next: rng(room.match.seed) };
    super(
      {
        ...room,
        // The walking player stays where he is: many play here at once.
        player: { ...room.player, teleport: nothing },
        random: () => luck.next(),
        look: room.lookOf(near) ?? COMPUTER_LOOK,
        cast: (id) =>
          room.lookOf(
            id.endsWith('-you')
              ? near
              : id.endsWith('-opponent')
                ? far
                : (JSON.parse(id) as Member),
          ),
      },
      sport,
      target,
    );
    this.luck = luck;
    this.team = mine;
    this.how = sport.name === 'badminton' ? 'halves' : 'turns';
    this.names = new Names(this.stage.root);
    for (const s of [0, 1] as const)
      teams[this.teamOf(s)].forEach((m, i) => {
        let man = this.players[s];
        if (i) {
          const { stage } = this;
          const shirt = s ? sport.opponent : COMPUTER_LOOK.outfitColor;
          man = stage.athlete(JSON.stringify(m), shirt, sport.stance);
          man.holdThing(sport.racket(stage, s));
        }
        this.sides[s].push(man);
        this.goals.set(man, this.goal[s].clone());
      });
    if (teams[mine].length > 1) {
      const { shop } = this.stage;
      this.mark = new Mesh(
        shop.own(new RingGeometry(0.36, 0.43, 40).rotateX(-Math.PI / 2)),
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
      this.mark.renderOrder = 4;
      this.stage.root.add(this.mark);
    }
    // Team A serves first, and that may be the far side.
    this.come(true);
    this.hidden = this.friends().filter((id) => id !== room.you);
    this.hidden.forEach((id) => hiddenFriends.add(id));
    room.onEvent((id, event) => this.hear(id, event));
  }

  // ----------------------------------------------------------------- friends

  private friends = () =>
    this.room.match.teams.flatMap((t) =>
      t.flatMap((m) => ('id' in m ? m.id : [])),
    );

  /** Side 0 is near, team 0 is Team A; the same the other way round. */
  private teamOf(side: Side): Team {
    return this.team === 0 ? side : other(side);
  }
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
    return this.friends().find((id) => id !== but && this.there(id)) ?? you;
  }
  /** Whose computer moves this player. */
  private whose = (m: Member) =>
    'id' in m && this.there(m.id) ? m.id : this.chief();
  private isYou(m: Member) {
    return 'id' in m && m.id === this.room.you;
  }

  // ------------------------------------------------------------------- words

  private hear(id: string, raw: unknown) {
    const parsed = rallyEvent.safeParse(raw);
    if (!parsed.success || !this.friends().includes(id)) return;
    this.heard.set(id, this.time);
    const e = parsed.data;
    const chief = this.chief();
    // After a pause the chief himself has to hear what happened without him.
    const trusted =
      id === chief || (chief === this.room.you && id === this.chief(chief));
    if (e.k === 'here') {
      if (trusted)
        this.log =
          id === chief
            ? merge(this.log, e.log, this.rules)
            : merge(e.log, this.log, this.rules);
      return;
    }
    if (e.p !== this.log.length || this.words.has(key(e.p, e.n))) return;
    // Only one of those who may hit it now has a word.
    if (!trusted && !this.may(id, e.p, e.n)) return;
    if (e.p === this.at && e.n === this.stroke && e.n > 0) {
      const lag = this.time - this.struckAt - e.seen,
        way = this.wayTo(id),
        was = this.lags.get(way) ?? LAG.guess;
      // Quick to give more time, slow to take it back.
      this.lags.set(way, lag > was ? lag : was + (lag - was) * 0.3);
    }
    this.learn(e);
  }

  /** A stroke is decided; a bad one decides the point as well. */
  private learn(w: Word) {
    if (w.p !== this.log.length) return;
    const { server, over } = rallyOf(this.log, this.rules);
    if (over) return;
    this.words.set(key(w.p, w.n), w);
    if (w.k === 'miss' || !w.good) this.log += other(striker(server, w.n));
  }
  private tell(w: Word) {
    this.learn(w);
    this.room.send(w);
  }

  /** How late he is seen here depends on who has hit before him, too. */
  private wayTo(id: string) {
    const from = this.memberAt(this.at, this.stroke - 1);
    return `${'id' in from ? from.id : this.chief()} ${id}`;
  }
  /** Where stroke `n` of a point went, as Team A sees it. */
  private wayOf(p: number, n: number) {
    const w = this.words.get(key(p, n));
    return w?.k === 'hit' ? w.b : undefined;
  }
  private memberAt(p: number, n: number): Member {
    return hitter(
      this.room.match.teams,
      this.how,
      rallyOf(this.log.slice(0, p), this.rules),
      p,
      n,
      this.wayOf(p, n - 1),
    );
  }
  private may(id: string, p: number, n: number) {
    const known =
      !n || this.how === 'turns' || this.wayOf(p, n - 1) !== undefined;
    const { server } = rallyOf(this.log.slice(0, p), this.rules);
    const list = known
      ? [this.memberAt(p, n)]
      : this.room.match.teams[striker(server, n)];
    return list.some((m) => 'id' in m && m.id === id);
  }

  // ------------------------------------------------------------------ points

  /** His figure; the computer goes on with the one of somebody who left. */
  private man(side: Side, m: Member): Athlete {
    const team = this.room.match.teams[this.teamOf(side)];
    return this.sides[side][Math.max(0, team.indexOf(m))]!;
  }
  /** Who is who; somebody may have left. */
  private nameAll() {
    for (const s of [0, 1] as const)
      this.room.match.teams[this.teamOf(s)].forEach((m, i) => {
        const man = this.sides[s][i];
        if (man)
          this.names.put(
            man.root,
            'id' in m ? this.room.nameOf(m) : 'Computer',
          );
      });
  }

  /** The place of a figure between two strokes. */
  private home(side: Side, man: Athlete, out: Vector3) {
    const { sport, stage } = this;
    const list = this.sides[side];
    const i = list.indexOf(man);
    const g = signOf(side);
    const wide = list.length < 2 ? 0 : this.how === 'halves' ? 1.3 : 0.62;
    // Left as he sees it, then right.
    stage.p(g * sport.home, g * wide * (i ? -1 : 1), 0, out);
  }
  /** He is the one of his side who plays now. */
  private takes(side: Side, m: Member) {
    const man = this.man(side, m);
    this.players[side] = man;
    this.goal[side] = this.goals.get(man)!;
  }
  protected override rest(side: Side) {
    this.home(side, this.players[side], this.goal[side]);
  }
  override get viewer(): Athlete {
    const { teams } = this.room.match;
    const i = teams[this.team].findIndex((m) => this.isYou(m));
    return this.sides[0][Math.max(0, i)] ?? this.players[0];
  }

  /** The next point comes up on this screen. */
  private come(first = false) {
    this.nameAll();
    const { log, rules } = this;
    // When the match ended without this screen, its last point is shown.
    this.at = log.length - (rallyOf(log, rules).over ? 1 : 0);
    for (const k of this.words.keys())
      if (k < key(this.at, 0)) this.words.delete(k);
    this.count();
    const { server } = this.rally;
    this.takes(server, this.memberAt(this.at, 0));
    this.takes(other(server), this.memberAt(this.at, 1));
    this.stroke = 0;
    this.struckAt = this.time;
    this.rate = 1;
    this.toServe(first);
    const { stage } = this;
    for (const s of [0, 1] as const)
      for (const man of this.sides[s]) {
        if (s === server && man === this.players[s]) continue;
        const to = this.goals.get(man)!;
        if (this.sides[s].length > 1) this.home(s, man, to);
        if (first) man.place(to.x, stage.court.y, to.z, this.facing(s));
        man.stand(this.sport.stance);
      }
  }

  /** The score before this point, from the log and seen from the near side. */
  private count() {
    const { server, score } = rallyOf(this.log.slice(0, this.at), this.rules);
    this.rally.score[0] = score[this.team];
    this.rally.score[1] = score[other(this.team)];
    this.rally.server = this.team === 0 ? server : other(server);
  }

  protected override fall(winner: Side, why: string) {
    // The ball may have come to a stand while it waited for a word.
    this.rate = Math.max(this.rate, SLOWEST);
    super.fall(winner, why);
  }

  protected override award(winner: Side) {
    this.rate = 1;
    this.count();
    const won = this.log[this.at];
    if (won) winner = (Number(won) === this.team ? 0 : 1) as Side;
    super.award(winner, '');
    const last =
      this.words.get(key(this.at, this.stroke)) ??
      this.words.get(key(this.at, this.stroke - 1));
    const who = last && this.room.nameOf(this.memberAt(last.p, last.n));
    const did =
      last?.k === 'miss'
        ? 'missed it'
        : last?.good === false
          ? last.kind === 'net'
            ? 'hit the net'
            : 'hit it out'
          : undefined;
    this.message =
      `Point for ${TEAM[this.teamOf(winner)]}` +
      (did ? ` · ${who} ${did}` : '');
    if (!this.done) return;
    this.room.send({ k: 'here', log: this.log });
    const all = rallyOf(this.log.slice(0, this.at + 1), this.rules);
    const [a, b] = all.score;
    this.done = { summary: resultOf(all, this.rules), score: { a, b } };
  }

  // ----------------------------------------------------------------- strokes

  protected override strike(side: Side) {
    // The same luck for this ball on every computer.
    const { seed } = this.room.match;
    this.luck.next = rng(seed + key(this.at, this.stroke) * 7919);
    const to = other(side);
    if (this.after?.good) {
      this.takes(to, this.memberAt(this.at, this.stroke + 1));
      super.strike(side);
      this.makeRoom(to);
    } else super.strike(side);
    if (side === 1) this.answer();
    this.stroke += 1;
    this.struckAt = this.time;
    this.rate = 1;
  }

  /** The partner of the one who goes for the ball stays out of his way. */
  private makeRoom(side: Side) {
    const { stage } = this;
    const man = this.players[side],
      to = this.goal[side];
    const partner = this.sides[side].find((m) => m !== man);
    if (!partner) return;
    const goal = this.goals.get(partner)!;
    this.home(side, partner, goal);
    const b = stage.b(to.x, to.z),
      off = stage.b(goal.x, goal.z) - b;
    const need = this.how === 'halves' ? 1.1 : 0.95;
    if (Math.abs(off) >= need) return;
    const now = stage.b(partner.at.x, partner.at.z) - b;
    stage.p(
      stage.a(goal.x, goal.z) + signOf(side) * 0.25,
      b + need * (Math.sign(now) || 1),
      0,
      goal,
    );
  }
  protected override move(dt: number) {
    super.move(dt);
    const { sport, stage } = this;
    for (const s of [0, 1] as const)
      this.sides[s].forEach((man) => {
        if (man === this.players[s]) return;
        const to = this.goals.get(man)!;
        man.go(dt, to.x, to.z, sport.run * 0.7);
        man.face(dt, this.facing(s));
        man.look.copy(this.players[s].look);
        stage.spots.put(
          3 + s,
          man.at.x,
          stage.court.y,
          man.at.z,
          0.34,
          man.hop,
          0.32,
        );
      });
    const { at } = this.viewer;
    this.mark?.position.set(at.x, stage.court.y + 0.014, at.z);
  }

  protected override decide(dt: number) {
    const { phase, at, stroke } = this;
    // Only who plays has something to aim at.
    if (this.players[0] !== this.viewer) this.ring.visible = false;
    if (phase === 'point') {
      if (this.t > 1.4) this.come();
      return;
    }
    if (this.after || this.fallen) return;
    const side: Side = phase === 'serve-you' || phase === 'to-you' ? 0 : 1;
    const word = this.words.get(key(at, stroke));
    if (word) return this.replay(side, word, dt);
    // Decided, and nobody here knows how.
    if (this.log.length > at) return this.fall(side ? 0 : 1, '');
    const m = this.memberAt(at, stroke);
    const by = this.whose(m);
    const waited = this.time - this.struckAt;
    const chief = this.chief() === this.room.you;
    if (by === this.room.you) {
      this.rate = 1;
      if (!this.isYou(m) || (!stroke && waited > SERVE))
        this.computer(side, dt);
      else super.decide(dt);
    } else if (!stroke) {
      if (chief && waited > SERVE + 3) this.computer(side, dt);
    } else {
      this.watch(side, by);
      if (chief && waited > LOST) this.fall(side ? 0 : 1, '');
    }
    this.report(dt);
  }

  /** What has just been decided here is told to the others. */
  private report(dt: number) {
    const { after, meet, t } = this;
    const about = { p: this.at, n: this.stroke, seen: Math.min(t, 10) };
    if (this.fallen) this.tell({ k: 'miss', ...about });
    else if (after) {
      const off = this.stroke && meet ? t + this.hitIn - dt - meet.time : 0;
      this.tell({
        k: 'hit',
        ...about,
        ...after,
        b: this.turned(after.b),
        off: Math.max(-1, Math.min(1, off)),
      });
    }
  }
  /** Team B sees the court from the other end. */
  private turned = (b: number) => (this.team ? -b : b);

  /** The computer plays as the opponent in the game for one. */
  private computer(side: Side, dt: number) {
    if (this.stroke) this.theirTurn(dt, side);
    else if (this.t > COMPUTER_THINKS)
      this.serve(side, 0.3, (this.random() * 2 - 1) * 0.7, 0, dt);
  }

  /** The ball flies to a friend, and his word is still on the way. */
  private watch(side: Side, by: string) {
    const { meet, t, sport } = this;
    if (!meet) return;
    const lag =
      Math.max(0, this.lags.get(this.wayTo(by)) ?? LAG.guess) + LAG.spare;
    const late = Math.min(1, Math.max(0, t - meet.time) / sport.window);
    // Past the racket it almost stands: he may still have reached it.
    this.rate =
      (meet.time / (meet.time + Math.min(lag, LAG.most))) * (1 - late * late);
    const left = meet.time - t;
    const man = this.players[side];
    if (!man.busy && left > 0 && left < meet.motion.contact + 0.12)
      man.windUp(meet.motion, 0.15);
  }

  /** Does what was decided about this stroke, here or far away. */
  private replay(side: Side, w: Word, dt: number) {
    const { meet } = this;
    if (!this.stroke) {
      if (w.k === 'hit' && w.good)
        this.serve(side, w.hard, this.turned(w.b), 0, dt);
      else this.fall(side ? 0 : 1, '');
      return;
    }
    if (!meet) return;
    this.rate = Math.max(this.rate, SLOWEST);
    const miss = w.k === 'miss' ? 0.17 : 0;
    const flight = meet.time + (w.k === 'hit' ? w.off : 0) - this.t;
    const left = flight / this.rate;
    if (left > meet.motion.contact - miss) return;
    this.players[side].playFor(meet.motion, Math.max(left + miss, 0.06));
    if (w.k === 'miss') return this.fall(side ? 0 : 1, '');
    this.pressure = w.good ? w.hard : 0;
    const b = this.turned(w.b);
    this.after = w.good
      ? { good: true, hard: w.hard, b }
      : { good: false, kind: w.kind, b };
    this.hitIn = Math.max(0, flight + dt);
  }

  override update(dt: number) {
    if (this.done) return;
    this.time += dt;
    if (this.time >= this.nextHere) {
      this.nextHere = this.time + HERE;
      this.room.send({ k: 'here', log: this.log });
    }
    super.update(dt);
    this.names.update(this.ctx.camera);
  }

  // --------------------------------------------------------------------- hud

  override hud(): MiniGameHud {
    const { room, at, team, phase } = this;
    const { teams } = room.match;
    const [near, far] = this.rally.score;
    const [a, b] = team === 0 ? [near, far] : [far, near];
    const list = (t: Team) =>
      teams[t]
        .map((m) => ('id' in m ? room.nameOf(m) : 'Computer'))
        .join(' + ');
    const base = super.hud();
    const m = this.memberAt(at, this.stroke);
    const yours = this.isYou(m);
    const partner = teams[team].find((o) => !this.isYou(o));
    const status =
      phase === 'point' || this.fallen
        ? this.message
        : !this.stroke
          ? yours
            ? base.status
            : `${room.nameOf(m)} serves…`
          : yours
            ? this.isYou(m) &&
              phase === 'to-you' &&
              base.status.startsWith('Too')
              ? base.status
              : 'YOUR ball! Hit it as it reaches you'
            : `${room.nameOf(m)} takes it…`;
    const { charge, ...rest } = base;
    const doubles =
      partner &&
      (this.how === 'turns'
        ? `You and ${'id' in partner ? room.nameOf(partner) : 'the computer'} hit in turns`
        : `You have the ${teams[team].findIndex((o) => this.isYou(o)) ? 'right' : 'left'} half`);
    return {
      ...rest,
      score: `A ${a} – ${b} B`,
      status,
      help: `${list(team)} against ${list(other(team))} · ${doubles ? `${doubles} · ` : ''}Left mouse to hit when it reaches you, the ring shows where to · Esc exit`,
      ...(charge !== undefined && yours ? { charge } : {}),
    };
  }

  override dispose() {
    this.hidden.forEach((id) => hiddenFriends.delete(id));
    this.names.dispose();
    super.dispose();
  }
}

const SPORTS = {
  badminton: { sport: badminton, quick: 7 },
  tabletennis: { sport: tabletennis, quick: 5 },
};

export const startRally =
  (id: keyof typeof SPORTS) =>
  (ctx: SharedContext): Session => {
    const { sport, quick } = SPORTS[id];
    const target = ctx.match.mode === 'quick' ? quick : sport.rules.target;
    return new SharedRally(ctx, sport, target);
  };
