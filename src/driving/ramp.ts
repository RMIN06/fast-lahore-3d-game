import { car_ramp, frame } from '../../data/details/south.json';
import type { InteriorLayout } from '../systems/interior';
import type { Vec2 } from '../types/campus';
import type { Around } from './around';
import { pushOut } from './dodge';
import type { Contact } from './motion';
import { Motion } from './motion';
import { SPECS } from './specs';

// The curved car ramp beside block F is only a picture behind a barrier. For a
// vehicle it works all the same: one stops before the barrier, the screen goes
// dark for a moment, and one stands in the basement, or the other way round.
// The place comes from data/details/south.json, the basements from the layouts.

export interface RampEnd {
  /** Undefined: the end in the open. */
  floor: string | undefined;
  /** What is there, for the player. */
  label: string;
  x: number;
  y: number;
  z: number;
  /** Way of the nose when one comes out here. */
  yaw: number;
}

/** Room for the longest one before the barrier (m). */
const BEFORE = 3.4;

/** The place before the barrier, nose away from the ramp. */
export function rampMouth(): RampEnd {
  const [ux, uz] = frame.u as Vec2;
  const [ox, oz] = frame.origin as Vec2;
  const [a, b] = car_ramp.uv as Vec2;
  const { inner, outer } = car_ramp.radius;
  const r = (inner + outer) / 2,
    s = car_ramp.barrier - BEFORE;
  // art/south.py, ramp_at: v runs across u; before the turn the ramp goes along v.
  const vx = -uz,
    vz = ux;
  return {
    floor: undefined,
    label: 'Car park',
    x: ox + ux * a + vx * b - ux * r + vx * s,
    y: car_ramp.levels.start,
    z: oz + uz * a + vz * b - uz * r + vz * s,
    yaw: Math.atan2(vz, -vx),
  };
}

interface Standing {
  x: number;
  y: number;
  z: number;
  yaw: number;
  kind: keyof typeof SPECS;
}

/** In each basement the free place nearest to the ramp, nose into the room. */
export function rampFloors(
  layouts: readonly InteriorLayout[],
  around: Around,
  standing: readonly Standing[],
): RampEnd[] {
  const mouth = rampMouth(),
    out: RampEnd[] = [];
  const probe = new Motion(SPECS.suv);
  const list: Contact[] = Array.from({ length: 8 }, () => ({
    nx: 0,
    nz: 0,
    depth: 0,
    px: 0,
    pz: 0,
    what: '',
  }));
  for (const l of layouts)
    for (const f of l.floors)
      for (const room of f.rooms) {
        if (room.kind !== 'parking') continue;
        const { u0, u1, v0, v1 } = room.rect;
        const others = standing.filter((s) => Math.abs(s.y - f.base) < 1);
        const free = (x: number, z: number, yaw: number) => {
          probe.x = x;
          probe.y = f.base;
          probe.z = z;
          probe.yaw = yaw;
          if (around.contacts(probe, list)) return false;
          // The boxes of parked ones come and go with the floor: from the list.
          const [hx, hz] = SPECS.suv.half;
          for (const s of others)
            for (const a of [-1, 0, 1])
              for (const b of [-1, 1]) {
                const px = x + Math.cos(yaw) * hx * a + Math.sin(yaw) * hz * b,
                  pz = z - Math.sin(yaw) * hx * a + Math.cos(yaw) * hz * b;
                if (pushOut({ ...s, spec: SPECS[s.kind] }, px, pz, 0.5))
                  return false;
              }
          return true;
        };
        let best: RampEnd | undefined,
          least = 1e9;
        const along = Math.atan2(-l.frame.u[1], l.frame.u[0]);
        for (let u = u0 + 2; u < u1 - 2; u += 1)
          for (let v = v0 + 2; v < v1 - 2; v += 1) {
            const x = l.frame.origin[0] + l.frame.u[0] * u + l.frame.v[0] * v,
              z = l.frame.origin[1] + l.frame.u[1] * u + l.frame.v[1] * v;
            const d = Math.hypot(x - mouth.x, z - mouth.z);
            if (d >= least) continue;
            for (let k = 0; k < 4; k += 1) {
              const yaw = along + (k * Math.PI) / 2,
                c = Math.cos(yaw),
                s = -Math.sin(yaw);
              // There must be a lane before the nose, or one is stuck at once.
              if (
                [0, 2.5, 5, 7.5].every((m) => free(x + c * m, z + s * m, yaw))
              ) {
                least = d;
                best = {
                  floor: f.floorId,
                  label: room.name,
                  x,
                  y: f.base,
                  z,
                  yaw,
                };
                break;
              }
            }
          }
        if (best) out.push(best);
      }
  return out.sort((a, b) => b.y - a.y);
}

/** Where one can go from here: nothing unless one stands at an end of the ramp. */
export function rampFrom(
  ends: readonly RampEnd[],
  at: { x: number; y: number; z: number },
): RampEnd[] {
  const here = ends.find(
    (e) =>
      Math.abs(e.y - at.y) < 1.2 && Math.hypot(e.x - at.x, e.z - at.z) < 3.6,
  );
  return here ? ends.filter((e) => e !== here) : [];
}
