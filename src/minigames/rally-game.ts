import { Vector3 } from 'three';
import { Kit } from './kit';
import type { Actor, Ball } from './kit';
import { newRally, opponentReturns, point, stroke, winnerOf } from './rally';
import type { Rally, RallyRules } from './rally';
import { venueAxisYaw, venuePoint, venueYaw } from './venue';
import type {
  MiniGameContext,
  MiniGameHud,
  MiniGameResult,
  Session,
  Vec3,
} from './types';

// A 1v1 rally against an NPC, shared by badminton and table tennis. The
// shuttle or ball flies on scripted arcs; you hit with the left mouse as it
// reaches you (timing), aiming with A/D. Scoring rules come from rally.ts.

export interface RallyConfig {
  rules: RallyRules;
  /** Your hitting point and theirs, along the venue (m from centre). */
  reach: number;
  /** Seconds the shuttle/ball takes between players. */
  flight: number;
  /** Arc height above the hit height (m). */
  arc: number;
  hitHeight: number;
  /** Half-width of where shots land (m). */
  spread: number;
  /** Timing window (± seconds) and opponent skill (0..1). */
  window: number;
  skill: number;
  ballRadius: number;
  ballColor: string;
  /** Builds the court, table or net (venue-aligned). */
  build(kit: Kit, ctx: MiniGameContext): void;
  /** Camera: distance behind you and height. */
  camera: [number, number];
  name: string;
}

type Phase = 'serve-you' | 'serve-them' | 'to-them' | 'to-you' | 'point';

export class RallyGame implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  private kit: Kit;
  private ball: Ball;
  private them: Actor;
  private rally: Rally = newRally();
  private phase: Phase = 'serve-you';
  private t = 0;
  private from: Vec3 = [0, 0, 0];
  private to: Vec3 = [0, 0, 0];
  private pressure = 0;
  private swing?: number;
  private message = '';
  private done?: MiniGameResult;
  private look = new Vector3();

  constructor(
    private ctx: MiniGameContext,
    private cfg: RallyConfig,
    target: number,
  ) {
    this.cfg = { ...cfg, rules: { ...cfg.rules, target } };
    this.kit = new Kit(ctx);
    cfg.build(this.kit, ctx);
    const v = ctx.venue;
    this.ball = this.kit.ball(
      cfg.ballRadius,
      venuePoint(v, -cfg.reach, 0, cfg.hitHeight),
      { color: cfg.ballColor, mass: 0.01 },
    );
    this.ball.body.setGravityScale(0, true);
    this.them = this.kit.actor(
      `${cfg.name}-opponent`,
      'student',
      'male',
      venuePoint(v, cfg.reach + 0.5, 0),
      venueYaw(v, -1),
      '#7a3fa0',
    );
    this.servePosition();
  }

  private servePosition() {
    const v = this.ctx.venue;
    this.ctx.player.teleport(venuePoint(v, -this.cfg.reach - 0.5, 0));
    this.ctx.player.setYaw(venueYaw(v));
    this.them.position = venuePoint(v, this.cfg.reach + 0.5, 0);
    this.phase = this.rally.server === 0 ? 'serve-you' : 'serve-them';
    this.t = 0;
    this.ball.place(
      venuePoint(
        v,
        (this.rally.server === 0 ? -1 : 1) * this.cfg.reach,
        0.3,
        this.cfg.hitHeight,
      ),
    );
  }

  private fly(toward: 'you' | 'them') {
    const v = this.ctx.venue;
    this.from = this.ball.position();
    const b = (this.ctx.random() * 2 - 1) * this.cfg.spread;
    const a = (toward === 'you' ? -1 : 1) * this.cfg.reach;
    this.to = venuePoint(v, a, b, this.cfg.hitHeight);
    this.phase = toward === 'you' ? 'to-you' : 'to-them';
    this.t = 0;
    this.swing = undefined;
    // You step across to meet it; so do they.
    if (toward === 'you')
      this.ctx.player.teleport(venuePoint(v, a - 0.5, b - 0.3));
    else this.them.position = venuePoint(v, a + 0.5, b + 0.3);
  }

  private award(side: 0 | 1, why: string) {
    point(this.rally, this.cfg.rules, side);
    this.message = `${side === 0 ? 'Your point' : 'Their point'} (${why})`;
    this.phase = 'point';
    this.t = 0;
    if (this.rally.over) {
      const w = winnerOf(this.rally, this.cfg.rules);
      const [a, b] = this.rally.score;
      this.done = {
        summary: w === 0 ? `You won ${a}–${b}` : `You lost ${a}–${b}`,
        score: { you: a, them: b },
      };
    }
  }

  update(dt: number) {
    if (this.done) return;
    const { ctx, cfg } = this;
    const v = ctx.venue;
    this.t += dt;
    const aim =
      (ctx.input.isHeld('moveRight') ? 1 : 0) -
      (ctx.input.isHeld('moveLeft') ? 1 : 0);
    if (this.phase === 'serve-you') {
      if (ctx.input.consume('primary')) {
        ctx.player.action('swing');
        this.pressure = 0.2 + Math.abs(aim) * 0.2;
        this.fly('them');
      }
    } else if (this.phase === 'serve-them') {
      if (this.t > 1.2) {
        this.them.animate(dt, 0, 'swing');
        this.fly('you');
      }
    } else if (this.phase === 'to-them' || this.phase === 'to-you') {
      const k = Math.min(1, this.t / cfg.flight);
      const p: Vec3 = [
        this.from[0] + (this.to[0] - this.from[0]) * k,
        this.from[1] +
          (this.to[1] - this.from[1]) * k +
          Math.sin(k * Math.PI) * cfg.arc,
        this.from[2] + (this.to[2] - this.from[2]) * k,
      ];
      this.ball.place(p);
      if (this.phase === 'to-you') {
        if (this.swing === undefined && ctx.input.consume('primary')) {
          this.swing = this.t - cfg.flight;
          ctx.player.action('swing');
        }
        const late = this.t - cfg.flight;
        if (this.swing !== undefined || late > cfg.window) {
          const s = stroke(this.swing, aim, cfg.window);
          if (!s.inPlay)
            this.award(
              1,
              s.fault === 'miss'
                ? 'missed it'
                : s.fault === 'net'
                  ? 'into the net'
                  : 'out',
            );
          else {
            this.pressure = s.pressure;
            this.fly('them');
          }
        }
      } else if (k >= 1) {
        if (opponentReturns(this.pressure, cfg.skill, ctx.random)) {
          this.them.animate(dt, 0, 'swing');
          this.fly('you');
        } else
          this.award(0, ctx.random() < 0.5 ? 'they missed' : 'they hit it out');
      }
    } else if (this.phase === 'point' && this.t > 1.4) this.servePosition();

    this.them.animate(dt, 0);
    // Camera behind you, looking across the net.
    const me = ctx.player.feet();
    const back = venuePoint(v, -cfg.reach - cfg.camera[0], 0, cfg.camera[1]);
    ctx.camera.position.set(
      back[0] + (me[0] - venuePoint(v, -cfg.reach, 0)[0]) * 0.5,
      back[1],
      back[2] + (me[2] - venuePoint(v, -cfg.reach, 0)[2]) * 0.5,
    );
    ctx.camera.lookAt(
      this.look.set(...venuePoint(v, cfg.reach, 0, cfg.hitHeight * 0.6)),
    );
  }

  hud(): MiniGameHud {
    const [a, b] = this.rally.score;
    const incoming =
      this.phase === 'to-you'
        ? Math.min(1, this.t / this.cfg.flight)
        : undefined;
    return {
      score: `You ${a} – ${b} Them`,
      status:
        this.phase === 'serve-you'
          ? 'Your serve: left mouse'
          : this.phase === 'serve-them'
            ? 'Their serve…'
            : this.phase === 'to-you'
              ? 'Hit it as it reaches you!'
              : this.phase === 'point'
                ? this.message
                : 'Rally…',
      help: 'Left mouse to hit (timing) · hold A / D to aim · Esc exit',
      ...(incoming !== undefined ? { charge: incoming } : {}),
    };
  }

  result() {
    return this.done;
  }

  dispose() {
    this.kit.dispose();
  }
}

/** Badminton court markings and net, venue-aligned (13.4 × 6.1 m). */
export function buildBadmintonCourt(kit: Kit, ctx: MiniGameContext) {
  const v = ctx.venue,
    yaw = venueAxisYaw(v);
  kit.box(
    [13.4, 0.01, 6.1],
    '#2f7a5a',
    venuePoint(v, 0, 0, 0.13),
    yaw,
  ).receiveShadow = true;
  kit.box([0.04, 0.76, 6.1], '#f2f2f2', venuePoint(v, 0, 0, 1.17), yaw);
  for (const s of [-1, 1])
    kit.cylinder(0.03, 1.55, '#4a4f55', venuePoint(v, 0, s * 3.1, 0.775));
}

/** Table tennis table and net (2.74 × 1.525 m, 0.76 m high). */
export function buildTable(kit: Kit, ctx: MiniGameContext) {
  const v = ctx.venue,
    yaw = venueAxisYaw(v);
  kit.box([2.74, 0.05, 1.525], '#1d4f8a', venuePoint(v, 0, 0, 0.74), yaw);
  kit.box([0.02, 0.15, 1.7], '#f2f2f2', venuePoint(v, 0, 0, 0.84), yaw);
  for (const a of [-1.1, 1.1])
    for (const b of [-0.6, 0.6])
      kit.box([0.06, 0.72, 0.06], '#2b2f33', venuePoint(v, a, b, 0.36), yaw);
}
