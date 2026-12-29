import type { Object3D } from 'three';
import { Vector3 } from 'three';
import { air } from '../realism/atmosphere';
import type { VehicleSpec } from './specs';

// The head lamps of the vehicle one sits in. There is one torch for the whole
// world (atmosphere.ts); with a shade below −1.5 it is a pair of lamps: two pools
// on the road, and on a wall two spots under a straight edge that come together
// as one drives up to it.

/** `uTorchShade` for lamps that stand `apart` metres from the middle. */
export const pairShade = (apart: number): number => -2 - apart;

/** Strength of the lamps, and how far below level they aim (rad). */
const POWER = { car: 9.5, bike: 6.5 },
  DIPS = 0.012;

const from = new Vector3(),
  aim = new Vector3();
let on = false,
  asked = false;

/** Lights the road before it, in this picture. */
export function headBeam(spec: VehicleSpec, body: Object3D): void {
  const bike = spec.kind === 'bike';
  from
    .set(spec.half[0] + 0.1, bike ? 0.9 : 0.7, 0)
    .applyMatrix4(body.matrixWorld);
  aim.set(1, -DIPS, 0).transformDirection(body.matrixWorld);
  air.uTorch.value.set(from.x, from.y, from.z, bike ? POWER.bike : POWER.car);
  // The last number is for those who only know a torch: the drops of the rain.
  air.uTorchDir.value.set(aim.x, aim.y, aim.z, 0.87);
  air.uTorchShade.value = pairShade(bike ? 0 : spec.half[1] * 0.72);
  on = asked = true;
}
/** Dark again, if they were on: other torches are not touched. */
export function beamOff(): void {
  asked = false;
  if (!on) return;
  on = false;
  air.uTorch.value.set(0, -1000, 0, 0);
  air.uTorchShade.value = 0;
}
/** Once per picture: nobody has asked for it since the last time. */
export function beamRests(): void {
  if (!asked) beamOff();
  asked = false;
}
