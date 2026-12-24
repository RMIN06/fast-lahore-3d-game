import { Vector3 } from 'three';
import type { Mesh } from 'three';
import { Charger } from '../kit';
import type {
  MiniGameContext,
  MiniGameHud,
  MiniGameResult,
  Session,
  Vec3,
} from '../types';
import type { Athlete } from '../sports/athlete';
import { FUTSAL_GOAL, futsalCourt } from '../sports/courts';
import { BALLS, Flight, STEP, meetPlane, solveLaunch } from '../sports/flight';
import type { Meeting } from '../sports/flight';
import { standFor } from '../sports/keeping';
import {
  CATCH,
  CHEER,
  DISMAY,
  DIVE_LEFT,
  DIVE_RIGHT,
  FUTSAL_READY,
  KEEPER_READY,
  SAVE_LOW,
  SHOOT,
} from '../sports/motion';
import { Stage, clamp } from '../sports/stage';
import { KEEPER_COLORS, TEAM_COLORS } from './match';
import { Pitch } from './pitch';
import { goalsOf, nextKicker, penaltyOutcome, shootoutWinner } from './rules';
import type { Shootout, Team } from './rules';

// Penalty shootout: you take your side's kicks and keep for theirs.
// rules.ts decides what happens; ball, keeper and net then act it out.

const SIDE = FUTSAL_GOAL.width / 2;
/** Seconds from letting go of the button (or their run) to the kick. */
const RUN_UP = 0.62;
/** Flight time of the ball to the line. */
const AIR = 0.46;

type Phase = 'aim' | 'flight' | 'their-aim' | 'their-flight' | 'over';
interface Pending {
  scored: boolean;
  label: string;
}

const p = new Vector3(),
  q = new Vector3(),
  at = new Vector3(),
  look = new Vector3();
const target: Vec3 = [0, 0, 0],
  v: Vec3 = [0, 0, 0];
const meeting: Meeting = { time: 0, x: 0, y: 0, z: 0 };

export class Penalties implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  readonly stage: Stage;
  readonly pitch: Pitch;
  readonly ball = new Flight(BALLS.futsal);
  private readonly shown: Mesh;
  private readonly you: Athlete;
  private readonly keeper: Athlete;
  private readonly shooter: Athlete;
  private readonly shootout: Shootout = { kicks: [] };
  private readonly charger = new Charger(1);
  phase: Phase = 'aim';
  private timer = 0;
  private pending: Pending | undefined;
  /** Kick on its way: where across the goal (−1…1) and how high. */
  private aim = 0;
  private high = 0;
  private struck = false;
  /** Side of the dive, −1 … 1 as the kicker sees it. */
  private dive = 0;
  private hands = false;
  private message =
    'Your kick: aim with the mouse, hold left mouse and release';
  private done: MiniGameResult | undefined;
  private readonly half: number;
  /** The penalty mark on the court. */
  private readonly mark: number;

  constructor(private readonly ctx: MiniGameContext) {
    const stage = (this.stage = new Stage(
      ctx,
      futsalCourt(ctx.venue),
      4,
      true,
    ));
    this.pitch = new Pitch(stage);
    this.half = this.pitch.half;
    this.mark = this.half - 6;
    stage.hidePlayer();
    this.shown = stage.shop.ball('futsal');
    stage.root.add(this.shown);
    this.ball.floor = stage.court.y;
    this.ball.onGround = (speed) => {
      if (speed > 0.8)
        stage.sound('ball-bounce', this.ball, {
          ball: 'futsal',
          surface: 'turf',
          strength: clamp(speed / 8, 0.1, 0.8),
        });
    };
    this.you = stage.athlete('futsal-you', TEAM_COLORS[0], FUTSAL_READY, 'you');
    this.keeper = stage.athlete('pen-keeper', KEEPER_COLORS[1], KEEPER_READY);
    this.shooter = stage.athlete('pen-shooter', TEAM_COLORS[1], FUTSAL_READY);
    this.yourKick();
  }

  private put(who: Athlete, a: number, b: number, yaw: number) {
    this.stage.p(a, b, 0, p);
    who.place(p.x, this.stage.court.y, p.z, yaw);
  }

  private ready() {
    const { stage, ball } = this;
    stage.p(this.mark, 0, ball.spec.radius, p);
    ball.place(p.x, p.y, p.z);
    ball.rolling = true;
    this.pitch.placed(ball);
    this.struck = this.hands = false;
    this.pending = undefined;
    this.dive = 0;
  }

  private yourKick() {
    const { stage, ctx, half } = this;
    this.ready();
    this.fence?.();
    this.phase = 'aim';
    this.put(this.you, this.mark - 1.5, -0.45, stage.yaw);
    this.put(this.keeper, half - 0.3, 0, stage.yaw + Math.PI);
    this.put(this.shooter, half - 9, 5, stage.yaw);
    this.you.stand(FUTSAL_READY);
    ctx.player.teleport([this.you.at.x, stage.court.y, this.you.at.z]);
    ctx.player.setYaw(stage.yaw);
    ctx.input.consume('primary');
    this.view(at, look);
    stage.cutTo(at, look);
  }

  private theirKick() {
    // You keep: stand on the line; their shooter steps up from the mark.
    const { stage, ctx, half } = this;
    this.ready();
    this.openFence();
    this.phase = 'their-aim';
    this.timer = 1.6;
    this.put(this.you, half - 0.35, 0, stage.yaw + Math.PI);
    this.you.stand(KEEPER_READY);
    this.put(this.shooter, this.mark - 1.9, -0.6, stage.yaw);
    this.put(this.keeper, half - 9, 5, stage.yaw);
    ctx.player.teleport([this.you.at.x, stage.court.y, this.you.at.z]);
    ctx.player.setYaw(stage.yaw + Math.PI);
    this.message = 'Their kick: press A or D to dive (or stay)';
    this.view(at, look);
    stage.cutTo(at, look);
  }

  /** You are filmed from behind the goal: the fence there steps aside. */
  private openFence() {
    const { stage, half } = this;
    const { edge, y } = stage.court;
    // The two corners of the fence behind this goal.
    const [one, two] = edge.filter(([x, z]) => stage.a(x, z) > half - 1);
    if (!one || !two) return;
    const dx = two[0] - one[0],
      dz = two[1] - one[1],
      l = Math.hypot(dx, dz);
    this.fence = stage.cut(
      'south',
      ['fence', 'galv'],
      [
        {
          center: [(one[0] + two[0]) / 2, y + 3, (one[1] + two[1]) / 2],
          u: [dz / l, -dx / l],
          half: [0.16, 3.6, l / 2 + 0.3],
        },
      ],
      'futsal-end',
    );
  }
  private fence: (() => void) | undefined;

  /** Where your shot would cross the goal line, −1…1 across the goal. */
  private aimOf(): number {
    const { stage, ball, ctx } = this;
    const yaw = ctx.player.yaw();
    const a0 = stage.a(ball.x, ball.z),
      b0 = stage.b(ball.x, ball.z);
    const da = stage.a(ball.x - Math.sin(yaw), ball.z - Math.cos(yaw)) - a0,
      db = stage.b(ball.x - Math.sin(yaw), ball.z - Math.cos(yaw)) - b0;
    if (da <= 0.01) return 9;
    return (b0 + (db / da) * (this.half - a0)) / SIDE;
  }

  /** The kicker runs up and hits the ball at `RUN_UP`. */
  private runUp(who: Athlete, dt: number, left: number) {
    const { ball } = this;
    const yaw = this.stage.yaw;
    standFor(who, SHOOT, ball.x, ball.z, yaw, q);
    // As fast as it takes to be there in time.
    const d = Math.hypot(q.x - who.at.x, q.z - who.at.z);
    who.go(dt, q.x, q.z, clamp(d / Math.max(0.12, left - 0.06), 0.4, 6), 22);
    who.face(dt, yaw, 9);
    if (!who.busy && left <= SHOOT.contact) {
      who.playFor(SHOOT, Math.max(0.05, left));
      who.aiming = true;
    }
    who.aim.set(ball.x, ball.y, ball.z);
  }

  private kick(power: number) {
    const { stage, ball, half } = this;
    this.struck = true;
    // Goals go inside the posts, wide ones clearly past them.
    const wide = Math.abs(this.aim) > 1;
    const b = wide
      ? Math.sign(this.aim) *
        clamp(SIDE + 0.3 + (Math.abs(this.aim) - 1) * SIDE, 0, 3.4)
      : this.aim * (SIDE - 0.17);
    stage.p(half + 0.05, b, this.high, p).toArray(target);
    solveLaunch(ball, target, AIR, v);
    ball.launch(...v, 6, 0, 6);
    stage.sound('ball-kick', ball, {
      strength: clamp(0.5 + power * 0.5, 0, 1),
    });
    stage.dust.crumbs(
      ball.x,
      stage.court.y,
      ball.z,
      0.7,
      0x24241f,
      this.ctx.random,
    );
  }

  /** The keeper goes: to the ball when it is saved, else to the guess. */
  private jump(who: Athlete, saved: boolean) {
    const { stage, ball } = this;
    const { u } = stage.court;
    const a = stage.a(who.at.x, who.at.z);
    stage.p(a - 0.3, 0, 0, p);
    const hit = meetPlane(ball, p.x, p.z, u[0], u[1], meeting, 1.5);
    let b = this.dive * 1.35,
      h = 0.55;
    if (saved && hit) {
      b = stage.b(hit.x, hit.z);
      h = hit.y - stage.court.y;
    }
    this.hands = saved;
    // The keeper faces −u: +v is to the left.
    const right = -(b - stage.b(who.at.x, who.at.z));
    const wide = Math.abs(right);
    if (!saved && wide < 0.4) return;
    const motion =
      wide < 0.42
        ? h < 0.85
          ? SAVE_LOW
          : CATCH
        : right > 0
          ? DIVE_RIGHT
          : DIVE_LEFT;
    who.playFor(motion, Math.max(0.14, hit?.time ?? AIR));
    who.aiming = true;
    stage.p(a - 0.3, b, Math.max(0.14, h), who.aim);
    if (wide >= 0.42) {
      const extra = clamp(wide - 1.55, -0.62, 0.3) * Math.sign(right);
      stage.p(0, -extra / 0.42, 0, p);
      stage.p(0, 0, 0, q);
      who.vx = p.x - q.x;
      who.vz = p.z - q.z;
    }
  }

  private fly() {
    const { ball, stage } = this;
    ball.step(STEP);
    this.pitch.step(ball);
    if (!this.hands) return;
    // A saved ball meets the gloves in front of the line.
    const who = this.phase === 'flight' ? this.keeper : this.you;
    if (stage.a(ball.x, ball.z) < stage.a(who.at.x, who.at.z) - 0.32) return;
    this.hands = false;
    const { u, v: w } = stage.court;
    const away = Math.sign(stage.b(ball.x, ball.z)) || 1;
    const back = -(1.6 + this.ctx.random() * 2),
      side = away * (1.4 + this.ctx.random() * 2.4);
    ball.launch(
      u[0] * back + w[0] * side,
      0.8 + this.ctx.random() * 1.8,
      u[1] * back + w[1] * side,
    );
    stage.sound('ball-catch', ball, { strength: 1 });
  }

  update(dt: number) {
    if (this.done) return;
    const { ctx, stage, you, keeper, shooter, ball } = this;
    this.timer -= dt;
    const n = stage.ticker.due(dt);
    for (let i = 0; i < n; i += 1) if (this.struck) this.fly();
    for (const who of stage.athletes) {
      who.look.set(ball.x, ball.y, ball.z);
      if (this.struck || who !== (this.phase === 'flight' ? you : shooter))
        who.push(dt, 0, 0, 7);
    }

    if (this.phase === 'aim') {
      const fired = this.charger.update(dt, ctx.input.isHeld('primary'));
      if (fired !== undefined) {
        const aim = this.aimOf();
        // Harder shots are harder to reach; the keeper guesses.
        const dive = Math.round((ctx.random() * 2 - 1) * 2) / 2;
        const outcome = penaltyOutcome(aim, dive, 0.6 - 0.3 * fired);
        this.pending = {
          scored: outcome === 'goal',
          label:
            outcome === 'goal'
              ? 'GOAL!'
              : outcome === 'saved'
                ? 'Saved!'
                : 'Wide!',
        };
        this.aim = aim;
        this.dive = dive;
        this.high = clamp(
          0.2 + fired * 0.7 + Math.max(0, ctx.player.pitch()) * 2.4,
          0.15,
          1.75,
        );
        this.power = fired;
        this.phase = 'flight';
        this.timer = RUN_UP + 1.6;
      }
    } else if (this.phase === 'flight') {
      const left = this.timer - 1.6;
      if (!this.struck) {
        this.runUp(you, dt, left);
        if (left <= 0) {
          this.kick(this.power);
          this.jump(keeper, this.pending?.label === 'Saved!');
        }
      } else this.react(1.6 - this.timer, you, keeper);
      if (this.timer <= 0) this.record(0);
    } else if (this.phase === 'their-aim') {
      if (ctx.input.isHeld('moveLeft')) this.dive = -1;
      if (ctx.input.isHeld('moveRight')) this.dive = 1;
      if (this.timer < RUN_UP) this.runUp(shooter, dt, this.timer);
      if (this.timer <= 0) {
        // Their aim across the goal; A dives to your left, which is their right.
        const aim = Math.round((ctx.random() * 2 - 1) * 2) / 2;
        const outcome = penaltyOutcome(-aim, this.dive, 0.5);
        this.pending = {
          scored: outcome === 'goal',
          label:
            outcome === 'goal'
              ? 'They scored'
              : outcome === 'saved'
                ? 'You saved it!'
                : 'They missed',
        };
        this.aim = aim;
        this.high = 0.3 + ctx.random() * 0.9;
        this.dive = -this.dive;
        this.phase = 'their-flight';
        this.timer = 1.6;
        this.kick(0.6);
        this.jump(you, outcome === 'saved');
      }
    } else if (this.phase === 'their-flight') {
      this.react(1.6 - this.timer, shooter, you);
      if (this.timer <= 0) this.record(1);
    }
    if (this.done) return;
    stage.update(dt);
    this.draw(dt);
  }
  private power = 0;
  private told = false;

  /** Joy and disappointment once it is clear. */
  private react(since: number, kicker: Athlete, keeper: Athlete) {
    if (since < 0.62) {
      this.told = false;
      return;
    }
    if (this.told || !this.pending) return;
    this.told = true;
    const { scored } = this.pending;
    this.message = this.pending.label;
    if (!kicker.busy) kicker.play(scored ? CHEER : DISMAY, 0, 1);
    if (!keeper.busy) keeper.play(scored ? DISMAY : CHEER, 0, 1);
    const yours = this.phase === 'flight' ? scored : !scored;
    if (yours) this.stage.sound('applause', this.ball, { strength: 0.6 });
  }

  private record(team: Team) {
    this.shootout.kicks.push({ team, scored: Boolean(this.pending?.scored) });
    this.message = this.pending?.label ?? '';
    const { message } = this;
    const winner = shootoutWinner(this.shootout);
    if (winner !== undefined) {
      const you = goalsOf(this.shootout, 0),
        them = goalsOf(this.shootout, 1);
      this.done = {
        summary:
          winner === 0
            ? `You won the shootout ${you}–${them}`
            : `You lost the shootout ${you}–${them}`,
        score: { you, them },
      };
      this.phase = 'over';
      this.stage.sound('whistle-long', this.ball, { strength: 0.7 });
      return;
    }
    this.stage.sound('whistle', this.ball, { strength: 0.5 });
    if (nextKicker(this.shootout) === 0) {
      this.yourKick();
      this.message = message;
    } else this.theirKick();
  }

  private draw(dt: number) {
    const { stage, ball, shown } = this;
    const { y } = stage.court;
    stage.show(shown, ball);
    stage.spots.put(0, ball.x, y, ball.z, 0.12, ball.y - y, 0.5);
    for (let i = 0; i < 3; i += 1) {
      const m = stage.athletes[i]!.at;
      stage.spots.put(i + 1, m.x, y, m.z, 0.34, 0, 0.32);
    }
    this.view(at, look);
    stage.film(
      dt,
      at,
      look,
      this.phase === 'aim' || this.phase === 'flight' ? 46 : 60,
      6,
      10,
    );
  }

  /** Behind you: over the shoulder at the ball, or behind the goal net. */
  private view(from: Vector3, to: Vector3) {
    const { stage, ctx, half, mark } = this;
    if (this.phase === 'aim' || this.phase === 'flight') {
      const yaw = ctx.player.yaw() - stage.yaw;
      const turn = clamp(Math.atan2(Math.sin(yaw), Math.cos(yaw)), -0.7, 0.7);
      // The middle of the picture is the place on the goal line you aim at.
      const across = -Math.tan(turn) * (half - mark);
      const h =
        0.95 + Math.tan(clamp(ctx.player.pitch(), -0.25, 0.4)) * (half - mark);
      stage.p(half, across, h, to);
      stage.p(mark - 4.3, 0.75 - across * 0.12, 1.95, from);
    } else {
      stage.p(half + 2.25, 0.3, 3, from);
      stage.p(mark + 2, 0, 0.75, to);
    }
  }

  hud(): MiniGameHud {
    const you = goalsOf(this.shootout, 0),
      them = goalsOf(this.shootout, 1);
    const round = Math.floor(this.shootout.kicks.length / 2) + 1;
    return {
      score: `You ${you} – ${them} Them`,
      status: `Kick ${round}${round > 5 ? ' (sudden death)' : ''} · ${this.message}`,
      help:
        this.phase === 'their-aim'
          ? 'A / D or arrows dive · Esc exit'
          : 'Mouse aims · hold left mouse for power, release to shoot · Esc exit',
      ...(this.charger.value > 0 ? { charge: this.charger.value } : {}),
    };
  }

  result() {
    return this.done;
  }

  dispose() {
    this.stage.dispose();
  }
}
