import type { Camera, PerspectiveCamera } from 'three';
import * as driving from '../../driving/api';
import type { Cabin } from '../../driving/api';
import {
  besideDoor,
  doorTowards,
  facingDoor,
  outOf,
  Walk,
  wayRound,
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
/** The car has moved on, so the way to its door is another one (m, rad). */
const MOVED = 0.2,
  TURNED = 0.08;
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
  boarding: Boarding;
  /** Where the vehicle stood when the way was made. */
  car: { x: number; z: number; yaw: number };
  other: boolean;
  exit: Vec3 | undefined;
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
    this.you = {
      by: peer.id,
      seat,
      rider: new Rider(avatar),
      before: mode,
      phase: 'walk',
      t: 0,
      walk: new Walk(at, this.seat.yaw),
      boarding: new Boarding(cabin.spec, true),
      car: { x: 0, z: 0, yaw: 0 },
      other: false,
      exit: undefined,
    };
    this.toSeat(this.you, cabin);
    driver.seat = this.seat;
    if (mode !== 'free') setMode('third');
    this.eyes.begin(cabin.motion.yaw, at[1]);
    useTaskStore.getState().setFocus(undefined);
  }

  /** The way to the door of the seat, round the car as it stands now. */
  private toSeat({ car, walk, seat }: Own, { spec, motion: m }: Cabin) {
    const own = seatSpec(spec, seat);
    Object.assign(car, { x: m.x, z: m.z, yaw: m.yaw });
    walk.go(
      this.way({ spec, motion: m }, outOf(m, besideDoor(own))),
      m.yaw + facingDoor(own),
    );
  }
  private way(
    { spec, motion: m }: Pick<Cabin, 'spec' | 'motion'>,
    goal: readonly [number, number],
  ) {
    const [x, y, z] = this.seat.at;
    const around = driving.surroundings();
    return wayRound(
      spec,
      m,
      [x, z],
      goal,
      (a, b) =>
        around?.open({ x: a[0], y, z: a[1] }, { x: b[0], y, z: b[1] }) ?? true,
    );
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
    const { spec, motion: m } = cabin;
    const own = seatSpec(spec, you.seat);
    const door = doorTowards(own, m, at[0], at[2]);
    you.other = door !== own;
    const [x, z] = outOf(m, besideDoor(door));
    const near = Math.hypot(x - at[0], z - at[2]) < 0.6;
    you.exit =
      near && driving.surroundings()!.free(x, at[1], z) ? [x, at[1], z] : at;
    you.boarding.out();
    Object.assign(you.car, { x: m.x, z: m.z, yaw: m.yaw });
    this.seat.out = { at: [x, at[1], z], yaw: m.yaw + facingDoor(door) };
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
      if (!cabin) return;
      if (!a || a.boarding.way === 'out') {
        this.forget(id);
        const onFoot = atDoor(f.foot, cabin.motion);
        a = {
          rider: new Rider(f.peer.look as Avatar),
          cabin,
          seat: t.seat,
          boarding: new Boarding(cabin.spec, onFoot),
          other: false,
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
      const { car, walk } = you;
      if (
        Math.hypot(m.x - car.x, m.z - car.z) > MOVED ||
        Math.abs(Math.sin(m.yaw - car.yaw)) > TURNED
      )
        this.toSeat(you, this.last!);
      const there = walk.step(dt, this.floor);
      seat.yaw = walk.yaw;
      if (there) {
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
    } else if (you.phase === 'away') {
      rider = undefined;
      you.rider.show(false, false);
      const there = you.walk.step(dt, this.floor);
      seat.yaw = you.walk.yaw;
      if (there || you.t > WALK_MOST) return this.stand([...seat.at], seat.yaw);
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
    const { spec, motion: m } = cabin;
    const { seat } = this;
    const { car } = you;
    const own = seatSpec(spec, you.seat);
    const door = doorTowards(
      own,
      m,
      ...outOf(m, [0, you.other ? -own.door[1] : own.door[1]]),
    );
    const [x, z] = outOf(m, besideDoor(door));
    // The driver went on while one got out: then the ground beside the door will do.
    const moved = Math.hypot(m.x - car.x, m.z - car.z) > MOVED;
    seat.at[0] = x;
    seat.at[1] = this.floor(x, z, m.y) ?? m.y;
    seat.at[2] = z;
    seat.yaw = m.yaw + facingDoor(door);
    seat.walks = true;
    seat.out = undefined;
    you.phase = 'away';
    you.t = 0.001;
    you.walk = new Walk(seat.at, seat.yaw);
    const { exit } = you;
    if (exit && !moved && Math.hypot(exit[0] - x, exit[2] - z) > 0.05)
      you.walk.go(this.way(cabin, [exit[0], exit[2]]));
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
      if (walks) this.toSeat(you, cabin);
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
