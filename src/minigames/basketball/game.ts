import { Charger, Kit, yawTo } from '../kit';
import type { Ball } from '../kit';
import { venueAxisYaw, venuePoint } from '../venue';
import type {
  MiniGameContext,
  MiniGameDef,
  MiniGameHud,
  MiniGameResult,
  Session,
  Vec3,
} from '../types';
import {
  BALL_RADIUS,
  FREE_THROW_DISTANCE,
  FREE_THROWS,
  RIM_HEIGHT,
  RIM_RADIUS,
  SHOOTOUT_SPOTS,
  launchVelocity,
  newShooting,
  recordShot,
  throughHoop,
  tickShooting,
} from './rules';
import type { ShootingState } from './rules';

// Basketball on the court: free throws or a 60-second shootout. Aim with
// the mouse, hold the left mouse for power, release to shoot. The ball,
// rim and backboard are Rapier bodies.

const FLIGHT_SECONDS = 2.6;

class Shooting implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = false;
  private kit: Kit;
  private ball: Ball;
  private rim: Vec3;
  private state: ShootingState;
  private charger = new Charger(1.1);
  private flight = -1;
  private made = false;
  private prev: Vec3 = [0, 0, 0];
  private spot = 0;
  private distance = FREE_THROW_DISTANCE;
  private message = '';
  private done?: MiniGameResult;

  constructor(
    private ctx: MiniGameContext,
    mode: ShootingState['mode'],
  ) {
    this.kit = new Kit(ctx);
    this.state = newShooting(mode);
    const v = ctx.venue,
      k = this.kit,
      yaw = venueAxisYaw(v);
    const end = v.length / 2 - 1.6;
    this.rim = venuePoint(v, end, 0, RIM_HEIGHT);
    // Backboard and pole (visible + colliders), rim as a ring of small posts.
    k.box(
      [0.05, 1.05, 1.8],
      '#f4f4f4',
      venuePoint(v, end + 0.4, 0, RIM_HEIGHT + 0.35),
      yaw,
    );
    k.wall(
      [0.025, 0.525, 0.9],
      venuePoint(v, end + 0.4, 0, RIM_HEIGHT + 0.35),
      yaw,
    );
    k.box(
      [0.15, RIM_HEIGHT + 0.6, 0.15],
      '#3a4046',
      venuePoint(v, end + 1.2, 0, (RIM_HEIGHT + 0.6) / 2),
      yaw,
    );
    const ring = k.group();
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2;
      const p: Vec3 = [
        this.rim[0] + Math.cos(a) * RIM_RADIUS,
        RIM_HEIGHT,
        this.rim[2] + Math.sin(a) * RIM_RADIUS,
      ];
      k.post(0.02, p);
      ring.add(k.box([0.05, 0.03, 0.05], '#e0582a', p));
    }
    this.ball = k.ball(BALL_RADIUS, venuePoint(v, 0, 0, 1.5), {
      color: '#d9752b',
      restitution: 0.75,
      damping: 0.05,
      mass: 0.6,
    });
    this.toSpot();
  }

  private toSpot() {
    const v = this.ctx.venue;
    const [d, angle] =
      this.state.mode === 'freethrows'
        ? [FREE_THROW_DISTANCE, 0]
        : SHOOTOUT_SPOTS[this.spot % SHOOTOUT_SPOTS.length]!;
    this.distance = d;
    const end = v.length / 2 - 1.6;
    const at = venuePoint(v, end - Math.cos(angle) * d, Math.sin(angle) * d);
    this.ctx.player.teleport(at);
    this.ctx.player.setYaw(yawTo(at, this.rim));
    this.flight = -1;
  }

  private hands(): Vec3 {
    const f = this.ctx.player.feet(),
      yaw = this.ctx.player.yaw();
    return [
      f[0] - Math.sin(yaw) * 0.45,
      f[1] + 1.55,
      f[2] - Math.cos(yaw) * 0.45,
    ];
  }

  update(dt: number) {
    if (this.done) return;
    const { ctx } = this;
    tickShooting(this.state, dt);
    this.ball.sync();
    if (this.flight < 0) {
      this.ball.place(this.hands());
      const fired = this.charger.update(dt, ctx.input.isHeld('primary'));
      if (fired !== undefined && !this.state.over) {
        this.ball.setVelocity(
          launchVelocity(fired, ctx.player.yaw(), ctx.player.pitch()),
        );
        ctx.player.action('swing');
        this.flight = 0;
        this.made = false;
        this.prev = this.ball.position();
      }
    } else {
      this.flight += dt;
      const cur = this.ball.position();
      if (!this.made && throughHoop(this.prev, cur, this.rim)) {
        this.made = true;
        this.message = 'Swish!';
      }
      this.prev = cur;
      if (this.flight > FLIGHT_SECONDS) {
        recordShot(this.state, this.made, this.distance);
        if (!this.made) this.message = 'Missed';
        this.spot += 1;
        this.toSpot();
      }
    }
    if (this.state.over && this.flight < 0) {
      const s = this.state;
      this.done = {
        summary:
          s.mode === 'freethrows'
            ? `${s.made} of ${s.attempts} free throws`
            : `${s.points} points (${s.made} of ${s.attempts}) in 60 seconds`,
        score: { made: s.made, attempts: s.attempts, points: s.points },
      };
    }
  }

  hud(): MiniGameHud {
    const s = this.state;
    return {
      score:
        s.mode === 'freethrows'
          ? `${s.made} / ${s.attempts}`
          : `${s.points} pts`,
      status:
        (s.mode === 'freethrows'
          ? `Shot ${Math.min(s.attempts + 1, FREE_THROWS)} of ${FREE_THROWS}`
          : `${Math.ceil(s.clock)} s left`) +
        (this.message ? ` · ${this.message}` : ''),
      help: 'Mouse aims · hold left mouse for power, release to shoot · Esc exit',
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

export const basketball: MiniGameDef = {
  id: 'basketball',
  title: 'Basketball',
  modes: [
    { id: 'freethrows', label: 'Free throws (10)' },
    { id: 'shootout', label: '60-second shootout' },
  ],
  start: (ctx, mode) =>
    new Shooting(ctx, mode === 'shootout' ? 'shootout' : 'freethrows'),
};
