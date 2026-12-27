import type { Camera } from 'three';
import type { Around, Person } from './around';
import type { DriveEffects } from './effects';
import type { Fleet, Vehicle } from './fleet';

// Pushing, bushes, glass and damage are parts of driving: drive.ts makes each of
// them once per visit and calls them in this order.

/** Somebody from above: middle, ground and radius. */
export type Circle = Person;

/** One object for the whole visit; only `car` and the people change. */
export interface DriveView {
  /** The driven one. */
  car: Vehicle | undefined;
  readonly fleet: Fleet;
  readonly around: Around;
  readonly effects: DriveEffects;
  /** Everybody within 40 m, runners of a game included. */
  readonly people: readonly Circle[];
  readonly camera: Camera;
}
export interface DrivePart {
  /** Every picture, also while walking; not while a menu stops the game. */
  update(dt: number, d: DriveView): void;
  /**
   * All back to the start, or only what belongs to the vehicle of the parking
   * place `id`. Afterwards drive.ts puts the real vehicles back.
   */
  home(id?: string): void;
  dispose(): void;
}
export type MakePart = (d: DriveView) => DrivePart;
