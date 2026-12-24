import type { Vec3 } from './fixtures';
import type { InteriorLayout } from './interior';

// The glass main doors: two leaves that open in the middle when somebody comes near
// and close again behind them. Pure state, drawn by src/realism/glass-doors.ts. They
// never block anybody, so nobody can be locked out.

/** A door starts to open when somebody is this close to it (m). */
export const OPEN_AT = 3.2;
/** Seconds from shut to open. */
export const SWING = 0.7;
/** Seconds it stays open after the last person has gone. */
export const HOLD = 0.9;

export interface EntranceDoor {
  buildingId: string;
  /** Middle of the opening on the threshold. */
  position: Vec3;
  /** Turn about the vertical axis; local +Z leads into the building. */
  yaw: number;
}

/** Doors with moving leaves of the given blocks, from the generated entrances. */
export const entranceDoors = (
  layouts: readonly Pick<
    InteriorLayout,
    'buildingId' | 'doors' | 'frame' | 'ground'
  >[],
  blocks: readonly string[],
): EntranceDoor[] =>
  layouts
    .filter((l) => blocks.includes(l.buildingId))
    .flatMap((l) =>
      l.doors.map(({ position: [x, z], vestibule: r }) => {
        const { origin, u, v } = l.frame,
          cu = (r.u0 + r.u1) / 2,
          cv = (r.v0 + r.v1) / 2;
        return {
          buildingId: l.buildingId,
          position: [x, l.ground, z] as Vec3,
          yaw: Math.atan2(
            origin[0] + u[0] * cu + v[0] * cv - x,
            origin[1] + u[1] * cu + v[1] * cv - z,
          ),
        };
      }),
    );

export class EntranceSwing {
  /** 0 = shut, 1 = open, per door. */
  readonly openness: Float32Array;
  private readonly hold: Float32Array;

  constructor(readonly doors: readonly EntranceDoor[]) {
    this.openness = new Float32Array(doors.length);
    this.hold = new Float32Array(doors.length);
  }

  /** One step of time. True while a door moves. */
  update(dt: number, player: Vec3, people: readonly Vec3[]): boolean {
    let moving = false;
    for (let i = 0; i < this.doors.length; i += 1) {
      const at = this.doors[i]!.position;
      let near = isNear(player, at);
      for (let k = 0; !near && k < people.length; k += 1)
        near = isNear(people[k]!, at);
      this.hold[i] = near ? HOLD : Math.max(0, this.hold[i]! - dt);
      const target = this.hold[i]! > 0 ? 1 : 0,
        now = this.openness[i]!;
      if (now === target) continue;
      const step = dt / SWING;
      this.openness[i] = target
        ? Math.min(1, now + step)
        : Math.max(0, now - step);
      moving = true;
    }
    return moving;
  }

  /** Did the player's coming near set door `i` in motion just now? */
  startedBy(i: number, player: Vec3): boolean {
    return isNear(player, this.doors[i]!.position) && this.openness[i] === 0;
  }
}

const isNear = (p: Vec3, at: Vec3) =>
  Math.abs(p[1] - at[1]) < 1.6 &&
  (p[0] - at[0]) ** 2 + (p[2] - at[2]) ** 2 < OPEN_AT * OPEN_AT;
