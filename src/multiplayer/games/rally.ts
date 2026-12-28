import { z } from 'zod';
import { Mesh, MeshBasicMaterial, RingGeometry } from 'three';
import type { Vector3 } from 'three';
import { sport as badminton } from '../../minigames/badminton/game';
import { BUTTONS } from '../../minigames/racket-tactics';
import type { Choice } from '../../minigames/racket-tactics';
import { Tape } from '../../minigames/racket-tape';
import { LEVELS, RallyGame, signOf } from '../../minigames/rally-game';
import type {
  Call,
  Foe,
  RallySport,
  Side,
  Strength,
} from '../../minigames/rally-game';
import type { Athlete } from '../../minigames/sports/athlete';
import { LOOK_STRINGS, NOD } from '../../minigames/sports/racket-reactions';
import { sport as tabletennis } from '../../minigames/tabletennis/game';
import type { MiniGameHud, Session } from '../../minigames/types';
import { rng } from '../../systems/npc';
import { DEFAULT_AVATAR, OUTFIT_COLORS } from '../../systems/save';
import type { Avatar } from '../../systems/save';
import type { SharedContext } from '../contract';
import type { Member } from '../protocol';
import { Hiding } from '../scene/hidden';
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
import { LEVEL, POINTS } from './setup/rally';

// Badminton and table tennis for two teams, one or two a side, all of them on
// the court all the time. Every computer plays the game for one
// (src/minigames/rally-game.ts: its strokes, serves, bar, pictures and repeats),
// with its own team on the near side, and this session puts in from outside
// what the others do. A stroke is decided where it is made: a click
// becomes a word, and with the same luck the ball flies the same way
// everywhere. Who misses says so, and that is the point. The ball that flies to
// a friend is a little slower on the other screens, by the time his answer
// needs. Nothing waits for anybody for ever: the "chief", the host or the next
// friend who is heard, plays for those who are gone.

/** Time to serve; then the computer serves. */
const SERVE = 8;
/** No word about a ball for so long: it is lost. */
const LOST = 5;
/** Nothing heard from a friend for so long: the computer plays for him. */
const SILENT = 10;
const HERE = 2;
/** How much later than here a friend sees the ball (s): a guess, the most, a reserve. */
const LAG = { guess: 0.25, most: 0.8, spare: 0.14 };

/** Speed of a ball whose fate is known. */
const SLOWEST = 0.6;
/** The swing of a friend is never shorter than this, from the drawn back racket to the ball (s). */
const SWING = 0.15;
/** A serve waits so long until all stand at their places, and is shown so late at most (s). */
const UPS = 4,
  UNPLACED = 1.6;

/** How well the computer plays; the window and the speed of the ball are the same for all. */
const STRENGTH: readonly Strength[] = [
  LEVELS.easy,
  LEVELS.normal,
  LEVELS.hard,
].map(({ skill, wild }) => ({ ...LEVELS.normal, skill, wild }));
/** Those who look on see the whole court from the side: eye, middle of the picture, lens. */
const ASIDE: Record<
  RallySport['name'],
  Record<'eye' | 'look', [number, number, number]> & { fov: number }
> = {
  // From a corner: trees, a wall and people stand along the sides.
  badminton: { eye: [-13, -3.2, 4.8], look: [0, 0, 0.4], fov: 34 },
  tabletennis: { eye: [-4.5, 2.6, 2.3], look: [0.3, -0.1, 0.8], fov: 46 },
};

const about = {
  /** Point and stroke; 0 is the serve. */
  p: z.number().int().min(0).max(998),
  n: z.number().int().min(0).max(999),
  /** Seconds of flight he had seen when he decided. */
  seen: z.number().min(0).max(10),
};
export const rallyEvent = z.union([
  z.strictObject({
    ...about,
    k: z.literal('hit'),
    /** The racket meets the ball so long after the best moment (s). */
    off: z.number().min(-1).max(1),
    /** Where it goes across the court, from the ring he aimed at; as Team A sees it. */
    b: z.number().min(-1).max(1),
    /** Which of the strokes (or serves), and how well it was met. */
    c: z.enum(['left', 'right', 'soft', 'lob']),
    q: z.number().min(0).max(1),
    kind: z.enum(['good', 'loose', 'net', 'out', 'cord']),
  }),
  z.strictObject({ ...about, k: z.literal('miss') }),
  /** He goes back from the table for this ball. */
  z.strictObject({ ...about, k: z.literal('back') }),
  /** From everybody, always again: I am here, and this is what I know. */
  z.strictObject({
    k: z.literal('here'),
    log: z
      .string()
      .max(999)
      .regex(/^[01]*$/),
    /** The point for which everybody stands at his place on my screen. */
    up: z.number().int().min(0).max(998).optional(),
  }),
]);
type RallyEvent = z.infer<typeof rallyEvent>;
type Word = Exclude<RallyEvent, { k: 'here' | 'back' }>;
const isGood = (w: Word) =>
  w.k === 'hit' && (w.kind === 'good' || w.kind === 'loose');

const plain = ({ bib, pants }: Partial<Foe>) => ({ bib: bib!, pants: pants! });
const COMPUTER_LOOK: Avatar = {
  ...DEFAULT_AVATAR,
  outfitColor: OUTFIT_COLORS[3],
};
const nothing = () => undefined;
const KEYS: NonNullable<MiniGameHud['keys']> = [
  ['Mouse', 'aim'],
  ['Esc', 'leave'],
];
const HELP =
  'Hit when the needle is in the green: left, right mouse or Space are three strokes · aim with the mouse or A and D · Esc: leave';
const key = (p: number, n: number) => p * 1000 + n;

export class SharedRally extends RallyGame {
  /** Nobody can skip what all of them see. */
  protected override readonly leave = '';
  protected override readonly wins: string;
  /** Every point that is decided, as far as this computer knows. */
  log = '';
  /** The point on this screen, and its next stroke. */
  at = 0;
  stroke = 0;
  /** The side that made the last stroke. */
  striker: Side = 0;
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
  /** Balls for which somebody has stepped back. */
  private readonly backs = new Set<number>();
  private readonly allMen: boolean;
  private readonly heard = new Map<string, number>();
  private readonly lags = new Map<string, number>();
  private readonly hiding: Hiding;
  private time = 0;
  /** When the last stroke was made here, or the point began. */
  private struckAt = 0;
  private nextHere = 0;
  /** The point for which all stand ready, on the screen of each friend; -1: none. */
  private readonly ups = new Map<string, number>();
  private up = -1;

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
    // The colours of the teams are the same on every screen.
    const kits = [sport.you, sport.foes[0]!] as const;
    const { bib, pants } = kits[mine],
      foe = { ...sport.foes[0]!, ...plain(kits[other(mine)]), likes: {} };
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
      {
        ...sport,
        you: { bib: bib!, pants: pants! },
        ...(room.watching
          ? {
              views: {
                ...sport.views,
                play({ stage }, at, look) {
                  const { eye, look: to, fov } = ASIDE[sport.name];
                  stage.p(...eye, at);
                  stage.p(...to, look);
                  return fov;
                },
              },
            }
          : {}),
        foes: [{ ...foe, id: `${sport.name}-opponent`, skill: 0 }],
      },
      target,
    );
    this.chosen = { ...this.chosen, level: room.choice?.('level') ?? LEVEL };
    this.chosen.foe = 0;
    this.luck = luck;
    this.team = mine;
    this.how = sport.name === 'badminton' ? 'halves' : 'turns';
    this.names = new Names(this.stage.root);
    for (const s of [0, 1] as const)
      teams[this.teamOf(s)].forEach((m, i) => {
        let man = this.players[s];
        if (i) {
          const { bib, pants } = kits[this.teamOf(s)];
          man = this.stage.athlete(
            JSON.stringify(m),
            bib!.color,
            sport.stances.ready,
            'other',
            { ...bib!, number: bib!.number + 1 },
            pants,
          );
          this.arm(man, s);
        }
        this.sides[s].push(man);
        this.goals.set(man, this.goal[s].clone());
      });
    this.wins = this.named(mine) || teams[mine].length > 1 ? 'win' : 'wins';
    if (teams[mine].length > 1 && !room.watching) {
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
    const men = this.sides.flat();
    // Partners take turns in `players`: the slow repeat needs all of them.
    if (men.length > 2)
      this.tape = new Tape(men, [this.shown, ...men.map(this.racketOf)]);
    this.allMen = teams
      .flat()
      .every((m) => (room.lookOf(m)?.body ?? 'male') === 'male');
    // Team A serves first, and that may be the far side.
    this.come(true);
    this.walkIn();
    this.hiding = new Hiding(this.friends().filter((id) => id !== room.you));
    room.onEvent((id, event) => this.hear(id, event));
  }

  protected override get level(): Strength {
    return STRENGTH[this.chosen.level] ?? LEVELS.normal;
  }
  protected override get looksOn() {
    return Boolean(this.room.watching);
  }

  /** No menu before it, no pause in it, no skipping: the others play on. */
  protected override open() {}
  override escape() {
    return false;
  }
  protected override get skips() {
    return false;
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
    const { match, you, watching } = this.room;
    // Who only looks on decides nothing: all he hears comes from the host.
    if (watching) return match.host;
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
      if (e.up !== undefined) this.ups.set(id, e.up);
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
    if (e.k === 'back') return void this.backs.add(key(e.p, e.n));
    if (e.p === this.at && e.n === this.stroke && e.n > 0) {
      const lag = this.time - this.struckAt - e.seen,
        way = this.wayTo(id),
        was = this.lags.get(way) ?? LAG.guess;
      // Quick to give more time, slow to take it back.
      this.lags.set(way, lag > was ? lag : was + (lag - was) * 0.2);
    }
    this.learn(e);
  }

  /** A stroke is decided; a bad one decides the point as well. */
  private learn(w: Word) {
    if (w.p !== this.log.length) return;
    const { server, over } = rallyOf(this.log, this.rules);
    if (over) return;
    this.words.set(key(w.p, w.n), w);
    if (isGood(w)) return;
    // A ball that trips over the net wins the point.
    const team = striker(server, w.n);
    this.log += w.k === 'hit' && w.kind === 'cord' ? team : other(team);
  }
  private spread(w: Word) {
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
  protected override get mine() {
    return !this.looksOn && this.players[0] === this.viewer;
  }
  override get men() {
    return this.allMen;
  }
  /** The name that a team has given itself. */
  private named(team: Team) {
    const name = this.room.teamNames?.[team];
    return name && name !== TEAM[team] ? name : undefined;
  }
  private inScore(team: Team) {
    const name = this.named(team) ?? 'AB'[team]!;
    return team === this.team && !this.looksOn ? `${name} (you)` : name;
  }
  protected override sideName(side: Side) {
    const name = this.named(this.teamOf(side));
    if (name) return name;
    return this.room.match.teams[this.teamOf(side)]
      .map((m) => ('id' in m ? this.room.nameOf(m) : 'Computer'))
      .join(' + ');
  }
  override get viewer(): Athlete {
    const { teams } = this.room.match;
    const i = teams[this.team].findIndex((m) => this.isYou(m));
    return this.sides[0][Math.max(0, i)] ?? this.players[0];
  }

  /** The next point comes up on this screen. */
  protected override next(jump = false) {
    this.come(jump);
  }
  private come(first = false) {
    this.nameAll();
    const { log, rules } = this;
    // When the match ended without this screen, its last point is shown.
    this.at = log.length - (rallyOf(log, rules).over ? 1 : 0);
    for (const k of this.words.keys())
      if (k < key(this.at, 0)) this.words.delete(k);
    this.backs.clear();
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
        man.stand(this.sport.stances.ready);
      }
  }
  /** The others have already played the next point. */
  private get behind() {
    return !this.rally.over && this.log.length > this.at + 1;
  }
  /** The next serve has been made: no time for the way to the ball. */
  private get late() {
    return !this.rally.over && this.words.has(key(this.at + 1, 0));
  }
  /**
   * Nobody serves before all stand at their places on every screen: otherwise
   * a friend with a slower line would see them jump there.
   */
  protected override get placed() {
    if (!super.placed) return false;
    if (this.stroke || !this.ups || this.time - this.struckAt > UPS)
      return true;
    return this.friends().every(
      (id) =>
        id === this.room.you ||
        !this.there(id) ||
        (this.ups.get(id) ?? -1) >= this.at,
    );
  }
  private hello() {
    this.nextHere = this.time + HERE;
    const { log, up } = this;
    this.room.send({ k: 'here', log, ...(up < 0 ? {} : { up }) });
  }
  protected override walks(dt: number) {
    this.greeting.update(dt);
    if (this.greeting.over || this.words.size || this.log) this.start();
  }
  protected override rests(dt: number) {
    if (this.behind && this.t > 0.6) this.come(true);
    else if (this.late && this.t > 1.2) this.come();
    else super.rests(dt);
  }
  protected override repeats(dt: number) {
    if (this.behind || this.late) this.t = Infinity;
    super.repeats(dt);
  }
  /** The ball goes to the one who serves next, not to his partner. */
  protected override fetch() {
    const p = this.at + 1,
      { server } = this.rally;
    if (this.log.length >= p) {
      this.takes(server, this.memberAt(p, 0));
      this.takes(other(server), this.memberAt(p, 1));
    }
    return super.fetch();
  }
  protected override ends(dt: number) {
    super.ends(dt);
    if (!this.done) return;
    const all = rallyOf(this.log.slice(0, this.at + 1), this.rules);
    const [a, b] = all.score;
    this.done = {
      summary: resultOf(all, this.rules, this.room.teamNames),
      score: { a, b },
    };
  }

  /** The score before this point, from the log and seen from the near side. */
  private count() {
    const { server, score } = rallyOf(this.log.slice(0, this.at), this.rules);
    this.rally.score[0] = score[this.team];
    this.rally.score[1] = score[other(this.team)];
    this.rally.server = this.team === 0 ? server : other(server);
  }

  protected override fall(call: Call) {
    // The ball may have come to a stand while it waited for a word.
    this.rate = Math.max(this.rate, SLOWEST);
    super.fall(call);
  }
  /** Decided, and nobody here knows how. */
  private unknown(side: Side) {
    const winner = other(side);
    this.fall({ winner, how: 'missed', stroke: '', why: '', wait: 1.5 });
  }
  protected override missed(side: Side) {
    return super.missed(side, this.nameAt(this.stroke));
  }
  private nameAt(n: number) {
    return this.room.nameOf(this.memberAt(this.at, n));
  }

  protected override award(call: Call) {
    this.rate = 1;
    this.count();
    const won = this.log[this.at];
    const winner = won
      ? ((Number(won) === this.team ? 0 : 1) as Side)
      : call.winner;
    super.award({ ...call, winner });
    for (const s of [0, 1] as const)
      for (const man of this.sides[s])
        if (man !== this.players[s])
          man.play(s === winner ? NOD : LOOK_STRINGS);
    if (this.rally.over) this.hello();
  }

  // ----------------------------------------------------------------- strokes

  protected override strike(side: Side) {
    // The same luck for this ball on every computer.
    const { seed } = this.room.match;
    this.luck.next = rng(seed + key(this.at, this.stroke) * 7919);
    const to = other(side);
    if (this.after?.good) {
      const last = this.players[to];
      this.takes(to, this.memberAt(this.at, this.stroke + 1));
      // The partner has not hit just now: he comes from his place.
      if (last !== this.players[to])
        this.posts[to] = [this.sport.home, 0, this.beat - 9];
      super.strike(side);
      this.makeRoom(to);
      if (side === 1) this.decide(this.lastShot!, 1);
    } else {
      const name = this.nameAt(this.stroke);
      super.strike(side);
      if (this.fallen && name !== 'You')
        this.fallen.why = `${name}: ${this.fallen.why}`;
    }
    this.home(side, this.players[side], this.goal[side]);
    this.stroke += 1;
    this.striker = side;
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
        man.hop = 0;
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

  protected override turns(dt: number) {
    const { phase, at, stroke } = this;
    if (this.after || this.fallen) return;
    const side: Side = phase === 'serve-you' || phase === 'to-you' ? 0 : 1;
    const word = this.words.get(key(at, stroke));
    if (word) return this.replay(side, word, dt);
    if (this.log.length > at) return this.unknown(side);
    const m = this.memberAt(at, stroke);
    const by = this.whose(m);
    const waited = this.time - this.struckAt;
    const chief = this.chief() === this.room.you;
    if (by === this.room.you) {
      this.rate = 1;
      if (!this.isYou(m) || (!stroke && waited > SERVE))
        this.computer(side, dt);
      else super.turns(dt);
    } else if (!stroke) {
      if (chief && waited > SERVE + 6) this.computer(side, dt);
    } else {
      this.watch(side, by);
      if (chief && waited > LOST) this.fall(this.missed(side));
    }
    this.report(dt);
  }

  /** What has just been decided here is told to the others. */
  private report(dt: number) {
    const { after, meet, t } = this;
    const about = { p: this.at, n: this.stroke, seen: Math.min(t, 10) };
    const now = key(this.at, this.stroke);
    if (this.fled && !this.backs.has(now)) {
      this.backs.add(now);
      this.room.send({ k: 'back', ...about });
    }
    if (this.fallen) this.spread({ k: 'miss', ...about });
    else if (after) {
      const off = this.stroke && meet ? t + this.hitIn - dt - meet.time : 0;
      const { choice, b, quality } = after.good
        ? after.shot
        : { ...after, quality: 0 };
      this.spread({
        k: 'hit',
        ...about,
        c: this.buttonOf(choice),
        q: quality,
        kind: !after.good ? after.kind : after.shot.loose ? 'loose' : 'good',
        b: this.turned(b),
        off: Math.max(-1, Math.min(1, off)),
      });
    }
  }
  private buttonOf(choice: Choice) {
    const { serves, table } = this.sport;
    const row = this.meet && table[this.meet.coming]!;
    return (
      BUTTONS.find((k) => (row ? row[k] : serves[k].choice) === choice) ?? 'lob'
    );
  }
  /** Team B sees the court from the other end. */
  private turned = (b: number) => (this.team ? -b : b);

  /** The computer plays as the opponent in the game for one. */
  private computer(side: Side, dt: number) {
    if (this.stroke) this.theirTurn(dt, side);
    else this.theirServe(dt, side);
  }

  /** The ball flies to a friend, and his word is still on the way. */
  private watch(side: Side, by: string) {
    if (this.backs.has(key(this.at, this.stroke)) && !this.fled)
      this.flee(side);
    const { meet, t, sport } = this;
    if (!meet) return;
    const lag =
      Math.max(0, this.lags.get(this.wayTo(by)) ?? LAG.guess) + LAG.spare;
    const late = Math.min(
      1,
      Math.max(0, t - meet.time) / (sport.window + 0.12),
    );
    // Past the racket it almost stands: he may still have reached it.
    this.rate =
      (meet.time / (meet.time + Math.min(lag, LAG.most))) * (1 - late * late);
    const left = meet.time - t;
    const man = this.players[side];
    if (!man.busy && left > 0 && left < meet.motion.contact + 0.12)
      man.windUp(meet.motion, SWING);
  }

  /** Does what was decided about this stroke, here or far away. */
  private replay(side: Side, w: Word, dt: number) {
    const { meet, sport } = this;
    if (!this.stroke) {
      if (w.k === 'miss' || w.c === 'lob') return this.unknown(side);
      // He stood there already when he served; here he is still on his way.
      if (!super.placed) {
        if (this.time - this.struckAt < UNPLACED) return;
        for (const s of [0, 1] as const) {
          const { x, z } = this.goal[s];
          this.players[s].place(x, this.stage.court.y, z, this.facing(s));
        }
      }
      return this.serve(side, sport.serves[w.c], this.turned(w.b), 0, dt);
    }
    if (!meet) return;
    this.rate = Math.max(this.rate, SLOWEST);
    const man = this.players[side];
    const late = w.k === 'miss' ? 0.17 : 0;
    let flight = meet.time + (w.k === 'hit' ? w.off : 0) - this.t;
    let left = flight / this.rate;
    // The whole swing is seen: from the drawn back racket, or from its beginning.
    const { contact } = meet.motion;
    if (left > (man.waiting ? contact - man.t : contact) + 0.02) {
      if (!man.busy && left < contact + 0.12) man.windUp(meet.motion, SWING);
      return;
    }
    if (left < SWING) {
      // The word came late: the ball waits for the racket, not the other way round.
      this.rate = Math.max(SLOWEST / 3, Math.min(this.rate, flight / SWING));
      left = SWING;
      flight = left * this.rate;
    }
    const row = sport.table[meet.coming]!;
    const choice =
      w.k === 'miss' ? row.left : w.c === 'lob' ? sport.lob! : row[w.c];
    man.playFor(sport.move(this, side, choice, meet), left + late);
    if (w.k === 'miss') return this.fall(this.missed(side));
    const { kind, q: quality } = w,
      b = this.turned(w.b);
    this.after =
      kind === 'good' || kind === 'loose'
        ? {
            good: true,
            shot: { choice, b, quality, loose: kind === 'loose', serve: false },
          }
        : { good: false, kind, b, choice };
    this.hitIn = flight + dt;
  }

  override update(dt: number) {
    if (this.done) return;
    this.time += dt;
    this.hiding.update(this.room.present(), this.time);
    if (this.time >= this.nextHere) this.hello();
    super.update(dt);
    if (this.held && this.up < this.at && super.placed && !this.stroke)
      if (this.phase === 'serve-you' || this.phase === 'serve-them') {
        this.up = this.at;
        this.hello();
      }
    this.names.update(this.ctx.camera);
  }

  // --------------------------------------------------------------------- hud

  /** Whose ball it is stands over the bar. */
  protected override prompt() {
    const { phase, stroke, looksOn } = this;
    if (phase === 'point' || this.after || this.fallen) return '';
    // He came in the middle of a rally, and has not seen how it began.
    if (
      looksOn &&
      !stroke &&
      this.words.size &&
      !this.words.has(key(this.at, 0))
    )
      return 'They play. You see it from the next point on';
    const m = this.memberAt(this.at, stroke);
    const doubles = this.sides[0].length + this.sides[1].length > 2;
    if (this.isYou(m))
      return stroke ? (doubles ? 'YOUR ball!' : '') : 'Your serve';
    if (!stroke) return `${this.nameAt(0)} serves`;
    return doubles && (phase === 'to-you' || (looksOn && phase === 'to-them'))
      ? `${this.nameAt(stroke)} takes it`
      : '';
  }

  override hud(): MiniGameHud {
    const [near, far] = this.rally.score;
    const [a, b] = this.team === 0 ? [near, far] : [far, near];
    const base = super.hud();
    return {
      ...base,
      score: `${this.inScore(0)} ${a} – ${b} ${this.inScore(1)}`,
      status: this.prompt() || base.status,
      ...(this.looksOn
        ? {
            keys: [['Esc', 'stop watching']],
            help: 'You watch · Esc: stop watching',
          }
        : { keys: KEYS, help: HELP }),
    };
  }

  override dispose() {
    this.hiding.end();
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
    const target =
      POINTS[id][ctx.choice?.('points') ?? 0] ??
      (ctx.match.mode === 'quick' ? quick : sport.rules.target);
    return new SharedRally(ctx, sport, target);
  };
