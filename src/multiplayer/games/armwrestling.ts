import { Vector3 } from 'three';
import { z } from 'zod';
import { ArmSession, KEYS } from '../../minigames/armwrestling/game';
import type { View } from '../../minigames/armwrestling/game';
import {
  OPPONENTS,
  ROUNDS_TO_WIN,
  Round,
} from '../../minigames/armwrestling/rules';
import type { Hit } from '../../minigames/armwrestling/rules';
import { END } from '../../minigames/armwrestling/strain';
import type { Situation } from '../../minigames/armwrestling/strain';
import { Wrestler } from '../../minigames/armwrestling/wrestlers';
import type { Fighter } from '../../minigames/armwrestling/wrestlers';
import type {
  BoardHud,
  MiniGameHud,
  MiniGameResult,
  Session,
} from '../../minigames/types';
import { rng } from '../../systems/npc';
import { OUTFIT_COLORS } from '../../systems/save';
import type { SharedContext } from '../contract';
import type { Member, PeerLook } from '../protocol';
import { LEVEL, ROUNDS } from './setup/armwrestling';
import { Bench } from './bench';
import type { Seat } from './bench';
import type { TurnSign } from './order';
import { sideName } from './table';
import { other } from './rally-rules';
import type { Team } from './rally-rules';
import { Turns } from './turns';

// Arm wrestling for two teams: one of each at the table, best of three, then
// the next two. Both have the same row of beats: a ring for both, or one of the
// two pushes and the other one has to hold, as in the game for one. Every
// computer judges its own clicks and tells them all, always the whole row, and
// at once when somebody begins or stops to hold; from the two rows everybody
// counts the same lean, and moves the bodies. The chief says who has won a round. Hands meet only between
// men or between women: whoever finds nobody like that in the other team
// wrestles a player of the computer, and a win still counts for his team.

type Body = PeerLook['body'];

// ------------------------------------------------------------------ who, whom

/** Places in the two teams; undefined: a player of the computer for this bout. */
export interface Bout {
  sides: readonly [number | undefined, number | undefined];
  body: Body;
}

/** Everybody once. A body that is not known is a computer's player: he can be either. */
export function boutsOf(
  a: readonly (Body | undefined)[],
  b: readonly (Body | undefined)[],
): Bout[] {
  const bouts: Bout[] = [];
  const free = [new Set(a.keys()), new Set(b.keys())] as const;
  const meet = (i: number | undefined, j: number | undefined, body: Body) => {
    if (i !== undefined) free[0].delete(i);
    if (j !== undefined) free[1].delete(j);
    bouts.push({ sides: [i, j], body });
  };
  a.forEach((body, i) => {
    const j = body && [...free[1]].find((k) => b[k] === body);
    if (body && j !== undefined) meet(i, j, body);
  });
  for (const i of [...free[0]]) {
    const body = a[i];
    if (body)
      meet(
        i,
        [...free[1]].find((k) => !b[k]),
        body,
      );
  }
  for (const j of [...free[1]]) {
    const body = b[j];
    if (body)
      meet(
        [...free[0]].find((k) => !a[k]),
        j,
        body,
      );
  }
  return bouts;
}

const PLAN = /^([0-3]|x)([0-3]|x)([mf])$/;
export const writePlan = (bouts: readonly Bout[]) =>
  bouts
    .map(({ sides, body }) => sides.map((i) => i ?? 'x').join('') + body[0])
    .join(' ');
/** Undefined when it makes no sense for teams of this size. */
export function readPlan(
  plan: string,
  sizes: readonly [number, number],
): Bout[] | undefined {
  const bouts: Bout[] = [];
  for (const part of plan.split(' ')) {
    const m = PLAN.exec(part);
    if (!m) return undefined;
    const place = (c: string) => (c === 'x' ? undefined : Number(c));
    const sides = [place(m[1]!), place(m[2]!)] as const;
    if (sides.some((i, t) => i !== undefined && i >= sizes[t]!))
      return undefined;
    bouts.push({ sides, body: m[3] === 'm' ? 'male' : 'female' });
  }
  return bouts;
}

export interface Standing {
  /** The bout that goes on; as many as there are: all is over. */
  bout: number;
  wins: [number, number];
  /** Bouts won by each team. */
  score: [number, number];
  /** Rounds of the bouts that are over. */
  past: [number, number][];
}
/** The log has one letter for every round: the team whose player won it. */
export function standing(
  log: string,
  bouts: readonly Bout[],
  toWin = ROUNDS_TO_WIN,
): Standing {
  const s: Standing = { bout: 0, wins: [0, 0], score: [0, 0], past: [] };
  for (const c of log) {
    const t: Team = c === '1' ? 1 : 0;
    s.wins[t] += 1;
    if (s.wins[t] < toWin) continue;
    // A computer's player who only helps out wins nothing for the others.
    if (bouts[s.bout]?.sides[t] !== undefined) s.score[t] += 1;
    s.past.push(s.wins);
    s.wins = [0, 0];
    s.bout += 1;
    if (s.bout >= bouts.length) break;
  }
  return s;
}

// -------------------------------------------------------------------- a round

/** A ring for both, or this team pushes and the other one holds. */
export type Kind = 'both' | Team;

/** So many rings at most; then the one who is ahead has won. */
export const RINGS = 16;
/** The same beats on every computer; each team pushes equally often. */
export function kindsOf(seed: number): Kind[] {
  const random = rng(seed);
  const kinds: Kind[] = [];
  while (kinds.length < RINGS) {
    const four: Kind[] = ['both', 0, 1, 'both'];
    for (let i = 3; i > 0; i -= 1) {
      const k = Math.floor(random() * (i + 1));
      [four[i], four[k]] = [four[k]!, four[i]!];
    }
    // A round begins with a ring that both have.
    if (!kinds.length) four.unshift(...four.splice(four.indexOf('both'), 1));
    kinds.push(...four);
  }
  return kinds;
}

/** How far off a click was (ms); this is a miss. */
export const MISS = 999;
/** Later or earlier than this is no push (ms). */
const GOOD = 170,
  PERFECT = 55;
/** A push against somebody who holds: how long it lasts and its warning (s). */
export const ATTACK = 1.1;
const WARNING = 0.6;
/** All of it that comes through when nobody holds. */
const FORCE = 0.7;

const gain = (ms: number) =>
  ms > GOOD ? -0.14 : 0.42 * (1 - (0.85 * ms) / GOOD);
const force = (ms: number) => FORCE * (1 - (0.5 * ms) / GOOD);

/** What beat `i` brings to Team A. Who holds has written down how much came through (%). */
function brings(kind: Kind, a: number, b: number): number {
  if (kind === 'both') return gain(a) - gain(b);
  const [push, through] = kind ? [b, a] : [a, b];
  const by = push > GOOD ? -0.12 : (force(push) * Math.min(100, through)) / 100;
  return kind ? -by : by;
}
/** Both get tired: late pushes count more. */
const weigh = (i: number) => 1 + Math.max(0, i - 4) / 2.5;

/** Where the hands are: 1 on the table for Team A, −1 for Team B. */
export function duel(
  a: readonly number[],
  b: readonly number[],
  even: Team,
  kinds: readonly Kind[] = [],
) {
  let lean = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
    lean += brings(kinds[i] ?? 'both', a[i]!, b[i]!) * weigh(i);
    if (Math.abs(lean) >= 1)
      return { lean, winner: (lean > 0 ? 0 : 1) as Team };
    if (i === RINGS - 1)
      return {
        lean,
        winner: Math.abs(lean) < 1e-9 ? even : ((lean > 0 ? 0 : 1) as Team),
      };
  }
  return { lean, winner: undefined };
}

interface Beats {
  /** What comes next for this player; undefined: he has to wait. */
  next: () => 'push' | 'hold' | undefined;
  /** How long the next ring needs (s). */
  seconds: () => number;
  /** The click of the one who pushes now, when it is known here (ms). */
  came: () => number | undefined;
  /** This beat is over: how far off the click was, or how much came through. */
  done: (n: number) => void;
}

/** What one player has to do on his own screen; what it brings is counted outside. */
class Rings extends Round {
  /** The round is over: 1 near side, −1 far side. */
  verdict: -1 | 0 | 1 = 0;
  /** So much of the push that goes on has come through, 0..1. */
  through = 0;
  private struck = false;
  constructor(private readonly beats: Beats) {
    super(
      {
        ...OPPONENTS.medium,
        good: GOOD / 1000,
        perfect: PERFECT / 1000,
        seconds: ATTACK,
      },
      () => 0.5,
    );
    this.beat = { kind: 'rest', t: 0, at: 0.6 };
  }
  override get winner() {
    return this.verdict;
  }
  override get attacked() {
    return this.struck && super.attacked;
  }
  override push(since = 0): Hit | undefined {
    const { beat } = this;
    if (beat.kind !== 'push' || beat.hit || this.verdict) return undefined;
    const t = beat.t + since;
    const ms = Math.round(Math.abs(t - beat.at) * 1000);
    beat.hit = this.last =
      ms <= PERFECT
        ? 'perfect'
        : ms <= GOOD
          ? 'good'
          : t < beat.at
            ? 'early'
            : 'late';
    this.beats.done(ms > GOOD ? MISS : ms);
    return beat.hit;
  }
  override update(dt: number, holding: boolean) {
    if (this.verdict) return;
    const { beat, beats } = this;
    this.time += dt;
    beat.t += dt;
    if (beat.kind === 'push') {
      if (beat.t > beat.at + GOOD / 1000) {
        if (!beat.hit) {
          beat.hit = this.last = 'late';
          beats.done(MISS);
        }
        this.rest(0.45);
      }
    } else if (beat.kind === 'hold') this.holds(dt, holding);
    else if (beat.t > beat.at) {
      const kind = beats.next();
      const at = kind && beats.seconds();
      if (kind === 'push') this.beat = { kind, t: 0, at: at! };
      // The ring of the other one runs meanwhile; the warning is as short as ever.
      else if (kind && beat.t > beat.at + at! - WARNING) {
        this.struck = false;
        this.through = 0;
        this.beat = { kind, t: 0, at: WARNING };
      }
    }
    this.strength = tire(this.strength, holding, dt);
  }
  private holds(dt: number, holding: boolean) {
    const { beat, beats } = this;
    const came = beats.came();
    if (!this.struck) {
      if (came === undefined) {
        // His word is still on the way.
        beat.at = Math.max(beat.at, beat.t + 0.02);
        return;
      }
      if (came > GOOD) {
        beats.done(0);
        return this.rest(0.45);
      }
      if (beat.t < WARNING) return;
      this.struck = true;
      beat.at = beat.t;
      return;
    }
    this.through += (dt / ATTACK) * passes(holding, this.strength);
    if (beat.t <= beat.at + ATTACK) return;
    beats.done(Math.round(100 * Math.min(1, this.through)));
    this.rest(0.45);
  }
  private rest(at: number) {
    this.struck = false;
    this.beat = { kind: 'rest', t: 0, at };
  }
}
/** What comes through somebody who holds or not, as in the game for one (rules.ts). */
const passes = (holding: boolean, strength: number) =>
  holding ? 0.6 - 0.58 * Math.sqrt(strength) : 1;
const tire = (strength: number, holding: boolean, dt: number) =>
  Math.min(1, Math.max(0, strength + (holding ? -0.3 : 0.32) * dt));

const sideWord = z.strictObject({
  hits: z.array(z.number().int().min(0).max(MISS)).max(RINGS),
  /** He holds now. */
  hold: z.boolean().optional(),
  /** What is left of his strength (%). */
  s: z.number().int().min(0).max(100).optional(),
});
/** Everything this computer knows best, so that only the newest word counts. */
const armWord = z.strictObject({
  a: sideWord.optional(),
  b: sideWord.optional(),
});
type ArmWord = z.infer<typeof armWord>;
const SIDE = ['a', 'b'] as const;

/** A computer's player: how far off he is (ms), how often he misses, what comes through (%). */
const LEVELS = [
  { ms: [50, 165], miss: 0.3, through: [35, 85] },
  { ms: [20, 150], miss: 0.12, through: [15, 60] },
  { ms: [5, 95], miss: 0.05, through: [6, 35] },
] as const;
/** The hands never go over faster than this (of the way to the table, 1/s). */
const SWING = 2.2;
/** He needs so long for a push (s), as the ring of the others does. */
const PACE = 1.5;
/** A round is never longer (s). */
const LONGEST = 90;
/** The own row is told again so often (s), and never more often than this. */
const AGAIN = 2,
  LEAST = 0.09;

/** One of the two as everybody sees him. */
interface Pose {
  /** Entries of his row that have been seen. */
  seen: number;
  /** A push that goes on, and a stumble after a miss: 1 … 0. */
  push: number;
  slip: number;
  hold: boolean;
  strength: number;
}
const calm = (): Pose => ({
  seen: 0,
  push: 0,
  slip: 0,
  hold: false,
  strength: 1,
});

/** For those who only look on: from the side, both faces. */
const ASIDE: View = {
  look: new Vector3(0, 1.15, 0),
  from: new Vector3(1, 0.3, 0.12).normalize(),
  far: 2.05,
  near: 1.75,
  fov: 50,
};
/** Where those stand who wrestle later (x, z in the frame of the table): the crowd leaves this side free. */
const WAIT = [
  [-1.2, 0.35],
  [-1.35, 1],
  [-1, 1.6],
  [-0.35, 1.9],
  [0.3, 1.95],
  [-1.9, 0.6],
] as const;

const at = new Vector3();

export class SharedArm extends ArmSession {
  // Not there yet while the game for one is being made.
  readonly turns!: Turns<ArmWord>;
  /** The round on this screen, counted over the whole match. */
  nth = 0;
  bouts: Bout[] = [];
  private plan = '';
  private seated = -1;
  /** Which of the others are here: one bit for each. */
  private around = 0;
  private hits: [number[], number[]] = [[], []];
  /** What came about rounds this screen has not reached. */
  private readonly rows = new Map<number, number[]>();
  private readonly pushed: [number, number] = [0, 0];
  private kinds: Kind[] = [];
  private readonly poses: [Pose, Pose] = [calm(), calm()];
  /** So much of the push that goes on has come through, 0..1. */
  private flow = 0;
  /** How long it has gone on (s). */
  private going = 0;
  private readonly bench: Bench;
  private toldAt = 0;
  private since = 0;
  private readonly luck: () => number;
  private end: MiniGameResult | undefined;

  constructor(readonly room: SharedContext) {
    super(room, 'medium');
    const { teams } = room.match;
    this.luck = rng(room.match.seed + 5);
    this.bench = new Bench(this.root);
    const turns = new Turns<ArmWord>(room, {
      words: armWord,
      letters: /^[01]*$/,
      over: (log) =>
        this.bouts.length > 0 && this.stands(log).bout >= this.bouts.length,
      // Both have a part in it: the chief tells who has won.
      owner: () => undefined,
      hear: (p, w, from) => {
        for (const side of [0, 1] as const) {
          const he = w[SIDE[side]],
            m = this.fighter(p, side);
          if (!he || turns.isYou(m) || !turns.speaks(from, m)) continue;
          const row = this.rowOf(p, side);
          for (let i = row.length; i < he.hits.length; i += 1)
            row.push(he.hits[i]!);
          if (p !== this.nth) continue;
          const pose = this.poses[side];
          pose.hold = he.hold ?? false;
          if (he.s !== undefined) pose.strength = he.s / 100;
        }
      },
    });
    this.turns = turns;
    this.wins = [0, 0];
    this.sizes = [teams[0].length, teams[1].length];
    this.next();
    this.turns.listen();
  }
  private readonly sizes: [number, number];

  // ------------------------------------------------------------------- people

  protected override get toWin(): number {
    return ROUNDS[this.room?.choice?.('rounds') ?? 1] ?? ROUNDS_TO_WIN;
  }
  private stands(log: string) {
    return standing(log, this.bouts, this.toWin);
  }
  protected override get paired(): boolean {
    return Boolean(this.turns?.started && this.bouts?.length);
  }
  protected override get view(): View {
    return this.room?.watching ? ASIDE : super.view;
  }
  private get yours() {
    return this.turns.isYou(this.fighter(this.nth, this.near));
  }

  private get near(): Team {
    return this.turns.team;
  }
  private rowOf(p: number, side: Team) {
    const k = p * 2 + side;
    let row = this.rows.get(k);
    if (!row) this.rows.set(k, (row = []));
    return row;
  }
  private boutAt(p: number) {
    return this.bouts[this.stands(this.turns.log.slice(0, p)).bout];
  }
  private fighter(p: number, side: Team): Member | undefined {
    const i = this.boutAt(p)?.sides[side];
    return i === undefined ? undefined : this.room.match.teams[side][i];
  }
  private called(m: Member | undefined) {
    return this.room.nameOf(m ?? { bot: 1 });
  }
  protected override get name(): string {
    if (!this.turns) return super.name;
    return this.called(this.fighter(this.nth, other(this.near)));
  }

  protected override get sides(): readonly [string, string] | undefined {
    // Asked while the game for one is being made as well.
    if (!this.bouts?.length || this.yours) return undefined;
    return [this.called(this.fighter(this.nth, this.near)), this.name];
  }

  /** The two of this bout sit down, own team on the near side. */
  private seat(n: number) {
    const bout = this.bouts[n];
    if (!bout || this.seated === n) return;
    this.seated = n;
    const sit = (team: Team, side: 1 | -1) => {
      const i = bout.sides[team];
      const m = i === undefined ? undefined : this.turns.roster[team][i];
      const look = m && this.room.lookOf(m);
      const who: Fighter = {
        id: `arm:${n}:${team}`,
        body: bout.body,
        shirt: look?.outfitColor ?? OUTFIT_COLORS[3],
      };
      if (look) who.avatar = look;
      return new Wrestler(this.players, who, side, this.root);
    };
    this.root.remove(this.you.root, this.other.root);
    this.you = sit(this.near, 1);
    this.other = sit(other(this.near), -1);
    this.wait(bout);
  }
  /** The others stand at the table and look on. */
  private wait(bout: Bout) {
    const guests = new Map<string, { look: PeerLook; seat: Seat }>();
    const { turns } = this;
    const here = this.room.present();
    for (const t of [this.near, other(this.near)])
      turns.roster[t].forEach((m, i) => {
        const look = this.room.lookOf(m);
        const place = WAIT[guests.size];
        if (i === bout.sides[t] || !look || !('id' in m) || !place) return;
        // Who has left walks about on the campus again.
        if (!turns.isYou(m) && !here.has(m.id)) return;
        const [x, z] = place;
        guests.set(m.id, {
          look,
          seat: { x, y: 0, z, yaw: Math.atan2(x, z) },
        });
      });
    this.bench.put(guests);
  }

  private watchBench() {
    const { roster } = this.turns;
    const here = this.room.present();
    let around = 0,
      bit = 1;
    for (const team of roster)
      for (const m of team) {
        if ('id' in m && here.has(m.id)) around |= bit;
        bit <<= 1;
      }
    if (around === this.around) return;
    this.around = around;
    const bout = this.bouts[this.seated];
    if (bout) this.wait(bout);
  }

  /** Who meets whom is said by one, because somebody may have left already. */
  private arrange() {
    const { turns, room } = this;
    if (!turns.plan && turns.started && turns.isChief) {
      const bodies = (t: Team) =>
        turns.roster[t].map((m) => room.lookOf(m)?.body);
      turns.setPlan(writePlan(boutsOf(bodies(0), bodies(1))));
    }
    if (turns.plan === this.plan) return;
    const bouts = readPlan(turns.plan, this.sizes);
    if (!bouts) return;
    this.plan = turns.plan;
    this.bouts = bouts;
    this.seated = -1;
    this.next();
  }

  // ------------------------------------------------------------------- rounds

  protected override next() {
    const { turns } = this;
    if (!turns) return super.next();
    this.nth = turns.log.length;
    for (const k of this.rows.keys()) if (k < this.nth * 2) this.rows.delete(k);
    this.hits = [this.rowOf(this.nth, 0), this.rowOf(this.nth, 1)];
    this.since = this.toldAt = this.flow = 0;
    this.pushed[0] = this.pushed[1] = 0;
    const seed = this.room.match.seed + this.nth * 7919;
    this.kinds = kindsOf(seed);
    this.hits.forEach((row, t) =>
      // Whoever comes later does not see all of it again.
      Object.assign(this.poses[t]!, calm(), { seen: row.length }),
    );
    const now = this.stands(turns.log);
    this.wins = [now.wins[this.near], now.wins[other(this.near)]];
    this.seat(now.bout);
    super.next();
    const { near } = this;
    const mine = this.hits[near],
      his = this.hits[other(near)];
    const { yours } = this;
    const random = rng(seed + 1);
    // One number for every ring, the same on both sides.
    const rings = Array.from({ length: RINGS }, () => 0.2 * random());
    this.round = new Rings({
      next: () => {
        const i = mine.length;
        // Both at the same time, so that one sees the other one push.
        if (!yours || i >= RINGS || his.length < i) return undefined;
        const kind = this.kinds[i]!;
        return kind === 'both' || kind === near ? 'push' : 'hold';
      },
      // Smaller and smaller, the same for both.
      seconds: () =>
        Math.max(0.7, 1.15 - mine.length * 0.015) + rings[mine.length]!,
      came: () => his[mine.length],
      done: (n) => {
        mine.push(n);
        this.tellAll();
      },
    });
  }
  /** Tells what this computer knows best: the own row, and that of a computer's player. */
  private tellAll() {
    const w: ArmWord = {};
    for (const side of [0, 1] as const) {
      if (!this.turns.decides(this.fighter(this.nth, side))) continue;
      const { hold, strength } = this.poses[side];
      w[SIDE[side]] = {
        hits: this.hits[side],
        ...(hold ? { hold } : {}),
        s: Math.round(100 * strength),
      };
    }
    if (!w.a && !w.b) return;
    this.toldAt = this.since;
    this.turns.say(this.nth, w);
  }

  protected override after() {
    if (this.turns.log.length > this.nth && !this.over) this.next();
  }
  private get over() {
    return (
      this.bouts.length > 0 &&
      this.stands(this.turns.log).bout >= this.bouts.length
    );
  }

  /** Pushes for those whom nobody else moves. */
  private computers() {
    const { hits, turns, pushed, poses, luck, since } = this;
    const { ms, miss, through } =
      LEVELS[this.room.choice?.('level') ?? LEVEL] ?? LEVELS[LEVEL];
    for (const side of [0, 1] as const) {
      const m = this.fighter(this.nth, side);
      if (turns.isYou(m) || !turns.decides(m)) continue;
      const row = hits[side],
        his = hits[other(side)],
        i = row.length;
      // The next beat begins for both at the same moment.
      if (i > his.length) pushed[side] = since;
      const between = ([from, to]: readonly [number, number]) =>
        Math.round(from + (to - from) * luck());
      const holds = this.attacks === other(side);
      if (holds !== poses[side].hold) {
        poses[side].hold = holds;
        this.toldAt = -AGAIN;
      }
      if (i >= RINGS || i > his.length) continue;
      if (this.kinds[i] === other(side)) {
        // He holds as long as the push lasts.
        if (his.length <= i || (holds && this.going < ATTACK)) continue;
        row.push(his[i]! > GOOD ? 0 : between(through));
        pushed[side] = since;
      } else {
        if (since - pushed[side] < PACE) continue;
        row.push(luck() < miss ? MISS : between(ms));
      }
      this.tellAll();
    }
  }

  /** The team that pushes now while the other one holds. */
  private get attacks(): Team | undefined {
    const { hits, kinds } = this;
    const i = Math.min(hits[0].length, hits[1].length),
      kind = kinds[i];
    if (kind === undefined || kind === 'both') return undefined;
    const ms = hits[kind][i];
    return ms !== undefined && ms <= GOOD ? kind : undefined;
  }

  /** What is new in the two rows is seen in the bodies. */
  private pose(dt: number) {
    const { hits, poses, kinds, attacks, near, yours } = this;
    const round = this.round as Rings;
    for (const side of [0, 1] as const) {
      const p = poses[side];
      p.push = Math.max(0, p.push - dt * 1.9);
      p.slip = Math.max(0, p.slip - dt * 2.5);
      for (; p.seen < hits[side].length; p.seen += 1) {
        const kind = kinds[p.seen];
        if (kind === other(side)) continue;
        const ms = hits[side][p.seen]!;
        if (ms <= GOOD) p.push = 1;
        else p.slip = 1;
        if (yours) continue;
        const who = this.called(this.fighter(this.nth, side));
        this.message = ms <= GOOD ? `${who} pushes!` : `${who} missed.`;
        this.sound(ms <= GOOD ? 'ball-catch' : 'ui-error', 0.4);
      }
      if (attacks === side) p.push = 1;
    }
    if (attacks === undefined) {
      this.flow = this.going = 0;
      return;
    }
    this.going += dt;
    const holder = other(attacks);
    if (yours && holder === near) this.flow = round.through;
    else
      this.flow = Math.min(
        1,
        this.flow +
          (dt / ATTACK) * passes(poses[holder].hold, poses[holder].strength),
      );
  }
  protected override get force() {
    if (!this.poses) return super.force;
    return Math.max(this.poses[0].push, this.poses[1].push);
  }
  protected override get holding() {
    return Boolean(this.turns) && this.yours && super.holding;
  }
  protected override feel(mine: Situation, theirs: Situation) {
    if (!this.poses) return;
    const { attacks, near } = this;
    for (const [now, side] of [
      [mine, near],
      [theirs, other(near)],
    ] as const) {
      const p = this.poses[side],
        o = this.poses[other(side)];
      // A miss is answered by the other one.
      now.push = Math.max(p.push, 0.7 * o.slip);
      now.guard = p.hold ? 1 : attacks === other(side) ? 0.25 : 0.6 * o.push;
      now.tired = 1 - p.strength;
    }
  }

  protected override play(dt: number) {
    const { turns, hits, nth: turn, near, poses } = this;
    const round = this.round as Rings;
    this.since += dt;
    const { holding } = this;
    round.update(dt, holding);
    if (this.yours) {
      const me = poses[near];
      me.strength = round.strength;
      if (me.hold !== holding) {
        me.hold = holding;
        this.toldAt = Math.min(this.toldAt, this.since - AGAIN + LEAST);
      }
    }
    for (const side of [0, 1] as const)
      if (!turns.isYou(this.fighter(turn, side)))
        poses[side].strength = tire(poses[side].strength, poses[side].hold, dt);
    if (round.last) this.tell(round.last);
    this.computers();
    this.pose(dt);
    this.cues();
    if (this.since - this.toldAt > AGAIN) this.tellAll();
    const { lean, winner } = duel(
      hits[0],
      hits[1],
      (turn % 2) as Team,
      this.kinds,
    );
    if (turns.isChief) {
      if (winner !== undefined) turns.decide(turn, String(winner));
      else if (this.since > LONGEST) turns.decide(turn, lean < 0 ? '1' : '0');
    }
    const to = Math.max(-0.97, Math.min(0.97, lean + this.pending()));
    const most = SWING * dt;
    round.lean += Math.max(
      -most,
      Math.min(most, (near ? -to : to) - round.lean),
    );
    const letter = turns.log[turn];
    if (!letter) return;
    const won = Number(letter) === near;
    this.ended = this.tilt;
    round.verdict = won ? 1 : -1;
    round.lean = round.verdict;
    this.wins[won ? 0 : 1] += 1;
    this.phase = 'down';
    this.t = 0;
    this.bench.applaud();
    const m = this.fighter(turn, won ? near : other(near));
    this.message = turns.isYou(m)
      ? 'Down! Your round.'
      : `Down! The round goes to ${this.called(m)}.`;
  }
  /** What is seen before both rows have it: a push that goes on, or that of one alone. */
  private pending(): number {
    const { hits, kinds, attacks, flow } = this;
    const [a, b] = hits;
    const i = Math.min(a.length, b.length);
    if (attacks !== undefined) {
      const by = force(hits[attacks][i]!) * flow * weigh(i);
      return attacks ? -by : by;
    }
    if (a.length === b.length || kinds[i] !== 'both') return 0;
    // Only the beginning of it: the other one pushes at the same moment.
    return (a.length > b.length ? gain(a[i]!) : -gain(b[i]!)) / 2;
  }

  override push() {
    if (this.yours) super.push();
  }

  override update(dt: number) {
    const { turns } = this;
    if (!turns) return super.update(dt);
    if (this.end) return;
    turns.tick(dt);
    this.arrange();
    this.watchBench();
    if (
      turns.ended &&
      // Hands are shaken after the last round.
      ((this.phase === 'down' && this.t > END.shaken) ||
        turns.after > END.shaken + 1.5)
    ) {
      this.end = this.finish();
      return;
    }
    // Nobody pushes before all are there and know who meets whom.
    if (!turns.started || !this.bouts.length) this.t = 0;
    super.update(dt);
    this.bench.update(dt, this.root.localToWorld(at.set(0, 1.1, 0)));
  }

  // --------------------------------------------------------------------- end

  private finish(): MiniGameResult {
    const { turns, bouts } = this;
    const { score, past } = this.stands(turns.log);
    return turns.result(
      score,
      bouts.map(({ sides }, n) => {
        const [a, b] = ([0, 1] as const).map((t) =>
          this.called(
            sides[t] === undefined
              ? undefined
              : this.room.match.teams[t][sides[t]],
          ),
        );
        const [x, y] = past[n] ?? [0, 0];
        return `${a} ${x} – ${y} ${b}`;
      }),
    );
  }
  override result() {
    return this.end;
  }

  turnSign(): TurnSign | undefined {
    const { turns, near, bouts } = this;
    const { log } = turns;
    const { bout } = this.stands(log);
    if (!bouts.length || bout >= bouts.length) return undefined;
    const pair = (n: number) =>
      ([near, other(near)] as const).map((t) => {
        const i = bouts[n]?.sides[t];
        return i === undefined ? undefined : this.room.match.teams[t][i];
      });
    const words = (n: number) =>
      pair(n)
        .map((m) => this.called(m))
        .join(' against ');
    const more = bout + 1 < bouts.length;
    return {
      now: words(bout),
      next: more ? words(bout + 1) : undefined,
      you: pair(bout).some(turns.isYou)
        ? 'now'
        : more && pair(bout + 1).some(turns.isYou)
          ? 'next'
          : undefined,
    };
  }

  override hud(): MiniGameHud {
    const { turns, near, bouts, nth: turn } = this;
    const now = this.stands(turns.log.slice(0, turn));
    const { score } = this.stands(turns.log);
    const me = this.fighter(turn, near);
    const yours = turns.isYou(me);
    const mine = bouts.findIndex(({ sides }) => {
      const i = sides[near];
      return i !== undefined && turns.isYou(turns.roster[near][i]);
    });
    const status = !turns.started
      ? `Waiting for ${turns.missing}…`
      : !bouts.length
        ? 'One moment…'
        : this.message ||
          (yours
            ? 'Click when the ring meets the hands.'
            : `${this.called(me)} wrestles for ${turns.teamName(near)}`);
    const place =
      mine > now.bout
        ? mine === now.bout + 1
          ? 'You are next.'
          : `You wrestle in pair ${mine + 1}.`
        : 'You have wrestled. Watch your team.';
    const nameA = sideName(this.room, 0, near),
      nameB = sideName(this.room, 1, near);
    const pairs =
      bouts.length > 1
        ? `${nameA} ${score[0]} – ${score[1]} ${nameB} · pair ${Math.min(now.bout + 1, bouts.length)} of ${bouts.length} · `
        : '';
    const { watching } = this.room;
    return {
      // Nobody sits there before the pairs are known: the one line says for whom it waits.
      score: !bouts.length
        ? status
        : `${this.called(me)} ${this.wins[0]} – ${this.wins[1]} ${this.name}`,
      status: pairs + status,
      keys: yours
        ? [...KEYS, ['Esc', 'leave']]
        : [['Esc', watching ? 'stop watching' : 'leave']],
      help: yours
        ? 'Left click (Space) pushes when the ring closes round the hands. Right button (F) holds while the other one pushes; let go in between, holding makes tired. Esc: leave'
        : watching
          ? 'You watch · Esc: stop watching'
          : `${place} You are in ${turns.teamName(near)}, on the near side. Esc: leave`,
      board: this.table(status),
    };
  }
  /** Names and strength stand on the sign over the hands. */
  private table(say: string): BoardHud {
    const { round, phase } = this;
    const { beat } = round;
    return {
      players: [],
      actions: [],
      say,
      state: [
        phase,
        this.nth,
        this.wins.join('-'),
        round.lean.toFixed(2),
        beat.kind,
        (beat.at - beat.t).toFixed(3),
      ].join('|'),
    };
  }

  override dispose() {
    this.turns.dispose();
    this.bench.dispose();
    super.dispose();
  }
}

export const startArmwrestling = (ctx: SharedContext): Session =>
  new SharedArm(ctx);
