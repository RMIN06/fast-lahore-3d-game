import * as driving from '../../driving/api';
import type { Cabin, Lent } from '../../driving/api';
import { doorTowards } from '../../driving/approach';
import { Garage } from '../../driving/model';
import type { Lamps, VehicleModel } from '../../driving/model';
import { Motion } from '../../driving/motion';
import { Rider } from '../../driving/rider';
import { SPECS } from '../../driving/specs';
import type { VehicleSpec } from '../../driving/specs';
import { air } from '../../realism/atmosphere';
import type { VehicleKind } from '../../realism/manifest';
import type { Avatar } from '../../systems/save';
import { useMiniGameStore } from '../../state/minigame-store';
import type { TrackPoint } from '../net/track';
import { useRoomStore } from '../store';
import type { Vehicle } from '../../driving/fleet';
import { atDoor, Boarding } from './boarding';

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
  /** How far he has got in or out. */
  readonly boarding: Boarding;
  /** The door he uses. */
  private doorSpec: VehicleSpec;
  /** Where he sat down in it: it may roll before its picture is there. */
  private from: [number, number, number] | undefined;
  /** What stood here before he took it. */
  private lent: Lent | undefined;
  private asked = false;
  /** The same for damage: dents, smoke and fire (src/driving/sharing.ts). */
  private bent: Vehicle | undefined;
  /** He is out, and it stands here as one that everybody can take. */
  private stands: (() => boolean) | undefined;

  constructor(
    garage: Garage,
    readonly kind: VehicleKind,
    readonly colour: number,
    look: Avatar,
    private readonly peer: string,
    /** Where he was seen on foot beside the door. */
    private readonly foot: Readonly<TrackPoint> | undefined,
    /** He came to the room before you: he keeps what both get into. */
    private readonly first: boolean,
  ) {
    this.motion = new Motion(SPECS[kind]);
    this.boarding = new Boarding(SPECS[kind], Boolean(foot));
    this.doorSpec = SPECS[kind];
    this.rider = new Rider(look);
    garage.make(kind, colour).then(
      (model) => {
        if (this.gone) model?.dispose();
        else if (model) {
          model.group.name = `ride:${peer}`;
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
      if (!this.from) {
        this.from = [p.x, p.y, p.z];
        const { foot } = this;
        if (foot) this.doorSpec = doorTowards(spec, m, foot.x, foot.z);
      }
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
    if (!this.asked) {
      this.asked = true;
      // The cars of a small game are its own.
      if (!useMiniGameStore.getState().active)
        this.lent = driving.takeAlong(this.kind, this.from!, this.first);
      const { lent, colour, motion } = this;
      this.bent = driving
        .sharing()
        ?.drives(
          this.peer,
          { spec: motion.spec, motion, model, colour },
          lent?.home,
          lent?.was,
        );
    }
    this.boarding.step(dt, m.ahead);
    lamps.head = lamps.tail = air.uDay.value < 0.45 || p.y < -1 ? 1 : 0;
    lamps.back = m.reversing ? 1 : 0;
    this.draw(
      this.boarding.way === 'sits' ? spec : this.doorSpec,
      m.steer * 0.7,
      dt,
    );
    return true;
  }

  /** He stands beside it on his own feet: `foot`. False when he is seen to be out. */
  out(foot: TrackPoint, dt: number): boolean {
    const { motion: m, boarding, lamps } = this;
    if (!this.model || !this.asked) return false;
    if (boarding.way !== 'out') {
      if (!atDoor(foot, m)) return false;
      boarding.out();
      this.doorSpec = doorTowards(m.spec, m, foot.x, foot.z);
      m.ahead = m.vx = m.vz = m.spin = m.steer = 0;
      m.lean = 0;
      m.reversing = false;
      lamps.head = lamps.tail = lamps.brake = lamps.back = 0;
    }
    boarding.step(dt);
    if (boarding.over) return false;
    this.draw(this.doorSpec, 0, dt);
    return true;
  }
  private draw(spec: VehicleSpec, glance: number, dt: number) {
    const { model, boarding, motion: m, rider } = this;
    const { door, stand } = boarding.parts;
    model!.set(m, this.lamps, stand, door);
    rider.sit(model!.body);
    rider.show(true, false);
    rider.update(spec, m, boarding.k, stand, glance, dt);
  }

  /** Nobody sits in it: it stays where it is. False when this picture of it can go. */
  stay(): boolean {
    this.rider.show(false, false);
    if (!this.lent || !this.model) return false;
    const { x, y, z, yaw } = this.motion;
    this.stands ??= driving.standsHere(
      this.kind,
      [x, y, z],
      yaw,
      this.colour,
      this.lent,
      this.bent,
    );
    return !this.stands();
  }

  dispose() {
    this.gone = true;
    driving.sharing()?.gone(this.bent);
    if (this.lent && !this.stands) driving.giveBack(this.lent);
    this.rider.dispose();
    this.model?.dispose();
  }
}

/** The vehicles of all friends. */
export class Rides {
  readonly garage = new Garage(false);
  private readonly list = new Map<string, Ride>();

  /**
   * Draws the friend at the wheel; false when only the friend can be drawn.
   * @param foot where he was seen on foot last.
   */
  move(
    id: string,
    look: Avatar,
    kind: VehicleKind,
    p: TrackPoint,
    dt: number,
    foot?: TrackPoint,
  ): boolean {
    let ride = this.list.get(id);
    if (
      ride &&
      (ride.kind !== kind ||
        ride.colour !== (p.colour ?? 0) ||
        ride.boarding.way === 'out')
    ) {
      this.leave(id);
      ride = undefined;
    }
    if (!ride) {
      ride = new Ride(
        this.garage,
        kind,
        p.colour ?? 0,
        look,
        id,
        atDoor(foot, p) ? { ...foot } : undefined,
        Number(id.slice(1)) <
          Number(useRoomStore.getState().you?.slice(1) ?? Infinity),
      );
      this.list.set(id, ride);
    }
    return ride.move(p, dt);
  }
  /** The friend is on foot: true as long as he is drawn getting out of his vehicle. */
  out(id: string, foot: TrackPoint, dt: number): boolean {
    const ride = this.list.get(id);
    if (!ride) return false;
    if (ride.out(foot, dt)) return true;
    if (!ride.stay()) this.leave(id);
    return false;
  }
  /** Is he getting out, or is nobody at the wheel any more? */
  leaving(id: string): boolean {
    const ride = this.list.get(id);
    return !ride || ride.boarding.way === 'out';
  }
  /** 0 beside the door, 1 at the wheel; undefined on foot. For tests. */
  k(id: string): number | undefined {
    return this.list.get(id)?.boarding.k;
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
    driving.friendsGone();
    this.garage.dispose();
  }
}

export { Passengers } from './passengers';
