import {
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  Vector3,
} from 'three';
import { Charger } from '../../../minigames/kit';
import type {
  MiniGameContext,
  MiniGameHud,
  MiniGameResult,
  Session,
  Vec3,
} from '../../../minigames/types';
import type { Athlete } from '../../../minigames/sports/athlete';
import { FUTSAL_GOAL, futsalCourt } from '../../../minigames/sports/courts';
import {
  BALLS,
  Flight,
  STEP,
  meetPlane,
  solveLaunch,
} from '../../../minigames/sports/flight';
import type { Meeting } from '../../../minigames/sports/flight';
import { standFor } from '../../../minigames/sports/keeping';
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
} from '../../../minigames/sports/motion';
import { Stage, clamp } from '../../../minigames/sports/stage';
import { KEEPER_COLORS, kitOf, TEAM_COLORS } from './colors';
import { Pitch } from './pitch';
import {
  KICK_AFTER,
  airTime,
  keeperReacts,
  lookAt,
  reach,
  saves,
  shotAt,
  theirShot,
} from './penalty';
import type { Dive, Mark } from './penalty';
import { aimWithMouse } from '../../../state/mouse-lock';
import { goalsOf, nextKicker, shootoutWinner } from './rules';
import type { Shootout, Team } from './rules';

// Penalty shootout: you take your side's kicks and keep for theirs.
// The ball flies to the mark you see; keepers dive when they see it go, and
// penalty.ts tells whether the hands are there in time. Everything runs on the
// clock of the kick, so a slow laptop plays the same shootout.

const SIDE = FUTSAL_GOAL.width / 2;
/** Their run before the kick (s), and how long they wait for the whistle. */
const RUN_UP = 0.62,
  THEIRS = 1.6;
/** What happens after a kick is watched this long (s). */
const AFTER = 1.6;

/** Keys of the dive and the way it goes: you look back up the court. */
const DIVES = [
  [['moveLeft', 'turnLeft'], 1],
  [['moveRight', 'turnRight'], -1],
] as const;

type Phase = 'aim' | 'flight' | 'their-aim' | 'their-flight' | 'over';
interface Pending {
  scored: boolean;
  label: string;
}

/** Between the posts and under the bar, with `room` to spare. */
const onGoal = ({ b, h }: Mark, room: number) =>
  Math.abs(b) < SIDE - room && h < FUTSAL_GOAL.height - room;

const p = new Vector3(),
  q = new Vector3(),
  at = new Vector3(),
  look = new Vector3();
const target: Vec3 = [0, 0, 0],
  v: Vec3 = [0, 0, 0];
const SPIN = [6, 0, 6] as const;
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
  /** Seconds since this kick began, at the end of the frame. */
  private t = 0;
  /** When the ball is hit on that clock, and steps it has flown since. */
  private strike = Infinity;
  private flown = 0;
  private pending: Pending | undefined;
  /** Where the ball is meant to cross the line, and how long it takes. */
  private mark: Mark = { b: 0, h: 0 };
  private air = 0.5;
  private power = 0;
  private struck = false;
  private dive: Dive | undefined;
  /** The dive has been acted. */
  private dived = false;
  /** The ball has come past the hands (or into them). */
  private past = false;
  private readonly ring: Mesh;
  private readonly ringLook: MeshBasicMaterial;
  private message =
    'Your kick: move the ring with the mouse, hold left mouse and let go';
  private done: MiniGameResult | undefined;
  readonly half: number;
  /** The penalty mark on the court. */
  private readonly spot: number;

  constructor(private readonly ctx: MiniGameContext) {
    const stage = (this.stage = new Stage(ctx, futsalCourt(ctx.venue), 4));
    this.pitch = new Pitch(stage);
    stage.watch('futsal');
    stage.equip('futsal', () => ({
      left: String(goalsOf(this.shootout, 0)),
      right: String(goalsOf(this.shootout, 1)),
      line: 'Penalties',
    }));
    this.half = this.pitch.half;
    this.spot = this.half - 6;
    stage.hidePlayer();
    this.shown = stage.shop.ball('futsal');
    stage.root.add(this.shown);
    // The ring stands in the goal, exactly where the ball will go.
    this.ringLook = new MeshBasicMaterial({
      transparent: true,
      opacity: 0.9,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      side: DoubleSide,
    });
    this.ring = new Mesh(
      stage.shop.own(new RingGeometry(0.1, 0.135, 28)),
      this.ringLook,
    );
    this.ring.rotation.y = stage.yaw;
    this.ring.renderOrder = 5;
    stage.root.add(this.ring);
    this.ball.floor = stage.court.y;
    this.ball.onGround = (speed) => {
      if (speed > 0.8)
        stage.sound('ball-bounce', this.ball, {
          ball: 'futsal',
          surface: 'turf',
          strength: clamp(speed / 8, 0.1, 0.8),
        });
    };
    this.you = stage.athlete(
      'futsal-you',
      TEAM_COLORS[0],
      FUTSAL_READY,
      'you',
      kitOf(0, false, 10),
    );
    this.keeper = stage.athlete(
      'pen-keeper',
      KEEPER_COLORS[1],
      KEEPER_READY,
      'other',
      kitOf(1, true, 1),
    );
    this.shooter = stage.athlete(
      'pen-shooter',
      TEAM_COLORS[1],
      FUTSAL_READY,
      'other',
      kitOf(1, false, 9),
    );
    this.yourKick();
    aimWithMouse(ctx);
  }

  private put(who: Athlete, a: number, b: number, yaw: number) {
    this.stage.p(a, b, 0, p);
    who.place(p.x, this.stage.court.y, p.z, yaw);
  }

  private ready() {
    const { stage, ball } = this;
    stage.p(this.spot, 0, ball.spec.radius, p);
    ball.place(p.x, p.y, p.z);
    ball.rolling = true;
    this.pitch.placed(ball);
    this.struck = this.dived = this.past = this.told = false;
    this.pending = undefined;
    this.dive = undefined;
    this.t = this.flown = 0;
    this.strike = Infinity;
  }

  private yourKick() {
    const { stage, ctx, half } = this;
    this.ready();
    this.fence?.();
    this.phase = 'aim';
    this.put(this.you, this.spot - 1.5, -0.45, stage.yaw);
    this.put(this.keeper, half - 0.3, 0, stage.yaw + Math.PI);
    this.put(this.shooter, half - 9, 5, stage.yaw);
    this.you.stand(FUTSAL_READY);
    ctx.player.teleport([this.you.at.x, stage.court.y, this.you.at.z]);
    ctx.player.setYaw(stage.yaw);
    this.charger.reset(ctx.input);
    this.view(at, look);
    stage.cutTo(at, look);
  }

  private theirKick() {
    // You keep: stand on the line; their shooter steps up from the mark.
    const { stage, ctx, half } = this;
    this.ready();
    this.openFence();
    this.phase = 'their-aim';
    this.strike = THEIRS;
    this.put(this.you, half - 0.35, 0, stage.yaw + Math.PI);
    this.you.stand(KEEPER_READY);
    this.put(this.shooter, this.spot - 1.9, -0.6, stage.yaw);
    this.put(this.keeper, half - 9, 5, stage.yaw);
    ctx.player.teleport([this.you.at.x, stage.court.y, this.you.at.z]);
    ctx.player.setYaw(stage.yaw + Math.PI);
    for (const [keys] of DIVES) for (const k of keys) ctx.input.consume(k);
    this.message =
      'Their kick: watch the ball, then press A or D to dive (or stay)';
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

  /** Where you look now, or looked when you let go. */
  private lookOf(yaw: number, pitch: number): Mark {
    return lookAt(yaw - this.stage.yaw, pitch, this.half - this.spot);
  }

  /** The kicker runs up and hits the ball in `left` seconds. */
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

  /** The ball leaves the foot for the mark. */
  private kick() {
    const { stage, ball, half, mark } = this;
    this.struck = true;
    stage.p(half, mark.b, mark.h, p).toArray(target);
    solveLaunch(ball, target, this.air, v, SPIN);
    ball.launch(...v, ...SPIN);
    stage.sound('ball-kick', ball, {
      strength: clamp(0.5 + this.power * 0.5, 0, 1),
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

  /** The keeper goes as far as the arms will come. */
  private jump(who: Athlete, { side }: Dive, left: number) {
    const { stage, ball } = this;
    const { u } = stage.court;
    const a = stage.a(who.at.x, who.at.z);
    stage.p(a - 0.3, 0, 0, p);
    const hit =
      this.struck && meetPlane(ball, p.x, p.z, u[0], u[1], meeting, 1.5);
    const most = reach(left);
    let b = side * most,
      h = 0.55;
    if (hit) {
      b = side * clamp(stage.b(hit.x, hit.z) * side, 0, most);
      h = clamp(hit.y - stage.court.y, 0, 1.9);
    }
    // The keeper faces −u: +v is to the left.
    const right = -(b - stage.b(who.at.x, who.at.z));
    const wide = Math.abs(right);
    const motion =
      wide < 0.42
        ? h < 0.85
          ? SAVE_LOW
          : CATCH
        : right > 0
          ? DIVE_RIGHT
          : DIVE_LEFT;
    who.playFor(motion, Math.max(0.14, left));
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

  /** One step of the ball: hands, posts and net decide what comes of it. */
  private fly() {
    const { ball, stage, half } = this;
    ball.step(STEP);
    this.pitch.step(ball);
    this.flown += 1;
    const time = this.flown * STEP;
    const yours = this.phase === 'flight';
    if (!this.past) {
      const who = yours ? this.keeper : this.you;
      if (stage.a(ball.x, ball.z) >= stage.a(who.at.x, who.at.z) - 0.32) {
        this.past = true;
        const at = { b: stage.b(ball.x, ball.z), h: ball.y - stage.court.y };
        // Nobody catches a ball that goes wide anyway.
        if (this.onGoal && saves(at, time, this.dive)) {
          this.parry(who);
          this.decide(false, yours ? 'Saved!' : 'You saved it!');
        }
      }
    }
    if (this.pending) return;
    if (this.pitch.inside === 1)
      this.decide(true, yours ? 'GOAL!' : 'They scored');
    else if (time > this.air + 0.4) {
      const { b, h } = this.mark;
      this.decide(
        false,
        h > FUTSAL_GOAL.height
          ? 'Over the bar!'
          : Math.abs(b) > SIDE
            ? 'Wide!'
            : stage.a(ball.x, ball.z) < half
              ? 'Off the post!'
              : 'Wide!',
      );
    }
  }
  private get onGoal() {
    return onGoal(this.mark, 0);
  }
  private decide(scored: boolean, label: string) {
    this.pending = { scored, label };
  }

  /** Off the gloves, in front of the line. */
  private parry(who: Athlete) {
    const { ball, stage } = this;
    const { u, v: w } = stage.court;
    if (!who.busy)
      who.play(ball.y - stage.court.y < 0.85 ? SAVE_LOW : CATCH, 0.2);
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
    this.t += dt;
    const yours = this.phase === 'aim' || this.phase === 'flight';
    for (const who of stage.athletes) {
      who.look.set(ball.x, ball.y, ball.z);
      if (this.struck || who !== (yours ? you : shooter)) who.push(dt, 0, 0, 7);
    }

    if (this.phase === 'aim') {
      const shot = this.charger.fire(ctx.input);
      if (shot) {
        // The view and the power of the moment you let go, whatever comes after.
        this.power = shot.power;
        this.mark = shotAt(
          this.lookOf(shot.yaw, shot.pitch),
          shot.power,
          ball.spec.radius,
        );
        this.air = airTime(shot.power);
        this.dive = {
          at: keeperReacts(ctx.random),
          side: this.mark.b < 0 ? -1 : 1,
        };
        this.strike = this.t - shot.ago + KICK_AFTER;
        this.phase = 'flight';
      } else if (this.charger.value > 0) this.stepUp(dt);
    } else if (this.phase === 'their-aim' || this.phase === 'their-flight')
      this.watchKeys();

    const since = this.t - this.strike;
    if (!this.struck && this.strike < Infinity) {
      if (yours) this.runUp(you, dt, -since);
      else if (since > -RUN_UP) this.runUp(shooter, dt, -since);
      if (since >= 0) {
        if (!yours) {
          const shot = theirShot(ctx.random, this.dive);
          this.mark = shot;
          this.air = shot.time;
          this.power = 0.6;
          this.phase = 'their-flight';
        }
        this.kick();
      }
    }
    if (this.dive && !this.dived && since >= this.dive.at) {
      // The other keeper stays on his feet for a ball that comes to him.
      this.dived = true;
      const left = (this.struck ? this.air : 0.54) - since;
      this.jump(yours ? keeper : you, this.dive, Math.max(0.1, left));
    }
    if (this.struck) {
      while ((this.flown + 1) * STEP <= since + 1e-9) this.fly();
      this.react(since, yours ? you : shooter, yours ? keeper : you);
      if (since > AFTER) this.record(yours ? 0 : 1);
    }
    if (this.done) return;
    stage.update(dt, this.ball);
    this.draw(dt);
  }
  private told = false;

  /** While you hold the button you come closer to the ball. */
  private stepUp(dt: number) {
    const { you, ball, stage } = this;
    standFor(you, SHOOT, ball.x, ball.z, stage.yaw, q);
    const a = stage.a(q.x, q.z),
      b = stage.b(q.x, q.z);
    stage.p(a - 0.7, b - 0.2, 0, q);
    you.go(dt, q.x, q.z, 1.6);
    you.face(dt, stage.yaw, 9);
  }

  /** Your dive counts from the moment of the key. */
  private watchKeys() {
    const { input } = this.ctx;
    // During their run you may still change your mind.
    if (this.dive) return;
    const now = this.t - this.strike;
    let best: Dive | undefined;
    for (const [keys, side] of DIVES)
      for (const k of keys) {
        const press = input.take(k);
        if (press) {
          const at = now - press.ago;
          if (at > -RUN_UP && (!best || at < best.at)) best = { at, side };
        } else if (now >= 0 && !this.struck && input.isHeld(k))
          // Held since before the run: you go with the kick.
          best ??= { at: 0, side };
      }
    this.dive = best;
  }

  /** Joy and disappointment once it is clear. */
  private react(since: number, kicker: Athlete, keeper: Athlete) {
    if (since < 0.62 || this.told || !this.pending) return;
    this.told = true;
    const { scored } = this.pending;
    this.message = this.pending.label;
    if (!kicker.busy) kicker.play(scored ? CHEER : DISMAY, 0, 1);
    if (!keeper.busy) keeper.play(scored ? DISMAY : CHEER, 0, 1);
    const yours = this.phase === 'flight' ? scored : !scored;
    this.stage.crowd?.react(yours ? 0 : 1, true);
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
    this.showRing();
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
      // Yours follows the hand at once: the picture is what you aim with.
      this.phase === 'aim' && this.t > 0.4 ? 60 : 10,
    );
  }

  private showRing() {
    const { ring, ctx, charger, ball } = this;
    ring.visible =
      this.phase === 'aim' || (this.phase === 'flight' && !this.struck);
    if (!ring.visible) return;
    const { player } = ctx;
    const m =
      this.phase === 'flight'
        ? this.mark
        : shotAt(
            this.lookOf(player.yaw(), player.pitch()),
            charger.value,
            ball.spec.radius,
          );
    this.stage.p(this.half, m.b, m.h, ring.position);
    // Red: it would miss the goal.
    this.ringLook.color.set(
      onGoal(m, ball.spec.radius) ? '#ffd98a' : '#ff6a5a',
    );
  }

  /** Behind you: over the shoulder at the ball, or behind the goal net. */
  private view(from: Vector3, to: Vector3) {
    const { stage, ctx, half, spot } = this;
    if (this.phase === 'aim' || this.phase === 'flight') {
      // The middle of the picture is the place on the goal line you look at.
      const { b, h } = this.lookOf(ctx.player.yaw(), ctx.player.pitch());
      stage.p(half, b, h, to);
      stage.p(spot - 4.3, 0.75 - b * 0.12, 1.95, from);
    } else {
      stage.p(half + 2.25, 0.3, 3, from);
      stage.p(spot + 2, 0, 0.75, to);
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
        this.phase === 'their-aim' || this.phase === 'their-flight'
          ? 'A / D or arrows: dive when you see the ball go. Too early and he shoots the other way · Esc exit'
          : 'The ball goes to the ring · hold left mouse for power, let go to shoot. Hard is quicker, too hard lifts the ball · Esc exit',
      ...(this.charger.value > 0 ? { charge: this.charger.value } : {}),
    };
  }

  /** For tests. */
  get state() {
    return {
      phase: this.phase,
      since: this.t - this.strike,
      mark: this.mark,
      pending: this.pending,
      kicks: this.shootout.kicks,
      far: this.half - this.spot,
    };
  }

  result() {
    return this.done;
  }

  dispose() {
    this.ringLook.dispose();
    this.stage.dispose();
  }
}
