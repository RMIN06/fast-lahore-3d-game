import { Vector3 } from 'three';
import type { Mesh } from 'three';
import type { Look } from '../../../systems/input-map';
import { aimWithMouse } from '../../../state/mouse-lock';
import { Charger } from '../../../minigames/kit';
import type {
  MiniGameContext,
  MiniGameHud,
  MiniGameResult,
  Session,
  Vec3,
} from '../../../minigames/types';
import { Arrival } from '../../../minigames/sports/athlete';
import type { Athlete, Motion } from '../../../minigames/sports/athlete';
import { futsalCourt, toEdge } from '../../../minigames/sports/courts';
import {
  BALLS,
  Flight,
  STEP,
  meetPlane,
  solveLaunch,
} from '../../../minigames/sports/flight';
import type { Meeting } from '../../../minigames/sports/flight';
import { Path, carry } from '../../../minigames/sports/keeping';
import {
  CATCH,
  CHEER,
  DISMAY,
  DIVE_LEFT,
  DIVE_RIGHT,
  FUTSAL_READY,
  KEEPER_READY,
  PASS,
  PICK_UP,
  SAVE_LOW,
  SHOOT,
  THROW,
} from '../../../minigames/sports/motion';
import { Stage, clamp, ease } from '../../../minigames/sports/stage';
import { KEEPER_COLORS, kitOf, TEAM_COLORS } from './colors';
import { crossed, ruling } from './lines';
import type { Out } from './lines';
import { Marks } from './marks';
import { Pitch } from './pitch';
import {
  AWAY,
  RESTART_NAME,
  attacks,
  clockText,
  goal,
  late,
  matchSummary,
  newMatch,
  other,
  resume,
  stop,
  tick,
} from './rules';
import type { Match, RestartKind, Team } from './rules';
import {
  SKILLS,
  decide,
  keepAway,
  lane,
  newChoice,
  places,
  space,
} from './think';
import type { Asking, Body, Field, Level, Skill } from './think';

// A futsal match, 3 v 3 or 5 v 5, against students. The ball is only ever
// moved by touches: dribbling is a row of small pushes, a shot happens when the
// foot gets there, and a save when hands meet the ball.
// rules.ts keeps the time and the score, lines.ts sees when the ball is out,
// think.ts decides for the others; here it is all played.

export { KEEPER_COLORS, TEAM_COLORS };

/** How near the ball must be for a kick, and to be controlled. */
const KICK_REACH = 1.35;
const CONTROL = 0.95;
/** Two bodies are never nearer than this (m, middle to middle) ... */
const BODY = 0.6;
/** ... and give way to each other from here on. */
const ROOM = 0.75;
/** A click or release this much too early still counts (s). */
const EARLY = 0.35;
/** From letting go of the button to the ball leaving the foot (s). */
const SHOT_DELAY = 0.06;
const PASS_DELAY = 0.06;
/** Running without a key, and with Shift; the others run 4.1 to 4.8. */
const PACE = { walk: 4.2, sprint: 5.2 } as const;
/** Full time is seen for a moment before the result card comes. */
const OUTRO = 3;
const RUBBER = 0x24241f;

/** The kick a foot is on its way to. */
interface Kick {
  what: 'shot' | 'pass' | 'tackle';
  /** Where the ball shall go. */
  x: number;
  y: number;
  z: number;
  speed: number;
  /** Seconds until the foot is there. */
  wait: number;
}

export interface Man {
  /** Number in the list of all. */
  n: number;
  who: Athlete;
  team: Team;
  you: boolean;
  keeper: boolean;
  skill: Skill;
  /** Place at the kick-off for a team that attacks +a. */
  home: readonly [number, number];
  /** Hands off the ball for this long. */
  cool: number;
  /** Seconds to the next decision and to the next touch of the ball. */
  think: number;
  touch: number;
  /** How long this player has been nearer to the ball than its owner. */
  near: number;
  /** A person: how long he has not gone for a ball that is his to get. */
  lazy: number;
  /** Where to run and how fast. */
  goal: Vector3;
  top: number;
  kick: Kick;
  kicking: boolean;
  /** Keeper: time left before reacting, and the save that is on. */
  react: number;
  saving: boolean;
}

export interface MatchPlan {
  /** Two: one in front of the keeper, for two friends. */
  size: 2 | 3 | 5;
  /** Seconds of a half and how good the others are; left out: you are asked. */
  half?: number;
  level?: Level;
  /** Seconds of golden goal after a draw. */
  extra: number;
  /** Penalties, when it is still level after that. */
  shootout?: () => Session;
  /** The computer plays for you too (tests). */
  auto?: boolean;
}

/** Places at the kick-off, keeper first, for a team that attacks `dir`. */
export function formation(
  n: number,
  dir: 1 | -1,
  half: number,
): [number, number][] {
  const field: [number, number][] =
    n === 2
      ? [[0.3, 0]]
      : n === 3
        ? [
            [0.45, -3],
            [0.15, 3],
          ]
        : [
            [0.55, -4],
            [0.55, 4],
            [0.2, -2.5],
            [0.1, 2.5],
          ];
  return [
    [-dir * (half - 0.8), 0],
    ...field.map(([a, b]): [number, number] => [-dir * half * a, b * dir]),
  ];
}

const p = new Vector3(),
  q = new Vector3(),
  at = new Vector3(),
  look = new Vector3();
const meeting: Meeting = { time: 0, x: 0, y: 0, z: 0 };
const target: Vec3 = [0, 0, 0],
  v: Vec3 = [0, 0, 0],
  spin: Vec3 = [0, 0, 0];
const gone: Out = { over: 'side', s: 1, a: 0, b: 0, h: 0 };
const choice = newChoice();

const HALVES = [120, 300, 600] as const;
const LEVELS = ['easy', 'normal', 'hard'] as const;
const HELP =
  'WASD run · Shift sprint · hold and release left mouse: shoot · right mouse: pass, or ask for the ball · F tackle · E change player · Esc exit';

/** The middle of a body: in a dive it is far from the feet. */
export function hips(who: Athlete, out: Vector3) {
  const { x, z } = who.posture.hip;
  const c = Math.cos(who.yaw),
    n = Math.sin(who.yaw);
  return out.set(who.at.x + c * x + n * z, who.at.y, who.at.z - n * x + c * z);
}

export class FutsalMatch implements Session {
  readonly stage: Stage;
  readonly pitch: Pitch;
  readonly ball = new Flight(BALLS.futsal);
  readonly men: Man[] = [];
  protected readonly arrival = new Arrival();
  protected coming = false;
  readonly match: Match;
  /** The one you are now (E changes it). */
  you!: Man;
  /** What happened so far, for tests. */
  readonly tally = {
    shots: 0,
    passes: 0,
    saves: 0,
    kickin: 0,
    corner: 0,
    clearance: 0,
    free: 0,
    kickoff: 0,
    late: 0,
  };
  protected readonly bodies: Body[] = [];
  private readonly field: Field;
  private readonly goals: Float32Array;
  protected readonly shown: Mesh;
  private readonly path: Path;
  private readonly marks: Marks;
  protected readonly charger = new Charger(0.8);
  private readonly half: number;
  /** Who has the ball at the feet, and which keeper holds it. */
  protected owner: Man | undefined;
  protected holder: Man | undefined;
  /** Who kicked the ball last, and which team touched it last. */
  protected kicker: Man | undefined;
  protected last: Team = 0;
  /** Nobody has touched the ball since this restart. */
  private direct: RestartKind | undefined;
  /** Seconds a shot may still be on its way. */
  private shot = 0;
  protected holding = 0;
  protected planning = 0;
  protected sorting = 0;
  /** Of each team: who goes for the ball. */
  private readonly first: [Man | undefined, Man | undefined] = [
    undefined,
    undefined,
  ];
  /** You asked for the ball: seconds left. */
  protected call = 0;
  /** A pass clicked a little too early: seconds left, and its view. */
  private early = 0;
  private readonly earlyLook: Look = { yaw: 0, pitch: 0 };

  // A restart: who takes it and how far that is.
  protected taker: Man | undefined;
  protected job: 'ball' | 'spot' | 'down' = 'ball';
  protected carried = false;
  /** The ball rolls to its place by itself (yours to take). */
  protected homing = false;
  protected since = 0;
  protected patience = 0;

  // The ball before the present step (court metres).
  private wasA = 0;
  private wasB = 0;
  private wasH = 0;

  private message = '';
  private tone: 'us' | 'them' | 'plain' = 'plain';
  protected messageTime = 0;
  private asking: 'time' | 'level' | undefined;
  protected outro = 0;
  protected done: MiniGameResult | undefined;
  private inner: Session | undefined;
  /** Direction your player runs or looks. */
  private heading = 0;
  /** The camera follows this smoothed place; its direction is never late. */
  private readonly eye = new Vector3();
  private back = 4.5;

  constructor(
    private readonly ctx: MiniGameContext,
    private readonly plan: MatchPlan,
  ) {
    const stage = (this.stage = new Stage(
      ctx,
      futsalCourt(ctx.venue),
      11,
      true,
    ));
    this.pitch = new Pitch(stage);
    stage.watch('futsal');
    stage.equip('futsal', () => {
      const { score, clock, half } = this.match;
      return {
        left: String(score[0]),
        right: String(score[1]),
        line: `${half === 3 ? 'Extra time' : half === 2 ? '2nd half' : '1st half'}  ${clockText(clock)}`,
      };
    });
    this.half = this.pitch.half;
    this.field = {
      half: this.half,
      side: stage.court.width / 2,
      post: this.pitch.lines.post,
    };
    this.match = newMatch(plan.half ?? HALVES[0], plan.extra);
    stage.hidePlayer();
    stage.enclose();
    this.shown = stage.shop.ball('futsal');
    stage.root.add(this.shown);
    this.marks = new Marks(stage.root, AWAY);
    this.ball.floor = stage.court.y;
    this.ball.onGround = (speed) => {
      if (speed < 0.8) return;
      stage.sound('ball-bounce', this.ball, {
        ball: 'futsal',
        surface: 'turf',
        strength: clamp(speed / 8, 0.08, 0.8),
      });
      if (speed > 3)
        stage.dust.crumbs(
          this.ball.x,
          stage.court.y,
          this.ball.z,
          0.25,
          RUBBER,
          ctx.random,
        );
    };
    this.path = new Path(this.ball);
    const { size } = plan;
    for (const team of [0, 1] as const)
      for (let i = 0; i < size; i += 1) {
        const you = team === 0 && i === size - 1;
        const keeper = i === 0;
        const who = stage.athlete(
          you ? 'futsal-you' : `futsal-${team}-${i}`,
          keeper ? KEEPER_COLORS[team] : TEAM_COLORS[team],
          keeper ? KEEPER_READY : FUTSAL_READY,
          you ? 'you' : 'other',
          kitOf(team, keeper, you ? 10 : i + 1),
        );
        this.men.push({
          n: this.men.length,
          who,
          team,
          you,
          keeper,
          skill: SKILLS.normal,
          home: formation(size, 1, this.half)[i]!,
          cool: 0,
          think: 0,
          touch: 0,
          near: 0,
          lazy: 0,
          goal: new Vector3(),
          top: 0,
          kick: { what: 'pass', x: 0, y: 0, z: 0, speed: 0, wait: 0 },
          kicking: false,
          react: 0,
          saving: false,
        });
        this.bodies.push({ a: 0, b: 0, va: 0, vb: 0, team, keeper, you });
      }
    this.goals = new Float32Array(this.men.length * 2);
    this.you = this.men[size - 1]!;
    if (plan.level) this.setLevel(plan.level);
    if (!plan.half) this.asking = 'time';
    else if (!plan.level) this.asking = 'level';
    this.charger.reset(ctx.input);
    this.lineUp();
  }

  get freeMovement() {
    return this.inner?.freeMovement ?? true;
  }
  get ownsCamera() {
    return this.inner?.ownsCamera ?? true;
  }
  get pace() {
    return this.inner ? this.inner.pace : PACE;
  }

  private setLevel(level: Level) {
    // Your friends are always as good as normal students.
    for (const m of this.men) if (m.team === 1) m.skill = SKILLS[level];
  }

  /** The way a team attacks: +1 or −1 along the court. */
  protected dir(team: Team) {
    return attacks(this.match, team);
  }
  /** Does the computer move this one? */
  protected ai(m: Man) {
    return !m.you || this.plan.auto === true;
  }

  /** Who takes the kick-off. */
  protected starter(team: Team): Man {
    return team === 0
      ? this.you
      : this.men.filter((m) => m.team === 1 && !m.keeper).at(-1)!;
  }
  /** The person who may take this restart. */
  protected person(): Man {
    return this.you;
  }
  /** Does this one ask for the ball? */
  protected calling(m: Man) {
    return m.you && this.call > 0;
  }
  /** A keeper takes a clearance with the hands. */
  protected inGoal(m: Man) {
    return m.keeper;
  }
  /** Goals of your side first. */
  protected get ours(): [number, number] {
    const [a, b] = this.match.score;
    return this.you.team === 0 ? [a, b] : [b, a];
  }

  protected setBall(x: number, y: number, z: number, rolling = true) {
    const { ball, stage } = this;
    ball.place(x, y, z);
    ball.rolling = rolling;
    this.pitch.placed(ball);
    this.wasA = stage.a(x, z);
    this.wasB = stage.b(x, z);
    this.wasH = y - stage.court.y;
    this.planning = 0;
  }

  /** Who has the ball at the feet. */
  get feet() {
    return this.owner;
  }
  /** Lays the ball down somewhere (court metres), free for everybody. */
  drop(a: number, b: number) {
    this.owner = undefined;
    this.stage.p(a, b, this.ball.spec.radius, p);
    this.setBall(p.x, p.y, p.z);
  }

  private letGo() {
    this.owner = this.holder = this.taker = this.kicker = undefined;
    this.first[0] = this.first[1] = undefined;
    this.carried = this.homing = false;
    this.shot = this.since = this.patience = 0;
    this.direct = undefined;
    for (const m of this.men) {
      m.kicking = false;
      m.near = m.touch = 0;
      m.react = 0;
    }
  }

  /** Everybody to their places for a kick-off. */
  protected lineUp() {
    const { stage, ball, match, ctx, half } = this;
    const team = match.kickoff;
    this.letGo();
    stage.p(0, 0, ball.spec.radius, p);
    this.setBall(p.x, p.y, p.z);
    const taker = this.starter(team);
    for (const m of this.men) {
      const dir = this.dir(m.team);
      const a = m === taker ? -dir * 1.1 : m.home[0] * dir,
        b = m === taker ? 0 : m.home[1] * dir;
      stage.p(a, b, 0, p);
      m.who.place(p.x, stage.court.y, p.z, stage.yawTo(a, b, 0, 0));
      m.goal.copy(p);
      m.cool = 0;
      m.think = ctx.random() * 0.3;
      m.saving = false;
      m.top = 0;
      if (m.you) {
        ctx.player.teleport([p.x, stage.court.y, p.z]);
        // Look at the goal you attack.
        const yaw = stage.yawTo(a, b, dir * half, 0);
        ctx.player.setYaw(yaw);
        this.heading = yaw;
        this.eye.copy(p);
      }
    }
    stop(match, 'kickoff', team, 0, 0).ready = true;
    this.tally.kickoff += 1;
    this.taker = taker;
    taker.think = 0.8 + ctx.random() * 0.5;
    this.back = 4.5;
    this.camera(0, ctx.player.yaw(), 0, at, look);
    stage.cutTo(at, look);
  }

  protected say(
    text: string,
    tone: 'us' | 'them' | 'plain' = 'plain',
    time = 2.2,
  ) {
    this.message = text;
    this.tone = tone;
    this.messageTime = time;
  }
  protected whistle(strength = 0.6, long = false) {
    this.stage.sound(long ? 'whistle-long' : 'whistle', this.ball, {
      strength,
    });
  }

  // --------------------------------------------------------------- restarts

  protected awarded(kind: RestartKind, team: Team, why = '') {
    const ours = team === this.you.team;
    const name = RESTART_NAME[kind];
    this.say(
      `${why ? why + name.toLowerCase() : name} ${ours ? 'for you' : 'for them'}`,
      ours ? 'us' : 'them',
    );
  }

  /** The referee stopped play: the ball goes to `team` at (a, b). */
  protected award(kind: RestartKind, team: Team, a: number, b: number) {
    const { match, men } = this;
    this.letGo();
    stop(match, kind, team, a, b);
    this.tally[kind] += 1;
    this.job = 'ball';
    this.whistle(kind === 'kickin' ? 0.45 : 0.6);
    this.awarded(kind, team);
    if (kind === 'clearance')
      this.taker = men.find((m) => m.team === team && m.keeper);
    else {
      this.stage.p(a, b, 0, p);
      let best: Man | undefined,
        least = Infinity;
      for (const m of men) {
        if (m.team !== team || m.keeper) continue;
        // You take it when you are about as near as the others.
        const d = this.distance(m, p.x, p.z) - (m.you && !this.ai(m) ? 3 : 0);
        if (d < least) {
          least = d;
          best = m;
        }
      }
      this.taker = best;
    }
    for (const m of men) m.think = this.ctx.random() * 0.2;
    this.sorting = 0;
  }

  /** The ball has been kicked: everything goes on. */
  private live(by: Man) {
    const r = this.match.restart;
    if (!r) return;
    this.direct = r.kind;
    this.stage.p(r.a, r.b, 0, p);
    // Who stood too near has no use of it.
    for (const m of this.men)
      if (m.team !== r.team && this.distance(m, p.x, p.z) < AWAY - 0.4)
        m.cool = 0.8;
    by.cool = r.kind === 'kickoff' ? 0.5 : 1.2;
    this.last = by.team;
    this.taker = undefined;
    this.carried = this.homing = false;
    this.sorting = 0;
    resume(this.match);
  }

  private ready() {
    const { match, ctx } = this;
    const r = match.restart!;
    this.homing = this.carried = false;
    r.ready = true;
    if (this.taker) this.taker.think = 0.5 + ctx.random() * 0.8;
  }

  /** Round the goal, not through its net. */
  private round(m: Man, x: number, z: number, out: Vector3) {
    const { stage, half } = this;
    const side = this.field.post + 0.75;
    const a = stage.a(x, z),
      b = stage.b(x, z);
    const ma = stage.a(m.who.at.x, m.who.at.z),
      mb = stage.b(m.who.at.x, m.who.at.z);
    out.set(x, 0, z);
    const s = Math.sign(Math.abs(a) > Math.abs(ma) ? a : ma) || 1;
    const behind = (n: number) => n * s > half - 0.05;
    if (!behind(a) && !behind(ma)) return out;
    const e = Math.sign(behind(a) ? b || mb || 1 : mb || 1);
    if (behind(a) && !behind(ma) && Math.abs(b) < side && mb * e < side - 0.15)
      return stage.p(s * (half - 0.35), e * side, 0, out);
    if (!behind(a) && behind(ma) && mb * e < side - 0.15)
      return stage.p(ma, e * side, 0, out);
    return out;
  }

  /** Fetching the ball and putting it down. */
  private fetch(dt: number) {
    const { stage, ball, match, men } = this;
    const r = match.restart!;
    this.since += dt;
    stage.p(r.a, r.b, ball.spec.radius, q);
    const sx = q.x,
      sy = q.y,
      sz = q.z;
    const you = this.person();
    const yours =
      r.team === you.team &&
      r.kind !== 'clearance' &&
      !this.ai(you) &&
      !this.carried;
    if (yours) {
      const d = this.distance(you, sx, sz);
      if (d < 1.6 && this.job === 'ball') this.taker = you;
      if (this.taker === you && !this.homing) {
        if (d < 1.6 || this.distance(you) < 1.1) this.homing = true;
        else {
          const to = you.who;
          const closing =
            (to.vx * (sx - to.at.x) + to.vz * (sz - to.at.z)) / (d || 1);
          this.patience += closing > 1.2 ? 0 : dt;
          if (this.patience > 1.6) {
            // You have something better to do: a friend takes it.
            let least = Infinity;
            for (const m of men)
              if (m.team === r.team && !m.you && !m.keeper) {
                const n = this.distance(m, sx, sz);
                if (n < least) {
                  least = n;
                  this.taker = m;
                }
              }
          }
        }
      }
    }
    const m = this.taker!;
    const hands = r.kind === 'clearance' && this.inGoal(m);
    // Far behind the goal or over the fence: it comes back by itself.
    if (this.pitch.lost(ball) || (this.since > 7 && !this.carried))
      this.homing = true;
    // A person does not pick it up: it comes to him.
    if (!this.ai(m) && (hands || this.carried)) {
      if (hands && this.carried) return this.keeps(m);
      this.homing = true;
      this.carried = false;
    }
    if (this.homing) {
      if (this.ai(m) && !hands) {
        m.who.go(dt, sx, sz + 0.5, 4.8, 12);
        this.turn(m, dt, sx, sz);
      }
      if (hands) q.set(m.who.at.x, sy, m.who.at.z);
      const dx = q.x - ball.x,
        dz = q.z - ball.z,
        d = Math.hypot(dx, dz);
      const go = Math.min(d, clamp(d * 2.5, 1.5, 7) * dt);
      if (hands ? d < 0.8 : d < 0.03) {
        if (hands) {
          this.homing = false;
          this.takeUp(m);
        } else {
          this.setBall(sx, sy, sz);
          this.ready();
        }
        return;
      }
      const x = ball.x + (dx / d) * go,
        z = ball.z + (dz / d) * go;
      const y = ball.y + (sy - ball.y) * Math.min(1, dt * 6);
      ball.place(x, y, z);
      ball.vx = (dx / d) * (go / Math.max(dt, 1e-3));
      ball.vz = (dz / d) * (go / Math.max(dt, 1e-3));
      return;
    }
    if (!this.ai(m)) return;
    this.errand(m, dt, sx, sy, sz);
  }

  private takeUp(m: Man) {
    this.carried = true;
    this.job = 'spot';
    this.stage.sound('ball-catch', this.ball, { strength: 0.3 });
    if (m.keeper) this.last = m.team;
  }

  /** The keeper stands ready with the ball in the hands. */
  private keeps(m: Man) {
    this.ready();
    this.holder = m;
    this.holding = 0.5 + this.ctx.random() * 0.8;
  }

  /** The computer's taker: to the ball, to the place, down with it. */
  private errand(m: Man, dt: number, sx: number, sy: number, sz: number) {
    const { stage, ball, match } = this;
    const r = match.restart!;
    const { who } = m;
    who.look.set(ball.x, ball.y, ball.z);
    if (this.job === 'ball') {
      const d = this.distance(m);
      const low = ball.y - stage.court.y < 1.1;
      if (who.motion === PICK_UP) {
        who.push(dt, 0, 0);
        who.aim.set(ball.x, ball.y, ball.z);
        // The ball lies still under the hands.
        const k = Math.min(1, dt * 10);
        ball.vx -= ball.vx * k;
        ball.vz -= ball.vz * k;
        if (who.untilContact <= 0) {
          if (d < 1.4) this.takeUp(m);
          else who.motion = undefined;
        }
      } else if (d < 0.85 && low && ball.speed < 4) {
        who.playFor(PICK_UP, 0.22);
        who.aiming = true;
      } else {
        this.round(m, ball.x + ball.vx * 0.25, ball.z + ball.vz * 0.25, p);
        const near = p.x === ball.x + ball.vx * 0.25;
        const dx = p.x - who.at.x,
          dz = p.z - who.at.z,
          l = Math.hypot(dx, dz) || 1;
        const k = near ? Math.max(0, l - 0.45) / l : 1;
        who.go(dt, who.at.x + dx * k, who.at.z + dz * k, 4.9, 12);
        this.turn(m, dt, ball.x, ball.z);
      }
      return;
    }
    // Stand outside the line, looking in; the keeper in front of the goal.
    const dir = this.dir(m.team);
    const e = Math.sign(r.b) || 1,
      s = Math.sign(r.a) || 1;
    if (r.kind === 'clearance') stage.p(-dir * (this.half - 1.6), 0, 0, q);
    else if (r.kind === 'corner') stage.p(r.a + s * 0.34, r.b + e * 0.34, 0, q);
    else if (r.kind === 'kickin') stage.p(r.a, r.b + e * 0.5, 0, q);
    else stage.p(r.a - dir * 0.55, r.b, 0, q);
    const gx = q.x,
      gz = q.z;
    if (this.job === 'spot') {
      this.round(m, gx, gz, p);
      const left = who.go(dt, p.x, p.z, 4.2, 12);
      if (left > 0.6) this.turn(m, dt, p.x, p.z);
      else this.turn(m, dt, sx, sz, true);
      const there = p.x === gx && p.z === gz && left < 0.22;
      if (r.kind === 'clearance') {
        if (!there && this.since < 9) return;
        this.keeps(m);
        return;
      }
      if (there || this.since > 9) {
        this.job = 'down';
        who.playFor(PICK_UP, 0.3);
        who.aiming = true;
      }
      return;
    }
    who.push(dt, 0, 0);
    this.turn(m, dt, sx, sz, true);
    who.aim.set(sx, sy, sz);
    if (who.untilContact <= 0 || !who.busy) {
      this.setBall(sx, sy, sz);
      this.ready();
    }
  }

  private turn(m: Man, dt: number, x: number, z: number, still = false) {
    const { who } = m;
    const run = !still && who.vx * who.vx + who.vz * who.vz > 1.4;
    who.face(
      dt,
      run
        ? Math.atan2(-who.vx, -who.vz)
        : Math.atan2(-(x - who.at.x), -(z - who.at.z)),
      10,
    );
  }

  /** The ball lies ready and one of the computer's players kicks it. */
  private take(m: Man, dt: number) {
    const { ball, match, ctx, stage } = this;
    const r = match.restart!;
    const { who } = m;
    who.look.set(ball.x, ball.y, ball.z);
    if (m.kicking) {
      who.push(dt, 0, 0);
      return;
    }
    const d = this.distance(m);
    if (d > 0.75) {
      const k = (d - 0.5) / d;
      who.go(
        dt,
        who.at.x + (ball.x - who.at.x) * k,
        who.at.z + (ball.z - who.at.z) * k,
        3.4,
        12,
      );
    } else who.push(dt, 0, 0);
    this.turn(m, dt, ball.x, ball.z, true);
    m.think -= dt;
    if (m.think > 0 || d > 1.1) return;
    m.think = 0.2;
    const dir = this.dir(m.team);
    this.ask.dead = true;
    this.ask.noShot = r.kind === 'kickin' || r.kind === 'kickoff';
    decide(
      this.field,
      this.bodies,
      m.n,
      r.a,
      r.b,
      dir,
      m.skill,
      this.ask,
      ctx.random,
      choice,
    );
    // Wait a moment for somebody to get free, but not for four seconds.
    if (choice.value < 1.05 && this.waited(dt) < 1.6) return;
    if (choice.value === -Infinity) {
      // Nobody at a good distance: towards the middle, up the court.
      stage.p(r.a + dir * 5, r.b * 0.3, ball.spec.radius, p);
      this.swing(m, PASS, 'pass', 0.2, p.x, p.y, p.z, 9);
    } else this.does(m);
  }
  /** Seconds the ball has been lying ready. */
  private waited(dt: number) {
    this.patience += dt + 0.2;
    return this.patience;
  }
  private readonly ask: Asking = {
    dead: false,
    noShot: false,
    clock: 0,
    call: false,
  };

  // ------------------------------------------------------------------- kicks

  protected distance(m: Man, x = this.ball.x, z = this.ball.z) {
    return Math.hypot(x - m.who.at.x, z - m.who.at.z);
  }

  /** Somebody of a team has touched the ball. */
  private touched(m: Man) {
    this.last = m.team;
    if (m === this.kicker) return;
    this.direct = undefined;
    this.shot = 0;
  }

  /** Swing the foot; the ball leaves when it arrives. */
  protected swing(
    m: Man,
    motion: Motion,
    what: Kick['what'],
    soon: number,
    x: number,
    y: number,
    z: number,
    speed: number,
  ) {
    const { kick } = m;
    kick.what = what;
    kick.x = x;
    kick.y = y;
    kick.z = z;
    kick.speed = speed;
    kick.wait = soon;
    m.kicking = true;
    m.who.playFor(motion, Math.max(soon, 0.05));
    m.who.aiming = true;
    m.who.aim.set(this.ball.x, this.ball.y, this.ball.z);
  }

  /** The foot is there. */
  private strike(m: Man) {
    const { ball, stage, match } = this;
    m.kicking = false;
    if (m.kick.what === 'tackle') return this.stab(m);
    m.cool = 0.5;
    if (
      this.distance(m) > KICK_REACH + 0.2 ||
      ball.y - stage.court.y > 1.2 ||
      this.holder ||
      this.carried
    )
      return;
    const { x, y, z, speed, what } = m.kick;
    const dx = x - ball.x,
      dz = z - ball.z,
      d = Math.hypot(dx, dz) || 1;
    const shot = what === 'shot';
    const time = Math.max(0.06, d / speed);
    const ground = y - stage.court.y < ball.spec.radius + 0.02;
    if (!shot || (ground && time > 0.5)) {
      ball.launch((dx / d) * speed, 0, (dz / d) * speed);
      ball.y = Math.max(ball.y, stage.court.y + ball.spec.radius);
      ball.rolling = ball.y - stage.court.y < ball.spec.radius + 0.03;
    } else {
      // Solved with drag and spin, so it goes where the mark is.
      target[0] = x;
      target[1] = y;
      target[2] = z;
      spin[0] = (dz / d) * 7;
      spin[1] = 0;
      spin[2] = (-dx / d) * 7;
      solveLaunch(ball, target, time, v, spin);
      ball.launch(v[0], v[1], v[2], spin[0], spin[1], spin[2]);
    }
    this.owner = undefined;
    this.kicker = m;
    this.touched(m);
    this.direct = undefined;
    this.planning = 0;
    if (match.restart) this.live(m);
    this.shot = shot ? 1.8 : 0;
    this.tally[shot ? 'shots' : 'passes'] += 1;
    stage.sound('ball-kick', ball, { strength: clamp(speed / 15, 0.3, 1) });
    if (shot)
      stage.dust.crumbs(
        ball.x,
        stage.court.y,
        ball.z,
        0.6,
        RUBBER,
        this.ctx.random,
      );
  }

  /** Your foot goes for the ball: right place and moment, and it is yours. */
  protected stab(m: Man, d = this.distance(m)) {
    const { ball, stage, owner } = this;
    m.cool = 0.35;
    if (d > 1.35 || ball.y - stage.court.y > 0.6 || this.holder) return;
    if (owner && owner.team !== m.team) {
      // Not through the other one's body.
      if (d > this.distance(owner) + 0.6) return;
      owner.cool = 0.8;
      owner.kicking = false;
    } else if (owner) return;
    m.cool = 0;
    m.near = 0;
    this.owner = m;
    m.touch = 0;
    this.kicker = undefined;
    this.touched(m);
    stage.sound('ball-kick', ball, { strength: 0.4 });
  }

  /** Is a shot still on its way when the time runs out? */
  private get flying() {
    if (this.shot <= 0 || this.owner || this.holder || !this.kicker)
      return false;
    const { u } = this.stage.court;
    const to =
      (this.ball.vx * u[0] + this.ball.vz * u[1]) * this.dir(this.last);
    return to > 3;
  }

  // -------------------------------------------------------------------- you

  /** Camera and the point it looks at, for a view. */
  view(yaw: number, pitch: number, from: Vector3, to: Vector3) {
    this.camera(0, yaw, pitch, from, to);
  }

  /** Where the middle of the picture points: goal, ground or fence. */
  private aimAt(yaw: number, pitch: number, out: Vector3) {
    const { stage, half } = this;
    const { lines } = this.pitch;
    this.camera(0, yaw, pitch, at, look);
    const y0 = at.y - stage.court.y;
    const a0 = stage.a(at.x, at.z),
      b0 = stage.b(at.x, at.z);
    const da = stage.a(look.x, look.z) - a0,
      db = stage.b(look.x, look.z) - b0,
      dy = look.y - at.y;
    const r = lines.r;
    let t = Infinity,
      h = r;
    if (dy < -1e-4) t = (r - y0) / dy;
    // The mouth of the goal and a little around it.
    if (Math.abs(da) > 1e-4) {
      const g = (Math.sign(da) * half - a0) / da;
      const b = b0 + db * g,
        y = y0 + dy * g;
      if (
        g > 0 &&
        g < t &&
        Math.abs(b) < lines.post + 1.2 &&
        y < lines.bar + 1.2
      ) {
        t = g;
        h = Math.max(r, y);
      }
    }
    const far = toEdge(stage.court, a0, b0, da, db);
    if (far < t) {
      t = far;
      h = clamp(y0 + dy * far, r, 5);
    }
    return stage.p(a0 + da * t, b0 + db * t, h, out);
  }

  /** The friend you look at: the smallest angle wins. */
  private mateAt(yaw: number): Man | undefined {
    const { you } = this;
    let best: Man | undefined,
      least = Infinity;
    for (const m of this.men) {
      if (m.team !== you.team || m === you) continue;
      const dx = m.who.at.x - you.who.at.x,
        dz = m.who.at.z - you.who.at.z;
      const d = Math.hypot(dx, dz) || 1;
      const off = Math.acos(
        clamp((-dx * Math.sin(yaw) - dz * Math.cos(yaw)) / d, -1, 1),
      );
      // Back to the keeper only when you really look there.
      const n = off + d * 0.012 + (m.keeper ? 0.5 : 0);
      if (n < least) {
        least = n;
        best = m;
      }
    }
    return best;
  }

  /** May you kick the ball now? */
  private get reach() {
    const { you, match, ball, owner } = this;
    if (you.kicking || this.holder || this.carried || you.cool > 0.6)
      return false;
    if (ball.y - this.stage.court.y > 1.1) return false;
    const d = this.distance(you);
    const r = match.restart;
    if (match.phase === 'restart')
      return Boolean(
        r!.ready &&
        r!.team === you.team &&
        d < KICK_REACH + 0.25 &&
        !this.kicks(you.team),
      );
    if (match.phase !== 'play') return false;
    return d < (owner && owner.team !== you.team ? CONTROL : KICK_REACH);
  }
  protected kicks(team: Team) {
    for (const m of this.men) if (m.kicking && m.team === team) return true;
    return false;
  }

  protected controls(dt: number) {
    const { ctx, you, ball, match, stage } = this;
    const { who } = you;
    const { input } = ctx;
    if (this.plan.auto) {
      this.eye.copy(who.at);
      return;
    }
    const f = ctx.player.feet();
    who.follow(dt, f[0], f[2]);
    const yaw = ctx.player.yaw();
    const speed = Math.hypot(who.vx, who.vz);
    this.eye.lerp(p.set(f[0], stage.court.y, f[2]), ease(18, dt));
    this.call = Math.max(0, this.call - dt);
    const playing = match.phase === 'play' || match.phase === 'restart';

    const can = playing && this.reach;
    // The ball is seen where it was at the end of the last frame.
    const keep = EARLY + dt;
    const shot = this.charger.fire(input, can, keep);
    const click = input.take('secondary', keep);
    if (click && playing) {
      this.early = EARLY - click.ago + dt;
      this.earlyLook.yaw = click.yaw;
      this.earlyLook.pitch = click.pitch;
      if (!can && this.owner?.team === you.team) this.call = 1.5;
    }
    if (shot && can) {
      this.aimAt(shot.yaw, shot.pitch, p);
      this.early = 0;
      this.swing(
        you,
        SHOOT,
        'shot',
        Math.max(0, SHOT_DELAY - shot.ago),
        p.x,
        p.y,
        p.z,
        7.5 + 9 * shot.power,
      );
    } else if (this.early > 0 && can) {
      const mate = this.mateAt(this.earlyLook.yaw);
      const ago = click ? click.ago : 0;
      this.early = 0;
      if (mate) this.passTo(you, mate, Math.max(0, PASS_DELAY - ago));
    } else {
      this.early -= dt;
      const stabs =
        input.take('tackle', 0.1) ??
        (click && this.owner && this.owner.team !== you.team
          ? click
          : undefined);
      if (
        stabs &&
        match.phase === 'play' &&
        !you.kicking &&
        you.cool <= 0 &&
        this.owner !== you
      )
        this.swing(
          you,
          PASS,
          'tackle',
          Math.max(0, 0.08 - stabs.ago),
          ball.x,
          ball.y,
          ball.z,
          0,
        );
    }
    if (input.take('interact') && playing) this.change();
    // Leg back while the button is held and the ball is at the feet.
    if (this.charger.value > 0.12 && can && speed < 1.5 && !who.busy)
      who.windUp(SHOOT, 0.12);
    else if (who.waiting && (this.charger.value === 0 || speed > 2.5))
      who.relax();

    // The body turns where it runs; for a kick it turns where you look.
    if (this.charger.value > 0 || you.kicking || speed < 0.8)
      this.heading = yaw;
    else this.heading = Math.atan2(-who.vx, -who.vz);
    this.you.who.face(dt, this.heading, 14);
    this.you.who.look.set(ball.x, ball.y, ball.z);
  }

  /** E: you go on as the friend nearest to the ball. */
  protected change() {
    const { men, you, ctx } = this;
    if (you.kicking || (this.match.restart && this.taker === you)) return;
    let best: Man | undefined,
      least = Infinity;
    for (const m of men) {
      if (m.team !== 0 || m === you || m.keeper || m === this.taker) continue;
      const d = this.distance(m);
      if (d < least) {
        least = d;
        best = m;
      }
    }
    if (!best) return;
    you.you = false;
    best.you = true;
    this.bodies[you.n]!.you = false;
    this.bodies[best.n]!.you = true;
    you.who.relax();
    you.goal.copy(you.who.at);
    you.top = 3;
    you.think = 0.1;
    this.you = best;
    best.lazy = 0;
    ctx.player.teleport([best.who.at.x, this.stage.court.y, best.who.at.z]);
    this.sorting = 0;
  }

  /** Pass along the ground to a team-mate, a little ahead of the run. */
  private passTo(m: Man, mate: Man, soon: number) {
    const { ball, stage } = this;
    const far = Math.hypot(mate.who.at.x - ball.x, mate.who.at.z - ball.z);
    const speed = clamp(6 + far * 0.42, 7, 12);
    const t = far / speed + soon;
    this.swing(
      m,
      PASS,
      'pass',
      soon,
      mate.who.at.x + mate.who.vx * t * 0.8,
      stage.court.y + ball.spec.radius,
      mate.who.at.z + mate.who.vz * t * 0.8,
      speed,
    );
  }

  /** A computer player does what `choice` says. */
  private does(m: Man) {
    const { stage, ball, ctx } = this;
    if (choice.what === 'shoot') {
      stage.p(choice.a, choice.b, Math.max(ball.spec.radius, choice.h), p);
      this.swing(m, SHOOT, 'shot', 0.24, p.x, p.y, p.z, choice.speed);
    } else if (choice.what === 'pass') {
      stage.p(choice.a, choice.b, ball.spec.radius, p);
      // Not everybody hits it straight.
      const turn = (ctx.random() - 0.5) * 2 * m.skill.pass;
      const dx = p.x - ball.x,
        dz = p.z - ball.z;
      this.swing(
        m,
        PASS,
        'pass',
        0.2,
        ball.x + dx - dz * turn,
        p.y,
        ball.z + dz + dx * turn,
        choice.speed,
      );
    } else {
      stage.p(choice.a, choice.b, 0, m.goal);
      m.top = m.skill.run * 0.96;
    }
  }

  // ----------------------------------------------------------------- control

  /** Who has the ball at the feet now. */
  private settle(dt: number) {
    const { ball, men, stage } = this;
    const low = ball.y - stage.court.y < 0.55 && this.pitch.inside === 0;
    if (
      this.owner &&
      (!low || this.distance(this.owner) > 1.25 || this.owner.kicking)
    )
      this.owner = undefined;
    const old = this.owner;
    const mine = old ? this.distance(old) : Infinity;
    let best: Man | undefined,
      least = Infinity;
    for (const m of men) {
      if (m.cool > 0 || m.kicking || m.keeper) continue;
      const d = this.distance(m);
      if (
        old &&
        m !== old &&
        m.team !== old.team &&
        d < 0.85 &&
        d < mine + 0.12
      )
        m.near += dt;
      else m.near = Math.max(0, m.near - dt);
      // A fast ball is only met by a foot that is right there.
      const rel = Math.hypot(ball.vx - m.who.vx, ball.vz - m.who.vz);
      const meets = this.first[m.team] === m || !this.ai(m);
      const reach = CONTROL - (meets ? 0.03 : 0.07) * Math.max(0, rel - 3);
      if (d < reach && d < least) {
        least = d;
        best = m;
      }
    }
    if (!low || this.holder) return;
    if (!old) {
      if (!best) return;
      // A hard ball cannot be stopped dead: it is only slowed.
      const { who } = best;
      const rel = Math.hypot(ball.vx - who.vx, ball.vz - who.vz);
      if (rel > 12) return;
      if (rel > 3.5) {
        ball.vx = who.vx + (ball.vx - who.vx) * 0.2;
        ball.vz = who.vz + (ball.vz - who.vz) * 0.2;
        stage.sound('ball-kick', ball, { strength: 0.16 });
      }
      this.owner = best;
      this.touched(best);
      best.touch = 0.06;
      best.think = this.ai(best)
        ? best.skill.think * (0.5 + this.ctx.random() * 0.7)
        : 0;
      return;
    }
    // A tackle: somebody of the other side was nearer for long enough.
    for (const m of men)
      if (m.near > (this.ai(m) ? m.skill.tackle : 0.45)) {
        m.near = 0;
        old.cool = 0.7;
        this.owner = m;
        this.touched(m);
        m.touch = 0;
        m.think = 0.2;
        stage.sound('ball-kick', ball, { strength: 0.3 });
        return;
      }
  }

  /** Small pushes that keep the ball half a metre ahead. */
  protected dribble(m: Man, dt: number) {
    const { ball, stage } = this;
    const { who } = m;
    const s = Math.hypot(who.vx, who.vz);
    const rx = ball.x - who.at.x,
      rz = ball.z - who.at.z;
    this.last = m.team;
    m.touch -= dt;
    if (s < 0.7) {
      // Standing: the sole keeps it in front of the foot.
      const dx = who.at.x - Math.sin(who.yaw) * 0.46 - ball.x,
        dz = who.at.z - Math.cos(who.yaw) * 0.46 - ball.z;
      const d = Math.hypot(dx, dz);
      const want = d < 0.05 ? 0 : Math.min(3.2, d * 7);
      const k = Math.min(1, dt * 14);
      ball.vx += ((d > 0 ? (dx / d) * want : 0) - ball.vx) * k;
      ball.vz += ((d > 0 ? (dz / d) * want : 0) - ball.vz) * k;
      ball.rolling = ball.y - stage.court.y < 0.12;
      return;
    }
    const ux = who.vx / s,
      uz = who.vz / s;
    const ahead = rx * ux + rz * uz,
      aside = -rx * uz + rz * ux;
    if (m.touch > 0 && Math.abs(aside) < 0.3 && ahead > 0.2) return;
    const T = 0.3;
    if (m.touch > T - 0.06) return;
    const wx = who.at.x + who.vx * T + ux * 0.5,
      wz = who.at.z + who.vz * T + uz * 0.5;
    let vx = (wx - ball.x) / T,
      vz = (wz - ball.z) / T;
    const fast = Math.hypot(vx, vz),
      most = s + 3.8;
    if (fast > most) {
      vx *= most / fast;
      vz *= most / fast;
    }
    ball.vx = vx * 1.04;
    ball.vz = vz * 1.04;
    ball.rolling = ball.y - stage.court.y < 0.13;
    m.touch = T;
    stage.sound('ball-kick', ball, { strength: 0.1 });
  }

  // ------------------------------------------------------------------ brains

  /** Everybody as think.ts sees them. */
  protected sense() {
    const { stage } = this;
    const { u, v: w } = stage.court;
    for (const m of this.men) {
      const { who } = m,
        o = this.bodies[m.n]!;
      o.a = stage.a(who.at.x, who.at.z);
      o.b = stage.b(who.at.x, who.at.z);
      o.va = who.vx * u[0] + who.vz * u[1];
      o.vb = who.vx * w[0] + who.vz * w[1];
    }
  }

  /** Seconds until somebody can be at the ball. */
  private timeTo(m: Man) {
    const { path, stage } = this;
    const { at: here } = m.who;
    const i = path.meet(
      here.x,
      here.z,
      m.skill.chase,
      stage.court.y + 0.6,
      0.05,
    );
    const d = Math.hypot(
      path.at[i * 3]! - here.x,
      path.at[i * 3 + 2]! - here.z,
    );
    return Math.max(i * path.gap, d / m.skill.chase);
  }

  /** Who goes for the ball in each team, and where the others go. */
  private sort() {
    const { men, match, owner, holder, stage, ball, goals, first } = this;
    const r = match.phase === 'restart' ? match.restart! : undefined;
    const soon: [number, number] = [Infinity, Infinity];
    for (const team of [0, 1] as const) {
      const old = first[team];
      let best: Man | undefined,
        least = Infinity;
      if (r) best = r.team === team ? this.taker : undefined;
      else if (owner?.team === team) best = owner;
      else if (holder) best = undefined;
      else
        for (const m of men) {
          if (m.team !== team || m.keeper) continue;
          // You go yourself, or a friend does when you do not.
          if (m.you && !this.ai(m) && m.lazy > 0.5) continue;
          let t = this.timeTo(m);
          if (owner) {
            // Best from between the ball and the own goal.
            const o = this.bodies[m.n]!;
            t = this.distance(m) / m.skill.chase;
            if ((o.a - stage.a(ball.x, ball.z)) * this.dir(team) > 0.4)
              t += 0.45;
          }
          if (m === old) t -= 0.3;
          if (t < least) {
            least = t;
            best = m;
          }
        }
      first[team] = best;
      soon[team] = least;
    }
    const having: Team = r
      ? r.team
      : owner
        ? owner.team
        : holder
          ? holder.team
          : soon[0] < soon[1]
            ? 0
            : 1;
    const a = r ? r.a : stage.a(ball.x, ball.z),
      b = r ? r.b : stage.b(ball.x, ball.z);
    for (const team of [0, 1] as const) {
      const dir = this.dir(team);
      places(
        this.field,
        this.bodies,
        team,
        first[team]?.n ?? -1,
        team === having,
        a,
        b,
        dir,
        goals,
      );
      for (const m of men) {
        if (m.team !== team || m.keeper || m === first[team]) continue;
        const i = m.n;
        if (r?.kind === 'kickoff')
          goals[i * 2] = Math.min(goals[i * 2]! * dir, -0.6) * dir;
        if (r && r.team !== team) keepAway(goals, i, r.a, r.b, AWAY + 0.2, dir);
        // Their keeper has it in the hands: nobody stands at his feet.
        if (holder && holder.team !== team)
          keepAway(goals, i, a, b, AWAY + 0.5, dir);
        if (r?.kind === 'kickoff')
          goals[i * 2] = Math.min(goals[i * 2]! * dir, -0.6) * dir;
        stage.p(
          clamp(goals[i * 2]!, -this.half + 0.6, this.half - 0.6),
          clamp(goals[i * 2 + 1]!, -this.field.side, this.field.side),
          0,
          m.goal,
        );
        m.top = m.skill.run;
      }
    }
  }

  private brain(m: Man, dt: number) {
    const { stage, ball, ctx, match, owner } = this;
    const { who } = m;
    m.think -= dt;
    who.look.set(ball.x, ball.y, ball.z);
    if (match.phase === 'play' && owner === m) {
      if (m.think <= 0 && !m.kicking) {
        m.think = m.skill.think * (0.8 + ctx.random() * 0.4);
        const { ask } = this;
        ask.dead = false;
        ask.noShot = false;
        ask.clock = match.clock;
        ask.call = this.men.some((o) => o.team === m.team && this.calling(o));
        decide(
          this.field,
          this.bodies,
          m.n,
          stage.a(ball.x, ball.z),
          stage.b(ball.x, ball.z),
          this.dir(m.team),
          m.skill,
          ask,
          ctx.random,
          choice,
        );
        this.does(m);
      }
    } else if (
      match.phase === 'play' &&
      m === this.first[m.team] &&
      !this.holder
    ) {
      m.top = m.skill.chase;
      if (owner && owner.team !== m.team) {
        // Stay between the ball and the own goal, then step in.
        stage.p(-this.dir(m.team) * this.half, 0, 0, p);
        const dx = p.x - ball.x,
          dz = p.z - ball.z,
          l = Math.hypot(dx, dz) || 1;
        if (m.think <= 0) {
          const step = ctx.random() < 0.68;
          m.think = (step ? 0.7 : 0.45) + ctx.random() * 0.4;
          m.react = step ? 1 : 0;
        }
        const off = m.react > 0 ? 0.12 : 1.1;
        m.goal.set(
          ball.x + owner.who.vx * 0.2 + (dx / l) * off,
          0,
          ball.z + owner.who.vz * 0.2 + (dz / l) * off,
        );
      } else {
        const i = this.path.meet(
          who.at.x,
          who.at.z,
          m.skill.chase,
          stage.court.y + 0.6,
          0.05,
        );
        m.goal.fromArray(this.path.at, i * 3);
      }
    }
    let gx = m.goal.x,
      gz = m.goal.z;
    // Room for the others.
    for (const o of this.men) {
      if (o === m) continue;
      const dx = who.at.x - o.who.at.x,
        dz = who.at.z - o.who.at.z,
        d = Math.hypot(dx, dz);
      if (d < 0.8 && d > 1e-3) {
        const k = (0.8 - d) * (owner === m ? 0.6 : 1.6);
        gx += (dx / d) * k;
        gz += (dz / d) * k;
      }
    }
    const left = who.go(dt, gx, gz, m.kicking ? 1.6 : m.top, 11);
    const v2 = who.vx * who.vx + who.vz * who.vz;
    const face = m.kicking
      ? Math.atan2(-(m.kick.x - who.at.x), -(m.kick.z - who.at.z))
      : v2 > 1.4 && left > 0.4
        ? Math.atan2(-who.vx, -who.vz)
        : Math.atan2(-(ball.x - who.at.x), -(ball.z - who.at.z));
    who.face(dt, face, 9);
  }

  /**
   * Nobody stands inside somebody else. From `ROOM` on they give way softly,
   * nearer than `BODY` at once. You are never pushed: the others step aside.
   */
  private apart(dt: number) {
    const { men } = this;
    const soft = 1 - Math.exp(-dt * 10);
    for (let round = 0; round < 6; round += 1)
      for (let i = 0; i < men.length; i += 1)
        for (let j = i + 1; j < men.length; j += 1) {
          const a = men[i]!.who,
            b = men[j]!.who;
          hips(a, p);
          hips(b, q);
          let dx = q.x - p.x,
            dz = q.z - p.z;
          let d = Math.hypot(dx, dz);
          if (d >= ROOM) continue;
          if (d < 1e-3) {
            dx = d = 1e-3;
            dz = 0;
          }
          dx /= d;
          dz /= d;
          // Two people: neither is pushed.
          if (!this.ai(men[i]!) && !this.ai(men[j]!)) continue;
          const fa = !this.ai(men[i]!) ? 0 : !this.ai(men[j]!) ? 1 : 0.5;
          let way = Math.max(0, BODY - d);
          if (round === 0) {
            way = Math.max(way, (ROOM - d) * soft);
            // They do not go on running into each other.
            const closing = (a.vx - b.vx) * dx + (a.vz - b.vz) * dz;
            if (closing > 0) {
              a.vx -= dx * closing * fa;
              a.vz -= dz * closing * fa;
              b.vx += dx * closing * (1 - fa);
              b.vz += dz * closing * (1 - fa);
            }
          }
          if (way <= 0) continue;
          // Who is held by the fence cannot give way: out along it, inwards.
          const far = way * (round === 0 ? 0.2 : 1.2);
          const [cx, cz] = this.stage.court.center;
          const side =
            (cz - (p.z + q.z) / 2) * dx - (cx - (p.x + q.x) / 2) * dz > 0
              ? far
              : -far;
          const sx = -dz * side,
            sz = dx * side;
          if (fa > 0) {
            a.at.x += (sx - dx * way) * fa;
            a.at.z += (sz - dz * way) * fa;
            this.pitch.keepInside(a.at, 0.3);
          }
          if (fa < 1) {
            b.at.x += (dx * way + sx) * (1 - fa);
            b.at.z += (dz * way + sz) * (1 - fa);
            this.pitch.keepInside(b.at, 0.3);
          }
        }
  }

  // ----------------------------------------------------------------- keepers

  protected keep(m: Man, dt: number) {
    const { stage, ball, half, ctx } = this;
    const { who } = m;
    // s: the way to the own goal.
    const s = -this.dir(m.team);
    who.look.set(ball.x, ball.y, ball.z);
    const facing = stage.yaw + (s < 0 ? 0 : Math.PI);
    if (this.holder === m) {
      this.holding -= dt;
      who.push(dt, 0, 0);
      const mate = this.outlet(m);
      const to = mate
        ? Math.atan2(-(mate.who.at.x - who.at.x), -(mate.who.at.z - who.at.z))
        : facing;
      who.face(dt, to, 7);
      if (this.holding <= 0 && !who.busy) who.play(THROW);
      if (who.motion === THROW && who.untilContact <= 0) this.rollOut(m, mate);
      return;
    }
    const a = stage.a(ball.x, ball.z),
      b = stage.b(ball.x, ball.z);
    const out = half - a * s;
    const coming =
      (ball.vx * stage.court.u[0] + ball.vz * stage.court.u[1]) * s;
    const keeperA = stage.a(who.at.x, who.at.z);
    if (m.saving) {
      who.push(dt, 0, 0, 6);
      if (!who.busy) m.saving = false;
      return;
    }
    if (
      this.match.phase === 'play' &&
      coming > 4.5 &&
      this.pitch.inside === 0 &&
      a * s < keeperA * s
    ) {
      stage.p(keeperA - s * 0.28, 0, 0, p);
      const hit = meetPlane(
        ball,
        p.x,
        p.z,
        stage.court.u[0],
        stage.court.u[1],
        meeting,
        1.2,
      );
      const cross = hit ? stage.b(hit.x, hit.z) : 9;
      // Where it would cross the goal line decides whether it is worth it.
      const line =
        cross +
        ((stage.b(ball.x + ball.vx, ball.z + ball.vz) - b) / coming) *
          (half - keeperA * s);
      if (hit && Math.abs(line) < 1.8 && hit.y - stage.court.y < 2.35) {
        if (m.react === 0) m.react = 0.24 + m.skill.slow + ctx.random() * 0.17;
        m.react -= dt;
        who.face(dt, facing, 10);
        if (m.react > 0) {
          who.push(dt, 0, 0, 10);
          return;
        }
        // Seen it: small steps towards its line, then the save in time.
        m.react = -1;
        const wide = Math.abs(cross - stage.b(who.at.x, who.at.z)) > 0.5;
        if (hit.time > (wide ? 0.45 : 0.34)) {
          stage.p(keeperA, clamp(cross, -1, 1), 0, p);
          who.go(dt, p.x, p.z, 2.4, 14);
          return;
        }
        m.react = 0;
        this.save(m, hit, facing);
        return;
      }
    }
    m.react = 0;
    const loose =
      this.match.phase === 'play' &&
      m.cool === 0 &&
      !this.owner &&
      ball.speed < 5 &&
      out < 3.6 &&
      Math.abs(b) < 3 &&
      this.pitch.inside === 0;
    if (loose) {
      // Comes out and picks it up.
      const d = this.distance(m);
      const k = Math.max(0, d - 0.45) / (d || 1);
      who.go(
        dt,
        who.at.x + (ball.x - who.at.x) * k,
        who.at.z + (ball.z - who.at.z) * k,
        4.6,
      );
      who.face(dt, Math.atan2(-(ball.x - who.at.x), -(ball.z - who.at.z)), 10);
      if (d < 0.95 && !who.busy) {
        who.playFor(ball.y - stage.court.y < 0.6 ? PICK_UP : CATCH, 0.22);
        who.aiming = true;
      }
      if (who.busy) {
        who.aim.set(ball.x, ball.y, ball.z);
        if (who.untilContact <= 0 && d < 1) this.hold(m);
      }
      return;
    }
    // On the line from the ball to the middle of the goal, a step off it.
    // Further out when somebody comes alone: that makes the goal small.
    const { owner } = this;
    const alone =
      owner !== undefined &&
      owner.team !== m.team &&
      out < 8 &&
      lane(this.bodies, owner.team, a, b, s * half, 0, 12) > 0;
    const step = alone ? 2.3 : clamp(1.5 - out * 0.05, 0.7, 1.5);
    const g = half * s;
    const k = step / Math.max(1.5, Math.hypot(g - a, b));
    stage.p(g + (a - g) * k, clamp(b * k, -1.15, 1.15), 0, p);
    who.go(dt, p.x, p.z, 3.5, 12);
    who.face(dt, Math.atan2(-(ball.x - who.at.x), -(ball.z - who.at.z)), 7);
  }

  private save(m: Man, hit: Meeting, facing: number) {
    const { who } = m;
    const { stage } = this;
    m.saving = true;
    // To the keeper's own right?
    const c = Math.cos(facing),
      n = Math.sin(facing);
    const right = c * (hit.x - who.at.x) - n * (hit.z - who.at.z);
    const h = hit.y - stage.court.y;
    const wide = Math.abs(right);
    // Near ones with a quick step, the others with a dive.
    const near = wide < 0.95;
    const motion = near
      ? h < 0.85
        ? SAVE_LOW
        : CATCH
      : right > 0
        ? DIVE_RIGHT
        : DIVE_LEFT;
    const time = Math.max(0.12, hit.time);
    who.playFor(motion, time);
    who.aiming = true;
    who.aim.set(hit.x, Math.max(hit.y, stage.court.y + 0.12), hit.z);
    const extra = near
      ? Math.max(0, wide - 0.12)
      : clamp(wide - 1.5, -0.55, 0.45);
    // `push` slows this down with a grip of 6, so start faster.
    const v0 =
      clamp((extra * 6) / (1 - Math.exp(-6 * time)), -3.4, 3.4) *
      Math.sign(right);
    who.vx += c * v0;
    who.vz -= n * v0;
  }

  /** Hands on the ball: held, or pushed away when it is too hard. */
  private hands(m: Man) {
    const { ball, stage, ctx } = this;
    const { who } = m;
    if (
      this.holder ||
      m.cool > 0 ||
      !who.busy ||
      Math.abs(who.untilContact) > 0.24
    )
      return;
    const r = ball.spec.radius + 0.15;
    let near = Infinity;
    for (const i of [0, 1] as const) {
      who.palm(i, p);
      near = Math.min(
        near,
        Math.hypot(p.x - ball.x, p.y - ball.y, p.z - ball.z),
      );
    }
    if (near > r) return;
    const speed = ball.speed;
    this.kicker = undefined;
    this.touched(m);
    if (this.shot > -1) this.tally.saves += 1;
    if (speed < 7.5 || (speed < 12.5 && ctx.random() < 0.55)) {
      this.hold(m);
      return;
    }
    const s = -this.dir(m.team);
    const { u, v: w } = stage.court;
    const away = Math.sign(stage.b(ball.x, ball.z)) || 1;
    const along = -s * (1.5 + ctx.random() * 2),
      side = away * (3 + ctx.random() * 3);
    ball.launch(
      u[0] * along + w[0] * side,
      1 + ctx.random() * 2,
      u[1] * along + w[1] * side,
    );
    m.cool = 0.4;
    this.planning = 0;
    stage.sound('ball-catch', ball, { strength: 1 });
  }

  private hold(m: Man) {
    this.holder = m;
    this.owner = undefined;
    this.kicker = undefined;
    this.touched(m);
    this.sorting = 0;
    this.holding = 0.5 + this.ctx.random() * 0.4;
    this.stage.sound('ball-catch', this.ball, { strength: 0.8 });
  }

  /** Free team-mate for the throw. */
  private outlet(m: Man): Man | undefined {
    let best: Man | undefined,
      score = -Infinity;
    for (const o of this.men) {
      if (o.team !== m.team || o === m) continue;
      const d = this.distance(o, m.who.at.x, m.who.at.z);
      const n =
        Math.min(
          5,
          space(this.bodies, m.team, this.bodies[o.n]!.a, this.bodies[o.n]!.b),
        ) -
        Math.abs(d - 7) * 0.2 +
        (this.calling(o) ? 3 : 0);
      if (n > score) {
        score = n;
        best = o;
      }
    }
    return best;
  }
  private rollOut(m: Man, mate: Man | undefined) {
    const { ball, stage } = this;
    m.who.palm(1, p);
    this.setBall(p.x, p.y, p.z, false);
    if (mate)
      q.set(
        mate.who.at.x + mate.who.vx * 0.5,
        0,
        mate.who.at.z + mate.who.vz * 0.5,
      );
    else stage.p(0, 0, 0, q);
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    const k = Math.max(0.3, (d - 2) / d);
    target[0] = p.x + (q.x - p.x) * k;
    target[1] = stage.court.y + ball.spec.radius;
    target[2] = p.z + (q.z - p.z) * k;
    solveLaunch(ball, target, clamp((d * k) / 10, 0.35, 1.2), v);
    ball.launch(...v);
    this.holder = undefined;
    this.kicker = undefined;
    this.last = m.team;
    this.live(m);
    m.cool = 0.8;
    this.planning = 0;
    stage.sound('swing', p, { strength: 0.3 });
  }

  // -------------------------------------------------------------------- ball

  private step() {
    const { ball, pitch, stage } = this;
    ball.step(STEP);
    pitch.step(ball);
    const h = ball.y - stage.court.y;
    if (h <= 1.8 && pitch.inside === 0)
      // Legs and bodies in the way of a hard ball.
      for (let i = 0; i < this.men.length; i += 1) {
        const m = this.men[i]!;
        if (m === this.owner || m.cool > 0.25 || m.kicking) continue;
        const dx = ball.x - m.who.at.x,
          dz = ball.z - m.who.at.z;
        const d = Math.hypot(dx, dz),
          r = ball.spec.radius + 0.17;
        if (d >= r || d < 1e-4) continue;
        ball.x = m.who.at.x + (dx / d) * r;
        ball.z = m.who.at.z + (dz / d) * r;
        const hit = ball.collide(dx / d, 0, dz / d, 0.3, 0.3);
        if (hit > 0 && this.match.phase === 'play') {
          this.touched(m);
          if (this.kicker !== m) this.kicker = undefined;
        }
        if (hit > 3)
          stage.sound('ball-kick', ball, {
            strength: clamp(hit / 18, 0.15, 0.7),
          });
      }
    this.watch();
  }

  /** The referee looks at the lines after every small step of the ball. */
  protected watch() {
    const { ball, pitch, stage, match } = this;
    const a = stage.a(ball.x, ball.z),
      b = stage.b(ball.x, ball.z),
      h = ball.y - stage.court.y;
    const { wasA, wasB, wasH } = this;
    this.wasA = a;
    this.wasB = b;
    this.wasH = h;
    if (match.phase !== 'play') return;
    const out = crossed(pitch.lines, wasA, wasB, wasH, a, b, h, gone);
    if (!out) return;
    const said = ruling(pitch.lines, out, this.last, match.ends, this.direct);
    if (said.goal !== undefined) this.scored(said.goal);
    else this.award(said.kind, said.team, said.a, said.b);
  }

  protected scored(team: Team) {
    const { kicker } = this;
    if (!goal(this.match, team)) return;
    const own = kicker && kicker.team !== team;
    this.say(
      own
        ? 'Own goal'
        : team !== this.you.team
          ? 'Goal for them'
          : kicker === this.you
            ? 'GOAL! You scored'
            : 'GOAL for your team!',
      team === this.you.team ? 'us' : 'them',
      2.5,
    );
    const { stage } = this;
    this.owner = undefined;
    this.shot = 0;
    this.whistle(0.8);
    stage.sound('applause', this.ball, {
      strength: team === this.you.team ? 0.8 : 0.35,
    });
    for (const m of this.men) m.kicking = false;
    this.feel(team);
    stage.crowd?.react(team, true);
  }
  /** One side is happy, the other is not. */
  private feel(team: Team) {
    const { ctx } = this;
    for (const m of this.men) {
      if (m.saving || m.who.busy) continue;
      if (m.team === team)
        m.who.play(CHEER, ctx.random() * 0.15, 0.9 + ctx.random() * 0.2);
      else if (ctx.random() < 0.6) m.who.play(DISMAY, 0, 0.9);
    }
  }

  // ------------------------------------------------------------------- frame

  /** Before the match: how long, and how good the others are. */
  private setup() {
    const { ctx, match } = this;
    for (let i = 0; i < 3; i += 1) {
      if (!ctx.input.consume(`choice${(i + 1) as 1 | 2 | 3}`)) continue;
      if (this.asking === 'time') {
        match.halfSeconds = match.clock = HALVES[i]!;
        this.asking = this.plan.level ? undefined : 'level';
      } else {
        this.setLevel(LEVELS[i]!);
        this.asking = undefined;
      }
      if (!this.asking) {
        aimWithMouse(ctx);
        this.charger.reset(ctx.input);
        this.tally.kickoff = 0;
        this.lineUp();
        this.whistle();
      }
      return;
    }
  }

  /** What the referee says when a half is over. */
  protected announce(event: 'halftime' | 'extra' | 'over') {
    if (event !== 'over')
      return this.say(
        event === 'extra'
          ? 'Level! The next goal wins'
          : 'Half-time. Change of ends',
        'plain',
        3,
      );
    this.outro = OUTRO;
    const [a, b] = this.ours;
    this.say(
      a === b
        ? this.plan.shootout
          ? 'Full time. It goes to penalties'
          : 'Full time'
        : a > b
          ? 'Full time. You win!'
          : 'Full time. They win',
      a === b ? 'plain' : a > b ? 'us' : 'them',
      OUTRO,
    );
  }

  protected finish() {
    const { match } = this;
    const score = this.ours;
    const [you, them] = score;
    if (you === them && this.plan.shootout) {
      // Same court, other game: its result ends the match.
      this.clean();
      this.inner = this.plan.shootout();
      return;
    }
    this.done = {
      summary: matchSummary({ ...match, score }),
      score: { you, them },
    };
  }

  update(dt: number) {
    if (this.inner) return this.inner.update(dt);
    if (this.done) return;
    const { match, ball, men, pitch, stage } = this;
    this.messageTime -= dt;
    this.sense();
    this.coming =
      !this.asking &&
      !this.arrival.over &&
      this.arrival.waits(
        dt,
        men.map((m) => m.who),
        this.ctx.renderer,
      );
    if (this.asking || this.coming) {
      if (this.asking) this.setup();
      this.controls(dt);
      this.rest(dt, true);
      return;
    }
    if (match.phase === 'over') {
      this.outro -= dt;
      if (this.outro <= 0) return this.finish();
      this.controls(dt);
      this.roll(dt);
      this.apart(dt);
      this.rest(dt);
      return;
    }
    this.shot -= dt;
    const event = tick(match, dt, this.flying);
    if (event === 'over') {
      this.whistle(0.9, true);
      const [a, b] = match.score;
      this.letGo();
      this.announce(event);
      if (a !== b) this.feel(a > b ? 0 : 1);
    } else if (event === 'halftime' || event === 'extra') {
      this.letGo();
      this.whistle(0.8, true);
      this.announce(event);
    } else if (event === 'kickoff') {
      this.lineUp();
      this.whistle();
    } else if (event === 'late') {
      const r = late(match.restart!, this.half);
      this.tally.late += 1;
      this.award(r.kind, r.team, r.a, r.b);
      this.awarded(r.kind, r.team, 'Four seconds are over: ');
    }

    this.controls(dt);
    for (const m of men) {
      m.cool = Math.max(0, m.cool - dt);
      if (m.kicking) this.foot(m, dt);
    }
    this.roll(dt);

    const phase = match.phase;
    if (phase === 'play') {
      this.settle(dt);
      if (this.owner) this.dribble(this.owner, dt);
      // A ball that has left the world comes back at the middle line.
      if (pitch.lost(ball)) {
        stage.p(0, Math.sign(this.wasB) * this.field.side, 0, p);
        this.award('kickin', other(this.last), 0, stage.b(p.x, p.z));
      }
    } else if (phase === 'restart') {
      const r = match.restart!;
      if (!r.ready) this.fetch(dt);
      else {
        this.since += dt;
        // Walk off with it at the kick-off, or wait too long: play goes on.
        const you = this.person();
        if (
          r.kind === 'kickoff' &&
          (this.since > 6 ||
            (r.team === you.team &&
              !this.ai(you) &&
              this.distance(you) < 0.75 &&
              Math.hypot(you.who.vx, you.who.vz) > 1))
        ) {
          this.live(you);
          // It stays at your feet: you do not run past it.
          you.cool = 0;
        }
      }
    }
    this.planning -= dt;
    if (this.planning <= 0) {
      this.planning = 0.12;
      this.path.plan(ball, pitch.fence);
    }
    this.idle(dt);
    this.sorting -= dt;
    if (this.sorting <= 0 && (phase === 'play' || phase === 'restart')) {
      this.sorting = 0.2;
      this.sort();
    }
    for (const m of men) if (this.ai(m)) this.move(m, dt);
    this.apart(dt);
    this.rest(dt);
  }

  /** Do you go for the ball when you are the one to go? */
  private idle(dt: number) {
    const { ball } = this;
    for (const m of this.men) {
      if (!m.you) continue;
      const { who } = m;
      const dx = ball.x - who.at.x,
        dz = ball.z - who.at.z,
        d = Math.hypot(dx, dz) || 1;
      const closing = (who.vx * dx + who.vz * dz) / d;
      if (closing > 1.2 || d < 1.4) m.lazy = 0;
      else m.lazy += dt;
    }
  }

  private move(m: Man, dt: number) {
    const { match, stage, half } = this;
    const { phase } = match;
    if (phase === 'play' || phase === 'restart') {
      const r = match.restart;
      if (r && this.taker === m) {
        if (r.ready && !m.keeper) this.take(m, dt);
        else if (r.ready) this.keep(m, dt);
      } else if (m.keeper) this.keep(m, dt);
      else this.brain(m, dt);
      if (m.you) this.drag(m);
      return;
    }
    if (phase === 'halftime') {
      // Over to the other end.
      const dir = this.dir(m.team);
      stage.p(m.home[0] * dir * (m.keeper ? 0.9 : 1), m.home[1] * dir, 0, p);
      const left = m.who.go(dt, p.x, p.z, 3.4, 8);
      if (left > 0.5) this.turn(m, dt, p.x, p.z);
      else {
        stage.p(dir * half, 0, 0, p);
        this.turn(m, dt, p.x, p.z);
      }
    } else m.who.push(dt, 0, 0, 5);
    if (m.you) this.drag(m);
  }
  /** Tests: the walking player goes along with the computer's. */
  private drag(m: Man) {
    const { x, y, z } = m.who.at;
    this.ctx.player.teleport([x, y, z]);
  }

  /** A foot on its way takes the ball with it. */
  protected foot(m: Man, dt: number) {
    const { ball, match } = this;
    const { who, kick } = m;
    kick.wait -= dt;
    who.aim.set(ball.x, ball.y, ball.z);
    if (kick.wait <= dt * 0.5) this.strike(m);
    else if (
      match.phase === 'play' &&
      kick.what !== 'tackle' &&
      this.distance(m) < 1.3 &&
      !this.holder
    ) {
      const dx = kick.x - who.at.x,
        dz = kick.z - who.at.z,
        d = Math.hypot(dx, dz) || 1;
      const s = 0.42 / d;
      const k = Math.min(1, dt * 12);
      ball.vx += (who.vx + (who.at.x + dx * s - ball.x) * 6 - ball.vx) * k;
      ball.vz += (who.vz + (who.at.z + dz * s - ball.z) * 6 - ball.vz) * k;
    }
  }

  /** The ball goes on for this frame. */
  protected roll(dt: number) {
    const n = this.stage.ticker.due(dt);
    for (let i = 0; i < n; i += 1) {
      const r = this.match.restart;
      if (this.holder || this.carried || this.homing || r?.ready) return;
      this.step();
    }
  }

  /** Bodies, hands and picture. */
  private rest(dt: number, still = false) {
    const { stage, men, ball, match } = this;
    if (match.phase === 'over' || still)
      for (const m of men) if (this.ai(m)) m.who.push(dt, 0, 0, 5);
    stage.update(dt, this.ball);
    if (match.phase === 'play')
      for (const m of men) if (m.keeper) this.hands(m);
    const held = this.holder ?? (this.carried ? this.taker : undefined);
    if (held) {
      carry(held.who, true, ball, p);
      this.pitch.placed(ball);
      this.wasA = stage.a(ball.x, ball.z);
      this.wasB = stage.b(ball.x, ball.z);
      this.wasH = ball.y - stage.court.y;
    }
    this.draw(dt);
  }

  protected draw(dt: number) {
    const { stage, ball, men, shown, marks, you, ctx, match } = this;
    const { y } = stage.court;
    stage.show(shown, ball);
    stage.spots.put(0, ball.x, y, ball.z, 0.12, ball.y - y, 0.5);
    for (let i = 0; i < men.length; i += 1) {
      const { at: m } = men[i]!.who;
      stage.spots.put(i + 1, m.x, y, m.z, 0.34, 0, 0.32);
    }
    const yaw = ctx.player.yaw(),
      pitch = ctx.player.pitch();
    this.camera(dt, yaw, pitch, at, look);
    // No smoothing here: the picture points where the mouse points.
    stage.film(1, at, look, 58, 1e3);

    marks.clear(dt);
    if (this.asking || match.phase === 'over') return;
    marks.me(you.who.at.x, y, you.who.at.z);
    const r = match.restart;
    if (r && r.kind !== 'kickoff') {
      stage.p(r.a, r.b, 0, p);
      marks.place(p.x, y, p.z, r.team !== you.team);
    }
    const near =
      this.owner === you ||
      this.charger.value > 0 ||
      (r?.ready === true && this.reach) ||
      this.reach;
    if (!near) return;
    this.aimAt(yaw, pitch, p);
    marks.aim(p.x, p.y, p.z, y, ctx.camera);
    const mate = this.mateAt(yaw);
    if (mate) marks.passTo(mate.who.at.x, y, mate.who.at.z);
  }

  /** Behind you, turned with the mouse, always inside the fence. */
  private camera(
    dt: number,
    yaw: number,
    tilt: number,
    from: Vector3,
    to: Vector3,
  ) {
    const { stage, eye } = this;
    const { x, z } = eye;
    const { y } = stage.court;
    const pitch = clamp(tilt, -0.7, 0.6);
    const s = Math.sin(yaw),
      c = Math.cos(yaw);
    if (dt > 0) {
      const { u, v: w } = stage.court;
      const room = toEdge(
        stage.court,
        stage.a(x, z),
        stage.b(x, z),
        s * u[0] + c * u[1],
        s * w[0] + c * w[1],
      );
      this.back += (clamp(room - 0.4, 1.4, 4.5) - this.back) * ease(9, dt);
    }
    const { back } = this;
    // A little to the right, so that the ball is not hidden behind you.
    from.set(
      x + s * back + c * 0.55,
      y + 2.35 + (4.5 - back) * 0.22 - pitch * 1.1,
      z + c * back - s * 0.55,
    );
    this.pitch.keepInside(from, 0.4);
    to.set(
      x - s * 6 + c * 0.35,
      y + 0.75 + Math.tan(pitch) * 8,
      z - c * 6 - s * 0.35,
    );
  }

  hud(): MiniGameHud {
    if (this.inner) return this.inner.hud();
    const m = this.match;
    const [us, them] = this.ours,
      { team } = this.you;
    const score = `You ${us} – ${them} Them`;
    if (this.asking)
      return {
        score,
        status: 'Before the match',
        help: HELP,
        question:
          this.asking === 'time'
            ? {
                text: 'How long do we play?',
                options: ['2 x 2 minutes', '2 x 5 minutes', '2 x 10 minutes'],
              }
            : {
                text: 'How good are the others?',
                options: ['Easy', 'Normal', 'Hard'],
              },
      };
    const r = m.phase === 'restart' ? m.restart : undefined;
    const half =
      m.half === 3 ? 'Golden goal' : m.half === 1 ? '1st half' : '2nd half';
    const clock = clockText(m.clock);
    const mine = r && r.kind !== 'kickoff' && r.team === team ? r : undefined;
    const youTake = mine && this.taker === this.you;
    const text =
      this.messageTime > 0 && !(youTake && mine.ready)
        ? this.message
        : youTake
          ? mine.ready
            ? `${RESTART_NAME[mine.kind]}: kick it, ${Math.ceil(mine.left)}`
            : `${RESTART_NAME[mine.kind]}: go to the yellow ring`
          : r
            ? `${RESTART_NAME[r.kind]} ${r.team === team ? 'for you' : 'for them'}`
            : '';
    return {
      score,
      status: this.coming
        ? 'The players are coming…'
        : text || `${half} · ${clock}`,
      help: HELP,
      match: {
        you: us,
        them,
        colors: [TEAM_COLORS[team], TEAM_COLORS[other(team)]],
        clock,
        half: m.phase === 'halftime' ? 'Half-time' : half,
        // The last ten seconds are counted.
        last:
          m.clock <= 10 && (m.phase === 'play' || m.phase === 'restart')
            ? Math.ceil(m.clock)
            : undefined,
        text,
        tone: this.messageTime > 0 ? this.tone : youTake ? 'us' : 'plain',
        state: `${m.phase}|${r?.kind ?? ''}|${m.half}|${m.clock.toFixed(1)}`,
      },
      ...(this.charger.value > 0 ? { charge: this.charger.value } : {}),
    };
  }

  result() {
    if (!this.inner) return this.done;
    const r = this.inner.result();
    if (!r) return undefined;
    const [you, them] = this.match.score;
    return {
      ...r,
      summary: `${you}–${them} after the golden goal. ${r.summary}`,
      score: { you, them, ...r.score },
    };
  }

  private clean() {
    this.marks.dispose();
    this.stage.dispose();
  }
  dispose() {
    if (this.inner) this.inner.dispose();
    else this.clean();
  }
}
