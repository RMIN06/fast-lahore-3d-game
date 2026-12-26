import { Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';
import { fxPlay } from '../fx/sound';
import { fx, shake } from '../fx/screen';
import { air } from '../realism/atmosphere';
import { parkedField } from '../realism/vehicles';
import type { VehicleKind } from '../realism/manifest';
import { useAppStore, PAUSING } from '../state/app-store';
import { FOV } from '../state/camera-store';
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
import { cameraArmLength } from '../systems/player-controller';
import type { Vec3 } from '../systems/player-controller';
import type { World } from '../systems/physics';
import type { Avatar } from '../systems/save';
import { loadedCampus } from '../world/campus';
import { interiorLayouts } from '../world/interiors';
import { letDrive, mayDrive, mayUseKey } from './api';
import type { PlacedVehicle, VehicleNow } from './api';
import { Around } from './around';
import { dashOff } from './dash';
import { Crowd, safeSpeed } from './dodge';
import type { Walker } from './dodge';
import { DriveEffects } from './effects';
import { exitPlace, wayOut } from './exit';
import { Fleet } from './fleet';
import type { Parked, Vehicle } from './fleet';
import { driver } from './hook';
import { Garage } from './model';
import type { Lamps } from './model';
import type { Controls } from './motion';
import { Rider } from './rider';
import { VehicleSound, wantDriveSounds } from './sound';
import { rampFloors, rampFrom, rampMouth } from './ramp';
import type { RampEnd } from './ramp';
import { RampSigns } from './signs';
import { KMH, SPECS } from './specs';
import { useDriveStore } from './store';
import { vehicleLines } from './walls';

// One ride after the other: walk to the door, get in, drive, get out. The rules
// are in motion.ts, around.ts, dodge.ts and exit.ts, the pictures in model.ts,
// rider.ts and effects.ts; this brings them together, once per picture.

type Phase = 'walk' | 'in' | 'drive' | 'stop' | 'out';

/** Seconds the ways in and out take. */
const IN = { car: 1.35, bike: 1.15 },
  OUT = { car: 1.15, bike: 0.95 };
const HURRY = 3.4;
/** From the saddle: a little behind the own eyes, wide and lower, so that bars and hands show. */
export const ON_BIKE = { back: 0.12, up: 0.03, down: -0.52, wide: 8 };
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

interface Rocking {
  index: number;
  power: number;
  t: number;
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const blend = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

export class Drive {
  readonly garage = new Garage();
  readonly effects = new DriveEffects();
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
  private readonly alarms = new Map<
    string,
    { sound: VehicleSound; at: Parked; left: number }
  >();
  private readonly rocking: Rocking[] = [];
  private readonly keys: Controls = { gas: 0, brake: 0, steer: 0, hand: false };
  private readonly lamps: Lamps = {
    head: 0,
    tail: 0,
    brake: 0,
    back: 0,
    blink: 0,
  };
  private readonly seat: { at: Vec3; yaw: number; walks: boolean } = {
    at: [0, 0, 0],
    yaw: 0,
    walks: false,
  };
  /** The way to the door, corner by corner. */
  private readonly path: [number, number][] = [];
  private exit: Vec3 | undefined;
  private publish = 0;
  private seconds = 0;
  private lastYaw = 0;
  private idle = 9;
  private seenYaw = 0;
  private seenPitch = 0;
  private arm = 0;
  private readonly eye = new Vector3();
  private readonly aim = new Vector3();
  private readonly pivot: Vec3 = [0, 0, 0];
  private pivotY = 0;
  private wide = 0;
  private shouted = 0;
  private inGame = false;
  private hintLeft = 0;
  private scrape = 0;
  private stuck = 0;
  private started = false;
  private wasDark = false;
  /** The lamps went on by themselves. */
  private ownLights = false;
  /** The view on foot, for afterwards, and the one the driver likes. */
  private viewBefore: 'first' | 'third' | undefined;
  private inside = false;
  private wasInside = false;
  /** The ends of the car ramp, and the way one takes now. */
  private readonly ends: RampEnd[];
  private readonly signs: RampSigns;
  private going: { to: RampEnd; t: number } | undefined;

  constructor(
    private readonly camera: PerspectiveCamera,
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
    const floors = rampFloors(layouts, this.around, this.fleet.parked);
    this.ends = floors.length ? [rampMouth(), ...floors] : [];
    this.signs = new RampSigns(this.ends);
    this.garage.root.add(this.signs.root);
    this.people.free = (x, y, z, fx, fz) => this.canLand(x, y, z, fx, fz);
    this.people.onShout = (id, x, y, z) => this.shout(id, x, y, z);
    this.garage.root.add(this.effects.root);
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
        this.sounds.get(v)?.dispose();
        this.sounds.delete(v);
        this.fleet.remove(v);
      },
    };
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
      (v) => this.begin('gone' in v ? this.fleet.take(v) : v),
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
    this.plan(v, feet);
    this.phase = 'walk';
    this.t = 0;
    this.seconds = 0;
    this.wasDark = false;
    this.ownLights = false;
    this.seat.at = [feet[0], feet[1], feet[2]];
    this.seat.yaw = ref.player.yaw();
    this.seat.walks = true;
    driver.seat = this.seat;
    const look = driver.rig!.look();
    this.lastYaw = m.yaw;
    this.seenYaw = look.yaw;
    this.seenPitch = look.pitch;
    this.idle = 9;
    this.arm = 0;
    this.pivotY = feet[1] + 1.5;
    this.wide = 0;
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

  /** Round the vehicle to its door, never through it. */
  private plan(v: Vehicle, feet: Vec3): void {
    const { spec, motion: m } = v;
    const cos = Math.cos(m.yaw),
      sin = Math.sin(m.yaw);
    const ax = (feet[0] - m.x) * cos - (feet[2] - m.z) * sin,
      az = (feet[0] - m.x) * sin + (feet[2] - m.z) * cos;
    const [dx, dz] = spec.door;
    const to = (x: number, z: number) =>
      this.path.push([m.worldX(x, z), m.worldZ(x, z)]);
    this.path.length = 0;
    const [hx, hz] = spec.half;
    if (Math.sign(az) !== Math.sign(dz) || Math.abs(az) < hz) {
      const end = (Math.abs(ax - dx) > 0 && ax < 0 ? -1 : 1) * (hx + 0.45);
      if (Math.abs(az) >= hz) to(end, Math.sign(az) * (hz + 0.4));
      to(end, Math.sign(dz) * (hz + 0.4));
    }
    to(dx - (spec.kind === 'bike' ? 0 : 0.25), dz);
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

  private finish(at: Vec3 | undefined): void {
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
    dashOff();
    air.uTorch.value.set(0, -1000, 0, 0);
    const { mode, setMode } = usePlayerStore.getState();
    if (this.viewBefore && mode !== 'free') setMode(this.viewBefore);
    this.viewBefore = undefined;
    this.fov(0);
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
      driver.rig?.setBody(yaw);
    } else if (this.alive()) this.world.step();
    gameInput.consume('jump');
    gameInput.consume('interact');
  }

  // ---- every picture ----

  update(delta: number): void {
    const app = useAppStore.getState();
    if (app.screen !== 'game') return;
    const dt = PAUSING.includes(app.overlay) ? 0 : Math.min(delta, 0.1);
    const game = Boolean(useMiniGameStore.getState().active);
    if (this.inGame && !game) letDrive(false);
    this.inGame = game;
    if (this.vehicle && !this.allowed()) this.leave(true);

    this.around.wet = Math.min(1, air.uWeather.value.z);
    this.signs.root.visible = usePlayerStore.getState().position[1] < -1;
    this.gather();
    if (dt > 0) {
      this.effects.begin(dt);
      if (this.vehicle) this.ride(this.vehicle, dt);
      this.crowd(dt);
      this.others(dt);
      this.effects.end(dt);
    }
    if (this.vehicle) this.view(this.vehicle, dt);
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
      const aside = this.people.of(id);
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
    // An impatient second E on the way in or out means nothing.
    if (this.phase !== 'drive') gameInput.consume('interact');

    if (this.phase === 'walk') {
      this.toDoor(v, dt);
      sits = 0;
    } else if (this.phase === 'in') {
      const long = bike ? IN.bike : IN.car;
      sits = Math.min(1, this.t / long);
      v.door = bike ? 0 : hump(sits, 0, 0.16, 0.8, 0.98);
      if (this.crossed(sits, dt / long, 0.02) && !bike)
        fxPlay('fx-drive-door-open', { at: [m.x, m.y + 0.8, m.z] });
      // It gives a little on its springs under the driver.
      if (this.crossed(sits, dt / long, 0.55) && !bike) m.shove(0.22, -0.04);
      if (this.crossed(sits, dt / long, 0.95) && !bike)
        fxPlay('fx-drive-door-shut', { at: [m.x, m.y + 0.8, m.z] });
      if (this.crossed(sits, dt / long, 0.9) && bike)
        fxPlay('fx-drive-stand', { at: [m.x, m.y + 0.2, m.z] });
      if (bike) v.stand = 1 - smooth((sits - 0.78) / 0.22);
      if (sits >= 1) {
        this.phase = 'drive';
        this.t = 0;
        this.ignite(v);
        const { mode, setMode } = usePlayerStore.getState();
        if (this.inside && mode === 'third') setMode('first');
      }
    } else if (this.phase === 'drive') {
      if (!v.engine && this.t > (bike ? 0.42 : 0.62)) {
        v.engine = true;
        sound.runs(m);
        shake(0.006, 0.25, 40);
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
      if (m.speed < 0.35 || this.t > 4) {
        const at = this.placeToStand(v);
        if (at) {
          m.vx = m.vz = m.spin = 0;
          this.exit = at;
          this.phase = 'out';
          this.t = 0;
          v.engine = false;
          sound.off();
        } else {
          this.phase = 'drive';
          this.hint('No room to get out here. Drive a little further.');
        }
      }
    } else {
      const long = bike ? OUT.bike : OUT.car;
      const k = Math.min(1, this.t / long);
      sits = 1 - k;
      v.door = bike ? 0 : hump(k, 0, 0.18, 0.78, 1);
      if (bike) v.stand = smooth(k / 0.25);
      if (this.crossed(k, dt / long, 0.45) && !bike) m.shove(-0.2, 0.04);
      if (this.crossed(k, dt / long, 0.03))
        fxPlay(bike ? 'fx-drive-stand' : 'fx-drive-door-open', {
          at: [m.x, m.y + 0.6, m.z],
        });
      if (k >= 1) {
        if (!bike) fxPlay('fx-drive-door-shut', { at: [m.x, m.y + 0.8, m.z] });
        this.finish(this.exit);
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
    } else m.rest(dt);
    this.knocks(v, dt);

    if (listens && this.phase === 'drive')
      sound.blow(gameInput.isHeld('horn'), m);
    else sound.blow(false, m);
    const inside = usePlayerStore.getState().mode === 'first';
    sound.update(m, dt, inside && !bike, m.gas);
    if (this.phase !== 'walk') {
      this.seat.at[0] = m.x;
      this.seat.at[1] = m.y;
      this.seat.at[2] = m.z;
      this.seat.yaw = m.yaw - Math.PI / 2;
    }
    this.draw(v, dt, sits);
    if (v.engine) this.effects.trail(m, dt, m.gas, this.around.wet);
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
  private toDoor(v: Vehicle, dt: number): void {
    const { at } = this.seat;
    let left = HURRY * dt;
    while (left > 0 && this.path.length) {
      const [x, z] = this.path[0]!;
      const dx = x - at[0],
        dz = z - at[2],
        d = Math.hypot(dx, dz);
      if (d <= left) {
        at[0] = x;
        at[2] = z;
        left -= d;
        this.path.shift();
      } else {
        at[0] += (dx / d) * left;
        at[2] += (dz / d) * left;
        this.seat.yaw = Math.atan2(-dx, -dz);
        left = 0;
      }
    }
    const y = this.around.floor(at[0], at[2], at[1]);
    if (y !== undefined) at[1] = y;
    // The model may still be on its way: wait at the door.
    if (!this.path.length && (v.model || this.t > 6)) {
      this.phase = 'in';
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
      const look = driver.rig!.look();
      look.yaw = to.yaw - Math.PI / 2;
      look.pitch = -0.17;
      this.lastYaw = m.yaw;
      this.arm = 0;
      this.pivotY = to.y + 1.5;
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
    this.stuck = 0;
  }

  /** What it ran into since the last picture. */
  private knocks(v: Vehicle, dt: number): void {
    const m = v.motion;
    const bike = v.spec.kind === 'bike';
    this.scrape = Math.max(0, this.scrape - dt);
    if (m.landed > 1.1) {
      fxPlay('fx-drive-thud', {
        at: [m.x, m.y, m.z],
        gain: Math.min(1.2, m.landed / 3),
      });
      shake(Math.min(0.05, m.landed * 0.012), 0.3);
    }
    m.landed = 0;
    for (const h of m.hits) {
      if (h.what === 'person' || this.scrape > 0) continue;
      if (h.speed < 0.6) continue;
      this.scrape = 0.16;
      const power = Math.min(1, h.speed / 9);
      const at: Vec3 = [h.x, m.y + 0.6, h.z];
      fxPlay(bike ? 'fx-drive-clank' : 'fx-drive-bump', {
        at,
        gain: 0.25 + 0.9 * power,
      });
      if (power > 0.12) {
        shake(0.012 + 0.07 * power, 0.22 + 0.25 * power);
        this.effects.crash(h.x, m.y, h.z, power);
      }
      if (h.what) this.bumped(h.what, h.speed);
    }
    m.hits.length = 0;
    // Wheels that turn and nothing moves: say what helps.
    this.stuck =
      this.keys.gas + this.keys.brake > 0 && m.speed < 0.25 && v.engine
        ? this.stuck + dt
        : 0;
    if (this.stuck > 2.2) {
      this.stuck = 0;
      this.hint('Stuck? Go back with S, or press R.');
    }
  }

  /** The other one rocks on its springs; a car cries for its owner. */
  private bumped(id: string, speed: number): void {
    const real = this.fleet.real.find((r) => r.id === id);
    if (real) {
      real.motion.shove(speed * 0.35, speed * 0.2);
      if (real.spec.kind !== 'bike' && speed > 1.4) real.alarm = 5;
      return;
    }
    const p = this.fleet.parked.find((q) => q.id === id);
    if (!p) return;
    if (p.field !== undefined) {
      const known = this.rocking.find((r) => r.index === p.field);
      if (known) known.t = 0;
      else
        this.rocking.push({
          index: p.field,
          power: Math.min(1, speed / 7),
          t: 0,
        });
    }
    if (p.kind === 'bike')
      fxPlay('fx-drive-clank', {
        at: [p.x, p.y + 0.5, p.z],
        gain: 0.5,
        delay: 0.05,
      });
    else if (speed > 1.4) {
      const known = this.alarms.get(id);
      if (known) known.left = 5;
      else
        this.alarms.set(id, {
          sound: new VehicleSound(p.kind),
          at: p,
          left: 5,
        });
    }
  }

  /** Vehicles nobody drives: springs that come to rest, alarms, lamps. */
  private others(dt: number): void {
    const at = usePlayerStore.getState().position;
    for (let i = this.rocking.length - 1; i >= 0; i -= 1) {
      const r = this.rocking[i]!;
      r.t += dt;
      const fade = Math.exp(-r.t * 2.6) * r.power;
      const over = r.t > 2.2;
      parkedField.current?.rock(
        r.index,
        over ? 0 : 0.09 * fade * Math.sin(r.t * 13),
        over ? 0 : 0.03 * fade * Math.sin(r.t * 11 + 1),
      );
      if (over) this.rocking.splice(i, 1);
    }
    const flash = (this.seconds * 1.16) % 1 < 0.5 ? 1 : 0;
    if (!this.vehicle) this.seconds += dt;
    for (const [id, a] of this.alarms) {
      a.left -= dt;
      const p = a.at;
      a.sound.ring(a.left > 0 && !p.gone, p);
      if (flash) this.blinkers(SPECS[p.kind], p);
      if (a.left <= 0 || p.gone) {
        a.sound.dispose();
        this.alarms.delete(id);
      }
    }
    for (const v of this.fleet.real) {
      const m = v.motion;
      if (v !== this.vehicle) {
        m.rest(dt);
        if (v.alarm > 0) {
          v.alarm -= dt;
          let s = this.sounds.get(v);
          if (!s) this.sounds.set(v, (s = new VehicleSound(v.spec.kind)));
          s.ring(v.alarm > 0, m);
          if (flash) this.blinkers(v.spec, m);
        }
        const { lamps } = this;
        lamps.head = lamps.tail = lamps.brake = lamps.back = 0;
        lamps.blink = v.alarm > 0 ? flash : 0;
        v.model?.set(m, lamps, v.stand, v.door);
      }
      if (v.model && Math.hypot(m.x - at[0], m.z - at[2]) < 70)
        this.effects.under(m);
    }
  }

  private blinkers(
    spec: { half: readonly [number, number] },
    p: { x: number; y: number; z: number; yaw: number },
  ) {
    const cos = Math.cos(p.yaw),
      sin = Math.sin(p.yaw);
    for (const [a, b] of CORNERS) {
      const ax = a * spec.half[0] * 0.97,
        az = b * spec.half[1] * 0.8;
      this.effects.lamp(
        p.x + cos * ax + sin * az,
        p.y + 0.72,
        p.z - sin * ax + cos * az,
        1,
        0.45,
        0.05,
      );
    }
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
    if (lit && model?.shine) model.shine();
    else dashOff();
    const rider = this.rider;
    const first = usePlayerStore.getState().mode === 'first';
    if (rider && model) {
      const on = this.phase !== 'walk' && this.vehicle === v;
      rider.sit(model.body);
      rider.show(on, first);
      if (on) {
        const look = wrap(driver.rig!.look().yaw - (m.yaw - Math.PI / 2));
        const back = m.reversing && m.ahead < -0.3 && !first ? 1.1 : 0;
        rider.update(
          spec,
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
    if (lit) {
      const x = spec.half[0] + 0.15,
        y = spec.kind === 'bike' ? 0.95 : 0.8;
      this.eye.set(x, y, 0).applyMatrix4(model.body.matrixWorld);
      this.aim.set(1, -0.075, 0).transformDirection(model.body.matrixWorld);
      air.uTorch.value.set(
        this.eye.x,
        this.eye.y,
        this.eye.z,
        spec.kind === 'bike' ? 2.6 : 4.2,
      );
      air.uTorchDir.value.set(this.aim.x, this.aim.y, this.aim.z, 0.87);
    } else if (air.uTorch.value.w > 0) air.uTorch.value.set(0, -1000, 0, 0);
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
    const drives = v && this.phase !== 'walk' ? v.motion : undefined;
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

  private fov(extra: number): void {
    const mode = usePlayerStore.getState().mode;
    if (mode === 'free') return;
    const want = FOV[mode] + extra;
    if (Math.abs(this.camera.fov - want) < 0.02) return;
    this.camera.fov = want;
    this.camera.updateProjectionMatrix();
  }

  private view(v: Vehicle, dt: number): void {
    if (!this.follow(v, dt)) return;
    // This runs after CameraFx has shaken the camera of the walk: once more here.
    const s = fx.shake;
    if (s.left <= 0) return;
    const { camera } = this;
    const k = s.left / s.long,
      power = s.strength * k * k,
      t = (performance.now() / 1000) * s.speed;
    camera.translateX(
      power * (Math.sin(t * 1.31) + 0.6 * Math.sin(t * 2.77 + 1)),
    );
    camera.position.y +=
      power * (Math.sin(t * 1.73 + 2) + 0.5 * Math.sin(t * 3.19));
    camera.rotation.z += power * 0.12 * Math.sin(t * 1.11 + 0.5);
  }

  /** False: somebody else holds the camera. */
  private follow(v: Vehicle, dt: number): boolean {
    const mode = usePlayerStore.getState().mode;
    const game = useMiniGameStore.getState().active;
    if (mode === 'free' || game?.ownsCamera) return false;
    const ref = physicsRef.current;
    if (!ref || !driver.rig) return false;
    const { spec, motion: m } = v;
    const bike = spec.kind === 'bike';
    const look = driver.rig.look();
    // The mouse looks round; a moment after it rests the view comes back behind.
    if (
      Math.abs(wrap(look.yaw - this.seenYaw)) > 1e-4 ||
      Math.abs(look.pitch - this.seenPitch) > 1e-4
    )
      this.idle = 0;
    else this.idle += dt;
    look.yaw += wrap(m.yaw - this.lastYaw);
    this.lastYaw = m.yaw;
    const sitting = this.phase === 'drive' || this.phase === 'stop';
    const inside = mode === 'first' && this.phase !== 'walk';
    const drift =
      m.speed > 3 && !inside ? wrap(Math.atan2(-m.vz, m.vx) - m.yaw) : 0;
    const behind =
      m.yaw -
      Math.PI / 2 +
      (m.ahead > 1 ? Math.max(-0.5, Math.min(0.5, drift)) * 0.55 : 0);
    // On a motorbike one sees the handlebar and the own hands.
    const down = inside ? (bike ? ON_BIKE.down : -0.08) : -0.17;
    if (inside !== this.wasInside) {
      this.wasInside = inside;
      this.wide = inside && bike ? ON_BIKE.wide : 0;
      if (this.phase !== 'out') {
        look.yaw = behind;
        look.pitch = down;
      }
    }
    if (this.phase !== 'out' && this.idle > (inside ? 1.6 : 1.2)) {
      const k = blend(sitting && m.speed > 0.6 ? 3 : 1.6, dt);
      look.yaw += wrap(behind - look.yaw) * k;
      look.pitch += (down - look.pitch) * k;
    }
    this.seenYaw = look.yaw;
    this.seenPitch = look.pitch;
    const { camera } = this;
    const fast = Math.min(1, m.speed / spec.top);
    const wide =
      fast * fast * (inside ? 6 : 11) + (inside && bike ? ON_BIKE.wide : 0);
    this.wide += (wide - this.wide) * blend(3, dt);
    this.fov(this.wide);

    camera.rotation.order = 'YXZ';
    if (inside && v.model) {
      if (!this.rider?.eyes(m.yaw, this.eye)) return false;
      camera.position.copy(this.eye);
      if (bike) {
        camera.position.x -= Math.cos(m.yaw) * ON_BIKE.back;
        camera.position.z += Math.sin(m.yaw) * ON_BIKE.back;
        camera.position.y += ON_BIKE.up;
      }
      camera.rotation.set(
        look.pitch + (m.slope + m.nod) * 0.7,
        look.yaw,
        bike ? -m.lean * 0.55 : m.lean * 0.6,
        'YXZ',
      );
      return true;
    }
    const back = bike ? 3.3 : spec.kind === 'suv' ? 5.9 : 5.4;
    const high = this.phase === 'walk' ? 1.45 : bike ? 1.4 : spec.height + 0.12;
    const [fx, , fz] = this.seat.at;
    // From the walk to the vehicle and back it glides.
    const k =
      this.phase === 'walk' ? blend(9, dt) : blend(sitting ? 30 : 7, dt);
    if (this.arm === 0) {
      this.pivot[0] = fx;
      this.pivot[2] = fz;
      this.arm = 3.3;
    }
    this.pivot[0] += (fx - this.pivot[0]) * k;
    this.pivot[2] += (fz - this.pivot[2]) * k;
    if (sitting && dt > 0) {
      // Quick enough that it never lags in a straight line.
      this.pivot[0] += (fx - this.pivot[0]) * 0.5;
      this.pivot[2] += (fz - this.pivot[2]) * 0.5;
    }
    this.pivotY += (this.seat.at[1] + high - this.pivotY) * blend(8, dt);
    this.pivot[1] = this.pivotY;
    const cp = Math.cos(look.pitch);
    const dir: Vec3 = [
      Math.sin(look.yaw) * cp,
      -Math.sin(look.pitch),
      Math.cos(look.yaw) * cp,
    ];
    const want = this.phase === 'walk' ? 3.5 : back + 1.5 * fast;
    const free = cameraArmLength(
      ref.R,
      ref.world,
      this.pivot,
      dir,
      want,
      ref.player.collider,
      0.3,
    );
    this.arm =
      free < this.arm
        ? this.arm + (free - this.arm) * blend(24, dt)
        : this.arm + (free - this.arm) * blend(3.2, dt);
    const arm = Math.min(this.arm, free);
    camera.position.set(
      this.pivot[0] + dir[0] * arm,
      this.pivot[1] + dir[1] * arm,
      this.pivot[2] + dir[2] * arm,
    );
    camera.rotation.set(look.pitch, look.yaw, 0, 'YXZ');
    return true;
  }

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
    for (const a of this.alarms.values()) a.sound.dispose();
    this.people.clear();
    this.rider?.dispose();
    this.fleet.dispose(this.alive());
    this.effects.dispose();
    this.signs.dispose();
    this.garage.dispose();
  }
}

const CORNERS = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;
const smooth = (k: number) => {
  const t = Math.min(1, Math.max(0, k));
  return t * t * (3 - 2 * t);
};
/** 0, up between a and b, down between c and d. */
const hump = (k: number, a: number, b: number, c: number, d: number) =>
  smooth((k - a) / (b - a)) * (1 - smooth((k - c) / (d - c)));
