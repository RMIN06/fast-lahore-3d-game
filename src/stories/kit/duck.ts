import type { Motion, Stance } from '../../minigames/sports/athlete';

// Ducking as people do it: knees and hips bend at once, the seat goes back, the
// chin comes to the chest and one arm covers the head. The feet stay where they
// are. Rows are [seconds, x, y, z] for a person of 1.75 m who faces −z.

const mirrored = (side: 0 | 1, x: number, y: number, z: number, t = 0) => [
  t,
  side ? x : -x,
  y,
  z,
];
/** The hand over the head and its elbow; the other hand on the knee. */
const COVER = [0.02, 1.2, -0.42] as const,
  COVER_ELBOW = [0.95, 0.3, -0.25] as const,
  KNEE = [0.2, 0.52, -0.4] as const,
  KNEE_ELBOW = [0.9, 0.2, 0.3] as const;

/** Under something that flies: down in a moment, a look up, and slowly up again. */
export function duckUnder(arm: 0 | 1, seconds = 1.8): Motion {
  const other = (1 - arm) as 0 | 1;
  const turn = arm ? 0.16 : -0.16;
  const peek = seconds * 0.58,
    back = seconds * 0.74;
  const up = mirrored(arm, ...COVER),
    upElbow = mirrored(arm, ...COVER_ELBOW),
    low = mirrored(other, ...KNEE),
    lowElbow = mirrored(other, ...KNEE_ELBOW);
  return {
    seconds,
    contact: 0.18,
    fade: [0.15, Math.min(0.6, seconds * 0.38)],
    tracks: {
      hip: [
        [0, 0, -0.26, 0.08],
        [0.18, 0, -0.4, 0.14],
        [0.42, 0, -0.34, 0.12],
        [peek, 0, -0.29, 0.1],
        [back, 0, -0.33, 0.12],
        [seconds, 0, -0.2, 0.06],
      ],
      turn: [[0, 0.2, 0, 0]],
      spine: [
        [0, 0.4, turn, 0],
        [0.18, 0.7, turn, 0],
        [peek, 0.54, turn * 0.4, 0],
        [back, 0.62, turn, 0],
        [seconds, 0.4, 0, 0],
      ],
      head: [
        [0, 0.3, 0, 0],
        [0.16, 0.75, 0, 0],
        [peek - 0.15, 0.7, 0, 0],
        [peek, 0.15, turn, 0],
        [back, 0.6, 0, 0],
        [seconds, 0.2, 0, 0],
      ],
      ...(arm
        ? { handR: [up], elbowR: [upElbow], handL: [low], elbowL: [lowElbow] }
        : { handL: [up], elbowL: [upElbow], handR: [low], elbowR: [lowElbow] }),
      reach: [[0, 1, 1]],
      curl: [[0, 0.2, 0.2]],
    },
  };
}

/** The same at a run: the legs go on, the back is bent and an arm is over the head. */
export const RUN_LOW: Motion = {
  seconds: 1.7,
  contact: 0.18,
  fade: [0.16, 0.6],
  tracks: {
    hip: [
      [0, 0, -0.1, 0.02],
      [0.2, 0, -0.2, 0.05],
      [1.7, 0, -0.14, 0.03],
    ],
    turn: [[0, 0.16, 0, 0]],
    spine: [
      [0, 0.3, -0.1, 0],
      [0.2, 0.52, -0.14, 0],
      [1.7, 0.4, 0, 0],
    ],
    head: [
      [0, 0.2, 0, 0],
      [0.2, 0.5, 0, 0],
      [1, 0.45, 0, 0],
      [1.7, 0.15, 0, 0],
    ],
    handL: [[0, -0.02, 1.47, -0.4]],
    elbowL: [[0, -0.95, 0.3, -0.25]],
    reach: [[0, 1, 0]],
    curl: [[0, 0.2, 0.4]],
  },
};

const smooth = (t: number) => t * t * (3 - 2 * t);
const towards = (now: number, to: number, step: number) =>
  now < to ? Math.min(to, now + step) : Math.max(to, now - step);

/** Seconds down and up again. */
const DOWN = 0.13,
  UP = 0.4;

/**
 * Ducking for as long as a key is held. Give `stance` to the body once and call
 * `update` in every frame. The left arm covers the head when something comes,
 * the right hand keeps what it holds.
 */
export class Ducking {
  private t = 0;
  private cover = 0;
  private readonly hip = [0, 0, 0, 0];
  private readonly turn = [0, 0, 0, 0];
  private readonly spine = [0, 0.03, 0, 0];
  private readonly head = [0, 0, 0, 0];
  private readonly handL = [0, 0, 0, 0];
  private readonly reach = [0, 0, 0];
  readonly stance: Stance = {
    // As one stands (EASY): so no foot has to move.
    width: 0.13,
    stagger: 0.04,
    tracks: {
      hip: [this.hip],
      turn: [this.turn],
      spine: [this.spine],
      head: [this.head],
      handL: [this.handL],
      handR: [[0, 0.26, 0.66, -0.36]],
      elbowL: [mirrored(0, ...COVER_ELBOW)],
      elbowR: [mirrored(1, ...KNEE_ELBOW)],
      reach: [this.reach],
      curl: [[0, 0.25, 0.4]],
    },
  };

  constructor() {
    this.update(0, false, false);
  }

  /** 0 upright … 1 down. */
  get depth(): number {
    return smooth(this.t);
  }

  update(dt: number, down: boolean, danger: boolean): void {
    this.t = towards(this.t, down ? 1 : 0, dt / (down ? DOWN : UP));
    this.cover = towards(
      this.cover,
      danger ? 1 : 0,
      dt / (danger ? 0.12 : 0.5),
    );
    const k = this.depth,
      c = smooth(this.cover);
    this.hip[2] = -0.37 * k;
    this.hip[3] = 0.14 * k;
    this.turn[1] = 0.2 * k;
    this.spine[1] = 0.03 + (0.5 + 0.1 * c) * k;
    this.spine[2] = -0.12 * k * c;
    // The eyes stay on what comes until it is there.
    this.head[1] = (0.28 + 0.4 * c) * k;
    const [x, y, z] = KNEE;
    this.handL[1] = -(x + (COVER[0] - x) * c);
    this.handL[2] = y + (COVER[1] - y) * c;
    this.handL[3] = z + (COVER[2] - z) * c;
    this.reach[1] = this.reach[2] = k;
  }
}
