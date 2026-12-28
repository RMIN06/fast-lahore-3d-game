import type { Camera, PerspectiveCamera } from 'three';
import * as driving from '../../driving/api';
import type { Cabin } from '../../driving/api';
import {
  doorTowards,
  DoorWalk,
  outOf,
  Walk,
  wayFrom,
} from '../../driving/approach';
import { RideCamera } from '../../driving/camera';
import { exitPlace } from '../../driving/exit';
import { driver } from '../../driving/hook';
import { Rider, placeOf, seatSpec, seatsOf } from '../../driving/rider';
import { useAppStore } from '../../state/app-store';
import {
  gameInput,
  physicsRef,
  useMiniGameStore,
} from '../../state/minigame-store';
import { usePlayerStore } from '../../state/player-store';
import type { CameraMode } from '../../state/player-store';
import { useTaskStore } from '../../state/task-store';
import type { Interactable } from '../../systems/interaction';
import type { Vec3 } from '../../systems/player-controller';
import { DEFAULT_AVATAR } from '../../systems/save';
import type { Avatar } from '../../systems/save';
import type { TrackPoint } from '../net/track';
import type { Peer } from '../protocol';
import { useRoomStore } from '../store';
import { atDoor, Boarding } from './boarding';
import type { Rides } from './ride';
import { freeSeat, takenAlong, takenSample } from './taken';
import type { Taken } from './taken';

// Friends in one car. Whoever sits with somebody only says so: every page puts
// him into the vehicle of the driver as it is seen there. Your own seat takes
// the walking body along, the same way as the wheel does (`driver.seat`): on foot
// to the door of the seat, in, along, out, and on foot again.

/** One gets in and out below this speed (m/s), and this near (m). */
const SLOW = 2.5,
  REACH = 2.6;
/** The car has moved on, so the place to stand is another one (m). */
const MOVED = 0.2;
/** Longer than this nobody walks to a door (s). */
const WALK_MOST = 12;

interface Seen {
  peer: Peer;
  point: TrackPoint;
  foot: TrackPoint | undefined;
  rig: { group: { visible: boolean } };
  sign: {
    sprite: { position: { set(x: number, y: number, z: number): void } };
  };
}

/** A friend who is taken along, as he is drawn here. */
interface Along {
  rider: Rider;
  cabin: Cabin;
  seat: number;
  boarding: Boarding;
  /** He gets out by the door of the other side. */
  other: boolean;
}

interface Own extends Taken {
  rider: Rider;
  before: CameraMode;
  phase: 'walk' | 'sits' | 'away';
  t: number;
  walk: Walk;
  toDoor: DoorWalk;
  boarding: Boarding;
  other: boolean;
  /** The way out, and where the vehicle stood then. */
  leaves: ReturnType<typeof wayFrom> | undefined;
  car: { x: number; z: number };
}

export class Passengers {
  private readonly riders = new Map<string, Along>();
  private readonly eyes: RideCamera;
  private you: Own | undefined;
  private last: Cabin | undefined;
  private readonly seat: NonNullable<typeof driver.seat> = {
    at: [0, 0, 0],
    yaw: 0,
    walks: false,
  };
  private list: readonly Seen[] = [];

  constructor(
    private readonly rides: Rides,
    camera: Camera,
  ) {
    this.eyes = new RideCamera(camera as PerspectiveCamera);
    driver.friends = {
      near: (feet) => this.near(feet),
      drop: () => this.end(),
    };
  }

  private cabin(id: string): Cabin | undefined {
    return id === useRoomStore.getState().you
      ? driving.cabin()
      : this.rides.cabin(id);
  }
  private *taken(by: string) {
    for (const f of this.list) {
      const t = takenAlong(f.point);
      if (t?.by === by) yield { id: f.peer.id, seat: t.seat };
    }
  }
  private free(by: string, cabin: Cabin) {
    return freeSeat(
      seatsOf(cabin.spec),
      [...this.taken(by)].map((t) => t.seat),
    );
  }

  /** Vehicles of friends with a free seat, for E. */
  private near(feet: readonly number[]): Interactable[] {
    if (this.you || driving.current() || useMiniGameStore.getState().active)
      return [];
    const out: Interactable[] = [];
    for (const { peer } of this.list) {
      const cabin = this.rides.cabin(peer.id);
      if (!cabin || this.rides.leaving(peer.id)) continue;
      const { motion: m, spec } = cabin;
      const far = Math.hypot(m.x - feet[0]!, m.z - feet[2]!);
      if (far > spec.half[0] + REACH || Math.abs(m.ahead) > SLOW) continue;
      if (Math.abs(m.y - feet[1]!) > 1.5 || !this.free(peer.id, cabin))
        continue;
      // The side of the vehicle that is nearest is what one looks at.
      const cos = Math.cos(m.yaw),
        sin = Math.sin(m.yaw);
      const most = spec.half[0] * 0.8;
      const along = Math.min(
        most,
        Math.max(-most, (feet[0]! - m.x) * cos - (feet[2]! - m.z) * sin),
      );
      out.push({
        id: `ride:${peer.id}`,
        type: 'fixture',
        position: [m.x + cos * along, m.y, m.z - sin * along],
        height: 0.9,
        label: `${peer.name}: ${spec.name}`,
        verb: 'Sit in',
        use: () => this.enter(peer),
      });
    }
    return out;
  }

  private enter(peer: Peer) {
    const cabin = this.rides.cabin(peer.id);
    const seat = cabin && this.free(peer.id, cabin);
    const player = physicsRef.current?.player;
    if (!cabin || !seat || this.you || !player) return;
    const avatar = useAppStore.getState().profile?.avatar ?? DEFAULT_AVATAR;
    const { mode, setMode } = usePlayerStore.getState();
    const { at } = this.seat;
    [at[0], at[1], at[2]] = player.feet();
    this.seat.yaw = driver.rig?.body?.() ?? player.yaw();
    this.seat.walks = true;
    this.seat.out = undefined;
    const walk = new Walk(at, this.seat.yaw);
    this.you = {
      by: peer.id,
      seat,
      rider: new Rider(avatar),
      before: mode,
      phase: 'walk',
      t: 0,
      walk,
      toDoor: new DoorWalk(
        walk,
        seatSpec(cabin.spec, seat),
        cabin.motion,
        driving.surroundings(),
      ),
      boarding: new Boarding(cabin.spec, true),
      other: false,
      leaves: undefined,
      car: { x: 0, z: 0 },
    };
    driver.seat = this.seat;
    if (mode !== 'free') setMode('third');
    this.eyes.begin(cabin.motion.yaw, at[1]);
    useTaskStore.getState().setFocus(undefined);
  }

  private readonly floor = (x: number, z: number, y: number) =>
    driving.surroundings()?.floor(x, z, y);

  /** Nothing holds the player any more; the body stays where it is. */
  private end() {
    const { you } = this;
    if (!you) return;
    this.you = undefined;
    you.rider.dispose();
    driver.seat = undefined;
    this.seat.out = undefined;
    this.eyes.fov(0);
    const { mode, setMode } = usePlayerStore.getState();
    if (mode !== 'free') setMode(you.before);
  }
  /** The same, and the feet are put down there. */
  private stand(at: Vec3, yaw: number) {
    this.end();
    // The world goes first when a visit ends.
    if (!physicsRef.current || !driver.rig) return;
    physicsRef.current.player.teleport(at);
    driver.rig.setBody(yaw);
  }

  private exitFrom(you: Own, { spec, motion: m }: Cabin): Vec3 | undefined {
    const around = driving.surroundings();
    if (!around) return undefined;
    const at = exitPlace(seatSpec(spec, you.seat), m, around);
    return at && [at.x, at.y, at.z];
  }
  /** At once: there is no car any more, or no room. */
  private throwOut() {
    const { you, last } = this;
    if (!you || !last) return this.end();
    if (you.phase !== 'sits') return this.end();
    const { x, y, z } = last.motion;
    this.stand(this.exitFrom(you, last) ?? [x, y, z], this.seat.yaw);
  }

  /** @param must the driver gets out too. */
  private getOut(you: Own, cabin: Cabin, must: boolean) {
    const at = this.exitFrom(you, cabin);
    if (!at) {
      if (must) return this.throwOut();
      return useTaskStore
        .getState()
        .notify('No room to get out here. Wait a little.');
    }
    this.leaveBy(you, cabin, at);
    you.boarding.out();
  }
  private leaveBy(you: Own, { spec, motion: m }: Cabin, at: Vec3) {
    const own = seatSpec(spec, you.seat);
    you.leaves = wayFrom(own, m, at, driving.surroundings()!);
    you.other = you.leaves.door !== own;
    you.car.x = m.x;
    you.car.z = m.z;
    this.seat.out = you.leaves;
  }

  /** After all vehicles have moved. */
  update(dt: number, list: readonly Seen[]) {
    this.list = list;
    for (const f of list) this.friend(f, dt);
    this.own(dt);
  }

  private friend(f: Seen, dt: number) {
    const { id } = f.peer;
    const t = takenAlong(f.point);
    let a = this.riders.get(id);
    if (t) {
      // The driver may be out a moment before those he took along.
      const cabin = this.cabin(t.by) ?? a?.cabin;
      // Without its picture there is no place for him in it yet.
      if (!cabin?.model?.group.parent) return this.forget(id);
      if (!a || a.boarding.way === 'out') {
        this.forget(id);
        const m = cabin.motion;
        const onFoot = atDoor(f.foot, m);
        const own = seatSpec(cabin.spec, t.seat);
        a = {
          rider: new Rider(f.peer.look as Avatar),
          cabin,
          seat: t.seat,
          boarding: new Boarding(cabin.spec, onFoot),
          other: onFoot && doorTowards(own, m, f.foot!.x, f.foot!.z) !== own,
        };
        this.riders.set(id, a);
      }
      a.cabin = cabin;
      a.seat = t.seat;
    } else {
      if (!a) return;
      const { motion: m, spec } = a.cabin;
      if (a.boarding.way !== 'out') {
        if (!atDoor(f.point, m)) return this.forget(id);
        const own = seatSpec(spec, a.seat);
        a.other = doorTowards(own, m, f.point.x, f.point.z) !== own;
        a.boarding.out();
      }
    }
    const { cabin, boarding } = a;
    if (!cabin.model?.group.parent) return this.forget(id);
    boarding.step(dt, cabin.motion.ahead);
    if (boarding.over) return this.forget(id);
    f.rig.group.visible = false;
    this.put(a.rider, a, false, dt);
    const { motion: m, spec } = cabin;
    const [x, , z] = placeOf(spec, a.seat);
    const [sx, sz] = outOf(m, [x, z]);
    f.sign.sprite.position.set(
      sx,
      m.y + spec.height + (spec.kind === 'bike' ? 0.95 : 0.6),
      sz,
    );
  }

  private put(
    rider: Rider,
    a: Pick<Along, 'cabin' | 'seat' | 'boarding' | 'other'>,
    inside: boolean,
    dt: number,
  ) {
    const { model, spec, motion } = a.cabin;
    if (!model) return;
    rider.sit(model.body);
    rider.show(true, inside);
    rider.along(spec, motion, a.seat, 0, dt, a.boarding.k, a.other);
  }

  private own(dt: number) {
    const { you, seat } = this;
    if (!you) return;
    // A game begins: like the wheel, the car lets go of the player.
    if (useMiniGameStore.getState().active) return this.throwOut();
    const cabin = this.rides.cabin(you.by) ?? (you.t ? this.last : undefined);
    if (!cabin?.model?.group.parent && you.phase !== 'away')
      return this.throwOut();
    if (cabin) this.last = cabin;
    const { motion: m } = this.last!;
    you.t += dt;
    const alone = this.rides.leaving(you.by);
    const wants =
      !useAppStore.getState().overlay && gameInput.consume('interact');
    let rider: Rider | undefined;
    if (you.phase === 'walk') {
      if (wants) return this.end();
      if (alone || Math.abs(m.ahead) > SLOW || you.t > WALK_MOST) {
        this.end();
        return useTaskStore.getState().notify('The car is gone.');
      }
      if (!this.keepSeat(you, this.last!, true)) return;
      const there = you.toDoor.step(dt, m, this.floor);
      seat.yaw = you.walk.yaw;
      if (there) {
        you.other = you.toDoor.other;
        you.phase = 'sits';
        seat.walks = false;
        const name = this.list.find((f) => f.peer.id === you.by)?.peer.name;
        useTaskStore
          .getState()
          .notify(`You ride with ${name ?? 'a friend'}. E: get out`);
      }
    }
    if (you.phase === 'sits') {
      if (you.boarding.way !== 'out') {
        if (!this.keepSeat(you, this.last!, false)) return;
        if (alone) this.getOut(you, this.last!, true);
        else if (wants && you.boarding.way === 'sits') {
          if (Math.abs(m.ahead) < SLOW) this.getOut(you, this.last!, false);
          else useTaskStore.getState().notify('Wait until the car is slow.');
        }
        if (this.you !== you) return;
      }
      you.boarding.step(dt, m.ahead);
      rider = you.rider;
      const inside = usePlayerStore.getState().mode === 'first';
      this.put(
        rider,
        {
          cabin: this.last!,
          seat: you.seat,
          boarding: you.boarding,
          other: you.other,
        },
        inside,
        dt,
      );
      seat.at[0] = m.x;
      seat.at[1] = m.y;
      seat.at[2] = m.z;
      seat.yaw = m.yaw - Math.PI / 2;
      if (you.boarding.over) this.onFoot(you, this.last!);
      // Thrown out: nothing may hold the player any more.
      if (this.you !== you) return;
    } else if (you.phase === 'away') {
      rider = undefined;
      you.rider.show(false, false);
      const there = you.walk.step(dt, this.floor);
      seat.yaw = you.walk.yaw;
      if (there || you.t > WALK_MOST)
        return this.stand(you.leaves!.to, seat.yaw);
    }
    driver.seat = seat;
    const phase =
      you.phase !== 'sits'
        ? you.phase
        : you.boarding.way === 'sits'
          ? 'drive'
          : you.boarding.way;
    this.eyes.update(this.last!, dt, { phase, feet: seat.at, rider });
  }

  /** Out: beside the door, and on from there to the free place. */
  private onFoot(you: Own, cabin: Cabin) {
    const { motion: m } = cabin;
    const { seat } = this;
    // The driver went on while one got out: what was free there is far now.
    if (Math.hypot(m.x - you.car.x, m.z - you.car.z) > MOVED) {
      const at = this.exitFrom(you, cabin);
      if (!at) return this.throwOut();
      this.leaveBy(you, cabin, at);
    }
    const { at, yaw, way } = you.leaves!;
    [seat.at[0], seat.at[1], seat.at[2]] = at;
    seat.yaw = yaw;
    seat.walks = true;
    seat.out = undefined;
    you.phase = 'away';
    you.t = 0.001;
    you.walk = new Walk(seat.at, yaw);
    you.walk.go(way);
  }

  /**
   * Two on one seat: whoever came to the room first keeps it, and nobody walks to
   * one that is taken. False: there is no other one.
   */
  private keepSeat(you: Own, cabin: Cabin, walks: boolean): boolean {
    const me = Number(useRoomStore.getState().you?.slice(1) ?? 0);
    for (const t of this.taken(you.by)) {
      if (t.seat !== you.seat || (!walks && Number(t.id.slice(1)) > me))
        continue;
      const other = this.free(you.by, cabin);
      if (!other) {
        useTaskStore.getState().notify('No seat is free any more.');
        if (walks) this.end();
        else this.throwOut();
        return false;
      }
      you.seat = other;
      if (walks) you.toDoor.to(seatSpec(cabin.spec, other), cabin.motion);
      return true;
    }
    return true;
  }

  /** What the others hear of you while you are taken along. */
  sample(ms: number) {
    const { you, seat } = this;
    return you && takenSample(ms, seat.at, seat.yaw, you);
  }

  /** 0 beside the door, 1 on the seat; undefined: not taken along. For tests. */
  k(id: string): number | undefined {
    return this.riders.get(id)?.boarding.k;
  }

  forget(id: string) {
    this.riders.get(id)?.rider.dispose();
    this.riders.delete(id);
  }
  dispose() {
    this.throwOut();
    for (const id of [...this.riders.keys()]) this.forget(id);
    driver.friends = undefined;
  }
}
