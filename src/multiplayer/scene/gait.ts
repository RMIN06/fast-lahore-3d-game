import { RUN_FROM, WALK_FROM } from '../../systems/character';
import type { VehicleKind } from '../../realism/manifest';
import type { AnimState } from '../../systems/character';
import type { PoseState } from '../protocol';

/** The vehicle somebody sits in, if any. */
export const vehicleOf = (state: PoseState): VehicleKind | undefined =>
  state === 'bike' ||
  state === 'hatch' ||
  state === 'sedan' ||
  state === 'van' ||
  state === 'suv'
    ? state
    : undefined;

/** What the body of a friend does: `state` as it was sent, `speed` as it is drawn (m/s). */
export function motionOf(state: PoseState, speed: number): AnimState {
  if (state === 'pray') return 'idle';
  if (vehicleOf(state)) return 'sit';
  if (state !== 'idle' && state !== 'walk' && state !== 'run')
    return state as AnimState;
  return speed > RUN_FROM ? 'run' : speed > WALK_FROM ? 'walk' : 'idle';
}
