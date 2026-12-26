import type { Ray } from 'three';
import type { ClassroomHud } from '../../minigames/classroom/hud';
import type { Vec3 } from '../../minigames/types';
import type { Athlete } from '../../minigames/sports/athlete';
import type { Eyes } from '../scene/eyes';
import type { FilmSet } from '../scene/set';

/** What the scenes of the exam week share. */
export interface World {
  set: FilmSet;
  eyes: Eyes;
  random: () => number;
  /** The player's own body, in every scene the same. */
  you: Athlete;
  /** The seat on the other side of the table at night. */
  across: Vec3;
  acrossYaw: number;
  /** Keys that are held down. */
  held: ReadonlySet<string>;
  /** The hour of the story's day. */
  hold(hour: number): void;
}

/** One act: night, rush or exam. */
export interface Scene {
  readonly done: boolean;
  readonly goal: string;
  readonly chips: ClassroomHud['chips'];
  readonly keys: ClassroomHud['keys'];
  readonly state: string;
  readonly clock?: ClassroomHud['clock'];
  readonly question?: ClassroomHud['question'];
  update(dt: number): void;
  /** Once the bodies have moved: what lies in their fingers. */
  after?(): void;
  move?(ray: Ray): void;
  press?(ray: Ray): void;
  release?(): void;
  key?(code: string): boolean;
  choose?(i: number): void;
  dispose(): void;
}
