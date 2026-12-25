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
import type { Athlete, Motion } from '../sports/athlete';
import { FUTSAL_GOAL, futsalCourt, toEdge } from '../sports/courts';
import { BALLS, Flight, STEP, meetPlane, solveLaunch } from '../sports/flight';
import type { Meeting } from '../sports/flight';
import { Path, carry } from '../sports/keeping';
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
} from '../sports/motion';
import { Stage, clamp } from '../sports/stage';
import { Pitch } from './pitch';
import { goal, matchSummary, newMatch, tick } from './rules';
import type { Match, Team } from './rules';

// A futsal match, 3 v 3 or 5 v 5, against students. You attack the +u goal.
// The ball is only ever moved by touches: dribbling is a row of small pushes,
// a shot happens when the foot gets there, and a save when hands meet the ball.

export const TEAM_COLORS = ['#2f6fb0', '#8f352c'] as const;
export const KEEPER_COLORS = ['#c8a53a', '#4a7d5b'] as const;
const KICK_REACH = 1.3;
/** How near the ball must be to be controlled. */
const CONTROL = 0.95;
const RUBBER = 0x24241f;

/** Plenty of things a player may want to do with the ball. */
interface Kick {
  /** Speed over the ground, upward speed, direction. */
  dx: number;
  dz: number;
  speed: number;
  up: number;
  shot: boolean;
}

export interface Man {
  who: Athlete;
  team: Team;
  you: boolean;
  keeper: boolean;
  /** Formation place (court a, b). */
  home: readonly [number, number];
  /** Hands off the ball for this long. */
  cool: number;
  /** Seconds to the next decision and to the next touch of the ball. */
  think: number;
  touch: number;
  /** How long this player has been nearer to the ball than its owner. */
  near: number;
  /** Where to run and how fast. */
  goal: Vector3;
  top: number;
  kick: Kick;
  kicking: boolean;
  /** Keeper: time left before reacting, and the save that is on. */
  react: number;
  saving: boolean;
}

export function formation(
  n: number,
  team: Team,
  half: number,
): [number, number][] {
  const s = team === 0 ? -1 : 1; // team 0 defends −u
  const spots: [number, number][] = [[s * (half - 0.8), 0]];
  const field: [number, number][] =
    n === 3
      ? [
          [s * half * 0.45, -3],
          [s * half * 0.15, 3],
        ]
      : [
          [s * half * 0.55, -4],
          [s * half * 0.55, 4],
          [s * half * 0.2, -2.5],
          [s * half * 0.1, 2.5],
        ];
  return [...spots, ...field];
}

const p = new Vector3(),
  q = new Vector3(),
  at = new Vector3(),
  look = new Vector3();
const meeting: Meeting = { time: 0, x: 0, y: 0, z: 0 };
const target: Vec3 = [0, 0, 0],
  v: Vec3 = [0, 0, 0];

export class FutsalMatch implements Session {
  readonly freeMovement = true;
  readonly ownsCamera = true;
  readonly stage: Stage;
  readonly pitch: Pitch;
  readonly ball = new Flight(BALLS.futsal);
  readonly men: Man[] = [];
  readonly match: Match;
  protected you: Man;
  protected readonly shown: Mesh;
  private readonly path: Path;
  private readonly charger = new Charger(1);
  private readonly half: number;
  /** Who has the ball at the feet, and which keeper holds it. */
  protected owner: Man | undefined;
  protected holder: Man | undefined;
  /** Who kicked the ball last. */
  protected kicker: Man | undefined;
  protected holding = 0;
  protected planning = 0;
  private dead = 0;
  private message = '';
  protected messageTime = 0;
  protected done: MiniGameResult | undefined;
  /** Direction your player runs or looks. */
  protected heading = 0;

  constructor(
    private readonly ctx: MiniGameContext,
    size: 3 | 5,
    halfSeconds: number,
  ) {
    const stage = (this.stage = new Stage(
      ctx,
      futsalCourt(ctx.venue),
      11,
      true,
    ));
    this.pitch = new Pitch(stage);
    this.half = this.pitch.half;
    this.match = newMatch(halfSeconds);
    stage.hidePlayer();
    stage.enclose();
    this.shown = stage.shop.ball('futsal');
    stage.root.add(this.shown);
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
    for (const team of [0, 1] as Team[])
      formation(size, team, this.half).forEach((home, i, all) => {
        const you = team === 0 && i === all.length - 1;
        const keeper = i === 0;
        const who = stage.athlete(
          you ? 'futsal-you' : `futsal-${team}-${i}`,
          keeper ? KEEPER_COLORS[team] : TEAM_COLORS[team],
          keeper ? KEEPER_READY : FUTSAL_READY,
          you ? 'you' : 'other',
        );
        this.men.push({
          who,
          team,
          you,
          keeper,
          home,
          cool: 0,
          think: 0,
          touch: 0,
          near: 0,
          goal: new Vector3(),
          top: 0,
          kick: { dx: 0, dz: 0, speed: 0, up: 0, shot: false },
          kicking: false,
          react: 0,
          saving: false,
        });
      });
    this.you = this.men.find((m) => m.you)!;
    this.kickoff();
  }

  protected kickoff() {
    const { stage, ball, match, ctx } = this;
    const first = match.kickoff;
    stage.p(first === 0 ? -0.3 : 0.3, 0, ball.spec.radius, p);
    ball.place(p.x, p.y, p.z);
    ball.rolling = true;
    this.pitch.placed(ball);
    this.owner = this.holder = undefined;
    this.dead = this.planning = 0;
    // One player of the side that kicks off stands at the ball.
    const taker = this.taker(first);
    for (const m of this.men) {
      const a = m === taker ? (first === 0 ? -1.2 : 1.2) : m.home[0],
        b = m === taker ? 0 : m.home[1];
      stage.p(a, b, 0, p);
      m.who.place(p.x, stage.court.y, p.z, stage.yawTo(a, b, 0, 0));
      m.goal.copy(p);
      m.cool = m.near = m.touch = 0;
      m.think = 0.3 + ctx.random() * 0.3;
      m.kicking = m.saving = false;
      m.top = 0;
      if (m.you) {
        ctx.player.teleport([p.x, stage.court.y, p.z]);
        ctx.player.setYaw(stage.yaw);
        this.heading = stage.yaw;
      }
    }
    stage.sound('whistle', ball, { strength: 0.6 });
    this.camera(at, look);
    stage.cutTo(at, look);
  }

  protected taker(team: Team): Man {
    return team === 0 ? this.you : this.men.filter((m) => m.team === 1).at(-1)!;
  }

  protected say(text: string) {
    this.message = text;
    this.messageTime = 2.5;
  }

  // ------------------------------------------------------------------- kicks

  protected distance(m: Man, x = this.ball.x, z = this.ball.z) {
    return Math.hypot(x - m.who.at.x, z - m.who.at.z);
  }

  /** Swing the foot; the ball leaves when it arrives. */
  protected swing(
    m: Man,
    motion: Motion,
    soon: number,
    dx: number,
    dz: number,
    speed: number,
    up: number,
  ) {
    const l = Math.hypot(dx, dz) || 1;
    m.kick.dx = dx / l;
    m.kick.dz = dz / l;
    m.kick.speed = speed;
    m.kick.up = up;
    m.kick.shot = motion === SHOOT;
    m.kicking = true;
    m.who.playFor(motion, soon);
    m.who.aiming = true;
  }

  protected strike(m: Man) {
    const { ball, stage } = this;
    m.kicking = false;
    m.cool = 0.5;
    if (this.distance(m) > 1.45 || ball.y - stage.court.y > 1.1 || this.holder)
      return;
    const { dx, dz, speed, up, shot } = m.kick;
    ball.rolling = false;
    // A clean instep shot dips a little, a side-foot pass rolls at once.
    const spin = shot ? 7 : speed / ball.spec.radius;
    ball.launch(dx * speed, up, dz * speed, dz * spin, 0, -dx * spin);
    if (!shot) ball.rolling = up <= 0;
    if (this.owner === m) this.owner = undefined;
    this.kicker = m;
    this.planning = 0;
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

  /** Pass along the ground to a team-mate, a little ahead of the run. */
  private passTo(m: Man, mate: Man, soon: number) {
    const { ball } = this;
    const far = Math.hypot(mate.who.at.x - ball.x, mate.who.at.z - ball.z);
    const speed = clamp(6 + far * 0.42, 7, 12);
    const t = far / speed + soon;
    this.swing(
      m,
      PASS,
      soon,
      mate.who.at.x + mate.who.vx * t * 0.8 - ball.x,
      mate.who.at.z + mate.who.vz * t * 0.8 - ball.z,
      speed,
      0,
    );
  }

  protected controls(dt: number) {
    const { ctx, you, ball } = this;
    const { who } = you;
    const f = ctx.player.feet();
    who.follow(dt, f[0], f[2]);
    const yaw = ctx.player.yaw();
    const speed = Math.hypot(who.vx, who.vz);
    const fired = this.charger.update(dt, ctx.input.isHeld('primary'));
    const wantsPass = ctx.input.consume('secondary');
    const near =
      this.distance(you) < KICK_REACH && !this.holder && !you.kicking;
    if (fired !== undefined && near) {
      const up = 1 + 3 * fired + Math.max(0, ctx.player.pitch()) * 6;
      this.swing(
        you,
        SHOOT,
        0.17,
        -Math.sin(yaw),
        -Math.cos(yaw),
        6 + 10 * fired,
        up,
      );
    } else if (wantsPass && near) {
      // The mate you look at, or else the nearest one.
      let best: Man | undefined,
        score = Infinity;
      for (const m of this.men) {
        if (m.team !== you.team || m === you || m.keeper) continue;
        const dx = m.who.at.x - who.at.x,
          dz = m.who.at.z - who.at.z;
        const d = Math.hypot(dx, dz) || 1;
        const off = Math.acos(
          clamp((-dx * Math.sin(yaw) - dz * Math.cos(yaw)) / d, -1, 1),
        );
        const s = d + off * 7;
        if (s < score) {
          score = s;
          best = m;
        }
      }
      if (best) this.passTo(you, best, 0.13);
    }
    // The body turns where it runs; for a kick it turns where you look.
    if (this.charger.value > 0 || you.kicking || speed < 0.8)
      this.heading = yaw;
    else this.heading = Math.atan2(-who.vx, -who.vz);
    who.face(dt, this.heading, 13);
    who.look.set(ball.x, ball.y, ball.z);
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
    let best: Man | undefined,
      least: number = CONTROL;
    for (const m of men) {
      if (m.cool > 0 || m.kicking || m.keeper) continue;
      const d = this.distance(m);
      const mine = this.owner ? this.distance(this.owner) : Infinity;
      if (
        m !== this.owner &&
        this.owner &&
        m.team !== this.owner.team &&
        d < 0.85 &&
        d < mine + 0.12
      )
        m.near += dt;
      else m.near = Math.max(0, m.near - dt);
      if (d < least) {
        least = d;
        best = m;
      }
    }
    if (!low || this.holder) return;
    const old = this.owner;
    if (!old) {
      if (!best) return;
      // A hard ball cannot be stopped dead: it is only slowed.
      const rel = Math.hypot(ball.vx - best.who.vx, ball.vz - best.who.vz);
      if (rel > 11) return;
      if (rel > 3.5) {
        ball.vx = best.who.vx + (ball.vx - best.who.vx) * 0.22;
        ball.vz = best.who.vz + (ball.vz - best.who.vz) * 0.22;
        stage.sound('ball-kick', ball, { strength: 0.16 });
      }
      this.owner = best;
      best.touch = 0.08;
      best.think = best.you ? 0 : 0.18 + this.ctx.random() * 0.25;
      return;
    }
    // A tackle: somebody of the other side was nearer for long enough.
    for (const m of men)
      if (m.near > (m.you ? 0.14 : 0.42)) {
        m.near = 0;
        old.cool = 0.7;
        this.owner = m;
        m.touch = 0;
        m.think = 0.25;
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
    if (m.touch > 0 && Math.abs(aside) < 0.34 && ahead > 0.2) return;
    if (m.touch > -0.05 && m.touch > 0.3) return;
    const T = 0.36;
    const wx = who.at.x + who.vx * T + ux * 0.52,
      wz = who.at.z + who.vz * T + uz * 0.52;
    let vx = (wx - ball.x) / T,
      vz = (wz - ball.z) / T;
    const fast = Math.hypot(vx, vz),
      most = s + 3.6;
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

  private teamOf(team: Team) {
    return this.owner?.team === team || this.holder?.team === team;
  }
  /** Nearest player of the other side, and how far. */
  private rival(m: Man, x: number, z: number) {
    let least = Infinity;
    for (const o of this.men)
      if (o.team !== m.team)
        least = Math.min(least, Math.hypot(o.who.at.x - x, o.who.at.z - z));
    return least;
  }
  /** Is the way from the ball to (x, z) free of the other side? */
  private free(m: Man, x: number, z: number, wide: number) {
    const { ball } = this;
    const dx = x - ball.x,
      dz = z - ball.z,
      l = Math.hypot(dx, dz) || 1;
    for (const o of this.men) {
      if (o.team === m.team || o.keeper) continue;
      const ox = o.who.at.x - ball.x,
        oz = o.who.at.z - ball.z;
      const along = (ox * dx + oz * dz) / l;
      if (along < 0.2 || along > l) continue;
      if (Math.abs((ox * dz - oz * dx) / l) < wide) return false;
    }
    return true;
  }

  /** With the ball: shoot, pass or carry it on. */
  private attack(m: Man) {
    const { stage, ball, ctx, half } = this;
    const s = m.team === 0 ? 1 : -1;
    const a = stage.a(ball.x, ball.z),
      b = stage.b(ball.x, ball.z);
    const to = half - a * s;
    const pressed = this.rival(m, m.who.at.x, m.who.at.z);
    const angle = Math.atan2(
      FUTSAL_GOAL.width / 2,
      Math.hypot(to, Math.max(0, Math.abs(b) - 1.2)),
    );
    if (to < 10.5 && angle > 0.13) {
      const side = (ctx.random() - 0.5) * 2.5;
      stage.p(s * half, side, 0, p);
      const open = this.free(m, p.x, p.z, 0.45);
      const eager = to < 6 ? 0.95 : to < 8.5 ? 0.7 : 0.4;
      if (ctx.random() < (open ? eager : eager * 0.4)) {
        const speed = 8.5 + ctx.random() * 4.5;
        const t = to / speed;
        const high = ctx.random() ** 1.6 * 1.7;
        this.swing(
          m,
          SHOOT,
          0.24,
          p.x - ball.x,
          p.z - ball.z,
          speed,
          (high + 4.9 * t * t) / Math.max(t, 0.2),
        );
        return;
      }
    }
    if (ctx.random() < (pressed < 1.8 ? 0.55 : 0.1)) {
      let best: Man | undefined,
        score = 0.4;
      for (const o of this.men) {
        if (o.team !== m.team || o === m || o.keeper) continue;
        const d = Math.hypot(o.who.at.x - ball.x, o.who.at.z - ball.z);
        if (d < 2.5 || d > 15) continue;
        const forward = (stage.a(o.who.at.x, o.who.at.z) - a) * s;
        const space = Math.min(4, this.rival(o, o.who.at.x, o.who.at.z));
        let n = space * 0.5 + forward * 0.16 + (o.you ? 0.7 : 0);
        if (!this.free(m, o.who.at.x, o.who.at.z, 0.6)) n -= 2.2;
        if (n > score) {
          score = n;
          best = o;
        }
      }
      if (best) {
        this.passTo(m, best, 0.2);
        return;
      }
    }
    // Carry it towards the goal, round whoever stands in the way.
    let lane = b * 0.55;
    let block: Man | undefined,
      near = 3.2;
    for (const o of this.men) {
      if (o.team === m.team || o.keeper) continue;
      const da = (stage.a(o.who.at.x, o.who.at.z) - a) * s,
        db = stage.b(o.who.at.x, o.who.at.z) - b;
      const d = Math.hypot(da, db);
      if (da > -0.3 && d < near) {
        near = d;
        block = o;
      }
    }
    if (block) {
      const db = stage.b(block.who.at.x, block.who.at.z) - b;
      lane = b + (db > 0 || (db === 0 && b > 0) ? -2.6 : 2.6);
      const wall = stage.court.width / 2 - 0.8;
      if (Math.abs(lane) > wall) lane = b - Math.sign(lane) * 2.6;
    }
    stage.p(a + s * Math.min(3.2, Math.max(0.6, to - 3)), lane, 0, m.goal);
    m.top = m.team === 0 ? 4 : 3.8;
    m.think = 0.22 + ctx.random() * 0.2;
  }

  private brain(m: Man, first: Man | undefined, dt: number) {
    const { stage, ball, half, ctx } = this;
    const { who } = m;
    m.think -= dt;
    who.look.set(ball.x, ball.y, ball.z);
    if (this.owner === m) {
      if (m.think <= 0) this.attack(m);
    } else if (m === first && !this.holder) {
      const foe =
        this.owner && this.owner.team !== m.team ? this.owner : undefined;
      if (foe) {
        // Stay between the ball and the own goal, then step in.
        const s = m.team === 0 ? -1 : 1;
        stage.p(s * half, 0, 0, p);
        const dx = p.x - ball.x,
          dz = p.z - ball.z,
          l = Math.hypot(dx, dz) || 1;
        if (m.think <= 0) {
          m.think = 0.5 + ctx.random() * 0.6;
          m.react = ctx.random() < 0.6 ? 0.55 : 0;
        }
        m.react -= dt;
        const off = m.react > 0 ? 0.1 : 1.1;
        m.goal.set(
          ball.x + foe.who.vx * 0.2 + (dx / l) * off,
          0,
          ball.z + foe.who.vz * 0.2 + (dz / l) * off,
        );
      } else {
        const i = this.path.meet(
          who.at.x,
          who.at.z,
          4.4,
          stage.court.y + 0.6,
          0.05,
        );
        m.goal.fromArray(this.path.at, i * 3);
      }
      m.top = m.team === 0 ? 4.4 : 4.2;
    } else if (m.think <= 0) {
      // Keep the shape: up the court with the ball, back without it.
      m.think = 0.35 + ctx.random() * 0.4;
      const ba = stage.a(ball.x, ball.z),
        bb = stage.b(ball.x, ball.z);
      const s = m.team === 0 ? 1 : -1;
      const push = this.teamOf(m.team) ? 4.2 : -1.2;
      const a = clamp(
        m.home[0] + clamp(ba * 0.55, -half * 0.45, half * 0.45) + s * push,
        -half + 2.5,
        half - 2.5,
      );
      let b =
        m.home[1] * (this.teamOf(m.team) ? 1.15 : 0.7) +
        bb * 0.3 +
        (ctx.random() - 0.5) * 1.6;
      // Not on top of the player with the ball.
      if (Math.hypot(a - ba, b - bb) < 3) b += b > bb ? 2.4 : -2.4;
      stage.p(
        a,
        clamp(b, -stage.court.width / 2 + 1, stage.court.width / 2 - 1),
        0,
        m.goal,
      );
      m.top = 3.6;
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
        const k = (0.8 - d) * (this.owner === m ? 0.6 : 1.6);
        gx += (dx / d) * k;
        gz += (dz / d) * k;
      }
    }
    const left = who.go(dt, gx, gz, m.kicking ? 1.6 : m.top, 11);
    const v2 = who.vx * who.vx + who.vz * who.vz;
    const face = m.kicking
      ? Math.atan2(-m.kick.dx, -m.kick.dz)
      : v2 > 1.4 && left > 0.4
        ? Math.atan2(-who.vx, -who.vz)
        : Math.atan2(-(ball.x - who.at.x), -(ball.z - who.at.z));
    who.face(dt, face, 9);
  }

  /** Nobody stands inside somebody else; you are never pushed. */
  private apart(dt: number) {
    const { men } = this;
    const k = Math.min(1, dt * 14);
    for (let i = 0; i < men.length; i += 1)
      for (let j = i + 1; j < men.length; j += 1) {
        const a = men[i]!,
          b = men[j]!;
        let dx = b.who.at.x - a.who.at.x,
          dz = b.who.at.z - a.who.at.z;
        const d = Math.hypot(dx, dz);
        if (d >= 0.55 || (a.you && b.you)) continue;
        if (d < 1e-3) dx = 1e-3;
        const n = ((0.55 - d) / Math.max(d, 1e-3)) * k;
        const fa = a.you ? 0 : b.you ? 1 : 0.5;
        dx *= n;
        dz *= n;
        a.who.at.x -= dx * fa;
        a.who.at.z -= dz * fa;
        b.who.at.x += dx * (1 - fa);
        b.who.at.z += dz * (1 - fa);
      }
  }

  // ----------------------------------------------------------------- keepers

  protected keep(m: Man, dt: number) {
    const { stage, ball, half, ctx } = this;
    const { who } = m;
    const s = m.team === 0 ? -1 : 1;
    who.look.set(ball.x, ball.y, ball.z);
    const facing = stage.yaw + (m.team === 0 ? 0 : Math.PI);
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
    if (coming > 4.5 && this.pitch.inside === 0 && a * s < keeperA * s) {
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
        if (m.react === 0) m.react = 0.24 + ctx.random() * 0.17;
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
    const step = clamp(1.5 - out * 0.05, 0.7, 1.5);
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
    if (speed < 7.5 || (speed < 12.5 && ctx.random() < 0.55)) {
      this.hold(m);
      return;
    }
    const s = m.team === 0 ? -1 : 1;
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
        Math.min(5, this.rival(o, o.who.at.x, o.who.at.z)) -
        Math.abs(d - 7) * 0.2;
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
    ball.place(p.x, p.y, p.z);
    this.pitch.placed(ball);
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
    m.cool = 0.8;
    this.planning = 0;
    stage.sound('swing', p, { strength: 0.3 });
  }

  // -------------------------------------------------------------------- ball

  protected step() {
    const { ball, pitch, stage } = this;
    ball.step(STEP);
    pitch.step(ball);
    const h = ball.y - stage.court.y;
    if (h > 1.8 || pitch.inside !== 0) return;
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
      if (hit > 3)
        stage.sound('ball-kick', ball, {
          strength: clamp(hit / 18, 0.15, 0.7),
        });
    }
  }

  /** Behind the goal or stuck at the fence: kicked in from the line. */
  private stuck(dt: number) {
    const { ball, pitch, stage } = this;
    if (pitch.lost(ball)) this.dead = 9;
    const a = stage.a(ball.x, ball.z),
      b = stage.b(ball.x, ball.z);
    const side = stage.court.width / 2;
    const off = Math.abs(a) > this.half + 0.2 || Math.abs(b) > side + 0.5;
    if (off && !this.owner && !this.holder && pitch.inside === 0)
      this.dead += ball.speed < 1.2 ? dt : dt * 0.35;
    else this.dead = 0;
    if (this.dead < 1.3) return;
    this.dead = 0;
    stage.p(
      clamp(a, -this.half + 1, this.half - 1),
      clamp(b, -side + 0.4, side - 0.4),
      ball.spec.radius,
      p,
    );
    ball.place(p.x, p.y, p.z);
    ball.rolling = true;
    pitch.placed(ball);
    this.planning = 0;
    stage.sound('whistle', ball, { strength: 0.35 });
  }

  protected scored(team: Team) {
    if (!goal(this.match, team)) return;
    this.say(
      team === 1
        ? 'Goal for them'
        : this.kicker === this.you
          ? 'GOAL! You scored'
          : 'GOAL for your team!',
    );
    const { stage, ctx } = this;
    this.owner = undefined;
    stage.sound('whistle', this.ball, { strength: 0.8 });
    stage.sound('applause', this.ball, { strength: team === 0 ? 0.8 : 0.35 });
    for (const m of this.men) {
      m.kicking = false;
      if (m.saving || m.who.busy) continue;
      if (m.team === team)
        m.who.play(CHEER, ctx.random() * 0.15, 0.9 + ctx.random() * 0.2);
      else if (ctx.random() < 0.6) m.who.play(DISMAY, 0, 0.9);
    }
  }

  // ------------------------------------------------------------------- frame

  update(dt: number) {
    if (this.done) return;
    const { stage, match, ball, men, pitch } = this;
    const event = tick(match, dt);
    if (event === 'over') {
      stage.sound('whistle-long', ball, { strength: 0.8 });
      this.done = {
        summary: matchSummary(match),
        score: { you: match.score[0], them: match.score[1] },
      };
      return;
    }
    if (event === 'halftime') {
      this.say('Half-time');
      stage.sound('whistle-long', ball, { strength: 0.7 });
      this.kickoff();
    } else if (event === 'kickoff') this.kickoff();
    this.messageTime -= dt;
    const playing = match.phase === 'play';

    const n = stage.ticker.due(dt);
    if (!this.holder) for (let i = 0; i < n; i += 1) this.step();
    if (playing && pitch.inside !== 0) {
      const deep = stage.a(ball.x, ball.z) * pitch.inside - this.half;
      if (deep > ball.spec.radius) this.scored(pitch.inside > 0 ? 0 : 1);
    }

    for (const m of men) {
      m.cool = Math.max(0, m.cool - dt);
      this.foot(m, dt, playing);
    }

    if (match.phase === 'halftime') {
      for (const m of men) if (!m.you) m.who.push(dt, 0, 0);
      this.controls(dt);
    } else {
      this.controls(dt);
      if (playing) {
        this.settle(dt);
        if (this.owner) this.dribble(this.owner, dt);
        this.stuck(dt);
        this.planning -= dt;
        if (this.planning <= 0) {
          this.planning = 0.12;
          this.path.plan(ball, pitch.fence);
        }
      }
      for (const team of [0, 1] as const) {
        // The nearest one goes for the ball, unless you are nearer.
        let first: Man | undefined,
          least = Infinity;
        for (const m of men)
          if (m.you && m.team === team && this.plays(m))
            least = Math.min(least, this.distance(m) - 0.4);
        if (this.owner && this.owner.team !== team) least += 1.5;
        for (const m of men) {
          if (m.team !== team || m.keeper || m.you) continue;
          const d = this.distance(m);
          if (d < least) {
            least = d;
            first = m;
          }
        }
        for (const m of men) {
          if (m.team !== team || m.you) continue;
          if (!playing) m.who.push(dt, 0, 0, 5);
          else if (m.keeper) this.keep(m, dt);
          else this.brain(m, first, dt);
        }
      }
    }
    this.apart(dt);
    stage.update(dt);
    if (playing) for (const m of men) if (m.keeper) this.hands(m);
    if (this.holder) {
      carry(this.holder.who, true, ball, p);
      pitch.placed(ball);
    }
    this.draw(dt);
  }

  /** The others leave the ball to somebody who is nearer, if he plays at all. */
  protected plays(_m: Man) {
    return true;
  }

  protected foot(m: Man, dt: number, playing: boolean) {
    // A foot on its way takes the ball with it.
    if (!m.kicking) return;
    const { who } = m,
      { ball } = this;
    who.aim.set(ball.x, ball.y, ball.z);
    if (who.untilContact <= 0) this.strike(m);
    else if (playing && this.distance(m) < 1.3 && !this.holder) {
      const s = 0.42;
      const dx = who.at.x + m.kick.dx * s - ball.x,
        dz = who.at.z + m.kick.dz * s - ball.z;
      const k = Math.min(1, dt * 12);
      ball.vx += (who.vx + dx * 6 - ball.vx) * k;
      ball.vz += (who.vz + dz * 6 - ball.vz) * k;
    }
  }

  protected draw(dt: number) {
    const { stage, ball, men, shown } = this;
    const { y } = stage.court;
    stage.show(shown, ball);
    stage.spots.put(0, ball.x, y, ball.z, 0.12, ball.y - y, 0.5);
    for (let i = 0; i < men.length; i += 1) {
      const { at: m } = men[i]!.who;
      stage.spots.put(i + 1, m.x, y, m.z, 0.34, 0, 0.32);
    }
    this.camera(at, look);
    stage.film(dt, at, look, 58, 12, 18);
  }

  /** Behind you, turned with the mouse, always inside the fence. */
  protected camera(from: Vector3, to: Vector3) {
    const { stage, ctx, you } = this;
    const { x, y, z } = you.who.at;
    const yaw = ctx.player.yaw(),
      pitch = clamp(ctx.player.pitch(), -0.7, 0.6);
    const s = Math.sin(yaw),
      c = Math.cos(yaw);
    const { u, v: w } = stage.court;
    const room = toEdge(
      stage.court,
      stage.a(x, z),
      stage.b(x, z),
      s * u[0] + c * u[1],
      s * w[0] + c * w[1],
    );
    const back = clamp(room - 0.4, 1.4, 4.5);
    // A little to the right, so that the ball is not hidden behind you.
    from.set(
      x + s * back + c * 0.55,
      y + 2.35 + (4.5 - back) * 0.22 - pitch * 1.1,
      z + c * back - s * 0.55,
    );
    to.set(
      x - s * 6 + c * 0.35,
      y + 0.75 + Math.tan(pitch) * 8,
      z - c * 6 - s * 0.35,
    );
  }

  hud(): MiniGameHud {
    const m = this.match;
    const clock = `${Math.floor(m.clock / 60)}:${String(Math.floor(m.clock % 60)).padStart(2, '0')}`;
    return {
      score: `You ${m.score[0]} – ${m.score[1]} Them`,
      status:
        this.messageTime > 0
          ? this.message
          : m.phase === 'play'
            ? `${m.half === 1 ? '1st' : '2nd'} half · ${clock}`
            : m.phase === 'halftime'
              ? 'Half-time'
              : 'Kick-off',
      help: 'WASD or arrows move · Shift sprint · hold left mouse to shoot · right mouse pass · Esc exit',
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
