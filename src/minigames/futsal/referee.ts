import { Vector3 } from 'three';
import type { Athlete } from '../sports/athlete';
import {
  SIGNAL_CORNER,
  SIGNAL_GOAL,
  SIGNAL_WAY,
  SIGNAL_WAY_R,
  WHISTLE,
} from '../sports/motion-futsal';
import type { Motion } from '../sports/athlete';
import { clamp } from '../sports/stage';
import type { Stage } from '../sports/stage';
import type { RestartKind } from './rules';

// The referee runs along one side line, level with the ball, and shows what he
// has blown the whistle. He decides nothing: rules.ts and lines.ts do.

/** He stands this far outside the line (m). */
const OUT = 0.75;
const p = new Vector3();

export class Referee {
  /** His side line; from the side he stands at the far one, face to the camera. */
  line: 1 | -1 = -1;
  private next: Motion | undefined;

  constructor(
    readonly who: Athlete,
    private readonly stage: Stage,
    private readonly side: number,
    private readonly half: number,
  ) {}

  /** To his place at once. */
  place(a = 0) {
    const { stage } = this;
    const b = this.line * this.side;
    stage.p(a, b + this.line * OUT, 0, p);
    this.who.place(p.x, stage.court.y, p.z, stage.yawTo(a, b, a, 0));
    this.next = undefined;
  }

  /** Whistles first, then the arm; `dir` is the way that side attacks. */
  signal(kind: RestartKind | 'goal' | 'time', dir: 1 | -1) {
    this.who.play(WHISTLE);
    // He looks across the court: +a is at his right or at his left.
    this.next =
      kind === 'goal' || kind === 'kickoff'
        ? SIGNAL_GOAL
        : kind === 'corner'
          ? SIGNAL_CORNER
          : kind === 'time'
            ? undefined
            : this.right(dir)
              ? SIGNAL_WAY_R
              : SIGNAL_WAY;
  }
  private right(dir: 1 | -1) {
    const { stage } = this;
    const yaw = stage.yawTo(0, this.line, 0, 0);
    const { u } = stage.court;
    return (Math.cos(yaw) * u[0] - Math.sin(yaw) * u[1]) * dir > 0;
  }

  update(dt: number, ball: { x: number; y: number; z: number }) {
    const { who, stage } = this;
    const a = stage.a(ball.x, ball.z),
      b = stage.b(ball.x, ball.z);
    who.look.set(ball.x, ball.y, ball.z);
    // Never in the way of somebody who takes a kick-in at his line.
    const near = b * this.line > this.side - 2.5 ? (a > 0 ? -2.6 : 2.6) : 0;
    stage.p(
      clamp(a * 0.86 + near, -this.half + 2, this.half - 2),
      this.line * (this.side + OUT),
      0,
      p,
    );
    const far = Math.hypot(p.x - who.at.x, p.z - who.at.z);
    // Small steps are not worth it: he stands still while the ball is near.
    if (who.busy || far < 0.9) who.push(dt, 0, 0, 7);
    else who.go(dt, p.x, p.z, far > 4 ? 4.4 : 2.6, 7);
    const v = Math.hypot(who.vx, who.vz);
    who.face(
      dt,
      v > 3 ? Math.atan2(-who.vx, -who.vz) : stage.yawTo(0, this.line, 0, 0),
      6,
    );
    if (this.next && !who.busy) {
      who.play(this.next);
      this.next = undefined;
    }
  }
}
