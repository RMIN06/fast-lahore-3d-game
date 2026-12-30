import { Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';
import { fxPlay } from '../fx/sound';
import { gameSpeed, shake } from '../fx/screen';
import { air } from '../realism/atmosphere';
import { vehiclesHome } from '../realism/vehicles';
import type { VehicleKind } from '../realism/manifest';
import { useAppStore, PAUSING } from '../state/app-store';
import {
  gameInput,
  physicsRef,
  useMiniGameStore,
} from '../state/minigame-store';
import { walkMap } from '../state/npc-store';
import { useGuideStore } from '../state/guide-store';
import { usePlayerStore } from '../state/player-store';
import { crowd } from '../state/salam-store';
import { actorPoses, useTaskStore } from '../state/task-store';
import type { Interactable } from '../systems/interaction';
import type { Vec3 } from '../systems/player-controller';
import type { World } from '../systems/physics';
import type { Avatar } from '../systems/save';
import { loadedCampus } from '../world/campus';
import { interiorLayouts } from '../world/interiors';
import { gamePeople, letDrive, mayDrive, mayUseKey } from './api';
import type { Lent, PlacedVehicle, VehicleNow } from './api';
import {
  DoorWalk,
  partsIn,
  partsOut,
  SHUT,
  secondsIn,
  secondsOut,
  Walk,
  wayFrom,
} from './approach';
import { Around } from './around';
import { HURRY_OUT, isBurning, isDead } from './burn';
import { Backing, HEARS } from './backing';
import { beamOff, beamRests, headBeam } from './beam';
import { bushes } from './bushes';
import { evenings } from './evening';
import { RideCamera, wrap } from './camera';
import type { RideNow } from './camera';
import { Wearing } from './damage';
import { Sharing } from './sharing';
import { dashOff, dashRests } from './dash';
import { bump, kept, onFoot } from './bump';
import { Crowd, safeSpeed } from './dodge';
import type { Walker } from './dodge';
import { DriveEffects } from './effects';
import { exitPlace, nearestOf, wayOut } from './exit';
import { Fleet } from './fleet';
import type { Vehicle } from './fleet';
import { driver } from './hook';
import { Knocks } from './knocks';
import { lights } from './light';
import { Garage } from './model';
import type { Lamps } from './model';
import type { Controls } from './motion';
import { panes } from './panes';
import { poles } from './poles';
import { scorch } from './scorch';
import type { DrivePart, DriveView } from './parts';
import { pushing } from './pushing';
import { Rider } from './rider';
import { VehicleSound, wantDriveSounds } from './sound';
import { rampFloors, rampFrom, rampMouth } from './ramp';
import type { RampEnd } from './ramp';
import { RampSigns } from './signs';
import { KMH } from './specs';
import type { VehicleSpec } from './specs';
import { useDriveStore } from './store';
import { vehicleLines } from './walls';

// One ride after the other: walk to the door, get in, drive, get out. The rules
// are in motion.ts, around.ts, dodge.ts and exit.ts, the pictures in model.ts,
// rider.ts and effects.ts; this brings them together, once per picture.

/** On foot in 'walk' (to the door) and in 'away' (from the door to a free place). */
export type Phase = 'walk' | 'in' | 'drive' | 'stop' | 'out' | 'away';

/** The screen needs this long to go dark (s). */
const FADE = 0.36;
const LINES = [
  'Oye! Dekh ke!',
  'Bhai, aram se!',
  'Oye hoye! Slow down!',
  'Arre! Yeh race track nahi!',
  'Uff! My chai!',
  'Bhai, licence hai?',
  'Hatt! Bach gaye!',
  'Aankhen khol ke, boss!',
];

export class Drive {
  readonly garage = new Garage();
  readonly effects = new DriveEffects();
  private readonly backing = new Backing();
  private readonly world: World;
  private readonly fleet: Fleet;
  private readonly around: Around;
  private readonly people = new Crowd();
  private readonly walkers: (Walker & {
    at: Vec3;
    stays: boolean;
    id: string;
  })[] = [];
  private rider: Rider | undefined;
  private vehicle: Vehicle | undefined;
  private phase: Phase = 'drive';
  /** Seconds in this phase. */
  private t = 0;
  private readonly sounds = new Map<Vehicle, VehicleSound>();
  private readonly knocks: Knocks;
  private readonly eyes: RideCamera;
  /** What pushing, bushes, glass and damage see of the ride. */
  private readonly shown: DriveView;
  private readonly parts: readonly DrivePart[];
  private readonly keys: Controls = { gas: 0, brake: 0, steer: 0, hand: false };
  private readonly lamps: Lamps = {
    head: 0,
    tail: 0,
    brake: 0,
    back: 0,
    blink: 0,
  };
  private readonly seat: NonNullable<typeof driver.seat> = {
    at: [0, 0, 0],
    yaw: 0,
    walks: false,
  };
  private readonly rideNow: RideNow = {
    phase: 'drive',
    feet: this.seat.at,
    rider: undefined,
    drives: true,
  };
  /** The feet on the way to the door and away from it. */
  private walk = new Walk(this.seat.at, 0);
  private toDoor: DoorWalk | undefined;
  private leaves: ReturnType<typeof wayFrom> | undefined;
  /** The door one gets in or out of: that of the driver, or the one on the other side. */
  private doorSpec: VehicleSpec | undefined;
  private publish = 0;
  private pulled = false;
  private seconds = 0;
  private readonly eye = new Vector3();
  private shouted = 0;
  private inGame = false;
  private hintLeft = 0;
  private started = false;
  private wasDark = false;
  /** The lamps went on by themselves. */
  private ownLights = false;
  /** The view on foot, for afterwards, and the one the driver likes. */
  private viewBefore: 'first' | 'third' | undefined;
  private inside = false;
  /** The ends of the car ramp, and the way one takes now. */
  private readonly ends: RampEnd[];
  private readonly signs: RampSigns;
  private going: { to: RampEnd; t: number } | undefined;

  constructor(
    camera: PerspectiveCamera,
    private avatar: Avatar,
  ) {
    const { R, world, player } = physicsRef.current!;
    const { campus } = loadedCampus;
    const layouts = interiorLayouts(campus);
    this.world = world;
    this.fleet = new Fleet(R, world);
    this.around = new Around(
      R,
      world,
      player.collider,
      vehicleLines(campus, layouts),
    );
    this.around.nameOf = this.fleet.nameOf;
    this.around.isThing = this.fleet.isThing;
    this.eyes = new RideCamera(camera);
    this.knocks = new Knocks(this.fleet, this.effects, this.sounds, (text) =>
      this.hint(text),
    );
    this.shown = {
      car: undefined,
      fleet: this.fleet,
      around: this.around,
      effects: this.effects,
      people: this.around.people,
      camera,
    };
    const wearing = new Wearing(this.shown);
    this.sharing = new Sharing(this.shown, wearing, (id) => this.home(id));
    this.parts = [
      pushing(this.shown),
      bushes(this.shown),
      panes(this.shown),
      scorch(this.shown),
      lights(this.shown),
      poles(this.shown),
      wearing,
      evenings(this.shown),
    ];
    const floors = rampFloors(layouts, this.around, this.fleet.parked);
    this.ends = floors.length ? [rampMouth(), ...floors] : [];
    this.signs = new RampSigns(this.ends);
    this.garage.root.add(this.signs.root);
    this.people.free = (x, y, z, fx, fz) => this.canLand(x, y, z, fx, fz);
    this.people.onShout = (id, x, y, z) => this.shout(id, x, y, z);
    this.garage.root.add(this.effects.root, this.backing.mesh);
    driver.near = (feet) => this.near(feet);
    driver.drop = () => this.drop();
    driver.dodge = (id) => this.people.of(id);
  }

  setAvatar(avatar: Avatar): void {
    if (avatar === this.avatar) return;
    this.avatar = avatar;
    if (!this.vehicle) {
      this.rider?.dispose();
      this.rider = undefined;
    }
  }

  get driving(): boolean {
    return this.vehicle !== undefined && this.phase === 'drive';
  }

  // ---- api ----

  private describe(v: Vehicle): VehicleNow {
    const m = v.motion;
    return {
      id: v.id,
      home: v.home,
      kind: v.spec.kind,
      colour: v.colour,
      position: [m.x, m.y, m.z],
      yaw: m.yaw,
      speed: m.speed,
      ahead: m.ahead,
    };
  }
  now(): VehicleNow | undefined {
    return this.vehicle && this.describe(this.vehicle);
  }
  cabin(): Vehicle | undefined {
    return this.vehicle;
  }
  place(
    kind: VehicleKind,
    at: Vec3,
    yaw: number,
    colour: number,
  ): PlacedVehicle {
    const v = this.fleet.add(
      kind,
      { x: at[0], y: at[1], z: at[2], yaw },
      colour,
    );
    v.stand = kind === 'bike' ? 1 : 0;
    v.motion.settleNow(this.around);
    this.fleet.settle(v);
    this.show(v);
    return {
      id: v.id,
      now: () => this.describe(v),
      enter: (atOnce = false) => {
        if (this.vehicle || !this.fleet.real.includes(v)) return false;
        this.begin(v, atOnce);
        return true;
      },
      remove: () => {
        if (this.vehicle === v) this.leave(true);
        if (this.vehicle === v) this.drop();
        this.takeOut(v);
      },
    };
  }
  /** Vehicles friends have left here that have no parking place on this computer. */
  private readonly left = new Set<Vehicle>();
  readonly sharing: Sharing;
  takeAlong(
    kind: VehicleKind,
    [x, y, z]: Vec3,
    first: boolean,
  ): Lent | undefined {
    const at = { x, y, z };
    // Never what a game has placed.
    const v = nearestOf(
      this.fleet.real,
      (r) =>
        r.spec.kind === kind && (r.home !== undefined || this.left.has(r))
          ? r.motion
          : undefined,
      at,
    );
    const p = nearestOf(
      this.fleet.parked,
      (q) => (!q.gone && q.kind === kind ? q : undefined),
      at,
    );
    const far = (o: { x: number; z: number }) => Math.hypot(o.x - x, o.z - z);
    if (v && (!p || far(v.motion) <= far(p))) {
      if (v === this.vehicle) {
        // Both want the same one: whoever only walks to it is late.
        if (this.phase !== 'walk' && !first) return undefined;
        if (this.phase === 'walk')
          this.finish([...this.seat.at], this.seat.yaw);
        else this.leave(true);
        useTaskStore.getState().notify('Your friend was faster.');
      }
      const { home, id } = v;
      this.takeOut(v);
      return home === undefined ? { was: id } : { home };
    }
    if (!p) return undefined;
    this.takeOut(this.fleet.take(p));
    return { home: p.id };
  }
  standsHere(
    kind: VehicleKind,
    [x, y, z]: Vec3,
    yaw: number,
    colour: number,
    lent: Lent,
    /** What he drove, as `sharing` knows it. */
    was?: Vehicle,
  ): () => boolean {
    const v = this.fleet.add(kind, { x, y, z, yaw }, colour);
    // Its parking place may have got it back while the friend was on his way.
    const free = this.fleet.parked.some((p) => p.id === lent.home && p.gone);
    v.home = free ? lent.home : undefined;
    if (!free) this.left.add(v);
    this.sharing.gone(was, v);
    v.stand = kind === 'bike' ? 1 : 0;
    v.motion.settleNow(this.around);
    this.fleet.settle(v);
    this.show(v);
    return () => v.model !== undefined || !this.fleet.real.includes(v);
  }
  giveBack({ home }: Lent): void {
    if (home !== undefined && !this.fleet.real.some((v) => v.home === home))
      this.fleet.back(home);
  }
  friendsGone(): void {
    for (const v of [...this.left]) if (v !== this.vehicle) this.takeOut(v);
  }
  private takeOut(v: Vehicle): void {
    this.left.delete(v);
    this.sounds.get(v)?.dispose();
    this.sounds.delete(v);
    this.fleet.remove(v);
  }
  /**
   * Everything as at the start of a visit, or only the vehicle of the parking
   * place `id` (`Vehicle.home`). Those a game has placed belong to the game.
   */
  home(id?: string): void {
    const mine = (v: Vehicle) =>
      v.home !== undefined && (id === undefined || v.home === id);
    if (this.vehicle && mine(this.vehicle)) this.leave(true);
    for (const part of this.parts) part.home(id);
    if (id === undefined) this.knocks.home();
    for (const v of this.fleet.real.filter(mine)) {
      this.takeOut(v);
      this.fleet.back(v.home!);
    }
    if (id === undefined) vehiclesHome();
    // The boxes that came and went are known after a step only.
    this.world.step();
  }
  boxes(): { bodies: number; colliders: number } {
    return this.fleet.boxes();
  }
  nearest(at: Vec3, reach: number): VehicleNow | undefined {
    let best: VehicleNow | undefined,
      least = reach;
    for (const v of this.fleet.real) {
      const d = Math.hypot(v.motion.x - at[0], v.motion.z - at[2]);
      if (d < least && Math.abs(v.motion.y - at[1]) < 1.5) {
        least = d;
        best = this.describe(v);
      }
    }
    for (const p of this.fleet.parked) {
      if (p.gone || Math.abs(p.y - at[1]) > 1.5) continue;
      const d = Math.hypot(p.x - at[0], p.z - at[2]);
      if (d >= least) continue;
      least = d;
      best = {
        id: p.id,
        kind: p.kind,
        colour: p.colour,
        position: [p.x, p.y, p.z],
        yaw: p.yaw,
        speed: 0,
        ahead: 0,
      };
    }
    return best;
  }

  // ---- in and out ----

  private allowed(): boolean {
    return !useMiniGameStore.getState().active || mayDrive();
  }

  private near(feet: Vec3): readonly Interactable[] {
    if (this.vehicle || !this.allowed()) return [];
    if (useMiniGameStore.getState().active && !mayUseKey()) return [];
    const list = this.fleet.near(
      feet,
      (v) => {
        if ('gone' in v) this.begin(this.fleet.take(v));
        else if (!isDead(v.motion)) this.begin(v);
      },
      driver.rig?.look().yaw,
    );
    if (list.length && !this.started) {
      this.started = true;
      wantDriveSounds();
      this.rider ??= new Rider(this.avatar);
    }
    // The model of what stands here is fetched while one walks up to it.
    for (const p of this.fleet.parked)
      if (!p.gone && Math.hypot(p.x - feet[0], p.z - feet[2]) < 4)
        this.garage.want(p.kind);
    return list;
  }

  private show(v: Vehicle): void {
    void this.garage.make(v.spec.kind, v.colour).then(
      (model) => {
        if (!model) return;
        if (!this.fleet.real.includes(v)) model.dispose();
        else v.model = model;
      },
      (e: unknown) => console.warn('The vehicle could not be shown', e),
    );
  }

  private begin(v: Vehicle, atOnce = false): void {
    const ref = physicsRef.current;
    if (!ref || this.vehicle) return;
    wantDriveSounds();
    this.rider ??= new Rider(this.avatar);
    this.vehicle = v;
    this.fleet.free(v);
    // The boxes that went must not push it away in the next picture.
    this.world.step();
    if (!v.model) this.show(v);
    const m = v.motion;
    m.settleNow(this.around);
    if (!this.sounds.has(v)) this.sounds.set(v, new VehicleSound(v.spec.kind));
    const feet = ref.player.feet();
    this.phase = 'walk';
    this.t = 0;
    this.seconds = 0;
    this.wasDark = false;
    this.ownLights = false;
    [this.seat.at[0], this.seat.at[1], this.seat.at[2]] = feet;
    this.seat.yaw = driver.rig?.body?.() ?? ref.player.yaw();
    this.seat.walks = true;
    this.seat.out = undefined;
    this.walk = new Walk(this.seat.at, this.seat.yaw);
    this.toDoor = new DoorWalk(this.walk, v.spec, m, this.around);
    driver.seat = this.seat;
    this.eyes.begin(m.yaw, feet[1]);
    this.effects.lift();
    useTaskStore.getState().setFocus(undefined);
    // One sees oneself get in; C changes it, and the choice is kept.
    const { mode, setMode } = usePlayerStore.getState();
    if (mode !== 'free') {
      this.viewBefore = mode;
      setMode('third');
    }
    useDriveStore.setState({
      on: true,
      kind: v.spec.kind,
      speed: 0,
      gear: 'N',
      keys: true,
      hint: '',
    });
    if (atOnce) {
      this.phase = 'drive';
      this.seat.walks = false;
      v.stand = 0;
      this.ignite(v);
      v.engine = true;
      this.sounds.get(v)?.runs(m);
    }
  }

  /** What the feet stand on there. */
  readonly floor = (x: number, z: number, y: number) =>
    this.around.floor(x, z, y);
  /** Free places and ways round a vehicle, for those who are taken along. */
  get surroundings(): Around {
    return this.around;
  }

  /** The feet will stand beside the door, or go on from there to the free place. */
  private stepOut(v: Vehicle, at: Vec3): void {
    this.leaves = wayFrom(v.spec, v.motion, at, this.around);
    this.doorSpec = this.leaves.door;
    this.seat.out = this.leaves;
  }

  private ignite(v: Vehicle): void {
    if (!v.engine) this.sounds.get(v)?.start(v.motion);
  }

  /** E at the wheel, or a game that is over. */
  leave(atOnce = false): void {
    const v = this.vehicle;
    if (!v) return;
    if (atOnce) {
      const at = wayOut(v.spec, v.motion, v.motion.past(), this.around);
      this.finish(at && [at.x, at.y, at.z]);
      return;
    }
    if (this.phase === 'drive') {
      this.phase = 'stop';
      this.t = 0;
    }
  }

  private placeToStand(v: Vehicle): Vec3 | undefined {
    const m = v.motion;
    const at = exitPlace(v.spec, m, this.around);
    return at && [at.x, at.y, at.z];
  }

  /** Something else puts the player elsewhere: the vehicle stays where it is. */
  private drop(): void {
    if (this.vehicle) this.finish(undefined);
  }

  /** The world of the physics goes first when a visit ends. */
  private alive(): boolean {
    return physicsRef.current?.world === this.world;
  }

  /** @param body the way the body looks then; undefined: as the eyes. */
  private finish(at: Vec3 | undefined, body?: number): void {
    const v = this.vehicle!;
    const m = v.motion;
    m.vx = m.vz = m.spin = 0;
    m.gas = m.braking = 0;
    v.engine = false;
    v.door = 0;
    v.stand = v.spec.kind === 'bike' ? 1 : 0;
    this.sounds.get(v)?.off();
    this.rider?.show(false, false);
    this.vehicle = undefined;
    if (this.alive()) this.fleet.settle(v);
    driver.seat = undefined;
    this.seat.out = undefined;
    dashOff();
    beamOff();
    this.backing.hide();
    const { mode, setMode } = usePlayerStore.getState();
    if (this.viewBefore && mode !== 'free') setMode(this.viewBefore);
    this.viewBefore = undefined;
    this.eyes.fov(0);
    if (this.going) useGuideStore.setState({ dark: false });
    this.going = undefined;
    useDriveStore.setState({
      offer: [],
      on: false,
      kind: undefined,
      hint: '',
      keys: false,
    });
    const player = physicsRef.current?.player;
    if (at && player) {
      const yaw = player.yaw();
      player.teleport(at);
      driver.rig?.setBody(body ?? yaw);
    } else if (this.alive()) this.world.step();
    gameInput.consume('jump');
    gameInput.consume('interact');
  }

  // ---- every picture ----

  update(delta: number): void {
    const app = useAppStore.getState();
    if (app.screen !== 'game') return;
    const dt = PAUSING.includes(app.overlay)
      ? 0
      : Math.min(delta, 0.1) * gameSpeed();
    const game = Boolean(useMiniGameStore.getState().active);
    if (this.inGame && !game) letDrive(false);
    this.inGame = game;
    if (this.vehicle && !this.allowed()) this.leave(true);

    this.around.wet = Math.min(1, air.uWeather.value.z);
    // In a pause everything stays as it was.
    if (dt > 0) {
      beamRests();
      dashRests();
    }
    this.signs.root.visible = usePlayerStore.getState().position[1] < -1;
    this.gather();
    if (dt > 0) {
      this.effects.begin(dt);
      if (this.vehicle) this.ride(this.vehicle, dt);
      this.crowd(dt);
      this.knocks.others(dt, this.vehicle, this.seconds);
      if (!this.vehicle) this.seconds += dt;
      this.shown.car = this.vehicle;
      for (const part of this.parts) part.update(dt, this.shown);
      this.effects.end(dt);
    }
    if (this.vehicle) {
      const { rideNow } = this;
      rideNow.phase = this.phase;
      rideNow.rider = this.rider;
      this.eyes.update(this.vehicle, dt, rideNow);
    }
    this.tell(delta);
  }

  /** Everybody near enough to matter, as circles and for the jumps. */
  private gather(): void {
    const at = usePlayerStore.getState().position;
    const list = this.around.people;
    let n = 0,
      w = 0;
    const put = (x: number, y: number, z: number, r: number) => {
      const p = (list[n] ??= { x: 0, y: 0, z: 0, r: 0 });
      p.x = x;
      p.y = y;
      p.z = z;
      p.r = r;
      n += 1;
    };
    for (const [id, s] of crowd.people) {
      const p = s.npc.position;
      if (Math.abs(p[0] - at[0]) > 40 || Math.abs(p[2] - at[2]) > 40) continue;
      // Those who run from a fire as well: burn.ts answers here too.
      const aside = driver.dodge?.(id);
      const prays = s.motion.activity === 'pray';
      const sits = s.motion.state === 'sit';
      put(
        p[0] + (aside?.x ?? 0),
        p[1],
        p[2] + (aside?.z ?? 0),
        prays ? 1.3 : sits ? 0.6 : 0.36,
      );
      const one = (this.walkers[w] ??= { id: '', at: [0, 0, 0], stays: false });
      one.id = id;
      one.at[0] = p[0];
      one.at[1] = p[1];
      one.at[2] = p[2];
      one.stays = prays || sits;
      w += 1;
    }
    for (const a of actorPoses(useTaskStore.getState().engine))
      put(a.position[0], a.position[1], a.position[2], 0.5);
    for (const some of gamePeople)
      for (const p of some()) put(p.x, p.y, p.z, p.r);
    list.length = n;
    this.walkers.length = w;
  }

  private ride(v: Vehicle, dt: number): void {
    const { spec, motion: m } = v;
    const bike = spec.kind === 'bike';
    const sound = this.sounds.get(v)!;
    const { keys } = this;
    this.t += dt;
    this.seconds += dt;
    keys.gas = keys.brake = keys.steer = 0;
    keys.hand = false;
    const listens = !useAppStore.getState().overlay;
    let sits = 1;
    // An impatient second E on the way in or out means nothing, but away from a fire.
    if (
      this.phase !== 'drive' &&
      gameInput.consume('interact') &&
      isBurning(m) &&
      (this.phase === 'walk' || this.phase === 'in')
    ) {
      this.leave(true);
      return;
    }

    if (this.phase === 'walk') {
      this.goToDoor(v, dt);
      sits = 0;
    } else if (this.phase === 'in') {
      const long = secondsIn(spec);
      sits = Math.min(1, this.t / long);
      const parts = partsIn(spec, sits);
      v.door = parts.door;
      if (this.crossed(sits, dt / long, 0.02) && !bike)
        fxPlay('fx-drive-door-open', { at: [m.x, m.y + 0.8, m.z] });
      // It gives a little on its springs under the driver.
      if (this.crossed(sits, dt / long, 0.55) && !bike) m.shove(0.22, -0.04);
      if (this.crossed(sits, dt / long, SHUT) && !bike) {
        fxPlay('fx-drive-door-shut', { at: [m.x, m.y + 0.8, m.z] });
        // One feels the door in the whole car.
        m.shove(0.03, 0.09);
      }
      if (this.crossed(sits, dt / long, 0.9) && bike)
        fxPlay('fx-drive-stand', { at: [m.x, m.y + 0.2, m.z] });
      if (bike) v.stand = parts.stand;
      if (sits >= 1) {
        this.phase = 'drive';
        this.t = 0;
        this.ignite(v);
        const { mode, setMode } = usePlayerStore.getState();
        if (this.inside && mode === 'third') setMode('first');
      }
    } else if (this.phase === 'drive') {
      if (isDead(m)) v.engine = false;
      else if (!v.engine && this.t > (bike ? 0.42 : 0.62)) {
        v.engine = true;
        sound.runs(m);
        shake(0.006, 0.25, 40);
        // The engine shakes itself awake.
        m.shove(0.05, bike ? 0 : 0.12);
        if (this.shutIn(v, 1) && !this.shutIn(v, -1))
          this.hint('Something is in front of you. S goes back.', 3.2);
      }
      if (listens) {
        const axes = gameInput.axes();
        if (v.engine) {
          keys.gas = Math.max(0, axes.forward);
          keys.brake = Math.max(0, -axes.forward);
          // S would mean backwards here, so the handbrake holds it.
        } else keys.hand = true;
        keys.steer = -axes.right;
        keys.hand ||= gameInput.isHeld('handbrake');
        if (gameInput.consume('headlights')) {
          v.lights = !v.lights;
          this.ownLights = false;
          fxPlay('fx-drive-gear', { gain: 1 });
        }
        if (gameInput.consume('reset')) this.upright(v);
        if (gameInput.consume('interact') && !this.going) this.leave();
      }
      if (listens || this.going) this.atRamp(v, dt);
      this.touchLights(v);
      const { mode } = usePlayerStore.getState();
      if (mode !== 'free') this.inside = mode === 'first';
    } else if (this.phase === 'stop') {
      keys.brake = m.ahead > 0.6 ? 1 : 0;
      keys.hand = m.speed > 0.2;
      if (m.speed < 0.35 || this.t > 4 || isBurning(m)) {
        const at = this.placeToStand(v);
        if (at) {
          m.vx = m.vz = m.spin = 0;
          this.stepOut(v, at);
          this.phase = 'out';
          this.t = 0;
          v.engine = false;
          sound.off();
        } else {
          if (isBurning(m)) return this.leave(true);
          this.phase = 'drive';
          this.hint('No room to get out here. Drive a little further.');
        }
      }
    } else if (this.phase === 'out') {
      const long = isBurning(m) ? HURRY_OUT : secondsOut(spec);
      const k = Math.min(1, this.t / long);
      sits = 1 - k;
      const parts = partsOut(spec, k);
      v.door = parts.door;
      if (bike) v.stand = parts.stand;
      if (this.crossed(k, dt / long, 0.45) && !bike) m.shove(-0.2, 0.04);
      if (this.crossed(k, dt / long, 0.03))
        fxPlay(bike ? 'fx-drive-stand' : 'fx-drive-door-open', {
          at: [m.x, m.y + 0.6, m.z],
        });
      if (k >= 1) {
        if (!bike) fxPlay('fx-drive-door-shut', { at: [m.x, m.y + 0.8, m.z] });
        const { out } = this.seat;
        if (isBurning(m) || !out) {
          this.finish(this.leaves?.to);
          this.draw(v, dt, 0);
          return;
        }
        // The own body stands beside the door, and walks on if it must.
        this.phase = 'away';
        this.t = 0;
        [this.seat.at[0], this.seat.at[1], this.seat.at[2]] = out.at;
        this.seat.yaw = out.yaw;
        this.seat.walks = true;
        this.seat.out = undefined;
        this.walk = new Walk(this.seat.at, out.yaw);
        this.walk.go(this.leaves!.way);
      }
    } else {
      sits = 0;
      const there = this.walk.step(dt, this.floor);
      this.seat.yaw = this.walk.yaw;
      if (there || this.t > 6) {
        this.finish(this.leaves!.to, this.seat.yaw);
        this.draw(v, dt, 0);
        return;
      }
    }

    // Never faster than one can stop before somebody who stays where they are.
    const cap = safeSpeed(
      { spec, x: m.x, y: m.y, z: m.z, yaw: m.yaw, vx: m.vx, vz: m.vz },
      this.around.people,
    );
    if (m.speed > cap) {
      keys.gas = 0;
      if (m.ahead > 0.6) keys.brake = 1;
      else if (m.ahead > 0) keys.hand = true;
      const k = Math.max(cap / m.speed, 1 - (16 * dt) / Math.max(m.speed, 0.5));
      m.vx *= k;
      m.vz *= k;
    }
    if (this.phase === 'drive' || this.phase === 'stop') {
      const pieces = Math.ceil(dt * 60 - 0.01);
      for (let i = 0; i < pieces; i += 1)
        m.step(dt / pieces, keys, this.around);
      this.meet(v);
      this.bumps(v, dt);
    } else m.rest(dt);
    if (keys.hand !== this.pulled) {
      this.pulled = keys.hand;
      if (keys.hand && this.phase === 'drive' && v.engine && !bike)
        fxPlay('fx-drive-ratchet', { at: [m.x, m.y + 0.6, m.z], gain: 0.8 });
    }
    this.effects.held = keys.hand;
    this.backing.update(
      m,
      this.phase === 'drive' && v.engine && m.reversing && m.ahead < 0.1,
      dt,
      this.freeBehind,
    );
    this.knocks.driven(v, dt, this.keys.gas + this.keys.brake);

    if (listens && this.phase === 'drive')
      sound.blow(gameInput.isHeld('horn'), m);
    else sound.blow(false, m);
    const inside = usePlayerStore.getState().mode === 'first';
    sound.update(m, dt, inside && !bike, m.gas);
    if (!this.seat.walks) {
      this.seat.at[0] = m.x;
      this.seat.at[1] = m.y;
      this.seat.at[2] = m.z;
      this.seat.yaw = m.yaw - Math.PI / 2;
    }
    this.draw(v, dt, sits);
    if (v.engine) this.effects.trail(m, dt, m.gas, this.around.wet);
  }

  /** Friends on foot are not walls: they are thrown up a little, or pushed aside. */
  private meet(v: Vehicle): void {
    if (!onFoot.list || !onFoot.hit) return;
    const { motion: m } = v;
    for (const p of onFoot.list()) {
      const push = bump(m, p);
      if (!push) continue;
      onFoot.hit(p.id, push);
      const k = kept(m);
      if (k < 1) shake(Math.min(0.05, 0.004 * m.speed), 0.25);
      m.vx *= k;
      m.vz *= k;
    }
  }

  /** Is there something solid close before the nose (1) or behind (-1)? */
  private shutIn(v: Vehicle, way: 1 | -1): boolean {
    const m = v.motion,
      [hx] = v.spec.half;
    const far = way * (hx + 1.1);
    return !this.around.open(
      { x: m.x, y: m.y, z: m.z },
      { x: m.worldX(far, 0), y: m.y, z: m.worldZ(far, 0) },
    );
  }

  /** On foot to the door; the walking body of the player goes there itself. */
  private goToDoor(v: Vehicle, dt: number): void {
    const there = this.toDoor!.step(dt, v.motion, this.floor);
    this.seat.yaw = this.walk.yaw;
    // The model may still be on its way: wait at the door.
    if (there && (v.model || this.t > 6)) {
      this.phase = 'in';
      this.doorSpec = this.toDoor!.door;
      this.t = 0;
      this.seat.walks = false;
    }
  }

  /** Before the barrier of the ramp, and at its end in a basement. */
  private atRamp(v: Vehicle, dt: number): void {
    const m = v.motion;
    if (this.going) {
      const { going, keys } = this;
      keys.gas = keys.steer = 0;
      keys.brake = m.ahead > 0.3 ? 1 : 0;
      keys.hand = true;
      going.t += dt;
      if (going.t < FADE) return;
      const { to } = going;
      this.going = undefined;
      m.put({ x: to.x, y: to.y, z: to.z, yaw: to.yaw }, this.around);
      this.effects.lift();
      this.eyes.jump(m.yaw, to.y);
      setTimeout(() => useGuideStore.setState({ dark: false }), 420);
      return;
    }
    const ways =
      m.speed < 3.5 && !useMiniGameStore.getState().active
        ? rampFrom(this.ends, m)
        : [];
    const { offer } = useDriveStore.getState();
    if (
      ways.length !== offer.length ||
      ways.some((w, i) => w.label !== offer[i])
    )
      useDriveStore.setState({ offer: ways.map((w) => w.label) });
    ways.forEach((to, i) => {
      if (this.going || !gameInput.consume(i ? 'choice2' : 'choice1')) return;
      if (useGuideStore.getState().dark) return;
      this.going = { to, t: 0 };
      useGuideStore.setState({ dark: true });
      useDriveStore.setState({ offer: [] });
    });
  }

  /** Knocks from the ground, felt by the body, the eyes and the ears. */
  private bumps(v: Vehicle, dt: number): void {
    const m = v.motion;
    this.quietFor -= dt;
    const power = m.jolt;
    m.jolt = 0;
    if (power < 0.22 || m.speed < 1.2) return;
    this.eyes.kick(power);
    this.effects.thump(m, power);
    if (this.quietFor > 0) return;
    this.quietFor = 0.07;
    fxPlay('fx-drive-kerb', {
      at: [m.x, m.y + 0.2, m.z],
      gain: Math.min(1.1, 0.25 + 0.75 * power),
      rate: v.spec.kind === 'bike' ? 1.25 : v.spec.kind === 'suv' ? 0.88 : 1,
    });
  }
  private quietFor = 0;
  private readonly freeBehind = () =>
    this.vehicle ? this.around.behind(this.vehicle.motion, HEARS) : HEARS;

  private crossed(k: number, step: number, at: number): boolean {
    return k >= at && k - step < at;
  }

  private touchLights(v: Vehicle): void {
    // By themselves when it gets dark; F is for those who know better.
    const dark = air.uDay.value < 0.45 || v.motion.y < -1;
    if (v.engine && dark !== this.wasDark) {
      // Out of the basement into the sun they go off again, if nobody touched them.
      if (dark && !v.lights) v.lights = this.ownLights = true;
      else if (!dark && this.ownLights) v.lights = this.ownLights = false;
      this.wasDark = dark;
    }
  }

  /** R: on its wheels, on free ground. */
  private upright(v: Vehicle): void {
    if (v.motion.rescue()) fxPlay('fx-drive-thud', { gain: 0.8 });
    v.motion.settleNow(this.around);
    this.effects.lift();
    this.knocks.freed();
  }

  private draw(v: Vehicle, dt: number, sits: number): void {
    const { model, motion: m, spec } = v;
    const { lamps, effects } = this;
    const lit = v.lights && v.engine;
    // From inside one sees the light on the road, not the glowing glass.
    lamps.head = lit
      ? usePlayerStore.getState().mode === 'first'
        ? 0.1
        : 1
      : 0;
    lamps.tail = lit ? 1 : 0;
    lamps.brake = v.engine && (m.braking > 0.1 || this.keys.hand) ? 1 : 0;
    lamps.back = v.engine && m.reversing && m.ahead < 0.05 ? 1 : 0;
    lamps.blink = 0;
    model?.set(m, lamps, v.stand, v.door);
    // Getting in and out the lamp in the roof would be on: the dials do it here.
    if (sits > 0.3 && !isDead(m)) model?.shine?.(lit);
    const rider = this.rider;
    const first = usePlayerStore.getState().mode === 'first';
    if (rider && model) {
      // In the first picture of 'away' the own body is not drawn yet.
      const on =
        (!this.seat.walks || (this.phase === 'away' && this.t === 0)) &&
        this.vehicle === v;
      rider.sit(model.body);
      rider.show(on, first);
      if (on) {
        const look = wrap(driver.rig!.look().yaw - (m.yaw - Math.PI / 2));
        const back = m.reversing && m.ahead < -0.3 && !first ? 1.1 : 0;
        rider.update(
          this.phase === 'drive' || this.phase === 'stop'
            ? spec
            : (this.doorSpec ?? spec),
          m,
          sits,
          v.stand,
          back || m.steer * 0.7 + Math.max(-0.5, Math.min(0.5, look)) * 0.4,
          dt,
        );
      }
    }
    if (!model) return;
    // Light of the lamps: real in front (every surface knows a torch), a glow at the glass.
    if (lit) headBeam(spec, model.body);
    else beamOff();
    const dark = 1 - 0.7 * air.uDay.value;
    const half = model.lenses.length / 2;
    model.lenses.forEach((lens, i) => {
      this.eye.copy(lens).applyMatrix4(model.body.matrixWorld);
      if (i < half) {
        // From the seat the glow would lie on the bonnet.
        if (lit && !first)
          effects.lamp(
            this.eye.x,
            this.eye.y,
            this.eye.z,
            0.9 * dark,
            0.85 * dark,
            0.7 * dark,
          );
      } else {
        const r = (lamps.brake ? 0.9 : lit ? 0.22 : 0) * dark;
        if (r > 0)
          effects.lamp(
            this.eye.x,
            this.eye.y,
            this.eye.z,
            r,
            r * 0.06,
            r * 0.04,
          );
      }
    });
  }

  // ---- people ----

  private readonly movers: Vehicle['motion'][] = [];
  private crowd(dt: number): void {
    const v = this.vehicle;
    const drives = v && !this.seat.walks ? v.motion : undefined;
    this.movers.length = 0;
    for (const r of this.fleet.real) this.movers.push(r.motion);
    this.people.update(dt, this.walkers, drives, this.movers);
  }
  /** On the walking map, and no wall in between. */
  private canLand(
    x: number,
    y: number,
    z: number,
    fx: number,
    fz: number,
  ): boolean {
    const near = walkMap.query?.findClosestPoint(
      { x, y, z },
      { halfExtents: { x: 0.5, y: 0.8, z: 0.5 } },
    );
    if (
      near &&
      (!near.success || Math.hypot(near.point.x - x, near.point.z - z) > 0.3)
    )
      return false;
    return this.around.open({ x: fx, y, z: fz }, { x, y, z });
  }
  private shout(id: string, x: number, y: number, z: number): void {
    const now = performance.now();
    const woman = crowd.people.get(id)?.npc.day.body === 'female';
    const at: Vec3 = [x, y + 1.5, z];
    const wait = now - this.shouted;
    if (wait > 260)
      fxPlay(
        `fx-drive-${Math.random() < 0.6 ? 'oye' : 'aah'}-${woman ? 'f' : 'm'}`,
        { at, gain: 1, rate: 0.94 + Math.random() * 0.12 },
      );
    if (wait > 2600) {
      this.shouted = now;
      this.hint(LINES[Math.floor(Math.random() * LINES.length)]!, 1.8);
    } else if (wait > 260) this.shouted = Math.max(this.shouted, now - 2400);
  }

  // ---- what the player sees ----

  private hint(text: string, seconds = 2.6): void {
    this.hintLeft = seconds;
    useDriveStore.setState({ hint: text });
  }

  private tell(delta: number): void {
    if (this.hintLeft > 0) {
      this.hintLeft -= delta;
      if (this.hintLeft <= 0) useDriveStore.setState({ hint: '' });
    }
    const v = this.vehicle;
    if (!v) return;
    this.publish -= delta;
    if (this.publish > 0) return;
    this.publish = 0.1;
    const m = v.motion;
    const speed = Math.round(m.speed * KMH);
    const gear = !v.engine ? 'N' : m.ahead < -0.2 ? 'R' : String(m.gear + 1);
    const s = useDriveStore.getState();
    const keys = this.seconds < 18;
    if (
      s.speed !== speed ||
      s.gear !== gear ||
      s.lights !== v.lights ||
      s.hand !== this.keys.hand ||
      s.keys !== keys
    )
      useDriveStore.setState({
        speed,
        gear,
        lights: v.lights,
        hand: this.keys.hand,
        keys,
      });
  }

  /** For the tests in the browser: the live state of a ride. */
  look() {
    const v = this.vehicle;
    return {
      phase: v ? this.phase : 'on foot',
      vehicle: v && {
        ...this.describe(v),
        surface: v.motion.surface,
        slide: v.motion.slide,
        revs: v.motion.revs,
        model: Boolean(v.model),
      },
      parked: this.fleet.parked.filter((p) => !p.gone).length,
      real: this.fleet.real.length,
      people: this.around.people.length,
    };
  }

  dispose(): void {
    if (this.vehicle) this.finish(undefined);
    driver.near = driver.drop = driver.dodge = undefined;
    for (const s of this.sounds.values()) s.dispose();
    this.knocks.dispose();
    for (const part of this.parts) part.dispose();
    this.people.clear();
    this.rider?.dispose();
    this.fleet.dispose(this.alive());
    this.effects.dispose();
    this.backing.dispose();
    this.signs.dispose();
    this.garage.dispose();
  }
}
