import { Vector3 } from 'three';
import south from '../../../../data/details/south.json';
import { FUTSAL_GOAL } from '../../../minigames/sports/courts';
import { BALLS, STEP } from '../../../minigames/sports/flight';
import type { Flight } from '../../../minigames/sports/flight';
import { netLook } from '../../../minigames/sports/look';
import { catchBall } from '../../../minigames/sports/net';
import type { Net, Sheet } from '../../../minigames/sports/net';
import type { Stage } from '../../../minigames/sports/stage';
import { clamp } from '../../../minigames/sports/stage';
import type { Lines } from './lines';

// The two goals of the futsal court as the ball feels them: posts, bars and
// moving nets, plus the fence round the court.

const { width: W, height: H, depth: D, roof: R, post: POST } = FUTSAL_GOAL;
const SIDE = W / 2;
/** The fence is this high; a ball above it is gone. */
const FENCE = 4;

interface Goal {
  /** −1 or +1: which end. */
  s: -1 | 1;
  sheets: Sheet[];
  nets: Net[];
}

const p = new Vector3();

export class Pitch {
  readonly half: number;
  /** The painted lines, up to their outer edges. */
  readonly lines: Lines;
  readonly goals: Goal[] = [];
  /** The goal the ball is in: −1, +1 or 0. */
  inside: -1 | 0 | 1 = 0;
  private a = 0;
  private b = 0;

  constructor(readonly stage: Stage) {
    const { court, shop } = stage;
    this.half = court.length / 2;
    const paint = south.futsal.line / 2;
    this.lines = {
      end: this.half + paint,
      side: court.width / 2 + paint,
      r: BALLS.futsal.radius,
      post: SIDE,
      bar: H,
    };
    // The still nets of the campus make room for nets that move.
    stage.cut(
      'south',
      ['goal_net'],
      [-1, 1].map((s) =>
        stage.box(s * (this.half + D / 2), 0, court.y + H / 2, [
          D / 2 + 0.25,
          H / 2 + 0.25,
          SIDE + 0.25,
        ]),
      ),
      'futsal',
    );
    const look = shop.material('goal-net', () =>
      netLook('goal', 0.1, 0.0046, 0xe4e4de),
    );
    for (const s of [-1, 1] as const) this.goals.push(this.goal(s, look));
  }

  private goal(s: -1 | 1, look: Parameters<Stage['net']>[1]): Goal {
    const { stage, half } = this;
    const put = (
      d: number,
      b: number,
      h: number,
      u: number,
      v: number,
      o: [number, number, number, number, number],
    ) => {
      stage.p(s * (half + d), b, h, p);
      o[0] = p.x;
      o[1] = p.y;
      o[2] = p.z;
      o[3] = u;
      o[4] = v;
    };
    const slope = Math.hypot(D - R, H);
    const soft = { pull: 16, calm: 2.4, tight: 0.7 };
    // Roof and back in one piece, then the two sides.
    const nets = [
      stage.net(
        {
          cols: 20,
          rows: 13,
          at: (c, r, o) => {
            const b = -SIDE + (W * c) / 20;
            const k = Math.max(0, (r - 3) / 10);
            const d = r < 3 ? (R * r) / 3 : R + (D - R) * k;
            put(d, b, H * (1 - k), b, r < 3 ? d : R + slope * k, o);
          },
          held: (c, r) =>
            r === 0 || r === 3 || c === 0 || c === 20 ? 1 : r === 13 ? 0.86 : 0,
          ...soft,
        },
        look,
      ),
      ...[-1, 1].map((e) =>
        stage.net(
          {
            cols: 7,
            rows: 10,
            at: (c, r, o) => {
              const k = r / 10,
                d = ((R + (D - R) * k) * c) / 7;
              put(d, e * SIDE, H * (1 - k), d, H * k, o);
            },
            held: (c, r) =>
              c === 0 || c === 7 || r === 0 ? 1 : r === 10 ? 0.86 : 0,
            ...soft,
          },
          look,
        ),
      ),
    ];
    const { u, v } = stage.court;
    const sheet = (
      d: number,
      b: number,
      h: number,
      along: number,
      up: number,
      across: number,
    ): Sheet => {
      stage.p(s * (half + d), b, h, p);
      return {
        x: p.x,
        y: p.y,
        z: p.z,
        nx: u[0] * s * along + v[0] * across,
        ny: up,
        nz: u[1] * s * along + v[1] * across,
      };
    };
    return {
      s,
      nets,
      sheets: [
        sheet(D, 0, 0, H / slope, (D - R) / slope, 0),
        sheet(0, SIDE, 0, 0, 0, 1),
        sheet(0, -SIDE, 0, 0, 0, -1),
        sheet(0, 0, H, 0, 1, 0),
      ],
    };
  }

  /** Forget where the ball was (it has been put somewhere else). */
  placed(ball: Flight) {
    this.inside = 0;
    this.a = this.stage.a(ball.x, ball.z);
    this.b = this.stage.b(ball.x, ball.z);
  }

  /** Is this place over the fence or lost? */
  lost(ball: Flight) {
    return (
      ball.y > this.stage.court.y + 14 ||
      Math.abs(this.a) > this.half + 7 ||
      Math.abs(this.b) > this.stage.court.width / 2 + 7
    );
  }

  /** Moves a place that is nearer than `room` to the fence, or behind it, inside. */
  keepInside(at: Vector3, room: number) {
    const { edge, center } = this.stage.court;
    for (let i = 0; i < edge.length; i += 1) {
      const e = edge[i]!,
        f = edge[(i + 1) % edge.length]!;
      const l = Math.hypot(f[0] - e[0], f[1] - e[1]) || 1;
      let nx = -(f[1] - e[1]) / l,
        nz = (f[0] - e[0]) / l;
      if ((center[0] - e[0]) * nx + (center[1] - e[1]) * nz < 0) {
        nx = -nx;
        nz = -nz;
      }
      const d = (at.x - e[0]) * nx + (at.z - e[1]) * nz;
      if (d >= room) continue;
      at.x += nx * (room - d);
      at.z += nz * (room - d);
    }
  }

  /** Fence only: for looking ahead. */
  readonly fence = (ball: Flight) => {
    ball.hitFence(this.stage.court.edge, FENCE, 0.42);
  };

  /** After every physics step of the ball. */
  step(ball: Flight): void {
    const { stage, half } = this;
    const { court } = stage;
    const { u } = court;
    const r = ball.spec.radius;
    const a = stage.a(ball.x, ball.z),
      b = stage.b(ball.x, ball.z),
      h = ball.y - court.y;
    const was = this.a;
    this.a = a;
    this.b = b;
    const knock = ball.hitFence(court.edge, FENCE, 0.42);
    if (knock > 1.2)
      stage.sound('ball-bounce', ball, {
        ball: 'futsal',
        surface: 'wood',
        strength: clamp(knock / 14, 0.1, 0.7),
      });
    if (Math.abs(a) < half - 0.6) {
      this.inside = 0;
      return;
    }
    const g = this.goals[a < 0 ? 0 : 1]!,
      { s } = g;
    // Posts and bar.
    let hard = 0;
    for (const e of [-1, 1]) {
      stage.p(s * half, e * (SIDE + POST), 0, p);
      hard = Math.max(
        hard,
        ball.hitBar(
          p.x,
          court.y,
          p.z,
          p.x,
          court.y + H + POST,
          p.z,
          POST,
          0.58,
        ),
      );
    }
    stage.p(s * half, -SIDE, H + POST, p);
    const x = p.x,
      z = p.z;
    stage.p(s * half, SIDE, H + POST, p);
    hard = Math.max(hard, ball.hitBar(x, p.y, z, p.x, p.y, p.z, POST, 0.58));
    if (hard > 0.6) {
      stage.sound('goal-post', ball, { strength: clamp(hard / 13, 0.15, 1) });
      for (const n of g.nets)
        n.shake(ball.x, ball.y, ball.z, 1.6, 0, hard * 0.05, 0);
    }
    if (this.inside === 0) {
      if (was * s <= half && a * s > half && Math.abs(b) < SIDE && h < H)
        this.inside = s;
      else if (a * s > half + r * 0.4) {
        // From outside the goal is a soft wall.
        stage.p(s * (half + 0.12 + (D - 0.12) / 2), 0, 0, p);
        const soft = ball.hitBox(
          p.x,
          court.y + H / 2,
          p.z,
          u[0],
          u[1],
          (D - 0.12) / 2,
          H / 2,
          SIDE,
          0.16,
        );
        if (soft > 1)
          for (const n of g.nets)
            n.shake(
              ball.x,
              ball.y,
              ball.z,
              1,
              ball.vx * -0.5,
              0,
              ball.vz * -0.5,
            );
      }
      return;
    }
    if (a * s < half - r) {
      this.inside = 0;
      return;
    }
    const speed = ball.speed;
    const deep = catchBall(ball, g.sheets, STEP);
    if (deep > 0.02) {
      for (const n of g.nets)
        n.poke(
          ball.x,
          ball.y,
          ball.z,
          r + 0.05,
          ball.vx,
          ball.vy,
          ball.vz,
          0.5,
        );
      if (speed > 3 && !this.rippled) {
        this.rippled = true;
        stage.sound('goal-net', ball, { strength: clamp(speed / 16, 0.25, 1) });
        for (const n of g.nets)
          n.shake(
            ball.x,
            ball.y,
            ball.z,
            1.5,
            ball.vx * 0.25,
            0.6,
            ball.vz * 0.25,
          );
      }
    } else if (deep === 0) this.rippled = false;
  }
  private rippled = false;
}
