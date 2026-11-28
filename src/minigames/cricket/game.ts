import { Vector3 } from 'three';
import { Kit, stepToward } from '../kit';
import type { Actor, Ball } from '../kit';
import { venueAxisYaw, venuePoint, venueYaw } from '../venue';
import type {
  MiniGameContext,
  MiniGameDef,
  MiniGameHud,
  MiniGameResult,
  Session,
  Vec3,
} from '../types';
import {
  battingOutcome,
  inningsOver,
  inningsSummary,
  newInnings,
  overs,
  play,
} from './rules';
import type { Innings, Outcome } from './rules';

// Cricket on the cricket ground: you bat, an NPC bowls two overs. Swing with
// the left mouse as the ball reaches you; timing decides the shot.

const CREASE = 10; // batting crease along +u from the pitch centre
const RELEASE = -9.5;
const BOUNCE = 5;
const FLIGHT = 0.8; // seconds from release to the bat
const SWING_LATE = 0.35;

class Batting implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  private kit: Kit;
  private ball: Ball;
  private bowler: Actor;
  private innings: Innings = newInnings();
  private phase: 'runup' | 'delivery' | 'result' = 'runup';
  private t = 0;
  private swingAt?: number;
  private last?: Outcome;
  private hitDir: Vec3 = [0, 0, 0];
  private done?: MiniGameResult;
  private look = new Vector3();

  constructor(private ctx: MiniGameContext) {
    this.kit = new Kit(ctx);
    const v = ctx.venue,
      k = this.kit,
      yaw = venueAxisYaw(v);
    k.box(
      [22, 0.02, 3],
      '#c8b080',
      venuePoint(v, 0, 0, 0.011),
      yaw,
    ).receiveShadow = true;
    for (const end of [CREASE + 0.9, -CREASE - 0.9])
      for (const b of [-0.11, 0, 0.11])
        k.box([0.04, 0.72, 0.04], '#efe6cf', venuePoint(v, end, b, 0.36), yaw);
    this.ball = k.ball(0.036, venuePoint(v, RELEASE, 0, 2), {
      color: '#9e1b1b',
      mass: 0.16,
    });
    this.ball.body.setGravityScale(0, true);
    this.bowler = k.actor(
      'bowler',
      'student',
      'male',
      venuePoint(v, -CREASE - 6, 0),
      venueYaw(v),
      '#f0f0f0',
    );
    this.nextBall();
  }

  private nextBall() {
    const v = this.ctx.venue;
    this.phase = 'runup';
    this.t = 0;
    this.swingAt = undefined;
    this.bowler.position = venuePoint(v, -CREASE - 6, 0.6);
    this.ball.place(venuePoint(v, -CREASE - 6, 0.6, 1.2));
    this.ctx.player.teleport(venuePoint(v, CREASE, 0.35));
    this.ctx.player.setYaw(venueYaw(v, -1));
  }

  /** Scripted delivery: release → bounce → bat height, over FLIGHT seconds. */
  private deliveryPoint(t: number): Vec3 {
    const v = this.ctx.venue;
    const tb = FLIGHT * ((BOUNCE - RELEASE) / (CREASE - RELEASE));
    if (t < tb) {
      const k = t / tb;
      return venuePoint(
        v,
        RELEASE + (BOUNCE - RELEASE) * k,
        0.25 * k,
        2.1 - 2.06 * k,
      );
    }
    const k = (t - tb) / (FLIGHT - tb);
    return venuePoint(
      v,
      BOUNCE + (CREASE - BOUNCE) * k,
      0.25 + 0.05 * k,
      0.04 + 0.66 * Math.sin(k * 1.3),
    );
  }

  update(dt: number) {
    if (this.done) return;
    const { ctx } = this;
    const v = ctx.venue;
    this.t += dt;
    let moved = 0;
    if (this.phase === 'runup') {
      moved = stepToward(
        this.bowler.position,
        venuePoint(v, RELEASE - 0.6, 0.6),
        6 * dt,
      );
      this.ball.place([this.bowler.position[0], 1.2, this.bowler.position[2]]);
      if (this.t > 1.8) {
        this.phase = 'delivery';
        this.t = 0;
      }
    } else if (this.phase === 'delivery') {
      if (ctx.input.consume('primary') && this.swingAt === undefined) {
        this.swingAt = this.t;
        ctx.player.action('swing');
      }
      if (this.t <= FLIGHT + SWING_LATE)
        this.ball.place(this.deliveryPoint(Math.min(this.t, FLIGHT)));
      const decided =
        this.swingAt !== undefined
          ? this.t >= Math.max(this.swingAt, FLIGHT)
          : this.t >= FLIGHT + SWING_LATE;
      if (decided) {
        const error =
          this.swingAt === undefined ? undefined : this.swingAt - FLIGHT;
        this.last = battingOutcome(error, ctx.random);
        play(this.innings, this.last);
        // Where the ball goes: into the field for runs, up for a catch.
        const angle = (ctx.random() - 0.5) * 2.4;
        const range =
          this.last.runs === 6
            ? 70
            : this.last.runs === 4
              ? 45
              : this.last.runs * 12 + 3;
        const far = venuePoint(
          v,
          CREASE - Math.cos(angle) * range,
          Math.sin(angle) * range,
        );
        const here = this.ball.position();
        this.hitDir = [
          (far[0] - here[0]) / 1.6,
          this.last.out === 'caught' ? 9 : this.last.runs >= 4 ? 7 : 3,
          (far[2] - here[2]) / 1.6,
        ];
        if (this.last.out === 'bowled') this.hitDir = [0, 0, 0];
        this.phase = 'result';
        this.t = 0;
      }
    } else {
      const p = this.ball.position();
      this.ball.place([
        p[0] + this.hitDir[0] * dt,
        Math.max(0.04, p[1] + this.hitDir[1] * dt),
        p[2] + this.hitDir[2] * dt,
      ]);
      this.hitDir[1] -= 9.8 * dt;
      if (this.t > 1.8) {
        if (inningsOver(this.innings))
          this.done = {
            summary: inningsSummary(this.innings),
            score: {
              runs: this.innings.runs,
              wickets: this.innings.wickets,
              balls: this.innings.balls,
            },
          };
        else this.nextBall();
      }
    }
    this.bowler.yaw = venueYaw(v);
    this.bowler.animate(dt, moved);
    // Camera: behind and above the batter, looking down the pitch.
    const cam = venuePoint(v, CREASE + 4.5, 0.9, 2.3);
    ctx.camera.position.set(...cam);
    const at = venuePoint(v, CREASE - 12, 0, 0.6);
    ctx.camera.lookAt(this.look.set(...at));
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
    this.kit.dispose();
  }
}

export const cricket: MiniGameDef = {
  id: 'cricket',
  title: 'Cricket (batting)',
  modes: [{ id: 'batting', label: 'Bat for two overs' }],
  start: (ctx) => new Batting(ctx),
};
