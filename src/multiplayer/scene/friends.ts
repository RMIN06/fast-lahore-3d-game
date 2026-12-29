import { Group, Vector3 } from 'three';
import type { Camera, Object3D, Scene } from 'three';
import type { MotionInput } from '../../realism/people-motion';
import { OPEN_END } from '../../realism/people-prayer';
import { npcCurtain, npcFeet } from '../../state/npc-store';
import { physicsRef } from '../../state/minigame-store';
import { usePlayerStore } from '../../state/player-store';
import { useTaskStore } from '../../state/task-store';
import { loadedCampus } from '../../world/campus';
import { CharacterRig } from '../../world/character-mesh';
import { soleAt } from '../../world/footing';
import { placeRound } from '../games/aside';
import { Bundler } from '../net/bundle';
import { Track } from '../net/track';
import type { TrackPoint } from '../net/track';
import { PHRASES, SAMPLE_MS } from '../protocol';
import type { Peer, Sample } from '../protocol';
import { isIn } from '../games/court';
import { useSideStore } from '../side';
import { useRoomStore, wire } from '../store';
import * as driving from '../../driving/api';
import { SPECS } from '../../driving/specs';
import { driver } from '../../driving/hook';
import { atDoor } from './boarding';
import { motionOf, vehicleOf } from './gait';
import { lastOf } from './heard';
import { hiddenFriends } from './hidden';
import type { Passengers, Rides } from './ride';
import { takenAlong } from './taken';
import { driverSample, ownSample } from './sample';
import { givesWay, SAME_CHAIR } from './seat';
import { Sign } from './sign';
import { knockedOf, Tosses } from './toss';
import type { Body } from './toss';

/** A ready phrase stays over the head this long (ms). */
const PHRASE_MS = 6000;
/** The nearest few in the list of the room get every triangle. */
const FULL_DETAIL = 4;
/** The sign floats this far over the head joint (m); without a body yet, at this height. */
const OVER_HEAD = 0.36,
  NO_HEAD = 1.62;
/** Friends walk through each other: nobody looks at a head from inside (m). */
const IN_THE_EYE = 0.45;
/** Whoever comes in on the spot of a friend is put beside them, in this time (ms). */
const ARRIVING_MS = 3000,
  ON_THE_SPOT = 0.8;

interface Friend {
  peer: Peer;
  look: string;
  rig: CharacterRig;
  track: Track;
  /** Time of the newest sample that is known. */
  newest: number;
  point: TrackPoint;
  /** Where he was seen on foot last. */
  foot: TrackPoint | undefined;
  /** Seconds until the next look for a vehicle near him. */
  next: number;
  /** Where the body stands; the same array as long as the friend is there. */
  feet: [number, number, number];
  known: boolean;
  speed: number;
  head: number;
  motion: MotionInput;
  sign: Sign;
}

const joint = new Vector3();

/** The bodies of the others in the room, and the news about your own. */
export class Friends {
  readonly group = new Group();
  private readonly list: Friend[] = [];
  private peers: readonly Peer[] = [];
  private bundler = new Bundler();
  private readonly joined = performance.now();
  private nextSample = 0;
  private arriving = true;
  /** The vehicles of friends; their code comes with the first one. */
  private rides: Rides | 'comes' | undefined;
  /** Who sits in the vehicles of others, you too. */
  private along: Passengers | undefined;
  private body: Object3D | undefined;
  /** Who is thrown up by the vehicle of a friend. */
  private readonly tosses = new Tosses(
    () => this.onFoot(),
    (id) => this.list.find((f) => f.peer.id === id)?.point,
    () => this.body,
  );
  private readonly stops: (() => void)[];

  constructor(
    private readonly scene: Scene,
    private readonly speaking: (id: string) => boolean,
  ) {
    this.group.name = 'friends';
    scene.add(this.group);
    this.stops = [
      wire.onMoves((id, samples) => {
        const f = this.list.find((x) => x.peer.id === id);
        if (!f) return;
        f.track.push(samples, performance.now());
        f.newest = samples.at(-1)?.[0] ?? f.newest;
      }),
      // What was sent while the line was gone is lost: say again where you are.
      useRoomStore.subscribe((s, before) => {
        if (s.status === 'in' && before.status !== 'in')
          this.bundler = new Bundler();
      }),
    ];
  }

  update(dt: number, camera: Camera): void {
    const now = performance.now();
    this.tell(now);
    this.tosses.update(dt, camera);
    const { peers, said, you } = useRoomStore.getState();
    const { seated, notify } = useTaskStore.getState();
    if (peers !== this.peers) this.sync(peers, now);
    let sits = false;
    for (const f of this.list) {
      const { group } = f.rig;
      f.known = f.track.at(now, f.point) || f.known;
      const shown = f.known && !hiddenFriends.has(f.peer.id);
      group.visible = shown;
      f.sign.sprite.visible = shown;
      if (!shown) {
        if (this.rides instanceof Object) this.rides.leave(f.peer.id);
        this.forget(f);
        continue;
      }
      const taken = takenAlong(f.point);
      const inside = Boolean(taken || vehicleOf(f.point.state));
      const sitting = f.point.state === 'sit' || f.point.state === 'pray';
      if (inside || sitting) this.tosses.forget(f.peer.id);
      const flies = this.tosses.place(f.peer.id, dt, f.point);
      this.move(f, dt, inside, flies);
      this.tosses.lift(f.peer.id, f.rig);
      const drives = this.ride(f, dt, camera);
      if (!inside) f.foot = Object.assign(f.foot ?? { ...f.point }, f.point);
      // His vehicle is still being fetched: he waits at the door, or is not seen.
      else if (!drives && !atDoor(f.foot, f.point)) group.visible = false;
      if (drives) group.visible = false;
      // Doors open for friends, and their chairs are taken: the game asks this
      // list, which the crowd (src/game/Npcs.tsx) writes anew in every frame.
      // Not those in a car: it would brake for its own passengers.
      if (taken) this.forget(f);
      else if (!npcFeet.includes(f.feet)) npcFeet.push(f.feet);
      if ((f.point.state === 'sit' && !taken) || f.point.state === 'pray')
        sits = true;
      if (
        seated &&
        you &&
        !taken &&
        givesWay(you, f.peer.id, seated, f.point)
      ) {
        // The way the game itself stands somebody up beside the furniture.
        usePlayerStore
          .getState()
          .requestTeleport({ position: seated.position, yaw: seated.yaw });
        notify(`${f.peer.name} sits here too. Please take another seat.`);
      }
      const line = said[f.peer.id];
      f.sign.say(
        f.peer.name,
        line && now - line.at < PHRASE_MS ? PHRASES[line.phrase] : undefined,
        this.speaking(f.peer.id),
        f.peer.away,
      );
      const { x, y, z } = f.point;
      if (f.rig.joint('head', joint))
        f.head += (joint.y - y - f.head) * Math.min(1, dt * 8);
      const kind = vehicleOf(f.point.state);
      f.sign.sprite.position.set(
        x,
        y + (kind ? SPECS[kind].height : f.head) + OVER_HEAD,
        z,
      );
      f.sign.place(camera.position.distanceTo(f.sign.sprite.position));
      const eye = camera.position;
      if (
        !drives &&
        !taken &&
        Math.hypot(eye.x - x, eye.z - z) < IN_THE_EYE &&
        Math.abs(eye.y - y - 1) < 1.2
      )
        group.visible = f.sign.sprite.visible = false;
    }
    this.along?.update(dt, this.list);
    if (this.arriving) this.arrive(now);
    // Everybody has an own crowd: somebody of yours may sit where a friend sits down.
    // A game that keeps the crowd out of its place goes first.
    if (sits) npcCurtain.current ??= this.curtain;
    else this.openCurtain();
  }

  /** Friends on their own feet whom a vehicle can hit: not those who sit, pray or play a match. */
  private *onFoot(): Iterable<Body> {
    const { match } = useRoomStore.getState();
    const { solos } = useSideStore.getState();
    for (const f of this.list) {
      const { id } = f.peer;
      const { state } = f.point;
      if (!f.known || !f.rig.group.visible || state === 'sit') continue;
      if (state === 'pray' || vehicleOf(state) || solos[id]) continue;
      if ((match && isIn(match, id)) || hiddenFriends.has(id)) continue;
      yield { id, rig: f.rig, feet: f.feet };
    }
  }

  /** For tests: who is drawn where. */
  seen() {
    return this.list.map((f) => ({
      id: f.peer.id,
      position: [...f.feet],
      yaw: f.rig.group.rotation.y,
      state: f.point.state,
      clip: f.rig.motion?.clip,
      visible: f.rig.group.visible && f.rig.ready,
      /** Seconds until he stands again after a push. */
      knocked: knockedOf(f.rig),
      /** Height of the head above the feet, a little late (m). */
      head: f.head,
      drives: this.scene.getObjectByName(`ride:${f.peer.id}`) !== undefined,
      /** 0 beside the door … 1 sits. */
      boards:
        this.along?.k(f.peer.id) ??
        (this.rides instanceof Object ? this.rides.k(f.peer.id) : undefined),
      sign: f.sign.sprite.visible ? { ...f.sign.words } : undefined,
    }));
  }

  dispose(): void {
    for (const stop of this.stops) stop();
    this.tosses.dispose();
    while (this.list.length) this.drop(this.list.length - 1);
    this.along?.dispose();
    if (this.rides instanceof Object) this.rides.dispose();
    this.rides = undefined;
    this.openCurtain();
    this.group.removeFromParent();
  }

  /** Everybody begins at the same door: the newcomer steps out of the others. */
  private arrive(now: number): void {
    const { player } = physicsRef.current ?? {};
    const there = this.list.filter((f) => f.known);
    if (!this.peers.length || now - this.joined > ARRIVING_MS)
      this.arriving = false;
    if (!this.arriving || !player || !there.length) return;
    this.arriving = false;
    const feet = player.feet();
    const free = (at: readonly number[], gap: number) =>
      there.every(
        (f) => Math.hypot(f.feet[0] - at[0]!, f.feet[2] - at[2]!) > gap,
      );
    // Who sits, on a chair or in a car, is not pulled out of it.
    const sits = driver.seat ?? useTaskStore.getState().seated;
    if (sits || free(feet, ON_THE_SPOT)) return;
    usePlayerStore.getState().requestTeleport({
      position: placeRound(loadedCampus.campus, feet, 1, (at) => free(at, 1)),
      yaw: player.yaw(),
    });
  }

  /** Your own place, ten times a second. */
  private tell(now: number): void {
    if (now < this.nextSample) return;
    this.nextSample = Math.max(this.nextSample + SAMPLE_MS, now);
    // The drawn body knows its place and direction in every frame and every view.
    if (!this.body?.parent)
      this.body = this.scene.getObjectByName('player-body');
    if (!this.body || !usePlayerStore.getState().ready) return;
    const bundle = this.bundler.add(this.own(now - this.joined, this.body));
    if (bundle) wire.sendMoves(bundle);
  }

  private own(ms: number, body: Object3D): Sample {
    const { seat } = driver;
    // Getting out: the others play that themselves, up to where the feet will stand.
    if (seat?.out) {
      const [x, y, z] = seat.out.at;
      return ownSample(ms, { x, y, z }, seat.out.yaw, 'idle');
    }
    // On the way to the door one is on foot, for everybody.
    if (seat && !seat.walks) {
      const wheel = driving.current();
      if (wheel) return driverSample(ms, wheel);
      const along = this.along?.sample(ms);
      if (along) return along;
    }
    return ownSample(
      ms,
      body.position,
      body.rotation.y,
      usePlayerStore.getState().animation,
      useTaskStore.getState().seated,
    );
  }

  private sync(peers: readonly Peer[], now: number): void {
    this.peers = peers;
    for (let i = this.list.length - 1; i >= 0; i -= 1) {
      const f = this.list[i]!;
      const peer = peers.find((p) => p.id === f.peer.id);
      if (!peer || JSON.stringify(peer.look) !== f.look) this.drop(i);
    }
    for (const peer of peers) {
      let f = this.list.find((x) => x.peer.id === peer.id);
      if (!f) {
        f = this.make(peer);
        this.list.push(f);
      }
      f.peer = peer;
      const last = lastOf(peer);
      if (last && last[0] > f.newest) {
        f.track.push([last], now);
        f.newest = last[0];
      }
    }
    this.list.forEach((f, i) => (f.rig.minLevel = i < FULL_DETAIL ? 0 : 1));
  }

  private make(peer: Peer): Friend {
    const rig = new CharacterRig(peer.look.body, peer.look);
    rig.ground = soleAt;
    rig.group.name = `friend:${peer.id}`;
    rig.group.visible = false;
    const sign = new Sign();
    sign.sprite.visible = false;
    this.group.add(rig.group, sign.sprite);
    return {
      peer,
      look: JSON.stringify(peer.look),
      rig,
      track: new Track(),
      newest: -1,
      point: { x: 0, y: 0, z: 0, yaw: 0, state: 'idle' },
      foot: undefined,
      next: 0,
      feet: [0, 0, 0],
      known: false,
      speed: 0,
      head: NO_HEAD,
      motion: { state: 'idle', distance: 0, dt: 0 },
      sign,
    };
  }

  /** At the wheel the vehicle is drawn, with the friend in it. */
  private ride(f: Friend, dt: number, camera: Camera): boolean {
    const kind = vehicleOf(f.point.state);
    const { id, look } = f.peer;
    // The code comes with the first friend, and the model when he walks up to a car:
    // then he gets in at once.
    if (!(this.rides instanceof Object)) {
      this.fetchRides(camera);
      return false;
    }
    if (kind) return this.rides.move(id, look, kind, f.point, dt, f.foot);
    if (takenAlong(f.point)) {
      this.rides.leave(id);
      return false;
    }
    const [x, y, z] = f.feet;
    if ((f.next -= dt) < 0) {
      f.next = 0.4;
      const near = driving.nearest([x, y, z], 4);
      if (near) this.rides.garage.want(near.kind);
    }
    return this.rides.out(id, f.point, dt);
  }
  private fetchRides(camera: Camera): void {
    if (!this.rides) {
      this.rides = 'comes';
      import('./ride').then(
        (m) => {
          if (this.rides !== 'comes') return;
          this.rides = new m.Rides();
          this.scene.add(this.rides.garage.root);
          this.along = new m.Passengers(this.rides, camera);
        },
        () => (this.rides = undefined),
      );
    }
  }

  private move(f: Friend, dt: number, inside: boolean, flies: boolean): void {
    const { rig, motion, feet, point } = f;
    // In a vehicle the walking body waits unseen where he got in.
    const waits = inside && f.foot !== undefined;
    const p = waits ? f.foot! : point;
    const state = waits ? 'idle' : point.state;
    let moved = Math.hypot(
      p.x - rig.group.position.x,
      p.z - rig.group.position.z,
    );
    // Neither a teleport nor a flight is a step.
    if (moved > 2 || flies) moved = 0;
    feet[0] = point.x;
    feet[1] = point.y;
    feet[2] = point.z;
    if (dt > 0) f.speed += (moved / dt - f.speed) * Math.min(1, dt * 10);
    const turn = p.yaw - rig.group.rotation.y;
    rig.group.position.set(p.x, p.y, p.z);
    rig.group.rotation.y = p.yaw;
    const praying = state === 'pray';
    motion.state = flies ? 'idle' : motionOf(state, f.speed);
    motion.distance = moved;
    motion.dt = dt;
    motion.turning =
      dt > 0 ? Math.atan2(Math.sin(turn), Math.cos(turn)) / dt : 0;
    motion.activity = praying
      ? 'pray'
      : this.speaking(f.peer.id)
        ? 'talk'
        : 'none';
    motion.prayed = praying ? (motion.prayed ?? 0) + dt : 0;
    motion.prayer = OPEN_END;
    rig.shoesOff = praying;
    rig.move(motion);
  }

  /** Keeps your own crowd off the chair of a friend. */
  private readonly curtain = (at: readonly [number, number, number]) =>
    this.list.some(
      ({ point: p, rig }) =>
        rig.group.visible &&
        (p.state === 'sit' || p.state === 'pray') &&
        Math.abs(p.y - at[1]) < 1 &&
        Math.hypot(p.x - at[0], p.z - at[2]) < SAME_CHAIR,
    );

  private openCurtain(): void {
    if (npcCurtain.current === this.curtain) npcCurtain.current = undefined;
  }

  /** The place is free again also while the crowd is not there to clear the list. */
  private forget(f: Friend): void {
    const at = npcFeet.indexOf(f.feet);
    if (at >= 0) npcFeet.splice(at, 1);
  }

  private drop(i: number): void {
    const [f] = this.list.splice(i, 1);
    if (!f) return;
    this.forget(f);
    if (this.rides instanceof Object) this.rides.leave(f.peer.id);
    this.along?.forget(f.peer.id);
    this.tosses.forget(f.peer.id);
    f.rig.group.removeFromParent();
    f.rig.dispose();
    f.sign.dispose();
  }
}
