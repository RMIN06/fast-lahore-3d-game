import type { VehicleNow } from '../../driving/api';
import { RUN_FROM, WALK_FROM } from '../../systems/character';
import type { AnimState } from '../../systems/character';
import type { Fixture } from '../../systems/fixtures';
import { feetOnMat } from '../../systems/npc-prayer';
import { POSE_STATES } from '../protocol';
import type { Sample } from '../protocol';

/** Centimetres and hundredths of a radian are enough, and short on the line. */
const short = (v: number) => Math.round(v * 100) / 100;

/** The same, at the wheel. */
export function driverSample(ms: number, v: VehicleNow): Sample {
  const [x, y, z] = v.position;
  return [
    Math.max(0, Math.floor(ms)),
    short(x),
    short(y),
    short(z),
    short(Math.atan2(Math.sin(v.yaw), Math.cos(v.yaw))),
    POSE_STATES.indexOf(v.kind),
    v.colour,
  ];
}

/** Nobody runs like this (m/s). */
const FASTEST = 15;
const CLIPS: Readonly<Record<string, AnimState>> = {
  Kick: 'kick',
  Swing: 'swing',
  JumpAir: 'jump',
};
/**
 * What the own player does this very moment. `told` comes ten times a second; the
 * body that is drawn and its speed (m/s) know it sooner.
 */
export function liveState(
  told: AnimState,
  clip: string,
  speed: number,
): AnimState {
  if (told !== 'idle' && told !== 'walk' && told !== 'run') return told;
  // Put elsewhere: that is no running.
  if (speed > FASTEST) return told;
  return (
    CLIPS[clip] ??
    (speed > RUN_FROM ? 'run' : speed > WALK_FROM ? 'walk' : 'idle')
  );
}

/** This moment of the own player, `ms` after joining. */
export function ownSample(
  ms: number,
  feet: { x: number; y: number; z: number },
  /** The way the body faces; may have gone round many times. */
  yaw: number,
  animation: AnimState,
  seat?: Fixture,
): Sample {
  const state = !seat ? animation : seat.kind === 'prayer' ? 'pray' : 'sit';
  const [x, y, z] = !seat
    ? [feet.x, feet.y, feet.z]
    : seat.kind === 'prayer'
      ? feetOnMat(seat)
      : seat.position;
  const facing = seat ? seat.yaw : yaw;
  return [
    Math.max(0, Math.floor(ms)),
    short(x),
    short(y),
    short(z),
    short(Math.atan2(Math.sin(facing), Math.cos(facing))),
    POSE_STATES.indexOf(state),
  ];
}
