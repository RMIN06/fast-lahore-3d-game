import type { Fixture } from '../../systems/fixtures';
import { feetOnMat } from '../../systems/npc-prayer';
import type { TrackPoint } from '../net/track';

/** Closer than this two people would be on one chair (m). */
export const SAME_CHAIR = 0.45;

/**
 * Two sat down on the same chair before they saw each other: must `you` stand
 * up? Both computers ask the same, and only the higher number does.
 */
export function givesWay(
  you: string,
  friend: string,
  seat: Fixture,
  point: Omit<TrackPoint, 'yaw'>,
): boolean {
  if (point.state !== 'sit' && point.state !== 'pray') return false;
  if (Number(you.slice(1)) < Number(friend.slice(1))) return false;
  const [x, y, z] = seat.kind === 'prayer' ? feetOnMat(seat) : seat.position;
  return (
    Math.hypot(point.x - x, point.z - z) < SAME_CHAIR &&
    Math.abs(point.y - y) < 1
  );
}
