import {
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  Vector3,
} from 'three';
import type {
  MiniGameContext,
  MiniGameHud,
  MiniGameResult,
  Session,
  Vec3,
} from '../types';
import { z } from 'zod';
import { readKept, writeKept } from '../../systems/keep';
import { CommentaryVoice, stylesOf } from '../../world/commentary-voice';
import { Athlete } from '../sports/athlete';
import { Booth, savedStyle, savedVoice } from '../sports/commentary-setup';
import { FUTSAL_GOAL, futsalCourt } from '../sports/courts';
import { BALLS, Flight, STEP, meetPlane, solveLaunch } from '../sports/flight';
import type { Meeting } from '../sports/flight';
import { standFor } from '../sports/keeping';
import { CATCH, EASY, FUTSAL_READY, SAVE_LOW } from '../sports/motion';
import * as F from '../sports/motion-futsal';
import { Pause } from '../sports/pause';
import type { Key } from '../sports/tv';
import { Stage, clamp } from '../sports/stage';
import { THEIRS as FOES } from './cast';
import { kitOf, TEAM_COLORS } from './colors';
import { Commentary } from './commentary';
import { Power } from './control';
import type { FutsalEvent, Who } from './events';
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
import type { Level } from './think';
import { aimWithMouse, freeMouse } from '../../state/mouse-lock';
import { FutsalScreen } from './screen';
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
/** After the last one the commentators may finish (s); a click goes on. */
const LAST_WORDS = 8;

/** Keys of the dive and the way it goes: you look back up the court. */
const DIVES = [
  [['moveLeft', 'turnLeft'], 1],
  [['moveRight', 'turnRight'], -1],
] as const;

/** The other keeper is slower or quicker (s), their shots too (times). */
const HARD: Record<Level, { late: number; air: number }> = {
  easy: { late: 0.13, air: 1.14 },
  // A hard ball into the corner has to beat him more often than not.
  normal: { late: 0.06, air: 1 },
  hard: { late: 0.03, air: 0.93 },
};
const LEVELS = ['easy', 'normal', 'hard'] as const;
const VOICES = stylesOf('futsal');
// New with the keys: everybody begins on Easy once.
const SETUP = 'futsal-penalties-2';
const setupSchema = z.object({ level: z.number().int().min(0).max(2) });
const YOURS: readonly Key[] = [
  { key: 'WASD', text: 'Move the ring' },
  { key: 'K', text: 'Hold, let go: shoot' },
];
/** The keys move the ring so fast (m/s), and never off the goal. */
const RING = { across: 2, up: 1.4 } as const,
  INSIDE = 0.24;
const AIMING = 'Your kick: aim beside him, then hold K up to the green';
const DIVING: readonly Key[] = [
  { key: 'A', text: 'Dive left' },
  { key: 'D', text: 'Dive right' },
];
const YOU: Who = { name: 'You', team: 0, you: true, keeper: false };
const KEEPER: Who = { name: 'Bilal', team: 1, you: false, keeper: true };
const SHOOTER: Who = { name: 'Usman', team: 1, you: false, keeper: false };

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
  private readonly charger = new Power(1, ['shoot', 'primary']);
  /** How far the keys have moved the ring from where the mouse points. */
  private readonly moved: Mark = { b: 0, h: 0 };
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
  private message = AIMING;
  private done: MiniGameResult | undefined;
  /** It is decided; the result card comes after the last words. */
  private decided: MiniGameResult | undefined;
  private readonly voice = new CommentaryVoice('futsal', savedStyle(VOICES));
  /** What the commentators say. */
  readonly talk = new Commentary(savedVoice(), this.voice, undefined, true);
  private readonly booth = new Booth(this.talk, this.voice, VOICES);
  readonly screen = new FutsalScreen();
  onEvent: ((e: FutsalEvent) => void) | undefined;
  private readonly pause: Pause;
  private readonly moves: F.Variants;
  /** The screen before the first kick is open. */
  private sets = false;
  private level: Level = 'normal';
  readonly half: number;
  /** The penalty mark on the court. */
  private readonly spot: number;

  constructor(
    private readonly ctx: MiniGameContext,
    /** Left out: you are asked. */
    level?: Level,
  ) {
    // Looks only: they must not change the numbers of the shootout.
    this.moves = new F.Variants(Math.random);
    this.pause = new Pause(
      ctx,
      () => [
        ...(level || this.decided
          ? []
          : ([
              ['Restart', () => this.begin()],
              ['Change the level', () => this.open()],
            ] as const)),
        ...this.booth.picks(() => this.pause.show()),
      ],
      () => !this.sets,
    );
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
      stage.shop.own(new RingGeometry(0.13, 0.19, 32)),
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
      { color: '#1d222c', stripe: TEAM_COLORS[0] },
    );
    const other = (i: number) => {
      const p = FOES[i]!;
      const kit = kitOf(1, i === 0, p.number);
      const who = new Athlete(
        stage.players.figure({
          id: `pen-${i}`,
          body: 'male',
          person: p.person,
          shirt: kit.color,
          bib: kit,
          pants: { color: '#1d222c', stripe: TEAM_COLORS[1] },
        }),
        i === 0 ? F.KEEPER_SET : FUTSAL_READY,
      );
      stage.athletes.push(who);
      stage.root.add(who.root);
      return who;
    };
    this.keeper = other(0);
    this.shooter = other(2);
    this.level = level ?? 'normal';
    if (level) {
      this.yourKick();
      aimWithMouse(ctx);
    } else {
      this.level = LEVELS[readKept(SETUP, setupSchema, { level: 0 }).level]!;
      this.open();
    }
  }

  private open() {
    this.pause.close();
    this.shootout.kicks.length = 0;
    this.yourKick();
    this.sets = true;
    this.you.stand(EASY);
    this.talk.begin();
    freeMouse();
  }
  private begin() {
    this.pause.close();
    this.sets = false;
    this.shootout.kicks.length = 0;
    this.message = AIMING;
    aimWithMouse(this.ctx);
    this.talk.begin();
    this.yourKick();
  }
  act(id: string) {
    if (!this.sets) return;
    if (id === 'go') return this.begin();
    const [row, to] = id.split(':');
    if (this.booth.act(row, Number(to))) return;
    const level = LEVELS[Number(to)];
    if (row !== 'level' || !level) return;
    this.level = level;
    writeKept(SETUP, { level: Number(to) });
  }
  escape(): boolean {
    if (this.done) return false;
    this.talk.silence();
    return this.pause.toggle();
  }
  get quit() {
    return this.pause.left;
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
    this.talk.spot(this.deciding(0), 2.4);
    this.put(this.you, this.spot - 1.5, -0.45, stage.yaw);
    this.put(this.keeper, half - 0.3, 0, stage.yaw + Math.PI);
    this.put(this.shooter, half - 9, 5, stage.yaw);
    this.you.stand(FUTSAL_READY);
    ctx.player.teleport([this.you.at.x, stage.court.y, this.you.at.z]);
    ctx.player.setYaw(stage.yaw);
    this.charger.reset(ctx.input);
    // On Easy the ring already waits beside the keeper, left and right in turn.
    const easy = this.level === 'easy';
    this.moved.b = easy ? (this.shootout.kicks.length % 4 ? -0.8 : 0.8) : 0;
    this.moved.h = easy ? -0.35 : 0;
    this.view(at, look);
    stage.cutTo(at, look);
  }

  private theirKick() {
    // You keep: stand on the line; their shooter steps up from the mark.
    const { stage, ctx, half } = this;
    this.ready();
    this.openFence();
    this.phase = 'their-aim';
    this.talk.spot(this.deciding(1), 1);
    this.strike = THEIRS;
    this.put(this.you, half - 0.35, 0, stage.yaw + Math.PI);
    this.you.stand(F.KEEPER_SET);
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

  /** Late in the shootout: can this kick end it? */
  private deciding(team: Team) {
    const { kicks } = this.shootout;
    return (
      kicks.length >= 8 &&
      [true, false].some(
        (scored) =>
          shootoutWinner({ kicks: [...kicks, { team, scored }] }) !== undefined,
      )
    );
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

  /** Where you aim now, or aimed when you let go: mouse and keys together. */
  private lookOf(yaw: number, pitch: number): Mark {
    const m = lookAt(yaw - this.stage.yaw, pitch, this.half - this.spot);
    m.b += this.moved.b;
    m.h += this.moved.h;
    if (this.level === 'easy') {
      // The mouse cannot aim beside the goal either.
      m.b = clamp(m.b, INSIDE - SIDE, SIDE - INSIDE);
      m.h = clamp(m.h, 0.15, FUTSAL_GOAL.height - INSIDE);
    }
    return m;
  }
  /** W A S D and the arrows move the ring; at the posts and the bar it stops. */
  private steerRing(dt: number) {
    const { player, input } = this.ctx;
    const { forward, right } = input.axes();
    if (!forward && !right) return;
    const m = this.lookOf(player.yaw(), player.pitch());
    const room = SIDE - INSIDE;
    if (right)
      this.moved.b += clamp(m.b + right * RING.across * dt, -room, room) - m.b;
    if (forward)
      this.moved.h +=
        clamp(m.h + forward * RING.up * dt, 0.15, FUTSAL_GOAL.height - INSIDE) -
        m.h;
  }
  /** On Easy no kick is too soft and none goes over the bar. */
  private strength(power: number) {
    return this.level === 'easy' ? clamp(power, 0.5, 0.75) : power;
  }

  /** The kicker runs up and hits the ball in `left` seconds. */
  private runUp(who: Athlete, dt: number, left: number) {
    const { ball } = this;
    const yaw = this.stage.yaw;
    const shoot = this.power > 0.6 ? F.SHOT_LACES : F.SHOT_PLACED;
    standFor(who, shoot, ball.x, ball.z, yaw, q);
    // As fast as it takes to be there in time.
    const d = Math.hypot(q.x - who.at.x, q.z - who.at.z);
    who.go(dt, q.x, q.z, clamp(d / Math.max(0.12, left - 0.06), 0.4, 6), 22);
    who.face(dt, yaw, 9);
    if (!who.busy && left <= shoot.contact) {
      who.playFor(shoot, Math.max(0.05, left));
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
          ? h < 0.8
            ? F.SAVE_LOW_R
            : F.SAVE_HIGH_R
          : h < 0.8
            ? F.SAVE_LOW_L
            : F.SAVE_HIGH_L;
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
    if (this.pause.holds(dt)) return this.draw(0);
    if (this.sets) {
      for (const who of this.stage.athletes) who.push(dt, 0, 0, 9);
      this.stage.update(dt, this.ball);
      return this.draw(dt);
    }
    const { ctx, stage, you, keeper, shooter, ball } = this;
    this.talk.update(dt);
    // At once: hud() comes ten times a second only, later than the voice.
    this.booth.write(this.screen);
    this.t += dt;
    const yours = this.phase === 'aim' || this.phase === 'flight';
    for (const who of stage.athletes) {
      who.look.set(ball.x, ball.y, ball.z);
      if (this.struck || who !== (yours ? you : shooter)) who.push(dt, 0, 0, 7);
    }

    if (this.phase === 'aim') {
      this.steerRing(dt);
      const shot = this.charger.fire(ctx.input, true, 0);
      if (shot) {
        // The view and the power of the moment you let go, whatever comes after.
        this.power = this.strength(shot.power);
        this.mark = shotAt(
          this.lookOf(shot.yaw, shot.pitch),
          this.power,
          ball.spec.radius,
        );
        this.air = airTime(this.power);
        this.dive = {
          at: keeperReacts(ctx.random) + HARD[this.level].late,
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
          this.air = shot.time * HARD[this.level].air;
          this.power = 0.65;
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
      if (this.decided) this.lastWords(since);
      else if (since > AFTER) this.record(yours ? 0 : 1);
    }
    if (this.done) return;
    stage.update(dt, this.ball);
    this.draw(dt);
  }
  private told = false;

  /** While you hold the button you come closer to the ball. */
  private stepUp(dt: number) {
    const { you, ball, stage } = this;
    standFor(you, F.SHOT_LACES, ball.x, ball.z, stage.yaw, q);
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
    const mine = this.phase === 'flight';
    const by = mine ? YOU : SHOOTER,
      other = mine ? KEEPER : { ...YOU, keeper: true };
    if (scored)
      this.tell({
        type: 'goal',
        team: by.team,
        by,
        own: false,
        metres: 6,
        score: [goalsOf(this.shootout, 0), goalsOf(this.shootout, 1)],
      });
    else if (/[Ss]aved/.test(this.pending.label))
      this.tell({ type: 'save', by: other, from: by, how: 'parry' });
    else
      this.tell({
        type: 'miss',
        by,
        way: /post/.test(this.pending.label)
          ? 'post'
          : /Over/.test(this.pending.label)
            ? 'over'
            : 'wide',
      });
    const sad = [F.HANDS_ON_HEAD, F.HANDS_ON_HIPS, F.WAVE_OFF];
    // Who still finishes his kick or his dive has no time for it.
    if (!kicker.busy || kicker.untilContact < -0.3)
      kicker.play(
        scored
          ? this.moves.pick('glad', [F.LEAP, F.KEEPER_FIST])
          : this.moves.pick('sad', sad),
      );
    if (!keeper.busy)
      keeper.play(scored ? this.moves.pick('sad', sad) : F.KEEPER_FIST);
    const yours = mine ? scored : !scored;
    this.stage.crowd?.react(yours ? 0 : 1, true);
    if (yours)
      this.stage.sound('applause', this.ball, {
        strength: 0.6 * this.booth.crowd,
      });
  }
  private tell(e: FutsalEvent) {
    this.onEvent?.(e);
    this.talk.penalty(e);
  }
  /** The result card waits until both have spoken. */
  private lastWords(since: number) {
    if (
      this.talk.busy &&
      since < AFTER + LAST_WORDS &&
      !(['primary', 'shoot', 'pass', 'jump'] as const).some((a) =>
        this.ctx.input.consume(a),
      )
    )
      return;
    this.done = this.decided;
    this.phase = 'over';
  }

  private record(team: Team) {
    this.shootout.kicks.push({ team, scored: Boolean(this.pending?.scored) });
    this.message = this.pending?.label ?? '';
    const { message } = this;
    const winner = shootoutWinner(this.shootout);
    if (winner !== undefined) {
      const you = goalsOf(this.shootout, 0),
        them = goalsOf(this.shootout, 1);
      this.decided = {
        summary:
          winner === 0
            ? `You won the shootout ${you}–${them}`
            : `You lost the shootout ${you}–${them}`,
        score: { you, them },
      };
      this.stage.sound('whistle-long', this.ball, { strength: 0.7 });
      this.talk.end([you, them], false);
      return;
    }
    this.stage.sound('whistle', this.ball, { strength: 0.5 });
    if (nextKicker(this.shootout) === 0) {
      this.yourKick();
      this.message = message;
    } else this.theirKick();
  }

  private draw(dt: number) {
    const { stage, ball, shown, screen } = this;
    const { y } = stage.court;
    const { value } = this.charger;
    screen.bar(
      value > 0
        ? {
            fair: [0.25, 0.9],
            // Softer than this he has it on the other levels.
            green: this.level === 'easy' ? [0.5, 0.78] : [0.6, 0.8],
            over: this.level === 'easy' ? 1 : 0.95,
            needle: value,
          }
        : undefined,
    );
    stage.show(shown, ball);
    this.showRing();
    stage.spots.put(0, ball.x, y, ball.z, 0.12, ball.y - y, 0.5);
    for (let i = 0; i < 3; i += 1) {
      const m = stage.athletes[i]!.at;
      stage.spots.put(i + 1, m.x, y, m.z, 0.34, 0, 0.32);
    }
    if (this.sets) {
      const { at: me, yaw } = this.you;
      const s = -Math.sin(yaw),
        c = -Math.cos(yaw);
      // The menu covers the left half: you stand right of the middle.
      at.set(me.x + s * 3.9 - c * 0.72, y + 1.2, me.z + c * 3.9 + s * 0.72);
      look.set(me.x - c * 0.72, y + 0.86, me.z + s * 0.72);
      this.ring.visible = false;
      stage.cutTo(at, look);
      stage.film(1, at, look, 38);
      return;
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
            charger.value > 0 ? this.strength(charger.value) : 0,
            ball.spec.radius,
          );
    this.stage.p(this.half, m.b, m.h, ring.position);
    // Red: it would miss the goal.
    this.ringLook.color.set(
      onGoal(m, ball.spec.radius) ? '#ffcf3f' : '#ff6a5a',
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
      stage.p(spot + 3.2, 0, 0.2, to);
    }
  }

  hud(): MiniGameHud {
    const you = goalsOf(this.shootout, 0),
      them = goalsOf(this.shootout, 1);
    const kicks = this.shootout.kicks.length - (this.decided ? 1 : 0);
    const round = Math.floor(kicks / 2) + 1;
    this.booth.write(this.screen);
    const score = `You ${you} – ${them} Them`;
    const paused = this.pause.hud(score, 'The shootout waits for you.');
    if (paused) return paused;
    if (this.sets)
      return {
        own: true,
        score,
        status: 'Before the shootout',
        help: 'Arrow keys and Enter work too',
        setup: {
          title: 'Penalties',
          lead: 'Five kicks each. You shoot, and you keep the goal for theirs.',
          rows: [
            {
              id: 'level',
              label: 'Level',
              options: ['Easy', 'Normal', 'Hard'],
              at: LEVELS.indexOf(this.level),
            },
            ...this.booth.rows(),
          ],
          go: 'Begin',
          foes: {
            title: 'The others',
            names: [FOES[0]!, FOES[2]!].map((p) => [p.name, p.note] as const),
          },
        },
      };
    const dives = this.phase === 'their-aim' || this.phase === 'their-flight';
    const { screen, pending } = this;
    screen.duel({
      us: { name: 'You', score: you, on: !dives, note: dives ? 'keeper' : '' },
      them: {
        name: 'Others',
        score: them,
        on: dives,
        note: dives ? 'Usman' : '',
      },
      middle: [`Kick ${round}`, round > 5 ? 'Sudden death' : 'of 5'],
      marks: this.shootout.kicks
        .slice(-8)
        .map((k) => (k.scored ? (k.team ? 'them' : 'us') : 'miss')),
      colors: TEAM_COLORS,
    });
    if (pending && this.told) {
      const { scored, label } = pending;
      if (scored)
        screen.big(
          'GOAL',
          dives ? 'Usman' : 'You scored!',
          'plain',
          dives ? 'is-them' : 'is-us',
        );
      else screen.big(label, '', dives ? 'good' : 'bad');
      screen.word('');
    } else {
      screen.big('');
      // Told once for each task: then the feet and the ball need the room.
      screen.word(
        round > 1 ? '' : dives ? 'Dive when you see the ball go' : AIMING,
      );
    }
    screen.side(true);
    screen.keys(pending ? [] : dives ? DIVING : YOURS);
    return {
      own: true,
      score,
      status: `Kick ${round}${round > 5 ? ' (sudden death)' : ''} · ${this.message}`,
      help: dives
        ? 'A / D or arrows: dive when you see the ball go. Too early and he shoots the other way · Esc: pause'
        : 'WASD, arrows or the mouse move the ring: the ball goes there · Hold K or left mouse for power and let go in the green to shoot · Esc: pause',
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
    this.talk.silence();
    this.booth.leave();
    this.screen.dispose();
    this.ringLook.dispose();
    this.stage.dispose();
  }
}
