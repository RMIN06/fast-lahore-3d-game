import { RUN_FROM, WALK_FROM } from '../../systems/character';
import type { AnimState } from '../../systems/character';
import type { PoseState } from '../protocol';

/** What the body of a friend does: `state` as it was sent, `speed` as it is drawn (m/s). */
export function motionOf(state: PoseState, speed: number): AnimState {
  if (state === 'pray') return 'idle';
  if (state !== 'idle' && state !== 'walk' && state !== 'run') return state;
  return speed > RUN_FROM ? 'run' : speed > WALK_FROM ? 'walk' : 'idle';
}
