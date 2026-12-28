import type { Camera, PerspectiveCamera } from 'three';
import * as driving from '../../driving/api';
import type { Cabin } from '../../driving/api';
import { RideCamera } from '../../driving/camera';
import { exitPlaces } from '../../driving/exit';
import { driver } from '../../driving/hook';
import { Rider, placeOf, seatsOf } from '../../driving/rider';
import { ground } from '../../minigames/world/routes';
import { useAppStore } from '../../state/app-store';
import { gameInput, useMiniGameStore } from '../../state/minigame-store';
import { walkMap } from '../../state/npc-store';
import { usePlayerStore } from '../../state/player-store';
import type { CameraMode } from '../../state/player-store';
import { useTaskStore } from '../../state/task-store';
import type { Interactable } from '../../systems/interaction';
import { DEFAULT_AVATAR } from '../../systems/save';
import type { Avatar } from '../../systems/save';
import type { TrackPoint } from '../net/track';
import type { Peer } from '../protocol';
import { useRoomStore } from '../store';
import type { Rides } from './ride';
import { freeSeat, takenAlong, takenSample } from './taken';
import type { Taken } from './taken';

// Friends in one car. Whoever sits with somebody only says so: every page puts
// him into the vehicle of the driver as it is seen there. Your own seat takes
// the walking body along, the same way as the wheel does (`driver.seat`).

/** One gets in and out below this speed (m/s), and this near (m). */
const SLOW = 2.5,
  REACH = 2.6;

interface Seen {
  peer: Peer;
  point: TrackPoint;
  rig: { group: { visible: boolean } };
  sign: {
    sprite: { position: { set(x: number, y: number, z: number): void } };
  };
}

export class Passengers {
  private readonly riders = new Map<string, Rider>();
  private readonly eyes: RideCamera;
  private you: (Taken & { rider: Rider; before: CameraMode }) | undefined;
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
      drop: () => this.leave(false),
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
      if (!cabin) continue;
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
    if (!cabin || !seat || this.you) return;
    const avatar = useAppStore.getState().profile?.avatar ?? DEFAULT_AVATAR;
    const { mode, setMode } = usePlayerStore.getState();
    this.you = { by: peer.id, seat, rider: new Rider(avatar), before: mode };
    if (mode !== 'free') setMode('third');
    this.eyes.begin(cabin.motion.yaw, cabin.motion.y);
    useTaskStore.getState().setFocus(undefined);
    useTaskStore.getState().notify(`You ride with ${peer.name}. E: get out`);
  }

  /** @param stand beside the vehicle; else somebody else puts the player down. */
  private leave(stand: boolean) {
    const { you, last } = this;
    if (!you) return;
    this.you = undefined;
    you.rider.dispose();
    driver.seat = undefined;
    this.eyes.fov(0);
    const { mode, setMode, requestTeleport } = usePlayerStore.getState();
    if (mode !== 'free') setMode(you.before);
    if (!stand || !last) return;
    const { motion: m, spec } = last;
    const [x, , z] = placeOf(spec, you.seat);
    const cos = Math.cos(m.yaw),
      sin = Math.sin(m.yaw);
    const own = {
      ...spec,
      door: [x + 0.4, Math.abs(spec.door[1]) * (Math.sign(z) || -1)] as const,
    };
    const yaw = driver.rig?.look().yaw ?? 0;
    for (const [ax, az] of exitPlaces(own)) {
      const at = [m.x + cos * ax + sin * az, m.y, m.z - sin * ax + cos * az];
      const floor =
        walkMap.query && ground(walkMap.query, [at[0]!, m.y, at[2]!], 1);
      if (!floor || Math.hypot(floor[0] - at[0]!, floor[2] - at[2]!) > 0.3)
        continue;
      return requestTeleport({ position: floor, yaw });
    }
    requestTeleport({ position: [m.x, m.y, m.z], yaw });
  }

  /** After all vehicles have moved. */
  update(dt: number, list: readonly Seen[]) {
    this.list = list;
    for (const f of list) {
      const t = takenAlong(f.point);
      const cabin = t && this.cabin(t.by);
      if (!t || !cabin) {
        this.forget(f.peer.id);
        continue;
      }
      let rider = this.riders.get(f.peer.id);
      if (!rider) {
        rider = new Rider(f.peer.look as Avatar);
        this.riders.set(f.peer.id, rider);
      }
      f.rig.group.visible = false;
      this.put(rider, cabin, t.seat, false, dt);
      const { motion: m, spec } = cabin;
      const [x, , z] = placeOf(spec, t.seat);
      const cos = Math.cos(m.yaw),
        sin = Math.sin(m.yaw);
      f.sign.sprite.position.set(
        m.x + cos * x + sin * z,
        m.y + spec.height + (spec.kind === 'bike' ? 0.95 : 0.6),
        m.z - sin * x + cos * z,
      );
    }
    this.own(dt);
  }

  private put(
    rider: Rider,
    { model, spec, motion }: Cabin,
    seat: number,
    inside: boolean,
    dt: number,
  ) {
    if (!model) return;
    rider.sit(model.body);
    rider.show(true, inside);
    rider.along(spec, motion, seat, 0, dt);
  }

  private own(dt: number) {
    const { you } = this;
    if (!you) return;
    const cabin = this.rides.cabin(you.by);
    if (!cabin) return this.leave(true);
    this.last = cabin;
    // Two on one seat: whoever came to the room first keeps it.
    const me = Number(useRoomStore.getState().you?.slice(1) ?? 0);
    for (const t of this.taken(you.by))
      if (t.seat === you.seat && Number(t.id.slice(1)) < me) {
        const other = this.free(you.by, cabin);
        if (!other) return this.leave(true);
        you.seat = other;
      }
    const { motion: m } = cabin;
    if (!useAppStore.getState().overlay && gameInput.consume('interact')) {
      if (Math.abs(m.ahead) < SLOW) return this.leave(true);
      useTaskStore.getState().notify('Wait until the car is slow.');
    }
    const { at } = this.seat;
    at[0] = m.x;
    at[1] = m.y;
    at[2] = m.z;
    this.seat.yaw = m.yaw - Math.PI / 2;
    driver.seat = this.seat;
    const inside = usePlayerStore.getState().mode === 'first';
    this.put(you.rider, cabin, you.seat, inside, dt);
    this.eyes.update(cabin, dt, { phase: 'drive', feet: at, rider: you.rider });
  }

  /** What the others hear of you while you are taken along. */
  sample(ms: number) {
    const { you, seat } = this;
    return you && takenSample(ms, seat.at, seat.yaw, you);
  }

  forget(id: string) {
    this.riders.get(id)?.dispose();
    this.riders.delete(id);
  }
  dispose() {
    this.leave(true);
    for (const id of [...this.riders.keys()]) this.forget(id);
    driver.friends = undefined;
  }
}
