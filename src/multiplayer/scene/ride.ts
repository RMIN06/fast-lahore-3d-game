import type { Object3D } from 'three';
import type { Cabin } from '../../driving/api';
import { Garage } from '../../driving/model';
import type { Lamps, VehicleModel } from '../../driving/model';
import { Motion } from '../../driving/motion';
import { Rider } from '../../driving/rider';
import { SPECS } from '../../driving/specs';
import { air } from '../../realism/atmosphere';
import type { VehicleKind } from '../../realism/manifest';
import type { Avatar } from '../../systems/save';
import type { TrackPoint } from '../net/track';

// The car or motorbike of a friend. Only place, direction, kind and colour come
// over the line; wheels, steering, slope and leaning follow from the way.

const clamp = (v: number, most: number) => Math.min(most, Math.max(-most, v));

class Ride {
  readonly motion: Motion;
  private readonly rider: Rider;
  private readonly lamps: Lamps = {
    head: 0,
    tail: 0,
    brake: 0,
    back: 0,
    blink: 0,
  };
  model: VehicleModel | undefined;
  private gone = false;
  private fresh = true;

  constructor(
    garage: Garage,
    readonly kind: VehicleKind,
    readonly colour: number,
    look: Avatar,
    name: string,
  ) {
    this.motion = new Motion(SPECS[kind]);
    this.rider = new Rider(look);
    garage.make(kind, colour).then(
      (model) => {
        if (this.gone) model?.dispose();
        else if (model) {
          model.group.name = name;
          this.model = model;
        }
      },
      () => undefined,
    );
  }

  /** False as long as there is nothing to see yet. */
  move(p: TrackPoint, dt: number): boolean {
    const { motion: m, model, lamps } = this;
    const { spec } = m;
    const dx = p.x - m.x,
      dy = p.y - m.y,
      dz = p.z - m.z;
    const far = Math.hypot(dx, dz);
    if (this.fresh || far > 4) {
      this.fresh = false;
      m.put(p);
    } else if (dt > 0) {
      const soft = Math.min(1, dt * 8);
      const ahead = (dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw)) / dt;
      const turn =
        Math.atan2(Math.sin(p.yaw - m.yaw), Math.cos(p.yaw - m.yaw)) / dt;
      lamps.brake = Math.abs(ahead) < Math.abs(m.ahead) - 4 * dt ? 1 : 0;
      m.ahead += (ahead - m.ahead) * soft;
      m.vx = Math.cos(p.yaw) * m.ahead;
      m.vz = -Math.sin(p.yaw) * m.ahead;
      m.reversing = m.ahead < -0.3;
      m.spin += (turn - m.spin) * soft;
      const steer =
        Math.abs(m.ahead) > 0.5
          ? Math.atan((m.spin * (spec.front - spec.rear)) / m.ahead)
          : 0;
      m.steer += (clamp(steer, spec.lock) - m.steer) * soft;
      m.roll += (ahead * dt) / spec.wheel;
      m.rollBack = m.roll;
      if (far > 0.02)
        m.slope +=
          (clamp((Math.sign(ahead) * dy) / far, 0.35) - m.slope) *
          Math.min(1, dt * 5);
      // A motorbike leans into the curve, a car a little out of it.
      const side = m.spin * m.ahead;
      const lean =
        spec.kind === 'bike'
          ? -clamp(side / 9.81, 0.6)
          : clamp(side * spec.roll, 0.1);
      m.lean += (lean - m.lean) * soft;
      m.x = p.x;
      m.y = p.y;
      m.z = p.z;
      m.yaw = p.yaw;
    }
    if (!model) return false;
    lamps.head = lamps.tail = air.uDay.value < 0.45 || p.y < -1 ? 1 : 0;
    lamps.back = m.reversing ? 1 : 0;
    model.set(m, lamps, 0, 0);
    this.rider.sit(model.body as Object3D);
    this.rider.show(true, false);
    this.rider.update(spec, m, 1, 0, m.steer * 0.7, dt);
    return true;
  }

  dispose() {
    this.gone = true;
    this.rider.dispose();
    this.model?.dispose();
  }
}

/** The vehicles of all friends. */
export class Rides {
  readonly garage = new Garage();
  private readonly list = new Map<string, Ride>();

  /** Draws the friend at the wheel; false when only the friend can be drawn. */
  move(
    id: string,
    look: Avatar,
    kind: VehicleKind,
    p: TrackPoint,
    dt: number,
  ): boolean {
    let ride = this.list.get(id);
    if (ride && (ride.kind !== kind || ride.colour !== (p.colour ?? 0))) {
      this.leave(id);
      ride = undefined;
    }
    if (!ride) {
      ride = new Ride(this.garage, kind, p.colour ?? 0, look, `ride:${id}`);
      this.list.set(id, ride);
    }
    return ride.move(p, dt);
  }
  /** The vehicle of a friend, for those who sit in it with him. */
  cabin(id: string): Cabin | undefined {
    const ride = this.list.get(id);
    if (!ride?.model) return undefined;
    return { spec: ride.motion.spec, motion: ride.motion, model: ride.model };
  }
  leave(id: string) {
    this.list.get(id)?.dispose();
    this.list.delete(id);
  }
  dispose() {
    for (const id of [...this.list.keys()]) this.leave(id);
    this.garage.dispose();
  }
}

export { Passengers } from './passengers';
