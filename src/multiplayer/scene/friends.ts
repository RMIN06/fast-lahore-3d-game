import { Group, Vector3 } from 'three';
import type { Camera, Object3D, Scene } from 'three';
import type { MotionInput } from '../../realism/people-motion';
import { OPEN_END } from '../../realism/people-prayer';
import { npcCurtain, npcFeet } from '../../state/npc-store';
import { physicsRef } from '../../state/minigame-store';
import { usePlayerStore } from '../../state/player-store';
import { seatAt } from '../../state/seats';
import { useTaskStore } from '../../state/task-store';
import { loadedCampus } from '../../world/campus';
import { CharacterRig } from '../../world/character-mesh';
import { soleAt } from '../../world/footing';
import { Bundler } from '../net/bundle';
import { Track } from '../net/track';
import type { TrackPoint } from '../net/track';
import { PHRASES } from '../protocol';
import type { Peer, Sample } from '../protocol';
import { isIn } from '../games/court';
import { useSideStore } from '../side';
import { useRoomStore, wire } from '../store';
import * as driving from '../../driving/api';
import { SPECS } from '../../driving/specs';
import { driver } from '../../driving/hook';
import { stepAside } from './arrive';
import { atDoor } from './boarding';
import { actOf, looksAt } from './alive';
import { motionOf, vehicleOf } from './gait';
import { lastOf } from './heard';
import type { Guest } from '../../group-photo/store';
import { hiddenFriends } from './hidden';
import type { Passengers, Rides } from './ride';
import { takenAlong } from './taken';
import { driverSample, liveState, ownSample } from './sample';
import { givesWay, SAME_CHAIR } from './seat';
import { Sign } from './sign';
import { colourOf } from '../ui/colours';
import { knockedOf, Tosses } from './toss';
import type { Body } from './toss';
import { Harm } from './harm';
import { Wrecks } from './wrecks';
import { fighting } from '../../fight/hook';
import type { Foe } from '../../fight/hook';
import type { FriendOnMap } from '../../ui/menus/map-friends';

/** A ready phrase stays over the head this long (ms). */
const PHRASE_MS = 6000;
/** The nearest few in the list of the room get every triangle. */
const FULL_DETAIL = 4;
/** The sign floats this far over the head joint (m); without a body yet, at this height. */
const OVER_HEAD = 0.36,
  NO_HEAD = 1.62;
/** Friends walk through each other: nobody looks at a head from inside (m). */
const IN_THE_EYE = 0.45;
/** Still on the same chair (m). */
const SAME_PLACE = 0.03;
/** Your own place is looked at so often (ms); what of it is sent, net/bundle.ts says. */
const LOOK_MS = 50;
/**
 * Whoever comes in on the spot of a friend is put beside them, in this time (s). A
 * long picture counts only as so much: on a slow computer the news needs longer.
 */
const ARRIVING_S = 4,
  LONG_S = 0.1;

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
  /** Whom he looks at now. */
  eyes: Vector3;
  /** The place whose chair was asked for its height. */
  chair: [number, number, number] | undefined;
  sign: Sign;
}

const joint = new Vector3();
/** So near to the group photo a friend is asked into the row (m). */
const PHOTO_NEAR = 10;

/** The bodies of the others in the room, and the news about your own. */
export class Friends {
  readonly group = new Group();
  private readonly list: Friend[] = [];
  private peers: readonly Peer[] = [];
  private bundler = new Bundler();
  private readonly joined = performance.now();
  private nextSample = 0;
  /** Your place when it was looked at last, and what your body did then. */
  private readonly was = { at: 0, x: 0, z: 0, state: '', clip: '' };
  /** Their bodies are still to be made: one in a picture, so that none is long. */
  private toMake: Peer[] = [];
  private arriving = ARRIVING_S;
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
    (id) => this.list.find((f) => f.peer.id === id)?.track.delay,
  );
  /** Bent and burning vehicles, and those that were pushed. */
  private readonly wrecks = new Wrecks(
    (id) => this.list.find((f) => f.peer.id === id)?.track.delay,
  );
  /** Who is hurt, and who fights. */
  private readonly harm = new Harm(this.group);
  private readonly stops: (() => void)[];

  constructor(
    private readonly scene: Scene,
    private readonly speaking: (id: string) => boolean,
  ) {
    this.group.name = 'friends';
    scene.add(this.group);
    fighting.foes = () => this.foes();
    fighting.strike = (to, b) => wire.sendNote({ k: 'hit', to, b });
    this.stops = [
      wire.onMoves((id, samples) => {
        const f = this.list.find((x) => x.peer.id === id);
        if (!f) return;
        f.track.push(samples, performance.now());
        f.newest = samples.at(-1)?.[0] ?? f.newest;
      }),
      // What was sent while the line was gone is lost: say again where you are.
      useRoomStore.subscribe((s, before) => {
        if (s.status !== 'in' || before.status === 'in') return;
        this.bundler = new Bundler();
        this.nextSample = 0;
        if (before.status === 'lost')
          useTaskStore.getState().notify('You are back with your friends.');
      }),
    ];
  }

  update(dt: number, camera: Camera): void {
    const now = performance.now();
    this.tell(now);
    this.tosses.update(dt, camera);
    this.wrecks.update();
    this.harm.update(dt);
    const { peers, said, you } = useRoomStore.getState();
    const { seated, notify } = useTaskStore.getState();
    if (peers !== this.peers) this.sync(peers, now);
    else if (this.toMake.length) this.makeNext(now);
    const talker = this.list.find((f) => this.speaking(f.peer.id));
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
      const line = said[f.peer.id];
      const age = line ? now - line.at : Infinity;
      f.motion.actTime = undefined;
      if (inside || sitting || flies || !this.harm.pose(f.peer.id, f.motion))
        f.motion.act = line && actOf(line.phrase, age, this.farFrom(f));
      this.lookRound(f, talker, age);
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
      f.sign.say(
        f.peer.name,
        line && age < PHRASE_MS ? PHRASES[line.phrase] : undefined,
        this.speaking(f.peer.id),
        f.peer.away,
        undefined,
        this.harm.health(f.peer.id),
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
    if (this.arriving > 0) this.arrive(dt);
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

  /** For a fight (src/fight/fight.ts): who is there, and who is left alone. */
  private foes(): readonly Foe[] {
    const free = new Set([...this.onFoot()].map((b) => b.id));
    return this.list
      .filter((f) => f.known && f.rig.group.visible)
      .map(({ peer, point: { x, y, z, state } }) => ({
        id: peer.id,
        name: peer.name,
        x,
        y,
        z,
        health: this.harm.health(peer.id) ?? 100,
        no:
          peer.look.body !== 'male' || state === 'pray'
            ? 'Never.'
            : peer.away || !free.has(peer.id)
              ? 'Not now.'
              : undefined,
      }));
  }

  /** For the group photo: who stands near that place on his own feet. */
  guests([x, y, z]: readonly number[]): Guest[] {
    const free = new Set([...this.onFoot()].map((b) => b.id));
    return this.list
      .filter(
        ({ peer, point: p }) =>
          free.has(peer.id) &&
          !peer.away &&
          Math.hypot(p.x - x!, p.z - z!) < PHOTO_NEAR &&
          Math.abs(p.y - y!) < 2,
      )
      .map(({ peer }) => ({ id: peer.id, name: peer.name, look: peer.look }));
  }

  /** For the maps, twenty times a second: where everybody is. */
  places(): readonly FriendOnMap[] {
    return this.list
      .filter((f) => f.known)
      .map(({ peer, point }) => ({
        id: peer.id,
        name: peer.name,
        colour: colourOf(peer.id),
        at: [point.x, point.z],
        y: point.y,
        away: peer.away,
      }));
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
      act: f.motion.act,
      sign: f.sign.sprite.visible ? { ...f.sign.words } : undefined,
    }));
  }

  dispose(): void {
    for (const stop of this.stops) stop();
    this.tosses.dispose();
    this.wrecks.dispose();
    this.harm.dispose();
    fighting.foes = fighting.strike = undefined;
    while (this.list.length) this.drop(this.list.length - 1);
    this.along?.dispose();
    if (this.rides instanceof Object) this.rides.dispose();
    this.rides = undefined;
    this.openCurtain();
    this.group.removeFromParent();
  }

  /** Everybody begins at the same door: the newcomer steps out of the others. */
  private arrive(dt: number): void {
    const { player } = physicsRef.current ?? {};
    const there = this.list.filter((f) => f.known);
    if (!this.peers.length) this.arriving = 0;
    this.arriving -= Math.min(dt, LONG_S);
    if (this.arriving <= 0 || !player || !there.length) return;
    if (this.toMake.length) return;
    this.arriving = 0;
    const feet = player.feet();
    // Who sits, on a chair or in a car, is not pulled out of it.
    if (driver.seat ?? useTaskStore.getState().seated) return;
    const { you } = useRoomStore.getState();
    const position =
      you &&
      stepAside(
        loadedCampus.campus,
        you,
        feet,
        there.map((f) => f.feet),
      );
    if (position)
      usePlayerStore
        .getState()
        .requestTeleport({ position, yaw: player.yaw() });
  }

  /** Your own place, twenty times a second, and at once when you do something else. */
  private tell(now: number): void {
    // The drawn body knows its place and direction in every frame and every view.
    if (!this.body?.parent)
      this.body = this.scene.getObjectByName('player-body');
    const { body, was } = this;
    if (!body) return;
    const { ready, animation } = usePlayerStore.getState();
    const clip =
      (body.userData['rig'] as CharacterRig | undefined)?.motion?.clip ?? '';
    const news = animation !== was.state || clip !== was.clip;
    if (!ready || (now < this.nextSample && !news)) return;
    was.state = animation;
    was.clip = clip;
    this.nextSample = Math.max(this.nextSample + LOOK_MS, now);
    const bundle = this.bundler.add(this.own(now - this.joined, body));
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
    const { was } = this;
    const { x, z } = body.position;
    const speed =
      (Math.hypot(x - was.x, z - was.z) / Math.max(1, ms - was.at)) * 1000;
    was.at = ms;
    was.x = x;
    was.z = z;
    return ownSample(
      ms,
      body.position,
      body.rotation.y,
      liveState(usePlayerStore.getState().animation, was.clip, speed),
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
    this.toMake = [];
    for (const peer of peers) {
      const f = this.list.find((x) => x.peer.id === peer.id);
      if (f) this.renew(f, peer, now);
      else this.toMake.push(peer);
    }
    this.makeNext(now);
  }
  private makeNext(now: number): void {
    const peer = this.toMake.shift();
    if (peer) {
      const f = this.make(peer);
      this.list.push(f);
      this.renew(f, peer, now);
    }
    this.list.forEach((f, i) => (f.rig.minLevel = i < FULL_DETAIL ? 0 : 1));
  }
  private renew(f: Friend, peer: Peer, now: number): void {
    f.peer = peer;
    const last = lastOf(peer);
    if (!last || last[0] <= f.newest) return;
    f.track.push([last], now);
    f.newest = last[0];
  }

  /** From you to him (m). */
  private farFrom({ point }: Friend): number {
    const at = this.body?.position;
    return at
      ? Math.hypot(point.x - at.x, point.y - at.y, point.z - at.z)
      : Infinity;
  }

  /** Friends who stand together look at whoever talks, and at you when you are near. */
  private lookRound(f: Friend, talker: Friend | undefined, age: number): void {
    const { eyes, rig, point } = f;
    const other = talker && talker !== f && talker.known ? talker : undefined;
    const far = other
      ? Math.hypot(other.point.x - point.x, other.point.z - point.z)
      : Infinity;
    const at = this.body?.position;
    const whom = looksAt({
      state: point.state,
      talks: talker === f || age < PHRASE_MS / 2,
      toYou: this.farFrom(f),
      toTalker: far,
    });
    if (whom === 'talker')
      eyes.set(other!.point.x, other!.point.y + other!.head, other!.point.z);
    else if (whom === 'you' && at) eyes.set(at.x, at.y + NO_HEAD, at.z);
    rig.lookAt = whom ? eyes : undefined;
  }

  private make(peer: Peer): Friend {
    const rig = new CharacterRig(peer.look.body, peer.look);
    rig.ground = soleAt;
    rig.group.name = `friend:${peer.id}`;
    rig.group.visible = false;
    const sign = new Sign(colourOf(peer.id));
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
      eyes: new Vector3(),
      chair: undefined,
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
    // The body is let down to the height of this very chair.
    if (state !== 'sit') f.chair = undefined;
    else if (
      !f.chair ||
      Math.hypot(p.x - f.chair[0], p.z - f.chair[2]) > SAME_PLACE
    ) {
      f.chair = [p.x, p.y, p.z];
      motion.seat = seatAt(f.chair)?.height ?? motion.seat;
    }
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
