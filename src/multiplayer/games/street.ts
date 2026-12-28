import { Mesh, MeshBasicMaterial, RingGeometry } from 'three';
import type { Vector3 } from 'three';
import { z } from 'zod';
import { StreetSession } from '../../minigames/streetcricket/game';
import type { Click, Delivery } from '../../minigames/streetcricket/game';
import { Judge, ROUNDS, RUNS } from '../../minigames/streetcricket/rules';
import type { Call, OutBy, Round } from '../../minigames/streetcricket/rules';
import type { Athlete } from '../../minigames/sports/athlete';
import { FIELD_READY } from '../../minigames/sports/motion';
import type {
  MiniGameHud,
  MiniGameResult,
  Session,
} from '../../minigames/types';
import { aimWithMouse } from '../../state/mouse-lock';
import { rng } from '../../systems/npc';
import type { SharedContext } from '../contract';
import type { Member } from '../protocol';
import { does, placeFor } from './order';
import type { TurnSign } from './order';
import { other } from './rally-rules';
import type { Team } from './rally-rules';
import { chosen } from './setup/others';
import { LOOKS_ON, sideName, teamName } from './table';
import { Turns, fair } from './turns';

// Street cricket for two teams: one bats, one of the other team bowls to him
// and chooses where the ball lands and what it does; then the sides change.
// The ball belongs to the computer of the batter, because his click decides.
// The others see it a moment later, so that his swing is known when the ball
// comes to the bat, and they show the call that he has seen.

// --------------------------------------------------------------------- rules

const LETTERS: Record<OutBy, string> = {
  bowled: 'b',
  wall: 'w',
  over: 'o',
  caught: 'c',
  onehand: 'h',
};
export const letterOf = (c: Call) => (c.out ? LETTERS[c.out] : String(c.runs));
/** The call again, with its words, from the house rules themselves. */
export function callOf(letter: string): Call {
  const j = new Judge();
  if (letter === 'b') j.bowled();
  else if (letter === 'w') j.wall('far');
  else if (letter === 'o') j.over();
  else if (letter === 'c') j.taken(true);
  else if (letter !== '0') {
    j.bounce();
    if (letter === 'h') j.taken(true);
    else if (letter === String(RUNS.line)) j.line();
    else if (letter === String(RUNS.side)) j.wall('side');
    else if (letter === String(RUNS.lost)) j.lost();
    else j.wall('far');
  }
  j.dead();
  return j.call!;
}

export interface Innings {
  runs: number;
  balls: number;
  outs: number;
}
export interface Standing {
  innings: [Innings, Innings];
  /** 0: the first innings; 2: all is over. */
  now: 0 | 1 | 2;
}
/** One letter for every ball; everybody of a team of `size` bats equally often. */
export function standing(log: string, size: number, about = BALLS): Standing {
  const blank = (): Innings => ({ runs: 0, balls: 0, outs: 0 });
  const s: Standing = { innings: [blank(), blank()], now: 0 };
  for (const c of log) {
    if (s.now === 2) break;
    const i = s.innings[s.now];
    i.balls += 1;
    if (/\d/.test(c)) i.runs += Number(c);
    else i.outs += 1;
    if (
      i.balls >= fair(size, about) ||
      i.outs >= wickets(size) ||
      (s.now === 1 && i.runs > s.innings[0].runs)
    )
      s.now = s.now === 0 ? 1 : 2;
  }
  return s;
}
const BALLS = 8;
/** Nobody is left out: a team has at least as many chances as players. */
const wickets = (size: number) => Math.max(3, size);

// -------------------------------------------------------------------- bowling

interface Kind {
  name: string;
  pace: readonly [number, number];
  turn: number;
  slower: boolean;
}
export const KINDS: readonly Kind[] = [
  { name: 'fast', pace: [17, 19], turn: 0.15, slower: false },
  { name: 'slow', pace: [16, 17.5], turn: 0.2, slower: true },
  { name: 'turning', pace: [13.5, 14.5], turn: 0.55, slower: false },
];
/** Where the ball may land: metres before the bat, and to the side. */
const LENGTH = [2.2, 5.5] as const,
  WIDE = 0.3;

const bowlWord = z.strictObject({
  k: z.literal('bowl'),
  kind: z.number().int().min(0).max(2),
  length: z.number().min(LENGTH[0]).max(LENGTH[1]),
  line: z.number().min(-WIDE).max(WIDE),
});
const batWord = z.strictObject({
  k: z.literal('bat'),
  /** Seconds after the right moment; null: he left the ball alone. */
  error: z.number().min(-2).max(2).nullable(),
  aim: z.number().min(-1).max(1),
  hard: z.boolean(),
});
const streetWord = z.union([bowlWord, batWord]);
type StreetWord = z.infer<typeof streetWord>;
type Bowl = z.infer<typeof bowlWord>;
type Bat = z.infer<typeof batWord>;

/** Time to choose a ball (s); then the computer bowls it. */
const CHOOSE = 8,
  COMPUTER_THINKS = 1.2,
  RESERVE = 4;
/** The others see a ball so much later than the batter (s). */
const BEHIND = 1.1;
/** The swing begins so long before the ball is there (s). */
const EARLY = 0.25;
/** After the call is known a ball is not followed for longer (s). */
const FOLLOW = 3;
/** No ball takes longer (s). */
const LONGEST = 35;

/** How far from the right moment the computer may swing (s): easy, medium, hard. */
const MISTIMES = [0.24, 0.15, 0.09] as const;

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export class SharedStreet extends StreetSession {
  // Not there yet while the game for one is being made.
  readonly turns!: Turns<StreetWord>;
  /** The ball on this screen, counted over both innings. */
  turn = 0;
  readonly size: number;
  /** Balls for a team, about. */
  readonly balls: number;
  private readonly mistimes: number;
  private readonly men: [Athlete[], Athlete[]];
  private readonly bats = new Map<Athlete, { visible: boolean }>();
  /** Boys of the street where a team is too small. */
  private readonly fielders: Athlete[];
  private readonly bowls_ = new Map<number, { w: Bowl; at: number }>();
  private readonly strokes = new Map<number, Bat>();
  private began = 0;
  private knownAt: number | undefined;
  private told = false;
  /** What the computer will do when it bats. */
  private plan: { error: number; click: Click } | undefined;
  private readonly choice = { length: 3.8, line: 0 };
  private readonly mark: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly luck: { next: () => number };
  private readonly own: () => number;
  private news = '';
  private end: MiniGameResult | undefined;

  constructor(readonly room: SharedContext) {
    const { teams, seed } = room.match;
    const luck = { next: rng(seed) };
    const first = (seed % 2) as Team;
    const look = (m: Member | undefined) => (m && room.lookOf(m)) ?? undefined;
    super({
      ...room,
      player: { ...room.player, teleport: () => undefined },
      random: () => luck.next(),
      look: look(teams[first][0]),
      cast: (id) =>
        id === 'street-you'
          ? look(teams[first][0])
          : id === 'street-bowler'
            ? look(teams[other(first)][0])
            : id.startsWith('{')
              ? look(JSON.parse(id) as Member)
              : undefined,
    });
    this.luck = luck;
    this.size = Math.max(teams[0].length, teams[1].length);
    this.balls = chosen(room, 'streetcricket', 'balls');
    this.mistimes = MISTIMES[chosen(room, 'streetcricket', 'level')]!;
    const turns = (this.turns = new Turns<StreetWord>(room, {
      words: streetWord,
      letters: /^[0-4bwoch]*$/,
      over: (log) => this.count(log).now === 2,
      owner: (p) => this.roles(p).batter,
      hear: (p, w, from) => {
        const { batter, bowler } = this.roles(p);
        if (w.k === 'bowl') {
          if (turns.speaks(from, bowler)) this.setBowl(p, w);
        } else if (turns.speaks(from, batter)) this.strokes.set(p, w);
      },
    }));
    this.own = rng(seed + 31 + turns.team);
    const { stage } = this;
    this.fielders = this.mates.slice(0, 3);
    const men = ([0, 1] as const).map((t) =>
      turns.roster[t].map((m, i) => {
        if (!i && t === first) {
          this.bats.set(this.you, this.wood);
          return this.you;
        }
        const man =
          i || t === first
            ? stage.athlete(JSON.stringify(m), '#b5482f', FIELD_READY)
            : this.bowler;
        const bat = stage.shop.bat(0x2d6b4f);
        man.holdThing(bat);
        this.bats.set(man, bat);
        return man;
      }),
    );
    this.men = [men[0]!, men[1]!];
    this.mark = new Mesh(
      stage.shop.own(new RingGeometry(0.1, 0.15, 32).rotateX(-Math.PI / 2)),
      new MeshBasicMaterial({
        color: '#7dff9b',
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.mark.renderOrder = 4;
    stage.root.add(this.mark);
    this.come();
    if (!room.watching) aimWithMouse(room);
    turns.listen();
  }

  // --------------------------------------------------------------------- roles

  private count = (log: string) => standing(log, this.size, this.balls);
  private roles(p: number) {
    const { teams, seed, picks } = this.room.match;
    const s = this.count(this.turns.log.slice(0, p));
    const first = (seed % 2) as Team;
    const inn: 0 | 1 = s.now === 0 ? 0 : 1;
    const side = inn ? other(first) : first;
    const { balls } = s.innings[inn];
    const place = (team: Team, role: 'bat' | 'bowl') =>
      placeFor(picks, team, role, p, balls, teams[team].length);
    const bat = place(side, 'bat'),
      bowl = place(other(side), 'bowl');
    return {
      side,
      bat,
      bowl,
      inn,
      batter: teams[side][bat],
      bowler: teams[other(side)][bowl],
    };
  }
  /** Who bats and bowls now and next; the captain may put in others for the next ball. */
  turnSign(): TurnSign | undefined {
    const { turns } = this;
    const { log, team } = turns;
    if (this.over) return undefined;
    const p = log.length;
    const r = this.roles(p);
    const ends = this.count(`${log}0`).now !== r.inn;
    const count = this.count(log).innings[r.inn].balls + 1;
    const { teams, picks } = this.room.match;
    const then = (t: Team, role: 'bat' | 'bowl') =>
      placeFor(picks, t, role, p + 1, count, teams[t].length);
    const bat = teams[r.side][then(r.side, 'bat')],
      bowl = teams[other(r.side)][then(other(r.side), 'bowl')];
    const role = team === r.side ? 'bat' : 'bowl';
    return {
      now: `${does(this.who(r.batter), 'bat')}, ${does(this.who(r.bowler), 'bowl')}`,
      next: ends
        ? r.inn
          ? 'the last ball'
          : 'the teams change sides'
        : `${does(this.who(bat), 'bat')}, ${does(this.who(bowl), 'bowl')}`,
      you:
        turns.isYou(r.batter) || turns.isYou(r.bowler)
          ? 'now'
          : !ends && (turns.isYou(bat) || turns.isYou(bowl))
            ? 'next'
            : undefined,
      ...(ends || this.room.watching
        ? {}
        : {
            pick: {
              does: `${role}s next`,
              who: then(team, role),
              size: teams[team].length,
              open: true,
              order: { team, role, from: p + 1, n: count },
            },
          }),
    };
  }
  private who = (m: Member | undefined) => this.room.nameOf(m ?? { bot: 1 });
  private get over() {
    return this.count(this.turns.log).now === 2;
  }

  /** The next ball, with the next batter and bowler. */
  private come() {
    const { turns, men } = this;
    this.turn = turns.log.length;
    this.began = turns.time;
    this.knownAt = undefined;
    this.told = false;
    this.plan = undefined;
    for (const p of this.bowls_.keys())
      if (p < this.turn) this.bowls_.delete(p);
    for (const p of this.strokes.keys())
      if (p < this.turn) this.strokes.delete(p);
    const { side, bat, bowl } = this.roles(this.turn);
    for (const man of this.stage.athletes) man.root.visible = false;
    this.you = men[side][bat]!;
    const field = men[other(side)];
    this.bowler = field[bowl]!;
    const rest = field.filter((m) => m !== this.bowler);
    for (let i = 0; i < 3; i += 1) this.mates[i] = rest[i] ?? this.fielders[i]!;
    this.mates[3] = this.bowler;
    for (const man of [this.you, ...this.mates]) {
      man.root.visible = true;
      const wood = this.bats.get(man);
      if (wood) wood.visible = man === this.you;
    }
    this.nextBall();
  }

  // ------------------------------------------------------------------- bowling

  private setBowl(p: number, w: Bowl) {
    if (!this.bowls_.has(p)) this.bowls_.set(p, { w, at: this.turns.time });
  }
  private get bowl() {
    return this.bowls_.get(this.turn);
  }
  /** You choose the next ball now. */
  private get choosing() {
    const { turns, turn } = this;
    return (
      turns.started &&
      !this.bowl &&
      turns.log.length === turn &&
      !this.over &&
      turns.isYou(this.roles(turn).bowler)
    );
  }

  private choose(dt: number) {
    const { turns, turn, choice } = this;
    if (!turns.started || this.bowl || turns.log.length > turn || this.over)
      return;
    const { bowler } = this.roles(turn);
    const { input } = this.room;
    const waited = turns.time - this.began;
    const say = (kind: number, length = choice.length, line = choice.line) => {
      const w: Bowl = { k: 'bowl', kind, length, line };
      this.setBowl(turn, w);
      turns.say(turn, w);
    };
    if (turns.isYou(bowler)) {
      const { forward, right } = input.axes();
      choice.length = clamp(choice.length + forward * -2 * dt, ...LENGTH);
      // He looks at the batter: right of his picture.
      choice.line = clamp(choice.line + right * 0.4 * dt, -WIDE, WIDE);
      for (const i of [0, 1, 2] as const)
        if (input.consume(`choice${(i + 1) as 1 | 2 | 3}`)) return say(i);
      if (waited < CHOOSE) return;
    } else if (turns.decides(bowler)) {
      if (waited < COMPUTER_THINKS) return;
    } else if (!turns.isChief || waited < CHOOSE + RESERVE) return;
    const { own } = this;
    say(
      Math.floor(own() * 3),
      3 + 2 * own(),
      clamp((own() - 0.45) * 0.34, -WIDE, WIDE),
    );
  }

  protected override bowls() {
    const { bowl, turns } = this;
    if (!bowl) return false;
    return (
      turns.decides(this.roles(this.turn).batter) ||
      turns.time - bowl.at > BEHIND
    );
  }
  protected override get level(): Round {
    const base = ROUNDS[1]!;
    const w = this.turns && this.bowl?.w;
    if (!w) return base;
    const { pace, turn } = KINDS[w.kind]!;
    return { ...base, pace, turn };
  }
  /** The same luck for this ball on every computer. */
  private shuffle(part: number) {
    const { seed } = this.room.match;
    this.luck.next = rng(seed + this.turn * 7919 + part * 104729);
  }
  protected override deliver(): Delivery {
    this.shuffle(0);
    const { w } = this.bowl!;
    return {
      slower: KINDS[w.kind]!.slower,
      share: this.luck.next(),
      length: w.length,
      line: w.line,
    };
  }

  // ------------------------------------------------------------------- batting

  private get batting() {
    return this.turns.decides(this.roles(this.turn).batter);
  }
  private get right() {
    return this.contact - this.state.swing;
  }

  protected override click(): Click | undefined {
    const { turns, own } = this;
    const { batter } = this.roles(this.turn);
    if (turns.isYou(batter)) return super.click();
    // Not your ball: what you click means nothing.
    super.click();
    if (!turns.decides(batter)) return undefined;
    this.plan ??= {
      error: (own() + own() - 1) * this.mistimes,
      click: { ago: 0, hard: own() < 0.7, aim: (own() - 0.5) * 1.1 },
    };
    return this.t >= this.right + this.plan.error ? this.plan.click : undefined;
  }

  /** The swing of somebody else, as he made it. */
  private replay() {
    if (this.phase !== 'flight' || this.batting) return;
    const letter = this.turns.log[this.turn];
    let w = this.strokes.get(this.turn);
    if (!w && letter)
      // His word was lost, the call was not.
      w = {
        k: 'bat',
        error: letter === '0' || letter === 'b' ? null : 0.02,
        aim: 0,
        hard: true,
      };
    if (!w || w.error === null || this.contact - this.t > EARLY) return;
    this.swing(w.hard, this.right + w.error, w.aim);
  }

  protected override hit() {
    this.shuffle(1);
    this.tellStroke();
    super.hit();
  }
  private tellStroke() {
    if (this.told || !this.batting) return;
    this.told = true;
    const { error } = this.state;
    this.turns.say(this.turn, {
      k: 'bat',
      error: error === undefined ? null : clamp(error, -2, 2),
      aim: this.shotAim,
      hard: this.hard,
    });
  }

  protected override step() {
    const { turns, turn } = this;
    if (!turns) return super.step();
    // The ball waits at the bat until his word is here.
    if (
      this.phase === 'flight' &&
      !this.passed &&
      this.t > this.contact - 0.02 &&
      !this.batting &&
      !this.strokes.has(turn) &&
      turns.log.length <= turn
    )
      return;
    super.step();
    if (this.phase === 'flight' && this.passed) this.tellStroke();
  }

  protected override called(c: Call) {
    const { turns, turn } = this;
    if (this.batting) turns.decide(turn, letterOf(c));
    const letter = turns.log[turn];
    // His call is on its way: no other one is shown before it. Asked again at once.
    if (!letter && !this.batting) return;
    super.called(letter ? callOf(letter) : c);
  }

  /** The call has been read; asked again until the ball is decided. */
  protected override next() {
    const { turns, turn } = this;
    const letter = turns.log[turn];
    if (!letter || this.over) return;
    this.news = `${this.who(this.roles(turn).batter)}: ${callOf(letter).label}`;
    this.come();
  }

  // --------------------------------------------------------------------- frame

  override update(dt: number) {
    const { turns } = this;
    if (this.end) return;
    turns.tick(dt);
    if (!turns.started) this.began = turns.time;
    if (turns.isChief && turns.time - this.began > LONGEST)
      turns.decide(this.turn, '0');
    const { turn } = this;
    const letter = turns.log[turn];
    if (letter) {
      this.knownAt ??= turns.time;
      const { phase } = this;
      if (turns.log.length > turn + 1) this.next();
      else if (phase !== 'called' && turns.time - this.knownAt > FOLLOW)
        super.called(callOf(letter));
    }
    if (
      turns.ended &&
      ((this.phase === 'called' && this.t > 1.5) || turns.after > FOLLOW + 1)
    ) {
      this.end = this.finish();
      return;
    }
    this.choose(dt);
    this.replay();
    super.update(dt);
  }

  /** The other team sees the ball from behind its bowler. */
  protected override view(at: Vector3, to: Vector3) {
    const { turns, stage } = this;
    if (!turns || turns.team === this.roles(this.turn).side)
      return super.view(at, to);
    const back = Math.max(this.bat - 18, 0.4 - stage.court.length / 2);
    stage.p(back, 1, 2.1, at);
    stage.p(this.bat - 1, 0, 0.8, to);
  }

  protected override draw(dt: number) {
    super.draw(dt);
    if (!this.turns) return;
    this.arrow.visible &&= this.turns.isYou(this.roles(this.turn).batter);
    this.mark.visible = this.choosing;
    this.stage.p(
      this.bat - this.choice.length,
      this.choice.line,
      0.03,
      this.mark.position,
    );
  }

  // ----------------------------------------------------------------------- hud

  /** Runs of Team A and Team B. */
  teamRuns(log = this.turns.log): [number, number] {
    const [x, y] = this.count(log).innings;
    return this.room.match.seed % 2 ? [y.runs, x.runs] : [x.runs, y.runs];
  }
  private finish(): MiniGameResult {
    const { turns, room } = this;
    const first = (room.match.seed % 2) as Team;
    const { innings } = this.count(turns.log);
    return turns.result(
      this.teamRuns(),
      innings.map(
        (i, n) =>
          `${teamName(room, n ? other(first) : first)}: ${i.runs} runs in ${i.balls} balls, ${i.outs} out`,
      ),
    );
  }
  override result() {
    return this.end;
  }

  override hud(): MiniGameHud {
    const { turns, turn, size, phase, room } = this;
    const { batter, bowler, side, inn } = this.roles(turn);
    // The ball that is just called counts already.
    const seen = turns.log.slice(0, turn + (phase === 'called' ? 1 : 0));
    const [a, b] = this.teamRuns(seen);
    const s = this.count(turns.log.slice(0, turn)).innings;
    const bats = turns.isYou(batter),
      bowls = turns.isYou(bowler);
    const target = inn
      ? ` · ${teamName(room, side)} needs ${s[0].runs + 1}`
      : '';
    const now = !turns.started
      ? `Waiting for ${turns.missing}…`
      : phase === 'called' && this.last
        ? this.last.label
        : this.choosing
          ? `Your ball: ${Math.ceil(Math.max(0, CHOOSE - turns.time + this.began))} s`
          : bats
            ? 'You bat'
            : bowls
              ? 'You bowl'
              : `${this.who(batter)} bats, ${this.who(bowler)} bowls`;
    return {
      score: room.teamNames
        ? `${sideName(room, 0, turns.team)} ${a} – ${b} ${sideName(room, 1, turns.team)}`
        : `A ${a} – ${b} B`,
      status:
        `${now} · ball ${s[inn].balls + 1} of ${fair(size, this.balls)} · ${s[inn].outs} of ${wickets(size)} out${target}` +
        (this.news && phase === 'ready' ? ` · ${this.news}` : ''),
      ...(room.watching ? { keys: [] } : {}),
      help: room.watching
        ? LOOKS_ON
        : bowls
          ? 'W A S D: where the ball lands (green ring). 1 fast, 2 slow, 3 turning: bowls. Esc leaves.'
          : bats
            ? 'Mouse or A D: where to. Left click or Space: hit hard. Right click: soft push. Swing when the ball is at the bat, the arrow turns green. On the full to a wall is out. Esc leaves.'
            : `You are in ${teamName(room, turns.team)}, which ${turns.team === side ? 'bats' : 'fields'} now. Past the line 1, side 2, lost ball 3, far fence 4. Esc leaves.`,
    };
  }

  override dispose() {
    this.turns.dispose();
    this.mark.material.dispose();
    super.dispose();
  }
}

export const startStreet = (ctx: SharedContext): Session =>
  new SharedStreet(ctx);
