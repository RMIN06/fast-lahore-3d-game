import { BALLS, Flight, solveLaunch, STEP } from '../sports/flight';
import type { BallSpec } from '../sports/flight';
import type { Vec3 } from '../types';
import { DEG, LEAD, stroke, TOO_SOON, yourStroke } from './batting';
import type { Aid, How, Manner, Stroke } from './batting';
import { batPlane, Bowled, forecast, isWide, kindOf, WICKET } from './bowling';
import type { Delivery, Forecast, Pitch } from './bowling';
import type { BallResult } from './match';
import type { Appeal, Touch } from './review';

// One ball from the hand until it is dead: flight, bat, fielders, throws and
// the two who run. Fixed steps, no luck and no pictures: the same clicks give
// the same ball at every frame rate, so a slow laptop, a replay and the robot
// all see the same thing. x along the pitch, z across, see bowling.ts.

export interface Ground extends Pitch {
  /** The boundary, corner points in order. */
  edge: readonly (readonly [number, number])[];
}
/** Seconds in hand from which the partner says yes: time to hear it, too. */
export const SURE = 0.4;
/** From here on nobody turns round any more (share of a run). */
const HALFWAY = 0.55;
/** Fences nearer to the bat than this give only one run (m). */
export const NEAR = 38;

/** The outfield is dry and short: a hard shot along the ground runs on. */
export const GRASS: BallSpec = {
  ...BALLS.cricket,
  bounce: 0.3,
  grip: 0.34,
  roll: 6.2,
};

export type Job = 'wait' | 'chase' | 'catch' | 'back' | 'stumps' | 'hold';
export interface Fielder {
  x: number;
  z: number;
  vx: number;
  vz: number;
  home: readonly [number, number];
  job: Job;
  /** Where he runs to. */
  tx: number;
  tz: number;
}
export interface Runner {
  x: number;
  v: number;
  /** End he goes to or stands at: 1 is the striker's end, −1 the bowler's. */
  end: 1 | -1;
  legs: number;
  /** It will be close: he slides the bat over the line. */
  slide?: boolean;
}
export interface Skill {
  /** Speed of the fielders (m/s). */
  speed: number;
  /** Fastest ball a diving hand can hold (m/s). */
  hands: number;
  /** Speed of the throw (m/s). */
  arm: number;
}
export const FIELDING: Record<'easy' | 'normal' | 'hard', Skill> = {
  easy: { speed: 5.4, hands: 13, arm: 15.5 },
  normal: { speed: 5.9, hands: 18, arm: 17 },
  hard: { speed: 6.8, hands: 24, arm: 21.5 },
};

export interface Setup {
  ground: Ground;
  delivery: Delivery;
  /** Fielders without the keeper and the bowler, who come last in `men`. */
  field: readonly (readonly [number, number])[];
  /** Running speed of the striker and the partner (m/s). */
  legs: readonly [number, number];
  power?: number;
  /** The player bats: the rules of `yourStroke`. */
  aid?: Aid | undefined;
  skill?: Skill;
  /** The keeper stands this far behind the stumps; left out: by the ball. */
  back?: number;
}

export type Event =
  | { type: 'land'; speed: number }
  /** `x`: where along the pitch bat and ball meet. */
  | { type: 'swing'; stroke: Stroke; in: number; x: number }
  | { type: 'hit'; stroke: Stroke }
  | { type: 'pads' }
  | { type: 'stumps'; end: 1 | -1; line: number }
  | { type: 'bounce'; speed: number }
  | { type: 'spill'; man: number }
  | {
      type: 'pick';
      man: number;
      air: boolean;
      /** With the whole body on the ground; with the keeper's gloves. */
      dive?: boolean;
      glove?: boolean;
    }
  | { type: 'throw'; man: number; end: 1 | -1 }
  | { type: 'take'; man: number; glove?: boolean }
  | { type: 'fence' }
  | { type: 'rope'; runs: 4 | 6 }
  | { type: 'run' }
  | { type: 'back' }
  | { type: 'dead' };

/** What a commentator sees while the ball is live. */
export interface News {
  /**
   * A man waits under it; it flies over the rope; it is up and nobody is there;
   * it runs and somebody is after it; a throw that will be close.
   */
  kind: 'catch' | 'over' | 'up' | 'chase' | 'throw';
  /** Seconds until everybody knows what became of it. */
  left: number;
  /** Somebody is close to where it comes down. */
  near?: boolean;
}

export type Input =
  | ({ at: number; do: 'swing'; aim: number; how: How } & Manner)
  | { at: number; do: 'run' | 'back' }
  /** A friend helps his fielder: he clicked at `said` on his own screen. */
  | { at: number; do: 'field'; man: number; said: number }
  /** A friend runs himself: there he is now, and so fast. */
  | {
      at: number;
      do: 'go';
      man: number;
      x: number;
      z: number;
      vx: number;
      vz: number;
    }
  /** He reaches for the ball: at `said` on his screen he stood there. */
  | { at: number; do: 'take'; man: number; x: number; z: number; said: number }
  /** He throws: 1 to the keeper, −1 to the bowler. */
  | { at: number; do: 'throw'; man: number; end: 1 | -1 };

export interface Done extends BallResult {
  /** What happened, in words for the big line. */
  word: string;
  stroke?: Stroke | undefined;
  /** How high the ball went over the rope (m). */
  over?: number | undefined;
  /** What the fielders can ask the umpire for, whether or not it is out. */
  appeal?: Appeal | undefined;
}

const PLAN = 12;
const GAP = PLAN * STEP;
const MOST = 200;
/** Seconds the bat needs when the click comes with the ball. */
const BAT = 0.028;
/** Down the pitch the ball is met this much earlier (m): BAT_STEP_OUT. */
export const STEPS_OUT = 0.3;
/** The bat may be this far short of the crease (m). */
const REACH = 0.95;
/** A picked up ball leaves the hand after this (s); breaking the wicket. */
const HOLD = 0.5,
  BREAK = 0.12;
/** From a full run he has to stop and turn first (s for each m/s). */
const TURN = 0.075;

/** The keeper sees where the ball goes after this (s), and moves this fast. */
const SEES = 0.22,
  SIDEWAYS = 2.8;
/** The same when a friend clicks while his man runs for it. Wide, because he sees the ball later (s). */
const QUICK = 0.18,
  READY = 3;
/** A friend who runs himself: top speed, and how hard his man is pulled there. */
const OWN = { top: 8, pull: 5, grip: 40 };
/** So long after his last word the man goes on by himself (s). */
const LET = 1;
/** A friend reaches so far, to the side and up; further than `STAND` he dives (m). */
export const ARMS = { reach: 2.1, high: 2.7, stand: 1.1 };
/** His man may be this far from where he says he is (m). */
const TRUST = 4;
/** He gets to it this much sooner than the others would: it is his ball (s). */
const FIRST = 0.8;
/** After the moment for it: then somebody else goes (s). */
const MISSED = 0.6;
/** With the ball in his hand and nothing said, it is thrown by itself (s). */
const KEEPS = 1.3;
/** A click that stops the ball at the rope may come this much later (s). */
const ROPE = 0.35;

/** The bat of a computer batter starts this long before his moment (s). */
const AHEAD = 0.04;
/** Share of its speed that a ball keeps off the edge of the bat. */
const THIN = 0.92;
/** From where to where the pads stand, across the pitch (m). */
const PADS = [0, 0.46] as const;
/** A bat that goes by nearer than this is asked for (m). */
const CLOSE = 0.2;

/** How fast an edge may go away to the side for a diving keeper (m/s). */
const gloves = (hands: number) => 1.58 + 0.11 * hands;

/** How far a man at full stretch stops a ball along the ground (m). */
/** A dropped ball costs him so long (s). */
const FUMBLES = 0.55;
const STRETCH = 1.4;
/** Seconds until he is up again, and what it must save to be worth it. */
const RISE = 0.55,
  WORTH = 1;
/** From here on a runner makes up his mind about sliding: metres to go, time. */
const SLIDE = 4.6,
  NARROW = 0.4;

/** How far to the side a man stops a ball along the ground (m). */
const stopsAt = (v: number) =>
  0.75 - 0.4 * Math.min(1, Math.max(0, v - 9) / 13);

const speed: Vec3 = [0, 0, 0],
  goal: Vec3 = [0, 0, 0];
const probe = new Flight(GRASS);

export class Play {
  readonly ball = new Flight(BALLS.cricket);
  readonly bowled: Bowled;
  readonly plan: Forecast;
  readonly men: Fielder[] = [];
  readonly keeper: number;
  readonly bowler: number;
  readonly runners: [Runner, Runner];
  readonly skill: Skill;
  /** Whole steps since the hand let go. */
  steps = 0;
  phase: 'flight' | 'live' | 'dead' = 'flight';
  done: Done | undefined;
  stroke: Stroke | undefined;
  /** Every input, for the replay. */
  readonly inputs: Input[] = [];
  /** Hears what happens, in order. */
  on: ((e: Event) => void) | undefined;
  /** Who holds the ball. */
  holder = -1;
  chaser = -1;
  /** When the chaser gets the ball, or the throw arrives. */
  due = Infinity;
  /** Runs the two want to have run at the end. */
  wanted = 0;
  bounces = 0;
  /** When bat and ball meet. */
  hitAt = Infinity;
  private next = 0;
  /** The chaser goes for a catch; he has to dive for the ball. */
  catching = false;
  diving = false;
  /** End a throw is on its way to. */
  flying: 1 | -1 | 0 = 0;
  private stop = Infinity;
  /** The ball is past the bat. */
  passed = false;
  /** When friends clicked for their men, and when the ball was picked up. */
  private readonly clicked = new Map<number, number>();
  private picked = Infinity;
  /** Friends who run themselves, and since when nothing has come from them. */
  private readonly steered = new Map<
    number,
    { at: number; x: number; z: number; vx: number; vz: number }
  >();
  /** They had their chance at this ball. */
  private readonly tried = new Set<number>();
  /** Where the ball has been since it was hit, every `PLAN` steps. */
  private readonly trail: number[] = [];
  private hitStep = 0;
  /** It has touched the ground: no catch any more. */
  private landed = Infinity;
  /** The end a friend throws to. */
  private to: 1 | -1 | undefined;
  /** It is over the rope, but a friend was near: his click may still come. */
  private rope: { until: number; bounces: number; y: number } | undefined;
  /** Where the bat touched the ball. */
  private touch: Touch | undefined;
  private readonly way = new Float32Array(MOST * 3);
  private wayFrom = 0;
  private firstBounce = 0;
  private wayEnd = 0;
  private readonly inside: { x: number; z: number; d: number }[];

  constructor(readonly setup: Setup) {
    const { ground, delivery, field } = setup;
    this.skill = setup.skill ?? FIELDING.normal;
    this.plan = forecast(ground, delivery);
    this.bowled = new Bowled(this.ball, ground, delivery).start();
    const man = (x: number, z: number): Fielder => ({
      x,
      z,
      vx: 0,
      vz: 0,
      home: [x, z],
      job: 'wait',
      tx: x,
      tz: z,
    });
    for (const [x, z] of field) this.men.push(man(x, z));
    const back = setup.back ?? kindOf(delivery.kind).back;
    this.keeper = this.men.push(man(ground.half + back, -0.3)) - 1;
    // He will be behind the ball when it comes.
    const { line, atStumps } = this.plan;
    this.men[this.keeper]!.tz =
      atStumps.line +
      ((atStumps.line - line) * back) / (ground.half - batPlane(ground));
    this.bowler = this.men.push(man(2.4 - ground.half, -1.1)) - 1;
    const c = ground.crease;
    this.runners = [
      { x: c, v: 0, end: 1, legs: 0 },
      { x: -c, v: 0, end: -1, legs: 0 },
    ];
    // Inward normals of the boundary.
    const { edge } = ground;
    let area = 0;
    edge.forEach((p, i) => {
      const q = edge[(i + 1) % edge.length]!;
      area += p[0] * q[1] - q[0] * p[1];
    });
    const s = Math.sign(area);
    this.inside = edge.map((p, i) => {
      const q = edge[(i + 1) % edge.length]!;
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const x = (-(q[1] - p[1]) / l) * s,
        z = ((q[0] - p[0]) / l) * s;
      return { x, z, d: p[0] * x + p[1] * z };
    });
  }

  get t() {
    return this.steps * STEP;
  }
  /** The best moment for a click (s after the hand let go). */
  get moment() {
    return this.plan.bat - (this.setup.aid ? LEAD : 0);
  }
  /** Both have finished what they wanted. */
  get running() {
    return this.legs < this.wanted;
  }
  /** Somebody is not at home. */
  get away() {
    return this.running || this.home;
  }
  /** Before the ball: a fielder stands somewhere else now. */
  stand(k: number, x: number, z: number) {
    const m = this.men[k];
    if (!m || this.phase !== 'flight') return;
    m.x = m.tx = x;
    m.z = m.tz = z;
    m.home = [x, z];
  }
  /** Runs that both have completed. */
  get legs() {
    return Math.min(this.runners[0].legs, this.runners[1].legs);
  }

  // ------------------------------------------------------------------- inputs

  /** Any input again, as it was. */
  feed(i: Input) {
    this.input(i);
  }
  /** A friend moves this man himself just now. */
  steers(man: number) {
    return this.steered.has(man);
  }
  /** Where a high ball comes down; undefined: it has, or it flies over the rope. */
  get lands(): readonly [number, number] | undefined {
    if (this.phase !== 'live' || this.landed < Infinity || this.holder >= 0)
      return undefined;
    if (this.firstBounce >= this.wayEnd) return undefined;
    const i = Math.max(0, this.firstBounce - 1) * 3;
    return [this.way[i]!, this.way[i + 2]!];
  }
  field(at: number, man: number, said: number) {
    this.input({ at, do: 'field', man, said });
  }
  swing(at: number, aim: number, how: How, { foot, special }: Manner = {}) {
    this.input({
      at,
      do: 'swing',
      aim,
      how,
      ...(foot && { foot }),
      ...(special && { special }),
    });
  }
  call(at: number, what: 'run' | 'back') {
    this.input({ at, do: what });
  }
  private input(i: Input) {
    if (this.phase === 'dead') return;
    // Later ones wait behind earlier ones, whatever order they came in.
    let k = this.inputs.length;
    while (k > this.next && this.inputs[k - 1]!.at > i.at) k -= 1;
    this.inputs.splice(k, 0, i);
  }
  /**
   * Computer batters know their moment ahead: the bat starts a little before
   * it, and a late one still finds the edge. A very late one is bowled.
   */
  private early(i: Input) {
    return i.do === 'swing' && !this.setup.aid ? AHEAD : 0;
  }
  private act(i: Input) {
    if (i.do === 'field') {
      // One click for each man and ball: hammering the button helps nobody.
      if (this.clicked.has(i.man)) return;
      this.clicked.set(i.man, i.said);
      if (this.holder === i.man && this.helps(i.man, this.picked))
        this.due = Math.min(this.due, Math.max(this.t, this.picked + QUICK));
      return;
    }
    if (i.do === 'go') return this.goes(i);
    if (i.do === 'take') return this.takes(i);
    if (i.do === 'throw') {
      if (this.holder !== i.man || this.phase !== 'live') return;
      this.to = i.end;
      this.due = Math.min(this.due, Math.max(this.t, this.picked + 0.12));
      return;
    }
    if (i.do !== 'swing') {
      if (this.phase === 'live') this.order(i.do);
      else if (i.do === 'run' && this.hitAt < Infinity) this.wanted = 1;
      return;
    }
    const { plan } = this;
    const { aid, power } = this.setup;
    const error = i.at - this.moment;
    if (this.phase !== 'flight' || this.stroke) return;
    if (this.passed) {
      this.tooLate = true;
      return;
    }
    if (error < -TOO_SOON) return;
    const s = aid
      ? yourStroke(
          error,
          i.aim,
          i.how,
          plan,
          { ...aid, last: plan.stumps - this.moment },
          i,
        )
      : stroke(error, i.aim, i.how, plan, power, i);
    this.stroke = s;
    const { ground } = this.setup;
    const pace = (ground.half - batPlane(ground)) / (plan.stumps - plan.bat);
    // Down the pitch he meets it earlier, before it can turn.
    const first = plan.bat - (s.shot === 'lofted drive' ? STEPS_OUT / pace : 0);
    // Late ones are met further back, but still before the stumps.
    const meets = Math.min(Math.max(first, i.at + BAT), plan.stumps - 3 * STEP);
    if (s.grade !== 'miss') this.hitAt = meets;
    const t = Math.min(meets, first + BAT);
    this.on?.({
      type: 'swing',
      stroke: s,
      in: Math.max(0.03, t - this.t),
      x: batPlane(ground) + (Math.min(meets, plan.stumps) - plan.bat) * pace,
    });
  }

  // -------------------------------------------------------------------- steps

  /** Plays on until `t` seconds after the hand let go. */
  until(t: number) {
    const n = Math.floor(t / STEP + 1e-6);
    while (this.steps < n) this.step();
  }

  step() {
    const { ball } = this;
    const end = this.t + STEP;
    while (
      this.next < this.inputs.length &&
      this.inputs[this.next]!.at - this.early(this.inputs[this.next]!) <
        end - 1e-7
    )
      this.act(this.inputs[this.next++]!);
    this.steps += 1;
    if (this.phase === 'flight') this.fly();
    else if (this.holder < 0) this.roll();
    if (this.phase === 'live') this.remembers();
    if (this.phase !== 'dead') this.think();
    for (let k = 0; k < this.men.length; k += 1) this.move(k);
    if (this.phase === 'live') {
      this.runs();
      if (this.t >= this.stop) this.end();
    } else if (this.phase === 'dead') this.settle();
    if (this.holder >= 0) {
      const m = this.men[this.holder]!;
      ball.place(m.x, 1.1, m.z);
    }
  }

  // ------------------------------------------------------- from hand to bat

  private fly() {
    const { ball, bowled, plan, setup } = this;
    const { half, crease } = setup.ground;
    const landed = bowled.bounced;
    const before = ball.x;
    const down = -ball.vy;
    bowled.step();
    if (bowled.bounced && !landed) this.on?.({ type: 'land', speed: down });
    if (this.t >= this.hitAt) {
      this.hit();
      return;
    }
    if (this.passed) {
      const k = this.men[this.keeper]!;
      if (ball.x >= k.x - 0.45 || (ball.rolling && ball.speed < 0.6)) {
        this.holder = this.keeper;
        this.on?.({ type: 'take', man: this.keeper, glove: true });
        this.finish(this.missed());
      }
      return;
    }
    // The pads stand in the way: the front leg comes across to the ball.
    const pads = crease + 0.62;
    if (
      before < pads &&
      ball.x >= pads &&
      this.hitAt === Infinity &&
      ball.z > PADS[0] &&
      ball.z < PADS[1] &&
      ball.y < 0.62
    ) {
      this.passed = true;
      const pad: Touch = { at: [ball.x, ball.y, ball.z], t: this.t };
      const appeal: Appeal = { kind: 'lbw', touched: false, pad };
      this.on?.({ type: 'pads' });
      ball.spec = GRASS;
      ball.launch(-1.6, 0.6, ball.vz * 0.3 + 1.1);
      // Out if it would have hit, met the pad in line with the stumps and did
      // not land outside leg; touching the zone is enough (review.ts).
      const out =
        plan.hits &&
        pad.at[2] < WICKET.half &&
        (plan.land?.z ?? 0) <= WICKET.half - BALLS.cricket.radius;
      this.finish(
        out
          ? { runs: 0, out: 'lbw', word: 'LBW! Leg before wicket', appeal }
          : { runs: 0, word: 'Off the pads', appeal },
      );
      return;
    }
    if (ball.x < half) return;
    this.passed = true;
    if (Math.abs(ball.z) < WICKET.half && ball.y < WICKET.high) {
      this.on?.({ type: 'stumps', end: 1, line: ball.z });
      ball.spec = GRASS;
      ball.launch(ball.vx * 0.36, 1.4, ball.vz * 0.36);
      this.finish({ runs: 0, out: 'bowled', word: 'BOWLED!' });
    }
  }

  /** He swung, but the ball was already behind him. */
  private tooLate = false;
  private missed(): Done {
    const { plan, stroke: s } = this;
    if (!s && isWide(plan))
      return { runs: 0, extra: 'wide', word: 'Wide ball' };
    return {
      runs: 0,
      word: s ? 'Swing and a miss' : this.tooLate ? 'Too late!' : 'Left alone',
      // So near that they ask: did he touch it?
      appeal:
        (s?.gap ?? 9) < CLOSE ? { kind: 'behind', touched: false } : undefined,
    };
  }

  // -------------------------------------------------------------------- shot

  private hit() {
    const { ball, setup } = this;
    let s = this.stroke!;
    this.hitAt = Infinity;
    this.phase = 'live';
    this.touch = { at: [ball.x, ball.y, ball.z], t: this.t };
    this.hitStep = this.steps;
    if (s.sure) s = this.stroke = { ...s, ...this.boundary(s) };
    // A thin edge hardly brakes the ball.
    else if (s.thin)
      s = this.stroke = { ...s, speed: Math.max(12, ball.speed * THIN) };
    const flat = s.speed * Math.cos(s.up);
    const dx = -Math.cos(s.angle),
      dz = -Math.sin(s.angle);
    ball.spec = GRASS;
    ball.rolling = false;
    ball.y = Math.max(ball.y, 0.12);
    ball.launch(
      dx * flat,
      s.speed * Math.sin(s.up),
      dz * flat,
      dz * 30,
      0,
      -dx * 30,
    );
    this.runners[0].x = Math.min(setup.ground.crease, this.runners[0].x);
    // The partner has come out a little.
    this.runners[1].x += 0.9;
    this.on?.({ type: 'hit', stroke: s });
    this.send(true);
  }

  /** Way and speed that bring a sure one to the rope: the gap, or over it. */
  private boundary(s: Stroke): { angle: number; speed: number; up: number } {
    const { crease } = this.setup.ground;
    if (s.sure === 6) {
      // As hard as it needs to come down well behind the rope; the cleaner
      // it was hit, the further it goes.
      const clean = s.clean ?? 0.3;
      const more = clean > 0.6 ? 9 : clean > 0.25 ? 4 : 0.8;
      const { ball } = this;
      for (let v = 26; v < 60; v += 1) {
        const flat = v * Math.cos(s.up);
        probe.spec = GRASS;
        probe.place(ball.x, Math.max(ball.y, 0.12), ball.z);
        const dx = -Math.cos(s.angle),
          dz = -Math.sin(s.angle);
        const up = v * Math.sin(s.up);
        probe.launch(dx * flat, up, dz * flat, dz * 30, 0, -dx * 30);
        for (let n = 0; n < 1600; n += 1) {
          probe.step(STEP);
          if (probe.y < 5 && probe.vy < 0) break;
          if (this.leaves(probe)) return { ...s, speed: v + more };
        }
      }
      return s;
    }
    if (s.grade === 'edge') return s;
    // Along the ground: a little to the side, past whoever stands in the way.
    let angle = s.angle,
      best = -1;
    for (const off of [0, 3, -3, 6, -6, 9, -9, 12, -12]) {
      const a = s.angle + off * DEG;
      if (a > 38 * DEG || a < -54 * DEG) continue;
      let room = 9;
      for (const m of this.men) {
        const x = crease - m.x,
          z = -m.z;
        const d = Math.hypot(x, z);
        const o = Math.abs(Math.atan2(z, x) - a);
        if (d > 3 && o < 1) room = Math.min(room, Math.sin(o) * d, 6);
      }
      if (room > best + 0.8) {
        best = room;
        angle = a;
      }
    }
    return { angle, speed: Math.max(33, s.speed), up: s.up };
  }

  private roll() {
    const { ball } = this;
    const down = -ball.vy;
    const flew = !ball.rolling;
    ball.step(STEP);
    if (flew && ball.y <= ball.spec.radius + 1e-4 && down > 0) {
      this.bounces += 1;
      this.landed = Math.min(this.landed, this.t);
      this.on?.({ type: 'bounce', speed: down });
    }
    if (this.rope) {
      if (this.t < this.rope.until) return;
      this.bounces = this.rope.bounces;
      this.overRope(this.rope.y);
      return;
    }
    const side = this.leaves(ball);
    if (side) {
      this.meetFence(ball, side);
      if (this.phase !== 'live' || this.flying) return;
      const { crease } = this.setup.ground;
      const near = Math.hypot(ball.x - crease, ball.z) < NEAR;
      // High over the near fence is out of the ground all the same.
      const over = !this.bounces && ball.y > 3 && this.stroke?.grade !== 'edge';
      if (near && !over && !this.stroke?.sure) {
        this.on?.({ type: 'fence' });
        this.finish({
          runs: Math.max(1, this.legs),
          word: 'Into the fence: one run',
        });
      } else {
        for (const k of this.steered.keys()) {
          const m = this.men[k]!;
          if (this.stroke?.sure || this.tried.has(k)) continue;
          if (Math.hypot(m.x - ball.x, m.z - ball.z) > TRUST) continue;
          const { bounces } = this;
          this.rope = { until: this.t + ROPE, bounces, y: ball.y };
          return;
        }
        this.overRope(ball.y);
      }
    }
  }
  private overRope(y: number) {
    const runs = this.stroke?.sure ?? (this.bounces ? 4 : 6);
    this.on?.({ type: 'rope', runs });
    this.finish({
      runs,
      boundary: runs,
      over: y,
      word:
        runs === 6
          ? 'SIX!'
          : this.stroke?.grade === 'edge'
            ? 'LUCKY FOUR!'
            : 'FOUR!',
    });
  }
  /** The side of the ground the ball has just gone over. */
  private leaves(f: Flight) {
    for (const n of this.inside)
      if (f.x * n.x + f.z * n.z - n.d < 0 && f.vx * n.x + f.vz * n.z < 0)
        return n;
    return undefined;
  }
  private meetFence(f: Flight, n: { x: number; z: number; d: number }) {
    // The near fence is high; at the long side only the rope lies there.
    const near = Math.hypot(f.x - this.setup.ground.crease, f.z) < NEAR;
    if (!near || f.y > 3) return;
    const out = n.d - (f.x * n.x + f.z * n.z);
    f.x += n.x * out;
    f.z += n.z * out;
    const rolls = f.rolling;
    f.collide(n.x, 0, n.z, 0.25, 0.25);
    f.rolling = rolls;
  }

  // ---------------------------------------------------------------- fielders

  /** A friend runs himself. */
  private goes({ man, x, z, vx, vz }: Input & { do: 'go' }) {
    if (this.phase !== 'live' || !this.men[man]) return;
    const first = !this.steered.has(man);
    this.steered.set(man, { at: this.t, x, z, vx, vz });
    if (!first || this.holder >= 0 || this.flying) return;
    // It may be his ball now.
    if (this.chaser !== man && !this.catching) this.send(false);
  }
  private remembers() {
    const { ball } = this;
    if ((this.steps - this.hitStep) % PLAN === 0)
      this.trail.push(ball.x, ball.y, ball.z);
    for (const [k, s] of this.steered) {
      if (this.t - s.at < LET) continue;
      // Nothing more from him: he goes on by himself.
      this.steered.delete(k);
      this.tried.delete(k);
      if (this.holder < 0 && !this.flying) this.send(false);
    }
  }
  /**
   * He reached for the ball. His screen is a little behind, so what counts is
   * where the ball was at the moment that he saw.
   */
  private takes({ man, x, z, said }: Input & { do: 'take' }) {
    const m = this.men[man];
    if (!m || this.phase !== 'live' || this.holder >= 0 || this.flying) return;
    if (this.stroke?.sure || Math.hypot(x - m.x, z - m.z) > TRUST) return;
    const { trail, ball } = this;
    let near = Infinity,
      pace = 0;
    const last = trail.length / 3 - 1;
    const from = Math.floor((said - 0.12 - this.hitStep * STEP) / GAP);
    for (let i = Math.max(0, from); i <= last; i += 1) {
      if (this.hitStep * STEP + i * GAP > said + 0.12) break;
      const now = i === last;
      const [ax, ay, az] = [
        trail[i * 3]!,
        trail[i * 3 + 1]!,
        trail[i * 3 + 2]!,
      ];
      const bx = now ? ball.x : trail[i * 3 + 3]!,
        by = now ? ball.y : trail[i * 3 + 4]!,
        bz = now ? ball.z : trail[i * 3 + 5]!;
      const l = (bx - ax) ** 2 + (bz - az) ** 2;
      const k = l
        ? Math.min(
            1,
            Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l),
          )
        : 0;
      const d = Math.hypot(ax + (bx - ax) * k - x, az + (bz - az) * k - z);
      if (d >= near || ay + (by - ay) * k > ARMS.high) continue;
      near = d;
      pace = now ? ball.speed : Math.sqrt(l) / GAP;
    }
    if (near > ARMS.reach) return;
    const air = said <= this.landed;
    this.chaser = man;
    this.catching = air;
    this.diving = near > ARMS.stand;
    m.x = x;
    m.z = z;
    this.tried.add(man);
    if (this.diving && pace > this.skill.hands + 4) return this.spills(man);
    this.rope = undefined;
    if (air) return this.caught();
    this.grabs(KEEPS);
  }

  /** Looks ahead along the ball. */
  private look() {
    const { way } = this;
    probe.spec = this.ball.spec;
    probe.copy(this.ball);
    this.wayFrom = this.t;
    this.firstBounce = this.bounces ? 0 : MOST;
    this.wayEnd = MOST;
    for (let i = 0; i < MOST; i += 1) {
      way[i * 3] = probe.x;
      way[i * 3 + 1] = probe.y;
      way[i * 3 + 2] = probe.z;
      for (let k = 0; k < PLAN; k += 1) {
        const falls = probe.vy < 0 && !probe.rolling;
        probe.step(STEP);
        if (falls && (probe.vy >= 0 || probe.rolling))
          this.firstBounce = Math.min(this.firstBounce, i + 1);
        if (this.leaves(probe)) {
          this.wayEnd = i + 1;
          return;
        }
      }
    }
  }

  /** Who goes: a catch if there is one, else whoever stops it first. */
  private send(first: boolean) {
    this.look();
    const { way, men, skill, wayEnd, firstBounce } = this;
    let best = Infinity,
      who = -1,
      air = false,
      dive = false;
    let second = -1,
      later = Infinity;
    // The friend who runs himself and would be there about as soon.
    let friend = -1,
      his = Infinity,
      high = false;
    // Nobody gets to a sure one.
    for (let k = this.stroke?.sure ? men.length : 0; k < men.length; k += 1) {
      const m = men[k]!;
      if (this.tried.has(k)) continue;
      const keeps = k === this.keeper;
      const ready = first
        ? keeps
          ? 0.1
          : k === this.bowler
            ? 0.6
            : 0.42
        : 0.1;
      let mine = Infinity,
        flat = Infinity;
      for (let i = 1; i < wayEnd; i += 1) {
        const x = way[i * 3]!,
          y = way[i * 3 + 1]!,
          z = way[i * 3 + 2]!;
        const d = Math.hypot(x - m.x, z - m.z),
          t = i * GAP;
        const need = (reach: number) =>
          d <= reach ? ready : ready + 0.16 + (d - reach) / skill.speed;
        if (i <= firstBounce) {
          if (y > 2.45 || y < 0.12) continue;
          const stands = need(keeps ? 0.75 : 0.5) <= t;
          const dives = y < 1.4 && need(1.35) <= t;
          if (!stands && !dives) continue;
          mine = t;
          if (this.steered.has(k) && t < his) {
            his = t;
            friend = k;
            high = true;
          }
          if (t < best || (!air && t < best + 0.6)) {
            best = t;
            who = k;
            air = true;
            dive = !stands;
          }
          break;
        }
        const j = Math.min(i + 1, wayEnd - 1) * 3 - 3;
        const v = Math.hypot(way[j + 3]! - way[j]!, way[j + 5]! - way[j + 2]!);
        // Flat on the ground he would have it here; is it worth it?
        if (
          flat === Infinity &&
          y < 0.5 &&
          v / GAP > 5 &&
          need(STRETCH) <= t &&
          k !== this.bowler
        )
          flat = t;
        if (y > 1.3 || need(stopsAt(v / GAP)) > t) continue;
        mine = t;
        break;
      }
      if (!(air && who === k)) {
        const down = flat + RISE + WORTH < mine;
        if (down) mine = flat;
        if (mine < best && !(air && mine > best - 0.6)) {
          best = mine;
          who = k;
          air = false;
          dive = down;
        }
      }
      if (this.steered.has(k) && mine < his) {
        his = mine;
        friend = k;
        high = false;
      }
      if (mine < later && k !== who) {
        later = mine;
        second = k;
      }
    }
    if (friend >= 0 && friend !== who && his < best + FIRST && (high || !air)) {
      second = who;
      who = friend;
      best = his;
      air = high;
      dive = false;
    }
    if (who < 0) {
      // Over the boundary: the nearest one runs all the same.
      const i = (wayEnd - 1) * 3;
      let near = Infinity;
      men.forEach((m, k) => {
        const d = Math.hypot(way[i]! - m.x, way[i + 2]! - m.z);
        if (d < near && k !== this.keeper) {
          near = d;
          who = k;
        }
      });
      best = Infinity;
    }
    const at = Number.isFinite(best)
      ? Math.min(wayEnd - 1, Math.round(best / GAP))
      : wayEnd - 1;
    this.chaser = who;
    this.catching = air;
    this.diving = dive;
    this.due = this.t + best;
    const goes = men[who]!;
    goes.job = air ? 'catch' : 'chase';
    const short = dive && !air ? STRETCH - 0.3 : 0.42;
    this.aim(goes, way[at * 3]!, way[at * 3 + 2]!, short);
    men.forEach((m, k) => {
      if (k === who) return;
      if (k === this.keeper) {
        m.job = 'stumps';
        m.tx = this.setup.ground.half + 0.45;
        m.tz = 0;
      } else if (k === this.bowler) {
        m.job = 'stumps';
        m.tx = -this.setup.ground.half - 0.45;
        m.tz = 0;
      } else if (k === second) {
        // Backs up: behind the one who goes, on the line of the ball.
        m.job = 'back';
        const j = Math.min(wayEnd - 1, at + 8) * 3;
        m.tx = way[j]!;
        m.tz = way[j + 2]!;
      } else {
        m.job = 'wait';
        [m.tx, m.tz] = m.home;
      }
    });
  }
  /** Stop a little short of the ball, on the own side of it. */
  private aim(m: Fielder, x: number, z: number, short: number) {
    const d = Math.hypot(x - m.x, z - m.z);
    const k = d > short ? (d - short) / d : 0;
    m.tx = m.x + (x - m.x) * k;
    m.tz = m.z + (z - m.z) * k;
  }

  private think() {
    if (this.phase !== 'live') return;
    const { ball, men } = this;
    if (this.flying) {
      if (this.t >= this.due) this.arrives();
      return;
    }
    if (this.holder >= 0) {
      if (this.t < this.due) return;
      if (this.away || this.to) this.throwIn(this.to);
      else if (this.stop === Infinity) this.stop = this.t;
      return;
    }
    const m = men[this.chaser];
    if (!m) return;
    if (this.steered.has(this.chaser)) {
      // His own hands: nobody does it for him, but it does not wait for ever.
      if (this.t < this.due + MISSED || this.rope) return;
      this.tried.add(this.chaser);
      return this.again();
    }
    const d = Math.hypot(ball.x - m.x, ball.z - m.z);
    if (this.catching) {
      if (this.t < this.due) return;
      if (d > 1.9 || ball.y > 2.7) return this.again();
      const { hands } = this.skill;
      const hard =
        this.diving &&
        (this.chaser === this.keeper
          ? Math.abs(ball.vz) > gloves(hands)
          : ball.speed > hands) &&
        !this.helps(this.chaser, this.due);
      if (hard) return this.spills(this.chaser);
      return this.caught();
    }
    if (
      ball.y < 1.35 &&
      (this.t >= this.due
        ? d < (this.diving ? 1.9 : 1.45)
        : this.t > this.slippery && d < 0.75 && ball.speed < 7)
    )
      return this.grabs(this.helps(this.chaser, this.t) ? QUICK : HOLD);
    if (
      this.t > this.due + 0.05 ||
      (ball.speed < 0.05 && this.due === Infinity)
    )
      this.again();
    else if (ball.rolling && ball.speed < 1.2) this.aim(m, ball.x, ball.z, 0.4);
  }
  /** Too hard for a hand at full stretch. */
  private spills(man: number) {
    const { ball } = this;
    this.on?.({ type: 'spill', man });
    ball.launch(ball.vx * 0.2, 0.8, ball.vz * 0.2);
    this.bounces = Math.max(1, this.bounces);
    this.landed = Math.min(this.landed, this.t);
    this.again(FUMBLES);
    // Until then it is not in his hand either, however near it lies.
    this.slippery = this.t + FUMBLES;
  }
  private slippery = -Infinity;
  private caught() {
    this.holder = this.chaser;
    const glove = this.holder === this.keeper;
    this.on?.({
      type: 'pick',
      man: this.chaser,
      air: true,
      dive: this.diving,
      glove,
    });
    const s = this.stroke!;
    this.finish({
      runs: 0,
      out: 'caught',
      word: 'CAUGHT!',
      by: glove ? 'keeper' : undefined,
      appeal:
        glove && s.thin
          ? { kind: 'behind', touched: true, bat: this.touch, loud: s.loud }
          : undefined,
    });
  }
  /** Off the ground into the hand; it is thrown after `wait`. */
  private grabs(wait: number) {
    const { ball } = this;
    const m = this.men[this.chaser]!;
    this.holder = this.chaser;
    this.on?.({
      type: 'pick',
      man: this.chaser,
      air: false,
      dive: this.diving,
      glove: this.holder === this.keeper,
    });
    m.job = 'hold';
    this.picked = this.t;
    // A ball that is still rolling fast costs a moment more.
    this.due =
      this.t +
      wait +
      (this.diving ? RISE : 0) +
      Math.min(0.2, ball.speed * 0.012) +
      TURN * Math.hypot(m.vx, m.vz);
  }
  private again(wait = 0) {
    this.send(false);
    this.due += wait;
  }

  private throwIn(to?: 1 | -1) {
    const { men, ball } = this;
    const { half } = this.setup.ground;
    const from = men[this.holder]!;
    // To the end where the runner has further to go.
    const end = to ?? this.weaker(from);
    this.to = undefined;
    this.flying = end;
    ball.place(from.x, 1.75, from.z);
    goal[0] = end * (half + 0.05);
    goal[1] = 0.85;
    goal[2] = 0;
    const time = Math.max(
      0.3,
      Math.hypot(goal[0] - from.x, from.z) / this.skill.arm,
    );
    solveLaunch(ball, goal, time, speed);
    ball.launch(speed[0], speed[1], speed[2], 0, 0, 0);
    this.on?.({ type: 'throw', man: this.holder, end });
    from.job = 'wait';
    from.tx = from.x;
    from.tz = from.z;
    this.holder = -1;
    this.due = this.t + time;
  }
  /** Seconds a runner needs until his bat is down at the end he runs to. */
  private left(r: Runner) {
    const { crease } = this.setup.ground;
    const way = Math.max(0, Math.abs(r.end * crease - r.x) - REACH);
    const top = this.setup.legs[r === this.runners[0] ? 0 : 1]!;
    return way / Math.max(top * 0.7, Math.min(top, r.v + 1.5));
  }
  weaker(m: { x: number; z: number }): 1 | -1 {
    const { half } = this.setup.ground;
    const spare = (end: 1 | -1) => {
      const r = this.runners.find((x) => x.end === end)!;
      return this.left(r) - Math.hypot(end * half - m.x, m.z) / this.skill.arm;
    };
    return spare(1) >= spare(-1) ? 1 : -1;
  }

  private arrives() {
    const end = this.flying as 1 | -1;
    const man = end === 1 ? this.keeper : this.bowler;
    const m = this.men[man]!;
    const { half } = this.setup.ground;
    // Somebody at the stumps takes it; else it hits them by itself.
    const there = Math.hypot(m.x - end * half, m.z) < 1.6;
    const r = this.runners.find((x) => x.end === end)!;
    this.flying = 0;
    if (there) {
      this.holder = man;
      m.job = 'hold';
      this.on?.({ type: 'take', man, glove: man === this.keeper });
    }
    const wait = there ? BREAK : 0;
    const out = this.away && this.left(r) > wait;
    if (this.away) this.on?.({ type: 'stumps', end, line: 0 });
    if (!there) {
      this.ball.launch(this.ball.vx * 0.3, 1.2, this.ball.vz * 0.3);
      this.chaser = man;
      m.job = 'chase';
      this.catching = false;
    }
    if (out) {
      // The names have changed ends with every run before this one.
      const partner = r === this.runners[1];
      this.finish({
        runs: this.legs,
        out: 'runout',
        partner,
        word: 'RUN OUT!',
      });
    } else {
      this.wanted = Math.min(this.wanted, this.legs + Number(this.moving));
      // The last step into the crease still counts.
      this.stop = this.t + 0.2;
    }
  }

  // ----------------------------------------------------------------- running

  /** His friend clicked in time for what happens at `at`. */
  private helps(man: number, at: number) {
    const said = this.clicked.get(man);
    return said !== undefined && said > at - READY && said < at + 0.3;
  }
  /** How much of this run is behind them, 0..1. */
  private gone() {
    const { crease } = this.setup.ground;
    const { legs } = this;
    return Math.max(
      ...this.runners.map((r) =>
        r.legs > legs ? 1 : 1 - Math.abs(r.end * crease - r.x) / (2 * crease),
      ),
    );
  }
  private order(what: 'run' | 'back') {
    if (what === 'run') {
      const was = this.wanted;
      this.wanted = Math.min(3, Math.max(this.wanted, this.legs + 1));
      // Already on the way: one more after this one.
      if (this.wanted === was && this.running)
        this.wanted = Math.min(3, this.legs + 2);
      this.stop = Infinity;
      this.on?.({ type: 'run' });
      return;
    }
    if (!this.running) return;
    const far = this.gone() > HALFWAY;
    this.wanted = this.legs + (far ? 1 : 0);
    if (far || !this.moving) return;
    // Turn round: the same end as before.
    for (const r of this.runners) {
      r.end = -r.end as 1 | -1;
      r.v = 0;
    }
    this.moving = false;
    this.home = true;
    this.on?.({ type: 'back' });
  }
  /** A leg has begun. */
  private moving = false;
  /** Sent back: on the way home, no run. */
  private home = false;

  private runs() {
    const { crease } = this.setup.ground;
    if (!this.moving && this.legs < this.wanted) {
      this.moving = true;
      this.home = false;
      for (const r of this.runners) {
        r.end = -r.end as 1 | -1;
        r.slide = false;
      }
    }
    const last = this.moving && this.wanted === this.legs + 1;
    let ready = true;
    this.runners.forEach((r, i) => {
      const to = r.end * crease;
      const d = to - r.x;
      const goes = this.moving || this.home;
      const top = goes ? this.setup.legs[i]! : 1.6;
      if (Math.abs(d) > 0.02) {
        const more = this.wanted > this.legs + 1;
        const v = more || goes ? top : Math.min(top, Math.abs(d) * 3);
        r.v += Math.max(-14 * STEP, Math.min(9 * STEP, v - r.v));
        r.x += Math.sign(d) * Math.min(Math.abs(d), r.v * STEP);
      } else r.v = 0;
      if (last && !r.slide && Math.abs(d) < SLIDE)
        r.slide = this.spare(false) < NARROW;
      if (Math.abs(to - r.x) > REACH) ready = false;
    });
    if (!ready) return;
    this.home = false;
    if (!this.moving) return;
    this.moving = false;
    for (const r of this.runners) r.legs += 1;
    // Turning takes the speed out of the legs.
    if (this.running) for (const r of this.runners) r.v *= 0.25;
  }

  /**
   * Seconds in hand if they ran one more now: the partner's call. Without
   * `more`, for the run that they are on.
   */
  spare(more = true): number {
    if (this.phase !== 'live') return -9;
    const { half, crease } = this.setup.ground;
    const slow = Math.min(...this.setup.legs);
    const begun = this.moving
      ? Math.max(this.left(this.runners[0]), this.left(this.runners[1]))
      : 0;
    const again = (2 * crease - REACH - (this.legs ? 0 : 0.9)) / slow + 0.38;
    const need = begun + (more ? again : 0);
    if (this.flying) return this.due - this.t - need;
    let from: { x: number; z: number },
      at = 0;
    if (this.holder >= 0) {
      from = this.men[this.holder]!;
      at = Math.max(0, this.due - this.t);
    } else if (Number.isFinite(this.due)) {
      const i =
        Math.min(
          this.wayEnd - 1,
          Math.max(0, Math.round((this.due - this.wayFrom) / GAP)),
        ) * 3;
      from = { x: this.way[i]!, z: this.way[i + 2]! };
      const m = this.men[this.chaser]!;
      // How fast he will be when he gets there.
      const far = Math.hypot(from.x - m.x, from.z - m.z);
      const v = Math.min(this.skill.speed, 5 * Math.max(0, far - 0.42));
      at = Math.max(0, this.due - this.t) + HOLD + 0.08 + TURN * v;
      if (this.diving) at += RISE;
      if (this.catching && this.phase === 'live') return -5;
    } else return 5;
    const near = Math.min(
      Math.hypot(half - from.x, from.z),
      Math.hypot(half + from.x, from.z),
    );
    return at + Math.max(0.3, near / this.skill.arm) + BREAK - need;
  }

  /** How it stands just now, for the commentary. */
  news(): News | undefined {
    if (this.phase !== 'live' || !this.stroke) return undefined;
    const { t, way, wayEnd } = this;
    if (this.flying) {
      const r = this.runners.find((x) => x.end === this.flying)!;
      const left = this.due - t;
      return this.away && Math.abs(this.left(r) - left - BREAK) < 0.5
        ? { kind: 'throw', left }
        : undefined;
    }
    if (this.holder >= 0) return undefined;
    const rope =
      wayEnd < MOST
        ? this.wayFrom + wayEnd * GAP - t
        : Number.POSITIVE_INFINITY;
    if (!this.bounces && this.stroke.up > 0.3) {
      if (this.catching) return { kind: 'catch', left: this.due - t };
      const down = this.wayFrom + this.firstBounce * GAP - t;
      const i = (Math.min(wayEnd, this.firstBounce, MOST) - 1) * 3;
      const near = this.men.some(
        (m) => Math.hypot(way[i]! - m.x, way[i + 2]! - m.z) < 13,
      );
      return rope <= down
        ? { kind: 'over', left: rope, near }
        : { kind: 'up', left: down, near };
    }
    const left = Math.min(rope, this.due - t);
    return Number.isFinite(left) ? { kind: 'chase', left } : undefined;
  }

  /** On the way already, and there is time for one more after this one. */
  get more() {
    return (
      this.moving &&
      this.wanted === this.legs + 1 &&
      this.wanted < 3 &&
      this.spare() > SURE
    );
  }

  /** They run and will not get there, but S still helps. */
  get late() {
    if (!this.running || this.phase !== 'live') return false;
    const extra = this.wanted > this.legs + 1;
    if (!extra && this.moving && this.gone() > HALFWAY) return false;
    return this.spare(extra || !this.moving) < 0;
  }

  // ---------------------------------------------------------------- the end

  private move(k: number) {
    const m = this.men[k]!;
    const own = this.steered.get(k);
    if (own && this.phase === 'live') {
      // After the friend, who is a little ahead of what is known here.
      const t = Math.min(0.3, this.t - own.at);
      let vx = own.vx + (own.x + own.vx * t - m.x) * OWN.pull,
        vz = own.vz + (own.z + own.vz * t - m.z) * OWN.pull;
      const v = Math.hypot(vx, vz);
      const top = v > OWN.top ? OWN.top / v : 1;
      vx = vx * top - m.vx;
      vz = vz * top - m.vz;
      const a = Math.hypot(vx, vz),
        most = OWN.grip * STEP;
      const g = a > most ? most / a : 1;
      m.vx += vx * g;
      m.vz += vz * g;
      m.x += m.vx * STEP;
      m.z += m.vz * STEP;
      m.tx = m.x;
      m.tz = m.z;
      return;
    }
    const dx = m.tx - m.x,
      dz = m.tz - m.z;
    const d = Math.hypot(dx, dz);
    const flight = this.phase === 'flight';
    const top = flight
      ? SIDEWAYS
      : m.job === 'wait'
        ? 2
        : m.job === 'back'
          ? 4.8
          : this.skill.speed;
    const grip = 13 * STEP;
    // Until the ball is hit only the keeper moves.
    const stays = flight
      ? k !== this.keeper || this.t < SEES
      : m.job === 'hold';
    const v = stays ? 0 : Math.min(top, Math.sqrt(11 * d), d / STEP);
    const ax = (d > 1e-4 ? (dx / d) * v : 0) - m.vx,
      az = (d > 1e-4 ? (dz / d) * v : 0) - m.vz;
    const a = Math.hypot(ax, az),
      s = a > grip ? grip / a : 1;
    m.vx += ax * s;
    m.vz += az * s;
    m.x += m.vx * STEP;
    m.z += m.vz * STEP;
  }

  private end() {
    this.finish({ runs: this.legs, word: '' });
  }
  private finish(d: Done) {
    if (this.phase === 'dead') return;
    this.phase = 'dead';
    const noball = this.setup.delivery.noball;
    this.done = {
      ...d,
      extra: noball ? 'noball' : d.extra,
      stroke: this.stroke,
      word:
        d.word ||
        (d.runs
          ? d.runs === 1
            ? 'One run'
            : `${d.runs} runs`
          : this.stroke?.shot === 'block'
            ? 'Blocked'
            : 'No run'),
    };
    this.on?.({ type: 'dead' });
  }
  /** After the end the runners only walk out what they had begun. */
  private settle() {
    const { crease } = this.setup.ground;
    this.runners.forEach((r) => {
      const d = r.end * crease - r.x;
      r.v = Math.max(1.2, r.v - 4 * STEP);
      if (Math.abs(d) > 0.05)
        r.x += Math.sign(d) * Math.min(Math.abs(d), r.v * STEP);
      else r.v = 0;
    });
  }
}
