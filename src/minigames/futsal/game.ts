import type { MeshStandardMaterial } from 'three';
import { Charger, Kit, stepToward, yawTo } from '../kit';
import type { Actor, Ball } from '../kit';
import { venueAxisYaw, venueLocal, venuePoint, venueYaw } from '../venue';
import type {
  MiniGameContext,
  MiniGameDef,
  MiniGameHud,
  MiniGameResult,
  Session,
  Vec3,
} from '../types';
import {
  goal,
  goalsOf,
  matchSummary,
  newMatch,
  nextKicker,
  penaltyOutcome,
  shootoutWinner,
  tick,
} from './rules';
import type { Match, Shootout, Team } from './rules';

// Futsal on the futsal court (GAMEPLAY_SPEC §7): 3v3 or 5v5 against NPCs
// with Rapier ball physics, and a penalty shootout. You attack the +u goal.

const GOAL_WIDTH = 3;
const GOAL_HEIGHT = 2;
const BALL_RADIUS = 0.11;
const TEAM_COLORS = ['#2f6fb0', '#b0402f'] as const;
const KICK_REACH = 1.3;

interface Player {
  actor: Actor;
  team: Team;
  keeper: boolean;
  /** Formation spot (venue a, b). */
  home: [number, number];
  cooldown: number;
}

function formation(n: number, team: Team, half: number): [number, number][] {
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

class FutsalMatch implements Session {
  readonly freeMovement = true;
  readonly ownsCamera = false;
  private kit: Kit;
  private ball: Ball;
  private match: Match;
  private players: Player[] = [];
  private charger = new Charger(1);
  private half: number;
  private message = '';
  private messageTime = 0;
  private done?: MiniGameResult;

  constructor(
    private ctx: MiniGameContext,
    private size: 3 | 5,
    halfSeconds: number,
  ) {
    this.kit = new Kit(ctx);
    const v = ctx.venue;
    this.half = v.length / 2;
    this.match = newMatch(halfSeconds);
    this.buildPitch();
    this.ball = this.kit.ball(BALL_RADIUS, venuePoint(v, 0, 0, 0.4), {
      color: '#f4f1e6',
      mass: 0.43,
    });
    // Team 0: a keeper and field players (you are one of them); team 1: all NPCs.
    for (const team of [0, 1] as Team[]) {
      const spots = formation(size, team, this.half);
      spots.forEach((home, i) => {
        if (team === 0 && i === spots.length - 1) return; // that spot is yours
        const actor = this.kit.actor(
          `futsal-${team}-${i}`,
          'student',
          i % 3 === 1 ? 'female' : 'male',
          venuePoint(v, home[0], home[1]),
          venueYaw(v, team === 0 ? 1 : -1),
          TEAM_COLORS[team],
        );
        this.players.push({ actor, team, keeper: i === 0, home, cooldown: 0 });
      });
    }
    this.kickoff();
  }

  private buildPitch() {
    const v = this.ctx.venue,
      k = this.kit;
    const half = this.half,
      w = v.width / 2;
    // Box sizes are [along the court, height, across it].
    const yaw = venueAxisYaw(v);
    // Side boards (low walls) keep the ball in; end boards leave the goal mouths open.
    for (const s of [-1, 1]) {
      k.wall([half + 1.2, 0.5, 0.1], venuePoint(v, 0, s * (w + 0.1), 0.5), yaw);
      const endLen = (v.width - GOAL_WIDTH) / 4;
      for (const t of [-1, 1])
        k.wall(
          [0.1, 0.5, endLen],
          venuePoint(v, s * (half + 0.1), t * (GOAL_WIDTH / 2 + endLen), 0.5),
          yaw,
        );
      // Goal: back net, side nets and crossbar.
      k.wall(
        [0.1, GOAL_HEIGHT / 2, GOAL_WIDTH / 2 + 0.1],
        venuePoint(v, s * (half + 1.1), 0, GOAL_HEIGHT / 2),
        yaw,
      );
      for (const t of [-1, 1])
        k.wall(
          [0.55, GOAL_HEIGHT / 2, 0.05],
          venuePoint(
            v,
            s * (half + 0.55),
            t * (GOAL_WIDTH / 2 + 0.05),
            GOAL_HEIGHT / 2,
          ),
          yaw,
        );
      k.wall(
        [0.55, 0.05, GOAL_WIDTH / 2],
        venuePoint(v, s * (half + 0.55), 0, GOAL_HEIGHT + 0.05),
        yaw,
      );
      // Visible frame.
      for (const t of [-1, 1])
        k.box(
          [0.08, GOAL_HEIGHT, 0.08],
          '#f5f5f5',
          venuePoint(v, s * half, (t * GOAL_WIDTH) / 2, GOAL_HEIGHT / 2),
          yaw,
        );
      k.box(
        [0.08, 0.08, GOAL_WIDTH],
        '#f5f5f5',
        venuePoint(v, s * half, 0, GOAL_HEIGHT),
        yaw,
      );
      const net = k.box(
        [1, GOAL_HEIGHT, GOAL_WIDTH],
        '#dfe7ea',
        venuePoint(v, s * (half + 0.6), 0, GOAL_HEIGHT / 2),
        yaw,
      );
      const netMaterial = net.material as MeshStandardMaterial;
      netMaterial.transparent = true;
      netMaterial.opacity = 0.25;
      net.castShadow = false;
    }
  }

  private kickoff() {
    const v = this.ctx.venue;
    this.ball.place(
      venuePoint(
        v,
        this.match.kickoff === 0 ? -0.3 : 0.3,
        0,
        BALL_RADIUS + 0.02,
      ),
    );
    for (const p of this.players)
      p.actor.position = venuePoint(v, p.home[0], p.home[1]);
    const mine = formation(this.size, 0, this.half).at(-1)!;
    this.ctx.player.teleport(
      venuePoint(
        v,
        this.match.kickoff === 0 ? -1.2 : mine[0],
        this.match.kickoff === 0 ? 0 : mine[1],
      ),
    );
    this.ctx.player.setYaw(venueYaw(v));
  }

  private say(text: string) {
    this.message = text;
    this.messageTime = 2.5;
  }

  update(dt: number) {
    if (this.done) return;
    const { ctx } = this;
    const v = ctx.venue;
    const event = tick(this.match, dt);
    if (event === 'kickoff' || event === 'halftime') this.kickoff();
    if (event === 'halftime') this.say('Half-time');
    if (event === 'over') {
      this.done = {
        summary: matchSummary(this.match),
        score: { you: this.match.score[0], them: this.match.score[1] },
      };
      return;
    }
    this.messageTime -= dt;
    this.ball.sync();
    const ball = this.ball.position();
    const [ba, bb] = venueLocal(v, ball);

    // Goals (only while in play).
    if (
      this.match.phase === 'play' &&
      ball[1] < GOAL_HEIGHT &&
      Math.abs(bb) < GOAL_WIDTH / 2
    ) {
      if (ba > this.half + BALL_RADIUS) {
        goal(this.match, 0);
        this.say('GOAL! You scored');
      } else if (ba < -this.half - BALL_RADIUS) {
        goal(this.match, 1);
        this.say('Goal for them');
      }
    }
    // Escaped the boards: back to the centre.
    if (
      Math.abs(ba) > this.half + 3 ||
      Math.abs(bb) > v.width / 2 + 2 ||
      ball[1] < -1
    )
      this.ball.place(venuePoint(v, 0, 0, 0.3));

    if (this.match.phase !== 'play') {
      for (const p of this.players) p.actor.animate(dt, 0);
      return;
    }

    // You: dribble by walking into the ball; hold left mouse to charge a
    // shot (release to kick); right mouse passes to the nearest teammate.
    const me = ctx.player.feet();
    const dMe = Math.hypot(ball[0] - me[0], ball[2] - me[2]);
    const fired = this.charger.update(dt, ctx.input.isHeld('primary'));
    if (fired !== undefined && dMe < KICK_REACH) {
      const yaw = ctx.player.yaw();
      const speed = 6 + 10 * fired;
      this.ball.setVelocity([
        -Math.sin(yaw) * speed,
        1 + 3 * fired + Math.max(0, ctx.player.pitch()) * 6,
        -Math.cos(yaw) * speed,
      ]);
      ctx.player.action('kick');
    }
    if (ctx.input.consume('secondary') && dMe < KICK_REACH) {
      const mate = this.players
        .filter((p) => p.team === 0 && !p.keeper)
        .sort(
          (a, b) => dist(a.actor.position, me) - dist(b.actor.position, me),
        )[0];
      if (mate) this.pass(mate.actor.position, 9);
      ctx.player.action('kick');
    }
    if (dMe < 0.75 && dMe > 0.05) {
      const vel = this.ball.velocity();
      if (Math.hypot(vel[0], vel[2]) < 3) {
        const dx = ball[0] - me[0],
          dz = ball[2] - me[2];
        this.ball.setVelocity([(dx / dMe) * 3.2, vel[1], (dz / dMe) * 3.2]);
      }
    }

    // NPCs: keepers guard the line; the nearest field player of each team
    // chases the ball, the others hold shape; close enough → shoot or pass.
    for (const team of [0, 1] as Team[]) {
      const field = this.players.filter((p) => p.team === team && !p.keeper);
      const chaser = field.sort(
        (a, b) => dist(a.actor.position, ball) - dist(b.actor.position, ball),
      )[0];
      for (const p of this.players.filter((x) => x.team === team)) {
        p.cooldown = Math.max(0, p.cooldown - dt);
        const pos = p.actor.position;
        let target: Vec3;
        let speed = team === 0 ? 4.2 : 4;
        if (p.keeper) {
          const line = (team === 0 ? -1 : 1) * (this.half - 0.6);
          target = venuePoint(v, line, Math.max(-1.3, Math.min(1.3, bb)));
          speed = 3.5;
        } else if (p === chaser && !(team === 0 && dMe < dist(pos, ball))) {
          target = ball;
        } else {
          const shift = Math.max(
            -this.half * 0.4,
            Math.min(this.half * 0.4, ba * 0.5),
          );
          target = venuePoint(v, p.home[0] + shift, p.home[1] + bb * 0.3);
        }
        const moved = stepToward(pos, target, speed * dt);
        if (moved > 0.01) p.actor.yaw = yawTo(pos, target);
        let action: 'kick' | undefined;
        if (dist(pos, ball) < 0.7 && p.cooldown === 0 && ball[1] < 0.6) {
          const attack = team === 0 ? 1 : -1;
          const goalAt = venuePoint(
            v,
            attack * (this.half + 0.5),
            (ctx.random() - 0.5) * 2.4,
          );
          const mates = this.players.filter(
            (q) => q.team === team && q !== p && !q.keeper,
          );
          const ahead = mates.find(
            (q) =>
              venueLocal(v, q.actor.position)[0] * attack >
              venueLocal(v, pos)[0] * attack + 2,
          );
          if (p.keeper || !ahead || ctx.random() > 0.35)
            this.shoot(goalAt, p.keeper ? 10 : 8 + ctx.random() * 5);
          else this.pass(ahead.actor.position, 8);
          p.cooldown = 0.8;
          action = 'kick';
        }
        p.actor.animate(dt, moved, action);
      }
    }
  }

  private shoot(target: Vec3, speed: number) {
    const b = this.ball.position();
    const dx = target[0] - b[0],
      dz = target[2] - b[2];
    const d = Math.hypot(dx, dz) || 1;
    this.ball.setVelocity([(dx / d) * speed, 1.2, (dz / d) * speed]);
  }

  private pass(to: Vec3, speed: number) {
    this.shoot(to, speed);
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
      help: 'WASD move · Shift sprint · hold left mouse to shoot · right mouse pass · Esc exit',
      ...(this.charger.value > 0 ? { charge: this.charger.value } : {}),
    };
  }

  result() {
    return this.done;
  }

  dispose() {
    this.kit.dispose();
  }
}

/** Penalty shootout: you take your side's kicks and keep for theirs. */
class Penalties implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = false;
  private kit: Kit;
  private ball: Ball;
  private keeper: Actor;
  private shooter: Actor;
  private shootout: Shootout = { kicks: [] };
  private charger = new Charger(1);
  private phase: 'aim' | 'flight' | 'their-aim' | 'their-flight' | 'over' =
    'aim';
  private timer = 0;
  private pending?: { scored: boolean; label: string };
  private dive = 0;
  private message =
    'Your kick: aim with the mouse, hold left mouse and release';
  private done?: MiniGameResult;
  private half: number;

  constructor(private ctx: MiniGameContext) {
    this.kit = new Kit(ctx);
    const v = ctx.venue;
    this.half = v.length / 2;
    for (const t of [-1, 1])
      this.kit.box(
        [0.08, GOAL_HEIGHT, 0.08],
        '#f5f5f5',
        venuePoint(v, this.half, (t * GOAL_WIDTH) / 2, GOAL_HEIGHT / 2),
        venueAxisYaw(v),
      );
    this.kit.box(
      [0.08, 0.08, GOAL_WIDTH],
      '#f5f5f5',
      venuePoint(v, this.half, 0, GOAL_HEIGHT),
      venueAxisYaw(v),
    );
    this.ball = this.kit.ball(
      BALL_RADIUS,
      venuePoint(v, this.half - 6, 0, BALL_RADIUS),
      { color: '#f4f1e6' },
    );
    this.ball.body.setGravityScale(0, true);
    this.keeper = this.kit.actor(
      'pen-keeper',
      'student',
      'male',
      venuePoint(v, this.half - 0.3, 0),
      venueYaw(v, -1),
      TEAM_COLORS[1],
    );
    this.shooter = this.kit.actor(
      'pen-shooter',
      'student',
      'male',
      venuePoint(v, this.half - 8, 0),
      venueYaw(v),
      TEAM_COLORS[1],
    );
    this.shooter.rig.group.visible = false;
    this.setupYourKick();
  }

  private setupYourKick() {
    const v = this.ctx.venue;
    this.ball.place(venuePoint(v, this.half - 6, 0, BALL_RADIUS));
    this.keeper.position = venuePoint(v, this.half - 0.3, 0);
    this.keeper.yaw = venueYaw(v, -1);
    this.shooter.rig.group.visible = false;
    this.ctx.player.teleport(venuePoint(v, this.half - 7.5, 0));
    this.ctx.player.setYaw(venueYaw(v));
    this.phase = 'aim';
  }

  private setupTheirKick() {
    // You keep: stand on the line; their shooter steps up from the spot.
    const v = this.ctx.venue;
    this.ball.place(venuePoint(v, this.half - 6, 0, BALL_RADIUS));
    this.shooter.rig.group.visible = true;
    this.shooter.position = venuePoint(v, this.half - 7.5, 0);
    this.keeper.position = venuePoint(v, this.half + 2, 3); // your keeper rests aside
    this.ctx.player.teleport(venuePoint(v, this.half - 0.4, 0));
    this.ctx.player.setYaw(venueYaw(v, -1));
    this.dive = 0;
    this.timer = 1.6;
    this.phase = 'their-aim';
    this.message = 'Their kick: press A or D to dive (or stay)';
  }

  /** Where your shot would cross the goal line, −1…1 across the goal. */
  private aimOf(): number {
    const v = this.ctx.venue;
    const yaw = this.ctx.player.yaw();
    const ball = this.ball.position();
    const [a0, b0] = venueLocal(v, ball);
    const dir = venueLocal(v, [
      ball[0] - Math.sin(yaw),
      0,
      ball[2] - Math.cos(yaw),
    ]);
    const da = dir[0] - a0,
      db = dir[1] - b0;
    if (da <= 0.01) return 9;
    const cross = b0 + (db / da) * (this.half - a0);
    return cross / (GOAL_WIDTH / 2);
  }

  update(dt: number) {
    if (this.done) return;
    const { ctx } = this;
    const v = ctx.venue;
    this.ball.sync();
    this.timer -= dt;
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
        this.dive = dive;
        const target = venuePoint(
          v,
          this.half + 0.5,
          Math.max(-2.5, Math.min(2.5, aim * (GOAL_WIDTH / 2))),
          0.4 + fired * 0.8,
        );
        const b = this.ball.position();
        const t = 0.5;
        this.ball.setVelocity([
          (target[0] - b[0]) / t,
          (target[1] - b[1]) / t,
          (target[2] - b[2]) / t,
        ]);
        ctx.player.action('kick');
        this.phase = 'flight';
        this.timer = 1.4;
      }
    } else if (this.phase === 'flight') {
      // Keeper dives toward their guess.
      stepToward(
        this.keeper.position,
        venuePoint(v, this.half - 0.3, this.dive * (GOAL_WIDTH / 2)),
        4 * dt,
      );
      if (
        this.pending &&
        venueLocal(v, this.ball.position())[0] > this.half - 0.5 &&
        !this.pending.scored
      )
        this.ball.setVelocity([0, 0, 0]);
      if (this.timer <= 0) this.record(0);
    } else if (this.phase === 'their-aim') {
      if (ctx.input.isHeld('moveLeft')) this.dive = -1;
      if (ctx.input.isHeld('moveRight')) this.dive = 1;
      if (this.timer <= 0) {
        // Their aim, from your view as keeper: A dives to your left.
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
        const target = venuePoint(
          v,
          this.half + 0.5,
          aim * (GOAL_WIDTH / 2),
          0.5,
        );
        const b = this.ball.position();
        this.ball.setVelocity([
          (target[0] - b[0]) / 0.5,
          (target[1] - b[1]) / 0.5,
          (target[2] - b[2]) / 0.5,
        ]);
        if (this.dive !== 0)
          ctx.player.teleport(venuePoint(v, this.half - 0.4, -this.dive * 1.1));
        this.shooter.animate(dt, 0, 'kick');
        this.phase = 'their-flight';
        this.timer = 1.4;
      }
    } else if (this.phase === 'their-flight') {
      if (
        this.pending &&
        !this.pending.scored &&
        venueLocal(v, this.ball.position())[0] > this.half - 0.6
      )
        this.ball.setVelocity([0, 0, 0]);
      if (this.timer <= 0) this.record(1);
    }
    this.keeper.animate(dt, 0);
    this.shooter.animate(dt, 0);
  }

  private record(team: Team) {
    this.shootout.kicks.push({ team, scored: Boolean(this.pending?.scored) });
    this.message = this.pending?.label ?? '';
    this.pending = undefined;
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
      return;
    }
    if (nextKicker(this.shootout) === 0) this.setupYourKick();
    else this.setupTheirKick();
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
          ? 'A / D dive · Esc exit'
          : 'Mouse aims · hold left mouse for power, release to shoot · Esc exit',
      ...(this.charger.value > 0 ? { charge: this.charger.value } : {}),
    };
  }

  result() {
    return this.done;
  }

  dispose() {
    this.kit.dispose();
  }
}

const dist = (a: readonly number[], b: readonly number[]) =>
  Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!);

export const futsal: MiniGameDef = {
  id: 'futsal',
  title: 'Futsal',
  modes: [
    { id: '3v3', label: '3 v 3 (5-minute halves)' },
    { id: '5v5', label: '5 v 5 (5-minute halves)' },
    { id: 'quick', label: 'Quick 3 v 3 (45-second halves)' },
    { id: 'penalties', label: 'Penalty shootout' },
  ],
  start(ctx, mode) {
    if (mode === 'penalties') return new Penalties(ctx);
    return new FutsalMatch(
      ctx,
      mode === '5v5' ? 5 : 3,
      mode === 'quick' ? 45 : 300,
    );
  },
};
