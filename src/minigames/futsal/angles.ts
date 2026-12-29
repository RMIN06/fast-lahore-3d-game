import { Vector3 } from 'three';
import type { Angle } from '../sports/replay';
import { clamp } from '../sports/stage';
import type { Tape } from '../sports/tape';
import type { Pitch } from './pitch';

// Where a goal is seen from in the replay: from behind the one who shot, then from
// the goal itself. Everything is worked out from the tape.

/** The camera stays this far from the fence (m). */
const ROOM = 0.35;
/** A shot longer ago than this was not the one that went in (s). */
export const LONG_AGO = 2.4;

const p = new Vector3();

export function goalAngles(
  tape: Tape,
  pitch: Pitch,
  goal: {
    /** The end of the court the ball is in. */
    end: 1 | -1;
    /** Moments of the tape: the foot, and the line. */
    kick: number;
    line: number;
    /** The side on which no keeper lies in the way. */
    free: 1 | -1;
    /** Every second goal is seen through the net. */
    behind: boolean;
  },
): Angle[] {
  const { stage } = pitch;
  const { y: floor } = stage.court;
  const { end, kick, line, free, behind } = goal;
  const mouth = stage.p(end * pitch.half, 0, 0.9);
  const from = tape.thingAt(kick, 0, new Vector3());
  // Behind him, on the line from the goal through the ball, and a step aside.
  const way = from.clone().sub(mouth).setY(0);
  const far = way.length() || 1;
  way.divideScalar(far);
  const aside = new Vector3(way.z, 0, -way.x);
  const b = stage.b(from.x, from.z);
  // Towards the middle of the court: there is room, and the goal lies open.
  stage.p(0, 1, 0, p).sub(stage.p(0, 0));
  if (aside.dot(p) * (b > 0 ? 1 : -1) > 0) aside.negate();
  const back = new Vector3()
    .copy(from)
    .addScaledVector(way, 3.6)
    .addScaledVector(aside, 1.5);
  pitch.keepInside(back, ROOM);
  back.y = floor + 1.25;
  const first: Angle = {
    from: kick - 1,
    to: Math.min(line + 0.12, kick + 1.4),
    speed: 0.72,
    slow: { at: kick, speed: 0.3, round: 0.32 },
    view: (at, look, t, share) => {
      at.copy(back).addScaledVector(way, -0.7 * share);
      tape.thingAt(t, 0, p);
      look.copy(p).lerp(mouth, 0.45);
      look.y = Math.max(look.y, floor + 0.75);
      return clamp(56 - far, 34, 50);
    },
  };
  // At the post, low, the shot comes towards us; or behind the net.
  const post = behind
    ? stage.p(end * (pitch.half + 2.4), free * 1.15, 1.25)
    : stage.p(end * (pitch.half - 0.7), free * (pitch.lines.post + 1.9), 1.05);
  pitch.keepInside(post, ROOM);
  post.y = floor + (behind ? 1.25 : 1.05);
  const middle = stage.p(end * (pitch.half - 2.6), 0, 0.8);
  const second: Angle = {
    from: Math.max(kick - 0.25, line - 0.75),
    to: line + 0.6,
    speed: 0.5,
    slow: { at: line + 0.06, speed: 0.2, round: 0.3 },
    view: (at, look, t, share) => {
      at.copy(post);
      at.y += 0.25 * share;
      tape.thingAt(t, 0, p);
      look.copy(middle).lerp(p, 0.35 + 0.35 * share);
      return (behind ? 58 : 54) - 9 * share;
    },
  };
  return [first, second];
}
