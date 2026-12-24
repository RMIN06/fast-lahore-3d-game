import { Vector3 } from 'three';
import type { Object3D } from 'three';
import type {
  MiniGameContext,
  MiniGameDef,
  MiniGameHud,
  MiniGameResult,
  Session,
  Vec3,
} from '../types';
import type { Athlete, Stance } from '../sports/athlete';
import { CRICKET, cricketCourt, toEdge } from '../sports/courts';
import { BALLS, Flight, STEP, meetPlane, solveLaunch } from '../sports/flight';
import type { BallSpec, Meeting } from '../sports/flight';
import { Debris, Path, carry, catchFor, standFor } from '../sports/keeping';
import {
  BAT_DRIVE,
  BAT_LOFT,
  BAT_READY,
  BOWL,
  CATCH,
  CHEER,
  CROUCH,
  DISMAY,
  EASY,
  FIELD_READY,
  PICK_UP,
  SIGNAL_FOUR,
  SIGNAL_OUT,
  SIGNAL_SIX,
  THROW,
} from '../sports/motion';
import { Stage, clamp } from '../sports/stage';
import type { Streak } from '../sports/effects';
import {
  battingOutcome,
  inningsOver,
  inningsSummary,
  newInnings,
  overs,
  play,
} from './rules';
import type { Innings, Outcome } from './rules';

// Cricket on the cricket ground: you bat, a student bowls two overs. Swing with
// the left mouse as the ball reaches you; timing decides the shot (rules.ts).
// The ball is really bowled, bounces off the pitch and is hit into the field:
// what the rules decide is played out by where the ball is sent.

/** Seconds from the release to the ideal moment of the click. */
const FLIGHT = 0.8;
/** The bat needs this long from the click to the ball. */
const SWING = 0.14;
const CONTACT = FLIGHT + SWING;
/** Run-up until the ball leaves the hand. */
const RUNUP = 2.15;
const SPEED = 5.4;
const CLAY = 0xb8a079;

/** The outfield takes more out of the ball than the hard pitch. */
const GRASS: BallSpec = {
  ...BALLS.cricket,
  bounce: 0.34,
  grip: 0.5,
  roll: 2.1,
};

/** Running between the wickets with the bat in one hand. */
const RUN_WITH_BAT: Stance = {
  width: 0.12,
  stagger: 0.03,
  tracks: {
    handR: [[0, 0.3, 0.98, -0.24]],
    elbowR: [[0, 0.5, -0.6, 0.8]],
    dir: [[0, 0.12, 0.5, -0.86]],
    face: [[0, 1, 0, 0.1]],
    reach: [[0, 0, 1]],
    curl: [[0, 0.4, 0.95]],
    spine: [[0, 0.12, 0, 0]],
  },
};

/** Bowler's speed along the run-up at time t. */
function bowlerSpeed(t: number) {
  const gather = RUNUP - BOWL.contact;
  if (t < gather) return SPEED * Math.min(1, (t / 0.75) ** 0.8);
  if (t < RUNUP)
    return SPEED + (2.0 - SPEED) * Math.min(1, (t - gather) / 0.42);
  return (
    Math.max(0, 2.6 * (1 - (t - RUNUP - 0.35) / 1.1)) *
    (t < RUNUP + 0.35 ? 0.75 : 1)
  );
}
const RUN = (() => {
  let d = 0;
  for (let t = 0; t < RUNUP; t += 0.005) d += bowlerSpeed(t + 0.0025) * 0.005;
  return d;
})();

type Phase = 'runup' | 'delivery' | 'result';
type Kind = 'miss' | 'bowled' | 'ground' | 'six' | 'skied' | 'nick';

const p = new Vector3(),
  q = new Vector3(),
  at = new Vector3(),
  look = new Vector3();
const meeting: Meeting = { time: 0, x: 0, y: 0, z: 0 };
const target: Vec3 = [0, 0, 0];
const v: Vec3 = [0, 0, 0];

/** A ball that a friend bowls: its luck, where it bounces (m before the bat, m across). */
export interface Delivery {
  luck: number;
  length: number;
  line: number;
}
type BattingContext = MiniGameContext & {
  /** Undefined: the bowler waits at the start of his run-up. */
  delivery?: () => Delivery | undefined;
};

export class Batting implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  readonly stage: Stage;
  readonly ball = new Flight(BALLS.cricket);
  private readonly shown: Object3D;
  private readonly streak: Streak;
  readonly innings: Innings = newInnings();
  private readonly you: Athlete;
  private readonly bowler: Athlete;
  private readonly keeper: Athlete;
  private readonly partner: Athlete;
  private readonly umpire: Athlete;
  /** Everybody who can field: the outfield, the bowler, the keeper. */
  private readonly field: Athlete[] = [];
  private readonly homes: Vector3[] = [];
  private readonly goals: Vector3[] = [];
  private readonly path = new Path(this.ball);
  private readonly wickets: Debris[] = [];
  phase: Phase = 'runup';
  t = 0;
  /** Luck of this ball, used once by the rules. */
  private luck = 0;
  private swingAt: number | undefined;
  private hitAt = Infinity;
  private outcome: Outcome | undefined;
  private last: Outcome | undefined;
  private kind: Kind = 'miss';
  private bounced = false;
  private straight = false;
  private passed = false;
  private wait = 2;
  /** Who has the ball, and in both hands? */
  private holder: { who: Athlete; both: boolean } | undefined;
  private chaser = -1;
  private catching = false;
  private thrown = false;
  private crossed = false;
  private runs = 0;
  private leg = 0;
  private done: MiniGameResult | undefined;
  /** Stumps to the middle of the pitch, and the two creases. */
  private readonly half: number;
  private readonly crease: number;
  /** Where the bat meets the ball. */
  private readonly meetA: number;

  constructor(readonly ctx: BattingContext) {
    const stage = (this.stage = new Stage(ctx, cricketCourt(ctx.venue), 9));
    const { shop, court } = stage;
    stage.hidePlayer();
    this.half = court.length / 2;
    this.crease = this.half - CRICKET.crease.popping;
    this.meetA = this.crease - 0.16;
    this.ball.floor = court.y;
    this.ball.onGround = (speed) => this.onGround(speed);

    // The still stumps of the campus, and the concrete block that stands for
    // the other wicket (art/south.py), make room for ones that can fly.
    stage.cut(
      'south',
      ['cream', 'cement'],
      [-1, 1].map((e) =>
        stage.box(e * this.half, 0, court.y + 0.4, [0.24, 0.5, 0.24]),
      ),
      'cricket',
    );
    for (const end of [-1, 1]) {
      const w = shop.wicket(CRICKET.drawn.stumpGap);
      stage.p(end * this.half, 0, 0, w.group.position);
      w.group.rotation.y = Math.atan2(-court.u[1], court.u[0]);
      stage.root.add(w.group);
      const d = new Debris();
      w.stumps.forEach((s) => d.add(s, 0.02));
      w.bails.forEach((b) => d.add(b, 0.01));
      this.wickets.push(d);
    }
    this.shown = shop.ball('cricket');
    stage.root.add(this.shown);
    this.streak = stage.streak(BALLS.cricket.radius, 0xffe9e0);
    this.streak.strength = 0.32;

    this.you = stage.athlete(
      'cricket-you',
      stage.avatar.outfitColor,
      BAT_READY,
      'you',
    );
    this.you.holdThing(shop.bat(0x8c2a22));
    this.pads(this.you);
    this.you.wear(
      shop.helmet(0.104, 0x16324f),
      'head',
      undefined,
      new Vector3(0, 0.062, -0.002),
    );
    this.partner = stage.athlete('cricket-partner', '#5f86a8', RUN_WITH_BAT);
    this.partner.wear(
      shop.helmet(0.104, 0x16324f),
      'head',
      undefined,
      new Vector3(0, 0.062, -0.002),
    );
    this.partner.holdThing(shop.bat(0x2a4a7a));
    this.pads(this.partner);
    const whites = '#e8e6dc';
    this.bowler = stage.athlete('cricket-bowler', whites, EASY);
    this.keeper = stage.athlete('cricket-keeper', whites, CROUCH);
    this.pads(this.keeper, true);
    this.umpire = stage.athlete('cricket-umpire', '#2b3138', EASY);
    CRICKET.fielders.list.forEach((f, i) => {
      // The first of the list is the keeper.
      const who =
        i === 0
          ? this.keeper
          : stage.athlete(`cricket-field-${i}`, whites, FIELD_READY);
      const home = stage.p(this.half - f[0]!, -f[1]!);
      this.field.push(who);
      this.homes.push(home);
      this.goals.push(home.clone());
    });
    this.field.push(this.bowler);
    this.homes.push(stage.p(-this.half - 0.4 + 2, -1.2));
    this.goals.push(this.homes.at(-1)!.clone());
    this.nextBall();
  }

  private pads(who: Athlete, keeps = false) {
    const { shop } = this.stage;
    for (const [s, k] of [
      ['l', -1],
      ['r', 1],
    ] as const) {
      who.wear(shop.pad(0.43, k), `calf_${s}`, `foot_${s}`);
      who.wear(
        keeps ? shop.keeperGlove(k) : shop.glove(k),
        `hand_${s}`,
        `middle_01_${s}`,
      );
    }
  }

  private nextBall() {
    const { stage, half, crease } = this;
    const away = stage.yaw,
      home = stage.yaw + Math.PI;
    const put = (
      who: Athlete,
      a: number,
      b: number,
      yaw: number,
      stance: Stance,
    ) => {
      stage.p(a, b, 0, p);
      who.stand(stance);
      who.place(p.x, stage.court.y, p.z, yaw);
    };
    this.phase = 'runup';
    this.t = 0;
    this.luck = this.ctx.random();
    this.swingAt = undefined;
    this.hitAt = Infinity;
    this.outcome = undefined;
    this.bounced =
      this.passed =
      this.straight =
      this.catching =
      this.thrown =
      this.crossed =
        false;
    this.chaser = -1;
    this.runs = this.leg = 0;
    this.ball.spec = BALLS.cricket;
    this.wickets.forEach((w) => w.reset());
    // Side-on: the bat's side (−x of the body) towards the bowler.
    put(this.you, crease - 0.02, 0.36, stage.yaw + Math.PI / 2, BAT_READY);
    put(this.partner, -crease - 0.15, 1.5, away, RUN_WITH_BAT);
    put(this.umpire, -half - 1.7, 0.75, away, EASY);
    put(this.bowler, -half + 0.5 - RUN, -0.78, away, EASY);
    for (let i = 0; i + 1 < this.field.length; i += 1) {
      const h = this.homes[i]!;
      const a = stage.a(h.x, h.z),
        b = stage.b(h.x, h.z);
      put(
        this.field[i]!,
        a,
        b,
        i === 0 ? home : stage.yawTo(a, b, crease, 0),
        i === 0 ? CROUCH : FIELD_READY,
      );
      this.goals[i]!.copy(h);
    }
    this.goals.at(-1)!.copy(this.homes.at(-1)!);
    this.holder = { who: this.bowler, both: false };
    this.streak.clear();
    stage.p(crease, 0.35, 0, p);
    this.ctx.player.teleport([p.x, stage.court.y, p.z]);
    this.ctx.player.setYaw(home);
    this.ctx.input.consume('primary');
    this.view(at, look);
    stage.cutTo(at, look);
  }

  /** The batting camera: behind the striker, a little to the leg side. */
  private view(from: Vector3, to: Vector3) {
    this.stage.p(this.half + 5.3, 0.78, 2.55, from);
    this.stage.p(this.half - 9, -0.1, 0.72, to);
  }

  // --------------------------------------------------------------- delivery

  private release() {
    const { stage, ball } = this;
    const given = this.ctx.delivery?.();
    const luck = (this.luck = given?.luck ?? this.luck);
    this.phase = 'delivery';
    this.t = 0;
    this.holder = undefined;
    // A good length: it bounces four and a half to six metres before the bat.
    this.straight = luck < 0.35;
    const length = given?.length ?? 4.6 + this.ctx.random() * 1.5;
    const line = given?.line ?? -0.2;
    stage.p(this.meetA - length, line, BALLS.cricket.radius, p).toArray(target);
    stage.p(this.meetA, 0, 0, q);
    const { u } = stage.court;
    // Pace so that it reaches the bat exactly when the rules say.
    let time =
      CONTACT *
      ((this.meetA - length + this.crease) / (this.meetA + this.crease)) *
      0.96;
    for (let i = 0; i < 5; i += 1) {
      solveLaunch(ball, target, time, v);
      plan.spec = ball.spec;
      plan.copy(ball).launch(...v, ...this.seam());
      const m = meetPlane(plan, q.x, q.z, u[0], u[1], meeting, 2);
      if (!m || Math.abs(m.time - CONTACT) < 0.002) break;
      time *= CONTACT / m.time;
    }
    ball.launch(...v, ...this.seam());
    stage.sound('swing', this.bowler.at, { strength: 0.3 });
  }
  /** Backspin of a seam bowler. */
  private seam(): Vec3 {
    const { u } = this.stage.court;
    return [-u[1] * 60, 0, u[0] * 60];
  }

  private onGround(speed: number) {
    const { stage, ball } = this;
    if (speed < 0.5) return;
    const onPitch =
      Math.abs(stage.b(ball.x, ball.z)) < 1.4 &&
      Math.abs(stage.a(ball.x, ball.z)) < this.half + 1;
    stage.sound('ball-bounce', ball, {
      ball: 'cricket',
      surface: onPitch ? 'clay' : 'grass',
      strength: Math.min(1, speed / 9),
    });
    if (onPitch)
      stage.dust.puff(
        ball.x,
        stage.court.y,
        ball.z,
        Math.min(0.8, speed / 9),
        CLAY,
        ball.vx * 0.12,
        ball.vz * 0.12,
        this.ctx.random,
      );
    else if (speed > 2.5)
      stage.dust.crumbs(
        ball.x,
        stage.court.y,
        ball.z,
        0.35,
        0x6f7a3c,
        this.ctx.random,
      );
    if (this.phase !== 'delivery' || this.bounced) return;
    this.bounced = true;
    // Off the seam: on to the stumps or past the off stump.
    if (
      this.swingAt !== undefined &&
      this.swingAt - FLIGHT < -0.28 &&
      this.luck < 0.5
    )
      this.straight = true;
    const a = stage.a(ball.x, ball.z),
      b = stage.b(ball.x, ball.z);
    const { u, v: across } = stage.court;
    const along = ball.vx * u[0] + ball.vz * u[1];
    const time = (this.half - a) / along;
    const side = ((this.straight ? -0.02 : -0.34) - b) / time;
    ball.vx = u[0] * along + across[0] * side;
    ball.vz = u[1] * along + across[1] * side;
    // Knee to thigh high at the bat.
    const high = 0.44 + this.luck * 0.2;
    ball.vy = (high + 0.5 * 9.81 * time * time) / time;
  }

  private swing() {
    const { you } = this;
    this.swingAt = this.t;
    const error = this.t - FLIGHT;
    this.stage.sound('swing', you.at, { strength: 0.6 });
    if (this.passed) {
      you.playFor(BAT_DRIVE, 0.12);
      return;
    }
    const o = (this.outcome = battingOutcome(error, () => this.luck));
    let motion = BAT_DRIVE;
    if (o.out === 'bowled' || o.label === 'Swing and a miss')
      this.kind = o.out ? 'bowled' : 'miss';
    else if (o.out === 'caught') this.kind = error < 0 ? 'skied' : 'nick';
    else if (o.runs === 6) this.kind = 'six';
    else this.kind = 'ground';
    if (this.kind === 'six' || this.kind === 'skied') motion = BAT_LOFT;
    if (this.kind === 'miss' || this.kind === 'bowled') {
      // Too early or too late: the bat goes through where the ball is not.
      you.playFor(motion, 0.15);
      return;
    }
    // A late one is met just in front of the stumps.
    const { u } = this.stage.court,
      { ball } = this;
    const gone =
      (this.half - 0.06 - this.stage.a(ball.x, ball.z)) /
      Math.max(1, ball.vx * u[0] + ball.vz * u[1]);
    this.hitAt = Math.max(
      CONTACT,
      this.t + Math.min(0.035, Math.max(0.004, gone)),
    );
    you.playFor(motion, this.hitAt - this.t);
    you.aiming = true;
  }

  // ------------------------------------------------------------------- shot

  /** Launch along the ground so that the ball still does `left` m/s after `reach` m. */
  private along(angle: number, reach: number, left: number, up: number) {
    const { stage, ball } = this;
    const { u, v: w } = stage.court;
    const da = -Math.cos(angle),
      db = Math.sin(angle);
    const dx = u[0] * da + w[0] * db,
      dz = u[1] * da + w[1] * db;
    let low = 3,
      high = 42;
    plan.spec = GRASS;
    for (let i = 0; i < 12; i += 1) {
      const s = (low + high) / 2;
      plan
        .copy(ball)
        .launch(dx * s * Math.cos(up), s * Math.sin(up), dz * s * Math.cos(up));
      let d = 0;
      for (let n = 0; n < 900 && d < reach; n += 1) {
        plan.step(1 / 120);
        d = Math.hypot(plan.x - ball.x, plan.z - ball.z);
        if (plan.rolling && plan.speed < 0.05) break;
      }
      if (d >= reach && plan.speed >= left) high = s;
      else low = s;
    }
    const s = high;
    ball.launch(
      dx * s * Math.cos(up),
      s * Math.sin(up),
      dz * s * Math.cos(up),
      dz * 40,
      0,
      -dx * 40,
    );
  }

  /** Free of fielders: the best of a few directions. */
  private gap(from: number, to: number, gap: boolean) {
    const { stage, ball, ctx } = this;
    const a0 = stage.a(ball.x, ball.z),
      b0 = stage.b(ball.x, ball.z);
    let best = from,
      score = -Infinity;
    for (let i = 0; i < 6; i += 1) {
      const angle = from + (to - from) * ctx.random();
      let near = 9;
      for (let k = 1; k < this.field.length; k += 1) {
        const h = this.homes[k]!;
        const d =
          Math.atan2(stage.b(h.x, h.z) - b0, a0 - stage.a(h.x, h.z)) - angle;
        near = Math.min(near, Math.abs(Math.atan2(Math.sin(d), Math.cos(d))));
      }
      const s = gap ? near : -near;
      if (s > score) {
        score = s;
        best = angle;
      }
    }
    return best;
  }

  private hit() {
    const { stage, ball, ctx, you } = this;
    const o = this.outcome!;
    const error = this.swingAt! - FLIGHT;
    const e = Math.abs(error);
    this.hitAt = Infinity;
    you.aim.set(ball.x, ball.y, ball.z);
    const where = { x: ball.x, y: ball.y, z: ball.z };
    if (this.kind === 'nick' || (this.kind === 'ground' && e > 0.18))
      stage.sound('cricket-edge', where, { strength: 0.8 });
    else
      stage.sound('cricket-bat', where, {
        strength: clamp(1 - e * 2.4, 0.35, 1),
      });
    ball.spec = GRASS;
    // Early goes to the leg side, late behind point.
    const lean = clamp(-error / 0.18, -1, 1);
    if (this.kind === 'six') {
      const angle = this.gap(-0.75 + lean * 0.4, 0.75 + lean * 0.4, true);
      const d = this.edge(angle) + 5 + ctx.random() * 7;
      this.to(angle, d, 0, clamp(1.1 + d / 26, 2, 3));
    } else if (this.kind === 'skied') {
      // Up in the air to somebody in the field.
      const k = 1 + Math.floor(ctx.random() * (this.field.length - 2));
      const h = this.homes[k]!;
      const a = stage.a(h.x, h.z) + (ctx.random() - 0.2) * 3,
        b = stage.b(h.x, h.z) + (ctx.random() - 0.5) * 4;
      stage.p(a, b, 1.5, p).toArray(target);
      solveLaunch(ball, target, 2.25, v);
      ball.launch(...v, 20, 0, 10);
      this.chaser = k;
      this.catching = true;
      this.goals[k]!.copy(p);
      this.due = 2.25;
    } else if (this.kind === 'nick') {
      // A touch: hardly turned, straight into the gloves.
      const w = this.homes[0]!;
      stage
        .p(stage.a(w.x, w.z) - 0.45, stage.b(w.x, w.z) - 0.25, 0.8, p)
        .toArray(target);
      this.due = clamp(
        p.distanceTo(q.set(ball.x, ball.y, ball.z)) / 13,
        0.18,
        0.4,
      );
      solveLaunch(ball, target, this.due, v);
      ball.launch(...v);
      this.toKeeper();
    } else if (o.runs === 4) {
      const angle = this.gap(-0.9 + lean * 0.7, 0.9 + lean * 0.7, true);
      this.along(angle, this.edge(angle), 3.2, 0.09 + ctx.random() * 0.09);
    } else if (o.runs > 0) {
      const angle = this.gap(-1 + lean * 0.9, 1 + lean * 0.9, true);
      const d = this.edge(angle);
      this.along(
        angle,
        d * (o.runs === 2 ? 0.86 : 0.66),
        0.4,
        0.06 + ctx.random() * 0.12,
      );
    } else {
      const angle = this.gap(-0.7 + lean * 0.5, 0.7 + lean * 0.5, false);
      this.along(angle, 9 + ctx.random() * 6, 0.4, 0.05);
    }
    this.runs = this.kind === 'ground' && o.runs < 4 ? o.runs : 0;
    this.path.plan(ball);
    if (this.kind === 'ground' || this.kind === 'six') this.send();
    this.score(o);
  }
  private due = 0;

  /** Metres to the edge of the field, seen from the bat. */
  private edge(angle: number) {
    const { stage, ball } = this;
    return toEdge(
      stage.court,
      stage.a(ball.x, ball.z),
      stage.b(ball.x, ball.z),
      -Math.cos(angle),
      Math.sin(angle),
    );
  }
  private to(angle: number, d: number, h: number, time: number) {
    const { stage, ball } = this;
    stage
      .p(
        stage.a(ball.x, ball.z) - Math.cos(angle) * d,
        stage.b(ball.x, ball.z) + Math.sin(angle) * d,
        h,
        p,
      )
      .toArray(target);
    solveLaunch(ball, target, time, v);
    ball.launch(...v, 30, 0, 15);
  }

  /** Whoever gets there first goes for the ball. */
  private send() {
    let best = Infinity;
    for (let k = 1; k < this.field.length; k += 1) {
      const f = this.field[k]!;
      const i = this.path.meet(
        f.at.x,
        f.at.z,
        k === this.field.length - 1 ? 4.6 : 6.2,
        1.1,
        0.3,
      );
      if (i < best) {
        best = i;
        this.chaser = k;
      }
    }
    this.goals[this.chaser]!.fromArray(this.path.at, best * 3);
    this.due = best * this.path.gap;
  }

  private toKeeper() {
    this.chaser = 0;
    this.catching = true;
  }

  private score(o: Outcome) {
    play(this.innings, o);
    this.last = o;
    this.phase = 'result';
    this.t = 0;
    this.wait =
      o.out === 'caught'
        ? this.kind === 'nick'
          ? 2.6
          : 3.9
        : o.out
          ? 2.6
          : o.runs === 6
            ? 3.6
            : o.runs === 4
              ? 3.2
              : o.runs === 2
                ? 5.4
                : o.runs === 1
                  ? 3.3
                  : 2;
  }

  private bowl() {
    // The ball is at the stumps: which one goes?
    const { stage, ball, ctx } = this;
    const b = stage.b(ball.x, ball.z);
    const w = this.wickets[1]!;
    const gap = CRICKET.drawn.stumpGap;
    const k = clamp(Math.round(b / gap), -1, 1) + 1;
    const r = ctx.random;
    // Stump space: x is +u, z is +v.
    w.knock(k, 4.6, 1.6, (r() - 0.5) * 1.2, 0, (r() - 0.5) * 6, -9 - r() * 4);
    if (k !== 1) w.knock(1, 0.7, 0.2, 0, 0, 0, -1.5);
    else w.knock(r() < 0.5 ? 0 : 2, 0.9, 0.3, (r() - 0.5) * 0.6, 0, 0, -1.8);
    w.knock(3, 2.2 + r(), 3.4 + r(), -0.6 - r(), 14 * r(), 9, 11);
    w.knock(4, 2.8 + r(), 2.9 + r(), 0.5 + r(), 9, 12 * r(), 13);
    stage.sound('cricket-stumps', ball, { strength: 0.9 });
    ball.vx *= 0.36;
    ball.vz *= 0.36;
    ball.vy = 1.4;
    ball.spec = GRASS;
  }

  private step() {
    const { stage, ball } = this;
    this.t += STEP;
    if (this.holder) return;
    ball.step(STEP);
    const a = stage.a(ball.x, ball.z);
    if (this.phase === 'delivery') {
      if (this.t >= this.hitAt) {
        this.hit();
        return;
      }
      if (!this.passed && a > this.half - 0.03) {
        this.passed = true;
        const hits = this.outcome
          ? this.outcome.out === 'bowled'
          : this.straight;
        if (hits) {
          this.outcome ??= battingOutcome(undefined, () => this.luck);
          this.kind = 'bowled';
          this.bowl();
          this.score(this.outcome);
        } else {
          this.kind = 'miss';
          this.toKeeper();
          this.gather();
        }
      }
    } else if (this.phase === 'result') {
      if (this.kind === 'ground' && !this.catching && !this.thrown) {
        // The rope stops what runs over it.
        const hit = ball.hitFence(stage.court.edge, 0.6, 0.15);
        if (hit > 0 && !this.crossed) this.over();
      } else if (this.kind === 'six' && !this.crossed && this.outside())
        this.over();
    }
  }
  private outside() {
    const { court } = this.stage;
    const a = this.stage.a(this.ball.x, this.ball.z),
      b = this.stage.b(this.ball.x, this.ball.z);
    const d = Math.hypot(a - this.meetA, b) || 1;
    return d > toEdge(court, this.meetA, 0, (a - this.meetA) / d, b / d);
  }
  /** Over the boundary. */
  private over() {
    const { stage } = this;
    this.crossed = true;
    if (!this.last || this.last.runs < 4) return;
    stage.sound('applause', this.you.at, {
      strength: this.last.runs === 6 ? 0.9 : 0.6,
    });
    this.umpire.play(this.last.runs === 6 ? SIGNAL_SIX : SIGNAL_FOUR);
    this.partner.play(CHEER);
  }

  /** The keeper takes what goes past the bat. */
  private gather() {
    const { stage, ball, keeper } = this;
    const { u } = stage.court;
    stage.p(stage.a(keeper.at.x, keeper.at.z) - 0.42, 0, 0, q);
    const m = meetPlane(ball, q.x, q.z, u[0], u[1], meeting, 2);
    this.due = this.t + (m?.time ?? 0.3);
  }

  // ----------------------------------------------------------------- people

  private people(dt: number) {
    const { stage, ball, you, bowler, keeper, partner, umpire } = this;
    const { u, v: w } = stage.court;
    const away = stage.yaw;
    const eye = this.holder?.who.at ?? ball;
    const height = this.holder ? stage.court.y + 1.3 : ball.y;
    for (const who of stage.athletes) who.look.set(eye.x, height, eye.z);

    // The bowler runs in, gathers, bowls and follows through.
    if (
      this.phase === 'runup' ||
      (this.kind !== 'ground' && !this.last) ||
      this.phase === 'delivery'
    ) {
      const t = this.phase === 'runup' ? this.t : RUNUP + this.t;
      const s = bowlerSpeed(t);
      const off = t > RUNUP + 0.3 ? -0.5 * Math.min(1, s) : 0;
      bowler.push(dt, u[0] * s + w[0] * off, u[1] * s + w[1] * off, 60);
      bowler.face(dt, away);
      if (this.phase === 'runup') {
        stage.p(this.crease, 0, 1, bowler.look);
        if (!bowler.busy && t >= RUNUP - BOWL.contact)
          bowler.play(BOWL, t - (RUNUP - BOWL.contact));
      }
      if (bowler.footfall > 1.4 && t > 0.8)
        stage.dust.puff(
          bowler.at.x,
          stage.court.y,
          bowler.at.z,
          0.16,
          CLAY,
          0,
          0,
          this.ctx.random,
        );
    }

    if (this.phase !== 'result') {
      // Backlift as the bowler lets go; the partner backs up.
      if (
        this.phase === 'delivery' &&
        !you.busy &&
        this.swingAt === undefined &&
        this.t > 0.2 &&
        !this.passed
      )
        you.windUp(BAT_DRIVE, 0.15);
      if (this.passed) you.relax();
      if (this.phase === 'delivery') {
        stage.p(-this.crease + 0.7, 1.5, 0, p);
        partner.go(dt, p.x, p.z, 1.8);
        if (this.t > 0.5) keeper.stand(FIELD_READY);
      }
      you.push(dt, 0, 0);
      if (you.aiming && this.hitAt < Infinity) {
        const left = this.hitAt - this.t;
        you.aim.set(
          ball.x + ball.vx * left,
          Math.max(
            stage.court.y + 0.1,
            ball.y + ball.vy * left - 4.9 * left * left,
          ),
          ball.z + ball.vz * left,
        );
      }
    } else this.running(dt);

    for (let k = 0; k < this.field.length; k += 1) this.fielder(dt, k);
    if (umpire.busy) return;
    umpire.push(dt, 0, 0);
  }

  /** You and your partner run, or stay in. */
  private running(dt: number) {
    const { stage, you, partner, runs } = this;
    if (!runs) {
      you.push(dt, 0, 0);
      partner.push(dt, 0, 0);
      return;
    }
    if (this.t < 0.45) return;
    if (this.leg === 0) {
      this.leg = 1;
      you.stand(RUN_WITH_BAT);
      you.steps.reset(you.at.x, you.at.z, you.yaw, 0.12, 0.03);
    }
    const goal = (who: Athlete, first: number, b: number) => {
      // The first run goes to the other end, the second comes back.
      const to = this.leg % 2 === 1 ? first : -first;
      stage.p(this.leg > runs ? -to : to, b, 0, p);
      const left = who.go(dt, p.x, p.z, 7.2, 11);
      if (left > 0.5)
        who.face(dt, Math.atan2(-(p.x - who.at.x), -(p.z - who.at.z)), 11);
      return left;
    };
    const left = goal(you, -this.crease - 0.1, 0.95);
    goal(partner, this.crease + 0.1, 1.75);
    if (left < 0.35 && this.leg <= runs) this.leg += this.leg < runs ? 1 : 0;
  }

  private fielder(dt: number, k: number) {
    const { stage, ball } = this;
    const who = this.field[k]!,
      goal = this.goals[k]!;
    const isBowler = k === this.field.length - 1;
    if (isBowler && this.phase !== 'result') return;
    const facing = Math.atan2(-(ball.x - who.at.x), -(ball.z - who.at.z));
    if (this.holder?.who === who) {
      who.push(dt, 0, 0, 9);
      if (this.last?.out) return;
      if (!this.thrown && !who.busy && this.phase === 'result' && k !== 0) {
        // Back to the keeper's end.
        who.play(THROW);
      }
      stage.p(this.half, 0, 1, p);
      who.face(dt, Math.atan2(-(p.x - who.at.x), -(p.z - who.at.z)), 8);
      if (who.motion === THROW && who.untilContact <= 0) this.throwIn(who);
      return;
    }
    if (k === this.chaser && !this.holder) {
      const left = this.due - this.t;
      if (this.catching) {
        const height =
          k === 0
            ? clamp(
                ball.y + ball.vy * left - 4.9 * left * left - stage.court.y,
                0.15,
                1.6,
              )
            : 1.5;
        const motion = k === 0 ? catchFor(height) : CATCH;
        const yaw = k === 0 ? stage.yaw + Math.PI : facing;
        p.set(ball.x + ball.vx * left, 0, ball.z + ball.vz * left);
        if (k !== 0)
          p.fromArray(
            this.path.at,
            Math.min(59, Math.round(this.due / this.path.gap)) * 3,
          );
        standFor(who, motion, p.x, p.z, yaw, q);
        if (k === 0) q.lerp(who.at, 0.35);
        who.go(dt, q.x, q.z, 6);
        who.face(dt, yaw);
        if (!who.busy && left < motion.contact)
          who.playFor(motion, Math.max(0.05, left));
        who.aiming = true;
        who.aim.set(
          ball.x + ball.vx * left,
          ball.y + ball.vy * left - 4.9 * left * left,
          ball.z + ball.vz * left,
        );
        if (left <= 0) this.taken(who, true);
        return;
      }
      const near = Math.hypot(ball.x - who.at.x, ball.z - who.at.z);
      if (this.last && this.last.runs >= 4) {
        // Runs to cut it off, too late.
        who.go(dt, goal.x, goal.z, this.crossed ? 2 : 6.4);
      } else {
        const still = ball.rolling && ball.speed < 1.5;
        who.go(
          dt,
          still ? ball.x : goal.x,
          still ? ball.z : goal.z,
          near < 1.4 ? 3.4 : 6.4,
        );
      }
      who.face(
        dt,
        near > 1.2 && who.vx * who.vx + who.vz * who.vz > 1
          ? Math.atan2(-who.vx, -who.vz)
          : facing,
      );
      const low = ball.y - stage.court.y < 0.5;
      if (!who.busy && low && near < 1.15) {
        who.play(PICK_UP);
        who.aiming = true;
      }
      if (who.motion === PICK_UP) {
        who.aim.set(ball.x, ball.y, ball.z);
        if (who.untilContact <= 0) this.taken(who, false);
      }
      return;
    }
    // The others watch, or come in for the throw.
    const active = this.phase === 'result' && !this.last?.out;
    if (k === 0 && active && this.kind === 'ground') {
      stage.p(this.half + 0.6, 0.1, 0, p);
      who.go(dt, p.x, p.z, 3);
      who.stand(FIELD_READY);
    } else if (isBowler) who.go(dt, goal.x, goal.z, 2.4);
    else who.push(dt, 0, 0);
    who.face(dt, facing, 5);
  }

  private taken(who: Athlete, both: boolean) {
    this.holder = { who, both };
    this.stage.sound('ball-catch', this.ball, { strength: 0.7 });
    if (this.phase === 'delivery') {
      // Past everything and into the gloves.
      const o = (this.outcome ??= battingOutcome(undefined, () => this.luck));
      this.score(
        this.swingAt !== undefined && o.label === 'Left alone'
          ? { runs: 0, label: 'Swing and a miss' }
          : o,
      );
      return;
    }
    if (this.last?.out === 'caught') this.joy();
  }

  private joy() {
    for (const f of this.field)
      if (f !== this.holder?.who && !f.busy)
        f.play(CHEER, this.ctx.random() * 0.2);
    this.umpire.play(SIGNAL_OUT);
    if (!this.you.busy) this.you.play(DISMAY, 0, 0.9);
    this.stage.sound('applause', this.bowler.at, { strength: 0.45 });
  }

  private throwIn(who: Athlete) {
    const { stage, ball } = this;
    this.thrown = true;
    this.holder = undefined;
    who.palm(1, p);
    ball.place(p.x, p.y, p.z);
    const { keeper } = this;
    keeper.world(keeper.meetPoint(CATCH, q), p).toArray(target);
    const d = p.distanceTo(ball as unknown as Vector3);
    this.due = this.t + clamp(d / 19, 0.45, 1.6);
    solveLaunch(ball, target, this.due - this.t, v);
    ball.launch(...v, 10, 0, 10);
    stage.sound('swing', who.at, { strength: 0.4 });
    this.path.plan(ball);
    this.chaser = 0;
    this.catching = true;
  }

  // ------------------------------------------------------------------ frame

  update(dt: number) {
    if (this.done) return;
    const { ctx, stage, ball } = this;
    if (this.phase === 'runup') {
      this.t = ctx.delivery && !ctx.delivery() ? 0 : this.t + dt;
      ctx.input.consume('primary');
      if (this.t >= RUNUP) {
        carry(this.bowler, false, ball, p);
        this.release();
      }
      stage.ticker.due(dt);
    } else {
      if (
        this.phase === 'delivery' &&
        this.swingAt === undefined &&
        ctx.input.consume('primary')
      )
        this.swing();
      const n = stage.ticker.due(dt);
      for (let i = 0; i < n; i += 1) this.step();
      if (this.phase === 'result' && this.t > this.wait) {
        if (inningsOver(this.innings)) this.finish();
        else this.nextBall();
        if (this.done) return;
      }
    }
    this.people(dt);
    for (const w of this.wickets) w.update(dt);
    stage.update(dt);
    if (this.holder) carry(this.holder.who, this.holder.both, ball, p);
    this.draw(dt);
    this.film(dt);
  }

  private draw(dt: number) {
    const { stage, ball, shown } = this;
    stage.show(shown, ball);
    stage.readable(shown, 6, 2.4);
    if (this.holder) this.streak.clear();
    else
      this.streak.update(
        dt,
        shown.position.x,
        shown.position.y,
        shown.position.z,
        ball.speed,
        this.ctx.camera,
      );
    stage.spots.put(
      0,
      ball.x,
      stage.court.y,
      ball.z,
      0.06,
      ball.y - stage.court.y,
      0.55,
    );
    for (let i = 0; i < 8; i += 1) {
      const m = stage.athletes[i];
      if (m)
        stage.spots.put(i + 1, m.at.x, stage.court.y, m.at.z, 0.34, 0, 0.32);
    }
  }

  private film(dt: number) {
    const { stage, ball, last } = this;
    this.view(at, look);
    let fov = 40,
      rate = 3;
    if (this.phase === 'result' && last) {
      if (this.kind === 'bowled') {
        stage.p(this.half + 0.4, 0, 0.45, look);
        fov = 30;
      } else if (this.runs && this.holder) {
        // The ball is in: back to the runners.
        look.copy(this.you.at).setY(stage.court.y + 1);
        rate = 2.4;
      } else if (this.kind !== 'miss' && this.kind !== 'nick') {
        const f = this.holder?.who.at ?? ball;
        look.set(
          f.x,
          this.holder
            ? stage.court.y + 1.2
            : Math.max(ball.y, stage.court.y + 0.4),
          f.z,
        );
        const d = look.distanceTo(at);
        fov = clamp(52 - d * 0.75, this.holder ? 22 : 27, 44);
        rate = 5.5;
        stage.p(this.half + 5.3, 0.78, 3.2, at);
        // A high ball stays in the upper half: the ground is never lost.
        const flat = Math.hypot(look.x - at.x, look.z - at.z);
        if (this.kind === 'six' || this.kind === 'skied')
          fov = Math.max(fov, 40);
        look.y = Math.min(
          look.y,
          at.y + flat * Math.tan(((fov / 2 - 5) * Math.PI) / 180),
        );
      }
    }
    stage.film(dt, at, look, fov, 3, rate);
  }

  private finish() {
    const i = this.innings;
    this.done = {
      summary: inningsSummary(i),
      score: { runs: i.runs, wickets: i.wickets, balls: i.balls },
    };
  }

  hud(): MiniGameHud {
    const i = this.innings;
    return {
      score: `${i.runs}/${i.wickets}`,
      status: `Over ${overs(i.balls)} of 2.0 · ${this.phase === 'result' && this.last ? this.last.label : this.phase === 'runup' ? 'Bowler running in…' : 'Swing!'}`,
      help: 'Left mouse to swing as the ball reaches you · Esc exit',
    };
  }

  result() {
    return this.done;
  }

  dispose() {
    this.stage.dispose();
  }
}

const plan = new Flight(BALLS.cricket);

export const cricket: MiniGameDef = {
  id: 'cricket',
  title: 'Cricket (batting)',
  modes: [{ id: 'batting', label: 'Bat for two overs' }],
  start: (ctx) => new Batting(ctx),
};
