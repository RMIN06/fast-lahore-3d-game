import type { Mesh } from 'three';
import { Vector3 } from 'three';
import type { Vec3 } from '../types';
import { hoopSpots, within } from '../sports/courts';
import type { Court } from '../sports/courts';
import { BALLS, Flight, STEP, solveLaunch } from '../sports/flight';
import { netLook } from '../sports/look';
import type { Net } from '../sports/net';
import { clamp } from '../sports/stage';
import type { Stage } from '../sports/stage';
import { RIM_RADIUS, throughHoop } from './rules';

// The ring with its net, board and post, and the wire round the court: what a
// ball meets here, with the sounds. Used by all ways to play.

/** Middle of the ring to the face of the board. */
export const TO_BOARD = 0.375;
const NET_DEEP = 0.43;
/** The fence round the court is this high. */
export const FENCE = 2.95;

/** What happened to a ball in one step. */
export interface Touch {
  /** Speed on the ring and on the board (m/s), 0 when it did not touch. */
  ring: number;
  board: number;
  /** Fell through the ring from above. */
  through: boolean;
}

const p = new Vector3(),
  q = new Vector3();
/** The ball that is flown in advance. */
const trial = new Flight(BALLS.basketball);
const before: Vec3 = [0, 0, 0],
  now: Vec3 = [0, 0, 0],
  target: Vec3 = [0, 0, 0],
  v: Vec3 = [0, 0, 0];
const touch: Touch = { ring: 0, board: 0, through: false };

/** Keeps somebody, or the camera, this far inside the fence. */
export function inside(court: Court, o: Vector3, room: number) {
  const { edge } = court;
  let area = 0;
  for (let i = 0; i < edge.length; i += 1) {
    const a = edge[i]!,
      b = edge[(i + 1) % edge.length]!;
    area += a[0] * b[1] - b[0] * a[1];
  }
  const s = area > 0 ? 1 : -1;
  for (let i = 0; i < edge.length; i += 1) {
    const a = edge[i]!,
      b = edge[(i + 1) % edge.length]!;
    const ex = b[0] - a[0],
      ez = b[1] - a[1],
      l = Math.hypot(ex, ez);
    const nx = (-ez / l) * s,
      nz = (ex / l) * s;
    const d = (o.x - a[0]) * nx + (o.z - a[1]) * nz - room;
    if (d >= 0) continue;
    o.x -= nx * d;
    o.z -= nz * d;
  }
}

export class Hoop {
  readonly rim: Vec3;
  /** Along the court. */
  readonly a: number;
  private readonly ring: Mesh;
  private readonly net: Net;
  /** The ring bends a little under a hard hit. */
  private flex = 0;
  private flexing = 0;

  constructor(private readonly stage: Stage) {
    const { shop, court } = stage;
    const spots = hoopSpots(court);
    this.a = spots.rim;
    stage.p(spots.rim, 0, spots.rimHeight, p);
    this.rim = [p.x, p.y, p.z];
    // The still ring and net of the campus make room for moving ones.
    stage.cut(
      'south',
      ['terracotta', 'goal_net'],
      [stage.box(spots.rim + 0.06, 0, p.y - 0.2, [0.4, 0.34, 0.34])],
      'basketball',
    );
    this.ring = shop.ring(RIM_RADIUS, TO_BOARD);
    this.ring.position.copy(p);
    this.ring.rotation.set(0, Math.atan2(-court.u[1], court.u[0]), 0, 'YXZ');
    stage.root.add(this.ring);
    this.net = stage.net(
      {
        cols: 16,
        rows: 7,
        round: true,
        at: (c, r, o) => {
          const a = (c / 16) * Math.PI * 2,
            k = r / 7;
          // Straight at the top, narrow below, a little open at the end.
          const R =
            RIM_RADIUS -
            0.004 -
            0.088 * Math.min(1, k * 1.25) ** 0.8 +
            0.012 * k * k;
          o[0] = this.rim[0] + Math.cos(a) * R;
          o[1] = this.rim[1] - 0.018 - NET_DEEP * k;
          o[2] = this.rim[2] + Math.sin(a) * R;
          o[3] = (c / 16) * 12 * 0.0707;
          o[4] = -NET_DEEP * k;
        },
        held: (_, r) => (r === 0 ? 1 : 0),
        pull: 30,
        calm: 3.4,
        tight: 0.75,
      },
      shop.material('basket-net', () =>
        netLook('basket', 0.05, 0.0052, 0xe8e6df, { turned: true }),
      ),
    );
  }

  /** The net gives way to a ball inside it. */
  private pull(f: Flight, vx: number, vy: number, vz: number) {
    this.net.poke(f.x, f.y, f.z, f.spec.radius + 0.012, vx, vy, vz, 0.55);
  }
  /** For the repeat: the same net, a ball that is only shown. */
  shown(f: Flight, vx: number, vy: number, vz: number) {
    const { rim } = this;
    const high = f.y - rim[1];
    if (
      high < 0.06 &&
      high > -NET_DEEP - 0.14 &&
      Math.hypot(f.x - rim[0], f.z - rim[2]) < 0.34
    )
      this.pull(f, vx, vy, vz);
  }

  /**
   * Flies a copy of the ball to the end: does it fall through, and without
   * touching anything? No sound, nothing moves.
   */
  tries(f: Flight): 'clean' | 'in' | 'out' {
    const { rim } = this;
    trial.copy(f);
    let clean = true;
    for (let t = 0; t < 2.6; t += STEP) {
      before[0] = trial.x;
      before[1] = trial.y;
      before[2] = trial.z;
      trial.step(STEP);
      if (this.meets(trial)) clean = false;
      now[0] = trial.x;
      now[1] = trial.y;
      now[2] = trial.z;
      if (throughHoop(before, now, rim)) return clean ? 'clean' : 'in';
      if (trial.vy < 0 && trial.y < rim[1] - 0.5) break;
    }
    return 'out';
  }
  /** Ring and board, as in `step`, without a sound. */
  private meets(f: Flight): boolean {
    const { rim } = this;
    if (Math.hypot(f.x - rim[0], f.z - rim[2]) > 1.8) return false;
    return this.onRing(f) + this.onBoard(f) > 0.25;
  }
  private onRing(f: Flight) {
    const { rim } = this;
    return f.hitRing(rim[0], rim[1], rim[2], RIM_RADIUS, 0.0095, 0.5, 0.35);
  }
  /** Board 1.8 × 1.05 m; its face is TO_BOARD behind the ring's middle. */
  private onBoard(f: Flight) {
    const { rim } = this;
    const { u } = this.stage.court;
    const a = TO_BOARD + 0.025;
    return f.hitBox(
      rim[0] + u[0] * a,
      rim[1] + 0.375,
      rim[2] + u[1] * a,
      u[0],
      u[1],
      0.025,
      0.525,
      0.9,
      0.62,
    );
  }

  /** One physics step of a loose ball; the answer is used again next time. */
  step(f: Flight): Touch {
    const { stage, rim } = this;
    touch.ring = touch.board = 0;
    touch.through = false;
    before[0] = f.x;
    before[1] = f.y;
    before[2] = f.z;
    f.step(STEP);
    const high = f.y - rim[1];
    if (high > -1.2 && Math.hypot(f.x - rim[0], f.z - rim[2]) < 1.8) {
      const onRing = this.onRing(f);
      if (onRing > 0.25) {
        touch.ring = onRing;
        stage.sound('basket-rim', f, { strength: clamp(onRing / 6, 0.12, 1) });
        this.flexing -= onRing * 0.32 * clamp((rim[1] - f.y) * -8, 0.2, 1);
        this.net.shake(
          rim[0],
          rim[1] - 0.2,
          rim[2],
          0.6,
          f.vx * 0.15,
          onRing * 0.3,
          f.vz * 0.15,
        );
      }
      const onBoard = this.onBoard(f);
      if (onBoard > 0.25) {
        touch.board = onBoard;
        stage.sound('basket-board', f, {
          strength: clamp(onBoard / 7, 0.15, 1),
        });
      }
      const flat = Math.hypot(f.x - rim[0], f.z - rim[2]);
      if (high < 0.06 && high > -NET_DEEP - 0.14 && flat < 0.34) {
        this.pull(f, f.vx, f.vy, f.vz);
        if (flat < RIM_RADIUS && high < 0) {
          // Strings hold the ball a little and lead it to the middle.
          const k = 1 - 5.5 * STEP;
          f.vx = f.vx * k - (f.x - rim[0]) * 26 * STEP;
          f.vz = f.vz * k - (f.z - rim[2]) * 26 * STEP;
          if (f.vy < -2.4) f.vy += 21 * STEP;
        }
      }
    }
    // The post behind the board.
    stage.p(this.a + 1.615, 0, 0, q);
    f.hitBar(q.x, 0, q.z, q.x, 3.4, q.z, 0.08, 0.5);
    now[0] = f.x;
    now[1] = f.y;
    now[2] = f.z;
    touch.through = throughHoop(before, now, rim);
    return touch;
  }

  /**
   * The wire stops low balls; what goes over it is thrown back in to (a, b)
   * after a while. `away` counts the seconds; returns what is left of them.
   */
  fence(f: Flight, away: number, a: number, b: number): number {
    const { stage } = this;
    const { court } = stage;
    if (away > 0) {
      if (within(court, f.x, f.z)) return 0;
      if (away >= 9) return away;
      const left = away - STEP;
      if (left > 0) return left;
      stage.p(a, b, 0.2, p).toArray(target);
      solveLaunch(f, target, 1.9, v);
      f.rolling = false;
      f.launch(...v);
      return 9;
    }
    if (f.y - court.y > FENCE) return within(court, f.x, f.z) ? 0 : 2;
    const hit = f.hitFence(court.edge, FENCE, 0.4);
    if (hit > 1.2)
      stage.sound('ball-bounce', f, {
        ball: 'basketball',
        surface: 'wood',
        strength: clamp(hit / 12, 0.1, 0.6),
      });
    return 0;
  }

  /** Sound and dust of a ball on the ground. */
  ground(f: Flight, speed: number) {
    if (speed < 0.6) return;
    const { stage } = this;
    stage.sound('ball-bounce', f, {
      ball: 'basketball',
      surface: 'concrete',
      strength: clamp(speed / 8, 0.1, 1),
    });
    if (speed > 3)
      stage.dust.puff(
        f.x,
        stage.court.y,
        f.z,
        0.12,
        0x9a9184,
        0,
        0,
        stage.ctx.random,
      );
  }

  swish(f: Flight) {
    this.stage.sound('basket-net', f, { strength: 0.8 });
  }

  update(dt: number) {
    const s = Math.min(dt, 0.05);
    this.flexing += (-this.flex * 900 - this.flexing * 14) * s;
    this.flex = clamp(this.flex + this.flexing * s, -0.09, 0.09);
    if (Math.abs(this.flex) + Math.abs(this.flexing) < 1e-4)
      this.flex = this.flexing = 0;
    this.ring.rotation.z = this.flex;
  }
}
