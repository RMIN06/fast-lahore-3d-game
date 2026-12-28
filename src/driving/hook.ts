import type RAPIER from '@dimforge/rapier3d-compat';
import type { Vec3 } from '../systems/player-controller';
import type { Interactable } from '../systems/interaction';

// The few lines the walk and the people need to know about driving. No heavy
// imports: PlayerRig and Npcs load at the start, driving itself comes later.

/** What somebody does who gets out of the way of a vehicle. */
export interface Dodge {
  /** Away from where the plan of the day has them (m). */
  x: number;
  y: number;
  z: number;
  /** Look at the vehicle from here (three.js yaw); undefined: as they were. */
  yaw: number | undefined;
  state: 'jump' | 'run' | 'walk' | 'idle' | undefined;
  /** Ground covered in this picture (m). */
  moved: number;
}

export const driver: {
  /** Vehicles near the feet that E gets into. */
  near?: ((feet: Vec3) => readonly Interactable[]) | undefined;
  /**
   * While the player sits in a vehicle: where its ground is, and its way.
   * `walks`: on foot, on the way to the door or away from it. `out`: getting
   * out now, and that is where the feet will stand.
   */
  seat?:
    | {
        at: Vec3;
        yaw: number;
        walks: boolean;
        out?: { at: Vec3; yaw: number } | undefined;
      }
    | undefined;
  /** Somebody puts the player elsewhere: the ride is over. */
  drop?: (() => void) | undefined;
  /** Cars of friends (src/multiplayer): E sits down in one, a teleport ends it. */
  friends?:
    { near(feet: Vec3): readonly Interactable[]; drop(): void } | undefined;
  /** People who jump aside. */
  dodge?: ((id: string) => Dodge | undefined) | undefined;
  /** What the walk lends to driving. */
  rig?:
    | {
        colliders: ReadonlyMap<string, RAPIER.Collider>;
        look: () => { yaw: number; pitch: number };
        setBody: (yaw: number) => void;
        /** The way the body looks, which need not be that of the eyes. */
        body?: () => number;
        /** Takes the box of a piece of furniture out of the way for good. */
        clearFurniture: (model: string, x: number, z: number) => void;
      }
    | undefined;
} = {};
