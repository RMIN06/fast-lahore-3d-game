import { Vector3 } from 'three';
import south from '../../../data/details/south.json';
import type { Stage } from '../sports/stage';
import { clamp } from '../sports/stage';
import type { Side } from './control';
import { setRoom } from '../../realism/plants-material';

// The view of a television camera: high beside the court, always looking
// straight across it, following the ball softly. It never turns, so that a key
// always means the same. The fence on its side is left out of the picture.

/** Metres behind the side line and above the ground. */
const FAR = 9.8,
  HIGH = 7.2;
/** Opening angle, and at most when ball and player are far apart. */
const FOV = 35,
  WIDE = 45,
  NEARER = 13;
/** The camera stops so far before the goal line. */
const STOP = 7.2;
/** It looks this far ahead of the ball (s), and towards the goal you attack (m). */
const AHEAD = 0.5,
  FORWARD = 1.5;
/** How quickly it follows (1/s). */
const FOLLOW = 4.2;
/** In front of a goal it comes nearer: so many degrees, from so far off it (m). */
const GOAL = 5,
  FROM = 9;
/** A hard ball shakes it so much (m), for about this long (s). */
const SHAKE = 0.07,
  CALM = 0.09;
/** Leaves are left out from the camera to so far over the side line, beyond the goal lines, and up to here (m). */
const LEAVES = { behind: 4, over: 1.5, beyond: 14, up: 16 };

const corner = new Vector3();

export interface Seen {
  /** Ball: court metres and speed along the court. */
  a: number;
  b: number;
  va: number;
  /** You. */
  ya: number;
  yb: number;
}

export class SideView {
  side: Side = 1;
  private ahead: -1 | 0 | 1 = 1;
  /** 0 all around, 1 nearer: for those who only look on. */
  near = 0;
  private a = 0;
  private b = 0;
  private speedA = 0;
  private speedB = 0;
  fov = FOV;
  /** What is left of the last shake (0..1), and its time (s). */
  private shaken = 0;
  private time = 0;
  private restore: (() => void) | undefined;
  private open: Side | 0 = 0;

  constructor(private readonly stage: Stage) {}

  /** To the other side line; the picture jumps there. You attack `ahead`. */
  turn(side: Side, seen: Seen, ahead: -1 | 0 | 1 = side) {
    this.side = side;
    this.ahead = ahead;
    this.speedA = this.speedB = 0;
    this.a = this.wantA(seen);
    this.b = this.wantB(seen);
    this.fov = FOV;
  }

  private wantA({ a, va, ya }: Seen) {
    const most = Math.max(0, this.stage.court.length / 2 - STOP);
    return clamp(
      a * 0.78 + ya * 0.22 + clamp(va * AHEAD, -4, 4) + FORWARD * this.ahead,
      -most,
      most,
    );
  }
  private wantB({ b, yb }: Seen) {
    return clamp(b * 0.24 + yb * 0.08, -2, 2);
  }

  /** Somebody has hit it hard (0..1). */
  shake(hard: number) {
    this.shaken = Math.max(this.shaken, hard);
  }

  update(dt: number, seen: Seen) {
    this.time += dt;
    this.shaken *= Math.exp(-dt / CALM);
    // A spring without swinging: it never jerks when the ball is hit.
    const n = Math.max(1, Math.ceil(dt / 0.02)),
      h = dt / n;
    const a = this.wantA(seen),
      b = this.wantB(seen);
    for (let i = 0; i < n; i += 1) {
      this.speedA +=
        ((a - this.a) * FOLLOW * FOLLOW - 2 * FOLLOW * this.speedA) * h;
      this.speedB += ((b - this.b) * 4 - 4 * this.speedB) * h;
      this.a += this.speedA * h;
      this.b += this.speedB * h;
    }
    const apart = Math.max(
      Math.abs(seen.a - this.a),
      Math.abs(seen.ya - this.a),
    );
    const goal = this.stage.court.length / 2 - Math.abs(seen.a);
    const least =
      FOV - this.near * NEARER - GOAL * clamp((FROM - goal) / 5, 0, 1);
    const want = clamp(least + (apart - 7.5) * 2.4, least, WIDE);
    this.fov += (want - this.fov) * (1 - Math.exp(-2.5 * dt));
  }

  place(from: Vector3, to: Vector3) {
    const { stage, side, a, b } = this;
    const line = stage.court.width / 2;
    // Along its own way of looking only, so that a key still means the same.
    const { shaken, time } = this;
    const x = shaken * SHAKE * Math.sin(time * 71),
      y = shaken * SHAKE * Math.sin(time * 93 + 1);
    stage.p(a + x, side * (line + FAR) + b * 0.35, HIGH + y, from);
    stage.p(a + x, b - side * 0.2, 0.3 + y, to);
  }

  /** Who watches from the camera's side would stand before the feet of the players. */
  private people(want: Side | 0) {
    const { crowd } = this.stage;
    if (!crowd) return;
    for (const { rig, place } of crowd.people)
      rig.group.visible = this.stage.b(place.x, place.z) * want <= 0;
  }

  /** The fence, the roofs of the benches and the people between camera and court go away. */
  clear(on: boolean) {
    const want = on ? this.side : 0;
    // Every time: they come a little later than the match.
    this.people(want);
    if (want) this.leaves(want);
    if (want === this.open) return;
    this.restore?.();
    this.restore = undefined;
    this.open = want;
    if (!want) {
      setRoom();
      return;
    }
    const { stage } = this;
    const { edge, y } = stage.court;
    const mine = edge.filter(([x, z]) => stage.b(x, z) * want > 0);
    const [p, q] = mine;
    if (!p || !q) return;
    const dx = q[0] - p[0],
      dz = q[1] - p[1],
      l = Math.hypot(dx, dz);
    const high = south.futsal.fence.h;
    const undo = [
      stage.cut(
        'south',
        ['fence', 'galv'],
        [
          {
            center: [(p[0] + q[0]) / 2, y + high / 2 + 0.1, (p[1] + q[1]) / 2],
            u: [dx / l, dz / l],
            half: [l / 2 + 0.3, high / 2 + 0.4, 0.2],
          },
        ],
        `futsal-side-${want}`,
      ),
      stage.cut(
        'south',
        // Paint without a picture is joined to one mesh, `plain`.
        ['sign', 'blue', 'plain'],
        south.futsal.shelters
          .filter(([s]) => {
            const r = s === 'n' ? 0 : 2;
            const e = edge[r]!;
            return stage.b(e[0], e[1]) * want > 0;
          })
          .map(([s, share]) => {
            const [e, f] =
              s === 'n' ? [edge[0]!, edge[1]!] : [edge[3]!, edge[2]!];
            const t = Number(share);
            const x = e[0] + (f[0] - e[0]) * t,
              z = e[1] + (f[1] - e[1]) * t;
            const b = stage.b(x, z);
            return stage.box(
              stage.a(x, z),
              b - Math.sign(b) * 0.95,
              y + 1.75,
              [2.2, 1.05, 1.15],
            );
          }),
        `futsal-roofs-${want}`,
      ),
    ];
    // The back of the score board would stand before the players.
    const board = stage.root.getObjectByName('scoreboard');
    if (board && stage.b(board.position.x, board.position.z) * want > 0) {
      board.visible = false;
      undo.push(() => {
        board.visible = true;
      });
    }
    this.restore = () => undo.forEach((fn) => fn());
  }

  /** The crowns of the trees behind the side line hang between camera and court. */
  private leaves(side: Side) {
    const { u, v, length, width, y } = this.stage.court;
    const long = length / 2 + LEAVES.beyond,
      from = width / 2 - LEAVES.over,
      to = width / 2 + FAR + LEAVES.behind;
    this.stage.p(0, 0, 0, corner);
    // The box counts across to one fixed hand of `u`, the court to its own.
    const hand = (v[0] * -u[1] + v[1] * u[0]) * side;
    setRoom({
      origin: [corner.x, corner.z],
      u,
      size: [-long, long, hand > 0 ? from : -to, hand > 0 ? to : -from],
      top: y + LEAVES.up,
    });
  }

  dispose() {
    this.people(0);
    if (this.open) setRoom();
    this.restore?.();
    this.restore = undefined;
    this.open = 0;
  }
}
