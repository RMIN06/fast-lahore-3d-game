import type { VehicleKind } from '../realism/manifest';
import type { Vec3 } from '../systems/player-controller';
import type { Circle } from './parts';
import type { Drive } from './drive';
import type { Vehicle } from './fleet';
import type { Sharing } from './sharing';
import { driveEvents } from './events';

// What other games may ask of driving (the escape from F Block, the friend with
// the motorbike). Everything is safe to call at any time; before driving has been
// loaded the answers are "nothing" and "no".
//
//   import * as driving from '../../driving/api';
//   driving.letDrive(true);                       // while a small game runs
//   const bike = driving.placeVehicle('bike', [x, 0, z], yaw);
//   driving.current()?.speed                      // m/s
//   driving.leave(); driving.letDrive(false);     // at its end

export interface VehicleNow {
  id: string;
  /** Its parking place, for `home(id)`; undefined when a game placed it. */
  home?: string | undefined;
  kind: VehicleKind;
  colour: number;
  /** On the ground, under its middle. */
  position: Vec3;
  /** three.js rotation.y; the nose looks along (cos yaw, −sin yaw). */
  yaw: number;
  /** Over the ground (m/s). */
  speed: number;
  /** Along the nose, negative backwards (m/s). */
  ahead: number;
}
/** A vehicle as those see it who sit in it. */
export type Cabin = Pick<Vehicle, 'spec' | 'motion' | 'model'>;
/** What a friend has taken along: the parking place it is from, if it has one here. */
export interface Lent {
  home?: string | undefined;
  /** Without a parking place: its name here until now. */
  was?: string | undefined;
}
export interface PlacedVehicle {
  readonly id: string;
  now(): VehicleNow;
  /** Puts the player at the wheel; `at once` leaves the getting in out. */
  enter(atOnce?: boolean): boolean;
  /** Takes it out of the world. */
  remove(): void;
}

let drive: Drive | undefined;
let allowed = false;
let withKey = true;
const waiting: (() => void)[] = [];

/** For src/driving/Driving.tsx only. */
export function connect(d: Drive | undefined): void {
  drive = d;
  if (d) waiting.splice(0).forEach((f) => f());
}
/** Runs `f` as soon as vehicles can be placed: now, or when the campus is ready. */
export function whenReady(f: () => void): void {
  if (drive) f();
  else waiting.push(f);
}

/** The vehicle the player sits in; undefined on foot. */
export const current = (): VehicleNow | undefined => drive?.now();
/** For friends who sit in it: how it moves and the body they belong to. */
export const cabin = (): Cabin | undefined => drive?.cabin();
/**
 * A friend sits down in a vehicle that stands here as well, and takes it along:
 * what stands here goes. Undefined when nothing of that kind stands there.
 * @param first he keeps it when you are getting into the same one.
 */
export const takeAlong = (
  kind: VehicleKind,
  at: Vec3,
  first: boolean,
): Lent | undefined => drive?.takeAlong(kind, at, first);
/** The friend has got out: it stands there, for everybody. True when it is drawn. */
export const standsHere = (
  kind: VehicleKind,
  at: Vec3,
  yaw: number,
  colour: number,
  lent: Lent,
  was?: Vehicle,
): (() => boolean) =>
  drive?.standsHere(kind, at, yaw, colour, lent, was) ?? done;
const done = () => true;
/** The friend is gone with it: back to its parking place. */
export function giveBack(lent: Lent): void {
  drive?.giveBack(lent);
}
/** The room is over: those that have no parking place here go. */
export function friendsGone(): void {
  drive?.friendsGone();
}
/** What friends must know of vehicles; undefined before driving is there. */
export const sharing = (): Sharing | undefined => drive?.sharing;
/** Ground, free places and open ways round a vehicle; undefined before driving is there. */
export const surroundings = () => drive?.surroundings;
/** Is the player at the wheel, and are the keys those of the vehicle? */
export const isDriving = (): boolean => drive?.driving ?? false;

/**
 * Small games: driving is off while one runs, unless it asks. `key: false`: only
 * `enter` and `leave` of the game work, not E. The host of the games takes it
 * back at the end of every game.
 */
export function letDrive(on: boolean, options: { key?: boolean } = {}): void {
  allowed = on;
  withKey = options.key ?? true;
}
export const mayDrive = (): boolean => allowed;
export const mayUseKey = (): boolean => withKey;

/**
 * A vehicle of the game's own at a place on the ground: nose along (cos yaw,
 * −sin yaw). Undefined when driving is not there yet: see `whenReady`.
 */
export function placeVehicle(
  kind: VehicleKind,
  at: Vec3,
  yaw: number,
  colour = 0x9c1a1c,
): PlacedVehicle | undefined {
  return drive?.place(kind, at, yaw, colour);
}
/** The player gets out here. `atOnce`: without the movement. */
export function leave(atOnce = false): void {
  drive?.leave(atOnce);
}
/** The nearest vehicle one could take now, within `reach` metres. */
export const nearest = (at: Vec3, reach = 30): VehicleNow | undefined =>
  drive?.nearest(at, reach);

/** For drive.ts: see `alsoPeople`. */
export const gamePeople = new Set<() => Iterable<Circle>>();
/**
 * Runners of a game, as circles: vehicles brake for them as for everybody else.
 * Asked once per picture; the result takes them out again.
 */
export function alsoPeople(f: () => Iterable<Circle>): () => void {
  gamePeople.add(f);
  return () => void gamePeople.delete(f);
}
/**
 * Boxes in the physics that belong to vehicles of the campus, for the count of
 * what a game leaves behind. One that a game has placed itself is not in it.
 */
export const vehicleBoxes = (): { bodies: number; colliders: number } =>
  drive?.boxes() ?? { bodies: 0, colliders: 0 };
/** Every vehicle back at its place and whole, or only the one of the place `id`. */
export function home(id?: string): void {
  drive?.home(id);
  if (id !== undefined) driveEvents.home(id);
}
