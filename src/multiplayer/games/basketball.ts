import { z } from 'zod';
import type { Man } from '../../minigames/basketball/man';
import {
  FREE_THROWS,
  SHOOTOUT_SECONDS,
  newShooting,
} from '../../minigames/basketball/rules';
import type { ShootingState } from '../../minigames/basketball/rules';
import { Shooting } from '../../minigames/basketball/shooting';
import type { Shot } from '../../minigames/kit';
import type { Duel } from '../../minigames/sports/duel';
import type { Score } from '../../minigames/sports/equipment';
import { COURT_EASY } from '../../minigames/sports/motion-basketball';
import type { MiniGameHud, Session } from '../../minigames/types';
import { aimWithMouse } from '../../state/mouse-lock';
import { rng } from '../../systems/npc';
import type { SharedContext } from '../contract';
import type { Member } from '../protocol';
import { SharedDuel } from './basketball-duel';
import { does, placeFor } from './order';
import type { TurnSign } from './order';
import { TEAM, other } from './rally-rules';
import type { Team } from './rally-rules';
import { Turns, fair } from './turns';

// Basketball for two teams at one hoop. The teams take turns: one throw each,
// or in the shootout some seconds each. Everybody runs the game for one; a shot
// is one word with power and direction, so the same ball flies on every screen.

/** Time to shoot when the ball is in the hands (s); then the computer shoots. */
const PATIENCE = 12,
  COMPUTER_THINKS = 0.9;
/** A turn cannot be longer than this and the time it has (s). */
const RESERVE = 20;
/** A shot that was made so long ago is shown at once (s). */
const LATE = 1.2;
/** Shootout: a turn is never shorter (s). */
const SHORTEST = 15;

const shotWord = z.strictObject({
  /** Number of the shot in this turn. */
  n: z.number().int().min(0).max(99),
  power: z.number().min(0).max(1),
  yaw: z.number().min(-1000).max(1000),
  /** How far up he looks. */
  up: z.number().min(-2).max(2),
  /** Points of this turn before the shot. */
  points: z.number().int().min(0).max(74),
});
type ShotWord = z.infer<typeof shotWord>;

/** Points of a turn as one letter. */
const letterOf = (points: number) =>
  String.fromCharCode(48 + Math.min(74, points));
const pointsOf = (letter: string) => letter.charCodeAt(0) - 48;
const key = (p: number, n: number) => p * 100 + n;
const nothing = () => undefined;
/** The same shirts on every screen. */
const KITS = ['#1f56b3', '#b23a26'] as const;
const PANTS = { color: '#1b2230', stripe: '#e8eef6' };

const LEAVE = ['Esc', 'leave'] as const;

export class SharedShooting extends Shooting {
  readonly turns: Turns<ShotWord>;
  /** The turn on this screen. */
  turn = -1;
  /** All turns of the match, and the seconds of one in the shootout. */
  readonly total: number;
  private readonly seconds: number;
  private readonly men: [Man[], Man[]];
  private readonly shots = new Map<number, { w: ShotWord; at: number }>();
  private began = 0;
  /** Since when the ball is in the hands. */
  private ready: number | undefined;
  /** The clock of the shootout runs from the first ball on. */
  private running = false;
  /** Looks at the ring. */
  private level = 0;
  private news = '';
  private readonly luck: () => number;
  /** Direction of whoever shoots; your own eyes only when it is your turn. */
  private readonly eyes: { yours: boolean; yaw: number };

  constructor(
    readonly room: SharedContext,
    mode: ShootingState['mode'],
  ) {
    const { player } = room;
    const eyes = { yours: false, yaw: 0 };
    const { teams } = room.match;
    const turns = new Turns<ShotWord>(room, {
      words: shotWord,
      letters: /^[0-z]*$/,
      over: (log) => log.length >= this.total,
      owner: (p) => this.memberAt(p),
      hear: (p, w, from) => {
        if (turns.speaks(from, this.memberAt(p)))
          this.shots.set(key(p, w.n), { w, at: turns.time });
      },
    });
    super(
      {
        ...room,
        player: {
          ...player,
          // The walking player stays where he is: many play here at once.
          teleport: nothing,
          yaw: () => (eyes.yours ? player.yaw() : eyes.yaw),
          pitch: () => (eyes.yours ? player.pitch() : 0),
          setYaw: (yaw) => {
            eyes.yaw = yaw;
            if (eyes.yours) player.setYaw(yaw);
          },
        },
        look: turns.lookOf(teams[0][0]),
        cast: (id) =>
          id === 'basketball-you'
            ? turns.lookOf(teams[0][0])
            : id === 'basketball-friend'
              ? undefined
              : turns.lookOf(JSON.parse(id) as Member),
      },
      mode,
    );
    this.turns = turns;
    this.eyes = eyes;
    this.luck = rng(room.match.seed + turns.team);
    const size = Math.max(teams[0].length, teams[1].length);
    this.seconds = Math.max(SHORTEST, Math.round(SHOOTOUT_SECONDS / size));
    this.total = 2 * (mode === 'freethrows' ? fair(size, FREE_THROWS) : size);
    const { stage } = this;
    const men = ([0, 1] as const).map((t) =>
      turns.roster[t].map((m, i) => {
        if (!t && !i) return this.man;
        const color = KITS[t];
        const man = stage.athlete(
          JSON.stringify(m),
          color,
          COURT_EASY,
          'other',
          { color, number: 10 + i },
          PANTS,
        );
        const at = this.benchOf(t, i);
        man.place(at.x, stage.court.y, at.z, stage.yaw);
        return this.manOf(man);
      }),
    );
    this.men = [men[0]!, men[1]!];
    this.chosen = { level: 1, shots: 1 };
    this.come();
    turns.listen();
  }

  /** No menu and no pause: all friends play on. */
  protected override menu() {
    this.fresh();
    this.phase = 'play';
    aimWithMouse(this.ctx);
  }
  override escape() {
    return false;
  }
  protected override get mine() {
    return this.eyes?.yours ?? false;
  }

  // ------------------------------------------------------------------- turns

  private teamAt = (p: number): Team => (p % 2 ? 1 : 0);
  private placeAt(p: number) {
    const team = this.teamAt(p),
      n = Math.floor(p / 2);
    const { length } = this.turns.roster[team];
    return placeFor(this.room.match.picks, team, 'play', n, n, length);
  }
  private memberAt(p: number): Member | undefined {
    return this.room.match.teams[this.teamAt(p)][this.placeAt(p)];
  }
  turnSign(): TurnSign | undefined {
    const { turns, room, total } = this;
    const p = turns.log.length;
    if (p >= total) return undefined;
    const name = (m: Member | undefined) => room.nameOf(m ?? { bot: 1 });
    const m = this.memberAt(p),
      then = p + 1 < total ? this.memberAt(p + 1) : undefined;
    // The next turn of the own team that has not begun.
    const { team } = turns;
    const own = this.teamAt(p) === team ? p + 2 : p + 1;
    const n = Math.floor(own / 2);
    return {
      now: does(name(m), 'throw'),
      next: then && does(name(then), 'throw'),
      you: turns.isYou(m) ? 'now' : turns.isYou(then) ? 'next' : undefined,
      ...(own < total
        ? {
            pick: {
              does: 'throws next for your team',
              who: this.placeAt(own),
              size: turns.roster[team].length,
              open: true,
              order: { team, role: 'play' as const, from: n, n },
            },
          }
        : {}),
    };
  }
  private get member() {
    return this.memberAt(this.turn);
  }

  /** The next shooter runs to the line. */
  private come() {
    const { turns, mode, eyes } = this;
    this.turn = turns.log.length;
    this.began = turns.time;
    this.ready = undefined;
    this.running = false;
    for (const k of this.shots.keys())
      if (k < key(this.turn, 0)) this.shots.delete(k);
    this.you.hop = 0;
    this.you.rate = 1;
    this.man.h.pose = 'free';
    this.man = this.men[this.teamAt(this.turn)][this.placeAt(this.turn)]!;
    this.man.reset();
    this.racks?.fill();
    // The one before lets the ball go; the friend under the ring fetches it.
    for (const b of this.balls)
      if (this.turn && (b.place === 'you' || b.place === 'pass')) {
        b.place = 'loose';
        b.f.launch(0, 0, 0);
      }
    this.state = newShooting(mode);
    this.state.clock = this.seconds;
    // One throw, and the turn is over.
    if (mode === 'freethrows') this.state.attempts = FREE_THROWS - 1;
    this.spot = 0;
    this.fired = undefined;
    eyes.yours = turns.isYou(this.member);
    this.toSpot(false, true);
  }
  protected override toSpot(first = false, turn = first) {
    super.toSpot(first, turn);
    this.level = this.up();
  }

  protected override finish() {
    const { turns, turn } = this;
    if (turns.decides(this.member))
      turns.decide(turn, letterOf(this.state.points));
  }

  /** The turn is decided, and nothing of it is left to be seen. */
  private get shown() {
    const { turns, turn } = this;
    if (turns.log.length <= turn) return false;
    if (this.ball('shot') || this.fired) return false;
    const next = this.waiting();
    return !next || turns.time - next.at > 2 * LATE;
  }
  /** The next shot that somebody else has made. */
  private waiting() {
    for (let n = this.spot; n < 100; n += 1) {
      const shot = this.shots.get(key(this.turn, n));
      if (shot) return shot;
      if (n > this.spot + 3) break;
    }
    return undefined;
  }

  private nextTurn() {
    const { turns, room, turn, mode } = this;
    const m = this.member;
    const n = pointsOf(turns.log[turn]!);
    const who = m ? room.nameOf(m) : 'Computer player';
    this.news =
      mode === 'shootout'
        ? `${who}: ${n} points`
        : `${who} ${n ? 'scored' : 'missed'}`;
    this.come();
  }

  // -------------------------------------------------------------------- shot

  protected override aimed(can: boolean): Shot | undefined {
    const { turns, spot, turn } = this;
    if (!turns.started || turns.log.length > turn) return this.follow(can);
    if (!turns.decides(this.member)) return this.follow(can);
    const yours = turns.isYou(this.member);
    if (can) {
      this.running = true;
      this.ready ??= turns.time;
    }
    const waited = this.ready === undefined ? 0 : turns.time - this.ready;
    let shot: Shot | undefined;
    if (can && waited > (yours ? PATIENCE : COMPUTER_THINKS))
      shot = this.computer();
    else if (yours) shot = super.aimed(can);
    if (!shot) return undefined;
    this.ready = undefined;
    turns.say(turn, {
      n: spot,
      power: Math.min(1, shot.power),
      yaw: shot.yaw,
      up: this.up(shot.pitch),
      points: Math.min(74, this.state.points),
    });
    return shot;
  }

  /** A shot of somebody else, as soon as the ball has come here, too. */
  private follow(can: boolean): Shot | undefined {
    const next = this.waiting();
    if (!next) return undefined;
    const { w, at } = next;
    this.running = true;
    if (w.n !== this.spot) {
      this.spot = w.n;
      this.toSpot();
      return undefined;
    }
    if (!can) {
      if (this.turns.time - at > LATE) this.hurry();
      return undefined;
    }
    this.shots.delete(key(this.turn, w.n));
    this.state.points = w.points;
    this.eyes.yaw = w.yaw;
    return { power: w.power, yaw: w.yaw, pitch: w.up - this.lift, ago: 0 };
  }
  private hurry() {
    const { you, goal, stage } = this;
    you.place(goal.x, stage.court.y, goal.z, this.eyes.yaw);
    if (!this.ball('you'))
      (this.ball('pass') ?? this.ball('friend') ?? this.balls[0]!).place =
        'you';
  }

  /** Mostly good, sometimes short or long. */
  private computer(): Shot {
    const { goal, level, luck } = this;
    const { rim } = this.hoop;
    const yaw = Math.atan2(goal.x - rim[0], goal.z - rim[2]),
      pitch = level - this.lift;
    this.zones(yaw, pitch);
    const [from, to] = this.zone.green;
    const best = to > from ? (from + to) / 2 : 0.95;
    const power = best + (luck() + luck() - 1) * 0.07;
    return { power: Math.max(0.15, Math.min(1, power)), yaw, pitch, ago: 0 };
  }

  // ------------------------------------------------------------------- frame

  /** Beside the court, each team on its side. */
  private benchOf(t: Team, i: number) {
    const { stage } = this;
    const b = Math.min(stage.court.width / 2 - 0.5, 4.6);
    return stage.p(this.hoop.a - 3.2 - i * 1.1, t ? b : -b);
  }
  private readonly benches = new Map<Man, { x: number; z: number }>();
  private rest(dt: number) {
    const ball = this.balls[0]!.f;
    const { spots, court } = this.stage,
      { y } = court;
    let spot = this.balls.length + 2;
    for (const t of [0, 1] as const)
      for (let i = 0; i < this.men[t].length; i += 1) {
        const man = this.men[t][i]!;
        if (man === this.man) continue;
        let to = this.benches.get(man);
        if (!to) this.benches.set(man, (to = this.benchOf(t, i)));
        const { who } = man,
          { rim } = this.hoop;
        who.hop = 0;
        who.look.set(ball.x, ball.y, ball.z);
        const left = who.go(dt, to.x, to.z, 2.6);
        man.h.pose = left > 0.4 ? 'free' : 'wait';
        who.face(dt, Math.atan2(who.at.x - rim[0], who.at.z - rim[2]), 5);
        man.h.update(dt);
        // The first spots belong to the balls, the shooter and his helper.
        if (spot < 8) spots.put(spot++, who.at.x, y, who.at.z, 0.34, 0, 0.32);
      }
  }

  override update(dt: number) {
    const { turns, state } = this;
    if (this.done) return;
    turns.tick(dt);
    if (!turns.started) this.began = turns.time;
    const over = turns.log.length >= this.total;
    if (this.shown && !over) this.nextTurn();
    if (turns.ended && (this.shown || turns.after > 3)) {
      this.done = turns.result(this.score());
      return;
    }
    // Its owner cannot end it, or has forgotten it.
    const most = RESERVE + (this.mode === 'shootout' ? this.seconds : PATIENCE);
    if (turns.isChief && turns.time - this.began > most)
      turns.decide(this.turn, letterOf(state.points));
    if (this.mode === 'shootout') {
      if (!this.running) this.state.clock = this.seconds;
      // The clock of the shooter counts.
      else if (!turns.decides(this.member))
        this.state.clock = Math.max(this.state.clock, dt + 0.01);
    }
    this.rest(dt);
    super.update(dt);
  }

  // --------------------------------------------------------------------- hud

  /** Decided turns, and what is made in this one so far. */
  score(): [number, number] {
    const { log } = this.turns;
    const sum: [number, number] = [0, 0];
    for (let p = 0; p < log.length; p += 1)
      sum[this.teamAt(p)] += pointsOf(log[p]!);
    if (log.length === this.turn)
      sum[this.teamAt(this.turn)] += this.state.points;
    return sum;
  }
  protected override board(): Duel {
    const { turns, turn, total, mode } = this;
    const score = this.score();
    const up = this.teamAt(turn);
    const side = (t: Team) => ({
      name: TEAM[t],
      score: score[t],
      on: t === up,
      note: t === up ? this.room.nameOf(this.member ?? { bot: 1 }) : '',
    });
    const { team } = turns;
    return {
      us: side(team),
      them: side(other(team)),
      middle:
        mode === 'shootout'
          ? [String(Math.ceil(this.state.clock)), 'seconds']
          : [`${Math.min(total, turn + 1)}/${total}`, 'throw'],
      marks: [...turns.log]
        .map((n, p) =>
          n === '0' ? 'miss' : this.teamAt(p) === team ? 'us' : 'them',
        )
        .slice(-9) as Duel['marks'],
      colors: [KITS[team], KITS[other(team)]],
    };
  }
  protected override sign(): Score {
    // The board is built before the turns.
    const [a, b] = this.turns ? this.score() : [0, 0];
    return { left: `${a} – ${b}`, line: 'Team A – Team B' };
  }

  override hud(): MiniGameHud {
    const { turns, room, mode, turn, total } = this;
    const [a, b] = this.score();
    const m = this.member;
    const yours = turns.isYou(m);
    const waited = this.ready === undefined ? 0 : turns.time - this.ready;
    const left = Math.ceil(
      mode === 'shootout' ? this.state.clock : Math.max(0, PATIENCE - waited),
    );
    let next = turn + 1;
    while (next < total && !turns.isYou(this.memberAt(next))) next += 1;
    const now = !turns.started
      ? `Waiting for ${turns.missing}…`
      : turns.log.length >= total
        ? 'The match is over'
        : yours
          ? `Your turn: ${left} s`
          : `${m ? room.nameOf(m) : 'Computer player'} (${TEAM[this.teamAt(turn)]}) plays` +
            (mode === 'shootout' ? `: ${left} s` : '');
    return {
      own: true,
      keys: yours
        ? [['Mouse', 'aim, hold, let go in the green'], LEAVE]
        : [LEAVE],
      score: `A ${a} – ${b} B`,
      status:
        `${now} · ${mode === 'shootout' ? 'turn' : 'throw'} ${turn + 1} of ${total}` +
        (this.news ? ` · ${this.news}` : ''),
      help: yours
        ? 'Mouse aims · hold left mouse for power, let go in the green · Esc exit'
        : `You are in ${TEAM[turns.team]} · ${
            next >= total
              ? 'You have played all your turns'
              : next === turn + 1
                ? 'You play next'
                : `You play in ${next - turn} turns`
          } · Esc exit`,
      ...(yours && this.charger.value > 0
        ? { charge: this.charger.value }
        : {}),
    };
  }

  override dispose() {
    this.turns.dispose();
    super.dispose();
  }
}

export const startBasketball = (ctx: SharedContext): Session =>
  ctx.match.mode === 'duel'
    ? new SharedDuel(ctx)
    : new SharedShooting(
        ctx,
        ctx.match.mode === 'shootout' ? 'shootout' : 'freethrows',
      );
