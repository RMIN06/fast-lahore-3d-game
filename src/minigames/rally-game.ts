import { Quaternion, Vector3 } from 'three';
import type { Object3D } from 'three';
import { newRally, opponentReturns, point, stroke, winnerOf } from './rally';
import type { Rally, RallyRules } from './rally';
import type { Athlete, Motion, Stance } from './sports/athlete';
import type { Court } from './sports/courts';
import { Flight, STEP } from './sports/flight';
import type { BallSpec } from './sports/flight';
import type { Net } from './sports/net';
import { Stage, clamp } from './sports/stage';
import type { Streak } from './sports/effects';
import type {
  MiniGameContext,
  MiniGameHud,
  MiniGameResult,
  Session,
  Vec3,
} from './types';

// A 1v1 rally against another student, shared by badminton and table tennis.
// The rules are those of rally.ts: you hit with the left mouse as the shuttle
// or ball reaches you (timing) and aim with A/D. What a stroke comes to is then
// played out for real: every shot is launched so that it flies through the air
// to where it has to go, over the net, into it or out.

/** 0 is you (at −a), 1 the opponent (at +a). */
export type Side = 0 | 1;
export const signOf = (s: Side) => (s === 0 ? -1 : 1);

/** Where and how a shot will be met by the one it goes to. */
export interface Meet {
  motion: Motion;
  /** Court place of the meeting and its height above the court. */
  a: number;
  b: number;
  h: number;
  /** Seconds from the launch. */
  time: number;
}

export interface Launch {
  v: Vec3;
  spin: Vec3;
}

export interface RallySport {
  name: string;
  rules: RallyRules;
  /** Timing window (± seconds) and opponent skill (0..1). */
  window: number;
  skill: number;
  ball: BallSpec;
  court(ctx: MiniGameContext): Court;
  /** Table and net, and the thing that flies. */
  build(stage: Stage): { ball: Object3D; net: Net };
  racket(stage: Stage, side: Side): Object3D;
  stance: Stance;
  /** Shirt of the opponent; it has to stand out from the place. */
  opponent: string;
  serve: Motion;
  /** Serving place, and the place between strokes (metres from the net). */
  serveAt: readonly [number, number];
  home: number;
  run: number;
  /** A good shot to `side`, landing around `b`; hard 0..1. */
  shot(
    game: RallyGame,
    to: Side,
    b: number,
    hard: number,
    serve: boolean,
    out: Launch,
  ): Meet;
  /** A bad one: into the net or out. */
  fault(
    game: RallyGame,
    from: Side,
    b: number,
    kind: 'net' | 'out',
    out: Launch,
  ): void;
  /** What the ball touched in the last physics step. */
  touch(game: RallyGame, f: Flight): void;
  /** It has bounced on the table or the ground. */
  bounced(game: RallyGame, f: Flight, speed: number): void;
  /** After the ball or shuttle has been hit. */
  struck(game: RallyGame, side: Side, hard: number): void;
  camera(game: RallyGame, dt: number): void;
  /** The shuttle turns its nose; a ball spins. */
  nosed: boolean;
  /** Drawn at real size up to this distance, then larger, up to `most`. */
  readable: readonly [number, number];
}

type Phase = 'serve-you' | 'serve-them' | 'to-them' | 'to-you' | 'point';

const local = new Vector3(),
  spot = new Vector3(),
  hand = new Vector3(),
  still = new Quaternion();

export class RallyGame implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  readonly stage: Stage;
  readonly flight: Flight;
  readonly players: [Athlete, Athlete];
  readonly net: Net;
  readonly random: () => number;
  /** Speed of the flight; friends far away need a little longer to answer. */
  protected rate = 1;
  /** Everything needed again each point. */
  phase: Phase = 'serve-you';
  /** Set by `touch` when the ball or shuttle has come down. */
  landed = false;
  protected readonly rules: RallyRules;
  protected readonly rally: Rally = newRally();
  private readonly shown: Object3D;
  private readonly streak: Streak;
  private readonly launch: Launch = { v: [0, 0, 0], spin: [0, 0, 0] };
  protected t = 0;
  /** Seconds since the last stroke. */
  private since = 0;
  protected meet: Meet | undefined;
  /** Ball held in the hand before a serve. */
  private held = true;
  /** Counts down to the moment the racket meets the ball. */
  protected hitIn = Infinity;
  protected after:
    | { good: true; hard: number; b: number }
    | { good: false; kind: 'net' | 'out'; b: number }
    | undefined;
  protected pressure = 0;
  private swung = false;
  /** Decided when you hit: will the opponent get it back? */
  protected theirs: 'return' | 'miss' | 'out' = 'return';
  protected fallen: { winner: Side; why: string; wait: number } | undefined;
  protected message = '';
  protected done: MiniGameResult | undefined;
  /** Where each player is going. */
  private readonly goal: [Vector3, Vector3] = [new Vector3(), new Vector3()];

  constructor(
    readonly ctx: MiniGameContext,
    readonly sport: RallySport,
    target: number,
  ) {
    this.rules = { ...sport.rules, target };
    this.random = ctx.random;
    const stage = (this.stage = new Stage(ctx, sport.court(ctx), 3));
    stage.hidePlayer();
    const { ball, net } = sport.build(stage);
    this.shown = ball;
    stage.root.add(ball);
    this.net = net;
    this.flight = new Flight(sport.ball);
    this.flight.onGround = (speed) => sport.bounced(this, this.flight, speed);
    this.streak = stage.streak(sport.ball.radius);
    this.streak.strength = 0.3;
    const you = stage.athlete(
      `${sport.name}-you`,
      stage.avatar.outfitColor,
      sport.stance,
      'you',
    );
    const them = stage.athlete(
      `${sport.name}-opponent`,
      sport.opponent,
      sport.stance,
    );
    this.players = [you, them];
    you.holdThing(sport.racket(stage, 0));
    them.holdThing(sport.racket(stage, 1));
    this.toServe(true);
  }

  protected toServe(jump: boolean) {
    const { sport, stage } = this;
    const server = this.rally.server;
    // Even points from the right side, odd ones from the left, as in both games.
    const odd = this.rally.score[server] % 2 === 1 ? -1 : 1;
    for (const s of [0, 1] as const) {
      const g = signOf(s);
      const a = g * (s === server ? sport.serveAt[0] : sport.home);
      const b = (s === server ? -g : g) * -odd * sport.serveAt[1];
      stage.p(a, b, 0, this.goal[s]);
      const m = this.players[s];
      if (jump)
        m.place(
          this.goal[s].x,
          stage.court.y,
          this.goal[s].z,
          stage.yaw + (s ? Math.PI : 0),
        );
      m.stand(sport.stance);
    }
    this.phase = server === 0 ? 'serve-you' : 'serve-them';
    this.t = 0;
    this.held = true;
    this.landed = false;
    this.meet = undefined;
    this.hitIn = Infinity;
    this.after = undefined;
    this.fallen = undefined;
    this.streak.clear();
    this.ctx.input.consume('primary');
    this.keepPlayerNear();
  }

  /** The walking player waits where you stand, so leaving the game is smooth. */
  private keepPlayerNear() {
    const { stage } = this;
    const at = this.goal[0];
    this.ctx.player.teleport([at.x, stage.court.y, at.z]);
    this.ctx.player.setYaw(stage.yaw);
  }

  /** Aim across the court from the keys: −1 left, +1 right. */
  private get aim() {
    return (
      (this.ctx.input.isHeld('moveRight') ? 1 : 0) -
      (this.ctx.input.isHeld('moveLeft') ? 1 : 0)
    );
  }

  private get server(): Side {
    return this.rally.server;
  }

  /** Begin a serve: the ball leaves the hand and is hit at contact. */
  protected serve(side: Side, hard: number, b: number) {
    const m = this.players[side];
    m.play(this.sport.serve);
    this.hitIn = this.sport.serve.contact;
    this.after = { good: true, hard, b };
    this.pressure = hard;
  }

  /** The ball is met: it gets a new path. */
  protected strike(side: Side) {
    const { sport, flight: f, stage, launch } = this;
    const { after } = this;
    this.after = undefined;
    this.hitIn = Infinity;
    if (!after) return;
    const serve = this.held;
    this.held = false;
    const to = (side === 0 ? 1 : 0) as Side;
    this.since = 0;
    this.meet = undefined;
    this.landed = false;
    if (after.good) {
      this.meet = sport.shot(this, to, after.b, after.hard, serve, launch);
      this.phase = to === 0 ? 'to-you' : 'to-them';
      this.t = 0;
      this.swung = false;
      this.send(to, this.meet);
      if (to === 1) this.answer();
      else this.ctx.input.consume('primary');
    } else {
      sport.fault(this, side, after.b, after.kind, launch);
      this.fall(
        to,
        side === 0
          ? after.kind === 'net'
            ? 'into the net'
            : 'out'
          : 'they hit it out',
      );
    }
    f.launch(...launch.v, ...launch.spin);
    sport.struck(this, side, after.good ? after.hard : 0.4);
    // The one who has hit goes back to the middle.
    const g = signOf(side);
    stage.p(g * sport.home, 0, 0, this.goal[side]);
  }

  /** What the computer will make of the shot that is on its way. */
  protected answer() {
    const { sport, pressure, random } = this;
    const back = opponentReturns(pressure, sport.skill, random);
    this.theirs = back ? 'return' : random() < 0.5 ? 'miss' : 'out';
  }

  /** Somebody has to get to where the ball will be. */
  private send(side: Side, meet: Meet) {
    const { stage } = this;
    const m = this.players[side];
    const yaw = this.facing(side);
    // Stand so that the motion's own meeting point lies on the ball's path.
    m.meetPoint(meet.motion, local);
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    stage.p(meet.a, meet.b, 0, spot);
    this.goal[side].set(
      spot.x - (c * local.x + s * local.z),
      0,
      spot.z - (-s * local.x + c * local.z),
    );
  }

  private facing(side: Side) {
    return this.stage.yaw + (side ? Math.PI : 0);
  }

  /** The rally is decided; the point counts once the ball is down. */
  protected fall(winner: Side, why: string) {
    this.fallen = { winner, why, wait: 1.5 };
  }

  protected award(winner: Side, why: string) {
    point(this.rally, this.rules, winner);
    this.message = `${winner === 0 ? 'Your point' : 'Their point'} (${why})`;
    this.phase = 'point';
    this.t = 0;
    if (this.rally.over) {
      const w = winnerOf(this.rally, this.rules);
      const [a, b] = this.rally.score;
      this.stage.sound('applause', this.players[w ?? 0].at, { strength: 0.7 });
      this.done = {
        summary: w === 0 ? `You won ${a}–${b}` : `You lost ${a}–${b}`,
        score: { you: a, them: b },
      };
    }
  }

  update(dt: number) {
    if (this.done) return;
    const flying = dt * this.rate;
    this.t += flying;
    this.since += dt;
    this.decide();
    this.move(dt);
    this.fly(flying);
    if (this.fallen) {
      const f = this.fallen;
      f.wait -= dt;
      if (this.landed) f.wait = Math.min(f.wait, 0.25);
      if (f.wait <= 0) {
        this.fallen = undefined;
        this.award(f.winner, f.why);
      }
    }
    this.stage.update(dt);
    this.drawBall(dt);
    this.sport.camera(this, dt);
  }

  /** The one whose turn it is does something. */
  protected decide() {
    const { ctx } = this;
    if (this.phase === 'serve-you') {
      if (
        this.hitIn === Infinity &&
        this.t > 0.45 &&
        ctx.input.consume('primary')
      ) {
        const { aim } = this;
        this.serve(0, 0.2 + Math.abs(aim) * 0.2, this.across(aim));
      }
    } else if (this.phase === 'serve-them') {
      if (this.hitIn === Infinity && this.t > 1.2)
        this.serve(1, 0.3, (this.random() * 2 - 1) * 0.7);
    } else if (this.phase === 'to-you' && !this.fallen) this.yourTurn();
    else if (this.phase === 'to-them' && !this.fallen) this.theirTurn();
    else if (this.phase === 'point' && this.t > 1.4) this.toServe(false);
  }

  /** Where a shot aimed with the keys goes, in half court widths. */
  protected across(aim: number) {
    return clamp(aim * 0.75 + (this.random() - 0.5) * 0.45, -1, 1);
  }

  private yourTurn() {
    const { meet, ctx, sport } = this;
    if (!meet) return;
    const late = this.t - meet.time;
    const you = this.players[0];
    if (!this.swung) {
      const ready = meet.motion.contact + 0.12;
      if (!you.busy && late > -ready && late < 0) you.windUp(meet.motion, 0.15);
      // Clicks from before the shuttle has crossed are left over: not a stroke.
      const pressed = ctx.input.consume('primary');
      if (pressed && this.t > meet.time * 0.35) {
        this.swung = true;
        const s = stroke(late, this.aim, sport.window);
        this.ctx.player.setYaw(this.stage.yaw);
        const wait = Math.max(-late, 0.06);
        you.playFor(meet.motion, late < -sport.window ? 0.16 : wait);
        this.stage.sound('swing', you.at, { strength: 0.35 });
        if (s.inPlay) {
          this.pressure = s.pressure;
          this.after = {
            good: true,
            hard: s.pressure,
            b: this.across(this.aim),
          };
          this.hitIn = wait;
        } else if (s.fault === 'miss') this.fall(1, 'missed it');
        else {
          this.after = {
            good: false,
            kind: s.fault!,
            b: this.across(this.aim),
          };
          this.hitIn = wait;
        }
      } else if (late > sport.window) {
        you.relax();
        this.fall(1, 'missed it');
      }
    }
  }

  protected theirTurn(side: Side = 1) {
    const { meet } = this;
    if (!meet || this.swung) return;
    const left = meet.time - this.t;
    const them = this.players[side];
    // Too late: the racket comes through behind the ball.
    const start = meet.motion.contact - (this.theirs === 'miss' ? 0.17 : 0);
    if (left > start) return;
    this.swung = true;
    them.playFor(meet.motion, left + (this.theirs === 'miss' ? 0.17 : 0));
    if (this.theirs === 'miss') {
      this.fall(side === 0 ? 1 : 0, 'they missed');
      return;
    }
    const b = this.random() * 2 - 1;
    this.after =
      this.theirs === 'return'
        ? { good: true, hard: 0.25 + this.random() * 0.45, b: b * 0.85 }
        : {
            good: false,
            kind: this.random() < 0.45 ? 'net' : 'out',
            b: b * 0.8,
          };
    this.hitIn = left;
  }

  private move(dt: number) {
    const { sport } = this;
    for (const s of [0, 1] as const) {
      const m = this.players[s],
        g = this.goal[s];
      const receiving =
        this.meet && this.phase === (s === 0 ? 'to-you' : 'to-them');
      // Slow when nothing is at stake, quick feet when the shuttle comes.
      const top = receiving ? sport.run : sport.run * 0.6;
      if (this.held && this.server === s && m.busy) m.push(dt, 0, 0);
      else m.go(dt, g.x, g.z, this.phase === 'point' ? 1.6 : top);
      m.face(dt, this.facing(s));
      const f = this.flight;
      m.look.set(f.x, this.held ? this.stage.court.y + 1.35 : f.y, f.z);
      if (this.held)
        m.look
          .copy(this.players[s === 0 ? 1 : 0].at)
          .setY(this.stage.court.y + 1.35);
    }
  }

  private fly(dt: number) {
    const { flight: f, stage, sport } = this;
    const server = this.players[this.server];
    if (this.held) {
      stage.ticker.due(dt);
      this.hitIn -= dt;
      server.palm(0, hand);
      const leave = 0.14;
      if (this.hitIn < leave || !server.busy) {
        // Out of the hand and down (or up) to the racket.
        server.world(server.meetPoint(sport.serve, local), spot);
        if (server.busy) {
          const k = clamp(1 - this.hitIn / leave, 0, 1);
          hand.lerp(spot, k);
        }
      }
      f.place(hand.x, hand.y + sport.ball.radius + 0.012, hand.z);
      if (server.busy && this.hitIn <= 0) {
        f.place(spot.x, spot.y, spot.z);
        this.strike(this.server);
      }
      return;
    }
    const n = stage.ticker.due(dt);
    for (let i = 0; i < n; i += 1) {
      this.hitIn -= STEP;
      if (this.hitIn <= 0) this.strike(this.phase === 'to-you' ? 0 : 1);
      f.step(STEP);
      sport.touch(this, f);
    }
    // The racket goes to where the ball will be when they meet.
    const side = this.phase === 'to-you' ? 0 : 1;
    const m = this.players[side];
    if (this.meet && m.busy && this.after) {
      m.aiming = true;
      const wait = Math.max(0, this.hitIn);
      m.aim.set(f.x + f.vx * wait, f.y + f.vy * wait, f.z + f.vz * wait);
      if (wait > 0.05) stage.p(this.meet.a, this.meet.b, this.meet.h, m.aim);
    }
  }

  private drawBall(dt: number) {
    const { stage, flight: f, shown, sport } = this;
    if (this.held) {
      shown.position.set(f.x, f.y, f.z);
      if (sport.nosed) shown.quaternion.slerp(still.set(1, 0, 0, 0), 0.3);
      this.streak.clear();
    } else {
      stage.show(shown, f, sport.nosed ? { rate: 32, dt } : undefined);
      this.streak.update(
        dt,
        shown.position.x,
        shown.position.y,
        shown.position.z,
        f.speed,
        this.ctx.camera,
      );
    }
    stage.readable(shown, ...sport.readable);
    const { spots } = stage;
    spots.put(
      0,
      f.x,
      f.floor,
      f.z,
      sport.ball.radius * 1.6,
      f.y - f.floor,
      0.5,
    );
    for (const s of [0, 1] as const) {
      const m = this.players[s];
      spots.put(1 + s, m.at.x, stage.court.y, m.at.z, 0.34, m.hop, 0.32);
    }
  }

  hud(): MiniGameHud {
    const [a, b] = this.rally.score;
    const incoming =
      this.phase === 'to-you' && this.meet && !this.fallen
        ? Math.min(1, this.t / this.meet.time)
        : undefined;
    return {
      score: `You ${a} – ${b} Them`,
      status:
        this.phase === 'serve-you'
          ? 'Your serve: left mouse'
          : this.phase === 'serve-them'
            ? 'Their serve…'
            : this.phase === 'to-you' && !this.fallen
              ? 'Hit it as it reaches you!'
              : this.phase === 'point'
                ? this.message
                : 'Rally…',
      help: 'Left mouse to hit (timing) · hold A / D or arrows to aim · Esc exit',
      ...(incoming !== undefined ? { charge: incoming } : {}),
    };
  }

  result() {
    return this.done;
  }

  dispose() {
    this.stage.dispose();
  }
}
