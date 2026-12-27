import { z } from 'zod';
import { ArmSession } from '../../minigames/armwrestling/game';
import {
  OPPONENTS,
  ROUNDS_TO_WIN,
  Round,
} from '../../minigames/armwrestling/rules';
import type { Hit } from '../../minigames/armwrestling/rules';
import { END } from '../../minigames/armwrestling/strain';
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
import type { TurnSign } from './order';
import { TEAM, other } from './rally-rules';
import type { Team } from './rally-rules';
import { Turns } from './turns';

// Arm wrestling for two teams: one of each at the table, best of three, then
// the next two. Both see the same rings. Every computer judges its own clicks
// and tells them all, always the whole row; from the two rows everybody counts
// the same lean. The chief says who has won a round. Hands meet only between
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
export function standing(log: string, bouts: readonly Bout[]): Standing {
  const s: Standing = { bout: 0, wins: [0, 0], score: [0, 0], past: [] };
  for (const c of log) {
    const t: Team = c === '1' ? 1 : 0;
    s.wins[t] += 1;
    if (s.wins[t] < ROUNDS_TO_WIN) continue;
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

/** How far off a click was (ms); this is a miss. */
export const MISS = 999;
/** Later or earlier than this is no push (ms). */
const GOOD = 170,
  PERFECT = 55;
/** So many rings at most; then the one who is ahead has won. */
export const RINGS = 24;

const gain = (ms: number) =>
  ms > GOOD ? -0.12 : 0.3 * (1 - (0.75 * ms) / GOOD);

/** Where the hands are: 1 on the table for Team A, −1 for Team B. */
export function duel(a: readonly number[], b: readonly number[], even: Team) {
  let lean = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
    // Both get tired: late pushes count more.
    lean += (gain(a[i]!) - gain(b[i]!)) * (1 + Math.max(0, i - 8) / 6);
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

/** The rings of one player on his own screen; what they bring is counted outside. */
class Rings extends Round {
  /** The round is over: 1 near side, −1 far side. */
  verdict: -1 | 0 | 1 = 0;
  constructor(
    private readonly seconds: () => number,
    /** The next ring may come. */
    private readonly may: () => boolean,
    private readonly hit: (ms: number) => void,
  ) {
    super(
      { ...OPPONENTS.medium, good: GOOD / 1000, perfect: PERFECT / 1000 },
      () => 0.5,
    );
  }
  override get winner() {
    return this.verdict;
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
    this.hit(Math.min(MISS, ms));
    return beat.hit;
  }
  override update(dt: number) {
    if (this.verdict) return;
    const { beat } = this;
    this.time += dt;
    beat.t += dt;
    if (beat.kind === 'push') {
      if (beat.t <= beat.at + GOOD / 1000) return;
      if (!beat.hit) {
        beat.hit = this.last = 'late';
        this.hit(MISS);
      }
      this.beat = { kind: 'rest', t: 0, at: 0.45 };
    } else if (beat.t > beat.at && this.may())
      this.beat = { kind: 'push', t: 0, at: this.seconds() };
  }
}

const armWord = z.strictObject({
  side: z.union([z.literal(0), z.literal(1)]),
  hits: z.array(z.number().int().min(0).max(MISS)).max(RINGS),
});
type ArmWord = z.infer<typeof armWord>;

/** A computer's player pushes so often (s). */
const PACE = 1.6;
/** A round is never longer (s). */
const LONGEST = 80;
/** The own row is told again so often (s). */
const AGAIN = 2;

export class SharedArm extends ArmSession {
  // Not there yet while the game for one is being made.
  readonly turns!: Turns<ArmWord>;
  /** The round on this screen, counted over the whole match. */
  nth = 0;
  bouts: Bout[] = [];
  private plan = '';
  private seated = -1;
  private hits: [number[], number[]] = [[], []];
  /** What came about rounds this screen has not reached. */
  private readonly rows = new Map<number, number[]>();
  private readonly pushed: [number, number] = [0, 0];
  private toldAt = 0;
  private since = 0;
  private readonly luck: () => number;
  private end: MiniGameResult | undefined;

  constructor(readonly room: SharedContext) {
    super(room, 'medium');
    const { teams } = room.match;
    this.luck = rng(room.match.seed + 5);
    this.turns = new Turns<ArmWord>(room, {
      words: armWord,
      letters: /^[01]*$/,
      over: (log) =>
        this.bouts.length > 0 &&
        standing(log, this.bouts).bout >= this.bouts.length,
      // Both have a part in it: the chief tells who has won.
      owner: () => undefined,
      hear: (p, w, from) => {
        if (!this.turns.speaks(from, this.fighter(p, w.side))) return;
        const row = this.rowOf(p, w.side);
        for (let i = row.length; i < w.hits.length; i += 1)
          row.push(w.hits[i]!);
      },
    });
    this.wins = [0, 0];
    this.sizes = [teams[0].length, teams[1].length];
    this.next();
    this.turns.listen();
  }
  private readonly sizes: [number, number];

  // ------------------------------------------------------------------- people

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
    return this.bouts[standing(this.turns.log.slice(0, p), this.bouts).bout];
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
    if (!this.bouts?.length) return undefined;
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
    for (const k of this.rows.keys())
      if (k < this.nth * 2) this.rows.delete(k);
    this.hits = [this.rowOf(this.nth, 0), this.rowOf(this.nth, 1)];
    this.since = this.toldAt = 0;
    this.pushed[0] = this.pushed[1] = 0;
    const now = standing(turns.log, this.bouts);
    this.wins = [now.wins[this.near], now.wins[other(this.near)]];
    this.seat(now.bout);
    super.next();
    const mine = this.hits[this.near],
      his = this.hits[other(this.near)];
    const yours = turns.isYou(this.fighter(this.nth, this.near));
    const random = rng(this.room.match.seed + this.nth * 7919);
    this.round = new Rings(
      // Smaller and smaller, the same for both.
      () => Math.max(0.7, 1.15 - mine.length * 0.015) + 0.2 * random(),
      () => yours && mine.length < RINGS && mine.length <= his.length + 1,
      (ms) => {
        mine.push(ms);
        this.tellRow(this.near);
      },
    );
  }
  private tellRow(side: Team) {
    this.toldAt = this.since;
    this.turns.say(this.nth, { side, hits: this.hits[side] });
  }

  protected override after() {
    if (this.turns.log.length > this.nth && !this.over) this.next();
  }
  private get over() {
    return (
      this.bouts.length > 0 &&
      standing(this.turns.log, this.bouts).bout >= this.bouts.length
    );
  }

  /** Pushes for those whom nobody else moves. */
  private computers() {
    const { hits, turns, pushed } = this;
    for (const side of [0, 1] as const) {
      const m = this.fighter(this.nth, side);
      if (turns.isYou(m) || !turns.decides(m)) continue;
      const row = hits[side];
      if (
        row.length >= RINGS ||
        row.length > hits[other(side)].length ||
        this.since - pushed[side] < PACE
      )
        continue;
      pushed[side] = this.since;
      const { luck } = this;
      row.push(luck() < 0.12 ? MISS : Math.round(20 + 130 * luck()));
      this.tellRow(side);
    }
  }

  protected override play(dt: number) {
    const { turns, hits, nth: turn, near } = this;
    const round = this.round as Rings;
    this.since += dt;
    round.update(dt);
    if (round.last) this.tell(round.last);
    this.computers();
    if (this.since - this.toldAt > AGAIN)
      for (const side of [0, 1] as const)
        if (hits[side].length && turns.decides(this.fighter(turn, side)))
          this.tellRow(side);
    const { lean, winner } = duel(hits[0], hits[1], (turn % 2) as Team);
    if (turns.isChief) {
      if (winner !== undefined) turns.decide(turn, String(winner));
      else if (this.since > LONGEST) turns.decide(turn, lean < 0 ? '1' : '0');
    }
    // Your own push is seen at once, before the answer comes.
    const ahead = hits[near].length - hits[other(near)].length;
    const own = ahead > 0 ? gain(hits[near].at(-1)!) : 0;
    const seen = (near ? -lean : lean) + own;
    round.lean = Math.max(-0.97, Math.min(0.97, seen));
    const letter = turns.log[turn];
    if (!letter) return;
    const won = Number(letter) === near;
    this.ended = this.tilt;
    round.verdict = won ? 1 : -1;
    round.lean = round.verdict;
    this.wins[won ? 0 : 1] += 1;
    this.phase = 'down';
    this.t = 0;
    const m = this.fighter(turn, won ? near : other(near));
    this.message = turns.isYou(m)
      ? 'Down! Your round.'
      : `Down! The round goes to ${this.called(m)}.`;
  }

  override push() {
    if (this.turns.isYou(this.fighter(this.nth, this.near))) super.push();
  }

  override update(dt: number) {
    const { turns } = this;
    if (!turns) return super.update(dt);
    if (this.end) return;
    turns.tick(dt);
    this.arrange();
    if (
      turns.ended &&
      ((this.phase === 'down' && this.t > END.next) || turns.after > 3)
    ) {
      this.end = this.finish();
      return;
    }
    // Nobody pushes before all are there and know who meets whom.
    if (!turns.started || !this.bouts.length) this.t = 0;
    super.update(dt);
  }

  // --------------------------------------------------------------------- end

  private finish(): MiniGameResult {
    const { turns, bouts } = this;
    const { score, past } = standing(turns.log, bouts);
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
    const { bout } = standing(log, bouts);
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
    const now = standing(turns.log.slice(0, turn), bouts);
    const { score } = standing(turns.log, bouts);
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
            : `${this.called(me)} wrestles for ${TEAM[near]}`);
    const place =
      mine > now.bout
        ? mine === now.bout + 1
          ? 'You are next.'
          : `You wrestle in pair ${mine + 1}.`
        : 'You have wrestled. Watch your team.';
    return {
      // Nobody sits there before the pairs are known.
      score: !bouts.length
        ? 'A 0 – 0 B'
        : `${this.called(me)} ${this.wins[0]} – ${this.wins[1]} ${this.name}`,
      status: `A ${score[0]} – ${score[1]} B · pair ${Math.min(now.bout + 1, bouts.length || 1)} of ${bouts.length || 1} · ${status}`,
      help: yours
        ? 'Left click (Space) pushes when the ring closes round the hands. The closer, the stronger. Esc leaves.'
        : `${place} You are in ${TEAM[near]}, on the near side. Esc leaves.`,
      ...(bouts.length ? { board: this.table(this.called(me), status) } : {}),
    };
  }
  private table(you: string, say: string): BoardHud {
    const { near, round, phase } = this;
    const side = (name: string, team: Team) => ({
      name,
      note: TEAM[team],
      color: team ? '#3c5f8c' : '#8c2f2f',
      active: phase === 'play',
    });
    return {
      players: [side(you, near), side(this.name, other(near))],
      actions: [],
      say,
      state: [
        phase,
        this.nth,
        this.wins.join('-'),
        round.lean.toFixed(2),
      ].join('|'),
    };
  }

  override dispose() {
    this.turns.dispose();
    super.dispose();
  }
}

export const startArmwrestling = (ctx: SharedContext): Session =>
  new SharedArm(ctx);
