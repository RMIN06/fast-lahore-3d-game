import {
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  RingGeometry,
  Vector3,
} from 'three';
import type { Object3D } from 'three';
import { aimWithMouse } from '../../state/mouse-lock';
import { newRally, opponentReturns, point, stroke, winnerOf } from './rally';
import type { Rally, RallyRules } from './rally';
import type { Athlete, Motion, Stance } from '../../minigames/sports/athlete';
import type { Court } from '../../minigames/sports/courts';
import { Flight, STEP } from '../../minigames/sports/flight';
import type { BallSpec } from '../../minigames/sports/flight';
import type { Net } from '../../minigames/sports/net';
import { Stage, clamp } from '../../minigames/sports/stage';
import type { Streak } from '../../minigames/sports/effects';
import type {
  MiniGameContext,
  MiniGameHud,
  MiniGameResult,
  Session,
  Vec3,
} from '../../minigames/types';

// A 1v1 rally against another student, shared by badminton and table tennis.
// The rules are those of rally.ts: you hit with the left mouse as the shuttle
// or ball reaches you (timing) and aim with the mouse or A/D. What a stroke comes to is then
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
  name: 'badminton' | 'tabletennis';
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
  /** Where the ring of your aim lies: from the net, half the width, height, size. */
  mark: readonly [a: number, wide: number, h: number, size: number];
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

/** The ring stays this far inside the side line. */
const WIDE = 0.85;
/** From the middle to the side line with this much turn of the view (rad). */
const TURN = 0.33;
/** A click this long before the serve is allowed still serves (s). */
const KEEP = 0.3;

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
  /** Seconds since the phase began or the ball was hit, at the end of the frame. */
  protected t = 0;
  /** Seconds since the last stroke. */
  private since = 0;
  protected meet: Meet | undefined;
  /** Ball held in the hand before a serve. */
  protected held = true;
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
  /** You swung before it was near. */
  private early = false;
  /** Yaw of the view that aims at the middle. */
  private middle = 0;
  protected readonly ring: Mesh;
  private readonly ringLook: MeshBasicMaterial;
  protected done: MiniGameResult | undefined;
  /** Where each player is going. */
  protected readonly goal: [Vector3, Vector3] = [new Vector3(), new Vector3()];

  constructor(
    readonly ctx: MiniGameContext,
    readonly sport: RallySport,
    target: number,
  ) {
    this.rules = { ...sport.rules, target };
    this.random = ctx.random;
    const stage = (this.stage = new Stage(ctx, sport.court(ctx), 5));
    stage.hidePlayer();
    stage.watch(sport.name);
    stage.equip(sport.name, () => ({
      left: String(this.rally.score[0]),
      right: String(this.rally.score[1]),
      line: `First to ${target}`,
    }));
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
    this.ringLook = new MeshBasicMaterial({
      color: '#ffd98a',
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      toneMapped: false,
      side: DoubleSide,
    });
    const size = sport.mark[3];
    this.ring = new Mesh(
      stage.shop.own(
        new RingGeometry(size * 0.78, size, 32).rotateX(-Math.PI / 2),
      ),
      this.ringLook,
    );
    this.ring.renderOrder = 4;
    stage.root.add(this.ring);
    this.toServe(true);
    aimWithMouse(ctx);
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
    this.middle = stage.yaw;
  }

  /** Aim across the court, −1 left to +1 right: the keys, or this view. */
  private aim(yaw = this.ctx.player.yaw()) {
    const { input } = this.ctx;
    const keys =
      Number(input.isHeld('moveRight')) - Number(input.isHeld('moveLeft'));
    return keys || clamp((this.middle - yaw) / TURN, -1, 1);
  }
  /** Turning further than the side line gives nothing; the way back starts at once. */
  private follow() {
    const yaw = this.ctx.player.yaw();
    this.middle = clamp(this.middle, yaw - TURN, yaw + TURN);
    const [a, wide, h, size] = this.sport.mark;
    const b = clamp(this.aim() * WIDE, -1, 1) * wide;
    this.stage.p(a, b, h + 0.012, this.ring.position);
    this.ring.visible = this.phase !== 'point' && size > 0;
  }

  private get server(): Side {
    return this.rally.server;
  }

  /**
   * Begin a serve: the ball leaves the hand and is hit at contact. It began
   * `ago` seconds before the end of this frame of `dt`.
   */
  protected serve(
    side: Side,
    hard: number,
    b: number,
    ago: number,
    dt: number,
  ) {
    const m = this.players[side];
    m.play(this.sport.serve, ago);
    this.hitIn = this.sport.serve.contact - ago + dt;
    this.after = { good: true, hard, b };
    // A serve opens the rally; it seldom wins it.
    this.pressure = hard * 0.5;
  }

  /** The ball is met: it gets a new path. */
  protected strike(side: Side) {
    const { sport, flight: f, launch } = this;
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
      this.early = false;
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
    this.rest(side);
  }

  /** The one who has hit goes back to the middle. */
  protected rest(side: Side) {
    this.stage.p(signOf(side) * this.sport.home, 0, 0, this.goal[side]);
  }
  /** Whom the camera goes with. */
  get viewer(): Athlete {
    return this.players[0];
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

  protected facing(side: Side) {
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
    this.stage.crowd?.react(winner, this.rally.over);
    if (!this.rally.over)
      this.stage.sound('applause', this.players[winner].at, { strength: 0.2 });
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
    const { sport } = this;
    const flying = dt * this.rate;
    this.t += flying;
    this.since += dt;
    this.follow();
    this.decide(flying);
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
    this.stage.update(dt, this.shown.position);
    this.drawBall(dt);
    sport.camera(this, dt);
  }

  /** The one whose turn it is does something. */
  protected decide(dt: number) {
    const { ctx } = this;
    if (this.phase === 'serve-you') {
      const press =
        this.hitIn === Infinity && this.t > 0.45
          ? ctx.input.take('primary', KEEP)
          : undefined;
      if (press) {
        const aim = this.aim(press.yaw);
        this.serve(
          0,
          0.2 + Math.abs(aim) * 0.2,
          this.across(aim, 1),
          Math.min(press.ago, dt),
          dt,
        );
      }
    } else if (this.phase === 'serve-them') {
      if (this.hitIn === Infinity && this.t > 1.2)
        this.serve(1, 0.3, (this.random() * 2 - 1) * 0.7, this.t - 1.2, dt);
    } else if (this.phase === 'to-you' && !this.fallen) this.yourTurn(dt);
    else if (this.phase === 'to-them' && !this.fallen) this.theirTurn(dt);
    else if (this.phase === 'point' && this.t > 1.4) this.toServe(false);
  }

  /**
   * Where your shot goes, in half court widths: to the ring when it is timed
   * well (`quality` 1), somewhere near it when not.
   */
  private across(aim: number, quality: number) {
    const off = (this.random() - 0.5) * 0.9 * (1 - quality);
    return clamp(aim * WIDE + off, -1, 1);
  }

  private yourTurn(dt: number) {
    const { meet, ctx, sport } = this;
    if (!meet || this.swung) return;
    const now = this.t - meet.time;
    const you = this.players[0];
    const ready = meet.motion.contact + 0.12;
    if (!you.busy && now > -ready && now < 0) you.windUp(meet.motion, 0.15);
    const press = ctx.input.take('primary');
    const late = press ? now - press.ago : now;
    if (press && late < -sport.window) {
      // Much too early: no stroke yet, there is time for the right one.
      this.early = true;
      return;
    }
    // It is down, or past you.
    if (this.landed || late > sport.window) {
      you.relax();
      this.fall(1, 'missed it');
      return;
    }
    if (!press) return;
    this.swung = true;
    const aim = this.aim(press.yaw);
    const s = stroke(late, aim, sport.window);
    // They meet where the ball comes to you, or at once when you are late.
    const wait = Math.max(-now, 0.03 - press.ago);
    you.playFor(meet.motion, Math.max(0.03, wait));
    this.stage.sound('swing', you.at, { strength: 0.35 });
    const b = this.across(aim, 1 - Math.abs(late) / sport.window);
    this.pressure = s.pressure;
    this.after = s.inPlay
      ? { good: true, hard: s.pressure, b }
      : { good: false, kind: s.fault === 'net' ? 'net' : 'out', b };
    this.hitIn = Math.max(0, wait + dt);
  }

  protected theirTurn(dt: number, side: Side = 1) {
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
    this.hitIn = left + dt;
  }

  protected move(dt: number) {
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
    let n = stage.ticker.due(dt);
    if (this.held) {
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
      if (!server.busy || this.hitIn > 0) return;
      const late = -this.hitIn;
      f.place(spot.x, spot.y, spot.z);
      this.strike(this.server);
      // It has been flying for the rest of the frame.
      this.t = late;
      n = Math.floor(late / STEP);
    }
    for (let i = 0; i < n; i += 1) {
      this.hitIn -= STEP;
      if (this.hitIn <= 0) {
        this.strike(this.phase === 'to-you' ? 0 : 1);
        this.t = (n - i + stage.ticker.share) * STEP;
      }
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
              ? this.early
                ? 'Too early: wait until it reaches you'
                : 'Hit it as it reaches you!'
              : this.phase === 'point'
                ? this.message
                : 'Rally…',
      help: 'Left mouse to hit when it reaches you · the ring shows where to: mouse, or hold A / D · good timing hits the ring · Esc exit',
      ...(incoming !== undefined ? { charge: incoming } : {}),
    };
  }

  result() {
    return this.done;
  }

  /** For tests. */
  get state() {
    return {
      left:
        this.phase === 'to-you' && this.meet && !this.fallen
          ? this.meet.time - this.t
          : undefined,
      held: this.held,
      busy: this.hitIn < Infinity,
      ring: this.ring.position,
      score: this.rally.score,
      fallen: this.fallen?.why,
    };
  }

  dispose() {
    this.ringLook.dispose();
    this.stage.dispose();
  }
}
